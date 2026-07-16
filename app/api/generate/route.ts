import { NextRequest, NextResponse } from "next/server";
import { buildPrompt } from "@/lib/prompts";
import { AppType, Framework, GenerateRequest, GeneratedFile } from "@/types";

const OLLAMA_URL     = process.env.OLLAMA_URL             || "http://localhost:11434";
const MODEL_FAST     = process.env.OLLAMA_MODEL_FAST      || "llama3.2:3b";
const MODEL_ACCURATE = process.env.OLLAMA_MODEL_ACCURATE  || "codellama";

const COMPLEX_APP_TYPES: AppType[] = ["sap", "salesforce", "servicenow", "database", "mobile-android", "mobile-ios"];

function selectModel(appType: AppType): string {
  return COMPLEX_APP_TYPES.includes(appType) ? MODEL_ACCURATE : MODEL_FAST;
}

function parseDelimitedFiles(raw: string): GeneratedFile[] {
  const files: GeneratedFile[] = [];
  const pattern = /===FILE:\s*(.+?)===\s*([\s\S]*?)(?:===END===|(?====FILE:)|$)/g;
  let match;
  while ((match = pattern.exec(raw)) !== null) {
    const path = match[1].trim(), content = match[2].trim();
    if (path && content) files.push({ path, content, description: describeFile(path) });
  }
  return files;
}

function describeFile(path: string): string {
  if (path.includes("config"))        return "Configuration file";
  if (/spec|test|\.cy\./.test(path))  return "Test file";
  if (/Page|page/.test(path))         return "Page Object Model";
  if (/Helper|helper|Factory/.test(path)) return "Helper / Utility";
  if (/fixture|testData|test_data/.test(path)) return "Test data / Fixtures";
  if (path.includes("command"))       return "Custom commands";
  if (/pom\.xml|package\.json|requirements|Gemfile|csproj/.test(path)) return "Project / Dependency config";
  if (path.includes("xaml"))          return "UiPath workflow";
  return "Project file";
}

function buildFallbackFiles(raw: string, language: string): GeneratedFile[] {
  const ext = { python: "py", java: "java", csharp: "cs", typescript: "ts" }[language] ?? "js";
  const m = raw.match(/```(?:\w+)?\s*([\s\S]+?)```/);
  return [{ path: `tests/scenario.spec.${ext}`, content: m ? m[1].trim() : raw.trim(), description: "Test file (extracted)" }];
}

function buildExplanation(files: GeneratedFile[]): string {
  return `Generated ${files.length} files: ${files.map(f => f.path.split("/").pop()).join(", ")}`;
}

function buildSetupInstructions(framework: Framework, language: string): string {
  const steps: Record<string, string> = {
    "playwright-typescript": "npm install\nnpx playwright install\nnpx playwright test",
    "playwright-javascript": "npm install\nnpx playwright install\nnpx playwright test",
    "playwright-python":     "pip install pytest-playwright\nplaywright install\npytest tests/",
    "playwright-java":       "mvn install\nmvn test",
    "playwright-csharp":     "dotnet restore\ndotnet test",
    "selenium-java":         "mvn install\nmvn test",
    "selenium-python":       "pip install -r requirements.txt\npytest tests/",
    "selenium-csharp":       "dotnet restore\ndotnet test",
    "selenium-javascript":   "npm install\nnpm test",
    "selenium-ruby":         "bundle install\nrspec spec/",
    "selenium-kotlin":       "mvn install\nmvn test",
    "cypress-typescript":    "npm install\nnpx cypress run",
    "cypress-javascript":    "npm install\nnpx cypress run",
    "uipath-xaml":           "Open project.json in UiPath Studio, then click Run.",
  };
  return steps[`${framework}-${language}`] || `Install ${framework} dependencies and run your test suite.`;
}

