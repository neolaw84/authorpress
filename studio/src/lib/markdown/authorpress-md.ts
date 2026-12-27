import MarkdownIt from "markdown-it";
import type StateBlock from "markdown-it/lib/rules_block/state_block.mjs";
import type Token from "markdown-it/lib/token.mjs";

export interface TocEntry {
  level: number;
  text: string;
  id: string;
}

export interface RenderedMarkdown {
  html: string;
  toc: TocEntry[];
  warnings: string[];
  wordCount: number;
  readingMinutes: number;
}

interface FenceSpec {
  lang: string;
  title: string;
  accordion: string;
  open: boolean;
  linenos: boolean;
  hlLines: Set<number>;
  badge: string;
  variant: string;
}

interface FoldNode {
  title: string;
  open: boolean;
  badge: string;
  sourceLine: number;
  items: Array<number | FoldNode>;
}

interface RenderEnv {
  warnings: string[];
  toc: TocEntry[];
  seenHeadingIds: Record<string, number>;
}

const ATTR_PAIR_RE =
  /([a-zA-Z_][a-zA-Z0-9_-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s}]+))/g;

const FOLD_START_RE =
  /^\s*(?:#|\/\/|--|;|\/\*|<!--)?\s*>>>\s*accordion:\s*(.+?)(?:\s*\{([^}]*)\})?\s*(?:\*\/|-->)?\s*$/;

const FOLD_END_RE =
  /^\s*(?:#|\/\/|--|;|\/\*|<!--)?\s*<<<\s*accordion\s*(?:\*\/|-->)?\s*$/;

const ACCORDION_OPEN_RE =
  /^\s*accordion(?:\[([^\]]*)\])?(?:\{([^}]*)\})?\s*$/;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function parseBool(val: string | undefined, fallback = false): boolean {
  if (val === undefined) return fallback;
  return ["1", "true", "yes", "on"].includes(val.trim().toLowerCase());
}

export function parseAttrString(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  ATTR_PAIR_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = ATTR_PAIR_RE.exec(raw)) !== null) {
    const key = match[1].toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? "";
    attrs[key] = val;
  }
  return attrs;
}

function parseHlLines(raw: string): Set<number> {
  const result = new Set<number>();
  for (const part of raw.split(",")) {
    const token = part.trim();
    if (!token) continue;
    if (token.includes("-")) {
      const [startS, endS] = token.split("-", 2);
      const start = Number.parseInt(startS, 10);
      const end = Number.parseInt(endS, 10);
      if (Number.isFinite(start) && Number.isFinite(end) && start <= end) {
        for (let i = start; i <= end; i++) result.add(i);
      }
    } else {
      const n = Number.parseInt(token, 10);
      if (Number.isFinite(n)) result.add(n);
    }
  }
  return result;
}

export function parseFenceInfo(info: string): FenceSpec {
  const stripped = info.trim();
  if (!stripped) {
    return {
      lang: "",
      title: "",
      accordion: "",
      open: false,
      linenos: false,
      hlLines: new Set(),
      badge: "",
      variant: "code",
    };
  }

  const braceIdx = stripped.indexOf("{");
  if (braceIdx === -1) {
    return {
      lang: stripped.split(/\s+/)[0].toLowerCase(),
      title: "",
      accordion: "",
      open: false,
      linenos: false,
      hlLines: new Set(),
      badge: "",
      variant: "code",
    };
  }

  const langPart = stripped.slice(0, braceIdx).trim();
  const lang = langPart ? langPart.split(/\s+/)[0].toLowerCase() : "";
  const endBrace = stripped.lastIndexOf("}");
  const attrRaw =
    endBrace > braceIdx ? stripped.slice(braceIdx + 1, endBrace) : stripped.slice(braceIdx + 1);
  const attrs = parseAttrString(attrRaw);

  return {
    lang,
    title: attrs.title ?? "",
    accordion: attrs.accordion ?? "",
    open: parseBool(attrs.open, false),
    linenos: parseBool(attrs.linenos, false),
    hlLines: parseHlLines(attrs.hl_lines ?? ""),
    badge: attrs.badge ?? "",
    variant: attrs.variant || "code",
  };
}

