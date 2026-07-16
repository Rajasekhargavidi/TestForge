import { NextRequest } from "next/server";
import { readFileSync } from "fs";
import { resolveImage } from "@/lib/visual/store";

export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const path = resolveImage({
    runId: params.get("run") ?? undefined,
    kind: params.get("kind") ?? undefined,
    key: params.get("key") ?? undefined,
    project: params.get("project") ?? undefined,
  });
  if (!path) return new Response("Not found", { status: 404 });

  return new Response(new Uint8Array(readFileSync(path)), {
    headers: { "Content-Type": "image/png", "Cache-Control": "no-cache" },
  });
}
