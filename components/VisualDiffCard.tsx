"use client";

import { useState } from "react";
import { Check, X, Sparkles, Loader2 } from "lucide-react";
import type { VisualSnapshot, TriageVerdict } from "@/types";

type ViewMode = "side-by-side" | "overlay" | "diff" | "annotated";

const STATUS_STYLES: Record<VisualSnapshot["status"], { label: string; color: string; bg: string }> = {
  baseline: { label: "Baseline", color: "#22d3ee", bg: "rgba(34,211,238,0.12)" },
  pass:     { label: "Pass",     color: "#34d399", bg: "rgba(52,211,153,0.12)" },
  diff:     { label: "Diff",     color: "#fbbf24", bg: "rgba(251,191,36,0.12)" },
  new:      { label: "New",      color: "#818cf8", bg: "rgba(129,140,248,0.12)" },
  approved: { label: "Approved", color: "#34d399", bg: "rgba(52,211,153,0.12)" },
  rejected: { label: "Rejected", color: "#f87171", bg: "rgba(248,113,113,0.12)" },
};

const RECOMMENDATION_COLORS: Record<TriageVerdict["recommendation"], string> = {
  approve: "#34d399",
  reject: "#f87171",
  mask: "#fbbf24",
};

type Props = {
  runId: string;
  snapshot: VisualSnapshot;
  onReview: (key: string, action: "approve" | "reject") => Promise<void>;
  onTriage: (key: string) => Promise<void>;
};