function extractCodeFolds(
  rawCode: string,
  warnings: string[],
): { cleanLines: string[]; root: FoldNode } {
  const rawLines = rawCode.replace(/\r\n/g, "\n").split("\n");
  if (rawLines.length > 0 && rawLines[rawLines.length - 1] === "") {
    rawLines.pop();
  }

  const cleanLines: string[] = [];
  const root: FoldNode = {
    title: "__root__",
    open: false,
    badge: "",
    sourceLine: 0,
    items: [],
  };
  const stack: FoldNode[] = [root];

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    const lineNo = i + 1;
    const startM = FOLD_START_RE.exec(line);
    if (startM) {
      const title = (startM[1] || "Code Section").trim();
      const attrs = startM[2] ? parseAttrString(startM[2]) : {};
      const node: FoldNode = {
        title,
        open: parseBool(attrs.open, false),
        badge: attrs.badge ?? "",
        sourceLine: lineNo,
        items: [],
      };
      stack[stack.length - 1].items.push(node);
      stack.push(node);
      continue;
    }

    if (FOLD_END_RE.test(line)) {
      if (stack.length <= 1) {
        warnings.push(`Unexpected closing '<<< accordion' at code line ${lineNo}.`);
      } else {
        stack.pop();
      }
      continue;
    }

    const cleanIdx = cleanLines.length;
    cleanLines.push(line);
    stack[stack.length - 1].items.push(cleanIdx);
  }

  while (stack.length > 1) {
    const unclosed = stack.pop()!;
    warnings.push(`Unclosed code accordion '${unclosed.title}' opened at line ${unclosed.sourceLine}.`);
  }

  return { cleanLines, root };
}

