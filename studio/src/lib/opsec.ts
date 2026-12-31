import yaml from "js-yaml";
import { parseFrontmatter } from "@/lib/frontmatter";
import { isImageDataUri } from "@/lib/sandbox-fs";

export const DENYLIST_STORAGE_KEY = "authorpress_studio_denylist_v1";

export interface ImageMetadataInspection {
  hadMetadata: boolean;
  tagsFound: string[];
}

export interface StrippedImageResult {
  fileName: string;
  dataUri: string;
  originalBytes: number;
  cleanBytes: number;
  width: number;
  height: number;
  hadMetadata: boolean;
  tagsFound: string[];
}

export interface OpsecIssue {
  path: string;
  severity: "error" | "warning";
  rule: string;
  message: string;
}

export interface OpsecAuditReport {
  issues: OpsecIssue[];
  errorCount: number;
  warningCount: number;
  scannedFiles: number;
  passed: boolean;
}

export function loadLocalDenylist(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(DENYLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === "string")
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function saveLocalDenylist(terms: string[]): void {
  if (typeof window === "undefined") return;
  try {
    const clean = Array.from(new Set(terms.map((t) => t.trim()).filter(Boolean)));
    window.localStorage.setItem(DENYLIST_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Inspect JPEG APP1/APP13 or PNG eXIf/tEXt/iTXt/zTXt metadata segments directly from bytes.
 */
export function inspectImageMetadata(
  buffer: ArrayBuffer,
  mimeType: string,
): ImageMetadataInspection {
  const bytes = new Uint8Array(buffer);
  const tagsFound = new Set<string>();

  // JPEG starts with 0xFF 0xD8
  if (
    (mimeType.includes("jpeg") || mimeType.includes("jpg")) &&
    bytes.length > 4 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8
  ) {
    let offset = 2;
    while (offset + 4 <= bytes.length) {
      if (bytes[offset] !== 0xff) break;
      const marker = bytes[offset + 1];
      if (marker === 0xda || marker === 0xd9) break; // SOS or EOI
      const segLen = (bytes[offset + 2] << 8) | bytes[offset + 3];
      if (segLen < 2) break;

      if (marker === 0xe1) {
        const headerSlice = new TextDecoder().decode(
          bytes.slice(offset + 4, Math.min(bytes.length, offset + 32)),
        );
        if (headerSlice.startsWith("Exif")) {
          tagsFound.add("EXIF");
        } else if (headerSlice.includes("http://ns.adobe.com/xap")) {
          tagsFound.add("XMP");
        } else {
          tagsFound.add("APP1");
        }
      } else if (marker === 0xed) {
        tagsFound.add("IPTC");
      }
      offset += 2 + segLen;
    }
  }

  // PNG signature: 89 50 4E 47 0D 0A 1A 0A
  if (
    mimeType.includes("png") &&
    bytes.length > 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    const decoder = new TextDecoder("ascii");
    let offset = 8;
    while (offset + 8 <= bytes.length) {
      const length =
        ((bytes[offset] << 24) >>> 0) |
        (bytes[offset + 1] << 16) |
        (bytes[offset + 2] << 8) |
        bytes[offset + 3];
      const chunkType = decoder.decode(bytes.slice(offset + 4, offset + 8));
      if (chunkType === "eXIf") tagsFound.add("PNG-eXIf");
      if (chunkType === "tEXt") tagsFound.add("PNG-tEXt");
      if (chunkType === "iTXt") tagsFound.add("PNG-iTXt");
      if (chunkType === "zTXt") tagsFound.add("PNG-zTXt");
      if (chunkType === "IEND") break;
      offset += 12 + length;
    }
  }

  return {
    hadMetadata: tagsFound.size > 0,
    tagsFound: Array.from(tagsFound),
  };
}

/**
 * Decode an image locally in the browser and re-encode via offscreen <canvas>,
 * stripping EXIF, GPS, IPTC, and XMP metadata before anything leaves the device.
 */
export async function stripImageExifInBrowser(file: File): Promise<StrippedImageResult> {
  const buffer = await file.arrayBuffer();
  const inspection = inspectImageMetadata(buffer, file.type || file.name.toLowerCase());

  const blobUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode image file."));
      el.src = blobUrl;
    });

    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("2D canvas context is unavailable.");
    }
    ctx.drawImage(img, 0, 0, width, height);

    const lower = file.name.toLowerCase();
    const outMime =
      file.type === "image/png" || lower.endsWith(".png")
        ? "image/png"
        : file.type === "image/webp" || lower.endsWith(".webp")
          ? "image/webp"
          : "image/jpeg";

    const dataUri =
      outMime === "image/jpeg"
        ? canvas.toDataURL("image/jpeg", 0.92)
        : outMime === "image/webp"
          ? canvas.toDataURL("image/webp", 0.9)
          : canvas.toDataURL("image/png");

    const base64Part = dataUri.split(",")[1] ?? "";
    const cleanBytes = Math.floor((base64Part.length * 3) / 4);

    return {
      fileName: file.name.replace(/[^a-zA-Z0-9._-]/g, "-").toLowerCase(),
      dataUri,
      originalBytes: buffer.byteLength,
      cleanBytes,
      width,
      height,
      hadMetadata: inspection.hadMetadata,
      tagsFound: inspection.tagsFound,
    };
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

function resolveRelativePath(fromFile: string, target: string): string {
  const fromDirParts = fromFile.split("/").slice(0, -1);
  const targetParts = target.split("/");
  const combined = [...fromDirParts];

  for (const part of targetParts) {
    if (!part || part === ".") continue;
    if (part === "..") {
      combined.pop();
    } else {
      combined.push(part);
    }
  }
  return combined.join("/");
}

export function normalizeDenylistTerms(terms: string[]): string[] {
  const cleaned: string[] = [];
  const seen = new Set<string>();
  for (const term of terms) {
    const trimmed = term.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      cleaned.push(trimmed);
      seen.add(key);
    }
  }
  return cleaned;
}

export function getSiteDenylist(siteYamlText: string | undefined): string[] {
  if (!siteYamlText) return [];
  try {
    const parsed = yaml.load(siteYamlText);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return [];
    const doc = parsed as Record<string, unknown>;
    const opsec =
      doc.opsec && typeof doc.opsec === "object" && !Array.isArray(doc.opsec)
        ? (doc.opsec as Record<string, unknown>)
        : null;
    if (!opsec || !Array.isArray(opsec.denylist)) return [];
    return normalizeDenylistTerms(
      opsec.denylist.filter((item): item is string => typeof item === "string"),
    );
  } catch {
    return [];
  }
}

export function setSiteDenylist(siteYamlText: string, terms: string[]): string {
  try {
    const parsed = yaml.load(siteYamlText);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return siteYamlText;
    }
    const doc = { ...(parsed as Record<string, unknown>) };
    const existingOpsec =
      doc.opsec && typeof doc.opsec === "object" && !Array.isArray(doc.opsec)
        ? { ...(doc.opsec as Record<string, unknown>) }
        : {};
    existingOpsec.denylist = normalizeDenylistTerms(terms);
    doc.opsec = existingOpsec;
    return yaml.dump(doc, { lineWidth: -1, noRefs: true, sortKeys: false });
  } catch {
    return siteYamlText;
  }
}

