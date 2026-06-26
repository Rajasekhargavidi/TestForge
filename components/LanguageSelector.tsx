"use client";

import { FRAMEWORKS } from "@/lib/config";
import { Framework } from "@/types";

type Props = {
  framework: Framework | null;
  selected: string | null;
  onSelect: (val: string) => void;
};

const LANG_ICONS: Record<string, string> = {
  typescript: "🔷", javascript: "🟨", python: "🐍",
  java: "☕", csharp: "💜", ruby: "💎",
  kotlin: "🎯", xaml: "🤖", vbnet: "🔵",
};

export default function LanguageSelector({ framework, selected, onSelect }: Props) {
  if (!framework) {
    return (
      <p className="text-slate-600 text-sm py-2">
        ← Select a framework first to see available languages.
      </p>
    );
  }

  const languages = FRAMEWORKS[framework].languages;

  return (
    <div className="flex flex-wrap gap-2">
      {languages.map((lang) => {
        const isSelected = selected === lang.value;
        return (
          <button
            key={lang.value}
            onClick={() => onSelect(lang.value)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all duration-200"
            style={{
              background: isSelected
                ? "linear-gradient(135deg, rgba(99,102,241,0.25), rgba(139,92,246,0.25))"
                : "rgba(255,255,255,0.04)",
              border: isSelected
                ? "1px solid rgba(99,102,241,0.6)"
                : "1px solid var(--border-subtle)",
              color: isSelected ? "#a5b4fc" : "#94a3b8",
              boxShadow: isSelected ? "0 0 16px rgba(99,102,241,0.2)" : "none",
              transform: isSelected ? "translateY(-1px)" : undefined,
            }}
          >
            <span>{LANG_ICONS[lang.value] || "📄"}</span>
            {lang.label}
          </button>
        );
      })}
    </div>
  );
}
