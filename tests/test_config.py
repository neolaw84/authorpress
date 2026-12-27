"""Tests for SiteConfig Pydantic schema and YAML loader."""

from __future__ import annotations

from pathlib import Path

import pytest

from authorpress.config import ConfigError, SiteConfig, load_site_config


def test_author_a_dual_blog_serial_hybrid_nav(tmp_path: Path) -> None:
    site_yaml = tmp_path / "site.yaml"
    site_yaml.write_text(
        """
site:
  title: "K. V. Meridian"
  domain: "https://kvmeridian.org/"
  base_url: "reader"
  timezone: "UTC"
  storage_prefix: "kvm_"

author:
  name: "K. V. Meridian"
  tagline: "Systems Essays & Serialized Fiction"

integrations:
  google_fonts_url: "https://fonts.googleapis.com/css2?family=Inter&display=swap"
  mermaid_mode: "cdn"
  adsense_client_id: "ca-pub-123456"

theme:
  preset: "slate-amber"
  default_mode: "sepia"
  available_modes: ["dark", "light"]

navigation:
  layout: "hybrid"
  topbar:
    - label: "Home"
      url: "/"
    - label: "Articles"
      collection: "articles"
    - label: "Mini-Sites"
      children:
        - label: "The Iron Archive"
          collection: "the-iron-archive"
  sidebar:
    show_on: ["home", "blog", "archive"]
    sections:
      - heading: "Writing"
        items:
          - collection: "articles"
          - collection: "short-stories"
      - heading: "Serials"
        items:
          - collection: "ashes-of-meridian"
            show_serial_anchors: true

collections:
  - id: "articles"
    type: "blog"
    title: "Technical Articles"
    source_dir: "content/articles"
    url_prefix: "articles"
  - id: "short-stories"
    type: "blog"
    title: "Short Stories"
    source_dir: "content/short-stories"
    url_prefix: "/stories/"
  - id: "ashes-of-meridian"
    type: "serial"
    title: "Ashes of Meridian"
    source_dir: "content/serials/ashes"
    url_prefix: "/works/ashes-of-meridian/"
    schedule: "Tuesdays & Fridays"
  - id: "the-iron-archive"
    type: "minisite"
    title: "The Iron Archive"
    source_dir: "content/works/iron"
    url_prefix: "/works/the-iron-archive/"
    builder: "standard"
  - id: "incident-dossier"
    type: "minisite"
    title: "Incident Dossier"
    source_dir: "content/works/dossier"
    url_prefix: "/works/incident-dossier/"
    builder: "dossier"

homepage:
  sections:
    - type: "hero"
      headline: "Stories from the edge."
    - type: "serial_spotlight"
      collection: "ashes-of-meridian"
    - type: "works_grid"
      collections: ["the-iron-archive", "incident-dossier"]
    - type: "recent_posts"
      collection: "articles"
      limit: 4
""",
        encoding="utf-8",
    )

    cfg = load_site_config(tmp_path)
    assert isinstance(cfg, SiteConfig)
    assert cfg.site.domain == "https://kvmeridian.org"
    assert cfg.site.base_url == "/reader/"
    assert cfg.theme.available_modes[0] == "sepia"
    assert cfg.navigation.layout == "hybrid"
    assert cfg.get_collection("articles").url_prefix == "/articles/"
    assert cfg.get_collection("ashes-of-meridian").type == "serial"
    assert cfg.get_collection("missing") is None


def test_author_b_single_blog_five_minisites_topbar(tmp_path: Path) -> None:
    minisites_yaml = "\n".join(
        f"""  - id: "work-{i}"
    type: "minisite"
    source_dir: "content/works/work-{i}"
    url_prefix: "/works/work-{i}/" """
        for i in range(1, 6)
    )
    (tmp_path / "site.yaml").write_text(
        f"""
site:
  title: "Elena Vance"
  domain: "https://elenavance.ink"
  base_url: ""
author:
  name: "Elena Vance"
theme:
  preset: "archival-ink"
  default_mode: "light"
navigation:
  layout: "topbar"
  topbar:
    - label: "Blog"
      collection: "blog"
collections:
  - id: "blog"
    type: "blog"
    title: "Field Notes"
    source_dir: "content/blog"
    url_prefix: "/blog/"
{minisites_yaml}
""",
        encoding="utf-8",
    )
    cfg = load_site_config(tmp_path)
    assert cfg.site.base_url == "/"
    assert len([c for c in cfg.collections if c.type == "minisite"]) == 5
    assert len([c for c in cfg.collections if c.type == "blog"]) == 1


