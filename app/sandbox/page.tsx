"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import Link from "next/link";
import {
  Zap, Loader2, AlertCircle, CheckCircle2, Sparkles,
  ArrowLeft, Play, Bug, Shield, CheckCircle,
  XCircle, AlertTriangle, FileCode2, Bot, MessageSquare,
  Monitor, PlayCircle,
} from "lucide-react";
import StepCard from "@/components/StepCard";
import AppTypeSelector from "@/components/AppTypeSelector";
import FrameworkSelector from "@/components/FrameworkSelector";
import LanguageSelector from "@/components/LanguageSelector";
import MultiFileOutput from "@/components/MultiFileOutput";
import AgentPanel, { type LogEntry } from "@/components/AgentPanel";
import ChatBox, { type ChatContext } from "@/components/ChatBox";
import type {
  AppType, Framework, GenerateResponse,
  ValidationResult, DebugResult, FinalizeResult, GeneratedFile,
} from "@/types";

type Phase = "generate" | "validate" | "debug" | "finalize";
const PHASE_ORDER: Phase[] = ["generate", "validate", "debug", "finalize"];

const PIPELINE = [
  { id: "generate" as Phase, label: "Generate", icon: Sparkles },
  { id: "validate" as Phase, label: "Validate", icon: Play     },
  { id: "debug"    as Phase, label: "Debug",    icon: Bug      },
  { id: "finalize" as Phase, label: "Finalize", icon: Shield   },
];

