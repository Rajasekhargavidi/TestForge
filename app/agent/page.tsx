"use client";

import {
  useState, useRef, useEffect, useCallback, KeyboardEvent,
} from "react";
import Link from "next/link";
import {
  Bot, Send, Loader2, FolderOpen, FileCode2, ChevronRight, ChevronDown,
  Settings, X, Check, AlertCircle, Terminal, Zap, ArrowLeft, RefreshCw,
  User, Wrench, CheckCircle2, XCircle, ChevronUp,
} from "lucide-react";

// ── Provider catalogue (inline — avoids importing Node.js modules on client) ──
const PROVIDERS = [
  {
    id: "ollama", name: "Ollama (Local)", requiresKey: false,
    defaultBaseUrl: "http://localhost:11434",
    models: ["qwen2.5-coder:7b", "llama3.1:8b", "codellama", "llama3.2:3b", "mistral:7b-instruct"],
  },
  {
    id: "groq", name: "Groq (Fast · Free)", requiresKey: true,
    models: ["llama-3.3-70b-versatile", "llama3-8b-8192", "mixtral-8x7b-32768", "gemma2-9b-it"],
  },
  {
    id: "together", name: "Together AI", requiresKey: true,
    models: ["Qwen/Qwen2.5-Coder-32B-Instruct", "meta-llama/Llama-3.3-70B-Instruct-Turbo", "mistralai/Mixtral-8x7B-Instruct-v0.1"],
  },
  {
    id: "lmstudio", name: "LM Studio (Local)", requiresKey: false,
    defaultBaseUrl: "http://localhost:1234/v1",
    models: ["local-model"],
  },
  {
    id: "huggingface", name: "Hugging Face", requiresKey: true,
    models: ["Qwen/Qwen2.5-Coder-7B-Instruct", "meta-llama/Llama-3.1-8B-Instruct", "microsoft/phi-4"],
  },
];

// ── Types ─────────────────────────────────────────────────────────────────────
type ToolCallEntry = {
  id:       string;
  name:     string;
  params:   Record<string, string>;
  output?:  string;
  success?: boolean;
  expanded: boolean;
};

type AgentMessage = {
  id:         string;
  role:       "user" | "assistant";
  content:    string;
  toolCalls:  ToolCallEntry[];
  timestamp:  string;
  streaming?: boolean;
  error?:     string;
};

type FileNode = {
  name:      string;
  path:      string;
  type:      "file" | "dir";
  children?: FileNode[];
  size?:     number;
  ext?:      string;
};

type ProviderCfg = {
  id:      string;
  name:    string;
  model:   string;
  apiKey:  string;
  baseUrl: string;
};

// ── Helpers ───────────────────────────────────────────────────────────────────
const STORAGE_KEY = "testforge-agent-config";

function loadConfig(): ProviderCfg {
  if (typeof window === "undefined") return defaultCfg();
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") ?? defaultCfg(); } catch { return defaultCfg(); }
}
function defaultCfg(): ProviderCfg {
  return { id: "ollama", name: "Ollama (Local)", model: "qwen2.5-coder:7b", apiKey: "", baseUrl: "http://localhost:11434" };
}
function saveConfig(cfg: ProviderCfg) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
}

function extColor(ext?: string): string {
  switch (ext) {
    case "ts": case "tsx": return "#60a5fa";
    case "js": case "jsx": return "#fbbf24";
    case "py":             return "#34d399";
    case "java":           return "#f97316";
    case "cs":             return "#a78bfa";
    case "json":           return "#86efac";
    case "md":             return "#94a3b8";
    default:               return "#64748b";
  }
}

function formatParams(params: Record<string, string>): string {
  return Object.entries(params)
    .map(([k, v]) => `${k}: ${v.length > 60 ? v.slice(0, 60) + "…" : v}`)
    .join(" · ");
}