function highlightCodeLine(line: string, lang: string): string {
  if (!line) return "";

  // Terminal / syslog highlighting for AuthorPress dossier & log blocks
  if (lang === "terminal" || lang === "syslog" || lang === "log") {
    const tokens =
      /(\b(?:CRITICAL|ERROR|FAIL|FAILED|IMMINENT|SHORTAGE)\b|\b(?:WARN|WARNING|FALLBACK_ROUTE)\b|\b(?:INFO|OK|COMMAND|RESPONSE|RESULT)\b|@[A-Za-z0-9_]+|"[^"]*"|\b\d+(?:\.\d+)?\b)/g;
    let last = 0;
    let out = "";
    let m: RegExpExecArray | null;
    while ((m = tokens.exec(line)) !== null) {
      if (m.index > last) out += escapeHtml(line.slice(last, m.index));
      const tok = m[0];
      if (/^(?:CRITICAL|ERROR|FAIL|FAILED|IMMINENT|SHORTAGE)$/.test(tok)) {
        out += `<span class="tok-crit">${escapeHtml(tok)}</span>`;
      } else if (/^(?:WARN|WARNING|FALLBACK_ROUTE)$/.test(tok)) {
        out += `<span class="tok-warn">${escapeHtml(tok)}</span>`;
      } else if (/^(?:INFO|OK|COMMAND|RESPONSE|RESULT)$/.test(tok)) {
        out += `<span class="tok-kw">${escapeHtml(tok)}</span>`;
      } else if (tok.startsWith("@")) {
        out += `<span class="tok-func">${escapeHtml(tok)}</span>`;
      } else if (tok.startsWith('"')) {
        out += `<span class="tok-str">${escapeHtml(tok)}</span>`;
      } else {
        out += `<span class="tok-num">${escapeHtml(tok)}</span>`;
      }
      last = m.index + tok.length;
    }
    if (last < line.length) out += escapeHtml(line.slice(last));
    return out;
  }

  // General programming / YAML / shell token highlighter
  const generalTokens =
    /(#.*$|\/\/.*$|"[^"\\]*(?:\\.[^"\\]*)*"|'[^'\\]*(?:\\.[^'\\]*)*'|\b(?:def|class|import|from|return|if|elif|else|for|while|in|not|and|or|as|with|try|except|raise|const|let|var|function|async|await|export|type|interface|true|false|null|None|True|False|SELECT|FROM|WHERE)\b|\b\d+(?:\.\d+)?\b)/gm;
  let last = 0;
  let out = "";
  let m: RegExpExecArray | null;
  while ((m = generalTokens.exec(line)) !== null) {
    if (m.index > last) out += escapeHtml(line.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith("#") || tok.startsWith("//")) {
      out += `<span class="tok-com">${escapeHtml(tok)}</span>`;
    } else if (tok.startsWith('"') || tok.startsWith("'")) {
      out += `<span class="tok-str">${escapeHtml(tok)}</span>`;
    } else if (/^\d/.test(tok)) {
      out += `<span class="tok-num">${escapeHtml(tok)}</span>`;
    } else {
      out += `<span class="tok-kw">${escapeHtml(tok)}</span>`;
    }
    last = m.index + tok.length;
  }
  if (last < line.length) out += escapeHtml(line.slice(last));
  return out;
}

function countLinesInFold(node: FoldNode): number {
  let count = 0;
  for (const item of node.items) {
    count += typeof item === "number" ? 1 : countLinesInFold(item);
  }
  return count;
}

function renderFoldItems(
  items: Array<number | FoldNode>,
  cleanLines: string[],
  spec: FenceSpec,
): string {
  const parts: string[] = [];
  for (const item of items) {
    if (typeof item === "number") {
      const displayLine = item + 1;
      const hlClass = spec.hlLines.has(displayLine) ? " is-highlighted" : "";
      const linenoHtml = spec.linenos
        ? `<span class="ap-code-lineno" aria-hidden="true">${displayLine}</span>`
        : "";
      const lineHtml = highlightCodeLine(cleanLines[item] ?? "", spec.lang);
      parts.push(
        `<span class="ap-code-line${hlClass}" data-line="${displayLine}">${linenoHtml}<span class="ap-code-text">${lineHtml || " "}</span></span>`,
      );
    } else {
      const lineCount = countLinesInFold(item);
      const openAttr = item.open ? " open" : "";
      const badgeHtml = item.badge
        ? `<span class="ap-accordion__badge">${escapeHtml(item.badge)}</span>`
        : "";
      const innerHtml = renderFoldItems(item.items, cleanLines, spec);
      parts.push(
        `<details class="ap-code-fold"${openAttr}>` +
          `<summary class="ap-code-fold__summary">` +
          `<span class="ap-code-fold__title">${escapeHtml(item.title)}</span>` +
          badgeHtml +
          `<span class="ap-code-fold__meta">${lineCount} line${lineCount === 1 ? "" : "s"}</span>` +
          `</summary>` +
          `<div class="ap-code-fold__lines">${innerHtml}</div>` +
          `</details>`,
      );
    }
  }
  return parts.join("\n");
}

function renderFenceBlock(rawCode: string, info: string, env: RenderEnv): string {
  const spec = parseFenceInfo(info);

  if (spec.lang === "mermaid") {
    const trimmed = rawCode.trim();
    return (
      `<div class="ap-mermaid" data-mermaid-src="${escapeHtml(trimmed)}">` +
      `<pre class="ap-mermaid-fallback">${escapeHtml(trimmed)}</pre>` +
      `</div>\n`
    );
  }

  const { cleanLines, root } = extractCodeFolds(rawCode, env.warnings);
  const cleanCode = cleanLines.join("\n");
  const linesHtml = renderFoldItems(root.items, cleanLines, spec);
  const langLabel = escapeHtml(spec.lang || "text");
  const titleHtml = spec.title
    ? `<span class="ap-codeblock__title">${escapeHtml(spec.title)}</span>`
    : "";

  const codeBlockHtml =
    `<div class="ap-codeblock" data-lang="${langLabel}">` +
    `<div class="ap-codeblock__header">` +
    `<div class="ap-codeblock__meta"><span class="ap-codeblock__lang">${langLabel}</span>${titleHtml}</div>` +
    `<button type="button" class="ap-copy-btn" data-copy-code="${escapeHtml(cleanCode)}">Copy</button>` +
    `</div>` +
    `<pre class="ap-codeblock__pre"><code class="language-${langLabel}">${linesHtml}</code></pre>` +
    `</div>`;

  if (spec.accordion) {
    const openAttr = spec.open ? " open" : "";
    const badgeHtml = spec.badge
      ? `<span class="ap-accordion__badge">${escapeHtml(spec.badge)}</span>`
      : "";
    return (
      `<details class="ap-accordion ap-accordion--code"${openAttr} data-variant="code">\n` +
      `  <summary class="ap-accordion__summary">\n` +
      `    <span class="ap-accordion__title">${escapeHtml(spec.accordion)}</span>\n` +
      `    ${badgeHtml}\n` +
      `    <span class="ap-accordion__indicator" aria-hidden="true"></span>\n` +
      `  </summary>\n` +
      `  <div class="ap-accordion__body">\n${codeBlockHtml}\n  </div>\n` +
      `</details>\n`
    );
  }

  return `${codeBlockHtml}\n`;
}

function slugifyHeading(text: string, seen: Record<string, number>): string {
  const base =
    text
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, "")
      .replace(/[\s_]+/g, "-")
      .replace(/^-+|-+$/g, "") || "section";
  const count = seen[base] ?? 0;
  seen[base] = count + 1;
  return count === 0 ? base : `${base}-${count}`;
}