// ── Streaming generate (for Sandbox) ─────────────────────────────────────────
async function handleStreaming(req: NextRequest): Promise<Response> {
  const encoder = new TextEncoder();
  const body    = await req.json() as GenerateRequest & { stream?: boolean };
  const { appType, framework, language, scenario, testData } = body;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: object) =>
        controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));

      try {
        if (!appType || !framework || !language || !scenario) {
          throw new Error("Missing required fields: appType, framework, language, scenario");
        }

        const selectedModel = selectModel(appType as AppType);
        send({ type: "status", message: `Building prompt (${selectedModel})…` });
        const prompt = buildPrompt(appType as AppType, framework as Framework, language, scenario, testData || "");

        send({ type: "status", message: "Sending to model — generating test files…" });
        const ollamaRes = await fetch(`${OLLAMA_URL}/api/generate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: selectedModel, prompt, stream: true,
            options: { temperature: 0.1, num_predict: 4096, num_thread: 8 },
          }),
        });

        if (!ollamaRes.ok) {
          const text = await ollamaRes.text();
          if (ollamaRes.status === 404)
            throw new Error(`Model "${selectedModel}" not found. Run: ollama pull ${selectedModel}`);
          throw new Error(`Ollama error: ${text}`);
        }

        const reader  = ollamaRes.body!.getReader();
        const decoder = new TextDecoder();
        let lineBuf = "", fullText = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          lineBuf += decoder.decode(value, { stream: true });
          const lines = lineBuf.split("\n"); lineBuf = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.trim()) continue;
            try {
              const d = JSON.parse(line);
              if (d.response) { fullText += d.response; send({ type: "chunk", text: d.response }); }
            } catch { /* skip */ }
          }
        }

        send({ type: "status", message: "Parsing generated files…" });
        let files = parseDelimitedFiles(fullText);
        if (files.length === 0) files = buildFallbackFiles(fullText, language);

        send({ type: "result", data: {
          files,
          explanation: buildExplanation(files),
          setupInstructions: buildSetupInstructions(framework as Framework, language),
          _model: selectedModel,
        }});
        send({ type: "status", message: `Done — ${files.length} file(s) generated` });

      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        send({ type: "error", message: msg });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache" },
  });
}

// ── JSON generate (for Home page — backward compatible) ───────────────────────
export async function POST(req: NextRequest) {
  let body: GenerateRequest & { stream?: boolean };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

  if (body.stream) return handleStreaming(new NextRequest(req.url, { method: "POST", body: JSON.stringify(body), headers: req.headers }));

  const { appType, framework, language, scenario, testData } = body;
  if (!appType || !framework || !language || !scenario) {
    return NextResponse.json({ error: "Missing required fields: appType, framework, language, scenario" }, { status: 400 });
  }

  try {
    const selectedModel = selectModel(appType as AppType);
    const prompt = buildPrompt(appType as AppType, framework as Framework, language, scenario, testData || "");

    const ollamaRes = await fetch(`${OLLAMA_URL}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: selectedModel, prompt, stream: false,
        options: { temperature: 0.1, num_predict: 4096, num_thread: 8 },
      }),
    });

    if (!ollamaRes.ok) {
      const errText = await ollamaRes.text();
      if (ollamaRes.status === 404)
        return NextResponse.json({ error: `Model "${selectedModel}" not found. Run: ollama pull ${selectedModel}` }, { status: 500 });
      return NextResponse.json({ error: `Ollama error: ${errText}` }, { status: 500 });
    }

    const ollamaData = await ollamaRes.json();
    const rawText: string = ollamaData.response || "";
    let files = parseDelimitedFiles(rawText);
    if (files.length === 0) files = buildFallbackFiles(rawText, language);

    return NextResponse.json({
      files,
      explanation: buildExplanation(files),
      setupInstructions: buildSetupInstructions(framework as Framework, language),
      _model: selectedModel,
    });
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : "Unknown error";
    if (errMsg.includes("ECONNREFUSED") || errMsg.includes("fetch failed"))
      return NextResponse.json({ error: "Ollama is not running. Open a terminal and run: ollama serve" }, { status: 500 });
    return NextResponse.json({ error: errMsg }, { status: 500 });
  }
}
