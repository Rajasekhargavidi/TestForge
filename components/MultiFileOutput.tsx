"use client";

import { useState } from "react";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { vscDarkPlus } from "react-syntax-highlighter/dist/esm/styles/prism";
import { Copy, Check, ChevronDown, ChevronUp, FileCode, FolderOpen } from "lucide-react";
import { GeneratedFile } from "@/types";

type Props = {
  files: GeneratedFile[];
  explanation: string;
  setupInstructions: string;
  modelUsed?: string;
};

function getSyntaxLang(path: string): string {
  if (path.endsWith(".ts") || path.endsWith(".tsx")) return "typescript";
  if (path.endsWith(".js") || path.endsWith(".jsx")) return "javascript";
  if (path.endsWith(".py"))   return "python";
  if (path.endsWith(".java")) return "java";
  if (path.endsWith(".cs"))   return "csharp";
  if (path.endsWith(".rb"))   return "ruby";
  if (path.endsWith(".kt"))   return "kotlin";
  if (path.endsWith(".xml") || path.endsWith(".xaml")) return "xml";
  if (path.endsWith(".json")) return "json";
  if (path.endsWith(".txt") || path.endsWith(".ini")) return "ini";
  return "typescript";
}

function getFileIcon(path: string): string {
  if (path.includes("config") || path.endsWith(".json") || path.endsWith(".ini") || path.endsWith(".txt")) return "⚙️";
  if (path.includes("spec") || path.includes("test") || path.includes(".cy.")) return "🧪";
  if (path.includes("Page") || path.includes("page")) return "📄";
  if (path.includes("Helper") || path.includes("helper") || path.includes("Factory") || path.includes("factory")) return "🔧";
  if (path.includes("fixture") || path.includes("testData") || path.includes("test_data") || path.includes("Data")) return "📦";
  if (path.includes("command")) return "⚡";
  if (path.endsWith(".xml") || path.endsWith(".xaml")) return "🤖";
  return "📝";
}

function getFileName(path: string): string {
  return path.split("/").pop() || path;
}

function groupByFolder(files: GeneratedFile[]): Record<string, GeneratedFile[]> {
  const groups: Record<string, GeneratedFile[]> = {};
  for (const file of files) {
    const parts = file.path.split("/");
    const folder = parts.length > 1 ? parts.slice(0, -1).join("/") : "root";
    if (!groups[folder]) groups[folder] = [];
    groups[folder].push(file);
  }
  return groups;
}

