"""YAML front-matter parser and Pydantic metadata models for content files."""

from __future__ import annotations

import re
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Literal
from zoneinfo import ZoneInfo

import yaml
from pydantic import BaseModel, Field, ValidationError, model_validator

PublishStatus = Literal["draft", "publish"]


def _reject_legacy_draft_key(data: Any, replacement: str) -> Any:
    """Reject removed `draft:` key so legacy drafts are never silently published."""
    if isinstance(data, dict) and "draft" in data:
        raise ValueError(f"The 'draft' field has been removed; use '{replacement}' instead.")
    return data

_FM_RE = re.compile(r"^\ufeff?---\s*\r?\n(.*?)\r?\n---\s*(?:\r?\n|$)", re.DOTALL)


class FrontMatterError(ValueError):
    """Raised when a Markdown file's YAML front-matter is invalid."""


def parse_frontmatter(raw_text: str, source_path: Path | None = None) -> tuple[dict[str, Any], str]:
    """Extract YAML front-matter and body prose from a Markdown file."""
    match = _FM_RE.match(raw_text)
    if not match:
        return {}, raw_text.lstrip("\ufeff").strip()

    fm_raw = match.group(1)
    body = raw_text[match.end() :].strip()
    try:
        parsed = yaml.safe_load(fm_raw)
    except yaml.YAMLError as exc:
        loc = f" in {source_path}" if source_path else ""
        raise FrontMatterError(f"Invalid YAML front-matter{loc}: {exc}") from exc

    if parsed is None:
        return {}, body
    if not isinstance(parsed, dict):
        loc = f" in {source_path}" if source_path else ""
        raise FrontMatterError(
            f"Expected mapping in front-matter{loc}, got {type(parsed).__name__}."
        )
    return parsed, body


def get_zone(tz_name: str) -> timezone | ZoneInfo:
    """Return timezone object for tz_name (using timezone.utc fast-path for UTC)."""
    if tz_name.upper() == "UTC":
        return timezone.utc
    return ZoneInfo(tz_name)


def normalize_datetime(value: datetime | date | str, tz_name: str = "UTC") -> datetime:
    """Convert date, naive datetime, or ISO string into a timezone-aware datetime."""
    tz = get_zone(tz_name)
    if isinstance(value, str):
        parsed = datetime.fromisoformat(value)
    elif isinstance(value, datetime):
        parsed = value
    elif isinstance(value, date):
        parsed = datetime(value.year, value.month, value.day, 0, 0, 0)
    else:
        raise TypeError(f"Unsupported date value: {value!r}")

    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=tz)
    return parsed.astimezone(tz)


def validate_model[T: BaseModel](model_cls: type[T], data: dict[str, Any], path: Path) -> T:
    """Validate a metadata dict against a Pydantic model with file path context."""
    try:
        return model_cls.model_validate(data)
    except ValidationError as exc:
        details = "; ".join(
            f"{'.'.join(str(p) for p in err['loc']) or 'root'}: {err['msg']}"
            for err in exc.errors()
        )
        raise FrontMatterError(f"Invalid metadata in {path}: {details}") from exc


class PostMeta(BaseModel):
    """Front-matter schema for a blog post."""

    title: str = Field(..., min_length=1)
    date: datetime | date | str
    type: str = "Post"
    subtitle: str = ""
    summary: str = ""
    tags: list[str] = Field(default_factory=list)
    category: str = ""
    publish_status: PublishStatus = "publish"
    image: str = ""
    image_alt: str = ""
    image_caption: str = ""
    author: str = ""
    slug: str = ""

    @model_validator(mode="before")
    @classmethod
    def _reject_draft(cls, data: Any) -> Any:
        return _reject_legacy_draft_key(data, 'publish_status: "draft" | "publish"')