// ── FileTree component ────────────────────────────────────────────────────────
function FileTree({ nodes, onFileClick }: { nodes: FileNode[]; onFileClick: (path: string) => void }) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const toggle = (path: string) =>
    setExpanded(prev => { const n = new Set(prev); n.has(path) ? n.delete(path) : n.add(path); return n; });

  function renderNode(node: FileNode, depth = 0) {
    const isExpanded = expanded.has(node.path);
    const pad = depth * 12;

    if (node.type === "dir") {
      return (
        <div key={node.path}>
          <button
            onClick={() => toggle(node.path)}
            className="w-full flex items-center gap-1.5 px-2 py-1 text-xs text-slate-400 hover:text-slate-200 hover:bg-white/5 rounded transition-colors text-left"
            style={{ paddingLeft: `${8 + pad}px` }}
          >
            {isExpanded ? <ChevronDown size={11} className="shrink-0" /> : <ChevronRight size={11} className="shrink-0" />}
            <FolderOpen size={12} className="shrink-0 text-amber-400/70" />
            <span className="truncate">{node.name}</span>
          </button>
          {isExpanded && node.children?.map(c => renderNode(c, depth + 1))}
        </div>
      );
    }

    return (
      <button
        key={node.path}
        onClick={() => onFileClick(node.path)}
        className="w-full flex items-center gap-1.5 px-2 py-1 text-xs text-slate-500 hover:text-slate-300 hover:bg-white/5 rounded transition-colors text-left"
        style={{ paddingLeft: `${8 + pad + 14}px` }}
      >
        <FileCode2 size={11} className="shrink-0" style={{ color: extColor(node.ext) }} />
        <span className="truncate">{node.name}</span>
      </button>
    );
  }

  return <div className="space-y-0.5">{nodes.map(n => renderNode(n))}</div>;
}

