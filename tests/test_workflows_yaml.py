"""Tests validating all Engine CI, Reusable CDN, and caller GitHub Actions YAML files."""

from __future__ import annotations

from pathlib import Path

import yaml

REPO_ROOT = Path(__file__).resolve().parent.parent


def test_reusable_and_ci_workflows_valid_yaml() -> None:
    wf_dir = REPO_ROOT / ".github" / "workflows"
    expected = {
        "ci.yml",
        "deploy-cloudflare.yml",
        "deploy-aws.yml",
        "deploy-gcp.yml",
        "deploy-bunny.yml",
    }
    assert expected <= {p.name for p in wf_dir.glob("*.yml")}

    for name in expected:
        data = yaml.safe_load((wf_dir / name).read_text(encoding="utf-8"))
        assert isinstance(data, dict)
        # PyYAML parses unquoted YAML 1.1 `on:` key as boolean True
        triggers = data.get("on", data.get(True))
        assert triggers is not None
        if name.startswith("deploy-"):
            assert "workflow_call" in triggers

    aws = yaml.safe_load((wf_dir / "deploy-aws.yml").read_text(encoding="utf-8"))
    assert aws["permissions"]["id-token"] == "write"

    gcp = yaml.safe_load((wf_dir / "deploy-gcp.yml").read_text(encoding="utf-8"))
    assert gcp["permissions"]["id-token"] == "write"


def test_caller_workflow_templates_valid_yaml() -> None:
    caller_dir = REPO_ROOT / "src" / "authorpress" / "workflows"
    for cdn in ("cloudflare", "aws", "gcp", "bunny"):
        data = yaml.safe_load((caller_dir / f"{cdn}.yml").read_text(encoding="utf-8"))
        assert f"deploy-{cdn}.yml" in data["jobs"]["deploy"]["uses"]
