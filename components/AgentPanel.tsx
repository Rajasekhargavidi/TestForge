"use client";

import { useEffect, useRef } from "react";
import { Terminal, CheckCircle2, Loader2, XCircle, Info, Bot } from "lucide-react";

export type LogEntry = {
  id: string;
  time: string;
  message: string;
  type: "info" | "success" | "working" | "error";
};

type Props = {
  logs: LogEntry[];
  streamPreview: string;
  currentStep: string;
  isActive: boolean;
  /** When true, renders content only — no outer glass container. Use when the parent provides the container. */
  naked?: boolean;
};

export default function AgentPanel({ logs, streamPreview, currentStep, isActive, naked = false }: Props) {
  const logEndRef    = useRef<HTMLDivElement>(null);
  const previewRef   = useRef<HTMLPreElement>(null);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs.length]);

  useEffect(() => {
    if (previewRef.current) {
      previewRef.current.scrollTop = previewRef.current.scrollHeight;
    }
  }, [streamPreview]);

  const inner = (
    <>
      {/* ── Header ──────────────────────────────────────────────────────────── */}
      <div
        className="px-4 py-3 shrink-0 flex items-center gap-2.5"
        style={{ borderBottom: "1px solid var(--border-subtle)", background: "rgba(99,102,241,0.05)" }}
      >
        <div
          className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
          style={{ background: "rgba(99,102,241,0.15)", border: "1px solid rgba(99,102,241,0.3)" }}
        >
          <Bot size={14} className="text-indigo-400" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-slate-200 tracking-tight">Agent Activity</span>
            {isActive && <Loader2 size={12} className="text-indigo-400 animate-spin shrink-0" />}
          </div>
          {currentStep ? (
            <p className="text-xs text-indigo-300/70 truncate mt-0.5">{currentStep}</p>
          ) : (
            <p className="text-xs text-slate-600 mt-0.5">Idle</p>
          )}
        </div>
        <div
          className={`w-2 h-2 rounded-full shrink-0 ${
            isActive ? "bg-indigo-400 animate-pulse" : logs.length ? "bg-emerald-400" : "bg-slate-600"
          }`}
        />
      </div>

      {/* ── Streaming AI output ──────────────────────────────────────────────── */}
      <div
        className="shrink-0"
        style={{
          borderBottom: "1px solid var(--border-subtle)",
          background: "rgba(0,0,0,0.25)",
          minHeight: streamPreview ? "120px" : "0px",
          maxHeight: "200px",
          transition: "min-height 0.3s ease",
          display: streamPreview ? "flex" : "none",
          flexDirection: "column",
        }}
      >
        <div className="px-3 pt-2.5 pb-1 flex items-center gap-1.5 shrink-0">
          <Terminal size={10} className="text-slate-600" />
          <span className="text-[10px] font-semibold text-slate-600 uppercase tracking-widest">
            AI Output
          </span>
          {isActive && (
            <span className="ml-auto text-[10px] text-indigo-400/60 animate-pulse">streaming…</span>
          )}
        </div>
        <pre
          ref={previewRef}
          className="flex-1 overflow-y-auto px-3 pb-3 text-[11px] text-slate-400 whitespace-pre-wrap font-mono leading-relaxed"
        >
          {streamPreview.slice(-800)}
          {isActive && <span className="text-indigo-400 animate-pulse">▋</span>}
        </pre>
      </div>

      {/* ── Activity log ────────────────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-1.5">
        {logs.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full gap-3 text-center py-8">
            <div
              className="w-10 h-10 rounded-full flex items-center justify-center"
              style={{ background: "rgba(99,102,241,0.08)", border: "1px solid rgba(99,102,241,0.15)" }}
            >
              <Bot size={18} className="text-indigo-400/40" />
            </div>
            <p className="text-xs text-slate-600 max-w-[160px] leading-relaxed">
              Agent steps will appear here as the pipeline runs.
            </p>
          </div>
        ) : (
          logs.map(log => (
            <div key={log.id} className="flex items-start gap-2 text-xs group">
              <span className="text-slate-700 font-mono shrink-0 mt-0.5 group-hover:text-slate-500 transition-colors">
                {log.time}
              </span>
              {log.type === "success" && <CheckCircle2 size={12} className="text-emerald-400 shrink-0 mt-0.5" />}
              {log.type === "working" && <Loader2    size={12} className="text-indigo-400 animate-spin shrink-0 mt-0.5" />}
              {log.type === "error"   && <XCircle    size={12} className="text-red-400 shrink-0 mt-0.5" />}
              {log.type === "info"    && <Info       size={12} className="text-slate-500 shrink-0 mt-0.5" />}
              <span
                className={`leading-tight ${
                  log.type === "success" ? "text-emerald-300" :
                  log.type === "error"   ? "text-red-300"     :
                  log.type === "working" ? "text-indigo-300"  :
                  "text-slate-400"
                }`}
              >
                {log.message}
              </span>
            </div>
          ))
        )}
        <div ref={logEndRef} />
      </div>
    </>
  );

  if (naked) return <>{inner}</>;

  return (
    <div
      className="flex flex-col h-full glass rounded-2xl overflow-hidden"
      style={{ border: "1px solid var(--border-subtle)" }}
    >
      {inner}
    </div>
  );
}