// ── ToolCallCard component ────────────────────────────────────────────────────
function ToolCallCard({ tc, onToggle }: { tc: ToolCallEntry; onToggle: () => void }) {
  const done    = tc.output !== undefined;
  const success = tc.success;

  return (
    <div className="rounded-xl overflow-hidden text-xs"
      style={{ background: "rgba(255,255,255,0.04)", border: "1px solid var(--border-subtle)" }}>
      <button
        onClick={onToggle}
        className="w-full flex items-center gap-2 px-3 py-2 hover:bg-white/5 transition-colors text-left"
      >
        <Wrench size={11} className="shrink-0 text-indigo-400" />
        <span className="font-mono font-semibold text-indigo-300">{tc.name}</span>
        <span className="text-slate-600 truncate flex-1">{formatParams(tc.params)}</span>
        {!done
          ? <Loader2 size={11} className="animate-spin text-indigo-400 shrink-0" />
          : success
            ? <CheckCircle2 size={11} className="text-emerald-400 shrink-0" />
            : <XCircle      size={11} className="text-red-400 shrink-0" />}
        {tc.expanded ? <ChevronUp size={11} className="shrink-0 text-slate-600" /> : <ChevronDown size={11} className="shrink-0 text-slate-600" />}
      </button>

      {tc.expanded && (
        <div style={{ borderTop: "1px solid var(--border-subtle)" }}>
          <div className="px-3 py-2 space-y-1">
            <p className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider">Params</p>
            <pre className="text-[11px] text-slate-400 font-mono whitespace-pre-wrap">
              {JSON.stringify(tc.params, null, 2)}
            </pre>
          </div>
          {tc.output !== undefined && (
            <div className="px-3 py-2" style={{ borderTop: "1px solid var(--border-subtle)", background: "rgba(0,0,0,0.2)" }}>
              <p className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider mb-1">Output</p>
              <pre className="text-[11px] text-slate-400 font-mono whitespace-pre-wrap max-h-48 overflow-y-auto leading-relaxed">
                {tc.output.length > 600 ? tc.output.slice(0, 600) + "\n…(truncated)" : tc.output}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Settings Modal ────────────────────────────────────────────────────────────
function SettingsModal({
  cfg, workspace, onSave, onClose,
}: { cfg: ProviderCfg; workspace: string; onSave: (cfg: ProviderCfg, ws: string) => void; onClose: () => void }) {
  const [draft,    setDraft]    = useState<ProviderCfg>({ ...cfg });
  const [ws,       setWs]       = useState(workspace);
  const [wsError,  setWsError]  = useState("");
  const [checking, setChecking] = useState(false);

  const provider  = PROVIDERS.find(p => p.id === draft.id) ?? PROVIDERS[0];
  const models    = provider.models;

  const handleProviderChange = (id: string) => {
    const p = PROVIDERS.find(x => x.id === id)!;
    setDraft({ ...draft, id, name: p.name, model: p.models[0], baseUrl: p.defaultBaseUrl ?? "", apiKey: "" });
  };

  const handleSave = async () => {
    setChecking(true); setWsError("");
    const res = await fetch("/api/agent/files", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ workspace: ws }) }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    setChecking(false);
    if (!data?.valid) { setWsError(data?.error || "Path not accessible"); return; }
    onSave(draft, data.workspace);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: "rgba(0,0,0,0.7)" }} onClick={onClose}>
      <div className="w-full max-w-md mx-4 glass rounded-2xl p-6 space-y-5" style={{ border: "1px solid var(--border-subtle)" }} onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-200 flex items-center gap-2"><Settings size={16} className="text-indigo-400" /> Agent Settings</h2>
          <button onClick={onClose} className="p-1 rounded-lg text-slate-500 hover:text-slate-300 transition-colors"><X size={16} /></button>
        </div>

        {/* Workspace */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-400">Workspace Directory</label>
          <input
            className="w-full rounded-xl px-3 py-2.5 text-sm text-slate-200 focus:outline-none"
            style={{ background: "rgba(255,255,255,0.05)", border: wsError ? "1px solid rgba(239,68,68,0.5)" : "1px solid var(--border-subtle)" }}
            value={ws} onChange={e => { setWs(e.target.value); setWsError(""); }}
            placeholder="C:\Users\you\my-project"
          />
          {wsError && <p className="text-xs text-red-400">{wsError}</p>}
        </div>

        {/* Provider */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-400">LLM Provider</label>
          <select
            className="w-full rounded-xl px-3 py-2.5 text-sm text-slate-200 focus:outline-none"
            style={{ background: "rgba(255,255,255,0.05)", border: "1px solid var(--border-subtle)" }}
            value={draft.id} onChange={e => handleProviderChange(e.target.value)}
          >
            {PROVIDERS.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>

        {/* Model */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-400">Model</label>
          <select
            className="w-full rounded-xl px-3 py-2.5 text-sm text-slate-200 focus:outline-none"
            style={{ background: "rgba(255,255,255,0.05)", border: "1px solid var(--border-subtle)" }}
            value={draft.model} onChange={e => setDraft({ ...draft, model: e.target.value })}
          >
            {models.map(m => <option key={m} value={m}>{m}</option>)}
          </select>
          <p className="text-[11px] text-slate-600">
            {draft.id === "ollama" ? "Make sure Ollama is running and the model is pulled: ollama pull " + draft.model
              : draft.id === "groq" ? "Free at console.groq.com — best: llama-3.3-70b-versatile"
              : draft.id === "together" ? "Open-source models — free credits at api.together.xyz"
              : draft.id === "lmstudio" ? "Start LM Studio server on port 1234"
              : "Get a free API key at huggingface.co/settings/tokens"}
          </p>
        </div>

        {/* API Key */}
        {provider.requiresKey && (
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-400">API Key</label>
            <input
              type="password"
              className="w-full rounded-xl px-3 py-2.5 text-sm text-slate-200 focus:outline-none"
              style={{ background: "rgba(255,255,255,0.05)", border: "1px solid var(--border-subtle)" }}
              value={draft.apiKey} onChange={e => setDraft({ ...draft, apiKey: e.target.value })}
              placeholder="sk-..."
            />
          </div>
        )}

        {/* Base URL override (non-cloud providers) */}
        {(draft.id === "ollama" || draft.id === "lmstudio") && (
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-400">Base URL</label>
            <input
              className="w-full rounded-xl px-3 py-2.5 text-sm text-slate-200 focus:outline-none"
              style={{ background: "rgba(255,255,255,0.05)", border: "1px solid var(--border-subtle)" }}
              value={draft.baseUrl} onChange={e => setDraft({ ...draft, baseUrl: e.target.value })}
            />
          </div>
        )}

        <button
          onClick={handleSave} disabled={checking}
          className="w-full py-2.5 rounded-xl text-sm font-semibold text-white flex items-center justify-center gap-2 transition-all"
          style={{ background: "linear-gradient(135deg,#6366f1,#8b5cf6)" }}
        >
          {checking ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
          {checking ? "Validating workspace…" : "Save Settings"}
        </button>
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function AgentPage() {
  const [messages,     setMessages]     = useState<AgentMessage[]>([]);
  const [input,        setInput]        = useState("");
  const [streaming,    setStreaming]     = useState(false);
  const [statusLine,   setStatusLine]   = useState("");
  const [cfg,          setCfg]          = useState<ProviderCfg>(defaultCfg);
  const [workspace,    setWorkspace]    = useState("");
  const [fileTree,     setFileTree]     = useState<FileNode[]>([]);
  const [treeLoading,  setTreeLoading]  = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [sidebarOpen,  setSidebarOpen]  = useState(true);

  const messagesRef  = useRef<HTMLDivElement>(null);
  const textareaRef  = useRef<HTMLTextAreaElement>(null);
  const msgIdxRef    = useRef(0);

  // Load config + default workspace on mount
  useEffect(() => {
    const saved = loadConfig();
    setCfg(saved);
    // Get default workspace from server
    fetch("/api/agent/files")
      .then(r => r.json())
      .then(d => { if (d.workspace) setWorkspace(d.workspace); })
      .catch(() => {});
  }, []);

  // Fetch file tree whenever workspace changes
  const refreshTree = useCallback(async (ws?: string) => {
    const target = ws ?? workspace;
    if (!target) return;
    setTreeLoading(true);
    try {
      const res  = await fetch(`/api/agent/files?path=${encodeURIComponent(target)}`);
      const data = await res.json();
      if (data.tree) setFileTree(data.tree);
    } catch { /* ignore */ } finally {
      setTreeLoading(false);
    }
  }, [workspace]);

  useEffect(() => { if (workspace) refreshTree(workspace); }, [workspace, refreshTree]);

  // Scroll to bottom within the messages container
  const scrollToBottom = useCallback(() => {
    const el = messagesRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  useEffect(() => { scrollToBottom(); }, [messages, scrollToBottom]);

  // Auto-resize textarea
  const resizeTextarea = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 120) + "px";
  }, []);

  const handleFileClick = useCallback((path: string) => {
    setInput(`read ${path}`);
    textareaRef.current?.focus();
  }, []);

  const handleSend = async () => {
    const text = input.trim();
    if (!text || streaming) return;

    if (!workspace) { setShowSettings(true); return; }

    setInput("");
    if (textareaRef.current) textareaRef.current.style.height = "36px";

    const userMsg: AgentMessage = {
      id:        `${++msgIdxRef.current}`,
      role:      "user",
      content:   text,
      toolCalls: [],
      timestamp: new Date().toLocaleTimeString("en", { hour12: false }),
    };

    // Empty assistant placeholder
    const assistantId = `${++msgIdxRef.current}`;
    const asstMsg: AgentMessage = {
      id:        assistantId,
      role:      "assistant",
      content:   "",
      toolCalls: [],
      timestamp: new Date().toLocaleTimeString("en", { hour12: false }),
      streaming: true,
    };

    setMessages(prev => [...prev, userMsg, asstMsg]);
    setStreaming(true);
    setStatusLine("Starting…");

    // Build history (exclude the empty assistant msg we just added)
    const history = [...messages, userMsg]
      .map(m => ({ role: m.role, content: m.content }));

    try {
      const res = await fetch("/api/agent/chat", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({
          messages:  history,
          workspace,
          provider: {
            id:      cfg.id,
            name:    cfg.name,
            model:   cfg.model,
            apiKey:  cfg.apiKey,
            baseUrl: cfg.baseUrl,
          },
        }),
      });

      if (!res.ok) throw new Error(`Request failed (${res.status})`);

      const reader  = res.body!.getReader();
      const decoder = new TextDecoder();
      let buf = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n"); buf = lines.pop() ?? "";

        for (const line of lines.filter(l => l.trim())) {
          let ev: Record<string, unknown>;
          try { ev = JSON.parse(line); } catch { continue; }

          switch (ev.type) {
            case "status":
              setStatusLine(ev.message as string);
              break;

            case "chunk":
              setMessages(prev => prev.map(m =>
                m.id === assistantId ? { ...m, content: m.content + (ev.text as string) } : m
              ));
              scrollToBottom();
              break;

            case "tool_call":
              setMessages(prev => prev.map(m =>
                m.id !== assistantId ? m : {
                  ...m,
                  toolCalls: [...m.toolCalls, {
                    id:       ev.id as string,
                    name:     ev.name as string,
                    params:   ev.params as Record<string, string>,
                    expanded: true,
                  }],
                }
              ));
              setStatusLine(`Running ${ev.name as string}…`);
              break;

            case "tool_result":
              setMessages(prev => prev.map(m =>
                m.id !== assistantId ? m : {
                  ...m,
                  toolCalls: m.toolCalls.map(tc =>
                    tc.id === ev.id ? { ...tc, output: ev.output as string, success: ev.success as boolean, expanded: false } : tc
                  ),
                }
              ));
              break;

            case "result":
              setMessages(prev => prev.map(m =>
                m.id === assistantId ? { ...m, streaming: false } : m
              ));
              setStatusLine("Done");
              await refreshTree();
              break;

            case "error":
              setMessages(prev => prev.map(m =>
                m.id === assistantId ? { ...m, error: ev.message as string, streaming: false } : m
              ));
              setStatusLine("Error");
              break;
          }
        }
      }
    } catch (err) {
      setMessages(prev => prev.map(m =>
        m.id === assistantId
          ? { ...m, error: err instanceof Error ? err.message : "Request failed", streaming: false }
          : m
      ));
    } finally {
      setStreaming(false);
      setStatusLine("");
      textareaRef.current?.focus();
    }
  };

  const handleKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  const handleSaveSettings = (newCfg: ProviderCfg, newWs: string) => {
    saveConfig(newCfg);
    setCfg(newCfg);
    setWorkspace(newWs);
    setShowSettings(false);
    refreshTree(newWs);
  };

  const toggleToolCard = (msgId: string, tcId: string) => {
    setMessages(prev => prev.map(m =>
      m.id !== msgId ? m : {
        ...m,
        toolCalls: m.toolCalls.map(tc => tc.id === tcId ? { ...tc, expanded: !tc.expanded } : tc),
      }
    ));
  };

  const QUICK_ACTIONS = [
    { label: "📂 List files", value: "list the files in the workspace root" },
    { label: "📄 Read a file", value: "read " },
    { label: "🔍 Search code", value: "search for " },
    { label: "▶ Run tests",    value: "run the test suite" },
  ];

  return (
    <div className="flex flex-col h-screen dot-grid" style={{ backgroundColor: "var(--bg-base)" }}>

      {/* ── Header ───────────────────────────────────────────────────────── */}
      <header className="glass shrink-0 z-40" style={{ borderBottom: "1px solid var(--border-subtle)" }}>
        <div className="px-4 py-3 flex items-center gap-3">
          <Link href="/" className="flex items-center gap-1.5 text-slate-400 hover:text-slate-200 transition-colors text-sm mr-1">
            <ArrowLeft size={15} /> Back
          </Link>
          <div className="w-px h-5 bg-white/10" />

          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-teal-500 to-cyan-600 flex items-center justify-center shadow-lg shadow-teal-900/40">
            <Bot size={18} className="text-white" />
          </div>
          <div className="mr-auto">
            <h1 className="text-base font-bold gradient-text tracking-tight">AI Agent</h1>
            <p className="text-[11px] text-slate-500">Reads · Writes · Runs — like Claude Code</p>
          </div>

          {/* Provider + Model selectors */}
          <div className="hidden sm:flex items-center gap-2">
            <select
              className="text-xs text-slate-300 rounded-lg px-2 py-1.5 focus:outline-none"
              style={{ background: "rgba(255,255,255,0.06)", border: "1px solid var(--border-subtle)" }}
              value={cfg.id}
              onChange={e => {
                const p = PROVIDERS.find(x => x.id === e.target.value)!;
                const next = { ...cfg, id: p.id, name: p.name, model: p.models[0], baseUrl: (p as {defaultBaseUrl?: string}).defaultBaseUrl ?? "" };
                saveConfig(next); setCfg(next);
              }}
            >
              {PROVIDERS.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <select
              className="text-xs text-slate-300 rounded-lg px-2 py-1.5 focus:outline-none max-w-[180px]"
              style={{ background: "rgba(255,255,255,0.06)", border: "1px solid var(--border-subtle)" }}
              value={cfg.model}
              onChange={e => { const next = { ...cfg, model: e.target.value }; saveConfig(next); setCfg(next); }}
            >
              {(PROVIDERS.find(p => p.id === cfg.id)?.models ?? [cfg.model]).map(m => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>

          <button
            onClick={() => setShowSettings(true)}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-200 transition-colors"
            style={{ background: "rgba(255,255,255,0.05)", border: "1px solid var(--border-subtle)" }}
            title="Settings"
          >
            <Settings size={15} />
          </button>
        </div>
      </header>

      {/* ── Body: file tree + chat ────────────────────────────────────────── */}
      <div className="flex flex-1 min-h-0 overflow-hidden">

        {/* Left: File tree */}
        {sidebarOpen && (
          <aside
            className="w-56 xl:w-64 shrink-0 flex flex-col border-r overflow-hidden"
            style={{ borderColor: "var(--border-subtle)", background: "rgba(0,0,0,0.2)" }}
          >
            <div className="flex items-center gap-2 px-3 py-2 shrink-0" style={{ borderBottom: "1px solid var(--border-subtle)" }}>
              <FolderOpen size={13} className="text-amber-400/70 shrink-0" />
              <span className="text-[11px] text-slate-500 truncate flex-1 font-mono">{workspace ? workspace.split(/[\\/]/).pop() : "workspace"}</span>
              <button onClick={() => refreshTree()} disabled={treeLoading} className="text-slate-600 hover:text-slate-400 transition-colors">
                <RefreshCw size={11} className={treeLoading ? "animate-spin" : ""} />
              </button>
              <button onClick={() => setSidebarOpen(false)} className="text-slate-600 hover:text-slate-400 transition-colors">
                <X size={11} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-2" style={{ overscrollBehavior: "contain" }}>
              {fileTree.length > 0
                ? <FileTree nodes={fileTree} onFileClick={handleFileClick} />
                : <p className="px-3 py-4 text-[11px] text-slate-600 text-center">
                    {workspace ? "No files" : "Set a workspace in Settings"}
                  </p>}
            </div>
          </aside>
        )}

        {/* Main: chat */}
        <main className="flex-1 min-w-0 flex flex-col min-h-0">

          {/* Messages */}
          <div
            ref={messagesRef}
            className="flex-1 overflow-y-auto px-4 py-6 space-y-5 min-h-0"
            style={{ overscrollBehavior: "contain" }}
          >
            {messages.length === 0 && (
              <div className="flex flex-col items-center justify-center h-full gap-4 text-center">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-teal-500/20 to-cyan-600/20 flex items-center justify-center"
                  style={{ border: "1px solid rgba(20,184,166,0.2)" }}>
                  <Bot size={28} className="text-teal-400/60" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-slate-300 mb-1">Your AI Coding Agent</h2>
                  <p className="text-sm text-slate-600 max-w-sm leading-relaxed">
                    Reads files, writes code, runs commands — just like Claude Code.<br />
                    Set a workspace in{" "}
                    <button onClick={() => setShowSettings(true)} className="text-indigo-400 hover:text-indigo-300">Settings</button>
                    {" "}and describe what you want to build.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 justify-center mt-2">
                  {QUICK_ACTIONS.map(a => (
                    <button key={a.label}
                      onClick={() => { setInput(a.value); textareaRef.current?.focus(); }}
                      className="px-3 py-1.5 rounded-full text-xs text-slate-400 hover:text-slate-200 transition-colors"
                      style={{ background: "rgba(255,255,255,0.05)", border: "1px solid var(--border-subtle)" }}>
                      {a.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map(msg => (
              <div key={msg.id} className={`flex gap-3 ${msg.role === "user" ? "flex-row-reverse" : "flex-row"}`}>
                {/* Avatar */}
                <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                  msg.role === "user"
                    ? "bg-gradient-to-br from-indigo-500 to-violet-600"
                    : "bg-gradient-to-br from-teal-600 to-cyan-700"
                }`} style={{ border: "1px solid rgba(255,255,255,0.1)" }}>
                  {msg.role === "user" ? <User size={12} className="text-white" /> : <Bot size={12} className="text-white" />}
                </div>

                {/* Bubble */}
                <div className={`max-w-[75%] flex flex-col gap-2 ${msg.role === "user" ? "items-end" : "items-start"}`}>
                  <div
                    className="px-4 py-3 rounded-2xl text-sm leading-relaxed"
                    style={msg.role === "user"
                      ? { background: "linear-gradient(135deg,#6366f1,#8b5cf6)", color: "#fff", borderRadius: "16px 4px 16px 16px" }
                      : { background: "rgba(255,255,255,0.05)", border: "1px solid var(--border-subtle)", color: "#cbd5e1", borderRadius: "4px 16px 16px 16px" }
                    }
                  >
                    {msg.error ? (
                      <div className="flex items-start gap-2 text-red-300">
                        <AlertCircle size={14} className="mt-0.5 shrink-0" />
                        <span>{msg.error}</span>
                      </div>
                    ) : (
                      <pre className="whitespace-pre-wrap font-sans text-sm">
                        {msg.content || (msg.streaming ? "" : "(no response)")}
                        {msg.streaming && !msg.content && (
                          <span className="inline-flex gap-1 items-center">
                            {[0,1,2].map(i => <span key={i} className="w-1.5 h-1.5 rounded-full bg-teal-400 animate-pulse inline-block" style={{ animationDelay: `${i*150}ms` }} />)}
                          </span>
                        )}
                        {msg.streaming && msg.content && <span className="text-teal-400 animate-pulse">▋</span>}
                      </pre>
                    )}
                  </div>

                  {/* Tool call cards */}
                  {msg.toolCalls.length > 0 && (
                    <div className="w-full max-w-lg space-y-1.5">
                      {msg.toolCalls.map(tc => (
                        <ToolCallCard key={tc.id} tc={tc} onToggle={() => toggleToolCard(msg.id, tc.id)} />
                      ))}
                    </div>
                  )}

                  <span className="text-[10px] text-slate-700 px-1">{msg.timestamp}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Input bar */}
          <div className="shrink-0 px-4 pb-4 pt-3" style={{ borderTop: "1px solid var(--border-subtle)", background: "rgba(0,0,0,0.15)" }}>
            {/* Quick actions */}
            {!streaming && messages.length === 0 && (
              <div className="flex flex-wrap gap-2 mb-3">
                {QUICK_ACTIONS.map(a => (
                  <button key={a.label}
                    onClick={() => { setInput(a.value); textareaRef.current?.focus(); }}
                    className="px-2.5 py-1 rounded-full text-xs text-slate-500 hover:text-slate-300 transition-colors"
                    style={{ background: "rgba(255,255,255,0.04)", border: "1px solid var(--border-subtle)" }}>
                    {a.label}
                  </button>
                ))}
              </div>
            )}

            {/* Status line */}
            {(streaming || statusLine) && (
              <div className="flex items-center gap-2 mb-2">
                {streaming && <Loader2 size={12} className="text-teal-400 animate-spin shrink-0" />}
                <span className="text-xs text-teal-400/80 truncate">{statusLine}</span>
              </div>
            )}

            <div className="flex gap-2 items-end">
              {!sidebarOpen && (
                <button onClick={() => setSidebarOpen(true)} className="w-9 h-9 shrink-0 rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-300 transition-colors"
                  style={{ background: "rgba(255,255,255,0.04)", border: "1px solid var(--border-subtle)" }}>
                  <FolderOpen size={15} />
                </button>
              )}

              <textarea
                ref={textareaRef}
                className="flex-1 rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 resize-none focus:outline-none transition-all"
                style={{
                  background:  "rgba(255,255,255,0.05)",
                  border:      input ? "1px solid rgba(20,184,166,0.45)" : "1px solid var(--border-subtle)",
                  minHeight:   "42px",
                  maxHeight:   "120px",
                  height:      "42px",
                  overflowY:   "auto",
                }}
                placeholder={workspace ? "Describe a task — the agent will read files, write code, run commands…" : "Set a workspace in Settings first…"}
                value={input}
                onChange={e => { setInput(e.target.value); resizeTextarea(); }}
                onKeyDown={handleKey}
                disabled={streaming}
              />

              <button
                onClick={handleSend}
                disabled={!input.trim() || streaming}
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-all"
                style={{
                  background: input.trim() && !streaming ? "linear-gradient(135deg,#14b8a6,#06b6d4)" : "rgba(255,255,255,0.05)",
                  border:     "1px solid rgba(20,184,166,0.3)",
                }}
              >
                {streaming
                  ? <Loader2 size={15} className="text-teal-400 animate-spin" />
                  : <Send    size={15} className={input.trim() ? "text-white" : "text-slate-600"} />}
              </button>
            </div>
            <p className="text-[10px] text-slate-700 mt-1.5">Enter to send · Shift+Enter for new line · Agent can read/write files and run commands</p>
          </div>
        </main>
      </div>

      {/* Settings modal */}
      {showSettings && (
        <SettingsModal
          cfg={cfg}
          workspace={workspace}
          onSave={handleSaveSettings}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
