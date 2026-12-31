import yaml from "js-yaml";

export type CdnProvider = "cloudflare" | "aws" | "gcp" | "bunny";

export interface CdnSecretSpec {
  name: string;
  label: string;
  required: boolean;
  description: string;
}

export interface CdnGuide {
  id: CdnProvider;
  name: string;
  tagline: string;
  authMethod: string;
  aupNote: string;
  workflowFile: string;
  targetFieldLabel: string;
  targetPlaceholder: string;
  requiredSecrets: CdnSecretSpec[];
  setupSteps: string[];
}

export const CDN_GUIDES: Record<CdnProvider, CdnGuide> = {
  cloudflare: {
    id: "cloudflare",
    name: "Cloudflare Pages / R2",
    tagline: "Zero-egress global edge with built-in content-hash deduplication.",
    authMethod: "Scoped API Token",
    aupNote: "Permits legal consensual adult fiction and mature themes; fast global rollout.",
    workflowFile: "deploy-cloudflare.yml",
    targetFieldLabel: "Pages Project or R2 Bucket",
    targetPlaceholder: "my-author-site",
    requiredSecrets: [
      {
        name: "CLOUDFLARE_API_TOKEN",
        label: "Cloudflare API Token",
        required: true,
        description: "Scoped token with Cloudflare Pages Edit (or R2 Storage Edit) permission.",
      },
      {
        name: "CLOUDFLARE_ACCOUNT_ID",
        label: "Cloudflare Account ID",
        required: true,
        description: "Found on the right sidebar of your Cloudflare Dashboard overview.",
      },
      {
        name: "AUTHORPRESS_DENYLIST",
        label: "OPSEC Denylist (Optional)",
        required: false,
        description: "Comma-separated private terms checked by `authorpress audit` in CI.",
      },
    ],
    setupSteps: [
      "Create a Cloudflare Pages project (or R2 bucket) in your isolated author account.",
      "Generate a scoped API Token (Pages: Edit or R2: Edit) and copy your Account ID.",
      "Encrypt both values into GitHub Actions Secrets via Pass-Through Secrets below.",
      "Commit .github/workflows/publish.yml and click Publish to deploy automatically.",
    ],
  },
  aws: {
    id: "aws",
    name: "AWS S3 + CloudFront (Secretless OIDC)",
    tagline: "Secretless IAM OIDC federation with surgical CloudFront cache invalidation.",
    authMethod: "Secretless OIDC (id-token: write)",
    aupNote: "Core AWS infrastructure; supports high-scale static hosting with zero static keys.",
    workflowFile: "deploy-aws.yml",
    targetFieldLabel: "S3 Bucket Name",
    targetPlaceholder: "my-author-site-bucket",
    requiredSecrets: [],
    setupSteps: [
      "Launch the AuthorPress CloudFormation stack (infra/aws-s3-cloudfront.yaml) in AWS Console — fill in BucketName, GitHubOwner, and GitHubRepo.",
      "CloudFormation atomically creates your Private S3 Bucket, CloudFront Distribution with OAC, directory index rewrite Function, AWS Shield Standard protection, and single-repo OIDC IAM Role — then outputs AwsRegion, BucketName, DistributionId, RoleArn, and SiteUrl.",
      "Paste those outputs directly into .github/workflows/publish.yml via AuthorPress Studio (Publish Setup or YAML GUI) — zero GitHub Actions Secrets required.",
      "Commit .github/workflows/publish.yml to main and click Commit & Publish to deploy automatically.",
    ],
  },
  gcp: {
    id: "gcp",
    name: "GCP Cloud Storage + Cloud CDN (OIDC)",
    tagline: "Workload Identity Federation + gcloud storage rsync delta sync.",
    authMethod: "Secretless OIDC (Workload Identity Federation)",
    aupNote: "Best suited for general or R-rated fiction.",
    workflowFile: "deploy-gcp.yml",
    targetFieldLabel: "GCS Bucket Name",
    targetPlaceholder: "my-author-gcs-bucket",
    requiredSecrets: [
      {
        name: "GCP_WORKLOAD_IDENTITY_PROVIDER",
        label: "Workload Identity Provider",
        required: true,
        description: "Full resource path projects/<num>/locations/global/workloadIdentityPools/.../providers/...",
      },
      {
        name: "GCP_SERVICE_ACCOUNT",
        label: "GCP Service Account Email",
        required: true,
        description: "Service account granted Storage Object Admin and Compute Security Admin (CDN).",
      },
      {
        name: "AUTHORPRESS_DENYLIST",
        label: "OPSEC Denylist (Optional)",
        required: false,
        description: "Comma-separated private terms checked by `authorpress audit` in CI.",
      },
    ],
    setupSteps: [
      "Create a Cloud Storage bucket configured for static website / Load Balancer backend.",
      "Configure a Workload Identity Pool & OIDC Provider for token.actions.githubusercontent.com.",
      "Grant your Service Account bucket sync & optional Cloud CDN URL map invalidation roles.",
      "Store the provider path and service account email via Pass-Through Secrets.",
    ],
  },
  bunny: {
    id: "bunny",
    name: "Bunny.net (Bunny Storage + BunnyCDN)",
    tagline: "Ultra-low-cost global edge with checksum sync and surgical URL purging.",
    authMethod: "Scoped Storage Password + Pull Zone API Key",
    aupNote: "Most permissive AUP for legal adult/NSFW & mature fiction.",
    workflowFile: "deploy-bunny.yml",
    targetFieldLabel: "Bunny Storage Zone",
    targetPlaceholder: "my-author-zone",
    requiredSecrets: [
      {
        name: "BUNNY_STORAGE_PASSWORD",
        label: "Bunny Storage Zone Password",
        required: true,
        description: "Read/Write FTP password from your Bunny Storage Zone settings.",
      },
      {
        name: "BUNNY_API_KEY",
        label: "Bunny Account API Key (Optional Purge)",
        required: false,
        description: "Used for surgical edge cache purging of changed URLs after sync.",
      },
      {
        name: "AUTHORPRESS_DENYLIST",
        label: "OPSEC Denylist (Optional)",
        required: false,
        description: "Comma-separated private terms checked by `authorpress audit` in CI.",
      },
    ],
    setupSteps: [
      "Create a Bunny Storage Zone and connect a BunnyCDN Pull Zone to it.",
      "Copy the Storage Zone FTP Read/Write Password (and Account API Key for edge purge).",
      "Encrypt both secrets directly to GitHub Actions via Pass-Through Secrets below.",
      "Commit .github/workflows/publish.yml and click Publish to sync deltas.",
    ],
  },
};

