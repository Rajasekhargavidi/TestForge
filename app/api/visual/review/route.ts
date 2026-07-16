import { NextRequest, NextResponse } from "next/server";
import { approveSnapshot, rejectSnapshot } from "@/lib/visual/store";

export async function POST(req: NextRequest) {
  try {
    const { runId, key, action } = await req.json() as {
      runId: string;
      key: string;
      action: "approve" | "reject";
    };
    if (!runId || !key) return NextResponse.json({ error: "runId and key are required" }, { status: 400 });

    const run = action === "approve"
      ? approveSnapshot(runId, key)
      : rejectSnapshot(runId, key);
    return NextResponse.json(run);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 400 },
    );
  }
}
