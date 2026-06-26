"use client";

import { FRAMEWORKS } from "@/lib/config";
import { Framework } from "@/types";

type Props = {
  selected: Framework | null;
  onSelect: (val: Framework) => void;
};

const FRAMEWORK_COLORS: Record<string, string> = {
  playwright: "from-indigo-500 to-violet-600",
  selenium:   "from-teal-500 to-cyan-600",
  cypress:    "from-emerald-500 to-green-600",
  uipath:     "from-orange-500 to-amber-600",
};

export default function FrameworkSelector({ selected, onSelect }: Props) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {(Object.entries(FRAMEWORKS) as [Framework, typeof FRAMEWORKS[Framework]][]).map(([key, fw]) => {
        const isSelected = selected === key;
        const gradient = FRAMEWORK_COLORS[key] || "from-indigo-500 to-violet-600";
        return (
          <button
            key={key}
            onClick={() => onSelect(key)}
            className="flex flex-col items-center py-5 px-4 rounded-xl transition-all duration-200 group"
            style={{
              background: isSelected ? "rgba(99,102,241,0.1)" : "rgba(255,255,255,0.03)",
              border: isSelected ? "1px solid rgba(99,102,241,0.5)" : "1px solid var(--border-subtle)",
              boxShadow: isSelected ? "0 0 0 1px rgba(99,102,241,0.15), 0 8px 24px rgba(99,102,241,0.15)" : "none",
              transform: isSelected ? "translateY(-2px)" : undefined,
            }}
          >
            <div className={`w-12 h-12 rounded-xl bg-gradient-to-br ${gradient} flex items-center justify-center text-2xl mb-3 shadow-lg transition-transform duration-200 group-hover:scale-105 ${isSelected ? "shadow-indigo-900/50" : "opacity-70"}`}>
              {fw.icon}
            </div>
            <span className={`text-sm font-bold mb-1 ${isSelected ? "text-indigo-300" : "text-slate-300"}`}>
              {fw.label}
            </span>
            <span className="text-xs text-center leading-tight" style={{ color: "rgba(148,163,184,0.6)" }}>
              {fw.description}
            </span>
          </button>
        );
      })}
    </div>
  );
}
