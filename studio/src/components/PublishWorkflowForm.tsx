"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Cloud, Download, ExternalLink, Workflow } from "lucide-react";
import {
  CLOUDFORMATION_TEMPLATE_PATH,
  generatePublishWorkflowYaml,
  getCloudFormationLaunchUrl,
  hasPublicCloudFormationS3Url,
  parseAwsPublishWorkflowYaml,
} from "@/lib/cdn-workflows";

interface PublishWorkflowFormProps {
  workflowYaml?: string;
  repoLabel?: string;
  isLight: boolean;
  mode: "live" | "stage";
  showCloudFormationCard?: boolean;
  onChangeYaml: (nextYaml: string) => void;
}

export function PublishWorkflowForm({
  workflowYaml,
  repoLabel,
  isLight,
  mode,
  showCloudFormationCard = false,
  onChangeYaml,
}: PublishWorkflowFormProps) {
  const parsed = parseAwsPublishWorkflowYaml(workflowYaml);

  const [awsRegion, setAwsRegion] = useState(parsed.awsRegion);
  const [s3Bucket, setS3Bucket] = useState(parsed.s3Bucket);
  const [distributionId, setDistributionId] = useState(parsed.cloudfrontDistributionId);
  const [roleArn, setRoleArn] = useState(parsed.awsRoleToAssume);
  const [siteUrl, setSiteUrl] = useState(parsed.siteUrl);
  const [enableSchedule, setEnableSchedule] = useState(parsed.enableSchedule);
  const [stageNotice, setStageNotice] = useState<string | null>(null);

  useEffect(() => {
    const next = parseAwsPublishWorkflowYaml(workflowYaml);
    setAwsRegion(next.awsRegion);
    setS3Bucket(next.s3Bucket);
    setDistributionId(next.cloudfrontDistributionId);
    setRoleArn(next.awsRoleToAssume);
    setSiteUrl(next.siteUrl);
    setEnableSchedule(next.enableSchedule);
  }, [workflowYaml]);

  function buildNextYaml(overrides?: Partial<{
    awsRegion: string;
    s3Bucket: string;
    distributionId: string;
    roleArn: string;
    siteUrl: string;
    enableSchedule: boolean;
  }>): string {
    return generatePublishWorkflowYaml({
      provider: "aws",
      targetName: overrides?.s3Bucket ?? s3Bucket,
      region: overrides?.awsRegion ?? awsRegion,
      distributionOrUrlMap: overrides?.distributionId ?? distributionId,
      awsRoleToAssume: overrides?.roleArn ?? roleArn,
      siteUrl: overrides?.siteUrl ?? siteUrl,
      enableSchedule: overrides?.enableSchedule ?? enableSchedule,
    });
  }

  function handleFieldChange<K extends "awsRegion" | "s3Bucket" | "distributionId" | "roleArn" | "siteUrl" | "enableSchedule">(
    field: K,
    value: K extends "enableSchedule" ? boolean : string,
  ) {
    if (field === "awsRegion") setAwsRegion(value as string);
    if (field === "s3Bucket") setS3Bucket(value as string);
    if (field === "distributionId") setDistributionId(value as string);
    if (field === "roleArn") setRoleArn(value as string);
    if (field === "siteUrl") setSiteUrl(value as string);
    if (field === "enableSchedule") setEnableSchedule(value as boolean);

    setStageNotice(null);
    if (mode === "live") {
      onChangeYaml(buildNextYaml({ [field]: value }));
    }
  }

  function handleStageClick() {
    const nextYaml = buildNextYaml();
    onChangeYaml(nextYaml);
    setStageNotice("Staged .github/workflows/publish.yml — commit below to deploy.");
  }

  const [repoOwner, repoName] = (repoLabel ?? "").split("/");
  const cfnLaunchUrl = getCloudFormationLaunchUrl({
    region: awsRegion,
    bucketName: s3Bucket,
    githubOwner: repoOwner,
    githubRepo: repoName,
  });
  const isQuickCreate = hasPublicCloudFormationS3Url();

  const inputClass = `mt-1 w-full rounded-md border px-3 py-2 text-xs font-mono ${
    isLight
      ? "border-slate-300 bg-white text-slate-900"
      : "border-slate-700 bg-slate-950 text-slate-100"
  }`;

  return (
    <div className="space-y-4 text-xs">
      {showCloudFormationCard && (
        <div
          className={`rounded-lg border p-3.5 ${
            isLight ? "border-sky-200 bg-sky-50/70" : "border-sky-500/25 bg-sky-500/10"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-semibold text-sky-400">
              <Cloud className="h-3.5 w-3.5" />
              <span>1-Click AWS Infrastructure (CloudFormation)</span>
            </div>
            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
              100% Secretless OIDC
            </span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
            {isQuickCreate
              ? "Opens AWS CloudFormation Quick-Create with the AuthorPress template pre-loaded, then paste the stack outputs below."
              : "Download the AuthorPress CloudFormation template, deploy it once in AWS Console, then paste the stack outputs below."}
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <a
              href={cfnLaunchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md bg-sky-500 px-3 py-1.5 text-[11px] font-semibold text-slate-950 hover:bg-sky-400"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {isQuickCreate ? "Launch CloudFormation Stack" : "Open CloudFormation Console"}
            </a>
            <a
              href={CLOUDFORMATION_TEMPLATE_PATH}
              download="aws-s3-cloudfront.yaml"
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-medium ${
                isLight
                  ? "border-slate-300 bg-white text-slate-800 hover:border-sky-400"
                  : "border-slate-700 bg-slate-950 text-slate-200 hover:border-sky-500/60"
              }`}
            >
              <Download className="h-3.5 w-3.5 text-amber-400" />
              Download YAML
            </a>
          </div>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="text-slate-400">AWS Region (`aws_region`)</span>
          <input
            type="text"
            value={awsRegion}
            onChange={(e) => handleFieldChange("awsRegion", e.target.value)}
            placeholder="ap-southeast-2"
            className={inputClass}
          />
        </label>

        <label className="block">
          <span className="text-slate-400">S3 Bucket Name (`s3_bucket`)</span>
          <input
            type="text"
            value={s3Bucket}
            onChange={(e) => handleFieldChange("s3Bucket", e.target.value)}
            placeholder="my-author-site-bucket"
            className={inputClass}
          />
        </label>

        <label className="block">
          <span className="text-slate-400">
            CloudFront Distribution ID (`cloudfront_distribution_id`)
          </span>
          <input
            type="text"
            value={distributionId}
            onChange={(e) => handleFieldChange("distributionId", e.target.value)}
            placeholder="E142VV4NRNRD7G"
            className={inputClass}
          />
        </label>

        <label className="block">
          <span className="text-slate-400">Live Site URL (Optional `SiteUrl`)</span>
          <input
            type="url"
            value={siteUrl}
            onChange={(e) => handleFieldChange("siteUrl", e.target.value)}
            placeholder="https://d3et9s7xjzjc1z.cloudfront.net"
            className={inputClass}
          />
        </label>

        <label className="block sm:col-span-2">
          <span className="text-slate-400">
            OIDC IAM Role ARN (`aws_role_to_assume` — CloudFormation `RoleArn` Output)
          </span>
          <input
            type="text"
            value={roleArn}
            onChange={(e) => handleFieldChange("roleArn", e.target.value)}
            placeholder="arn:aws:iam::123456789012:role/authorpress-site-github-deployer"
            className={inputClass}
          />
        </label>
      </div>

      <label className="flex items-center gap-2 pt-0.5">
        <input
          type="checkbox"
          checked={enableSchedule}
          onChange={(e) => handleFieldChange("enableSchedule", e.target.checked)}
        />
        <span>Enable Tue/Fri 12:00 UTC scheduled serial cron</span>
      </label>

      {mode === "stage" && (
        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={handleStageClick}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/15 py-2.5 font-semibold text-amber-300 hover:bg-amber-500/25"
          >
            <Workflow className="h-4 w-4" />
            Save Hosting Config to .github/workflows/publish.yml
          </button>

          {stageNotice && (
            <div className="flex items-center gap-1.5 text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{stageNotice}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
