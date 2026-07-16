import { NextRequest, NextResponse } from "next/server";
import { listRuns, loadRun, deleteRun, deleteAllRuns } from "@/lib/visual/store";

export async function GET(req: NextRequest) {
  const runId = req.nextUrl.searchParams.get("runId");
  try {
    if (runId) {
      const run = loadRun(runId);
      if (!run) return NextResponse.json({ error: "Run not found" }, { status: 404 });
      return NextResponse.json(run);
    }
    return NextResponse.json(listRuns());
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  const runId = req.nextUrl.searchParams.get("runId");
  const all = req.nextUrl.searchParams.get("all") === "true";
  if (!runId && !all) return NextResponse.json({ error: "runId or all=true is required" }, { status: 400 });
  try {
    if (all) deleteAllRuns();
    else deleteRun(runId!);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 400 },
    );
  }
}
