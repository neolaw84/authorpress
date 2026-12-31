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
    aws_triggers = aws.get("on", aws.get(True))
    aws_call = aws_triggers["workflow_call"]
    assert aws["permissions"]["id-token"] == "write"
    assert aws_call["inputs"]["aws_role_to_assume"]["required"] is True
    assert "AWS_ROLE_TO_ASSUME" not in aws_call.get("secrets", {})

    gcp = yaml.safe_load((wf_dir / "deploy-gcp.yml").read_text(encoding="utf-8"))
    assert gcp["permissions"]["id-token"] == "write"


def test_caller_workflow_templates_valid_yaml() -> None:
    caller_dir = REPO_ROOT / "src" / "authorpress" / "workflows"
    for cdn in ("cloudflare", "aws", "gcp", "bunny"):
        data = yaml.safe_load((caller_dir / f"{cdn}.yml").read_text(encoding="utf-8"))
        assert f"deploy-{cdn}.yml" in data["jobs"]["deploy"]["uses"]

    aws_caller = yaml.safe_load((caller_dir / "aws.yml").read_text(encoding="utf-8"))
    deploy_job = aws_caller["jobs"]["deploy"]
    assert deploy_job["permissions"]["id-token"] == "write"
    assert "aws_role_to_assume" in deploy_job["with"]
    assert "secrets" not in deploy_job
