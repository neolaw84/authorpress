"""Pydantic v2 schema models for AuthorPress site.yaml."""

from __future__ import annotations

from typing import Annotated, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, Field, field_validator, model_validator


class SiteSettings(BaseModel):
    """Top-level site metadata and URL settings."""

    title: str = Field(..., min_length=1)
    domain: str = Field(..., min_length=1)
    base_url: str = "/"
    language: str = "en"
    timezone: str = "UTC"
    storage_prefix: str = "ap_"
    description: str = ""

    @field_validator("domain")
    @classmethod
    def normalize_domain(cls, value: str) -> str:
        """Strip trailing slashes from canonical domain URL."""
        return value.strip().rstrip("/")

    @field_validator("base_url")
    @classmethod
    def normalize_base_url(cls, value: str) -> str:
        """Ensure base_url always starts and ends with '/'."""
        cleaned = value.strip()
        if not cleaned or cleaned == "/":
            return "/"
        if not cleaned.startswith("/"):
            cleaned = "/" + cleaned
        if not cleaned.endswith("/"):
            cleaned = cleaned + "/"
        return cleaned

    @field_validator("timezone")
    @classmethod
    def validate_timezone(cls, value: str) -> str:
        """Ensure timezone is a valid IANA zone name or UTC."""
        if value.upper() == "UTC":
            return "UTC"
        try:
            ZoneInfo(value)
        except ZoneInfoNotFoundError as exc:
            raise ValueError(f"Unknown IANA timezone '{value}'") from exc
        return value


class SocialLink(BaseModel):
    """External author or platform link."""

    label: str = Field(..., min_length=1)
    url: str = Field(..., min_length=1)


class AuthorConfig(BaseModel):
    """Author or pseudonym identity metadata."""

    name: str = Field(..., min_length=1)
    tagline: str = ""
    bio: str = ""
    copyright: str = ""
    social: list[SocialLink] = Field(default_factory=list)


class OpsecConfig(BaseModel):
    """Metadata hygiene and pseudonymity guardrails."""

    strip_exif: bool = True
    strict_exif: bool = False
    emit_generator_meta: bool = False
    denylist: list[str] = Field(default_factory=list)

    @field_validator("denylist")
    @classmethod
    def normalize_denylist(cls, value: list[str]) -> list[str]:
        """Strip whitespace, drop empty items, and deduplicate while preserving order."""
        cleaned: list[str] = []
        seen: set[str] = set()
        for item in value:
            stripped = item.strip()
            if stripped and stripped.casefold() not in seen:
                cleaned.append(stripped)
                seen.add(stripped.casefold())
        return cleaned


class IntegrationsConfig(BaseModel):
    """Optional third-party fonts, diagrams, ads, and scripts."""

    google_fonts_url: str = ""
    mermaid_mode: Literal["cdn", "bundled", "disabled"] = "cdn"
    mermaid_bundle_path: str = ""
    adsense_client_id: str = ""
    head_scripts: list[str] = Field(default_factory=list)
    ads_txt: str = ""


class ThemeConfig(BaseModel):
    """Visual theme preset and external stylesheet settings."""

    preset: Literal["slate-amber", "archival-ink", "minimal-mono"] = "slate-amber"
    css_mode: Literal["extend", "replace"] = "extend"
    default_mode: Literal["dark", "light", "sepia"] = "dark"
    allow_mode_toggle: bool = True
    available_modes: list[Literal["dark", "light", "sepia"]] = Field(
        default_factory=lambda: ["dark", "light", "sepia"]
    )
    custom_css: list[str] = Field(default_factory=list)

    @model_validator(mode="after")
    def ensure_default_mode_available(self) -> ThemeConfig:
        """Ensure default_mode is present in available_modes."""
        if not self.available_modes:
            self.available_modes = [self.default_mode]
        elif self.default_mode not in self.available_modes:
            self.available_modes.insert(0, self.default_mode)
        return self


