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


def test_cli_subcommands_smoke(tmp_path: Path) -> None:
    runner = CliRunner()
    assert runner.invoke(cli, ["init", str(tmp_path / "out")]).exit_code == 0
    assert runner.invoke(cli, ["serve", "--root", str(tmp_path)]).exit_code == 0
    assert runner.invoke(cli, ["audit", "--root", str(tmp_path)]).exit_code == 0
    res_post = runner.invoke(cli, ["new", "post", "blog", "Hello", "--root", str(tmp_path)])
    assert res_post.exit_code == 0
    assert (
        runner.invoke(cli, ["new", "chapter", "serial", "Ch1", "--root", str(tmp_path)]).exit_code
        == 0
    )
