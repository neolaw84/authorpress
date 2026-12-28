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
    requiredSecrets: [
      {
        name: "AWS_ROLE_TO_ASSUME",
        label: "AWS IAM Role ARN",
        required: true,
        description: "IAM Role trusting token.actions.githubusercontent.com for this single repo.",
      },
      {
        name: "AUTHORPRESS_DENYLIST",
        label: "OPSEC Denylist (Optional)",
        required: false,
        description: "Comma-separated private terms checked by `authorpress audit` in CI.",
      },
    ],
    setupSteps: [
      "Create an S3 bucket and attach a CloudFront distribution (Origin Access Control).",
      "Add GitHub's OIDC Identity Provider (token.actions.githubusercontent.com) in AWS IAM.",
      "Create an IAM Role scoped to your single GitHub repository with S3 + CloudFront invalidation rights.",
      "Pass the Role ARN into AWS_ROLE_TO_ASSUME and commit .github/workflows/publish.yml.",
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

export function generatePublishWorkflowYaml(opts: {
  provider: CdnProvider;
  targetName: string;
  region?: string;
  hostname?: string;
  distributionOrUrlMap?: string;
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
      "    secrets: inherit",
      "",
    ].join("\n");
  }

  if (opts.provider === "aws") {
    return [
      "name: Publish Author Site (AWS S3 + CloudFront OIDC)",
      "",
      "on:",
      "  push:",
      '    branches: ["main"]',
      "  pull_request:",
      '    branches: ["main"]',
      scheduleBlock,
      "  workflow_dispatch:",
      "",
      "permissions:",
      "  id-token: write",
      "  contents: read",
      "",
      "jobs:",
      "  deploy:",
      "    uses: neolaw84/authorpress/.github/workflows/deploy-aws.yml@main",
      "    with:",
      `      aws_region: "${opts.region?.trim() || "us-east-1"}"`,
      `      s3_bucket: "${target}"`,
      `      cloudfront_distribution_id: "${opts.distributionOrUrlMap?.trim() || ""}"`,
      "    secrets: inherit",
      "",
    ].join("\n");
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
      "permissions:",
      "  id-token: write",
      "  contents: read",
      "",
      "jobs:",
      "  deploy:",
      "    uses: neolaw84/authorpress/.github/workflows/deploy-gcp.yml@main",
      "    with:",
      `      gcs_bucket: "${target}"`,
      `      url_map_name: "${opts.distributionOrUrlMap?.trim() || ""}"`,
      "    secrets: inherit",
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
    "    secrets: inherit",
    "",
  ].join("\n");
}