function getDenylistScanText(path: string, content: string): string {
  if (path !== "site.yaml") return content;
  try {
    const parsed = yaml.load(content);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return content;
    const doc = { ...(parsed as Record<string, unknown>) };
    if (doc.opsec && typeof doc.opsec === "object" && !Array.isArray(doc.opsec)) {
      const opsecCopy = { ...(doc.opsec as Record<string, unknown>) };
      delete opsecCopy.denylist;
      doc.opsec = opsecCopy;
    }
    return yaml.dump(doc, { lineWidth: -1, noRefs: true, sortKeys: false });
  } catch {
    return content;
  }
}

/**
 * Scan workspace files for OPSEC denylist terms, inline CSS, legacy draft keys,
 * WIP markers, broken relative .md links, and empty image alt attributes.
 */
export function runOpsecAudit(
  files: Record<string, string>,
  denylist: string[],
): OpsecAuditReport {
  const issues: OpsecIssue[] = [];
  const cleanDenylist = normalizeDenylistTerms(denylist);
  let scannedFiles = 0;

  for (const [path, content] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
    if (isImageDataUri(content)) continue;
    scannedFiles += 1;

    // 1. Denylist terms across all non-binary files (excluding site.yaml's own opsec.denylist list)
    const lowerContent = getDenylistScanText(path, content).toLowerCase();
    for (const term of cleanDenylist) {
      if (lowerContent.includes(term.toLowerCase())) {
        issues.push({
          path,
          severity: "error",
          rule: "denylist-match",
          message: `Denylist term "${term}" appears in ${path}.`,
        });
      }
    }

    // 2. Legacy draft: key check in YAML or Markdown frontmatter
    if (path.endsWith(".yaml") || path.endsWith(".yml")) {
      if (/^\s*draft\s*:/m.test(content)) {
        issues.push({
          path,
          severity: "error",
          rule: "legacy-draft-key",
          message: 'Legacy "draft:" key found; use publish_status: "draft" | "publish".',
        });
      }
    }

    if (path.endsWith(".md")) {
      const parsed = parseFrontmatter(content);
      if (/^\s*draft\s*:/m.test(parsed.rawYaml)) {
        issues.push({
          path,
          severity: "error",
          rule: "legacy-draft-key",
          message: 'Legacy "draft:" key in frontmatter; use publish_status: "draft" | "publish".',
        });
      }

      // 3. Inline CSS prohibition
      if (/<style[\s>]/i.test(content) || /\sstyle\s*=\s*["']/i.test(content)) {
        issues.push({
          path,
          severity: "error",
          rule: "inline-css",
          message: 'Inline <style> tag or style="..." attribute violates strict CSS separation.',
        });
      }

      // 4. WIP / stub markers on published Markdown files
      const isDraft = parsed.frontmatter.publish_status === "draft";
      if (!isDraft) {
        const wipMatch = /\b(?:TODO|TBD|FIXME|WIP:)\b|\[INSERT\b/i.exec(parsed.body);
        if (wipMatch) {
          issues.push({
            path,
            severity: "warning",
            rule: "wip-marker",
            message: `Published document contains WIP marker "${wipMatch[0]}".`,
          });
        }
      }

      // 5. Broken relative .md links
      const mdLinkRe = /(?<!!)\[[^\]]*\]\(([^)\s]+)\)/g;
      let linkMatch: RegExpExecArray | null;
      while ((linkMatch = mdLinkRe.exec(parsed.body)) !== null) {
        const rawHref = linkMatch[1].split("#")[0].split("?")[0];
        if (
          !rawHref ||
          rawHref.startsWith("http://") ||
          rawHref.startsWith("https://") ||
          rawHref.startsWith("/") ||
          rawHref.startsWith("mailto:")
        ) {
          continue;
        }
        if (rawHref.endsWith(".md")) {
          const resolved = resolveRelativePath(path, rawHref);
          if (!Object.prototype.hasOwnProperty.call(files, resolved)) {
            issues.push({
              path,
              severity: "warning",
              rule: "broken-md-link",
              message: `Relative link target "${rawHref}" (resolved "${resolved}") does not exist in workspace.`,
            });
          }
        }
      }

      // 6. Empty image alt text
      if (/!\[\s*\]\([^)]+\)/.test(parsed.body)) {
        issues.push({
          path,
          severity: "warning",
          rule: "missing-alt-text",
          message: "Markdown image is missing descriptive alt text (![](...)).",
        });
      }
    }
  }

  const errorCount = issues.filter((i) => i.severity === "error").length;
  const warningCount = issues.filter((i) => i.severity === "warning").length;

  return {
    issues,
    errorCount,
    warningCount,
    scannedFiles,
    passed: errorCount === 0,
  };
}
