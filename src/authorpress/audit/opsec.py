"""Static site audit checks for EXIF leaks, denylist terms, broken links, and inline CSS."""

from __future__ import annotations

import os
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

from bs4 import BeautifulSoup, NavigableString

from ..delta.media import has_exif_metadata, is_strip_supported_image

_TEXT_EXTS = {".html", ".xml", ".txt", ".js", ".css", ".json"}
_IGNORED_SCHEMES = ("http://", "https://", "//", "mailto:", "tel:", "javascript:", "data:")
_STUB_MARKER_RE = re.compile(r"\b(TODO|TBD|FIXME|WIP)\b")
_SCAFFOLD_PLACEHOLDERS = ("Write your post here.", "Chapter prose here.")
_STUB_SKIP_PARENTS = {"pre", "code", "script", "style", "template"}


@dataclass(slots=True)
class AuditFinding:
    """Single audit issue discovered inside dist/."""

    level: Literal["error", "warning"]
    category: str
    path: str
    message: str


@dataclass
class AuditReport:
    """Aggregated result of auditing dist/."""

    findings: list[AuditFinding] = field(default_factory=list)

    @property
    def errors(self) -> list[AuditFinding]:
        return [f for f in self.findings if f.level == "error"]

    @property
    def warnings(self) -> list[AuditFinding]:
        return [f for f in self.findings if f.level == "warning"]

    @property
    def passed(self) -> bool:
        return len(self.errors) == 0


def _resolve_internal_target(
    dist_dir: Path, html_file: Path, raw_ref: str, base_url: str = "/"
) -> Path | None:
    ref = raw_ref.strip()
    if not ref or ref.startswith("#") or ref.startswith(_IGNORED_SCHEMES):
        return None
    clean = ref.split("#", 1)[0].split("?", 1)[0]
    if not clean:
        return None
    if clean.startswith("/"):
        base = base_url.strip("/")
        rel = clean.lstrip("/")
        if base and (rel == base or rel.startswith(base + "/")):
            rel = rel[len(base) :].lstrip("/")
        return dist_dir / rel
    return (html_file.parent / clean).resolve()


def _target_exists(target: Path) -> bool:
    if target.exists():
        if target.is_dir():
            return (target / "index.html").exists()
        return True
    return (target / "index.html").exists()


def _extract_prose_text(soup: BeautifulSoup) -> str:
    """Extract visible prose text outside code/script/style/template blocks."""
    root = soup.find("main") or soup.find("body") or soup
    chunks: list[str] = []
    for node in root.descendants:
        if not isinstance(node, NavigableString):
            continue
        if any(parent.name in _STUB_SKIP_PARENTS for parent in node.parents):
            continue
        chunks.append(str(node))
    return " ".join(chunks)


def audit_site(
    dist_dir: Path,
    *,
    denylist: list[str] | None = None,
    check_inline_css: bool = True,
    check_stubs: bool = True,
    base_url: str = "/",
) -> AuditReport:
    """Run all OPSEC, EXIF, link integrity, and CSS separation checks on dist_dir."""
    report = AuditReport()
    if not dist_dir.exists():
        report.findings.append(
            AuditFinding("error", "dist", ".", f"Build directory not found: {dist_dir}")
        )
        return report

    terms: list[str] = [t.strip().lower() for t in (denylist or []) if t.strip()]
    env_deny = os.environ.get("AUTHORPRESS_DENYLIST", "")
    if env_deny:
        terms.extend(t.strip().lower() for t in env_deny.split(",") if t.strip())
    terms = list(dict.fromkeys(terms))

    for file_path in sorted(dist_dir.rglob("*")):
        if not file_path.is_file():
            continue
        rel = file_path.relative_to(dist_dir).as_posix()

        # 1. Image EXIF/IPTC/XMP check
        if is_strip_supported_image(file_path) and has_exif_metadata(file_path):
            report.findings.append(
                AuditFinding("error", "exif", rel, "Unstripped EXIF/XMP metadata in image.")
            )

        if file_path.suffix.lower() not in _TEXT_EXTS:
            continue

        text = file_path.read_text(encoding="utf-8", errors="replace")
        text_lower = text.lower()

        # 2. Denylist check
        for term in terms:
            if term in text_lower:
                report.findings.append(
                    AuditFinding("error", "denylist", rel, f"Forbidden term matched: '{term}'.")
                )

        if file_path.suffix.lower() != ".html":
            continue

        soup = BeautifulSoup(text, "html.parser")

        # 3. CSS separation check
        if check_inline_css:
            if soup.find("style") is not None:
                report.findings.append(
                    AuditFinding("error", "css", rel, "Inline <style> tag is forbidden.")
                )
            for tag in soup.find_all(attrs={"style": True}):
                report.findings.append(
                    AuditFinding(
                        "error", "css", rel, f"Inline style attribute on <{tag.name}> is forbidden."
                    )
                )

        # 4. Accessibility alt check on <img>
        for img in soup.find_all("img"):
            if not img.get("alt"):
                report.findings.append(
                    AuditFinding("warning", "a11y", rel, "Image tag is missing non-empty alt text.")
                )

        # 5. Internal link integrity check
        for tag, attr in (("a", "href"), ("link", "href"), ("script", "src"), ("img", "src")):
            for node in soup.find_all(tag):
                val = node.get(attr)
                if not isinstance(val, str):
                    continue
                target = _resolve_internal_target(dist_dir, file_path, val, base_url=base_url)
                if target is None:
                    continue
                if not _target_exists(target):
                    report.findings.append(
                        AuditFinding(
                            "error", "links", rel, f"Broken internal {tag}[{attr}] target: '{val}'."
                        )
                    )

        # 6. Accidental WIP/stub prose guardrails
        if check_stubs:
            prose = _extract_prose_text(soup)
            seen_markers: set[str] = set()
            for phrase in _SCAFFOLD_PLACEHOLDERS:
                if phrase in prose and phrase not in seen_markers:
                    seen_markers.add(phrase)
                    report.findings.append(
                        AuditFinding(
                            "warning",
                            "stub",
                            rel,
                            f"Scaffold placeholder text found in published prose: '{phrase}'.",
                        )
                    )
            for match in _STUB_MARKER_RE.finditer(prose):
                marker = match.group(1)
                if marker not in seen_markers:
                    seen_markers.add(marker)
                    report.findings.append(
                        AuditFinding(
                            "warning",
                            "stub",
                            rel,
                            f"WIP stub marker '{marker}' found in published prose.",
                        )
                    )

    return report
