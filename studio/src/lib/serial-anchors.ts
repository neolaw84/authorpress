import yaml from "js-yaml";
import { parseFrontmatter } from "@/lib/frontmatter";

export interface ResolvedChapter {
  path: string;
  slug: string;
  number: number;
  title: string;
  volumeSlug: string;
  volumeNumber: number;
  volumeTitle: string;
  publishDate: string | null;
  publishStatus: "draft" | "publish";
  summary: string;
}

export interface ResolvedVolume {
  slug: string;
  number: number;
  title: string;
  status: string;
  publishStatus: "draft" | "publish";
  chapters: ResolvedChapter[];
}

export interface SerialResolution {
  serialRoot: string;
  title: string;
  subtitle: string;
  schedule: string;
  status: string;
  volumes: ResolvedVolume[];
  entryChapter: ResolvedChapter | null;
  currentVolume: ResolvedVolume | null;
  currentVolumeStart: ResolvedChapter | null;
  latestChapter: ResolvedChapter | null;
  publishedCount: number;
  draftCount: number;
  futureCount: number;
}

/**
 * Return the serial root folder (e.g. "content/serials/ashes-of-meridian") if path belongs to one.
 */
export function extractSerialRoot(path: string): string | null {
  const match = /^(content\/serials\/[^/]+)(?:\/|$)/.exec(path.replace(/\\/g, "/"));
  return match ? match[1] : null;
}

function extractLeadingInt(name: string, fallback: number): number {
  const m = /(\d+)/.exec(name);
  return m ? Number.parseInt(m[1], 10) : fallback;
}

function loadYamlObject(raw: string | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = yaml.load(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Ignore malformed YAML cleanly during live typing
  }
  return {};
}

function normalizeDateMs(raw: unknown): { iso: string | null; ms: number | null } {
  if (raw === null || raw === undefined || raw === "") {
    return { iso: null, ms: null };
  }
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime())
      ? { iso: null, ms: null }
      : { iso: raw.toISOString().slice(0, 10), ms: raw.getTime() };
  }
  const str = String(raw).trim();
  if (!str) return { iso: null, ms: null };
  const parsed = Date.parse(str.length === 10 ? `${str}T00:00:00Z` : str);
  return Number.isNaN(parsed) ? { iso: str, ms: null } : { iso: str.slice(0, 10), ms: parsed };
}

/**
 * Resolve volumes, publish-date gating, and AuthorPress's 3 mandatory serial anchors
 * directly from the active workspace file map.
 */
export function resolveSerialAnchors(
  files: Record<string, string>,
  serialRoot: string,
  options?: { includeFuture?: boolean; now?: Date },
): SerialResolution {
  const includeFuture = options?.includeFuture ?? false;
  const nowMs = (options?.now ?? new Date()).getTime();
  const rootPrefix = serialRoot.replace(/\/+$/, "") + "/";

  const serialYaml = loadYamlObject(files[`${rootPrefix}serial.yaml`]);
  const title = String(serialYaml.title || serialRoot.split("/").pop() || "Serial");
  const subtitle = String(serialYaml.subtitle || "");
  const schedule = String(serialYaml.schedule || "");
  const status = String(serialYaml.status || "ongoing");
  const currentVolumePinned = String(serialYaml.current_volume || "auto");
  const latestStrategy = String(serialYaml.latest_strategy || "sequence");

  // Discover volumes under serialRoot
  const volumeSlugs = new Set<string>();
  for (const path of Object.keys(files)) {
    if (!path.startsWith(rootPrefix)) continue;
    const rel = path.slice(rootPrefix.length);
    const parts = rel.split("/");
    if (parts.length >= 2 && parts[0].startsWith("vol-")) {
      volumeSlugs.add(parts[0]);
    }
  }

  let draftCount = 0;
  let futureCount = 0;
  const rawVolumes: ResolvedVolume[] = [];

  for (const volSlug of Array.from(volumeSlugs).sort()) {
    const volPrefix = `${rootPrefix}${volSlug}/`;
    const volYaml = loadYamlObject(files[`${volPrefix}volume.yaml`]);
    const volNumber =
      typeof volYaml.number === "number"
        ? volYaml.number
        : extractLeadingInt(volSlug, 1);
    const volTitle = String(volYaml.title || `Volume ${volNumber}`);
    const volStatus = String(volYaml.status || "ongoing");
    const volPubStatus = volYaml.publish_status === "draft" ? "draft" : "publish";

    const chapters: ResolvedChapter[] = [];
    const chapterPaths = Object.keys(files)
      .filter((p) => p.startsWith(volPrefix) && /^ch-\d+\.md$/i.test(p.slice(volPrefix.length)))
      .sort();

    for (const chPath of chapterPaths) {
      const slug = chPath.slice(volPrefix.length).replace(/\.md$/i, "");
      const { frontmatter } = parseFrontmatter(files[chPath] ?? "");
      const chStatus = frontmatter.publish_status === "draft" ? "draft" : "publish";
      const chNumber =
        typeof frontmatter.number === "number"
          ? frontmatter.number
          : extractLeadingInt(slug, chapters.length + 1);
      const chTitle = String(frontmatter.title || `Chapter ${chNumber}`);
      const { iso, ms } = normalizeDateMs(frontmatter.publish_date);

      if (volPubStatus === "draft" || chStatus === "draft") {
        draftCount += 1;
        continue;
      }
      if (!includeFuture && ms !== null && ms > nowMs) {
        futureCount += 1;
        continue;
      }

      chapters.push({
        path: chPath,
        slug,
        number: chNumber,
        title: chTitle,
        volumeSlug: volSlug,
        volumeNumber: volNumber,
        volumeTitle: volTitle,
        publishDate: iso,
        publishStatus: chStatus,
        summary: String(frontmatter.summary || ""),
      });
    }

    chapters.sort((a, b) => a.number - b.number || a.slug.localeCompare(b.slug));
    if (chapters.length > 0) {
      rawVolumes.push({
        slug: volSlug,
        number: volNumber,
        title: volTitle,
        status: volStatus,
        publishStatus: volPubStatus,
        chapters,
      });
    }
  }

  rawVolumes.sort((a, b) => a.number - b.number || a.slug.localeCompare(b.slug));
  const timeline = rawVolumes.flatMap((v) => v.chapters);

  const entryChapter = timeline[0] ?? null;

  let currentVolume: ResolvedVolume | null = null;
  if (currentVolumePinned && currentVolumePinned !== "auto") {
    currentVolume = rawVolumes.find((v) => v.slug === currentVolumePinned) ?? null;
  }
  if (!currentVolume && rawVolumes.length > 0) {
    currentVolume = rawVolumes[rawVolumes.length - 1];
  }

  const currentVolumeStart = currentVolume?.chapters[0] ?? null;

  let latestChapter: ResolvedChapter | null = timeline[timeline.length - 1] ?? null;
  if (latestStrategy === "date" && timeline.length > 0) {
    latestChapter = [...timeline].sort((a, b) => {
      const da = a.publishDate ?? "";
      const db = b.publishDate ?? "";
      return da.localeCompare(db);
    })[timeline.length - 1];
  }

  return {
    serialRoot,
    title,
    subtitle,
    schedule,
    status,
    volumes: rawVolumes,
    entryChapter,
    currentVolume,
    currentVolumeStart,
    latestChapter,
    publishedCount: timeline.length,
    draftCount,
    futureCount,
  };
}
