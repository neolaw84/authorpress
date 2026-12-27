"""YAML configuration loader with contextual validation diagnostics."""

from __future__ import annotations

from pathlib import Path

import yaml
from pydantic import ValidationError

from .models import SiteConfig


class ConfigError(Exception):
    """Raised when site.yaml is missing, malformed YAML, or fails schema validation."""


def load_site_config(site_root: Path, config_name: str = "site.yaml") -> SiteConfig:
    """Load and validate site.yaml from site_root."""
    config_path = site_root / config_name
    if not config_path.exists():
        raise ConfigError(f"Configuration file not found: {config_path}")

    raw_text = config_path.read_text(encoding="utf-8")
    try:
        data = yaml.safe_load(raw_text)
    except yaml.YAMLError as exc:
        raise ConfigError(f"Invalid YAML syntax in {config_path}: {exc}") from exc

    if not isinstance(data, dict):
        raise ConfigError(f"Expected mapping at root of {config_path}, got {type(data).__name__}.")

    try:
        return SiteConfig.model_validate(data)
    except ValidationError as exc:
        details = "; ".join(
            f"{'.'.join(str(p) for p in err['loc']) or 'root'}: {err['msg']}"
            for err in exc.errors()
        )
        raise ConfigError(f"Invalid configuration in {config_path}: {details}") from exc
