import {
  existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync,
  readdirSync, statSync, rmSync, unlinkSync,
} from "fs";
import { join } from "path";
import type { VisualRun, VisualSnapshot, TriageVerdict, BaselineInfo } from "@/types";

// All visual artifacts live under <project root>/visual-data:
//   baselines/<project>/<key>.png          — approved baselines (key = name@browser)
//   runs/<runId>/run.json                  — run manifest
//   runs/<runId>/<kind>_<key>.png          — baseline/actual/diff/annotated images

const DATA_ROOT = join(process.cwd(), "visual-data");

export const SAFE_SEGMENT = /^[\w.@-]+$/;

export function baselineDir(project: string): string {
  const dir = join(DATA_ROOT, "baselines", project);
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function runDir(runId: string): string {
  const dir = join(DATA_ROOT, "runs", runId);
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function snapshotKey(name: string, browser: string): string {
  return `${name}@${browser}`.replace(/[^\w.@-]+/g, "_");
}

export function baselinePath(project: string, key: string): string {
  return join(baselineDir(project), `${key}.png`);
}

export function runImagePath(runId: string, kind: string, key: string): string {
  return join(runDir(runId), `${kind}_${key}.png`);
}

// ── Manifests ─────────────────────────────────────────────────────────────────

export function saveRun(run: VisualRun): void {
  writeFileSync(join(runDir(run.runId), "run.json"), JSON.stringify(run, null, 2), "utf-8");
}

export function loadRun(runId: string): VisualRun | null {
  const path = join(DATA_ROOT, "runs", runId, "run.json");
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, "utf-8")) as VisualRun;
}

export function listRuns(): VisualRun[] {
  const root = join(DATA_ROOT, "runs");
  if (!existsSync(root)) return [];
  return readdirSync(root)
    .filter((id) => SAFE_SEGMENT.test(id) && statSync(join(root, id)).isDirectory())
    .map((id) => loadRun(id))
    .filter((r): r is VisualRun => r !== null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function deleteRun(runId: string): void {
  if (!SAFE_SEGMENT.test(runId)) throw new Error("Invalid run id");
  rmSync(join(DATA_ROOT, "runs", runId), { recursive: true, force: true });
}

export function deleteAllRuns(): void {
  rmSync(join(DATA_ROOT, "runs"), { recursive: true, force: true });
}

// ── Baseline management ───────────────────────────────────────────────────────

/** Store a captured image as the baseline for project/key */
export function saveBaseline(project: string, key: string, sourcePath: string): void {
  copyFileSync(sourcePath, baselinePath(project, key));
}

export function listBaselines(): BaselineInfo[] {
  const root = join(DATA_ROOT, "baselines");
  if (!existsSync(root)) return [];
  const result: BaselineInfo[] = [];
  for (const project of readdirSync(root)) {
    const dir = join(root, project);
    if (!SAFE_SEGMENT.test(project) || !statSync(dir).isDirectory()) continue;
    for (const file of readdirSync(dir)) {
      if (!file.endsWith(".png")) continue;
      const stat = statSync(join(dir, file));
      result.push({
        project,
        key: file.replace(/\.png$/, ""),
        sizeBytes: stat.size,
        updatedAt: stat.mtime.toISOString(),
      });
    }
  }
  return result.sort((a, b) =>
    a.project === b.project ? a.key.localeCompare(b.key) : a.project.localeCompare(b.project),
  );
}

/** Delete one baseline, or every baseline in a project when key is omitted */
export function deleteBaselines(project: string, key?: string): void {
  if (!SAFE_SEGMENT.test(project) || (key && !SAFE_SEGMENT.test(key))) {
    throw new Error("Invalid project or key");
  }
  if (key) {
    const path = baselinePath(project, key);
    if (existsSync(path)) unlinkSync(path);
  } else {
    rmSync(join(DATA_ROOT, "baselines", project), { recursive: true, force: true });
  }
}

// ── Review actions ────────────────────────────────────────────────────────────

function updateSnapshot(
  runId: string,
  key: string,
  update: (snap: VisualSnapshot) => void,
): VisualRun {
  const run = loadRun(runId);
  if (!run) throw new Error(`Run not found: ${runId}`);
  const snap = run.snapshots.find((s) => s.key === key);
  if (!snap) throw new Error(`Snapshot not found: ${key}`);
  update(snap);
  saveRun(run);
  return run;
}

/** Approve: the actual becomes the new baseline for the run's project */
export function approveSnapshot(runId: string, key: string): VisualRun {
  const run = loadRun(runId);
  if (!run) throw new Error(`Run not found: ${runId}`);
  const actual = runImagePath(runId, "actual", key);
  if (!existsSync(actual)) throw new Error(`No captured image for ${key}`);
  copyFileSync(actual, baselinePath(run.project, key));
  return updateSnapshot(runId, key, (s) => { s.status = "approved"; });
}

export function rejectSnapshot(runId: string, key: string): VisualRun {
  return updateSnapshot(runId, key, (s) => { s.status = "rejected"; });
}

export function attachTriage(runId: string, key: string, verdict: TriageVerdict): VisualRun {
  return updateSnapshot(runId, key, (s) => { s.triage = verdict; });
}

/** Resolve an image path for serving, constrained to visual-data */
export function resolveImage(params: {
  runId?: string; kind?: string; key?: string; project?: string;
}): string | null {
  const { runId, kind, key, project } = params;
  if (runId && kind && key) {
    if (!SAFE_SEGMENT.test(runId) || !SAFE_SEGMENT.test(kind) || !SAFE_SEGMENT.test(key)) return null;
    const path = runImagePath(runId, kind, key);
    return existsSync(path) ? path : null;
  }
  if (project && key) {
    if (!SAFE_SEGMENT.test(project) || !SAFE_SEGMENT.test(key)) return null;
    const path = baselinePath(project, key);
    return existsSync(path) ? path : null;
  }
  return null;
}
