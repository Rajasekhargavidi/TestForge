"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Camera, ChevronDown, ChevronUp, Eye, FileDown, FileUp, ImageDown, Link2, Loader2, Play, Trash2, X } from "lucide-react";
import VisualDiffCard from "@/components/VisualDiffCard";
import type { BaselineInfo, VisualRun, VisualRunMode } from "@/types";

const BROWSERS = ["chromium", "firefox", "webkit"] as const;

export default function VisualPage() {
  // Quick-capture form
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [project, setProject] = useState("default");
  const [browser, setBrowser] = useState<string>("chromium");
  const [masks, setMasks] = useState("");
  const [customSpec, setCustomSpec] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Auth & popup handling
  const [showAuthPanel,   setShowAuthPanel]   = useState(false);
  const [authUrl,         setAuthUrl]         = useState("");
  const [authWaitMs,      setAuthWaitMs]      = useState(2000);
  const [popupSelectors,  setPopupSelectors]  = useState(
    "#onetrust-accept-btn-handler\n#CybotCookiebotDialogBodyButtonAccept\n[aria-label='Accept All']\n.cc-btn.cc-allow\nbutton:has-text('Accept All')\nbutton:has-text('Got it')"
  );

  // Uploaded document → extracted URLs
  const [sourceFile, setSourceFile] = useState<string | null>(null);
  const [extractedUrls, setExtractedUrls] = useState<string[]>([]);
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Run state
  const [running, setRunning] = useState<VisualRunMode | null>(null);
  const [log, setLog] = useState("");
  const logRef = useRef<HTMLPreElement>(null);

  // Review state
  const [runs, setRuns] = useState<VisualRun[]>([]);
  const [selected, setSelected] = useState<VisualRun | null>(null);
  const [baselines, setBaselines] = useState<BaselineInfo[]>([]);

  const refreshRuns = useCallback(async (selectId?: string) => {
    const res = await fetch("/api/visual/runs");
    if (!res.ok) return;
    const data: VisualRun[] = await res.json();
    setRuns(data);
    if (selectId) setSelected(data.find((r) => r.runId === selectId) ?? data[0] ?? null);
    else setSelected((prev) => (prev ? data.find((r) => r.runId === prev.runId) ?? data[0] ?? null : data[0] ?? null));
  }, []);

  const refreshBaselines = useCallback(async () => {
    const res = await fetch("/api/visual/baselines");
    if (res.ok) setBaselines(await res.json());
  }, []);

  useEffect(() => { refreshRuns(); refreshBaselines(); }, [refreshRuns, refreshBaselines]);

  useEffect(() => {
    logRef.current?.scrollTo(0, logRef.current.scrollHeight);
  }, [log]);

  const onFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setExtracting(true);
    setExtractError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/visual/extract", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to read file");
      if (!data.urls?.length) throw new Error(`No URLs found in ${file.name}`);
      setSourceFile(file.name + (data.truncated ? " (first 30 URLs)" : ""));
      setExtractedUrls(data.urls);
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : String(err));
      setSourceFile(null);
      setExtractedUrls([]);
    } finally {
      setExtracting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const clearUpload = () => {
    setSourceFile(null);
    setExtractedUrls([]);
    setExtractError(null);
  };

  const startRun = async (mode: VisualRunMode) => {
    if (running) return;
    setRunning(mode);
    setLog("");
    try {
      const maskList = masks.split(",").map((m) => m.trim()).filter(Boolean);
      const authOpts = authUrl.trim()
        ? {
            authUrl:        authUrl.trim(),
            authWaitMs,
            popupSelectors: popupSelectors.split("\n").map(s => s.trim()).filter(Boolean),
          }
        : {
            popupSelectors: popupSelectors.split("\n").map(s => s.trim()).filter(Boolean),
          };
      const body = customSpec.trim()
        ? {
            files: [{ path: "tests/custom.spec.ts", content: customSpec, description: "Custom visual spec" }],
            project, browser, mode,
          }
        : extractedUrls.length
          ? { urls: extractedUrls, masks: maskList, project, browser, mode, ...authOpts }
          : {
              url, name: name || undefined,
              masks: maskList,
              project, browser, mode,
              ...authOpts,
            };

      const res = await fetch("/api/visual/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const reader = res.body?.getReader();
      if (!reader) throw new Error("No response stream");
      const decoder = new TextDecoder();
      let buffer = "";
      let newRunId: string | undefined;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const event = JSON.parse(line);
            if (event.type === "chunk") setLog((l) => l + event.text);
            else if (event.type === "status") setLog((l) => l + `\n▸ ${event.message}\n`);
            else if (event.type === "error") setLog((l) => l + `\n❌ ${event.message}\n`);
            else if (event.type === "result") newRunId = event.data?.runId;
          } catch { /* ignore malformed lines */ }
        }
      }
      await refreshRuns(newRunId);
      await refreshBaselines();
    } catch (err) {
      setLog((l) => l + `\n❌ ${err instanceof Error ? err.message : String(err)}\n`);
    } finally {
      setRunning(null);
    }
  };

  const review = async (key: string, action: "approve" | "reject") => {
    if (!selected) return;
    const res = await fetch("/api/visual/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ runId: selected.runId, key, action }),
    });
    if (res.ok) setSelected(await res.json());
  };

  const triage = async (key: string) => {
    if (!selected) return;
    const res = await fetch("/api/visual/triage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ runId: selected.runId, key }),
    });
    if (res.ok) {
      const detail = await fetch(`/api/visual/runs?runId=${selected.runId}`);
      if (detail.ok) setSelected(await detail.json());
    } else {
      const err = await res.json().catch(() => ({ error: "Triage failed" }));
      alert(err.error ?? "Triage failed");
    }
  };

  const removeRun = async (runId: string) => {
    await fetch(`/api/visual/runs?runId=${runId}`, { method: "DELETE" });
    await refreshRuns();
  };

  const clearAllRuns = async () => {
    if (!confirm("Delete ALL run records (captured current screenshots and diffs)? Baselines are kept.")) return;
    await fetch("/api/visual/runs?all=true", { method: "DELETE" });
    setSelected(null);
    await refreshRuns();
  };

  const removeBaseline = async (proj: string, key?: string) => {
    const label = key ? `baseline "${key}"` : `ALL baselines in project "${proj}"`;
    if (!confirm(`Delete ${label}? Future runs will have nothing to compare against until you capture a new baseline.`)) return;
    await fetch(`/api/visual/baselines?project=${encodeURIComponent(proj)}${key ? `&key=${encodeURIComponent(key)}` : ""}`, { method: "DELETE" });
    await refreshBaselines();
  };

  const inputStyle = {
    background: "rgba(255,255,255,0.04)",
    border: "1px solid var(--border-subtle)",
  } as const;

  return (
    <div className="min-h-screen">
      {/* Header */}
      <header className="glass sticky top-0 z-50" style={{ borderBottom: "1px solid var(--border-subtle)" }}>
        <div className="max-w-[1440px] mx-auto px-6 py-4 flex items-center gap-3">
          <Link href="/" className="flex items-center gap-1.5 text-slate-400 hover:text-slate-200 transition-colors text-sm mr-2">
            <ArrowLeft size={15} /> Back
          </Link>
          <div className="w-px h-5 bg-white/10" />
          <Eye size={18} className="text-amber-400" />
          <h1 className="text-slate-100 font-semibold tracking-tight">Visual Testing</h1>
          <span className="text-xs text-slate-500 ml-1">Percy-style visual regression — capture, compare, review</span>
        </div>
      </header>

      <main className="max-w-[1440px] mx-auto px-6 py-8 space-y-8">
        {/* ── Capture ──────────────────────────────────────────────── */}
        <section className="glass rounded-2xl p-6" style={{ border: "1px solid var(--border-subtle)" }}>
          <div className="flex items-center gap-2 mb-4">
            <Camera size={16} className="text-amber-400" />
            <h2 className="text-slate-100 font-semibold text-sm">Capture snapshots</h2>
          </div>

          {!customSpec.trim() && (
            <div className="grid grid-cols-1 md:grid-cols-[2fr_1fr_1fr_1fr] gap-3">
              <input
                value={url} onChange={(e) => setUrl(e.target.value)}
                placeholder={extractedUrls.length ? "URLs come from the uploaded file" : "https://your-app.example.com/page"}
                disabled={extractedUrls.length > 0}
                className="rounded-lg px-3 py-2 text-sm text-slate-200 placeholder-slate-600 outline-none focus:border-indigo-500/50 disabled:opacity-40"
                style={inputStyle}
              />
              <input
                value={name} onChange={(e) => setName(e.target.value)}
                placeholder="Snapshot name"
                disabled={extractedUrls.length > 0}
                className="rounded-lg px-3 py-2 text-sm text-slate-200 placeholder-slate-600 outline-none disabled:opacity-40"
                style={inputStyle}
              />
              <input
                value={project} onChange={(e) => setProject(e.target.value)}
                placeholder="Project"
                className="rounded-lg px-3 py-2 text-sm text-slate-200 placeholder-slate-600 outline-none"
                style={inputStyle}
              />
              <select
                value={browser} onChange={(e) => setBrowser(e.target.value)}
                className="rounded-lg px-3 py-2 text-sm text-slate-200 outline-none"
                style={inputStyle}
              >
                {BROWSERS.map((b) => <option key={b} value={b} className="bg-slate-900">{b}</option>)}
              </select>
              <input
                value={masks} onChange={(e) => setMasks(e.target.value)}
                placeholder="Mask selectors (comma-separated, e.g. .timestamp, #ad-banner)"
                className="md:col-span-4 rounded-lg px-3 py-2 text-sm text-slate-200 placeholder-slate-600 outline-none"
                style={inputStyle}
              />
            </div>
          )}

          {/* ── Auth & Popup Handling ─────────────────────────────────── */}
          {!customSpec.trim() && (
            <div className="mt-4 rounded-xl overflow-hidden" style={{ border: "1px solid var(--border-subtle)" }}>
              <button
                onClick={() => setShowAuthPanel(v => !v)}
                className="w-full flex items-center gap-2 px-4 py-2.5 text-left transition-colors hover:bg-white/2"
                style={{ background: "rgba(99,102,241,0.04)" }}
              >
                <span className="text-xs font-semibold text-slate-400 tracking-wide flex-1 flex items-center gap-2">
                  <Camera size={13} className="text-indigo-400" />
                  Auth &amp; Popup Handling
                  {authUrl.trim() && (
                    <span className="text-[10px] font-bold text-indigo-400 px-1.5 py-0.5 rounded-full bg-indigo-500/10">Auth set</span>
                  )}
                </span>
                {showAuthPanel
                  ? <ChevronUp size={14} className="text-slate-600 shrink-0" />
                  : <ChevronDown size={14} className="text-slate-600 shrink-0" />
                }
              </button>
              {showAuthPanel && (
                <div className="px-4 pb-4 pt-3 space-y-4" style={{ borderTop: "1px solid var(--border-subtle)" }}>
                  {/* Auth URL */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                      Access Token / Auth URL
                      <span className="font-normal text-slate-600 normal-case">(visited first — sets session cookies)</span>
                    </label>
                    <input
                      type="url"
                      value={authUrl}
                      onChange={e => setAuthUrl(e.target.value)}
                      placeholder="https://your-app.com/auth/login?token=abc123"
                      className="w-full rounded-lg px-3 py-2 text-sm text-slate-200 placeholder-slate-600 outline-none"
                      style={inputStyle}
                    />
                    <div className="flex items-center gap-2 text-xs text-slate-600">
                      <span>Wait after auth:</span>
                      <input
                        type="number" value={authWaitMs} min={0} step={500}
                        onChange={e => setAuthWaitMs(Number(e.target.value))}
                        className="w-24 rounded-lg px-2 py-1 text-xs text-slate-200 outline-none"
                        style={inputStyle}
                      />
                      <span>ms</span>
                    </div>
                  </div>

                  {/* Popup selectors */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Popup Dismiss Selectors
                      <span className="ml-1 font-normal text-slate-600 normal-case">(CSS or Playwright text selectors — one per line)</span>
                    </label>
                    <textarea
                      value={popupSelectors}
                      onChange={e => setPopupSelectors(e.target.value)}
                      rows={5}
                      className="w-full rounded-lg px-3 py-2 text-xs font-mono text-slate-300 placeholder-slate-600 outline-none resize-none"
                      style={inputStyle}
                    />
                    <p className="text-[11px] text-slate-600">
                      After each page loads, the first visible matching element is clicked to dismiss the popup.
                      Add <code className="text-indigo-400 bg-indigo-500/10 px-1 rounded">button:has-text("Accept")</code> for text-based buttons.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Upload a document with URLs (Excel / PDF / Word / CSV) */}
          {!customSpec.trim() && (
            <div className="mt-3">
              <div className="flex items-center gap-3 flex-wrap">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.xlsm,.csv,.pdf,.docx,.doc,.txt,.md"
                  className="hidden"
                  onChange={(e) => onFileSelected(e.target.files?.[0])}
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={extracting || running !== null}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium text-sky-300 hover:text-sky-100 transition-colors disabled:opacity-50"
                  style={{ background: "rgba(56,189,248,0.08)", border: "1px solid rgba(56,189,248,0.3)" }}
                >
                  {extracting ? <Loader2 size={13} className="animate-spin" /> : <FileUp size={13} />}
                  {extracting ? "Reading file…" : "Upload URL list (Excel / PDF / Word / CSV)"}
                </button>
                {sourceFile && (
                  <span className="flex items-center gap-2 text-xs text-slate-400">
                    <Link2 size={12} className="text-sky-400" />
                    {extractedUrls.length} URL{extractedUrls.length > 1 ? "s" : ""} from <span className="text-slate-300">{sourceFile}</span>
                    <button onClick={clearUpload} className="text-slate-500 hover:text-red-400 transition-colors" title="Clear uploaded URLs">
                      <X size={13} />
                    </button>
                  </span>
                )}
                {extractError && <span className="text-xs text-red-400">{extractError}</span>}
              </div>

              {extractedUrls.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {extractedUrls.map((u) => (
                    <span
                      key={u}
                      className="flex items-center gap-1.5 max-w-full px-2 py-1 rounded-full text-[11px] text-slate-300"
                      style={{ background: "rgba(255,255,255,0.04)", border: "1px solid var(--border-subtle)" }}
                    >
                      <span className="truncate max-w-[340px]">{u}</span>
                      <button
                        onClick={() => setExtractedUrls((list) => list.filter((x) => x !== u))}
                        className="text-slate-500 hover:text-red-400 transition-colors shrink-0"
                        title="Remove this URL"
                      >
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          <button
            onClick={() => setShowAdvanced(!showAdvanced)}
            className="mt-3 text-xs text-slate-500 hover:text-slate-300 transition-colors"
          >
            {showAdvanced ? "▾" : "▸"} Advanced: paste a custom Playwright spec (uses visualSnapshot from ../visual.helper)
          </button>
          {showAdvanced && (
            <textarea
              value={customSpec} onChange={(e) => setCustomSpec(e.target.value)}
              rows={8}
              placeholder={`import { test } from "@playwright/test";\nimport { visualSnapshot } from "../visual.helper";\n\ntest("visual: dashboard", async ({ page }) => {\n  await page.goto("https://your-app/login");\n  await page.fill("#user", "demo");\n  // ... your steps ...\n  await visualSnapshot(page, "dashboard", { mask: [".clock"] });\n});`}
              className="mt-2 w-full rounded-lg px-3 py-2 text-xs font-mono text-slate-200 placeholder-slate-600 outline-none"
              style={inputStyle}
            />
          )}

          <div className="mt-4 flex items-center gap-3 flex-wrap">
            <button
              onClick={() => startRun("baseline")}
              disabled={running !== null || (!url.trim() && !customSpec.trim() && !extractedUrls.length)}
              className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold text-white transition-all disabled:opacity-40 bg-gradient-to-br from-cyan-500 to-sky-600 hover:from-cyan-400 hover:to-sky-500 shadow-md shadow-cyan-900/30"
            >
              {running === "baseline" ? <Loader2 size={15} className="animate-spin" /> : <ImageDown size={15} />}
              {running === "baseline" ? "Capturing baseline…" : "1 · Capture Baseline"}
            </button>
            <button
              onClick={() => startRun("current")}
              disabled={running !== null || (!url.trim() && !customSpec.trim() && !extractedUrls.length)}
              className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold text-white transition-all disabled:opacity-40 bg-gradient-to-br from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 shadow-md shadow-amber-900/30"
            >
              {running === "current" ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />}
              {running === "current" ? "Running…" : "2 · Run Current & Compare"}
            </button>
            <span className="text-xs text-slate-500">
              Baseline stores the reference screenshots; Current captures again and diffs against them. Pages are captured Percy-style: viewport by viewport, top to bottom, then stitched.
            </span>
          </div>

          {log && (
            <pre
              ref={logRef}
              className="mt-4 rounded-xl p-4 text-xs text-slate-300 font-mono max-h-64 overflow-auto whitespace-pre-wrap"
              style={{ background: "rgba(0,0,0,0.35)", border: "1px solid var(--border-subtle)" }}
            >
              {log}
            </pre>
          )}
        </section>

        {/* ── Baselines ────────────────────────────────────────────── */}
        <section className="glass rounded-2xl p-6" style={{ border: "1px solid var(--border-subtle)" }}>
          <div className="flex items-center gap-2 mb-4">
            <ImageDown size={16} className="text-cyan-400" />
            <h2 className="text-slate-100 font-semibold text-sm">Stored baselines</h2>
            <span className="text-xs text-slate-500">reference screenshots on this machine (visual-data/baselines)</span>
          </div>

          {baselines.length === 0 ? (
            <p className="text-sm text-slate-500">No baselines stored yet — use “Capture Baseline” above.</p>
          ) : (
            <div className="space-y-4">
              {[...new Set(baselines.map((b) => b.project))].map((proj) => (
                <div key={proj}>
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-xs font-semibold text-slate-300">{proj}</span>
                    <button
                      onClick={() => removeBaseline(proj)}
                      className="flex items-center gap-1 text-[11px] text-red-400/70 hover:text-red-300 transition-colors"
                    >
                      <Trash2 size={11} /> Delete all in project
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {baselines.filter((b) => b.project === proj).map((b) => (
                      <div
                        key={`${b.project}/${b.key}`}
                        className="flex items-center gap-3 rounded-xl px-3 py-2"
                        style={{ background: "rgba(255,255,255,0.03)", border: "1px solid var(--border-subtle)" }}
                      >
                        <img
                          src={`/api/visual/image?project=${encodeURIComponent(b.project)}&key=${encodeURIComponent(b.key)}`}
                          alt={b.key}
                          className="w-14 h-10 object-cover object-top rounded shrink-0"
                          style={{ border: "1px solid var(--border-subtle)" }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs text-slate-200 font-medium truncate">{b.key}</div>
                          <div className="text-[10px] text-slate-500">
                            {(b.sizeBytes / 1024).toFixed(0)} KB · {new Date(b.updatedAt).toLocaleString()}
                          </div>
                        </div>
                        <button
                          onClick={() => removeBaseline(b.project, b.key)}
                          className="text-slate-600 hover:text-red-400 transition-colors shrink-0"
                          title="Delete baseline"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* ── Review ───────────────────────────────────────────────── */}
        <section>
          <div className="flex items-center gap-2 mb-4">
            <Eye size={16} className="text-amber-400" />
            <h2 className="text-slate-100 font-semibold text-sm">Runs & review</h2>
            {runs.length > 0 && (
              <button
                onClick={clearAllRuns}
                className="ml-auto flex items-center gap-1.5 text-xs text-red-400/70 hover:text-red-300 transition-colors"
              >
                <Trash2 size={12} /> Delete all run records
              </button>
            )}
          </div>

          {runs.length === 0 ? (
            <p className="text-sm text-slate-500">No visual runs yet — capture a page above to get started.</p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-5">
              {/* Run list */}
              <div className="space-y-2">
                {runs.map((run) => {
                  const pending = run.snapshots.filter((s) => s.status === "diff" || s.status === "new").length;
                  const active = selected?.runId === run.runId;
                  return (
                    <button
                      key={run.runId}
                      onClick={() => setSelected(run)}
                      className="w-full text-left glass rounded-xl px-3.5 py-3 transition-all group"
                      style={{
                        border: active ? "1px solid rgba(251,191,36,0.4)" : "1px solid var(--border-subtle)",
                        boxShadow: active ? "0 0 0 1px rgba(251,191,36,0.1)" : "none",
                      }}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-full shrink-0"
                          style={run.mode === "baseline"
                            ? { color: "#22d3ee", background: "rgba(34,211,238,0.12)" }
                            : { color: "#fbbf24", background: "rgba(251,191,36,0.12)" }}
                        >
                          {run.mode === "baseline" ? "base" : "curr"}
                        </span>
                        <span className="text-sm text-slate-200 font-medium truncate">
                          {run.sourceUrl ? new URL(run.sourceUrl).hostname : run.project}
                        </span>
                        {pending > 0 && (
                          <span className="text-[10px] font-bold text-amber-300 px-1.5 py-0.5 rounded-full" style={{ background: "rgba(251,191,36,0.12)" }}>
                            {pending} pending
                          </span>
                        )}
                        <div className="ml-auto flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-all shrink-0">
                          <button
                            title="Download visual report"
                            onClick={(e) => { e.stopPropagation(); window.open(`/api/visual/report?runId=${run.runId}`, "_blank"); }}
                            className="text-slate-600 hover:text-indigo-400 transition-colors"
                          >
                            <FileDown size={13} />
                          </button>
                          <button
                            title="Delete run"
                            onClick={(e) => { e.stopPropagation(); removeRun(run.runId); }}
                            className="text-slate-600 hover:text-red-400 transition-colors"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {run.project} · {run.browser} · {new Date(run.createdAt).toLocaleString()}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Snapshot cards */}
              <div className="space-y-4 min-w-0">
                {selected?.snapshots.length ? (
                  selected.snapshots.map((snap) => (
                    <VisualDiffCard
                      key={snap.key}
                      runId={selected.runId}
                      snapshot={snap}
                      onReview={review}
                      onTriage={triage}
                    />
                  ))
                ) : (
                  <p className="text-sm text-slate-500">This run captured no snapshots.</p>
                )}
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