export const CLOUDFORMATION_TEMPLATE_PATH = "/templates/aws-s3-cloudfront.yaml";

export function hasPublicCloudFormationS3Url(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_CFN_TEMPLATE_S3_URL?.trim());
}

/**
 * Build the AWS CloudFormation Console URL.
 * When NEXT_PUBLIC_CFN_TEMPLATE_S3_URL is configured (a public S3 object URL for
 * infra/aws-s3-cloudfront.yaml), opens 1-click Quick-Create with parameters pre-filled.
 * Otherwise opens the CloudFormation Create Stack (upload template) screen.
 */
export function getCloudFormationLaunchUrl(opts?: {
  region?: string;
  stackName?: string;
  bucketName?: string;
  githubOwner?: string;
  githubRepo?: string;
}): string {
  const region = opts?.region?.trim() || "us-east-1";
  const templateS3Url = process.env.NEXT_PUBLIC_CFN_TEMPLATE_S3_URL?.trim();

  if (!templateS3Url) {
    return `https://${region}.console.aws.amazon.com/cloudformation/home?region=${encodeURIComponent(region)}#/stacks/create/template`;
  }

  const params = new URLSearchParams();
  params.set("templateURL", templateS3Url);
  params.set("stackName", opts?.stackName?.trim() || "authorpress-site");
  if (opts?.bucketName?.trim()) {
    params.set("param_BucketName", opts.bucketName.trim());
  }
  if (opts?.githubOwner?.trim()) {
    params.set("param_GitHubOwner", opts.githubOwner.trim());
  }
  if (opts?.githubRepo?.trim()) {
    params.set("param_GitHubRepo", opts.githubRepo.trim());
  }

  return `https://${region}.console.aws.amazon.com/cloudformation/home?region=${encodeURIComponent(region)}#/stacks/quickcreate?${params.toString()}`;
}

