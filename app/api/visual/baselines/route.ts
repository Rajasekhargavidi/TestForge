import { NextRequest, NextResponse } from "next/server";
import { listBaselines, deleteBaselines } from "@/lib/visual/store";

export async function GET() {
  try {
    return NextResponse.json(listBaselines());
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}

/** DELETE ?project=<p>            → delete every baseline in the project
 *  DELETE ?project=<p>&key=<k>    → delete one baseline                  */
export async function DELETE(req: NextRequest) {
  const project = req.nextUrl.searchParams.get("project");
  const key = req.nextUrl.searchParams.get("key") ?? undefined;
  if (!project) return NextResponse.json({ error: "project is required" }, { status: 400 });
  try {
    deleteBaselines(project, key);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 400 },
    );
  }
}
