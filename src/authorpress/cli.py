"""Command-line interface for AuthorPress."""

from __future__ import annotations

from pathlib import Path

import click

from . import __version__
from .audit import audit_site
from .builders import SiteBuilder
from .config import ConfigError
from .content import FrontMatterError
from .delta.media import ExifPolicyError
from .markdown import AccordionSyntaxError
from .scaffold import create_chapter, create_post, init_site
from .server import DevServer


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
    try:
        root = init_site(target_dir, preset=preset, cdn=cdn)
    except FileExistsError as exc:
        raise click.ClickException(str(exc)) from exc
    click.echo(f"Initialized '{preset}' author site at {root} (CDN workflow: {cdn}).")


@cli.command()
@click.option(
    "--root",
    type=click.Path(exists=True, file_okay=False, path_type=Path),
    default=Path("."),
    help="Author site root directory containing site.yaml.",
)
@click.option("--out", type=click.Path(path_type=Path), default=None, help="Output directory.")
@click.option("--full", "full_rebuild", is_flag=True, help="Ignore delta cache and rebuild all.")
@click.option(
    "--include-future",
    is_flag=True,
    help="Include future-dated blog posts and serial chapters.",
)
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

    for warning in result.warnings:
        click.echo(f"[WARNING] {warning}")

    r = result.report
    click.echo(
        f"Built '{result.config.site.title}' -> {result.dist_dir} "
        f"(pages={result.pages_total}, added={len(r.added)}, "
        f"modified={len(r.modified)}, deleted={len(r.deleted)}, skipped={len(r.skipped)})"
    )
    pub = result.published_summary
    click.echo(
        f"Published: {pub.get('posts', 0)} post(s), {pub.get('chapters', 0)} chapter(s), "
        f"{pub.get('minisites', 0)} mini-site(s), {pub.get('pages', 0)} page(s) | "
        f"Skipped: {len(result.skipped_drafts)} draft(s), {len(result.skipped_future)} future-dated"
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
    click.echo(f"Serving {root.resolve()} at http://127.0.0.1:{port} (Ctrl+C to stop)")
    DevServer(root.resolve(), port=port).serve(watch_changes=True)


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
    site_root = root.resolve()
    dist_dir = site_root / "dist"
    base_url = "/"
    config_denylist: list[str] = []
    if (site_root / "site.yaml").exists():
        try:
            from .config import load_site_config

            cfg = load_site_config(site_root)
            base_url = cfg.site.base_url
            config_denylist = list(cfg.opsec.denylist)
        except ConfigError:
            base_url = "/"
    terms = [*config_denylist, *[t.strip() for t in denylist.split(",") if t.strip()]]
    report = audit_site(dist_dir, denylist=terms, base_url=base_url)
    for finding in report.findings:
        click.echo(
            f"[{finding.level.upper()}] ({finding.category}) {finding.path}: {finding.message}"
        )
    if not report.passed:
        raise click.ClickException(
            f"Audit failed: {len(report.errors)} error(s), {len(report.warnings)} warning(s)."
        )
    click.echo(f"Audit passed ({len(report.warnings)} warning(s)).")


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
@click.option(
    "--publish",
    is_flag=True,
    default=False,
    help='Set initial publish_status to "publish" instead of "draft".',
)
def new_post(blog_id: str, title: str, root: Path, publish: bool) -> None:
    """Create a new dated Markdown post in a configured blog."""
    try:
        out_path = create_post(root.resolve(), blog_id, title, publish=publish)
    except (ConfigError, ValueError, FileExistsError) as exc:
        raise click.ClickException(str(exc)) from exc
    click.echo(f"Created post: {out_path}")


@new.command("chapter")
@click.argument("serial_id")
@click.argument("title")
@click.option("--volume", type=int, default=1, show_default=True)
@click.option(
    "--root",
    type=click.Path(exists=True, file_okay=False, path_type=Path),
    default=Path("."),
)
@click.option(
    "--publish",
    is_flag=True,
    default=False,
    help='Set initial publish_status to "publish" instead of "draft".',
)
def new_chapter(serial_id: str, title: str, volume: int, root: Path, publish: bool) -> None:
    """Create a new chapter in a serialized story."""
    try:
        out_path = create_chapter(root.resolve(), serial_id, title, volume=volume, publish=publish)
    except (ConfigError, ValueError, FileExistsError) as exc:
        raise click.ClickException(str(exc)) from exc
    click.echo(f"Created chapter: {out_path}")
