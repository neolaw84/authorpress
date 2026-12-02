"""Tests for site scaffolding (`init_site`, `create_post`, `create_chapter`)."""

from __future__ import annotations

from pathlib import Path

import pytest

from authorpress.audit import audit_site
from authorpress.builders import SiteBuilder
from authorpress.scaffold import create_chapter, create_post, init_site


@pytest.mark.parametrize("preset", ["two-blogs-serial", "single-blog-minisites", "minimal"])
@pytest.mark.parametrize("cdn", ["cloudflare", "aws", "gcp", "bunny"])
def test_init_site_presets_build_and_pass_audit(
    tmp_path: Path, preset: str, cdn: str
) -> None:
    target = tmp_path / f"{preset}-{cdn}"
    init_site(target, preset=preset, cdn=cdn)
    assert (target / "site.yaml").exists()
    assert (target / ".github" / "workflows" / "publish.yml").exists()

    res = SiteBuilder().build(target)
    report = audit_site(res.dist_dir)
    assert report.passed is True


def test_init_existing_and_new_post_chapter_errors(tmp_path: Path) -> None:
    target = tmp_path / "site"
    init_site(target, preset="two-blogs-serial", cdn="gcp")

    with pytest.raises(FileExistsError):
        init_site(target)

    p1 = create_post(target, "articles", "Cold Chain Diagnostics")
    assert p1.exists()
    with pytest.raises(FileExistsError):
        create_post(target, "articles", "Cold Chain Diagnostics")
    with pytest.raises(ValueError, match="not a configured blog"):
        create_post(target, "main-serial", "Wrong")

    c2 = create_chapter(target, "main-serial", "Second Signal", volume=1)
    assert c2.name == "ch-002.md"
    c_v2 = create_chapter(target, "main-serial", "Vol Two Open", volume=2)
    assert c_v2.parent.name == "vol-02"
    assert (c_v2.parent / "volume.yaml").exists()
    with pytest.raises(ValueError, match="not a configured serial"):
        create_chapter(target, "articles", "Wrong")