function registerAccordionContainer(md: MarkdownIt): void {
  md.block.ruler.before(
    "fence",
    "accordion_container",
    (state: StateBlock, startLine: number, endLine: number, silent: boolean) => {
      const pos = state.bMarks[startLine] + state.tShift[startLine];
      const max = state.eMarks[startLine];
      if (state.sCount[startLine] - state.blkIndent >= 4) return false;

      const src = state.src;
      if (pos >= max || src[pos] !== ":") return false;

      let markerEnd = pos;
      while (markerEnd < max && src[markerEnd] === ":") markerEnd++;
      const markerLen = markerEnd - pos;
      if (markerLen < 3) return false;

      const params = src.slice(markerEnd, max);
      const match = ACCORDION_OPEN_RE.exec(params);
      if (!match) return false;
      if (silent) return true;

      const title = (match[1] || "Details").trim();
      const attrs = match[2] ? parseAttrString(match[2]) : {};

      let nextLine = startLine;
      let autoClosed = false;
      while (nextLine + 1 < endLine) {
        nextLine++;
        const linePos = state.bMarks[nextLine] + state.tShift[nextLine];
        const lineMax = state.eMarks[nextLine];
        if (linePos < lineMax && state.sCount[nextLine] < state.blkIndent) break;
        if (state.sCount[nextLine] - state.blkIndent >= 4) continue;
        if (linePos >= lineMax || src[linePos] !== ":") continue;

        let closeEnd = linePos;
        while (closeEnd < lineMax && src[closeEnd] === ":") closeEnd++;
        if (closeEnd - linePos < markerLen) continue;
        if (src.slice(closeEnd, lineMax).trim() === "") {
          autoClosed = true;
          break;
        }
      }

      const env = state.env as RenderEnv;
      if (!autoClosed && env?.warnings) {
        env.warnings.push(
          `Unclosed prose accordion '${title}' opened at line ${startLine + 1}.`,
        );
      }

      const oldParent = state.parentType;
      const oldLineMax = state.lineMax;
      state.parentType = "container" as StateBlock["parentType"];
      state.lineMax = autoClosed ? nextLine : endLine;

      const openToken = state.push("accordion_open", "details", 1);
      openToken.markup = ":".repeat(markerLen);
      openToken.block = true;
      openToken.map = [startLine, nextLine];
      openToken.meta = {
        title,
        variant: attrs.variant || "default",
        badge: attrs.badge ?? "",
        open: parseBool(attrs.open, false),
        id: attrs.id ?? "",
      };

      state.md.block.tokenize(state, startLine + 1, autoClosed ? nextLine : endLine);

      const closeToken = state.push("accordion_close", "details", -1);
      closeToken.markup = ":".repeat(markerLen);
      closeToken.block = true;

      state.parentType = oldParent;
      state.lineMax = oldLineMax;
      state.line = autoClosed ? nextLine + 1 : endLine;
      return true;
    },
    { alt: ["paragraph", "reference", "blockquote", "list"] },
  );

  md.renderer.rules.accordion_open = (tokens: Token[], idx: number) => {
    const meta = (tokens[idx].meta ?? {}) as {
      title?: string;
      variant?: string;
      badge?: string;
      open?: boolean;
      id?: string;
    };
    const title = meta.title ?? "Details";
    const variant =
      (meta.variant ?? "default").toLowerCase().replace(/[^a-z0-9_-]/g, "") || "default";
    const badgeHtml = meta.badge
      ? `<span class="ap-accordion__badge">${escapeHtml(meta.badge)}</span>`
      : "";
    const openAttr = meta.open ? " open" : "";
    const idAttr = meta.id ? ` id="${escapeHtml(meta.id)}"` : "";
    return (
      `<details class="ap-accordion ap-accordion--${variant}"${idAttr}${openAttr} data-variant="${variant}">\n` +
      `  <summary class="ap-accordion__summary">\n` +
      `    <span class="ap-accordion__title">${escapeHtml(title)}</span>\n` +
      `    ${badgeHtml}\n` +
      `    <span class="ap-accordion__indicator" aria-hidden="true"></span>\n` +
      `  </summary>\n` +
      `  <div class="ap-accordion__body">\n`
    );
  };

  md.renderer.rules.accordion_close = () => "  </div>\n</details>\n";
}

