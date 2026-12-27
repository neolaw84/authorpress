import yaml from "js-yaml";

export type DocKind = "post" | "chapter" | "minisite" | "page" | "other";

export interface FrontmatterResult {
  frontmatter: Record<string, unknown>;
  rawYaml: string;
  body: string;
  hasFrontmatter: boolean;
  error?: string;
}

const FM_RE = /^\ufeff?---\s*\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n|$)/;

/**
 * Split YAML front-matter and Markdown body from a raw document string.
 */
export function parseFrontmatter(raw: string): FrontmatterResult {
  const match = FM_RE.exec(raw);
  if (!match) {
    return {
      frontmatter: {},
      rawYaml: "",
      body: raw.replace(/^\ufeff/, "").trimStart(),
      hasFrontmatter: false,
    };
  }

  const rawYaml = match[1];
  const body = raw.slice(match[0].length).replace(/^\r?\n/, "");
  try {
    const parsed = yaml.load(rawYaml);
    if (parsed === null || parsed === undefined) {
      return { frontmatter: {}, rawYaml, body, hasFrontmatter: true };
    }
    if (typeof parsed !== "object" || Array.isArray(parsed)) {
      return {
        frontmatter: {},
        rawYaml,
        body,
        hasFrontmatter: true,
        error: "Front-matter must be a YAML mapping.",
      };
    }
    return {
      frontmatter: parsed as Record<string, unknown>,
      rawYaml,
      body,
      hasFrontmatter: true,
    };
  } catch (err) {
    return {
      frontmatter: {},
      rawYaml,
      body,
      hasFrontmatter: true,
      error: err instanceof Error ? err.message : "Invalid YAML front-matter.",
    };
  }
}

/**
 * Serialize a front-matter object and Markdown body back into a single file string.
 */
export function serializeFrontmatter(
  frontmatter: Record<string, unknown>,
  body: string,
): string {
  const cleanedEntries = Object.entries(frontmatter).filter(([, val]) => val !== undefined);
  if (cleanedEntries.length === 0) {
    return body;
  }
  const dumped = yaml
    .dump(Object.fromEntries(cleanedEntries), {
      lineWidth: -1,
      noRefs: true,
      sortKeys: false,
    })
    .trimEnd();

  const normalizedBody = body.replace(/^\r?\n+/, "");
  return normalizedBody ? `---\n${dumped}\n---\n\n${normalizedBody}` : `---\n${dumped}\n---\n`;
}

/**
 * Infer AuthorPress document kind from its relative repository path.
 */
export function detectDocumentKind(path: string): DocKind {
  const norm = path.replace(/\\/g, "/");
  if (/^content\/serials\/.+\/ch-\d+\.md$/i.test(norm)) {
    return "chapter";
  }
  if (/^content\/works\/.+\.md$/i.test(norm)) {
    return "minisite";
  }
  if (/^content\/pages\/.+\.md$/i.test(norm)) {
    return "page";
  }
  if (/^content\/.+\.md$/i.test(norm)) {
    return "post";
  }
  return "other";
}
