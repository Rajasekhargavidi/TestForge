import { NextRequest, NextResponse } from "next/server";
import { readdirSync, statSync, existsSync } from "fs";
import { join, resolve }                    from "path";

const SKIP_DIRS = new Set([
  "node_modules", ".git", ".next", "dist", "build", "out",
  "__pycache__", ".pytest_cache", "coverage", ".nyc_output", ".turbo",
]);

type FileNode = {
  name:      string;
  path:      string;
  type:      "file" | "dir";
  children?: FileNode[];
  size?:     number;
  ext?:      string;
};

function buildTree(abs: string, rel: string, depth: number): FileNode[] {
  if (depth > 4) return [];
  let entries: string[];
  try { entries = readdirSync(abs); } catch { return []; }

  return entries
    .filter(name => !(depth === 0 && SKIP_DIRS.has(name)))
    .map(name => {
      const absChild = join(abs, name);
      const relChild = rel ? `${rel}/${name}` : name;
      let stat;
      try { stat = statSync(absChild); } catch { return null; }

      if (stat.isDirectory()) {
        if (SKIP_DIRS.has(name)) return null;
        return {
          name, path: relChild, type: "dir" as const,
          children: buildTree(absChild, relChild, depth + 1),
        };
      }
      const ext = name.includes(".") ? name.split(".").pop()! : "";
      return { name, path: relChild, type: "file" as const, size: stat.size, ext };
    })
    .filter((n): n is FileNode => n !== null)
    .sort((a, b) => {
      if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
}

export async function GET(req: NextRequest) {
  const workspace = req.nextUrl.searchParams.get("path") || process.cwd();
  const abs = resolve(workspace);

  if (!existsSync(abs)) {
    return NextResponse.json({ error: `Directory not found: ${workspace}` }, { status: 404 });
  }

  try {
    const tree = buildTree(abs, "", 0);
    return NextResponse.json({ tree, workspace: abs });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { workspace } = await req.json() as { workspace: string };
    const abs = resolve(workspace || "");
    if (!existsSync(abs)) return NextResponse.json({ valid: false, error: `Path not found: ${workspace}` });
    let stat;
    try { stat = statSync(abs); } catch (e) { return NextResponse.json({ valid: false, error: String(e) }); }
    if (!stat.isDirectory()) return NextResponse.json({ valid: false, error: "Path is not a directory" });
    return NextResponse.json({ valid: true, workspace: abs });
  } catch (err) {
    return NextResponse.json({ valid: false, error: String(err) });
  }
}