class NavItem(BaseModel):
    """Single navigation link or dropdown group."""

    label: str = ""
    url: str | None = None
    collection: str | None = None
    show_serial_anchors: bool = False
    external: bool = False
    children: list[NavItem] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_target(self) -> NavItem:
        """Require at least one target, collection reference, or child list."""
        if not (self.url or self.collection or self.children):
            raise ValueError("NavItem must specify 'url', 'collection', or 'children'.")
        if not self.label and not self.collection:
            raise ValueError("NavItem without 'collection' must specify 'label'.")
        return self


class NavSection(BaseModel):
    """Titled group of items inside the sidebar navigation column."""

    heading: str = ""
    items: list[NavItem] = Field(default_factory=list)


class SidebarConfig(BaseModel):
    """Sidebar navigation configuration."""

    show_on: list[Literal["home", "blog", "archive", "page", "reader"]] = Field(
        default_factory=lambda: ["home", "blog", "archive"]
    )
    sections: list[NavSection] = Field(default_factory=list)


class NavigationConfig(BaseModel):
    """Parameterizable topbar, sidebar, or hybrid navigation layout."""

    layout: Literal["topbar", "sidebar", "hybrid"] = "topbar"
    topbar: list[NavItem] = Field(default_factory=list)
    sidebar: SidebarConfig = Field(default_factory=SidebarConfig)