export interface ParsedAwsPublishConfig {
  awsRegion: string;
  s3Bucket: string;
  cloudfrontDistributionId: string;
  awsRoleToAssume: string;
  siteUrl: string;
  enableSchedule: boolean;
  validYaml: boolean;
  isConfigured: boolean;
  errors: string[];
}

export function parseAwsPublishWorkflowYaml(yamlText: string | undefined): ParsedAwsPublishConfig {
  const emptyResult: ParsedAwsPublishConfig = {
    awsRegion: "us-east-1",
    s3Bucket: "",
    cloudfrontDistributionId: "",
    awsRoleToAssume: "",
    siteUrl: "",
    enableSchedule: false,
    validYaml: false,
    isConfigured: false,
    errors: [],
  };

  if (!yamlText || !yamlText.trim()) {
    return {
      ...emptyResult,
      errors: ["Workflow file .github/workflows/publish.yml is not created yet."],
    };
  }

  const siteUrlMatch = /^#\s*site_url:\s*(.+)$/im.exec(yamlText);
  const commentSiteUrl = siteUrlMatch ? siteUrlMatch[1].trim() : "";

  try {
    const parsed = yaml.load(yamlText);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {
        ...emptyResult,
        siteUrl: commentSiteUrl,
        errors: ["Root YAML value must be a mapping object."],
      };
    }

    const doc = parsed as Record<string, unknown>;
    const triggers =
      doc.on && typeof doc.on === "object" && !Array.isArray(doc.on)
        ? (doc.on as Record<string, unknown>)
        : {};
    const jobs =
      doc.jobs && typeof doc.jobs === "object" && !Array.isArray(doc.jobs)
        ? (doc.jobs as Record<string, unknown>)
        : {};
    const deploy =
      jobs.deploy && typeof jobs.deploy === "object" && !Array.isArray(jobs.deploy)
        ? (jobs.deploy as Record<string, unknown>)
        : {};
    const withInputs =
      deploy.with && typeof deploy.with === "object" && !Array.isArray(deploy.with)
        ? (deploy.with as Record<string, unknown>)
        : {};

    const awsRegion =
      typeof withInputs.aws_region === "string" && withInputs.aws_region.trim()
        ? withInputs.aws_region.trim()
        : "us-east-1";
    const s3Bucket =
      typeof withInputs.s3_bucket === "string" ? withInputs.s3_bucket.trim() : "";
    const cloudfrontDistributionId =
      typeof withInputs.cloudfront_distribution_id === "string"
        ? withInputs.cloudfront_distribution_id.trim()
        : "";
    const awsRoleToAssume =
      typeof withInputs.aws_role_to_assume === "string"
        ? withInputs.aws_role_to_assume.trim()
        : "";
    const enableSchedule = Boolean(triggers.schedule);

    const errors: string[] = [];
    if (!s3Bucket) {
      errors.push("jobs.deploy.with.s3_bucket: required private S3 bucket name.");
    }
    if (!awsRoleToAssume) {
      errors.push("jobs.deploy.with.aws_role_to_assume: required IAM OIDC Role ARN.");
    } else if (awsRoleToAssume.includes("123456789012")) {
      errors.push(
        "jobs.deploy.with.aws_role_to_assume: replace the example account ID 123456789012 with your real AWS RoleArn.",
      );
    }

    const isConfigured = Boolean(
      s3Bucket && awsRoleToAssume && !awsRoleToAssume.includes("123456789012"),
    );

    return {
      awsRegion,
      s3Bucket,
      cloudfrontDistributionId,
      awsRoleToAssume,
      siteUrl: commentSiteUrl,
      enableSchedule,
      validYaml: true,
      isConfigured,
      errors,
    };
  } catch (err) {
    return {
      ...emptyResult,
      siteUrl: commentSiteUrl,
      errors: [err instanceof Error ? err.message : "Invalid YAML syntax."],
    };
  }
}

