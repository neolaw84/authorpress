"""Reference custom archetype builder: DossierBuilder for epistolary/found-footage works."""

from __future__ import annotations

import re
from dataclasses import dataclass

from ..content.discovery import MiniSiteWork
from ..delta.manifest import sha256_file
from ..markdown.engine import slugify_heading
from .base import BaseBuilder, BuildContext

_H1_SPLIT_RE = re.compile(r"(?m)^#\s+(.+?)\s*$")


@dataclass(slots=True)
class DossierSection:
    """Single document card inside an epistolary dossier mini-site."""

    id: str
    title: str
    html: str


def _split_dossier_sections(raw_md: str) -> list[tuple[str, str]]:
    """Split Markdown on top-level `# Heading` lines into (title, body_md) pairs."""
    matches = list(_H1_SPLIT_RE.finditer(raw_md))
    if not matches:
        return [("Dossier Record", raw_md.strip())]

    sections: list[tuple[str, str]] = []
    preamble = raw_md[: matches[0].start()].strip()
    if preamble:
        sections.append(("Overview", preamble))

    for idx, match in enumerate(matches):
        title = match.group(1).strip()
        start = match.end()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(raw_md)
        body = raw_md[start:end].strip()
        sections.append((title, body))
    return sections


class DossierBuilder(BaseBuilder):
    """
    Compiles epistolary/found-footage manuscripts into segmented dossier cards
    using external CSS (`css/archetypes/dossier.css`) and native AuthorPress accordions.
    """

    def build(self, work: MiniSiteWork, ctx: BuildContext) -> None:
        src_hash = sha256_file(work.source_file)
        rel_out = ctx.url_to_rel_output(work.url)
        needs, _ = ctx.planner.needs_rebuild(
            rel_out,
            {"global_hash": ctx.global_hash, "src": src_hash, "builder": "dossier"},
        )
        if not needs:
            ctx.collected_urls.append(ctx.absolute_url(work.url))
            ctx.report.skipped.append(rel_out)
            return

        raw_sections = _split_dossier_sections(work.body_md)
        rendered_sections: list[DossierSection] = []
        total_words = 0
        has_mermaid = False
        used_ids: dict[str, int] = {}

        for title, body_md in raw_sections:
            base_id = slugify_heading(title)
            cnt = used_ids.get(base_id, 0)
            used_ids[base_id] = cnt + 1
            sec_id = base_id if cnt == 0 else f"{base_id}-{cnt}"

            rendered = ctx.markdown.render(body_md, source_path=work.source_file)
            total_words += rendered.word_count
            has_mermaid = has_mermaid or rendered.has_mermaid
            rendered_sections.append(DossierSection(id=sec_id, title=title, html=rendered.html))

        reading_minutes = max(1, round(total_words / 200)) if total_words else 1
        ctx.render_and_write(
            work.url,
            "reader/dossier.html",
            {
                "page_kind": "reader",
                "page_title": work.title,
                "page_description": work.meta.synopsis or work.subtitle,
                "og_type": "article",
                "work": work,
                "dossier_sections": rendered_sections,
                "word_count": total_words,
                "reading_minutes": reading_minutes,
                "has_mermaid": has_mermaid,
                "extra_stylesheets": ["css/archetypes/dossier.css"],
            },
            {"src": src_hash, "builder": "dossier"},
            deps=[work.source_file.as_posix()],
        )
