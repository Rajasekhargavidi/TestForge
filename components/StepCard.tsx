"use client";

import { CheckCircle2 } from "lucide-react";

type Props = {
  step: number;
  title: string;
  done?: boolean;
  children: React.ReactNode;
};

export default function StepCard({ step, title, done, children }: Props) {
  return (
    <div
      className="glass rounded-2xl p-6 transition-all duration-300"
      style={{
        border: done
          ? "1px solid rgba(99,102,241,0.3)"
          : "1px solid var(--border-subtle)",
        boxShadow: done ? "0 0 0 1px rgba(99,102,241,0.1), 0 4px 32px rgba(99,102,241,0.08)" : "none",
      }}
    >
      <div className="flex items-center gap-3 mb-5">
        {done ? (
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-md shadow-indigo-900/40 shrink-0">
            <CheckCircle2 size={15} className="text-white" />
          </div>
        ) : (
          <div
            className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold text-indigo-400 shrink-0"
            style={{ background: "rgba(99,102,241,0.1)", border: "1px solid rgba(99,102,241,0.3)" }}
          >
            {step}
          </div>
        )}
        <h2 className="text-slate-100 font-semibold text-base tracking-tight">{title}</h2>
        {done && (
          <span className="ml-auto text-xs text-indigo-400 px-2 py-0.5 rounded-full" style={{ background: "rgba(99,102,241,0.12)", border: "1px solid rgba(99,102,241,0.2)" }}>
            Done
          </span>
        )}
      </div>
      {children}
    </div>
  );
}
