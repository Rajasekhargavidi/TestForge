import { NextRequest } from "next/server";
import type { GeneratedFile, FinalizeResult } from "@/types";

const OLLAMA_URL     = process.env.OLLAMA_URL             || "http://localhost:11434";
const MODEL_ACCURATE = process.env.OLLAMA_MODEL_ACCURATE  || "codellama";

function parseDelimitedFiles(raw: string, original: GeneratedFile[]): GeneratedFile[] {
  const files: GeneratedFile[] = [];
  const pattern = /===FILE:\s*(.+?)===\s*([\s\S]*?)(?:===END===|(?====FILE:)|$)/g;
  let match;
  while ((match = pattern.exec(raw)) !== null) {
    const path = match[1].trim();
    const content = match[2].trim();
    if (path && content) {
      files.push({ path, content, description: original.find(f => f.path === path)?.description ?? "Finalized file" });
    }
  }
  return files;
}

function buildFinalizePrompt(files: GeneratedFile[], framework: string, language: string): string {
  const fileContents = files.map(f => `===FILE: ${f.path}===\n${f.content}\n===END===`).join("\n\n");
  return `You are a senior ${framework} (${language}) test automation engineer and code quality expert.
Apply these production policies to the test files below:

POLICIES:
1. All async page actions must be awaited — no missing await
2. Replace hardcoded credentials with process.env references (e.g. process.env.TEST_USER, process.env.TEST_PASS)
3. Prefer data-testid or ARIA role selectors over CSS class / XPath where feasible
4. Add afterEach/afterAll cleanup to close pages or reset shared state
5. Each test description must state the expected outcome ("should display …", "should reject …")
6. Add a screenshot-on-failure hook in the config file if not already present
7. For TypeScript files: add explicit types — no implicit any
8. Group related tests under describe blocks if not already done
9. Remove any TODO comments or "add your logic here" placeholders

FILES:
${fileContents}

Start with:
CHANGES:
- <bullet: what changed and why>
- …

Then output ALL files:
===FILE: <filepath>===
<complete polished content — no truncation>
===END===

Output every file, even unchanged ones.`;
}

export async function POST(req: NextRequest) {
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: object) =>
        controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));

      try {
        const { files, framework, language } = await req.json() as {
          files: GeneratedFile[];
          framework: string;
          language: string;
        };

        send({ type: "status", message: "Building policy prompt…" });
        const prompt = buildFinalizePrompt(files, framework, language);

        send({ type: "status", message: `Sending to ${MODEL_ACCURATE}…` });

        const ollamaRes = await fetch(`${OLLAMA_URL}/api/generate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model: MODEL_ACCURATE, prompt, stream: true, options: { temperature: 0.1, num_predict: 4096, num_thread: 8 } }),
        });

        if (!ollamaRes.ok) throw new Error(`Ollama responded ${ollamaRes.status}: ${await ollamaRes.text()}`);

        send({ type: "status", message: "AI is applying production policies…" });

        const reader  = ollamaRes.body!.getReader();
        const decoder = new TextDecoder();
        let fullText  = "";
        let lineBuf   = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          lineBuf += decoder.decode(value, { stream: true });
          const lines = lineBuf.split("\n");
          lineBuf = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.trim()) continue;
            try {
              const data = JSON.parse(line);
              if (data.response) { fullText += data.response; send({ type: "chunk", text: data.response }); }
            } catch { /* skip */ }
          }
        }

        send({ type: "status", message: "Extracting polished files…" });

        const changesMatch = fullText.match(/CHANGES:\s*([\s\S]*?)(?====FILE:|$)/);
        const changes = (changesMatch ? changesMatch[1] : "")
          .split("\n")
          .map(l => l.replace(/^[-•*]\s*/, "").trim())
          .filter(Boolean);

        const finalFromLLM = parseDelimitedFiles(fullText, files);
        const finalFiles   = files.map(f => finalFromLLM.find(ff => ff.path === f.path) ?? f);
        const summary      = `Applied ${changes.length} polic${changes.length === 1 ? "y" : "ies"} across ${finalFiles.length} file${finalFiles.length !== 1 ? "s" : ""}.`;

        send({ type: "result", data: { files: finalFiles, summary, changes } satisfies FinalizeResult });
        send({ type: "status", message: `Done — ${changes.length} changes applied` });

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
