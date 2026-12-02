"""Command-line interface for AuthorPress."""

from __future__ import annotations

from pathlib import Path

import click

from . import __version__
from .builders import SiteBuilder
from .config import ConfigError
from .content import FrontMatterError
from .delta.media import ExifPolicyError
from .markdown import AccordionSyntaxError


@click.group()
@click.version_option(version=__version__, prog_name="authorpress")
def cli() -> None:
    """AuthorPress — Multi-author static publishing engine."""


@cli.command()
@click.argument("target_dir", type=click.Path(path_type=Path))
@click.option(
    "--preset",
    type=click.Choice(["two-blogs-serial", "single-blog-minisites", "minimal"]),
    default="single-blog-minisites",
    show_default=True,
    help="Site topology preset to scaffold.",
)
@click.option(
    "--cdn",
    type=click.Choice(["cloudflare", "aws", "gcp", "bunny"]),
    default="cloudflare",
    show_default=True,
    help="CDN deployment workflow template.",
)
def init(target_dir: Path, preset: str, cdn: str) -> None:
    """Scaffold a new author content repository."""
    click.echo(f"Scaffolding '{preset}' site at {target_dir} for CDN '{cdn}' (coming in Phase 5).")


@cli.command()
@click.option(
    "--root",
    type=click.Path(exists=True, file_okay=False, path_type=Path),
    default=Path("."),
    help="Author site root directory containing site.yaml.",
)
@click.option("--out", type=click.Path(path_type=Path), default=None, help="Output directory.")
@click.option("--full", "full_rebuild", is_flag=True, help="Ignore delta cache and rebuild all.")
@click.option("--include-future", is_flag=True, help="Include future-dated serial chapters.")
@click.option(
    "--emit-changed-urls",
    type=click.Path(path_type=Path),
    default=None,
    help="Write JSON list of changed output paths for surgical CDN purges.",
)
def build(
    root: Path,
    out: Path | None,
    full_rebuild: bool,
    include_future: bool,
    emit_changed_urls: Path | None,
) -> None:
    """Compile site content into dist/ using delta builds."""
    try:
        result = SiteBuilder().build(
            root.resolve(),
            out_dir=out.resolve() if out else None,
            full_rebuild=full_rebuild,
            include_future=include_future,
            emit_changed_urls=emit_changed_urls.resolve() if emit_changed_urls else None,
        )
    except (
        ConfigError,
        FrontMatterError,
        AccordionSyntaxError,
        ExifPolicyError,
        FileNotFoundError,
    ) as exc:
        raise click.ClickException(str(exc)) from exc

    r = result.report
    click.echo(
        f"Built '{result.config.site.title}' -> {result.dist_dir} "
        f"(pages={result.pages_total}, added={len(r.added)}, "
        f"modified={len(r.modified)}, deleted={len(r.deleted)}, skipped={len(r.skipped)})"
    )


@cli.command()
@click.option(
    "--root",
    type=click.Path(exists=True, file_okay=False, path_type=Path),
    default=Path("."),
    help="Author site root directory.",
)
@click.option("--port", type=int, default=4000, show_default=True, help="HTTP port.")
def serve(root: Path, port: int) -> None:
    """Run local preview server with incremental rebuild on save."""
    click.echo(f"Preview server for {root} on port {port} (coming in Phase 5).")


@cli.command()
@click.option(
    "--root",
    type=click.Path(exists=True, file_okay=False, path_type=Path),
    default=Path("."),
    help="Author site root directory.",
)
@click.option(
    "--denylist",
    type=str,
    default="",
    help="Comma-separated sensitive terms that must not appear in dist/.",
)
def audit(root: Path, denylist: str) -> None:
    """Run OPSEC, EXIF, link integrity, and CSS separation checks on dist/."""
    click.echo(f"Audit for {root} denylist='{denylist}' (coming in Phase 5).")


@cli.group()
def new() -> None:
    """Scaffold new blog posts or serial chapters."""


@new.command("post")
@click.argument("blog_id")
@click.argument("title")
@click.option(
    "--root",
    type=click.Path(exists=True, file_okay=False, path_type=Path),
    default=Path("."),
)
def new_post(blog_id: str, title: str, root: Path) -> None:
    """Create a new dated Markdown post in a configured blog."""
    click.echo(f"Scaffold post '{title}' in blog '{blog_id}' under {root} (coming in Phase 5).")


@new.command("chapter")
@click.argument("serial_id")
@click.argument("title")
@click.option("--volume", type=int, default=1, show_default=True)
@click.option(
    "--root",
    type=click.Path(exists=True, file_okay=False, path_type=Path),
    default=Path("."),
)
def new_chapter(serial_id: str, title: str, volume: int, root: Path) -> None:
    """Create a new chapter in a serialized story."""
    click.echo(
        f"Scaffold chapter '{title}' in serial '{serial_id}' vol {volume} under {root} "
        "(coming in Phase 5)."
    )
