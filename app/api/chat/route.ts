import { NextRequest } from "next/server";
import type { GeneratedFile, SyntaxIssue } from "@/types";
import { runTests, buildTestCommand } from "@/lib/testRunner";

const OLLAMA_URL     = process.env.OLLAMA_URL             || "http://localhost:11434";
const MODEL_FAST     = process.env.OLLAMA_MODEL_FAST      || "llama3.2:3b";
const MODEL_ACCURATE = process.env.OLLAMA_MODEL_ACCURATE  || "codellama";

type OllamaMessage = { role: "system" | "user" | "assistant"; content: string };

type ChatContext = {
  framework?: string | null;
  language?: string | null;
  phase?: string;
  files?: Array<{ path: string; description: string; content: string }>;
  issues?: SyntaxIssue[];
};

// ── Intent detection ──────────────────────────────────────────────────────────
const RUN_INTENT    = /\b(run|execute|launch|start|trigger)\s*(the\s*)?(test|tests|spec|suite|it)\b/i;
const DEBUG_INTENT  = /\b(debug|debugg|fix\s*(the\s*)?(issue|error|problem|bug|fail)|find\s*(and\s*)?fix|repair|correct\s*(the\s*)?test)\b/i;
const MODIFY_INTENT = /\b(add|create|modif|updat|chang|write|implement|refactor|rewrite|rename|remove|delete|generat)\b/i;

const BROWSER_RE    = /\b(chromium|chrome|firefox|webkit|safari)\b/i;
const HEADED_RE     = /\bheaded\b/i;
const HEADLESS_RE   = /\bheadless\b/i;

function classifyIntent(msg: string): "run" | "debug" | "modify" | "question" {
  if (RUN_INTENT.test(msg))    return "run";
  if (DEBUG_INTENT.test(msg))  return "debug";
  if (MODIFY_INTENT.test(msg)) return "modify";
  return "question";
}

// ── Prompt builders ───────────────────────────────────────────────────────────
function buildDebugPrompt(
  files: ChatContext["files"],
  issues: SyntaxIssue[],
  framework: string,
  language: string,
  userRequest: string,
): string {
  const issueList = issues.length
    ? issues.map(i => `- ${i.file}${i.line ? `:${i.line}` : ""}: ${i.message}`).join("\n")
    : "  (no issues pre-detected — scan files yourself)";

  const fileContents = (files ?? [])
    .map(f => `===FILE: ${f.path}===\n${f.content}\n===END===`)
    .join("\n\n");

  return `You are a senior ${framework} (${language}) test automation engineer.
The user asked: "${userRequest}"

PRE-DETECTED ISSUES:
${issueList}

CURRENT FILES:
${fileContents}

1. Analyse ALL issues — both the ones listed above and any others you find.
2. Fix every issue completely.
3. Start your response with:
   ANALYSIS: <what was wrong and what you fixed — be specific>
   FIXES APPLIED:
   - <bullet per fix>

4. Then output EVERY file with all fixes applied:
===FILE: <filepath>===
<complete corrected content — no truncation, no placeholders>
===END===`;
}

function buildSystemPrompt(ctx: ChatContext): string {
  const fw    = ctx.framework || "unknown";
  const lang  = ctx.language  || "unknown";
  const phase = ctx.phase     || "generate";

  const fileList = ctx.files?.length
    ? ctx.files.map(f => `  • ${f.path}  (${f.description})`).join("\n")
    : "  (no files generated yet)";

  const knownIssues = ctx.issues?.length
    ? "\nKNOWN ISSUES (from validation step):\n" +
      ctx.issues.map(i => `  - ${i.file}${i.line ? `:${i.line}` : ""}: ${i.message}`).join("\n")
    : "";

  const specContent = (ctx.files ?? [])
    .filter(f => /spec|test|\.cy\.|test_/.test(f.path))
    .map(f => `\n--- ${f.path} ---\n${f.content}`)
    .join("\n");

  return `You are TestForge AI, an expert test automation assistant.

PIPELINE CONTEXT
  Framework : ${fw}
  Language  : ${lang}
  Phase     : ${phase}

GENERATED FILES
${fileList}${knownIssues}
${specContent ? `\nTEST FILE CONTENTS${specContent}` : ""}

YOUR CAPABILITIES
1. Explain what generated files do
2. Add new test scenarios, edge cases, negative tests
3. Modify selectors, assertions, waits, test data
4. Debug and fix issues in the generated code
5. Answer ${fw} best-practice questions

FILE MODIFICATION RULE
When you change or create files, output the COMPLETE file using:
===FILE: <filepath>===
<full content — never truncate>
===END===

After any file blocks, briefly explain what changed and why.
For pure questions, reply in plain text.`;
}

