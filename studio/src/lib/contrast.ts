export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface WcagGrade {
  label: "AAA" | "AA" | "AA Large" | "Fail";
  passAA: boolean;
}

/**
 * Parse #RGB or #RRGGBB hex strings into 0-255 RGB components.
 */
export function parseHexColor(hex: string): RgbColor | null {
  const cleaned = hex.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return {
      r: Number.parseInt(cleaned[0] + cleaned[0], 16),
      g: Number.parseInt(cleaned[1] + cleaned[1], 16),
      b: Number.parseInt(cleaned[2] + cleaned[2], 16),
    };
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return {
      r: Number.parseInt(cleaned.slice(0, 2), 16),
      g: Number.parseInt(cleaned.slice(2, 4), 16),
      b: Number.parseInt(cleaned.slice(4, 6), 16),
    };
  }
  return null;
}

function channelLuminance(c255: number): number {
  const srgb = c255 / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(rgb: RgbColor): number {
  return (
    0.2126 * channelLuminance(rgb.r) +
    0.7152 * channelLuminance(rgb.g) +
    0.0722 * channelLuminance(rgb.b)
  );
}

/**
 * Compute WCAG 2.1 contrast ratio between two hex colors (1 to 21).
 */
export function contrastRatio(fgHex: string, bgHex: string): number | null {
  const fg = parseHexColor(fgHex);
  const bg = parseHexColor(bgHex);
  if (!fg || !bg) return null;

  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Classify a contrast ratio against WCAG 2.1 AA / AAA thresholds for normal text.
 */
export function wcagGrade(ratio: number | null): WcagGrade {
  if (ratio === null) {
    return { label: "Fail", passAA: false };
  }
  if (ratio >= 7) {
    return { label: "AAA", passAA: true };
  }
  if (ratio >= 4.5) {
    return { label: "AA", passAA: true };
  }
  if (ratio >= 3) {
    return { label: "AA Large", passAA: false };
  }
  return { label: "Fail", passAA: false };
}

/**
 * Extract `--ap-*` CSS custom property declarations from a CSS string.
 */
export function extractCssVars(cssText: string): Record<string, string> {
  const vars: Record<string, string> = {};
  const re = /(--ap-[a-z0-9-]+)\s*:\s*([^;}\n]+)\s*;/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(cssText)) !== null) {
    vars[match[1].toLowerCase()] = match[2].trim();
  }
  return vars;
}

function formatTokenBlock(tokens: Record<string, string>): string {
  return Object.entries(tokens)
    .filter(([, val]) => val.trim().length > 0)
    .map(([key, val]) => `    ${key}: ${val};`)
    .join("\n");
}

/**
 * Generate clean AuthorPress CSS for either `extend` (@layer custom) or `replace` mode.
 */
export function buildThemeStylesheet(opts: {
  mode: "extend" | "replace";
  darkTokens: Record<string, string>;
  lightTokens: Record<string, string>;
  readingFont: "serif" | "sans";
  baseStarterCss: string;
}): string {
  const fontRule =
    opts.readingFont === "sans"
      ? "  :root {\n    --ap-font-reading: var(--ap-font-sans);\n  }"
      : "  :root {\n    --ap-font-reading: var(--ap-font-serif);\n  }";

  const darkBlock = `  :root,\n  [data-theme="dark"] {\n${formatTokenBlock(opts.darkTokens)}\n  }`;
  const lightBlock = `  [data-theme="light"] {\n${formatTokenBlock(opts.lightTokens)}\n  }`;

  if (opts.mode === "extend") {
    return [
      "/* AuthorPress Custom Theme Overrides (css_mode: extend) */",
      "@layer custom {",
      fontRule,
      "",
      darkBlock,
      "",
      lightBlock,
      "}",
      "",
    ].join("\n");
  }

  // Replace mode: emit full structural base CSS + custom Dark & Light token overrides
  const trimmedBase = opts.baseStarterCss.trim();
  return [
    "/* AuthorPress Full Standalone Theme (css_mode: replace) */",
    trimmedBase,
    "",
    "/* Custom Reading Font & Palette Overrides */",
    fontRule.replace(/^  /gm, ""),
    "",
    darkBlock.replace(/^  /gm, ""),
    "",
    lightBlock.replace(/^  /gm, ""),
    "",
  ].join("\n");
}
