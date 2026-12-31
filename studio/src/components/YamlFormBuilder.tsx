"use client";

import { useMemo, useState } from "react";
import Ajv2020 from "ajv/dist/2020";
import yaml from "js-yaml";
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  FileSpreadsheet,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { PublishWorkflowForm } from "@/components/PublishWorkflowForm";
import { parseAwsPublishWorkflowYaml } from "@/lib/cdn-workflows";
import { normalizeDenylistTerms } from "@/lib/opsec";
import siteSchema from "@/schemas/site.schema.json";
import serialSchema from "@/schemas/serial.schema.json";
import volumeSchema from "@/schemas/volume.schema.json";

interface YamlFormBuilderProps {
  files: Record<string, string>;
  selectedPath: string;
  repoLabel?: string;
  isLight: boolean;
  onUpdateFile: (path: string, content: string) => void;
  onSelectFile: (path: string) => void;
}

type SiteSectionTab = "identity" | "theme" | "collections" | "opsec";

const ajv = new Ajv2020({ allErrors: true, strict: false });
const validateSite = ajv.compile(siteSchema);
const validateSerial = ajv.compile(serialSchema);
const validateVolume = ajv.compile(volumeSchema);

function dumpYaml(obj: Record<string, unknown>): string {
  return yaml.dump(obj, { lineWidth: -1, noRefs: true, sortKeys: false });
}

function asObj(val: unknown): Record<string, unknown> {
  return val && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};
}

