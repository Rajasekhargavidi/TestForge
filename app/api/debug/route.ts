import { NextRequest } from "next/server";
import type { GeneratedFile, SyntaxIssue, DebugResult } from "@/types";

const OLLAMA_URL     = process.env.OLLAMA_URL             || "http://localhost:11434";
const MODEL_ACCURATE = process.env.OLLAMA_MODEL_ACCURATE  || "codellama";

function parseDelimitedFiles(raw: string, original: GeneratedFile[]): GeneratedFile[] {
  const files: GeneratedFile[] = [];
  const pattern = /===FILE:\s*(.+?)===\s*([\s\S]*?)(?:===END===|(?====FILE:)|$)/g;
  let match;
  while ((match = pattern.exec(raw)) !== null) {
    const path = match[1].trim(), content = match[2].trim();
    if (path && content)
      files.push({ path, content, description: original.find(f => f.path === path)?.description ?? "Fixed file" });
  }
  return files;
}

// Match issue.file against full paths AND bare filenames
function fileHasIssue(filePath: string, issueFiles: string[]): boolean {
  const base = filePath.split("/").pop() ?? filePath;
  return issueFiles.some(i => i === filePath || i === base || filePath.endsWith("/" + i));
}

function buildDebugPrompt(files: GeneratedFile[], issues: SyntaxIssue[], framework: string, language: string): string {
  const issueList    = issues.map(i => `- ${i.file}${i.line ? `:${i.line}` : ""}: ${i.message}`).join("\n");
  const fileContents = files.map(f => `===FILE: ${f.path}===\n${f.content}\n===END===`).join("\n\n");
  return `You are a ${framework} (${language}) test engineer. Fix these issues:

ISSUES:
${issueList}

FILES:
${fileContents}

Fix every issue. Also fix missing awaits, broken imports, wrong selectors.

Start with:
ANALYSIS: <what was wrong>

Then output all fixed files:
===FILE: <path>===
<complete content>
===END===`;
}

export async function POST(req: NextRequest) {
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: object) =>
        controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));

      try {
        const { files, issues, framework, language } = await req.json() as {
          files: GeneratedFile[];
          issues: SyntaxIssue[];
          framework: string;
          language: string;
        };

        if (!issues || issues.length === 0) {
          send({ type: "status", message: "No issues to fix — files already clean" });
          send({ type: "result", data: { analysis: "No issues detected.", fixedFiles: files, issueCount: 0 } satisfies DebugResult });
          controller.close();
          return;
        }

        // Only send files that have issues — reduces context size significantly
        const issueFiles  = issues.map(i => i.file);
        const scopedFiles = files.filter(f => fileHasIssue(f.path, issueFiles));
        const debugFiles  = scopedFiles.length > 0 ? scopedFiles : files;

        send({ type: "status", message: `Scoped to ${debugFiles.length}/${files.length} file(s) with issues…` });

        const prompt = buildDebugPrompt(debugFiles, issues, framework, language);
        send({ type: "status", message: `Sending to ${MODEL_ACCURATE} (${debugFiles.length} file${debugFiles.length !== 1 ? "s" : ""})…` });

        const ollamaRes = await fetch(`${OLLAMA_URL}/api/generate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: MODEL_ACCURATE, prompt, stream: true,
            options: { temperature: 0.1, num_predict: 4096, num_thread: 8 },
          }),
        });

        if (!ollamaRes.ok) throw new Error(`Ollama responded ${ollamaRes.status}: ${await ollamaRes.text()}`);

        send({ type: "status", message: "AI is analyzing and rewriting files…" });

        const reader  = ollamaRes.body!.getReader();
        const decoder = new TextDecoder();
        let fullText = "", lineBuf = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          lineBuf += decoder.decode(value, { stream: true });
          const lines = lineBuf.split("\n"); lineBuf = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.trim()) continue;
            try {
              const data = JSON.parse(line);
              if (data.response) { fullText += data.response; send({ type: "chunk", text: data.response }); }
            } catch { /* skip */ }
          }
        }

        send({ type: "status", message: "Parsing fixed files…" });

        const analysisMatch = fullText.match(/ANALYSIS:\s*([\s\S]*?)(?====FILE:|$)/);
        const analysis      = analysisMatch ? analysisMatch[1].trim() : `Fixed ${issues.length} issue(s).`;
        const fixedFromLLM  = parseDelimitedFiles(fullText, files);

        // Merge: LLM-fixed files take priority; untouched files pass through unchanged
        const fixedFiles = files.map(f => fixedFromLLM.find(ff => ff.path === f.path) ?? f);

        send({ type: "result", data: { analysis, fixedFiles, issueCount: issues.length } satisfies DebugResult });
        send({ type: "status", message: `Done — rewrote ${fixedFromLLM.length} of ${files.length} files` });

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
