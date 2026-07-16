import { NextRequest, NextResponse } from "next/server";
import { triageSnapshot } from "@/lib/visual/triage";
import { attachTriage } from "@/lib/visual/store";

export const maxDuration = 120;

export async function POST(req: NextRequest) {
  try {
    const { runId, key } = await req.json() as { runId: string; key: string };
    if (!runId || !key) return NextResponse.json({ error: "runId and key are required" }, { status: 400 });

    const verdict = await triageSnapshot(runId, key);
    attachTriage(runId, key, verdict);
    return NextResponse.json(verdict);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 400 },
    );
  }
}