export function YamlFormBuilder({
  files,
  selectedPath,
  repoLabel,
  isLight,
  onUpdateFile,
  onSelectFile,
}: YamlFormBuilderProps) {
  const yamlPaths = useMemo(
    () =>
      Object.keys(files)
        .filter((p) => p.endsWith(".yaml") || p.endsWith(".yml"))
        .sort((a, b) => (a === "site.yaml" ? -1 : b === "site.yaml" ? 1 : a.localeCompare(b))),
    [files],
  );

  const activeYamlPath =
    selectedPath.endsWith(".yaml") || selectedPath.endsWith(".yml")
      ? selectedPath
      : yamlPaths[0] ?? "site.yaml";

  const [rawMode, setRawMode] = useState(false);
  const [siteTab, setSiteTab] = useState<SiteSectionTab>("identity");
  const [newDenylistTerm, setNewDenylistTerm] = useState("");

  const rawText = files[activeYamlPath] ?? "";
  const isPublishWorkflow = activeYamlPath === ".github/workflows/publish.yml";

  const validation = useMemo(() => {
    if (isPublishWorkflow) {
      const wf = parseAwsPublishWorkflowYaml(rawText);
      try {
        const parsed = yaml.load(rawText);
        return {
          parsed:
            parsed && typeof parsed === "object" && !Array.isArray(parsed)
              ? (parsed as Record<string, unknown>)
              : null,
          valid: wf.validYaml && wf.errors.length === 0,
          errors: wf.errors,
        };
      } catch {
        return {
          parsed: null,
          valid: false,
          errors: wf.errors,
        };
      }
    }

    try {
      const parsed = yaml.load(rawText);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return {
          parsed: null as Record<string, unknown> | null,
          valid: false,
          errors: ["Root YAML value must be a mapping object."],
        };
      }

      const fileName = activeYamlPath.split("/").pop() ?? "";
      const validator =
        fileName === "site.yaml"
          ? validateSite
          : fileName === "serial.yaml"
            ? validateSerial
            : fileName === "volume.yaml"
              ? validateVolume
              : null;

      if (!validator) {
        return { parsed: parsed as Record<string, unknown>, valid: true, errors: [] };
      }

      const ok = Boolean(validator(parsed));
      const errors = (validator.errors ?? []).map((err) => {
        const loc = err.instancePath ? err.instancePath.replace(/^\//, "").replace(/\//g, ".") : "root";
        return `${loc}: ${err.message ?? "invalid value"}`;
      });

      return { parsed: parsed as Record<string, unknown>, valid: ok, errors };
    } catch (err) {
      return {
        parsed: null,
        valid: false,
        errors: [err instanceof Error ? err.message : "Invalid YAML syntax."],
      };
    }
  }, [rawText, activeYamlPath]);

  const inputClass = `mt-1 w-full rounded-md border px-2.5 py-1.5 text-xs ${
    isLight
      ? "border-slate-300 bg-white text-slate-900"
      : "border-slate-700 bg-slate-950 text-slate-100"
  }`;

  const cardClass = `rounded-lg border p-4 ${
    isLight ? "border-slate-200 bg-slate-50" : "border-slate-800 bg-slate-900/60"
  }`;

  function updateSectionField(section: string, key: string, value: unknown) {
    if (!validation.parsed) return;
    const nextDoc = { ...validation.parsed };
    const secObj = { ...asObj(nextDoc[section]) };
    if (value === undefined) {
      delete secObj[key];
    } else {
      secObj[key] = value;
    }
    nextDoc[section] = secObj;
    onUpdateFile(activeYamlPath, dumpYaml(nextDoc));
  }

  function updateRootField(key: string, value: unknown) {
    if (!validation.parsed) return;
    const nextDoc = { ...validation.parsed };
    if (value === undefined || value === "") {
      delete nextDoc[key];
    } else {
      nextDoc[key] = value;
    }
    onUpdateFile(activeYamlPath, dumpYaml(nextDoc));
  }

  function updateCollection(index: number, patch: Record<string, unknown>) {
    if (!validation.parsed) return;
    const cols = Array.isArray(validation.parsed.collections)
      ? [...(validation.parsed.collections as Array<Record<string, unknown>>)]
      : [];
    cols[index] = { ...cols[index], ...patch };
    onUpdateFile(activeYamlPath, dumpYaml({ ...validation.parsed, collections: cols }));
  }

  function addCollection(kind: "blog" | "minisite" | "serial") {
    if (!validation.parsed) return;
    const cols = Array.isArray(validation.parsed.collections)
      ? [...(validation.parsed.collections as Array<Record<string, unknown>>)]
      : [];
    const n = cols.length + 1;
    const entry: Record<string, unknown> =
      kind === "blog"
        ? {
            id: `blog-${n}`,
            type: "blog",
            title: `New Blog ${n}`,
            source_dir: `content/blog-${n}`,
            url_prefix: `/blog-${n}/`,
            posts_per_page: 12,
            rss: true,
            publish_status: "publish",
          }
        : kind === "serial"
          ? {
              id: `serial-${n}`,
              type: "serial",
              title: `New Serial ${n}`,
              source_dir: `content/serials/serial-${n}`,
              url_prefix: `/works/serial-${n}/`,
              status: "ongoing",
              publish_status: "publish",
              schedule: "Weekly",
              current_volume: "auto",
            }
          : {
              id: `work-${n}`,
              type: "minisite",
              title: `New Mini-Site ${n}`,
              source_dir: `content/works/work-${n}`,
              url_prefix: `/works/work-${n}/`,
              builder: "standard",
              publish_status: "publish",
            };
    cols.push(entry);
    onUpdateFile(activeYamlPath, dumpYaml({ ...validation.parsed, collections: cols }));
  }

  function removeCollection(index: number) {
    if (!validation.parsed) return;
    const cols = Array.isArray(validation.parsed.collections)
      ? [...(validation.parsed.collections as Array<Record<string, unknown>>)]
      : [];
    cols.splice(index, 1);
    onUpdateFile(activeYamlPath, dumpYaml({ ...validation.parsed, collections: cols }));
  }

  const fileName = activeYamlPath.split("/").pop() ?? "";
  const doc = validation.parsed ?? {};
  const site = asObj(doc.site);
  const author = asObj(doc.author);
  const theme = asObj(doc.theme);
  const navigation = asObj(doc.navigation);
  const opsec = asObj(doc.opsec);
  const integrations = asObj(doc.integrations);
  const collections = Array.isArray(doc.collections)
    ? (doc.collections as Array<Record<string, unknown>>)
    : [];
  const siteDenylist = Array.isArray(opsec.denylist)
    ? normalizeDenylistTerms(
        opsec.denylist.filter((item): item is string => typeof item === "string"),
      )
    : [];

  function handleAddDenylistTerm(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newDenylistTerm.trim();
    if (!trimmed) return;
    updateSectionField(
      "opsec",
      "denylist",
      normalizeDenylistTerms([...siteDenylist, trimmed]),
    );
    setNewDenylistTerm("");
  }

  function handleRemoveDenylistTerm(term: string) {
    updateSectionField(
      "opsec",
      "denylist",
      siteDenylist.filter((item) => item !== term),
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Top Toolbar */}
      <div
        className={`flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-5 py-3 text-xs ${
          isLight ? "border-slate-200 bg-slate-50" : "border-slate-800 bg-slate-900/50"
        }`}
      >
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-amber-400" />
            <span className="font-semibold">Config File:</span>
            <select
              value={activeYamlPath}
              onChange={(e) => onSelectFile(e.target.value)}
              className={`rounded-md border px-2.5 py-1 font-mono text-xs ${
                isLight
                  ? "border-slate-300 bg-white text-slate-900"
                  : "border-slate-700 bg-slate-950 text-slate-100"
              }`}
            >
              {yamlPaths.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              validation.valid
                ? "bg-emerald-500/15 text-emerald-400"
                : "bg-rose-500/15 text-rose-400"
            }`}
          >
            {validation.valid ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5" />
            )}
            {validation.valid
              ? isPublishWorkflow
                ? "AWS OIDC Workflow Valid"
                : "Pydantic Schema Valid"
              : `${validation.errors.length} ${isPublishWorkflow ? "Workflow" : "Schema"} Issue(s)`}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setRawMode((v) => !v)}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium ${
            rawMode
              ? "border-amber-500 bg-amber-500 text-slate-950"
              : isLight
                ? "border-slate-300 bg-white text-slate-700"
                : "border-slate-700 bg-slate-800 text-slate-200"
          }`}
        >
          <Code2 className="h-3.5 w-3.5" />
          {rawMode ? "Back to Form GUI" : "Edit Raw YAML"}
        </button>
      </div>

      {validation.errors.length > 0 && (
        <div className="shrink-0 space-y-1 border-b border-rose-500/30 bg-rose-500/10 px-5 py-2.5 text-xs text-rose-300">
          {validation.errors.slice(0, 5).map((err, i) => (
            <div key={i} className="font-mono">
              &bull; {err}
            </div>
          ))}
        </div>
      )}

      {rawMode || !validation.parsed ? (
        <textarea
          value={rawText}
          onChange={(e) => onUpdateFile(activeYamlPath, e.target.value)}
          spellCheck={false}
          aria-label={`Raw YAML for ${activeYamlPath}`}
          className={`min-h-0 flex-1 resize-none p-5 font-mono text-sm leading-relaxed focus:outline-none ${
            isLight ? "bg-white text-slate-900" : "bg-[#0d121c] text-slate-100"
          }`}
        />
      ) : (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="mx-auto max-w-4xl space-y-5">
            {isPublishWorkflow && (
              <div className={cardClass}>
                <PublishWorkflowForm
                  workflowYaml={rawText}
                  repoLabel={repoLabel}
                  isLight={isLight}
                  mode="live"
                  showCloudFormationCard={true}
                  onChangeYaml={(nextYaml) => onUpdateFile(activeYamlPath, nextYaml)}
                />
              </div>
            )}

            {fileName === "site.yaml" && (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ["identity", "Site & Author"],
                      ["theme", "Theme & Nav"],
                      ["collections", `Collections (${collections.length})`],
                      ["opsec", "OPSEC & Integrations"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSiteTab(id)}
                      className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium ${
                        siteTab === id
                          ? "bg-amber-500 text-slate-950"
                          : isLight
                            ? "bg-slate-200 text-slate-700 hover:bg-slate-300"
                            : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {siteTab === "identity" && (
                  <div className="grid gap-5 md:grid-cols-2">
                    <div className={cardClass}>
                      <h3 className="text-sm font-semibold">Site Settings</h3>
                      <div className="mt-3 space-y-3 text-xs">
                        <label className="block">
                          <span className="text-slate-400">Title</span>
                          <input
                            type="text"
                            value={String(site.title ?? "")}
                            onChange={(e) => updateSectionField("site", "title", e.target.value)}
                            className={inputClass}
                          />
                        </label>
                        <label className="block">
                          <span className="text-slate-400">Canonical Domain</span>
                          <input
                            type="text"
                            value={String(site.domain ?? "")}
                            onChange={(e) => updateSectionField("site", "domain", e.target.value)}
                            className={inputClass}
                          />
                        </label>
                        <div className="grid grid-cols-2 gap-3">
                          <label className="block">
                            <span className="text-slate-400">Base URL</span>
                            <input
                              type="text"
                              value={String(site.base_url ?? "/")}
                              onChange={(e) =>
                                updateSectionField("site", "base_url", e.target.value)
                              }
                              className={inputClass}
                            />
                          </label>
                          <label className="block">
                            <span className="text-slate-400">Language</span>
                            <input
                              type="text"
                              value={String(site.language ?? "en")}
                              onChange={(e) =>
                                updateSectionField("site", "language", e.target.value)
                              }
                              className={inputClass}
                            />
                          </label>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <label className="block">
                            <span className="text-slate-400">Timezone</span>
                            <input
                              type="text"
                              value={String(site.timezone ?? "UTC")}
                              onChange={(e) =>
                                updateSectionField("site", "timezone", e.target.value)
                              }
                              className={inputClass}
                            />
                          </label>
                          <label className="block">
                            <span className="text-slate-400">Storage Prefix</span>
                            <input
                              type="text"
                              value={String(site.storage_prefix ?? "ap_")}
                              onChange={(e) =>
                                updateSectionField("site", "storage_prefix", e.target.value)
                              }
                              className={inputClass}
                            />
                          </label>
                        </div>
                      </div>
                    </div>

                    <div className={cardClass}>
                      <h3 className="text-sm font-semibold">Author / Pseudonym Identity</h3>
                      <div className="mt-3 space-y-3 text-xs">
                        <label className="block">
                          <span className="text-slate-400">Author Name</span>
                          <input
                            type="text"
                            value={String(author.name ?? "")}
                            onChange={(e) => updateSectionField("author", "name", e.target.value)}
                            className={inputClass}
                          />
                        </label>
                        <label className="block">
                          <span className="text-slate-400">Tagline</span>
                          <input
                            type="text"
                            value={String(author.tagline ?? "")}
                            onChange={(e) =>
                              updateSectionField("author", "tagline", e.target.value)
                            }
                            className={inputClass}
                          />
                        </label>
                        <label className="block">
                          <span className="text-slate-400">Bio</span>
                          <textarea
                            rows={3}
                            value={String(author.bio ?? "")}
                            onChange={(e) => updateSectionField("author", "bio", e.target.value)}
                            className={inputClass}
                          />
                        </label>
                        <label className="block">
                          <span className="text-slate-400">Copyright</span>
                          <input
                            type="text"
                            value={String(author.copyright ?? "")}
                            onChange={(e) =>
                              updateSectionField("author", "copyright", e.target.value)
                            }
                            className={inputClass}
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                )}

                {siteTab === "theme" && (
                  <div className="grid gap-5 md:grid-cols-2">
                    <div className={cardClass}>
                      <h3 className="text-sm font-semibold">Theme &amp; BYO-CSS</h3>
                      <div className="mt-3 space-y-3 text-xs">
                        <label className="block">
                          <span className="text-slate-400">Preset</span>
                          <select
                            value={String(theme.preset ?? "slate-amber")}
                            onChange={(e) => updateSectionField("theme", "preset", e.target.value)}
                            className={inputClass}
                          >
                            <option value="slate-amber">slate-amber</option>
                            <option value="archival-ink">archival-ink</option>
                            <option value="minimal-mono">minimal-mono</option>
                          </select>
                        </label>
                        <label className="block">
                          <span className="text-slate-400">CSS Mode (BYO-CSS)</span>
                          <select
                            value={String(theme.css_mode ?? "extend")}
                            onChange={(e) =>
                              updateSectionField("theme", "css_mode", e.target.value)
                            }
                            className={inputClass}
                          >
                            <option value="extend">extend (layer custom CSS on preset)</option>
                            <option value="replace">replace (load ONLY custom_css)</option>
                          </select>
                        </label>
                        <label className="block">
                          <span className="text-slate-400">Default Mode</span>
                          <select
                            value={String(theme.default_mode ?? "dark")}
                            onChange={(e) =>
                              updateSectionField("theme", "default_mode", e.target.value)
                            }
                            className={inputClass}
                          >
                            <option value="dark">dark</option>
                            <option value="light">light</option>
                            <option value="sepia">sepia</option>
                          </select>
                        </label>
                        <label className="flex items-center gap-2 pt-1">
                          <input
                            type="checkbox"
                            checked={theme.allow_mode_toggle !== false}
                            onChange={(e) =>
                              updateSectionField("theme", "allow_mode_toggle", e.target.checked)
                            }
                          />
                          <span>Allow visitor Dark/Light/Sepia toggle</span>
                        </label>
                        <label className="block">
                          <span className="text-slate-400">
                            Custom CSS Files (comma-separated)
                          </span>
                          <input
                            type="text"
                            value={
                              Array.isArray(theme.custom_css)
                                ? theme.custom_css.join(", ")
                                : ""
                            }
                            onChange={(e) => {
                              const list = e.target.value
                                .split(",")
                                .map((s) => s.trim())
                                .filter(Boolean);
                              updateSectionField("theme", "custom_css", list);
                            }}
                            placeholder="assets/css/custom.css"
                            className={`${inputClass} font-mono`}
                          />
                        </label>
                      </div>
                    </div>

                    <div className={cardClass}>
                      <h3 className="text-sm font-semibold">Navigation Layout</h3>
                      <div className="mt-3 space-y-3 text-xs">
                        <label className="block">
                          <span className="text-slate-400">Layout Mode</span>
                          <select
                            value={String(navigation.layout ?? "topbar")}
                            onChange={(e) =>
                              updateSectionField("navigation", "layout", e.target.value)
                            }
                            className={inputClass}
                          >
                            <option value="topbar">topbar</option>
                            <option value="sidebar">sidebar</option>
                            <option value="hybrid">hybrid (topbar + sidebar)</option>
                          </select>
                        </label>
                        <p className="text-[11px] text-slate-400">
                          Topbar links and sidebar sections stay preserved in YAML; switch to{" "}
                          <strong>Edit Raw YAML</strong> to reorder nested nav dropdowns.
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {siteTab === "collections" && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold">Site Collections</h3>
                      <div className="flex gap-2 text-xs">
                        {(["blog", "minisite", "serial"] as const).map((kind) => (
                          <button
                            key={kind}
                            type="button"
                            onClick={() => addCollection(kind)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 font-medium text-amber-300 hover:bg-amber-500/25"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Add {kind}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                      {collections.map((col, idx) => (
                        <div key={`${col.id ?? idx}`} className={`${cardClass} space-y-2.5 text-xs`}>
                          <div className="flex items-center justify-between">
                            <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-400 uppercase">
                              {String(col.type ?? "collection")}
                            </span>
                            <button
                              type="button"
                              onClick={() => removeCollection(idx)}
                              title="Remove collection"
                              className="cursor-pointer rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <label className="block">
                              <span className="text-slate-400">ID</span>
                              <input
                                type="text"
                                value={String(col.id ?? "")}
                                onChange={(e) => updateCollection(idx, { id: e.target.value })}
                                className={`${inputClass} font-mono`}
                              />
                            </label>
                            <label className="block">
                              <span className="text-slate-400">Publish Status</span>
                              <select
                                value={String(col.publish_status ?? "publish")}
                                onChange={(e) =>
                                  updateCollection(idx, { publish_status: e.target.value })
                                }
                                className={inputClass}
                              >
                                <option value="publish">publish</option>
                                <option value="draft">draft</option>
                              </select>
                            </label>
                          </div>

                          <label className="block">
                            <span className="text-slate-400">Title</span>
                            <input
                              type="text"
                              value={String(col.title ?? "")}
                              onChange={(e) => updateCollection(idx, { title: e.target.value })}
                              className={inputClass}
                            />
                          </label>

                          <div className="grid grid-cols-2 gap-2">
                            <label className="block">
                              <span className="text-slate-400">Source Dir</span>
                              <input
                                type="text"
                                value={String(col.source_dir ?? "")}
                                onChange={(e) =>
                                  updateCollection(idx, { source_dir: e.target.value })
                                }
                                className={`${inputClass} font-mono`}
                              />
                            </label>
                            <label className="block">
                              <span className="text-slate-400">URL Prefix</span>
                              <input
                                type="text"
                                value={String(col.url_prefix ?? "")}
                                onChange={(e) =>
                                  updateCollection(idx, { url_prefix: e.target.value })
                                }
                                className={`${inputClass} font-mono`}
                              />
                            </label>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {siteTab === "opsec" && (
                  <div className="grid gap-5 md:grid-cols-2">
                    <div className={cardClass}>
                      <h3 className="text-sm font-semibold">Metadata Hygiene (OPSEC)</h3>
                      <div className="mt-3 space-y-3 text-xs">
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={opsec.strip_exif !== false}
                            onChange={(e) =>
                              updateSectionField("opsec", "strip_exif", e.target.checked)
                            }
                          />
                          <span>Strip EXIF/IPTC/XMP on raster images (`strip_exif`)</span>
                        </label>
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={opsec.strict_exif === true}
                            onChange={(e) =>
                              updateSectionField("opsec", "strict_exif", e.target.checked)
                            }
                          />
                          <span>Fail build if source image has EXIF (`strict_exif`)</span>
                        </label>
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={opsec.emit_generator_meta === true}
                            onChange={(e) =>
                              updateSectionField("opsec", "emit_generator_meta", e.target.checked)
                            }
                          />
                          <span>Emit AuthorPress generator meta tag</span>
                        </label>
                      </div>
                    </div>

                    <div className={cardClass}>
                      <h3 className="text-sm font-semibold">Third-Party Integrations</h3>
                      <div className="mt-3 space-y-3 text-xs">
                        <label className="block">
                          <span className="text-slate-400">Mermaid Mode</span>
                          <select
                            value={String(integrations.mermaid_mode ?? "cdn")}
                            onChange={(e) =>
                              updateSectionField("integrations", "mermaid_mode", e.target.value)
                            }
                            className={inputClass}
                          >
                            <option value="cdn">cdn</option>
                            <option value="bundled">bundled</option>
                            <option value="disabled">disabled</option>
                          </select>
                        </label>
                        <label className="block">
                          <span className="text-slate-400">Google Fonts URL</span>
                          <input
                            type="text"
                            value={String(integrations.google_fonts_url ?? "")}
                            onChange={(e) =>
                              updateSectionField(
                                "integrations",
                                "google_fonts_url",
                                e.target.value,
                              )
                            }
                            placeholder="https://fonts.googleapis.com/css2?..."
                            className={inputClass}
                          />
                        </label>
                        <label className="block">
                          <span className="text-slate-400">AdSense Client ID</span>
                          <input
                            type="text"
                            value={String(integrations.adsense_client_id ?? "")}
                            onChange={(e) =>
                              updateSectionField(
                                "integrations",
                                "adsense_client_id",
                                e.target.value,
                              )
                            }
                            placeholder="ca-pub-xxxxxxxxxxxxxxxx"
                            className={inputClass}
                          />
                        </label>
                      </div>
                    </div>

                    <div className={`${cardClass} md:col-span-2`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold">Identity Denylist (`opsec.denylist`)</h3>
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
                          Synced with OPSEC Guard &amp; CI
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">
                        Declarative list of private terms stored in{" "}
                        <code className="text-amber-300">site.yaml</code> for your private repo and
                        checked automatically by Studio&apos;s OPSEC Guard and{" "}
                        <code className="text-amber-300">authorpress audit</code>.
                      </p>

                      <form onSubmit={handleAddDenylistTerm} className="mt-3 flex gap-2">
                        <input
                          type="text"
                          value={newDenylistTerm}
                          onChange={(e) => setNewDenylistTerm(e.target.value)}
                          placeholder="Real name, personal email, city..."
                          className={`mt-0 flex-1 rounded-md border px-2.5 py-1.5 text-xs ${
                            isLight
                              ? "border-slate-300 bg-white text-slate-900"
                              : "border-slate-700 bg-slate-950 text-slate-100"
                          }`}
                        />
                        <button
                          type="submit"
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add Term
                        </button>
                      </form>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {siteDenylist.length === 0 ? (
                          <span className="text-xs text-slate-500">
                            No denylist terms configured yet.
                          </span>
                        ) : (
                          siteDenylist.map((term) => (
                            <span
                              key={term}
                              className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800/80 px-2.5 py-0.5 text-xs text-slate-200"
                            >
                              <span>{term}</span>
                              <button
                                type="button"
                                onClick={() => handleRemoveDenylistTerm(term)}
                                className="cursor-pointer text-slate-400 hover:text-rose-400"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </span>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            {fileName === "serial.yaml" && (
              <div className={`${cardClass} grid gap-4 text-xs sm:grid-cols-2`}>
                <label className="block">
                  <span className="text-slate-400">Serial Title</span>
                  <input
                    type="text"
                    value={String(doc.title ?? "")}
                    onChange={(e) => updateRootField("title", e.target.value)}
                    className={inputClass}
                  />
                </label>
                <label className="block">
                  <span className="text-slate-400">Subtitle</span>
                  <input
                    type="text"
                    value={String(doc.subtitle ?? "")}
                    onChange={(e) => updateRootField("subtitle", e.target.value)}
                    className={inputClass}
                  />
                </label>
                <label className="block">
                  <span className="text-slate-400">Release Schedule</span>
                  <input
                    type="text"
                    value={String(doc.schedule ?? "")}
                    onChange={(e) => updateRootField("schedule", e.target.value)}
                    className={inputClass}
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-slate-400">Story Status</span>
                    <select
                      value={String(doc.status ?? "ongoing")}
                      onChange={(e) => updateRootField("status", e.target.value)}
                      className={inputClass}
                    >
                      <option value="ongoing">ongoing</option>
                      <option value="completed">completed</option>
                      <option value="hiatus">hiatus</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-slate-400">Publish Status</span>
                    <select
                      value={String(doc.publish_status ?? "publish")}
                      onChange={(e) => updateRootField("publish_status", e.target.value)}
                      className={inputClass}
                    >
                      <option value="publish">publish</option>
                      <option value="draft">draft</option>
                    </select>
                  </label>
                </div>
                <label className="block">
                  <span className="text-slate-400">Current Volume Pin (auto or vol-XX)</span>
                  <input
                    type="text"
                    value={String(doc.current_volume ?? "")}
                    onChange={(e) => updateRootField("current_volume", e.target.value)}
                    placeholder="auto"
                    className={inputClass}
                  />
                </label>
                <label className="block">
                  <span className="text-slate-400">Latest Strategy</span>
                  <select
                    value={String(doc.latest_strategy ?? "sequence")}
                    onChange={(e) => updateRootField("latest_strategy", e.target.value)}
                    className={inputClass}
                  >
                    <option value="sequence">sequence</option>
                    <option value="date">date</option>
                  </select>
                </label>
                <label className="block sm:col-span-2">
                  <span className="text-slate-400">Synopsis</span>
                  <textarea
                    rows={3}
                    value={String(doc.synopsis ?? "")}
                    onChange={(e) => updateRootField("synopsis", e.target.value)}
                    className={inputClass}
                  />
                </label>
              </div>
            )}

            {fileName === "volume.yaml" && (
              <div className={`${cardClass} grid gap-4 text-xs sm:grid-cols-2`}>
                <label className="block">
                  <span className="text-slate-400">Volume Number</span>
                  <input
                    type="number"
                    min={1}
                    value={typeof doc.number === "number" ? doc.number : 1}
                    onChange={(e) =>
                      updateRootField("number", Number.parseInt(e.target.value, 10) || 1)
                    }
                    className={inputClass}
                  />
                </label>
                <label className="block">
                  <span className="text-slate-400">Volume Title</span>
                  <input
                    type="text"
                    value={String(doc.title ?? "")}
                    onChange={(e) => updateRootField("title", e.target.value)}
                    className={inputClass}
                  />
                </label>
                <label className="block">
                  <span className="text-slate-400">Volume Status</span>
                  <select
                    value={String(doc.status ?? "ongoing")}
                    onChange={(e) => updateRootField("status", e.target.value)}
                    className={inputClass}
                  >
                    <option value="ongoing">ongoing</option>
                    <option value="completed">completed</option>
                    <option value="hiatus">hiatus</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-slate-400">Publish Status</span>
                  <select
                    value={String(doc.publish_status ?? "publish")}
                    onChange={(e) => updateRootField("publish_status", e.target.value)}
                    className={inputClass}
                  >
                    <option value="publish">publish</option>
                    <option value="draft">draft</option>
                  </select>
                </label>
                <label className="block sm:col-span-2">
                  <span className="text-slate-400">Synopsis</span>
                  <textarea
                    rows={3}
                    value={String(doc.synopsis ?? "")}
                    onChange={(e) => updateRootField("synopsis", e.target.value)}
                    className={inputClass}
                  />
                </label>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