// ── Helpers ──────────────────────────────────────────────────────────────────
function PipelineIndicator({ current, completed }: { current: Phase; completed: Set<Phase> }) {
  return (
    <div className="flex items-center justify-center gap-0 animate-fade-up mb-6">
      {PIPELINE.map((p, i) => {
        const isDone   = completed.has(p.id);
        const isActive = current === p.id;
        const Icon     = p.icon;
        return (
          <div key={p.id} className="flex items-center">
            <div className="flex flex-col items-center gap-1.5">
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold transition-all duration-300 ${
                  isDone   ? "bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-900/40"
                  : isActive ? "glass text-indigo-400 animate-glow"
                  : "glass text-slate-600"
                }`}
                style={{ border: isDone ? "none" : isActive ? "1px solid rgba(99,102,241,0.5)" : "1px solid var(--border-subtle)" }}
              >
                {isDone ? <CheckCircle2 size={16} /> : <Icon size={15} />}
              </div>
              <span className={`text-xs font-medium ${isDone ? "text-indigo-400" : isActive ? "text-slate-300" : "text-slate-600"}`}>
                {p.label}
              </span>
            </div>
            {i < PIPELINE.length - 1 && (
              <div className="w-12 sm:w-20 h-px mx-2 mb-5 transition-all duration-500"
                style={{ background: isDone ? "linear-gradient(90deg,#6366f1,#8b5cf6)" : "rgba(255,255,255,0.07)" }} />
            )}
          </div>
        );
      })}
    </div>
  );
}

function PhaseCard({
  icon: Icon, title, badge, children, done = false,
}: {
  icon: React.ElementType; title: string; badge?: React.ReactNode; children: React.ReactNode; done?: boolean;
}) {
  return (
    <div
      className="glass rounded-2xl p-6 transition-all duration-300"
      style={{
        border: done ? "1px solid rgba(99,102,241,0.3)" : "1px solid var(--border-subtle)",
        boxShadow: done ? "0 0 0 1px rgba(99,102,241,0.1),0 4px 32px rgba(99,102,241,0.08)" : "none",
      }}
    >
      <div className="flex items-center gap-3 mb-5">
        <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
          style={{ background: "rgba(99,102,241,0.15)", border: "1px solid rgba(99,102,241,0.3)" }}>
          <Icon size={16} className="text-indigo-400" />
        </div>
        <h3 className="text-slate-100 font-semibold text-base tracking-tight flex-1">{title}</h3>
        {badge}
      </div>
      {children}
    </div>
  );
}

function ValidationDisplay({ result }: { result: ValidationResult }) {
  const grouped = result.testCases.reduce<Record<string, string[]>>((acc, tc) => {
    const key = tc.suite ?? tc.file.split("/").pop() ?? tc.file;
    (acc[key] ??= []).push(tc.name);
    return acc;
  }, {});

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-400">{result.summary}</p>
      {Object.keys(grouped).length > 0 && (
        <div className="rounded-xl p-4 space-y-3"
          style={{ background: "rgba(255,255,255,0.03)", border: "1px solid var(--border-subtle)" }}>
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Test Structure</p>
          {Object.entries(grouped).map(([suite, tests]) => (
            <div key={suite}>
              <p className="text-xs font-medium text-indigo-400 mb-1">{suite}</p>
              <ul className="space-y-0.5">
                {tests.map(t => (
                  <li key={t} className="flex items-center gap-2 text-xs text-slate-400 pl-3">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-600 shrink-0" />{t}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      {result.issues.length > 0 && (
        <div className="rounded-xl p-4 space-y-2"
          style={{ background: "rgba(245,158,11,0.06)", border: "1px solid rgba(245,158,11,0.2)" }}>
          <p className="text-xs font-semibold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
            <AlertTriangle size={12} /> Issues Detected
          </p>
          {result.issues.map((issue, i) => (
            <div key={i} className="flex items-start gap-2 text-xs text-amber-300/80">
              <XCircle size={12} className="mt-0.5 shrink-0 text-amber-400" />
              <span>
                <span className="text-amber-400 font-medium">
                  {issue.file.split("/").pop()}{issue.line ? `:${issue.line}` : ""}
                </span>
                {" — "}{issue.message}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Browser terminal panel ────────────────────────────────────────────────────
function BrowserTerminal({
  browser, output, status,
}: {
  browser: string;
  output:  string;
  status:  "idle" | "running" | "passed" | "failed";
}) {
  const preRef = useRef<HTMLPreElement>(null);
  useEffect(() => {
    if (preRef.current) preRef.current.scrollTop = preRef.current.scrollHeight;
  }, [output]);

  const dot =
    status === "running" ? "bg-amber-400 animate-pulse"
    : status === "passed" ? "bg-emerald-400"
    : status === "failed" ? "bg-red-400"
    : "bg-slate-600";

  const label =
    status === "running" ? "Running…"
    : status === "passed" ? "Passed ✓"
    : status === "failed" ? "Failed ✗"
    : "Waiting";

  return (
    <div className="flex flex-col rounded-xl overflow-hidden"
      style={{ border: "1px solid var(--border-subtle)", background: "rgba(0,0,0,0.35)" }}>
      <div className="flex items-center gap-2 px-3 py-2 shrink-0"
        style={{ borderBottom: "1px solid var(--border-subtle)", background: "rgba(255,255,255,0.03)" }}>
        <span className={`w-2 h-2 rounded-full shrink-0 ${dot}`} />
        <span className="text-xs font-semibold text-slate-300 capitalize flex-1">{browser}</span>
        <span className={`text-xs font-medium ${
          status === "passed" ? "text-emerald-400"
          : status === "failed" ? "text-red-400"
          : status === "running" ? "text-amber-400"
          : "text-slate-600"
        }`}>{label}</span>
      </div>
      <pre
        ref={preRef}
        className="text-xs text-slate-300 p-3 overflow-y-auto font-mono leading-relaxed whitespace-pre-wrap break-all"
        style={{ minHeight: "160px", maxHeight: "300px" }}
      >
        {output || <span className="text-slate-600 italic">Waiting to start…</span>}
      </pre>
    </div>
  );
}

// ── Stream reader ─────────────────────────────────────────────────────────────
type StreamEvent =
  | { type: "status"; message: string }
  | { type: "chunk";  text: string }
  | { type: "result"; data: unknown }
  | { type: "error";  message: string };

// ── Main page ─────────────────────────────────────────────────────────────────
export default function Sandbox() {
  // Wizard
  const [appType,   setAppType]   = useState<AppType | null>(null);
  const [framework, setFramework] = useState<Framework | null>(null);
  const [language,  setLanguage]  = useState<string | null>(null);
  const [scenario,  setScenario]  = useState("");
  const [testData,  setTestData]  = useState("");

  // Pipeline
  const [phase,            setPhase]           = useState<Phase>("generate");
  const [completed,        setCompleted]        = useState<Set<Phase>>(new Set());
  const [activeFiles,      setActiveFiles]      = useState<GeneratedFile[]>([]);
  const [generateResult,   setGenerateResult]   = useState<GenerateResponse | null>(null);
  const [validationResult, setValidationResult] = useState<ValidationResult | null>(null);
  const [debugResult,      setDebugResult]      = useState<DebugResult | null>(null);
  const [finalizeResult,   setFinalizeResult]   = useState<FinalizeResult | null>(null);

  // Loading / error
  const [loading,    setLoading]    = useState(false);
  const [loadingMsg, setLoadingMsg] = useState("");
  const [error,      setError]      = useState<string | null>(null);

  // Agent panel
  const [agentLogs,      setAgentLogs]      = useState<LogEntry[]>([]);
  const [streamPreview,  setStreamPreview]  = useState("");
  const [agentStep,      setAgentStep]      = useState("");
  const [agentActive,    setAgentActive]    = useState(false);
  const logCounterRef = useRef(0);

  // Sidebar tabs
  const [sidebarTab, setSidebarTab] = useState<"activity" | "chat">("activity");

  // Run Tests state
  const BROWSERS = ["chromium", "firefox", "webkit"] as const;
  const [selectedBrowsers, setSelectedBrowsers] = useState<string[]>(["chromium"]);
  const [runHeaded,         setRunHeaded]         = useState(true);
  const [runningTests,      setRunningTests]       = useState(false);
  const [browserOutputs,    setBrowserOutputs]     = useState<Record<string, string>>({});
  const [browserStatus,     setBrowserStatus]      = useState<Record<string, "idle"|"running"|"passed"|"failed">>({});

  const toggleBrowser = (b: string) =>
    setSelectedBrowsers(prev => prev.includes(b) ? prev.filter(x => x !== b) : [...prev, b]);

  const markDone = (p: Phase) => setCompleted(prev => new Set(prev).add(p));

  const addLog = useCallback((message: string, type: LogEntry["type"] = "info") => {
    const id = `${++logCounterRef.current}`;
    const time = new Date().toLocaleTimeString("en", { hour12: false });
    setAgentLogs(prev => [...prev, { id, time, message, type }]);
  }, []);

  const handleFilesUpdated = useCallback((updatedFiles: GeneratedFile[]) => {
    setActiveFiles(prev => prev.map(f => updatedFiles.find(u => u.path === f.path) ?? f));
    addLog(`Chat applied changes to ${updatedFiles.length} file(s)`, "success");
    setAgentStep("Files updated by chat");
  }, [addLog]);

  // Generic stream reader — reads NDJSON lines, calls onResult with the "result" payload
  const readStream = useCallback(async <T,>(
    response: Response,
    onResult: (data: T) => void,
  ): Promise<void> => {
    const reader  = response.body!.getReader();
    const decoder = new TextDecoder();
    let buffer    = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines.filter(l => l.trim())) {
        let event: StreamEvent;
        try { event = JSON.parse(line); } catch { continue; }

        switch (event.type) {
          case "status":
            addLog(event.message, "working");
            setAgentStep(event.message);
            break;
          case "chunk":
            setStreamPreview(prev => prev + event.text);
            break;
          case "result":
            onResult(event.data as T);
            break;
          case "error":
            addLog(`Error: ${event.message}`, "error");
            throw new Error(event.message);
        }
      }
    }
  }, [addLog]);

  const handleFrameworkChange = (fw: Framework) => { setFramework(fw); setLanguage(null); };

  const stepDone    = [!!appType, !!framework, !!language, scenario.trim().length > 10];
  const wizardStep  = stepDone.findIndex(d => !d) + 1 || 5;
  const canGenerate = stepDone.every(Boolean);

  // ── Phase 1+2: Generate + auto-validate ─────────────────────────────────────
  const handleGenerate = async () => {
    if (!canGenerate) return;
    setLoading(true);
    setError(null);
    setStreamPreview("");
    setAgentActive(true);
    setAgentLogs([]);
    setGenerateResult(null); setValidationResult(null);
    setDebugResult(null);    setFinalizeResult(null);
    setCompleted(new Set());

    try {
      addLog("Starting test generation…", "working");
      setAgentStep("Generating test files…");
      setLoadingMsg("Generating test files…");

      const genRes = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ appType, framework, language, scenario, testData, stream: true }),
      });
      if (!genRes.ok) throw new Error("Generation request failed");

      let genData: GenerateResponse | null = null;
      await readStream<GenerateResponse>(genRes, data => { genData = data; });
      if (!genData) throw new Error("Generation produced no result");

      addLog(`Generated ${genData.files.length} files using ${genData._model ?? "model"}`, "success");
      setGenerateResult(genData);
      setActiveFiles(genData.files);
      markDone("generate");
      setPhase("validate");

      setLoadingMsg("Analyzing test structure…");
      addLog("Scanning test structure and syntax…", "working");
      setAgentStep("Validating…");

      const valRes = await fetch("/api/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ files: genData.files }),
      });
      const valData: ValidationResult = await valRes.json();
      setValidationResult(valData);

      if (valData.issues.length > 0) {
        addLog(`${valData.testCases.length} test case(s), ${valData.issues.length} issue(s) found`, "info");
        setAgentStep(`${valData.issues.length} issue(s) need attention`);
      } else {
        addLog(`${valData.testCases.length} test case(s) found — no issues`, "success");
        setAgentStep("Validation passed");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unknown error";
      addLog(msg, "error");
      setError(msg);
      setPhase("generate");
    } finally {
      setLoading(false);
      setLoadingMsg("");
      setAgentActive(false);
    }
  };

  // ── Phase 3: Debug ────────────────────────────────────────────────────────────
  const handleDebug = async () => {
    if (!validationResult || !activeFiles.length) return;
    setLoading(true);
    setError(null);
    setStreamPreview("");
    setAgentActive(true);
    setLoadingMsg("Debugging with AI…");
    addLog(`Sending ${validationResult.issues.length} issue(s) to AI…`, "working");

    try {
      const res = await fetch("/api/debug", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ files: activeFiles, issues: validationResult.issues, framework, language }),
      });
      if (!res.ok) throw new Error("Debug request failed");

      let result: DebugResult | null = null;
      await readStream<DebugResult>(res, data => { result = data; });
      if (!result) throw new Error("No result from debug");

      setDebugResult(result);
      setActiveFiles((result as DebugResult).fixedFiles);
      markDone("validate");
      // NOTE: markDone("debug") intentionally NOT called here —
      // the "Apply Policies" button stays visible until the user proceeds.
      setPhase("debug");
      addLog(`Debug complete — ${(result as DebugResult).issueCount} fix(es) applied`, "success");
      setAgentStep("Debug complete — ready to finalize");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Debug failed";
      addLog(msg, "error");
      setError(msg);
    } finally {
      setLoading(false);
      setLoadingMsg("");
      setAgentActive(false);
    }
  };

  // ── Phase 4: Finalize ─────────────────────────────────────────────────────────
  const runFinalize = async (filesToUse: GeneratedFile[] = activeFiles) => {
    setLoading(true);
    setError(null);
    setStreamPreview("");
    setAgentActive(true);
    setPhase("finalize");
    setLoadingMsg("Applying production policies…");
    addLog("Applying production policies…", "working");

    try {
      const res = await fetch("/api/finalize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ files: filesToUse, framework, language }),
      });
      if (!res.ok) throw new Error("Finalize request failed");

      let result: FinalizeResult | null = null;
      await readStream<FinalizeResult>(res, data => { result = data; });
      if (!result) throw new Error("No result from finalize");

      setFinalizeResult(result);
      setActiveFiles((result as FinalizeResult).files);
      if (debugResult) markDone("debug"); // only mark debug done if the user went through it
      markDone("finalize");
      addLog(`Pipeline complete — ${(result as FinalizeResult).changes.length} policies applied`, "success");
      setAgentStep("Pipeline complete ✓");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Finalize failed";
      addLog(msg, "error");
      setError(msg);
    } finally {
      setLoading(false);
      setLoadingMsg("");
      setAgentActive(false);
    }
  };

  const skipToFinalize = () => {
    markDone("validate");
    runFinalize(activeFiles);
  };

  // ── Run tests in multiple browsers ────────────────────────────────────────
  const handleRun = async () => {
    if (!activeFiles.length) return;
    if (selectedBrowsers.length === 0) { setError("Select at least one browser."); return; }

    setRunningTests(true);
    setError(null);
    setStreamPreview("");
    setAgentActive(true);

    const initOutputs: Record<string, string> = {};
    const initStatus:  Record<string, "idle"|"running"|"passed"|"failed"> = {};
    for (const b of selectedBrowsers) { initOutputs[b] = ""; initStatus[b] = "idle"; }
    setBrowserOutputs(initOutputs);
    setBrowserStatus(initStatus);
    addLog(`Launching tests in: ${selectedBrowsers.join(", ")} (${runHeaded ? "headed" : "headless"})`, "working");
    setAgentStep("Running tests…");

    try {
      const res = await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          files: activeFiles, framework, language,
          headed: runHeaded, browsers: selectedBrowsers,
        }),
      });
      if (!res.ok) throw new Error("Run request failed");

      const reader  = res.body!.getReader();
      const decoder = new TextDecoder();
      let buf       = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";

        for (const rawLine of lines.filter(l => l.trim())) {
          let ev: Record<string, unknown>;
          try { ev = JSON.parse(rawLine); } catch { continue; }

          switch (ev.type) {
            case "status":
              addLog(ev.message as string, "working");
              setAgentStep(ev.message as string);
              break;
            case "chunk":
              setStreamPreview(prev => prev + (ev.text as string));
              break;
            case "browser_start":
              setBrowserStatus(prev => ({ ...prev, [ev.browser as string]: "running" }));
              break;
            case "browser_chunk":
              setBrowserOutputs(prev => ({
                ...prev,
                [ev.browser as string]: (prev[ev.browser as string] ?? "") + (ev.text as string),
              }));
              break;
            case "browser_done": {
              const ok = ev.success as boolean;
              setBrowserStatus(prev => ({ ...prev, [ev.browser as string]: ok ? "passed" : "failed" }));
              addLog(`${ev.browser}: ${ok ? "✅ passed" : "❌ failed"} (exit ${ev.exitCode})`, ok ? "success" : "error");
              break;
            }
            case "error":
              setError(ev.message as string);
              break;
          }
        }
      }
      setAgentStep("Test run complete");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Run failed";
      setError(msg);
      addLog(msg, "error");
    } finally {
      setRunningTests(false);
      setAgentActive(false);
    }
  };

  const hasIssues = (validationResult?.issues.length ?? 0) > 0;

  return (
    <div className="min-h-screen dot-grid" style={{ backgroundColor: "var(--bg-base)" }}>

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <header className="glass sticky top-0 z-50" style={{ borderBottom: "1px solid var(--border-subtle)" }}>
        <div className="max-w-[1440px] mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-1.5 text-slate-400 hover:text-slate-200 transition-colors text-sm mr-2">
              <ArrowLeft size={15} /> Back
            </Link>
            <div className="w-px h-5 bg-white/10" />
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-600 flex items-center justify-center shadow-lg shadow-violet-900/50">
              <FileCode2 size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold gradient-text tracking-tight">Sandbox</h1>
              <p className="text-xs text-slate-500">Generate → Validate → Debug → Finalize</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/agent"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-teal-300 hover:text-teal-100 transition-colors"
              style={{ background: "rgba(20,184,166,0.1)", border: "1px solid rgba(20,184,166,0.3)" }}
            >
              <Bot size={13} /> Agent
            </Link>
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full glass text-xs text-slate-400" style={{ border: "1px solid var(--border-subtle)" }}>
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Ollama running locally
            </div>
          </div>
        </div>
      </header>

      {/* ── Two-column layout ───────────────────────────────────────────────── */}
      <div className="max-w-[1440px] mx-auto px-6">
        <div className="flex gap-6 items-stretch">

          {/* ── Main pipeline content ──────────────────────────────────────── */}
          <main className="flex-1 min-w-0 py-8 space-y-8">

            {/* Hero */}
            <div className="text-center space-y-2 animate-fade-up">
              <h2 className="text-3xl font-bold text-slate-100 tracking-tight">
                Test Pipeline <span className="gradient-text">Sandbox</span>
              </h2>
              <p className="text-slate-400 text-sm max-w-xl mx-auto">
                Generate tests, validate structure, debug issues with AI, and produce a
                policy-compliant project — before touching your workspace.
              </p>
            </div>

            {/* Pipeline indicator */}
            <PipelineIndicator current={phase} completed={completed} />

            {/* Wizard steps */}
            <div className="space-y-5 animate-fade-up">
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
                      placeholder={"Describe your test scenario in plain English…\n\nExample: Login to the app, search for a product, add it to cart and verify the total."}
                      value={scenario}
                      onChange={e => setScenario(e.target.value)}
                    />
                    {scenario.length > 0 && (
                      <span className="absolute bottom-3 right-3 text-xs text-slate-600">{scenario.length} chars</span>
                    )}
                  </div>
                  <textarea
                    className="w-full rounded-xl p-4 text-sm text-slate-200 placeholder-slate-600 resize-none focus:outline-none"
                    style={{ background: "rgba(255,255,255,0.04)", border: "1px solid var(--border-subtle)" }}
                    rows={3}
                    placeholder={"(Optional) Test data: base URL, credentials, expected values…"}
                    value={testData}
                    onChange={e => setTestData(e.target.value)}
                  />
                </div>
              </StepCard>
            </div>

            {/* Generate button */}
            <div className="pt-2">
              {canGenerate && !loading ? (
                <button onClick={handleGenerate}
                  className="btn-shimmer w-full py-5 rounded-2xl font-bold text-lg text-white flex items-center justify-center gap-3 tracking-wide">
                  <Sparkles size={22} /> Generate &amp; Validate
                </button>
              ) : loading ? (
                <div className="w-full py-5 rounded-2xl flex items-center justify-center gap-3 glass" style={{ border: "1px solid rgba(99,102,241,0.3)" }}>
                  <Loader2 size={22} className="animate-spin text-indigo-400" />
                  <span className="gradient-text-sm font-semibold text-lg">{loadingMsg || "Working…"}</span>
                </div>
              ) : (
                <div className="space-y-3">
                  <button disabled
                    className="w-full py-5 rounded-2xl font-bold text-lg text-slate-600 flex items-center justify-center gap-3 cursor-not-allowed"
                    style={{ background: "rgba(255,255,255,0.03)", border: "1px solid var(--border-subtle)" }}>
                    <Zap size={22} /> Generate &amp; Validate
                  </button>
                  <div className="flex flex-wrap justify-center gap-2">
                    {!appType   && <span className="px-3 py-1 rounded-full text-xs text-slate-500" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid var(--border-subtle)" }}>① Select app type</span>}
                    {!framework && <span className="px-3 py-1 rounded-full text-xs text-slate-500" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid var(--border-subtle)" }}>② Select framework</span>}
                    {!language  && <span className="px-3 py-1 rounded-full text-xs text-slate-500" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid var(--border-subtle)" }}>③ Select language</span>}
                    {scenario.trim().length <= 10 && <span className="px-3 py-1 rounded-full text-xs text-slate-500" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid var(--border-subtle)" }}>④ Describe scenario</span>}
                  </div>
                </div>
              )}
            </div>

            {/* Error */}
            {error && (
              <div className="flex items-start gap-3 rounded-xl p-4 text-red-300 text-sm animate-fade-up"
                style={{ background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.25)" }}>
                <AlertCircle size={18} className="mt-0.5 shrink-0 text-red-400" />
                <div>
                  <p className="font-medium text-red-300 mb-0.5">Error</p>
                  <p className="text-red-400/80">{error}</p>
                </div>
              </div>
            )}

            {/* ── Validation results ──────────────────────────────────────────── */}
            {generateResult && validationResult && (
              <div className="animate-fade-up">
                <PhaseCard
                  icon={Play}
                  title="Validation Results"
                  done={completed.has("validate")}
                  badge={
                    hasIssues ? (
                      <span className="text-xs text-amber-400 px-2 py-0.5 rounded-full"
                        style={{ background: "rgba(245,158,11,0.12)", border: "1px solid rgba(245,158,11,0.25)" }}>
                        {validationResult.issues.length} issue{validationResult.issues.length !== 1 ? "s" : ""}
                      </span>
                    ) : (
                      <span className="text-xs text-emerald-400 px-2 py-0.5 rounded-full"
                        style={{ background: "rgba(52,211,153,0.12)", border: "1px solid rgba(52,211,153,0.25)" }}>
                        <CheckCircle size={11} className="inline mr-1" />Clean
                      </span>
                    )
                  }
                >
                  <ValidationDisplay result={validationResult} />
                  {/* Action buttons — shown until user proceeds to debug or finalize */}
                  {!completed.has("validate") && !loading && (
                    <div className="flex gap-3 mt-5">
                      {hasIssues ? (
                        <>
                          <button onClick={handleDebug}
                            className="btn-shimmer flex-1 py-3 rounded-xl font-semibold text-sm text-white flex items-center justify-center gap-2">
                            <Bug size={16} /> Debug Issues with AI
                          </button>
                          <button onClick={skipToFinalize}
                            className="px-5 py-3 rounded-xl font-semibold text-sm text-slate-400 hover:text-slate-200 transition-colors"
                            style={{ background: "rgba(255,255,255,0.04)", border: "1px solid var(--border-subtle)" }}>
                            Skip to Finalize
                          </button>
                        </>
                      ) : (
                        <button onClick={skipToFinalize}
                          className="btn-shimmer flex-1 py-3 rounded-xl font-semibold text-sm text-white flex items-center justify-center gap-2">
                          <Shield size={16} /> Apply Policies &amp; Finalize
                        </button>
                      )}
                    </div>
                  )}
                </PhaseCard>
              </div>
            )}

            {/* ── Debug results ──────────────────────────────────────────────── */}
            {debugResult && (
              <div className="animate-fade-up">
                <PhaseCard
                  icon={Bug}
                  title="AI Debug Results"
                  done={completed.has("debug")}
                  badge={
                    <span className="text-xs text-indigo-400 px-2 py-0.5 rounded-full"
                      style={{ background: "rgba(99,102,241,0.12)", border: "1px solid rgba(99,102,241,0.25)" }}>
                      {debugResult.issueCount} fix{debugResult.issueCount !== 1 ? "es" : ""} applied
                    </span>
                  }
                >
                  {debugResult.analysis && (
                    <p className="text-sm text-slate-400 mb-5 leading-relaxed">{debugResult.analysis}</p>
                  )}
                  <MultiFileOutput
                    files={debugResult.fixedFiles}
                    explanation={`${debugResult.fixedFiles.length} files after AI debug`}
                    setupInstructions=""
                  />
                  {/* Button stays visible until finalize completes */}
                  {!completed.has("finalize") && !loading && (
                    <button onClick={() => runFinalize()}
                      className="btn-shimmer w-full py-3 rounded-xl font-semibold text-sm text-white flex items-center justify-center gap-2 mt-5">
                      <Shield size={16} /> Apply Policies &amp; Finalize
                    </button>
                  )}
                </PhaseCard>
              </div>
            )}

            {/* ── Final output ────────────────────────────────────────────────── */}
            {finalizeResult && (
              <div className="animate-fade-up">
                <PhaseCard
                  icon={Shield}
                  title="Final Policy-Compliant Files"
                  done={completed.has("finalize")}
                  badge={
                    <span className="text-xs text-emerald-400 px-2 py-0.5 rounded-full"
                      style={{ background: "rgba(52,211,153,0.12)", border: "1px solid rgba(52,211,153,0.25)" }}>
                      <CheckCircle size={11} className="inline mr-1" />Ready
                    </span>
                  }
                >
                  <p className="text-sm text-slate-400 mb-3">{finalizeResult.summary}</p>
                  {finalizeResult.changes.length > 0 && (
                    <ul className="space-y-1 mb-5">
                      {finalizeResult.changes.map((c, i) => (
                        <li key={i} className="flex items-start gap-2 text-xs text-slate-400">
                          <CheckCircle size={12} className="mt-0.5 shrink-0 text-emerald-400" />{c}
                        </li>
                      ))}
                    </ul>
                  )}
                  <MultiFileOutput
                    files={finalizeResult.files}
                    explanation={`${finalizeResult.files.length} production-ready files`}
                    setupInstructions={generateResult?.setupInstructions ?? ""}
                    modelUsed={generateResult?._model}
                  />
                </PhaseCard>
              </div>
            )}

            {/* ── Run Tests ────────────────────────────────────────────────── */}
            {activeFiles.length > 0 && validationResult && (
              <div className="animate-fade-up">
                <PhaseCard icon={Monitor} title="Run Tests in Browser">
                  {/* Browser + mode selectors */}
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-4">
                      <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider w-20 shrink-0">Browsers</span>
                      <div className="flex flex-wrap gap-2">
                        {(["chromium", "firefox", "webkit"] as const).map(b => {
                          const checked = selectedBrowsers.includes(b);
                          return (
                            <button key={b} onClick={() => toggleBrowser(b)}
                              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all ${
                                checked
                                  ? "text-indigo-200"
                                  : "text-slate-500 hover:text-slate-300"
                              }`}
                              style={{
                                background:  checked ? "rgba(99,102,241,0.15)" : "rgba(255,255,255,0.04)",
                                border:      checked ? "1px solid rgba(99,102,241,0.5)" : "1px solid var(--border-subtle)",
                              }}>
                              {checked && <CheckCircle size={11} />}
                              {b.charAt(0).toUpperCase() + b.slice(1)}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4">
                      <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider w-20 shrink-0">Mode</span>
                      <div className="flex gap-1 rounded-lg p-0.5"
                        style={{ background: "rgba(255,255,255,0.04)", border: "1px solid var(--border-subtle)" }}>
                        {[true, false].map(h => (
                          <button key={String(h)} onClick={() => setRunHeaded(h)}
                            className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-all ${
                              runHeaded === h ? "text-indigo-200" : "text-slate-500 hover:text-slate-300"
                            }`}
                            style={runHeaded === h ? { background: "rgba(99,102,241,0.2)", boxShadow: "inset 0 1px 0 rgba(255,255,255,0.06)" } : {}}>
                            {h ? "Headed" : "Headless"}
                          </button>
                        ))}
                      </div>
                    </div>

                    <button
                      onClick={handleRun}
                      disabled={runningTests || loading || selectedBrowsers.length === 0}
                      className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm transition-all ${
                        runningTests || loading || selectedBrowsers.length === 0
                          ? "text-slate-600 cursor-not-allowed"
                          : "btn-shimmer text-white"
                      }`}
                      style={
                        runningTests || loading || selectedBrowsers.length === 0
                          ? { background: "rgba(255,255,255,0.04)", border: "1px solid var(--border-subtle)" }
                          : {}
                      }
                    >
                      {runningTests
                        ? <><Loader2 size={15} className="animate-spin" /> Running…</>
                        : <><PlayCircle size={15} /> Run in {selectedBrowsers.length} Browser{selectedBrowsers.length !== 1 ? "s" : ""}</>
                      }
                    </button>
                  </div>

                  {/* Per-browser terminal panels */}
                  {Object.keys(browserOutputs).length > 0 && (
                    <div className={`mt-5 grid gap-4 ${selectedBrowsers.length === 1 ? "grid-cols-1" : selectedBrowsers.length === 2 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3"}`}>
                      {selectedBrowsers.map(b => (
                        <BrowserTerminal
                          key={b}
                          browser={b}
                          output={browserOutputs[b] ?? ""}
                          status={browserStatus[b] ?? "idle"}
                        />
                      ))}
                    </div>
                  )}
                </PhaseCard>
              </div>
            )}

            <div className="pb-10" />
          </main>

          {/* ── Tabbed sidebar: Activity | Chat ─────────────────────────────── */}
          <aside className="w-72 xl:w-80 shrink-0 py-8 hidden lg:flex flex-col">
            <div
              className="sticky top-20 flex flex-col glass rounded-2xl overflow-hidden"
              style={{ height: "calc(100vh - 6rem)", border: "1px solid var(--border-subtle)" }}
            >
              {/* Tab header */}
              <div
                className="flex shrink-0 items-center px-1 pt-1 gap-1"
                style={{ borderBottom: "1px solid var(--border-subtle)", background: "rgba(99,102,241,0.05)" }}
              >
                {(["activity", "chat"] as const).map(tab => (
                  <button
                    key={tab}
                    onClick={() => setSidebarTab(tab)}
                    className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-t-lg text-xs font-semibold tracking-wide transition-all ${
                      sidebarTab === tab
                        ? "text-indigo-300 bg-indigo-500/10"
                        : "text-slate-600 hover:text-slate-400"
                    }`}
                  >
                    {tab === "activity" ? <Bot size={12} /> : <MessageSquare size={12} />}
                    {tab === "activity" ? "Activity" : "Chat"}
                    {/* Badge: unread chat indicator */}
                    {tab === "chat" && sidebarTab !== "chat" && activeFiles.length > 0 && (
                      <span className="w-1.5 h-1.5 rounded-full bg-indigo-400" />
                    )}
                  </button>
                ))}
              </div>

              {/* Activity panel (naked — no inner container) */}
              <div className={`flex-1 min-h-0 flex flex-col ${sidebarTab === "activity" ? "" : "hidden"}`}>
                <AgentPanel
                  naked
                  logs={agentLogs}
                  streamPreview={streamPreview}
                  currentStep={agentStep}
                  isActive={agentActive}
                />
              </div>

              {/* Chat panel */}
              <div className={`flex-1 min-h-0 flex flex-col ${sidebarTab === "chat" ? "" : "hidden"}`}>
                <ChatBox
                  context={{
                    framework,
                    language,
                    phase,
                    files: activeFiles,
                    issues: validationResult?.issues,
                  } satisfies ChatContext}
                  onFilesUpdated={handleFilesUpdated}
                />
              </div>
            </div>
          </aside>

        </div>
      </div>

      {/* Mobile: agent status bar ─────────────────────────────────────────── */}
      <div className="fixed bottom-0 left-0 right-0 lg:hidden glass px-4 py-3 flex items-center gap-3 z-40"
        style={{ borderTop: "1px solid var(--border-subtle)" }}>
        {agentActive
          ? <Loader2 size={14} className="text-indigo-400 animate-spin shrink-0" />
          : <Bot size={14} className="text-slate-500 shrink-0" />}
        <span className="text-xs text-slate-400 truncate flex-1">{agentStep || "Agent ready"}</span>
        <span className="text-xs text-indigo-400 flex items-center gap-1">
          <MessageSquare size={12} /> Chat on desktop
        </span>
      </div>

      <footer className="text-center py-8 mt-auto" style={{ borderTop: "1px solid var(--border-subtle)" }}>
        <div className="inline-flex items-center gap-3 px-6 py-3 rounded-2xl"
          style={{ background: "rgba(99,102,241,0.08)", border: "1px solid rgba(99,102,241,0.25)", boxShadow: "0 0 24px rgba(99,102,241,0.12)" }}>
          <div className="w-7 h-7 rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-xs font-black text-white shadow-md shadow-indigo-900/50">R</div>
          <p className="text-sm font-medium text-slate-400">
            Developed by <span className="gradient-text font-bold text-base">Rajasekhar Gavidi</span>
          </p>
        </div>
      </footer>
    </div>
  );
}