function createMarkdownInstance(): MarkdownIt {
  const md = new MarkdownIt({
    html: false,
    linkify: true,
    typographer: true,
  });

  registerAccordionContainer(md);

  md.renderer.rules.fence = (tokens: Token[], idx: number, _opts, env: RenderEnv) => {
    const token = tokens[idx];
    return renderFenceBlock(token.content, token.info, env);
  };

  md.renderer.rules.hr = () => '<hr class="ap-scene-break" />\n';

  md.renderer.rules.heading_open = (tokens: Token[], idx: number, _opts, env: RenderEnv, self) => {
    const token = tokens[idx];
    const level = Number.parseInt(token.tag.slice(1), 10);
    const inline = tokens[idx + 1];
    const headingText = inline?.content ?? "";
    const id = slugifyHeading(headingText, env.seenHeadingIds);
    token.attrSet("id", id);
    if (level >= 1 && level <= 3 && headingText) {
      env.toc.push({ level, text: headingText, id });
    }
    return self.renderToken(tokens, idx, _opts);
  };

  return md;
}

const sharedMd = createMarkdownInstance();

/**
 * Render AuthorPress Markdown (including :::accordion, in-code folds, mermaid, and scene breaks)
 * safely for client-side live preview.
 */
export function renderAuthorPressMarkdown(bodyMd: string): RenderedMarkdown {
  const env: RenderEnv = {
    warnings: [],
    toc: [],
    seenHeadingIds: {},
  };

  const html = sharedMd.render(bodyMd, env);
  const words = bodyMd.trim() ? bodyMd.trim().split(/\s+/).length : 0;
  const readingMinutes = Math.max(1, Math.round(words / 220));

  return {
    html,
    toc: env.toc,
    warnings: env.warnings,
    wordCount: words,
    readingMinutes,
  };
}
