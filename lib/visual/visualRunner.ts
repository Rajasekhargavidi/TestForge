import { existsSync, readdirSync, copyFileSync, rmSync } from "fs";
import { join, basename } from "path";
import { tmpdir } from "os";
import { setupRunDir, spawnCmd, type SendFn } from "@/lib/testRunner";
import {
  VISUAL_HELPER_FILENAME, VISUAL_HELPER_TS, VISUAL_OUT_DIRNAME, VISUAL_PLAYWRIGHT_CONFIG, SEGMENT_RE,
} from "./helperTemplate";
import { stitchSegments, type Segment } from "./stitch";
import { compareScreenshots } from "./diff";
import {
  baselinePath, runImagePath, saveBaseline, saveRun, snapshotKey,
} from "./store";
import type { GeneratedFile, VisualRun, VisualRunMode, VisualSnapshot } from "@/types";

export type VisualRunOptions = {
  /** Spec files (e.g. tests/foo.spec.ts). Helper + config are injected automatically. */
  files: GeneratedFile[];
  project: string;
  /** "baseline": store captures as reference images; "current": capture and diff against baselines */
  mode: VisualRunMode;
  browser?: string;
  sourceUrl?: string;
};

const PASS_RATIO = 0.0001; // diffs below 0.01% of pixels count as a pass (sub-pixel noise)

/** Groups segment PNGs by snapshot name and stitches each group into <name>.png */
function stitchCaptures(outDir: string, send: SendFn): string[] {
  const files = readdirSync(outDir).filter((f) => f.endsWith(".png"));
  const groups = new Map<string, Segment[]>();
  const finals: string[] = [];

  for (const file of files) {
    const match = SEGMENT_RE.exec(file);
    if (match) {
      const [, name, index, y] = match;
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name)!.push({ path: join(outDir, file), index: Number(index), y: Number(y) });
    } else {
      finals.push(file); // fullpage-mode capture, already complete
    }
  }

  for (const [name, segments] of groups) {
    const outPath = join(outDir, `${name}.png`);
    stitchSegments(segments, outPath);
    send({ type: "chunk", text: `  🧵 ${name}: stitched ${segments.length} viewport segment(s)\n` });
    finals.push(`${name}.png`);
  }

  return [...new Set(finals)];
}

export async function runVisualTests(opts: VisualRunOptions, send: SendFn): Promise<VisualRun> {
  const { files, project, mode, browser = "chromium", sourceUrl } = opts;
  const runId = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const workDir = join(tmpdir(), `testforge-visual-${runId}`);

  const run: VisualRun = {
    runId,
    project,
    browser,
    mode,
    createdAt: new Date().toISOString(),
    sourceUrl,
    snapshots: [],
    exitCode: 1,
  };

  try {
    // Inject the snapshot helper and a config unless the caller provided one
    const allFiles: GeneratedFile[] = [
      ...files,
      { path: VISUAL_HELPER_FILENAME, content: VISUAL_HELPER_TS, description: "Visual snapshot helper" },
    ];
    if (!files.some((f) => /playwright\.config\.(ts|js|mjs)$/.test(f.path))) {
      allFiles.push({
        path: "playwright.config.ts",
        content: VISUAL_PLAYWRIGHT_CONFIG,
        description: "Visual test config",
      });
    }

    const ok = await setupRunDir(workDir, allFiles, "playwright", "typescript", send);
    if (!ok) return run;

    send({ type: "status", message: `Ensuring ${browser} is installed…` });
    await spawnCmd(`npx playwright install ${browser}`, workDir, (t) => send({ type: "chunk", text: t }));

    const cmd = `npx playwright test --reporter=list --browser ${browser}`;
    send({ type: "status", message: `Running: ${cmd} (${mode} capture)` });
    send({ type: "chunk", text: `\n$ ${cmd}\n\n` });
    // Batch runs (one test per extracted URL) need more than the 5-min default
    run.exitCode = await spawnCmd(cmd, workDir, (t) => send({ type: "chunk", text: t }), 600_000);

    const outDir = join(workDir, VISUAL_OUT_DIRNAME);
    if (!existsSync(outDir)) {
      send({ type: "chunk", text: "\n⚠ No snapshots were captured — check that the spec calls visualSnapshot().\n" });
      saveRun(run);
      return run;
    }

    send({ type: "status", message: "Stitching viewport segments…" });
    const captured = stitchCaptures(outDir, send);

    if (!captured.length) {
      send({ type: "chunk", text: "\n⚠ No snapshots were captured — check that the spec calls visualSnapshot().\n" });
      saveRun(run);
      return run;
    }

    // ── Baseline mode: store captures directly as reference images ──────────
    if (mode === "baseline") {
      send({ type: "status", message: `Saving ${captured.length} baseline(s) for project "${project}"…` });
      for (const file of captured) {
        const name = basename(file, ".png");
        const key = snapshotKey(name, browser);
        const src = join(outDir, file);
        copyFileSync(src, runImagePath(runId, "actual", key));
        saveBaseline(project, key, src);
        run.snapshots.push({ key, name, browser, status: "baseline" });
        send({ type: "chunk", text: `  📌 ${name}: saved as baseline (${key})\n` });
      }
      saveRun(run);
      send({ type: "chunk", text: `\n✅ ${captured.length} baseline(s) stored — run a "current" capture to compare against them\n` });
      return run;
    }

    // ── Current mode: compare captures against stored baselines ─────────────
    send({ type: "status", message: `Comparing ${captured.length} snapshot(s) against baselines…` });

    for (const file of captured) {
      const name = basename(file, ".png");
      const key = snapshotKey(name, browser);
      const actualSrc = join(outDir, file);
      const actualDst = runImagePath(runId, "actual", key);
      copyFileSync(actualSrc, actualDst);

      const baseline = baselinePath(project, key);
      const snap: VisualSnapshot = { key, name, browser, status: "new" };

      if (existsSync(baseline)) {
        copyFileSync(baseline, runImagePath(runId, "baseline", key));
        const outcome = compareScreenshots(
          baseline,
          actualDst,
          runImagePath(runId, "diff", key),
          runImagePath(runId, "annotated", key),
        );
        snap.diffPixels = outcome.diffPixels;
        snap.diffRatio = outcome.diffRatio;
        snap.width = outcome.width;
        snap.height = outcome.height;
        snap.regions = outcome.regions;
        snap.dimensionsChanged = outcome.dimensionsChanged;
        snap.status = outcome.diffRatio <= PASS_RATIO ? "pass" : "diff";
        send({
          type: "chunk",
          text: `  ${snap.status === "pass" ? "✅" : "🔍"} ${name}: ${
            snap.status === "pass"
              ? "matches baseline"
              : `${outcome.diffPixels} pixels differ (${(outcome.diffRatio * 100).toFixed(2)}%) in ${outcome.regions.length} region(s)`
          }\n`,
        });
      } else {
        send({ type: "chunk", text: `  🆕 ${name}: no baseline for project "${project}" — run a baseline capture first, or approve this one\n` });
      }

      run.snapshots.push(snap);
    }

    saveRun(run);
    const pending = run.snapshots.filter((s) => s.status === "diff" || s.status === "new").length;
    send({
      type: "chunk",
      text: `\n${pending === 0 ? "✅ All snapshots match their baselines" : `📋 ${pending} snapshot(s) awaiting review`}\n`,
    });
    return run;
  } finally {
    try { rmSync(workDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}