def _normalize_url_prefix(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("url_prefix cannot be empty.")
    if not cleaned.startswith("/"):
        cleaned = "/" + cleaned
    if not cleaned.endswith("/"):
        cleaned = cleaned + "/"
    return cleaned


class BlogCollectionConfig(BaseModel):
    """Configuration for a chronological blog collection."""

    id: str = Field(..., min_length=1, pattern=r"^[a-z0-9][a-z0-9_-]*$")
    type: Literal["blog"] = "blog"
    title: str = Field(..., min_length=1)
    description: str = ""
    source_dir: str = Field(..., min_length=1)
    url_prefix: str = Field(..., min_length=1)
    posts_per_page: int = Field(default=12, ge=1)
    rss: bool = True
    publish_status: Literal["draft", "publish"] = "publish"

    @field_validator("url_prefix")
    @classmethod
    def check_url_prefix(cls, value: str) -> str:
        return _normalize_url_prefix(value)


class MiniSiteCollectionConfig(BaseModel):
    """Configuration for a standalone mini-site work."""

    id: str = Field(..., min_length=1, pattern=r"^[a-z0-9][a-z0-9_-]*$")
    type: Literal["minisite"] = "minisite"
    title: str = ""
    subtitle: str = ""
    source_dir: str = Field(..., min_length=1)
    url_prefix: str = Field(..., min_length=1)
    builder: str = "standard"
    publish_status: Literal["draft", "publish"] = "publish"

    @field_validator("url_prefix")
    @classmethod
    def check_url_prefix(cls, value: str) -> str:
        return _normalize_url_prefix(value)


class SerialCollectionConfig(BaseModel):
    """Configuration for a multi-volume serialized story."""

    id: str = Field(..., min_length=1, pattern=r"^[a-z0-9][a-z0-9_-]*$")
    type: Literal["serial"] = "serial"
    title: str = Field(..., min_length=1)
    subtitle: str = ""
    source_dir: str = Field(..., min_length=1)
    url_prefix: str = Field(..., min_length=1)
    status: Literal["ongoing", "completed", "hiatus"] = "ongoing"
    publish_status: Literal["draft", "publish"] = "publish"
    schedule: str = ""
    current_volume: str = "auto"
    latest_strategy: Literal["sequence", "date"] = "sequence"
    rss: bool = True

    @field_validator("url_prefix")
    @classmethod
    def check_url_prefix(cls, value: str) -> str:
        return _normalize_url_prefix(value)


class CatalogCollectionConfig(BaseModel):
    """Configuration for external/commercial books or works catalog."""

    id: str = Field(..., min_length=1, pattern=r"^[a-z0-9][a-z0-9_-]*$")
    type: Literal["catalog"] = "catalog"
    title: str = "Published Books"
    description: str = ""
    source_file: str = Field(..., min_length=1)
    publish_status: Literal["draft", "publish"] = "publish"


CollectionConfig = Annotated[
    BlogCollectionConfig
    | MiniSiteCollectionConfig
    | SerialCollectionConfig
    | CatalogCollectionConfig,
    Field(discriminator="type"),
]


class HomepageSection(BaseModel):
    """Composable section rendered on the author landing page."""

    type: Literal[
        "hero",
        "serial_spotlight",
        "works_grid",
        "recent_posts",
        "catalog_grid",
        "about",
        "markdown_block",
    ]
    title: str = ""
    eyebrow: str = ""
    description: str = ""
    headline: str = ""
    lead: str = ""
    badge: str = ""
    collection: str | None = None
    collections: list[str] = Field(default_factory=list)
    limit: int = Field(default=6, ge=1)
    content: str = ""


class HomepageConfig(BaseModel):
    """Ordered homepage composition."""

    sections: list[HomepageSection] = Field(default_factory=list)


class SiteConfig(BaseModel):
    """Root configuration schema for an AuthorPress site."""

    site: SiteSettings
    author: AuthorConfig
    opsec: OpsecConfig = Field(default_factory=OpsecConfig)
    integrations: IntegrationsConfig = Field(default_factory=IntegrationsConfig)
    theme: ThemeConfig = Field(default_factory=ThemeConfig)
    navigation: NavigationConfig = Field(default_factory=NavigationConfig)
    collections: list[CollectionConfig] = Field(default_factory=list)
    homepage: HomepageConfig = Field(default_factory=HomepageConfig)
    auto_discover_minisites: str | None = None
    minisites_url_prefix: str = "/works/"
    pages_dir: str | None = "content/pages"
    media_dirs: list[str] = Field(default_factory=lambda: ["assets/images"])
    plugins: list[str] = Field(default_factory=list)

    @field_validator("minisites_url_prefix")
    @classmethod
    def check_minisites_prefix(cls, value: str) -> str:
        return _normalize_url_prefix(value)

    @model_validator(mode="after")
    def validate_collection_references(self) -> SiteConfig:
        """Ensure collection IDs are unique and referenced IDs exist."""
        seen_ids: set[str] = set()
        for col in self.collections:
            if col.id in seen_ids:
                raise ValueError(f"Duplicate collection id '{col.id}'.")
            seen_ids.add(col.id)

        def _check_nav_items(items: list[NavItem], location: str) -> None:
            for item in items:
                if item.collection and item.collection not in seen_ids:
                    raise ValueError(
                        f"Navigation ({location}) references unknown "
                        f"collection '{item.collection}'."
                    )
                if item.children:
                    _check_nav_items(item.children, location)

        _check_nav_items(self.navigation.topbar, "topbar")
        for sec in self.navigation.sidebar.sections:
            _check_nav_items(sec.items, f"sidebar:{sec.heading or 'untitled'}")

        for idx, hp_sec in enumerate(self.homepage.sections):
            if hp_sec.collection and hp_sec.collection not in seen_ids:
                raise ValueError(
                    f"Homepage section #{idx + 1} ({hp_sec.type}) references unknown "
                    f"collection '{hp_sec.collection}'."
                )
            for col_id in hp_sec.collections:
                if col_id not in seen_ids:
                    raise ValueError(
                        f"Homepage section #{idx + 1} ({hp_sec.type}) references unknown "
                        f"collection '{col_id}'."
                    )
        return self

    def get_collection(self, collection_id: str) -> CollectionConfig | None:
        """Look up a collection config by ID."""
        for col in self.collections:
            if col.id == collection_id:
                return col
        return None
