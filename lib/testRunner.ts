import { spawn } from "child_process";
import { writeFileSync, mkdirSync, rmSync } from "fs";
import { join, dirname } from "path";
import { tmpdir } from "os";
import type { GeneratedFile } from "@/types";

export type RunOptions = {
  files:       GeneratedFile[];
  framework:   string;
  language:    string;
  headed?:     boolean;
  browser?:    string;
};

export type BrowserResult = {
  browser:   string;
  success:   boolean;
  exitCode:  number;
};

export type SendFn = (event: object) => void;

// ── Minimal package.json fallback ─────────────────────────────────────────────
const FALLBACK_PKG: Record<string, object> = {
  playwright: { name: "testforge-run", version: "1.0.0", devDependencies: { "@playwright/test": "latest" } },
  cypress:    { name: "testforge-run", version: "1.0.0", devDependencies: { cypress: "latest" } },
};

// ── Build test command ────────────────────────────────────────────────────────
export function buildTestCommand(framework: string, language: string, headed: boolean, browser: string): string {
  const h = headed  ? "--headed"          : "";
  const b = browser ? `--browser ${browser}` : "";

  if (framework.includes("playwright") && language !== "python")
    return `npx playwright test --reporter=list ${h} ${b}`.replace(/\s+/g, " ").trim();
  if (framework.includes("playwright") && language === "python")
    return `pytest tests/ --tb=short ${headed ? "--headed" : ""}`.trim();
  if (framework.includes("cypress"))
    return `npx cypress run ${h} ${browser ? `--browser ${browser}` : ""}`.replace(/\s+/g, " ").trim();
  return `npx playwright test --reporter=list ${h} ${b}`.replace(/\s+/g, " ").trim();
}

// ── Spawn + stream (generic) ──────────────────────────────────────────────────
export function spawnCmd(
  cmd:       string,
  cwd:       string,
  onChunk:   (text: string) => void,
  timeoutMs  = 300_000,
): Promise<number> {
  return new Promise(resolve => {
    const child = spawn(cmd, [], { cwd, shell: true, env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" } });
    child.stdout?.on("data", (b: Buffer) => onChunk(b.toString()));
    child.stderr?.on("data", (b: Buffer) => onChunk(b.toString()));
    child.on("error", err => { onChunk(`\nError: ${err.message}\n`); resolve(1); });
    const timer = setTimeout(() => {
      try { child.kill(); } catch { /* ignore */ }
      onChunk("\n⏱ Timeout: exceeded 5 minutes\n");
      resolve(1);
    }, timeoutMs);
    child.on("close", code => { clearTimeout(timer); resolve(code ?? 1); });
  });
}

// ── Shared setup (write files + npm install) ──────────────────────────────────
export async function setupRunDir(
  runDir:    string,
  files:     GeneratedFile[],
  framework: string,
  language:  string,
  send:      SendFn,
): Promise<boolean> {
  mkdirSync(runDir, { recursive: true });

  for (const file of files) {
    const filePath = join(runDir, ...file.path.replace(/\\/g, "/").split("/"));
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, file.content, "utf-8");
  }
  send({ type: "status", message: `Written ${files.length} file(s) to temp directory` });

  const hasPkg = files.some(f => /^(.*\/)?package\.json$/.test(f.path));
  if (!hasPkg) {
    const key = Object.keys(FALLBACK_PKG).find(k => framework.toLowerCase().includes(k));
    if (key) writeFileSync(join(runDir, "package.json"), JSON.stringify(FALLBACK_PKG[key], null, 2));
  }

  if (!["python", "java", "csharp"].includes(language)) {
    send({ type: "status", message: "Installing dependencies (npm install)…" });
    send({ type: "chunk", text: "$ npm install --loglevel=error\n\n" });
    const exit = await spawnCmd("npm install --loglevel=error", runDir, t => send({ type: "chunk", text: t }));
    if (exit !== 0) {
      send({ type: "chunk", text: `\nnpm install failed (exit ${exit})\n` });
      return false;
    }
    send({ type: "status", message: "Dependencies installed" });
  }
  return true;
}

// ── Single-browser run (used by chat) ─────────────────────────────────────────
export async function runTests(opts: RunOptions, send: SendFn): Promise<{ success: boolean; exitCode: number }> {
  const { files, framework, language, headed = false, browser = "chromium" } = opts;
  const runId  = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const runDir = join(tmpdir(), `testforge-${runId}`);
  try {
    const ok = await setupRunDir(runDir, files, framework, language, send);
    if (!ok) return { success: false, exitCode: 1 };

    const cmd = buildTestCommand(framework, language, headed, browser);
    send({ type: "status", message: `Running: ${cmd}` });
    send({ type: "chunk", text: `\n$ ${cmd}\n\n` });
    const exit = await spawnCmd(cmd, runDir, t => send({ type: "chunk", text: t }));
    send({ type: "chunk", text: `\n${exit === 0 ? "✅ Tests passed" : "❌ Tests failed"} (exit ${exit})\n` });
    return { success: exit === 0, exitCode: exit };
  } finally {
    try { rmSync(runDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

// ── Multi-browser parallel run (used by sandbox) ──────────────────────────────
export async function runTestsMultiBrowser(
  opts: RunOptions & { browsers: string[] },
  send: SendFn,
): Promise<BrowserResult[]> {
  const { files, framework, language, headed = true, browsers } = opts;
  const runId  = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const runDir = join(tmpdir(), `testforge-multi-${runId}`);

  try {
    // Setup once (write files + npm install)
    const ok = await setupRunDir(runDir, files, framework, language, send);
    if (!ok) return browsers.map(b => ({ browser: b, success: false, exitCode: 1 }));

    send({ type: "status", message: `Launching ${browsers.length} browser${browsers.length > 1 ? "s" : ""} in parallel…` });

    // Spawn all browsers in parallel
    const results = await Promise.all(
      browsers.map(async (browser): Promise<BrowserResult> => {
        const cmd = buildTestCommand(framework, language, headed, browser);
        send({ type: "browser_start", browser });
        send({ type: "browser_chunk", browser, text: `$ ${cmd}\n\n` });

        const exit = await spawnCmd(
          cmd, runDir,
          text => send({ type: "browser_chunk", browser, text }),
        );

        const success = exit === 0;
        send({ type: "browser_done", browser, success, exitCode: exit });
        return { browser, success, exitCode: exit };
      }),
    );

    return results;
  } finally {
    try { rmSync(runDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}