export default function VisualDiffCard({ runId, snapshot, onReview, onTriage }: Props) {
  const hasBaseline = snapshot.status !== "new" || snapshot.diffPixels !== undefined;
  const hasDiff = (snapshot.diffPixels ?? 0) > 0;
  const [view, setView] = useState<ViewMode>(hasDiff ? "side-by-side" : "annotated");
  const [overlayOpacity, setOverlayOpacity] = useState(50);
  const [busy, setBusy] = useState<"approve" | "reject" | "triage" | null>(null);

  const img = (kind: string) =>
    `/api/visual/image?run=${encodeURIComponent(runId)}&kind=${kind}&key=${encodeURIComponent(snapshot.key)}`;

  const status = STATUS_STYLES[snapshot.status];
  const reviewable = snapshot.status === "diff" || snapshot.status === "new";

  const act = async (action: "approve" | "reject" | "triage") => {
    setBusy(action);
    try {
      if (action === "triage") await onTriage(snapshot.key);
      else await onReview(snapshot.key, action);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="glass rounded-2xl p-5" style={{ border: "1px solid var(--border-subtle)" }}>
      {/* Header */}
      <div className="flex items-center gap-3 flex-wrap mb-4">
        <span className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ color: status.color, background: status.bg, border: `1px solid ${status.color}40` }}>
          {status.label}
        </span>
        <h3 className="text-slate-100 font-semibold text-sm">{snapshot.name}</h3>
        <span className="text-xs text-slate-500">{snapshot.browser}</span>
        {snapshot.diffPixels !== undefined && snapshot.diffPixels > 0 && (
          <span className="text-xs text-amber-400">
            {snapshot.diffPixels.toLocaleString()} px changed ({((snapshot.diffRatio ?? 0) * 100).toFixed(2)}%)
            {snapshot.regions?.length ? ` in ${snapshot.regions.length} region${snapshot.regions.length > 1 ? "s" : ""}` : ""}
          </span>
        )}
        {snapshot.dimensionsChanged && (
          <span className="text-xs text-orange-400">page size changed</span>
        )}

        {reviewable && (
          <div className="ml-auto flex items-center gap-2">
            {hasBaseline && hasDiff && (
              <button
                onClick={() => act("triage")}
                disabled={busy !== null}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-violet-300 hover:text-violet-100 transition-colors disabled:opacity-50"
                style={{ background: "rgba(139,92,246,0.1)", border: "1px solid rgba(139,92,246,0.3)" }}
              >
                {busy === "triage" ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />} AI Triage
              </button>
            )}
            <button
              onClick={() => act("approve")}
              disabled={busy !== null}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-emerald-300 hover:text-emerald-100 transition-colors disabled:opacity-50"
              style={{ background: "rgba(52,211,153,0.1)", border: "1px solid rgba(52,211,153,0.3)" }}
            >
              {busy === "approve" ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} Approve
            </button>
            <button
              onClick={() => act("reject")}
              disabled={busy !== null}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-red-300 hover:text-red-100 transition-colors disabled:opacity-50"
              style={{ background: "rgba(248,113,113,0.1)", border: "1px solid rgba(248,113,113,0.3)" }}
            >
              {busy === "reject" ? <Loader2 size={13} className="animate-spin" /> : <X size={13} />} Reject
            </button>
          </div>
        )}
      </div>

      {/* Triage verdict */}
      {snapshot.triage && (
        <div className="mb-4 rounded-xl p-3 text-xs" style={{ background: "rgba(139,92,246,0.06)", border: "1px solid rgba(139,92,246,0.25)" }}>
          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
            <Sparkles size={12} className="text-violet-400" />
            <span className="text-violet-300 font-semibold">AI Triage</span>
            <span className="px-1.5 py-0.5 rounded text-[10px] font-medium text-slate-300" style={{ background: "rgba(255,255,255,0.06)" }}>
              {snapshot.triage.classification}
            </span>
            <span className="px-1.5 py-0.5 rounded text-[10px] font-medium text-slate-300" style={{ background: "rgba(255,255,255,0.06)" }}>
              severity: {snapshot.triage.severity}
            </span>
            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase" style={{ color: RECOMMENDATION_COLORS[snapshot.triage.recommendation], background: "rgba(255,255,255,0.06)" }}>
              → {snapshot.triage.recommendation}
            </span>
            {snapshot.triage._model && <span className="ml-auto text-[10px] text-slate-600">{snapshot.triage._model}</span>}
          </div>
          <p className="text-slate-300 leading-relaxed">{snapshot.triage.description}</p>
          {snapshot.triage.suggestedMasks && snapshot.triage.suggestedMasks.length > 0 && (
            <p className="mt-1.5 text-slate-400">
              Suggested masks:{" "}
              {snapshot.triage.suggestedMasks.map((m) => (
                <code key={m} className="mx-1 px-1 py-0.5 rounded text-amber-300" style={{ background: "rgba(0,0,0,0.3)" }}>{m}</code>
              ))}
            </p>
          )}
        </div>
      )}

      {/* View mode tabs (only when there is something to compare) */}
      {hasDiff && (
        <div className="flex items-center gap-1.5 mb-3">
          {(["side-by-side", "overlay", "diff", "annotated"] as ViewMode[]).map((m) => (
            <button
              key={m}
              onClick={() => setView(m)}
              className="px-2.5 py-1 rounded-lg text-xs font-medium transition-colors"
              style={view === m
                ? { color: "#a5b4fc", background: "rgba(99,102,241,0.15)", border: "1px solid rgba(99,102,241,0.4)" }
                : { color: "#94a3b8", background: "transparent", border: "1px solid transparent" }}
            >
              {m === "side-by-side" ? "Side by side" : m === "overlay" ? "Overlay" : m === "diff" ? "Pixel diff" : "Annotated"}
            </button>
          ))}
          {view === "overlay" && (
            <label className="ml-3 flex items-center gap-2 text-xs text-slate-400">
              baseline
              <input
                type="range" min={0} max={100} value={overlayOpacity}
                onChange={(e) => setOverlayOpacity(Number(e.target.value))}
                className="w-28 accent-indigo-500"
              />
              actual
            </label>
          )}
        </div>
      )}

      {/* Images */}
      {!hasDiff ? (
        <figure>
          <img src={img("actual")} alt={`${snapshot.name} capture`} className="w-full rounded-lg" style={{ border: "1px solid var(--border-subtle)" }} />
          <figcaption className="mt-1 text-[11px] text-slate-500">
            {snapshot.status === "baseline"
              ? "Stored as the baseline reference image"
              : snapshot.status === "new"
                ? "Captured — no baseline existed; approve to set as baseline"
                : "Actual"}
          </figcaption>
        </figure>
      ) : view === "side-by-side" ? (
        <div className="grid grid-cols-2 gap-3">
          <figure>
            <img src={img("baseline")} alt="Baseline" className="w-full rounded-lg" style={{ border: "1px solid var(--border-subtle)" }} />
            <figcaption className="mt-1 text-[11px] text-slate-500">Baseline (expected)</figcaption>
          </figure>
          <figure>
            <img src={img("actual")} alt="Actual" className="w-full rounded-lg" style={{ border: "1px solid var(--border-subtle)" }} />
            <figcaption className="mt-1 text-[11px] text-slate-500">Actual (this run)</figcaption>
          </figure>
        </div>
      ) : view === "overlay" ? (
        <div className="relative rounded-lg overflow-hidden" style={{ border: "1px solid var(--border-subtle)" }}>
          <img src={img("baseline")} alt="Baseline" className="w-full block" />
          <img
            src={img("actual")} alt="Actual"
            className="w-full block absolute inset-0"
            style={{ opacity: overlayOpacity / 100 }}
          />
        </div>
      ) : (
        <figure>
          <img
            src={img(view === "diff" ? "diff" : "annotated")}
            alt={view === "diff" ? "Pixel diff" : "Annotated regions"}
            className="w-full rounded-lg"
            style={{ border: "1px solid var(--border-subtle)" }}
          />
          <figcaption className="mt-1 text-[11px] text-slate-500">
            {view === "diff" ? "Changed pixels highlighted in red" : "Changed regions boxed in orange"}
          </figcaption>
        </figure>
      )}
    </div>
  );
}