export default function MultiFileOutput({ files, explanation, setupInstructions, modelUsed }: Props) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);
  const [showSetup, setShowSetup] = useState(false);

  const activeFile = files[activeIndex];
  const groups = groupByFolder(files);

  const handleCopy = async (content: string, index: number) => {
    await navigator.clipboard.writeText(content);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const handleCopyAll = async () => {
    const all = files.map(f => `// ===== ${f.path} =====\n${f.content}`).join("\n\n");
    await navigator.clipboard.writeText(all);
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 2000);
  };

  return (
    <div className="space-y-4">
      {/* Summary bar */}
      <div className="flex items-center justify-between rounded-xl px-5 py-3.5" style={{ background: "rgba(99,102,241,0.08)", border: "1px solid rgba(99,102,241,0.2)" }}>
        <p className="text-indigo-200/80 text-sm leading-relaxed flex-1">{explanation}</p>
        <div className="flex items-center gap-3 ml-4 shrink-0">
          {modelUsed && (
            <span className="text-xs px-2.5 py-1 rounded-full font-medium" style={{ background: "rgba(255,255,255,0.05)", border: "1px solid var(--border-subtle)", color: "#94a3b8" }}>
              {modelUsed.includes("llama3") ? "⚡ fast" : "🎯 accurate"}
            </span>
          )}
          <button
            onClick={handleCopyAll}
            className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg transition-all"
            style={{ background: "rgba(99,102,241,0.15)", border: "1px solid rgba(99,102,241,0.35)", color: "#a5b4fc" }}
          >
            {copiedAll ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
            {copiedAll ? "Copied!" : "Copy all files"}
          </button>
        </div>
      </div>

      {/* Main editor layout */}
      <div className="flex rounded-2xl overflow-hidden" style={{ border: "1px solid var(--border-subtle)", minHeight: "520px" }}>
        {/* File tree sidebar */}
        <div className="w-60 shrink-0 overflow-y-auto" style={{ background: "rgba(0,0,0,0.3)", borderRight: "1px solid var(--border-subtle)" }}>
          <div className="px-4 py-3 flex items-center gap-2" style={{ borderBottom: "1px solid var(--border-subtle)" }}>
            <FolderOpen size={13} className="text-indigo-400" />
            <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">Explorer</span>
          </div>
          {Object.entries(groups).map(([folder, folderFiles]) => (
            <div key={folder}>
              {folder !== "root" && (
                <div className="px-4 py-2 text-xs font-semibold text-slate-500 mt-1 flex items-center gap-1.5">
                  <span>📁</span> {folder}
                </div>
              )}
              {folderFiles.map((file) => {
                const globalIndex = files.indexOf(file);
                const isActive = globalIndex === activeIndex;
                return (
                  <button
                    key={file.path}
                    onClick={() => setActiveIndex(globalIndex)}
                    className="w-full text-left px-4 py-2 flex items-start gap-2 transition-all duration-150 text-xs"
                    style={{
                      background: isActive ? "rgba(99,102,241,0.15)" : "transparent",
                      borderLeft: isActive ? "2px solid #6366f1" : "2px solid transparent",
                      color: isActive ? "#c7d2fe" : "#64748b",
                    }}
                  >
                    <span className="shrink-0 mt-0.5">{getFileIcon(file.path)}</span>
                    <div className="min-w-0">
                      <div className="truncate font-mono font-medium">{getFileName(file.path)}</div>
                      <div className="truncate mt-0.5" style={{ fontSize: "10px", color: isActive ? "#818cf8" : "#475569" }}>{file.description}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        {/* Code panel */}
        <div className="flex-1 flex flex-col min-w-0" style={{ background: "#0d0d17" }}>
          {/* File header */}
          <div className="flex items-center justify-between px-4 py-2.5 shrink-0" style={{ borderBottom: "1px solid var(--border-subtle)", background: "rgba(0,0,0,0.2)" }}>
            <div className="flex items-center gap-2">
              <FileCode size={13} className="text-indigo-400" />
              <span className="text-xs font-mono text-slate-300">{activeFile?.path}</span>
              <span className="text-xs text-slate-600 ml-1">·</span>
              <span className="text-xs text-slate-600">{activeFile?.description}</span>
            </div>
            <button
              onClick={() => handleCopy(activeFile?.content || "", activeIndex)}
              className="flex items-center gap-1.5 text-xs transition-colors"
              style={{ color: copiedIndex === activeIndex ? "#34d399" : "#64748b" }}
            >
              {copiedIndex === activeIndex ? <Check size={13} /> : <Copy size={13} />}
              {copiedIndex === activeIndex ? "Copied!" : "Copy"}
            </button>
          </div>

          {/* Code */}
          <div className="flex-1 overflow-auto">
            <SyntaxHighlighter
              language={getSyntaxLang(activeFile?.path || "")}
              style={vscDarkPlus}
              customStyle={{ margin: 0, borderRadius: 0, fontSize: "12.5px", minHeight: "100%", background: "#0d0d17", padding: "20px" }}
              showLineNumbers
              lineNumberStyle={{ color: "#2d2d4e", minWidth: "2.5em" }}
            >
              {activeFile?.content || ""}
            </SyntaxHighlighter>
          </div>

          {/* Tab bar */}
          <div className="flex overflow-x-auto shrink-0" style={{ borderTop: "1px solid var(--border-subtle)", background: "rgba(0,0,0,0.3)" }}>
            {files.map((file, index) => (
              <button
                key={file.path}
                onClick={() => setActiveIndex(index)}
                className="px-3 py-2 text-xs font-mono whitespace-nowrap flex items-center gap-1.5 transition-all"
                style={{
                  borderRight: "1px solid var(--border-subtle)",
                  borderTop: index === activeIndex ? "2px solid #6366f1" : "2px solid transparent",
                  background: index === activeIndex ? "rgba(99,102,241,0.1)" : "transparent",
                  color: index === activeIndex ? "#a5b4fc" : "#475569",
                }}
              >
                {getFileIcon(file.path)} {getFileName(file.path)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Setup instructions */}
      <div className="rounded-xl overflow-hidden" style={{ border: "1px solid var(--border-subtle)" }}>
        <button
          onClick={() => setShowSetup(!showSetup)}
          className="w-full flex items-center justify-between px-5 py-3.5 text-sm transition-colors"
          style={{ background: "rgba(255,255,255,0.03)", color: "#94a3b8" }}
        >
          <span className="font-semibold flex items-center gap-2 text-slate-300">🚀 Setup & Run Instructions</span>
          {showSetup ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </button>
        {showSetup && (
          <div className="p-5 text-sm font-mono whitespace-pre-wrap leading-relaxed" style={{ background: "rgba(0,0,0,0.3)", color: "#4ade80" }}>
            {setupInstructions}
          </div>
        )}
      </div>
    </div>
  );
}
