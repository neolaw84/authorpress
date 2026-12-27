"""Tests for AuthorPress CLI entry points."""

from __future__ import annotations

from pathlib import Path

from click.testing import CliRunner

from authorpress import __version__
from authorpress.cli import cli


def test_cli_version_and_help() -> None:
    runner = CliRunner()
    res_ver = runner.invoke(cli, ["--version"])
    assert res_ver.exit_code == 0
    assert __version__ in res_ver.output

    res_help = runner.invoke(cli, ["--help"])
    assert res_help.exit_code == 0
    for cmd in ("init", "build", "serve", "audit", "new"):
        assert cmd in res_help.output


def test_cli_build_loads_valid_config(tmp_path: Path) -> None:
    (tmp_path / "site.yaml").write_text(
        """
site:
  title: "CLI Test Site"
  domain: "https://cli.test"
author:
  name: "Tester"
""",
        encoding="utf-8",
    )
    runner = CliRunner()
    res = runner.invoke(cli, ["build", "--root", str(tmp_path)])
    assert res.exit_code == 0
    assert "CLI Test Site" in res.output


def test_cli_build_fails_on_missing_config(tmp_path: Path) -> None:
    runner = CliRunner()
    res = runner.invoke(cli, ["build", "--root", str(tmp_path)])
    assert res.exit_code != 0
    assert "Configuration file not found" in res.output


def test_cli_init_build_new_and_audit_flow(tmp_path: Path) -> None:
    runner = CliRunner()
    site_dir = tmp_path / "my-site"
    res_init = runner.invoke(
        cli, ["init", str(site_dir), "--preset", "two-blogs-serial", "--cdn", "aws"]
    )
    assert res_init.exit_code == 0

    res_post = runner.invoke(
        cli, ["new", "post", "articles", "New Engineering Essay", "--root", str(site_dir)]
    )
    assert res_post.exit_code == 0

    res_pub_post = runner.invoke(
        cli,
        ["new", "post", "articles", "Published Essay", "--publish", "--root", str(site_dir)],
    )
    assert res_pub_post.exit_code == 0

    res_ch = runner.invoke(
        cli,
        ["new", "chapter", "main-serial", "Aftermath", "--volume", "1", "--root", str(site_dir)],
    )
    assert res_ch.exit_code == 0

    res_pub_ch = runner.invoke(
        cli,
        [
            "new",
            "chapter",
            "main-serial",
            "Published Chapter",
            "--volume",
            "1",
            "--publish",
            "--root",
            str(site_dir),
        ],
    )
    assert res_pub_ch.exit_code == 0

    res_build = runner.invoke(cli, ["build", "--root", str(site_dir)])
    assert res_build.exit_code == 0
    assert "Published: 1 post(s), 1 chapter(s), 0 mini-site(s), 0 page(s)" in res_build.output
    assert "Skipped: 6 draft(s), 0 future-dated" in res_build.output

    res_audit = runner.invoke(cli, ["audit", "--root", str(site_dir)])
    assert res_audit.exit_code == 0
    assert "Audit passed" in res_audit.output


def test_cli_build_prints_autodiscover_warnings(tmp_path: Path) -> None:
    (tmp_path / "site.yaml").write_text(
        """
site:
  title: "Warn Site"
  domain: "https://warn.test"
author:
  name: "Tester"
auto_discover_minisites: "content/works"
""",
        encoding="utf-8",
    )
    (tmp_path / "content" / "works" / "empty-wip").mkdir(parents=True)
    runner = CliRunner()
    res = runner.invoke(cli, ["build", "--root", str(tmp_path)])
    assert res.exit_code == 0
    assert "[WARNING] Skipped auto-discovered mini-site 'content/works/empty-wip'" in res.output