export function generatePublishWorkflowYaml(opts: {
  provider: CdnProvider;
  targetName: string;
  region?: string;
  hostname?: string;
  distributionOrUrlMap?: string;
  awsRoleToAssume?: string;
  siteUrl?: string;
  deployTarget?: "pages" | "r2";
  enableSchedule?: boolean;
}): string {
  const target = opts.targetName.trim() || CDN_GUIDES[opts.provider].targetPlaceholder;
  const scheduleBlock = opts.enableSchedule
    ? `  schedule:\n    - cron: "0 12 * * 2,5" # Tue/Fri 12:00 UTC`
    : `  # Uncomment for scheduled twice-weekly serial releases (Tue/Fri 12:00 UTC):\n  # schedule:\n  #   - cron: "0 12 * * 2,5"`;

  if (opts.provider === "cloudflare") {
    return [
      "name: Publish Author Site (Cloudflare)",
      "",
      "on:",
      "  push:",
      '    branches: ["main"]',
      "  pull_request:",
      '    branches: ["main"]',
      scheduleBlock,
      "  workflow_dispatch:",
      "",
      "jobs:",
      "  deploy:",
      "    uses: neolaw84/authorpress/.github/workflows/deploy-cloudflare.yml@main",
      "    with:",
      `      deploy_target: "${opts.deployTarget || "pages"}"`,
      `      project_or_bucket: "${target}"`,
      "    secrets:",
      "      CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}",
      "      CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}",
      "      AUTHORPRESS_DENYLIST: ${{ secrets.AUTHORPRESS_DENYLIST }}",
      "",
    ].join("\n");
  }

  if (opts.provider === "aws") {
    const cleanSiteUrl = opts.siteUrl?.trim() || "";
    const lines = ["name: Publish Author Site (AWS S3 + CloudFront OIDC)"];
    if (cleanSiteUrl) {
      lines.push(`# site_url: ${cleanSiteUrl}`);
    }
    lines.push(
      "",
      "on:",
      "  push:",
      '    branches: ["main"]',
      "  pull_request:",
      '    branches: ["main"]',
      scheduleBlock,
      "  workflow_dispatch:",
      "",
      "jobs:",
      "  deploy:",
      "    permissions:",
      "      id-token: write",
      "      contents: read",
      "    uses: neolaw84/authorpress/.github/workflows/deploy-aws.yml@main",
      "    with:",
      `      aws_region: "${opts.region?.trim() || "us-east-1"}"`,
      `      s3_bucket: "${target}"`,
      `      cloudfront_distribution_id: "${opts.distributionOrUrlMap?.trim() || ""}"`,
      `      aws_role_to_assume: "${opts.awsRoleToAssume?.trim() || ""}"`,
      "",
    );
    return lines.join("\n");
  }

  if (opts.provider === "gcp") {
    return [
      "name: Publish Author Site (GCP Cloud Storage + Cloud CDN OIDC)",
      "",
      "on:",
      "  push:",
      '    branches: ["main"]',
      "  pull_request:",
      '    branches: ["main"]',
      scheduleBlock,
      "  workflow_dispatch:",
      "",
      "jobs:",
      "  deploy:",
      "    permissions:",
      "      id-token: write",
      "      contents: read",
      "    uses: neolaw84/authorpress/.github/workflows/deploy-gcp.yml@main",
      "    with:",
      `      gcs_bucket: "${target}"`,
      `      url_map_name: "${opts.distributionOrUrlMap?.trim() || ""}"`,
      "    secrets:",
      "      GCP_WORKLOAD_IDENTITY_PROVIDER: ${{ secrets.GCP_WORKLOAD_IDENTITY_PROVIDER }}",
      "      GCP_SERVICE_ACCOUNT: ${{ secrets.GCP_SERVICE_ACCOUNT }}",
      "      AUTHORPRESS_DENYLIST: ${{ secrets.AUTHORPRESS_DENYLIST }}",
      "",
    ].join("\n");
  }

  return [
    "name: Publish Author Site (Bunny.net)",
    "",
    "on:",
    "  push:",
    '    branches: ["main"]',
    "  pull_request:",
    '    branches: ["main"]',
    scheduleBlock,
    "  workflow_dispatch:",
    "",
    "jobs:",
    "  deploy:",
    "    uses: neolaw84/authorpress/.github/workflows/deploy-bunny.yml@main",
    "    with:",
    `      storage_zone: "${target}"`,
    `      cdn_hostname: "${opts.hostname?.trim() || "example.org"}"`,
    "    secrets:",
    "      BUNNY_STORAGE_PASSWORD: ${{ secrets.BUNNY_STORAGE_PASSWORD }}",
    "      BUNNY_API_KEY: ${{ secrets.BUNNY_API_KEY }}",
    "      AUTHORPRESS_DENYLIST: ${{ secrets.AUTHORPRESS_DENYLIST }}",
    "",
  ].join("\n");
}