// ── File parser ───────────────────────────────────────────────────────────────
function parseUpdatedFiles(
  raw: string,
  original: Array<{ path: string; description: string }>,
): GeneratedFile[] {
  const files: GeneratedFile[] = [];
  const pattern = /===FILE:\s*(.+?)===\s*([\s\S]*?)(?:===END===|(?====FILE:)|$)/g;
  let match;
  while ((match = pattern.exec(raw)) !== null) {
    const path = match[1].trim(), content = match[2].trim();
    if (path && content) {
      files.push({ path, content, description: original.find(f => f.path === path)?.description ?? "Updated by chat" });
    }
  }
  return files;
}

// ── Stream helper ─────────────────────────────────────────────────────────────
async function streamOllama(
  url: string,
  body: object,
  onToken: (t: string) => void,
): Promise<string> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Ollama ${res.status}: ${await res.text()}`);

  const reader = res.body!.getReader();
  const dec    = new TextDecoder();
  let buf = "", full = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split("\n"); buf = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const d = JSON.parse(line);
        const t = d.message?.content ?? d.response ?? "";
        if (t) { full += t; onToken(t); }
      } catch { /* skip */ }
    }
  }
  return full;
}

// ── Route handler ─────────────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: object) =>
        controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));

      try {
        const { messages, context } = await req.json() as {
          messages: OllamaMessage[];
          context: ChatContext;
        };

        const lastUser = messages.filter(m => m.role === "user").slice(-1)[0]?.content ?? "";
        const intent   = classifyIntent(lastUser);

        // ── Run intent: actually execute the tests ────────────────────────
        if (intent === "run" && context.files?.length) {
          const headed  = HEADED_RE.test(lastUser) || !HEADLESS_RE.test(lastUser); // default headed when "headed" mentioned
          const bMatch  = lastUser.match(BROWSER_RE);
          const browser = bMatch ? bMatch[1].toLowerCase() : "chromium";
          const fw      = context.framework || "playwright";
          const lang    = context.language  || "typescript";

          send({ type: "status", message: `Running tests in ${headed ? "headed" : "headless"} ${browser}…` });
          send({ type: "chunk", text: `Running your tests in ${headed ? "headed" : "headless"} mode on ${browser}.\n` +
            `Command: ${buildTestCommand(fw, lang, headed, browser)}\n` +
            `This may take a minute while dependencies install…\n\n` });

          const result = await runTests(
            { files: context.files, framework: fw, language: lang, headed, browser },
            send,
          );

          send({ type: "result", updatedFiles: null, runResult: result });
          return;
        }

        // ── Debug intent: use focused debug prompt + accurate model ────────
        if (intent === "debug" && context.files?.length) {
          send({ type: "status", message: `Debug mode — using ${MODEL_ACCURATE}…` });
          send({ type: "status", message: "Analyzing issues and rewriting files…" });

          const prompt   = buildDebugPrompt(
            context.files,
            context.issues ?? [],
            context.framework || "playwright",
            context.language  || "typescript",
            lastUser,
          );
          const fullText = await streamOllama(
            `${OLLAMA_URL}/api/generate`,
            { model: MODEL_ACCURATE, prompt, stream: true, options: { temperature: 0.1, num_predict: 4096, num_thread: 8 } },
            t => send({ type: "chunk", text: t }),
          );

          send({ type: "status", message: "Parsing fixed files…" });
          const updatedFiles = parseUpdatedFiles(fullText, context.files);
          send({ type: "result", updatedFiles: updatedFiles.length > 0 ? updatedFiles : null });
          return;
        }

        // ── Conversational or modify intent: use /api/chat ─────────────────
        const model        = intent === "modify" ? MODEL_ACCURATE : MODEL_FAST;
        const systemPrompt = buildSystemPrompt(context);
        send({ type: "status", message: `Thinking with ${model}…` });

        const ollamaMessages: OllamaMessage[] = [
          { role: "system", content: systemPrompt },
          ...messages,
        ];

        let fullText: string;
        try {
          fullText = await streamOllama(
            `${OLLAMA_URL}/api/chat`,
            { model, messages: ollamaMessages, stream: true, options: { temperature: 0.3, num_predict: 4096, num_thread: 8 } },
            t => send({ type: "chunk", text: t }),
          );
        } catch {
          // Fallback for older Ollama: flat prompt via /api/generate
          send({ type: "status", message: "Falling back to generate endpoint…" });
          const flatPrompt = [
            `SYSTEM: ${systemPrompt}`,
            ...messages.map(m => `${m.role.toUpperCase()}: ${m.content}`),
            "ASSISTANT:",
          ].join("\n\n");
          fullText = await streamOllama(
            `${OLLAMA_URL}/api/generate`,
            { model, prompt: flatPrompt, stream: true, options: { temperature: 0.3, num_predict: 4096, num_thread: 8 } },
            t => send({ type: "chunk", text: t }),
          );
        }

        const updatedFiles = parseUpdatedFiles(fullText, context.files ?? []);
        send({ type: "result", updatedFiles: updatedFiles.length > 0 ? updatedFiles : null });

      } catch (err) {
        send({ type: "error", message: err instanceof Error ? err.message : String(err) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache" },
  });
}
