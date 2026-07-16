"use client";

import { useState } from "react";
import { Zap, Loader2, AlertCircle, CheckCircle2, Sparkles, FlaskConical, Bot, Eye } from "lucide-react";
import Link from "next/link";
import StepCard from "@/components/StepCard";
import AppTypeSelector from "@/components/AppTypeSelector";
import FrameworkSelector from "@/components/FrameworkSelector";
import LanguageSelector from "@/components/LanguageSelector";
import MultiFileOutput from "@/components/MultiFileOutput";
import { AppType, Framework, GenerateResponse } from "@/types";

const STEPS = [
  { num: 1, label: "App Type" },
  { num: 2, label: "Framework" },
  { num: 3, label: "Language" },
  { num: 4, label: "Scenario" },
];

export default function Home() {
  const [appType, setAppType]     = useState<AppType | null>(null);
  const [framework, setFramework] = useState<Framework | null>(null);
  const [language, setLanguage]   = useState<string | null>(null);
  const [scenario, setScenario]   = useState("");
  const [testData, setTestData]   = useState("");
  const [loading, setLoading]     = useState(false);
  const [result, setResult]       = useState<GenerateResponse | null>(null);
  const [error, setError]         = useState<string | null>(null);

  const handleFrameworkChange = (fw: Framework) => {
    setFramework(fw);
    setLanguage(null);
  };

  const stepDone = [
    !!appType,
    !!framework,
    !!language,
    scenario.trim().length > 10,
  ];
  const currentStep = stepDone.findIndex(d => !d) + 1 || 5;
  const canGenerate = stepDone.every(Boolean);

  const handleGenerate = async () => {
    if (!canGenerate) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ appType, framework, language, scenario, testData }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || "Failed to generate code.");
      else setResult(data);
    } catch {
      setError("Network error. Please check your connection.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen dot-grid" style={{ backgroundColor: "var(--bg-base)" }}>

      {/* ── Header ───────────────────────────────────────────────────────────── */}
      <header className="glass sticky top-0 z-50" style={{ borderBottom: "1px solid var(--border-subtle)" }}>
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="relative">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-900/50 animate-float">
                <Zap size={20} className="text-white" />
              </div>
              <div className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-cyan-400 border-2 border-[#06060e]" />
            </div>
            <div>
              <h1 className="text-xl font-bold gradient-text tracking-tight">TestForge</h1>
              <p className="text-xs text-slate-500">AI-powered test automation</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/sandbox"
              className="flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium text-violet-300 hover:text-violet-100 transition-colors"
              style={{ background: "rgba(139,92,246,0.1)", border: "1px solid rgba(139,92,246,0.3)" }}
            >
              <FlaskConical size={13} /> Sandbox
            </Link>
            <Link href="/agent"
              className="flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium text-teal-300 hover:text-teal-100 transition-colors"
              style={{ background: "rgba(20,184,166,0.1)", border: "1px solid rgba(20,184,166,0.3)" }}
            >
              <Bot size={13} /> Agent
            </Link>
            <Link href="/visual"
              className="flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium text-amber-300 hover:text-amber-100 transition-colors"
              style={{ background: "rgba(251,191,36,0.1)", border: "1px solid rgba(251,191,36,0.3)" }}
            >
              <Eye size={13} /> Visual
            </Link>
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full glass text-xs text-slate-400" style={{ border: "1px solid var(--border-subtle)" }}>
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Ollama running locally
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-10 space-y-8">

        {/* ── Hero ─────────────────────────────────────────────────────────── */}
        <div className="text-center space-y-3 py-4 animate-fade-up">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-medium text-violet-300 glass" style={{ border: "1px solid rgba(139,92,246,0.3)" }}>
            <Sparkles size={12} />
            Zero cost · Offline · Multi-framework
          </div>
          <h2 className="text-4xl font-bold text-slate-100 tracking-tight">
            Generate complete test projects<br />
            <span className="gradient-text">in seconds</span>
          </h2>
          <p className="text-slate-400 text-base max-w-xl mx-auto">
            Describe your scenario in plain English. Get a full project with config, page objects, helpers, and fixtures.
          </p>
        </div>

        {/* ── Step progress indicator ───────────────────────────────────────── */}
        <div className="flex items-center justify-center gap-0 animate-fade-up">
          {STEPS.map((s, i) => {
            const done = stepDone[i];
            const active = currentStep === s.num;
            return (
              <div key={s.num} className="flex items-center">
                <div className="flex flex-col items-center gap-1.5">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold transition-all duration-300 ${
                      done   ? "bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-900/40"
                      : active ? "glass text-indigo-400 animate-glow"
                      : "glass text-slate-600"
                    }`}
                    style={{ border: done ? "none" : active ? "1px solid rgba(99,102,241,0.5)" : "1px solid var(--border-subtle)" }}
                  >
                    {done ? <CheckCircle2 size={16} /> : s.num}
                  </div>
                  <span className={`text-xs font-medium ${done ? "text-indigo-400" : active ? "text-slate-300" : "text-slate-600"}`}>
                    {s.label}
                  </span>
                </div>
                {i < STEPS.length - 1 && (
                  <div className="w-16 sm:w-24 h-px mx-2 mb-5 transition-all duration-500" style={{
                    background: done
                      ? "linear-gradient(90deg, #6366f1, #8b5cf6)"
                      : "rgba(255,255,255,0.07)"
                  }} />
                )}
              </div>
            );
          })}
        </div>

        {/* ── Step cards ───────────────────────────────────────────────────── */}
        <div className="space-y-5">
          <StepCard step={1} title="Select Application Type" done={stepDone[0]}>
            <AppTypeSelector selected={appType} onSelect={setAppType} />
          </StepCard>

          <StepCard step={2} title="Select Automation Framework" done={stepDone[1]}>
            <FrameworkSelector selected={framework} onSelect={handleFrameworkChange} />
          </StepCard>

          <StepCard step={3} title="Select Language" done={stepDone[2]}>
            <LanguageSelector framework={framework} selected={language} onSelect={setLanguage} />
          </StepCard>

          <StepCard step={4} title="Describe Your Test Scenario" done={stepDone[3]}>
            <div className="space-y-3">
              <div className="relative">
                <textarea
                  className="w-full rounded-xl p-4 text-sm text-slate-200 placeholder-slate-600 resize-none focus:outline-none transition-all duration-200"
                  style={{
                    background: "rgba(255,255,255,0.04)",
                    border: scenario.length > 10 ? "1px solid rgba(99,102,241,0.5)" : "1px solid var(--border-subtle)",
                    minHeight: "130px",
                  }}
                  rows={5}
                  placeholder={"Describe your test scenario in plain English...\n\nExample: Login to the application with username 'admin@test.com' and password 'Pass@123'. Navigate to Products, search for 'Laptop', add to cart and verify the cart count."}
                  value={scenario}
                  onChange={(e) => setScenario(e.target.value)}
                />
                {scenario.length > 0 && (
                  <span className="absolute bottom-3 right-3 text-xs text-slate-600">{scenario.length} chars</span>
                )}
              </div>
              <textarea
                className="w-full rounded-xl p-4 text-sm text-slate-200 placeholder-slate-600 resize-none focus:outline-none transition-all duration-200"
                style={{ background: "rgba(255,255,255,0.04)", border: "1px solid var(--border-subtle)" }}
                rows={3}
                placeholder={"(Optional) Test data: base URL, credentials, field values, expected results...\n\nExample: URL: https://myapp.com  |  Username: admin@test.com  |  Password: Pass@123"}
                value={testData}
                onChange={(e) => setTestData(e.target.value)}
              />
            </div>
          </StepCard>
        </div>

        {/* ── Generate button ───────────────────────────────────────────────── */}
        <div className="pt-2">
          {canGenerate && !loading ? (
            <button
              onClick={handleGenerate}
              className="btn-shimmer w-full py-5 rounded-2xl font-bold text-lg text-white flex items-center justify-center gap-3 tracking-wide"
            >
              <Sparkles size={22} />
              Generate Complete Test Project
            </button>
          ) : loading ? (
            <div className="w-full py-5 rounded-2xl flex items-center justify-center gap-3 glass" style={{ border: "1px solid rgba(99,102,241,0.3)" }}>
              <Loader2 size={22} className="animate-spin text-indigo-400" />
              <span className="gradient-text-sm font-semibold text-lg">Generating your project files...</span>
            </div>
          ) : (
            <div className="space-y-3">
              <button
                disabled
                className="w-full py-5 rounded-2xl font-bold text-lg text-slate-600 flex items-center justify-center gap-3 cursor-not-allowed"
                style={{ background: "rgba(255,255,255,0.03)", border: "1px solid var(--border-subtle)" }}
              >
                <Zap size={22} />
                Generate Complete Test Project
              </button>
              <div className="flex flex-wrap justify-center gap-2">
                {!appType    && <span className="px-3 py-1 rounded-full text-xs text-slate-500" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid var(--border-subtle)" }}>① Select app type</span>}
                {!framework  && <span className="px-3 py-1 rounded-full text-xs text-slate-500" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid var(--border-subtle)" }}>② Select framework</span>}
                {!language   && <span className="px-3 py-1 rounded-full text-xs text-slate-500" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid var(--border-subtle)" }}>③ Select language</span>}
                {scenario.trim().length <= 10 && <span className="px-3 py-1 rounded-full text-xs text-slate-500" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid var(--border-subtle)" }}>④ Describe scenario</span>}
              </div>
            </div>
          )}
        </div>

        {/* ── Error ────────────────────────────────────────────────────────── */}
        {error && (
          <div className="flex items-start gap-3 rounded-xl p-4 text-red-300 text-sm animate-fade-up" style={{ background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.25)" }}>
            <AlertCircle size={18} className="mt-0.5 shrink-0 text-red-400" />
            <div>
              <p className="font-medium text-red-300 mb-0.5">Generation failed</p>
              <p className="text-red-400/80">{error}</p>
            </div>
          </div>
        )}

        {/* ── Result ───────────────────────────────────────────────────────── */}
        {result && (
          <div className="animate-fade-up space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center">
                <CheckCircle2 size={16} className="text-white" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-100">
                  Project Generated — <span className="gradient-text-sm">{result.files?.length ?? 0} files</span>
                </h2>
                <p className="text-xs text-slate-500">Click any file in the tree to view its contents</p>
              </div>
            </div>
            <MultiFileOutput
              files={result.files ?? []}
              explanation={result.explanation}
              setupInstructions={result.setupInstructions}
              modelUsed={result._model}
            />
          </div>
        )}

        <div className="pb-10" />
      </main>

      {/* Footer */}
      <footer className="text-center py-8 mt-auto" style={{ borderTop: "1px solid var(--border-subtle)" }}>
        <div className="inline-flex items-center gap-3 px-6 py-3 rounded-2xl" style={{ background: "rgba(99,102,241,0.08)", border: "1px solid rgba(99,102,241,0.25)", boxShadow: "0 0 24px rgba(99,102,241,0.12)" }}>
          <div className="w-7 h-7 rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-xs font-black text-white shadow-md shadow-indigo-900/50">
            R
          </div>
          <p className="text-sm font-medium text-slate-400">
            Developed by{" "}
            <span className="gradient-text font-bold text-base">Rajasekhar Gavidi</span>
          </p>
        </div>
      </footer>
    </div>
  );
}
