import { NextRequest, NextResponse } from "next/server";
import { buildPrompt } from "@/lib/prompts";
import { AppType, Framework, GenerateRequest, GeneratedFile } from "@/types";

const OLLAMA_URL = process.env.OLLAMA_URL || "http://localhost:11434";
const MODEL_FAST = process.env.OLLAMA_MODEL_FAST || "llama3.2:3b";
const MODEL_ACCURATE = process.env.OLLAMA_MODEL_ACCURATE || "codellama";

const COMPLEX_APP_TYPES: AppType[] = ["sap", "salesforce", "servicenow", "database", "mobile-android", "mobile-ios"];

function selectModel(appType: AppType): string {
  return COMPLEX_APP_TYPES.includes(appType) ? MODEL_ACCURATE : MODEL_FAST;
}

// Parse ===FILE: path=== ... ===END=== delimited blocks
function parseDelimitedFiles(raw: string): GeneratedFile[] {
  const files: GeneratedFile[] = [];
  const pattern = /===FILE:\s*(.+?)===\s*([\s\S]*?)(?:===END===|(?====FILE:)|$)/g;
  let match;
  while ((match = pattern.exec(raw)) !== null) {
    const path = match[1].trim();
    const content = match[2].trim();
    if (path && content) {
      files.push({ path, content, description: describeFile(path) });
    }
  }
  return files;
}

function describeFile(path: string): string {
  if (path.includes("config"))        return "Configuration file";
  if (path.includes("spec") || path.includes("test") || path.includes(".cy.")) return "Test file";
  if (path.includes("Page") || path.includes("page")) return "Page Object Model";
  if (path.includes("Helper") || path.includes("helper") || path.includes("Factory")) return "Helper / Utility";
  if (path.includes("fixture") || path.includes("testData") || path.includes("test_data")) return "Test data / Fixtures";
  if (path.includes("command"))       return "Custom commands";
  if (path.includes("pom.xml") || path.includes("package.json") || path.includes("requirements") || path.includes("Gemfile") || path.includes("csproj")) return "Project / Dependency config";
  if (path.includes("xaml"))          return "UiPath workflow";
  return "Project file";
}

// Fallback: wrap entire response as a single file if no delimiters found
function buildFallbackFiles(raw: string, framework: string, language: string): GeneratedFile[] {
  const ext = language === "python" ? "py" : language === "java" ? "java" : language === "csharp" ? "cs" : language === "typescript" ? "ts" : "js";
  const codeMatch = raw.match(/```(?:\w+)?\s*([\s\S]+?)```/);
  const content = codeMatch ? codeMatch[1].trim() : raw.trim();
  return [{ path: `tests/scenario.spec.${ext}`, content, description: "Test file (extracted)" }];
}

function buildExplanation(files: GeneratedFile[]): string {
  const names = files.map(f => f.path.split("/").pop()).join(", ");
  return `Generated ${files.length} files: ${names}`;
}

function buildSetupInstructions(framework: Framework, language: string): string {
  const steps: Record<string, string> = {
    "playwright-typescript": "npm install\nnpx playwright install\nnpx playwright test",
    "playwright-javascript": "npm install\nnpx playwright install\nnpx playwright test",
    "playwright-python": "pip install pytest-playwright\nplaywright install\npytest tests/",
    "playwright-java": "mvn install\nmvn test",
    "playwright-csharp": "dotnet restore\ndotnet test",
    "selenium-java": "mvn install\nmvn test",
    "selenium-python": "pip install -r requirements.txt\npytest tests/",
    "selenium-csharp": "dotnet restore\ndotnet test",
    "selenium-javascript": "npm install\nnpm test",
    "selenium-ruby": "bundle install\nrspec spec/",
    "selenium-kotlin": "mvn install\nmvn test",
    "cypress-typescript": "npm install\nnpx cypress run",
    "cypress-javascript": "npm install\nnpx cypress run",
    "uipath-xaml": "Open project.json in UiPath Studio, then click Run.",
  };
  return steps[`${framework}-${language}`] || `Install ${framework} dependencies and run your test suite.`;
}

export async function POST(req: NextRequest) {
  try {
    const body: GenerateRequest = await req.json();
    const { appType, framework, language, scenario, testData } = body;

    if (!appType || !framework || !language || !scenario) {
      return NextResponse.json(
        { error: "Missing required fields: appType, framework, language, scenario" },
        { status: 400 }
      );
    }

    const selectedModel = selectModel(appType as AppType);
    const prompt = buildPrompt(appType as AppType, framework as Framework, language, scenario, testData || "");

    const ollamaRes = await fetch(`${OLLAMA_URL}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: selectedModel,
        prompt,
        stream: false,
        options: { temperature: 0.1, num_predict: 8192 },
      }),
    });

    if (!ollamaRes.ok) {
      const errText = await ollamaRes.text();
      if (ollamaRes.status === 404) {
        return NextResponse.json(
          { error: `Model "${selectedModel}" not found. Run: ollama pull ${selectedModel}` },
          { status: 500 }
        );
      }
      return NextResponse.json({ error: `Ollama error: ${errText}` }, { status: 500 });
    }

    const ollamaData = await ollamaRes.json();
    const rawText: string = ollamaData.response || "";

    let files = parseDelimitedFiles(rawText);
    if (files.length === 0) {
      files = buildFallbackFiles(rawText, framework, language);
    }

    return NextResponse.json({
      files,
      explanation: buildExplanation(files),
      setupInstructions: buildSetupInstructions(framework as Framework, language),
      _model: selectedModel,
    });
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : "Unknown error";
    if (errMsg.includes("ECONNREFUSED") || errMsg.includes("fetch failed")) {
      return NextResponse.json(
        { error: "Ollama is not running. Open a terminal and run: ollama serve" },
        { status: 500 }
      );
    }
    return NextResponse.json({ error: errMsg }, { status: 500 });
  }
}