class MiniSiteMeta(BaseModel):
    """Front-matter schema for a standalone mini-site work."""

    id: str = ""
    title: str = ""
    subtitle: str = ""
    badge: str = "Free Edition"
    builder: str = ""
    cover_type: Literal["dossier", "image"] = "dossier"
    cover_image: str = ""
    cover_offset_class: str = ""
    stamp: str = ""
    dossier_ref: str = ""
    dossier_footer: str = ""
    tags: list[str] = Field(default_factory=list)
    synopsis: str = ""
    primary_action_label: str = "Read Online"
    excerpt_title: str = ""
    excerpt_buy_label: str = "Read Full Work"
    excerpt_html: str = ""
    date: str = ""
    publish_status: PublishStatus = "publish"

    @model_validator(mode="before")
    @classmethod
    def _reject_draft(cls, data: Any) -> Any:
        return _reject_legacy_draft_key(data, 'publish_status: "draft" | "publish"')


class SerialMeta(BaseModel):
    """Schema for serial.yaml metadata."""

    title: str = ""
    subtitle: str = ""
    synopsis: str = ""
    badge: str = "Serialized Fiction"
    cover_type: Literal["dossier", "image"] = "dossier"
    cover_image: str = ""
    stamp: str = "SERIAL"
    tags: list[str] = Field(default_factory=list)
    status: Literal["ongoing", "completed", "hiatus"] | None = None
    publish_status: PublishStatus = "publish"
    schedule: str = ""
    current_volume: str = ""
    latest_strategy: Literal["sequence", "date"] | None = None

    @model_validator(mode="before")
    @classmethod
    def _reject_draft(cls, data: Any) -> Any:
        return _reject_legacy_draft_key(data, 'publish_status: "draft" | "publish"')


class VolumeMeta(BaseModel):
    """Schema for volume.yaml inside a serial volume directory."""

    number: int = Field(..., ge=1)
    title: str = Field(..., min_length=1)
    subtitle: str = ""
    synopsis: str = ""
    status: Literal["ongoing", "completed", "hiatus"] = "ongoing"
    publish_status: PublishStatus = "publish"

    @model_validator(mode="before")
    @classmethod
    def _reject_draft(cls, data: Any) -> Any:
        return _reject_legacy_draft_key(data, 'publish_status: "draft" | "publish"')


class ChapterMeta(BaseModel):
    """Front-matter schema for a serial chapter."""

    number: int | None = Field(default=None, ge=1)
    title: str = Field(..., min_length=1)
    publish_date: datetime | date | str | None = None
    publish_status: PublishStatus = "publish"
    author_note: str = ""
    author_note_position: Literal["top", "bottom"] = "top"
    summary: str = ""

    @model_validator(mode="before")
    @classmethod
    def _reject_draft(cls, data: Any) -> Any:
        return _reject_legacy_draft_key(data, 'publish_status: "draft" | "publish"')


class CatalogItem(BaseModel):
    """Schema for external/commercial catalog entries (e.g., Kindle books)."""

    id: str = Field(..., min_length=1)
    title: str = Field(..., min_length=1)
    subtitle: str = ""
    badge: str = "Book"
    type: Literal["kindle", "external"] = "external"
    url: str = Field(..., min_length=1)
    cover_type: Literal["dossier", "image"] = "image"
    cover_image: str = ""
    cover_offset_class: str = ""
    stamp: str = ""
    dossier_ref: str = ""
    dossier_footer: str = ""
    tags: list[str] = Field(default_factory=list)
    synopsis: str = ""
    primary_action_label: str = "Get Book"
    excerpt_title: str = ""
    excerpt_buy_url: str = ""
    excerpt_buy_label: str = "Continue Reading"
    excerpt_html: str = ""


class PageMeta(BaseModel):
    """Front-matter schema for standalone pages (e.g., About, FAQ)."""

    title: str = Field(..., min_length=1)
    subtitle: str = ""
    description: str = ""
    slug: str = ""
    publish_status: PublishStatus = "publish"

    @model_validator(mode="before")
    @classmethod
    def _reject_draft(cls, data: Any) -> Any:
        return _reject_legacy_draft_key(data, 'publish_status: "draft" | "publish"')
