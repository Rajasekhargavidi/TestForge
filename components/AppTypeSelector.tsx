"use client";

import { APP_TYPES } from "@/lib/config";
import { AppType } from "@/types";

type Props = {
  selected: AppType | null;
  onSelect: (val: AppType) => void;
};

export default function AppTypeSelector({ selected, onSelect }: Props) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
      {APP_TYPES.map((app) => {
        const isSelected = selected === app.value;
        return (
          <button
            key={app.value}
            onClick={() => onSelect(app.value as AppType)}
            className="flex flex-col items-start p-4 rounded-xl text-left transition-all duration-200 group"
            style={{
              background: isSelected ? "rgba(99,102,241,0.12)" : "rgba(255,255,255,0.03)",
              border: isSelected ? "1px solid rgba(99,102,241,0.55)" : "1px solid var(--border-subtle)",
              boxShadow: isSelected ? "0 0 0 1px rgba(99,102,241,0.2), 0 4px 20px rgba(99,102,241,0.15)" : "none",
              transform: isSelected ? "translateY(-1px)" : undefined,
            }}
          >
            <span className="text-2xl mb-2 transition-transform duration-200 group-hover:scale-110">
              {app.icon}
            </span>
            <span className={`text-sm font-semibold mb-0.5 ${isSelected ? "text-indigo-300" : "text-slate-300"}`}>
              {app.label}
            </span>
            <span className="text-xs leading-tight" style={{ color: isSelected ? "rgba(165,180,252,0.7)" : "rgba(148,163,184,0.6)" }}>
              {app.description}
            </span>
          </button>
        );
      })}
    </div>
  );
}