@pytest.mark.parametrize(
    "bad_yaml, expected_substr",
    [
        ("site: [unclosed", "Invalid YAML syntax"),
        ("- just a list", "Expected mapping"),
        (
            """
site:
  title: "Test"
  domain: "https://example.com"
  timezone: "Mars/Olympus"
author:
  name: "Anon"
""",
            "Unknown IANA timezone",
        ),
        (
            """
site:
  title: "Test"
  domain: "https://example.com"
author:
  name: "Anon"
collections:
  - id: "dup"
    type: "blog"
    title: "A"
    source_dir: "a"
    url_prefix: "/a/"
  - id: "dup"
    type: "blog"
    title: "B"
    source_dir: "b"
    url_prefix: "/b/"
""",
            "Duplicate collection id",
        ),
        (
            """
site:
  title: "Test"
  domain: "https://example.com"
author:
  name: "Anon"
navigation:
  topbar:
    - label: "Broken"
      collection: "nonexistent"
""",
            "unknown collection 'nonexistent'",
        ),
        (
            """
site:
  title: "Test"
  domain: "https://example.com"
author:
  name: "Anon"
navigation:
  sidebar:
    sections:
      - heading: "Links"
        items:
          - label: "Bad"
            collection: "ghost"
""",
            "unknown collection 'ghost'",
        ),
        (
            """
site:
  title: "Test"
  domain: "https://example.com"
author:
  name: "Anon"
homepage:
  sections:
    - type: "recent_posts"
      collection: "nope"
""",
            "unknown collection 'nope'",
        ),
        (
            """
site:
  title: "Test"
  domain: "https://example.com"
author:
  name: "Anon"
homepage:
  sections:
    - type: "works_grid"
      collections: ["nope2"]
""",
            "unknown collection 'nope2'",
        ),
        (
            """
site:
  title: "Test"
  domain: "https://example.com"
author:
  name: "Anon"
navigation:
  topbar:
    - label: "Empty"
""",
            "must specify 'url', 'collection', or 'children'",
        ),
        (
            """
site:
  title: "Test"
  domain: "https://example.com"
author:
  name: "Anon"
navigation:
  topbar:
    - url: "/about/"
""",
            "must specify 'label'",
        ),
        (
            """
site:
  title: "Test"
  domain: "https://example.com"
author:
  name: "Anon"
collections:
  - id: "bad-url"
    type: "blog"
    title: "Blog"
    source_dir: "b"
    url_prefix: "   "
""",
            "url_prefix cannot be empty",
        ),
    ],
)
def test_invalid_configs_raise_config_error(
    tmp_path: Path, bad_yaml: str, expected_substr: str
) -> None:
    (tmp_path / "site.yaml").write_text(bad_yaml, encoding="utf-8")
    with pytest.raises(ConfigError, match=expected_substr):
        load_site_config(tmp_path)


def test_missing_site_yaml_raises_config_error(tmp_path: Path) -> None:
    with pytest.raises(ConfigError, match="Configuration file not found"):
        load_site_config(tmp_path)


def test_theme_empty_available_modes_falls_back_to_default(tmp_path: Path) -> None:
    (tmp_path / "site.yaml").write_text(
        """
site:
  title: "Minimal"
  domain: "https://min.org"
author:
  name: "Min"
theme:
  default_mode: "light"
  available_modes: []
""",
        encoding="utf-8",
    )
    cfg = load_site_config(tmp_path)
    assert cfg.theme.available_modes == ["light"]
    assert cfg.theme.css_mode == "extend"


def test_theme_css_mode_accepts_replace_and_rejects_invalid(tmp_path: Path) -> None:
    (tmp_path / "site.yaml").write_text(
        """
site:
  title: "Custom CSS"
  domain: "https://custom.org"
author:
  name: "Author"
theme:
  css_mode: "replace"
  custom_css: ["assets/css/custom.css"]
""",
        encoding="utf-8",
    )
    cfg = load_site_config(tmp_path)
    assert cfg.theme.css_mode == "replace"

    (tmp_path / "site.yaml").write_text(
        """
site:
  title: "Bad CSS Mode"
  domain: "https://custom.org"
author:
  name: "Author"
theme:
  css_mode: "override"
""",
        encoding="utf-8",
    )
    with pytest.raises(ConfigError, match="css_mode"):
        load_site_config(tmp_path)
