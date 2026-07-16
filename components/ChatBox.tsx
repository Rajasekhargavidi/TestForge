"use client";

import { useState, useRef, useEffect, useCallback, KeyboardEvent } from "react";
import { Send, Loader2, FileCode2, User, Bot, MessageSquare } from "lucide-react";
import type { GeneratedFile, SyntaxIssue } from "@/types";

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  updatedFiles?: GeneratedFile[];
  runResult?: { success: boolean; exitCode: number };
};

export type ChatContext = {
  framework: string | null;
  language: string | null;
  phase: string;
  files: GeneratedFile[];
  /** Known issues from the validate step — helps the agent debug accurately */
  issues?: SyntaxIssue[];
};

type Props = {
  context: ChatContext;
  onFilesUpdated: (files: GeneratedFile[]) => void;
};

const FILE_BLOCK         = /===FILE:\s*[\s\S]*?===END===/g;
const FILE_BLOCK_PARTIAL = /===FILE:[\s\S]*/;

function stripFileBlocks(text: string) {
  return text.replace(FILE_BLOCK, "").replace(FILE_BLOCK_PARTIAL, "").trim();
}

export default function ChatBox({ context, onFilesUpdated }: Props) {
  const [messages,         setMessages]         = useState<ChatMessage[]>([]);
  const [input,            setInput]             = useState("");
  const [isStreaming,      setIsStreaming]        = useState(false);
  const [streamingContent, setStreamingContent]  = useState("");

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const textareaRef          = useRef<HTMLTextAreaElement>(null);
  const idxRef               = useRef(0);
  const prevFilesLenRef      = useRef(0);

  // Scroll chat container directly — never touches the page scroll
  const scrollToBottom = useCallback((smooth = true) => {
    const el = messagesContainerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "instant" });
  }, []);

  useEffect(() => { scrollToBottom(); }, [messages.length, scrollToBottom]);
  useEffect(() => { scrollToBottom(false); }, [streamingContent, scrollToBottom]);

  // Auto-resize textarea as user types
  const resizeTextarea = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 96) + "px";
  }, []);

  // Inject welcome message once when files first become available
  useEffect(() => {
    const len = context.files.length;
    if (len > 0 && len !== prevFilesLenRef.current && messages.length === 0) {
      prevFilesLenRef.current = len;
      setMessages([{
        id: "welcome",
        role: "assistant",
        content: `I've reviewed ${len} generated test file${len !== 1 ? "s" : ""}${context.framework ? ` for ${context.framework}` : ""}. Ask me anything — add scenarios, fix issues, change selectors, or say "run the tests in headed chromium" to execute them.`,
        timestamp: new Date().toLocaleTimeString("en", { hour12: false }),
      }]);
    } else {
      prevFilesLenRef.current = len;
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [context.files.length]);

  const handleSend = async () => {
    const text = input.trim();
    if (!text || isStreaming) return;
    setInput("");
    if (textareaRef.current) { textareaRef.current.style.height = "36px"; }

    const userMsg: ChatMessage = {
      id: `${++idxRef.current}`,
      role: "user",
      content: text,
      timestamp: new Date().toLocaleTimeString("en", { hour12: false }),
    };
    setMessages(prev => [...prev, userMsg]);
    setIsStreaming(true);
    setStreamingContent("");

    try {
      const history = [...messages, userMsg]
        .filter(m => m.id !== "welcome")
        .map(m => ({ role: m.role, content: m.content }));

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history, context }),
      });
      if (!res.ok) throw new Error(`Chat request failed (${res.status})`);

      const reader  = res.body!.getReader();
      const decoder = new TextDecoder();
      let buf = "", fullContent = "";
      let updatedFiles: GeneratedFile[] | null = null;
      let runResult: { success: boolean; exitCode: number } | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";

        for (const line of lines.filter(l => l.trim())) {
          try {
            const ev = JSON.parse(line);
            if (ev.type === "chunk") {
              fullContent += ev.text;
              setStreamingContent(fullContent);
            } else if (ev.type === "result") {
              updatedFiles = ev.updatedFiles ?? null;
              runResult    = ev.runResult ?? null;
            } else if (ev.type === "error") {
              throw new Error(ev.message);
            }
          } catch { /* skip malformed */ }
        }
      }

      const display = stripFileBlocks(fullContent) || "Done.";
      setMessages(prev => [...prev, {
        id: `${++idxRef.current}`,
        role: "assistant",
        content: display,
        timestamp: new Date().toLocaleTimeString("en", { hour12: false }),
        updatedFiles: updatedFiles ?? undefined,
        runResult:    runResult   ?? undefined,
      }]);
    } catch (err) {
      setMessages(prev => [...prev, {
        id: `${++idxRef.current}`,
        role: "assistant",
        content: `Error: ${err instanceof Error ? err.message : "Request failed. Is Ollama running?"}`,
        timestamp: new Date().toLocaleTimeString("en", { hour12: false }),
      }]);
    } finally {
      setIsStreaming(false);
      setStreamingContent("");
      textareaRef.current?.focus();
    }
  };

  const handleKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  return (
    <div className="flex flex-col h-full min-h-0">

      {/* ── Messages ─────────────────────────────────────────────────────── */}
      <div
        ref={messagesContainerRef}
        className="flex-1 overflow-y-auto px-3 py-3 space-y-3 min-h-0"
        style={{ overscrollBehavior: "contain" }}
      >
        {messages.length === 0 && !isStreaming && (
          <div className="flex flex-col items-center justify-center h-full gap-3 text-center py-8">
            <div className="w-10 h-10 rounded-full flex items-center justify-center"
              style={{ background: "rgba(99,102,241,0.08)", border: "1px solid rgba(99,102,241,0.15)" }}>
              <MessageSquare size={18} className="text-indigo-400/40" />
            </div>
            <p className="text-xs text-slate-600 max-w-[180px] leading-relaxed">
              Generate tests first, then chat with the agent to refine them.
            </p>
          </div>
        )}

        {messages.map(msg => (
          <div key={msg.id} className={`flex gap-2 ${msg.role === "user" ? "flex-row-reverse" : "flex-row"}`}>
            <div className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
              msg.role === "user"
                ? "bg-gradient-to-br from-indigo-500 to-violet-600"
                : "bg-gradient-to-br from-slate-700 to-slate-600"
            }`} style={{ border: "1px solid rgba(255,255,255,0.1)" }}>
              {msg.role === "user"
                ? <User size={10} className="text-white" />
                : <Bot  size={10} className="text-slate-300" />}
            </div>

            <div className={`max-w-[85%] flex flex-col gap-1.5 ${msg.role === "user" ? "items-end" : "items-start"}`}>
              <div
                className="px-3 py-2 rounded-xl text-xs leading-relaxed"
                style={msg.role === "user"
                  ? { background: "linear-gradient(135deg,#6366f1,#8b5cf6)", color: "#fff", borderRadius: "12px 4px 12px 12px" }
                  : { background: "rgba(255,255,255,0.06)", border: "1px solid var(--border-subtle)", color: "#cbd5e1", borderRadius: "4px 12px 12px 12px" }
                }
              >
                <pre className="whitespace-pre-wrap font-sans">{msg.content}</pre>
              </div>

              {msg.updatedFiles && msg.updatedFiles.length > 0 && (
                <button
                  onClick={() => onFilesUpdated(msg.updatedFiles!)}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-indigo-300 hover:text-white transition-all"
                  style={{ background: "rgba(99,102,241,0.15)", border: "1px solid rgba(99,102,241,0.35)" }}
                >
                  <FileCode2 size={11} />
                  Apply {msg.updatedFiles.length} file change{msg.updatedFiles.length !== 1 ? "s" : ""}
                </button>
              )}

              {msg.runResult && (
                <div
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium"
                  style={msg.runResult.success
                    ? { background: "rgba(52,211,153,0.12)", border: "1px solid rgba(52,211,153,0.35)", color: "#6ee7b7" }
                    : { background: "rgba(239,68,68,0.10)", border: "1px solid rgba(239,68,68,0.35)", color: "#fca5a5" }
                  }
                >
                  {msg.runResult.success ? "✅ Tests passed" : `❌ Tests failed (exit ${msg.runResult.exitCode})`}
                </div>
              )}

              <span className="text-[10px] text-slate-700 px-1">{msg.timestamp}</span>
            </div>
          </div>
        ))}

        {/* Streaming bubble */}
        {isStreaming && (
          <div className="flex gap-2 flex-row">
            <div className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 bg-gradient-to-br from-slate-700 to-slate-600"
              style={{ border: "1px solid rgba(255,255,255,0.1)" }}>
              <Bot size={10} className="text-slate-300" />
            </div>
            <div className="max-w-[85%]">
              <div className="px-3 py-2 rounded-xl text-xs leading-relaxed"
                style={{ background: "rgba(255,255,255,0.06)", border: "1px solid var(--border-subtle)", color: "#cbd5e1", borderRadius: "4px 12px 12px 12px" }}>
                {streamingContent ? (
                  <pre className="whitespace-pre-wrap font-sans">
                    {stripFileBlocks(streamingContent)}
                    <span className="text-indigo-400 animate-pulse">▋</span>
                  </pre>
                ) : (
                  <div className="flex gap-1 items-center py-0.5">
                    {[0, 1, 2].map(i => (
                      <span key={i} className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse"
                        style={{ animationDelay: `${i * 150}ms` }} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── Input ────────────────────────────────────────────────────────── */}
      <div className="shrink-0 px-3 pb-3 pt-2" style={{ borderTop: "1px solid var(--border-subtle)" }}>
        <div className="flex gap-2 items-end">
          <textarea
            ref={textareaRef}
            className="flex-1 rounded-xl px-3 py-2 text-xs text-slate-200 placeholder-slate-600 resize-none focus:outline-none transition-all"
            style={{
              background: "rgba(255,255,255,0.04)",
              border: input ? "1px solid rgba(99,102,241,0.45)" : "1px solid var(--border-subtle)",
              minHeight: "36px",
              maxHeight: "96px",
              height: "36px",
              overflowY: "auto",
            }}
            placeholder="Ask me to add tests, fix issues, or run tests in headed mode…"
            value={input}
            onChange={e => { setInput(e.target.value); resizeTextarea(); }}
            onKeyDown={handleKey}
            disabled={isStreaming}
          />
          <button
            onClick={handleSend}
            disabled={!input.trim() || isStreaming}
            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-all"
            style={{
              background: input.trim() && !isStreaming ? "linear-gradient(135deg,#6366f1,#8b5cf6)" : "rgba(255,255,255,0.05)",
              border: "1px solid rgba(99,102,241,0.3)",
            }}
          >
            {isStreaming
              ? <Loader2 size={13} className="text-indigo-400 animate-spin" />
              : <Send    size={13} className={input.trim() ? "text-white" : "text-slate-600"} />}
          </button>
        </div>
        <p className="text-[10px] text-slate-700 mt-1">Enter to send · Shift+Enter for new line</p>
      </div>
    </div>
  );
}
