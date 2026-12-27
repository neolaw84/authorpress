"""Open/Closed builder registry and author plugin loader."""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

from .base import BaseBuilder
from .dossier_builder import DossierBuilder
from .minisite_builder import StandardMiniSiteBuilder

BUILDER_REGISTRY: dict[str, type[BaseBuilder]] = {
    "standard": StandardMiniSiteBuilder,
    "dossier": DossierBuilder,
}


def register_builder(name: str, builder_cls: type[BaseBuilder]) -> None:
    """Register a custom mini-site archetype builder class."""
    BUILDER_REGISTRY[name.strip().lower()] = builder_cls


def get_builder(name: str) -> BaseBuilder:
    """Instantiate a registered builder, falling back to StandardMiniSiteBuilder."""
    key = name.strip().lower() if name else "standard"
    builder_cls = BUILDER_REGISTRY.get(key, StandardMiniSiteBuilder)
    return builder_cls()


def load_plugins(plugin_paths: list[str], site_root: Path) -> None:
    """Dynamically load author-local Python plugin files (which call register_builder)."""
    for idx, rel in enumerate(plugin_paths):
        p = (site_root / rel).resolve()
        if not p.exists():
            raise FileNotFoundError(f"Configured plugin file not found: {p}")
        mod_name = f"authorpress_user_plugin_{idx}_{p.stem}"
        spec = importlib.util.spec_from_file_location(mod_name, p)
        if spec is None or spec.loader is None:
            raise ImportError(f"Could not load plugin module from {p}")
        module = importlib.util.module_from_spec(spec)
        sys.modules[mod_name] = module
        spec.loader.exec_module(module)
