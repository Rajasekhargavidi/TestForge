import { spawn }                                                                       from "child_process";
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync } from "fs";
import { join, dirname, resolve }                                                     from "path";

export type ToolResult = { success: boolean; output: string };

// ── Path safety ───────────────────────────────────────────────────────────────
function safePath(workspace: string, filePath: string): string {
  const abs  = resolve(workspace, filePath);
  const root = resolve(workspace);
  if (!abs.startsWith(root)) throw new Error(`Access denied — path is outside workspace: ${filePath}`);
  return abs;
}

// ── Blocked command patterns ──────────────────────────────────────────────────
const BLOCKED_CMDS = /\b(rm\s+-rf|del\s+\/[sqf]|format\s+[a-z]:|fdisk|mkfs|shutdown|reboot|curl[^|]*\|\s*sh|wget[^|]*\|\s*sh)\b/i;

// ── Tool implementations ──────────────────────────────────────────────────────
export const TOOLS = {
  read_file: {
    description: "Read the contents of a file in the workspace",
    params:      ["path"],
    async execute({ path }: Record<string, string>, workspace: string): Promise<ToolResult> {
      try {
        const abs = safePath(workspace, path);
        if (!existsSync(abs)) return { success: false, output: `File not found: ${path}` };
        const content = readFileSync(abs, "utf-8");
        const MAX = 8000;
        return {
          success: true,
          output:  content.length > MAX ? content.slice(0, MAX) + `\n\n[...truncated — ${content.length - MAX} more chars]` : content,
        };
      } catch (e) { return { success: false, output: String(e) }; }
    },
  },

  write_file: {
    description: "Write or create a file with given content (overwrites existing)",
    params:      ["path", "content"],
    async execute({ path, content }: Record<string, string>, workspace: string): Promise<ToolResult> {
      try {
        const abs = safePath(workspace, path);
        mkdirSync(dirname(abs), { recursive: true });
        writeFileSync(abs, content, "utf-8");
        const lines = content.split("\n").length;
        return { success: true, output: `Written ${lines} line${lines !== 1 ? "s" : ""} to ${path}` };
      } catch (e) { return { success: false, output: String(e) }; }
    },
  },

  edit_file: {
    description: "Replace the first occurrence of old_string with new_string in a file",
    params:      ["path", "old_string", "new_string"],
    async execute({ path, old_string, new_string }: Record<string, string>, workspace: string): Promise<ToolResult> {
      try {
        const abs = safePath(workspace, path);
        if (!existsSync(abs)) return { success: false, output: `File not found: ${path}` };
        const original = readFileSync(abs, "utf-8");
        if (!original.includes(old_string)) return { success: false, output: `old_string not found in ${path}` };
        writeFileSync(abs, original.replace(old_string, new_string), "utf-8");
        return { success: true, output: `Edit applied to ${path}` };
      } catch (e) { return { success: false, output: String(e) }; }
    },
  },

  list_files: {
    description: "List files and directories at a given path (one level deep)",
    params:      ["path"],
    async execute({ path }: Record<string, string>, workspace: string): Promise<ToolResult> {
      try {
        const abs = safePath(workspace, path || ".");
        if (!existsSync(abs)) return { success: false, output: `Not found: ${path}` };
        const entries = readdirSync(abs).map(name => {
          const full = join(abs, name);
          let stat;
          try { stat = statSync(full); } catch { return `❓ ${name}`; }
          if (stat.isDirectory()) return `📁 ${name}/`;
          const kb = (stat.size / 1024).toFixed(1);
          return `📄 ${name}  (${kb} KB)`;
        });
        return { success: true, output: entries.join("\n") || "(empty)" };
      } catch (e) { return { success: false, output: String(e) }; }
    },
  },

  search_code: {
    description: "Search for a text pattern across code files in the workspace",
    params:      ["pattern", "path"],
    async execute({ pattern, path }: Record<string, string>, workspace: string): Promise<ToolResult> {
      return new Promise(resolve => {
        const searchRoot = path ? ((): string => { try { return safePath(workspace, path); } catch { return workspace; } })() : workspace;
        const args = [
          "-rn", pattern, searchRoot,
          "--include=*.ts", "--include=*.tsx", "--include=*.js", "--include=*.py",
          "--include=*.java", "--include=*.cs", "--include=*.json", "--include=*.md",
          "--exclude-dir=node_modules", "--exclude-dir=.git", "--exclude-dir=.next",
          "--exclude-dir=dist", "--exclude-dir=build",
        ];
        const child = spawn("grep", args, { shell: true, env: { ...process.env, FORCE_COLOR: "0" } });
        let out = "";
        child.stdout?.on("data", (b: Buffer) => { out += b.toString(); });
        child.stderr?.on("data", (b: Buffer) => { out += b.toString(); });
        const timer = setTimeout(() => { try { child.kill(); } catch { /* ignore */ } }, 30000);
        child.on("close", () => {
          clearTimeout(timer);
          const trimmed = out.trim();
          resolve({ success: !!trimmed, output: trimmed || "No matches found" });
        });
        child.on("error", err => { clearTimeout(timer); resolve({ success: false, output: err.message }); });
      });
    },
  },

  run_command: {
    description: "Execute a shell command in the workspace directory",
    params:      ["command"],
    async execute({ command }: Record<string, string>, workspace: string): Promise<ToolResult> {
      if (BLOCKED_CMDS.test(command))
        return { success: false, output: `Command blocked for safety: ${command}` };

      return new Promise(resolve => {
        const child = spawn(command, [], {
          cwd: workspace, shell: true,
          env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" },
        });
        let out = "";
        child.stdout?.on("data", (b: Buffer) => { out += b.toString(); });
        child.stderr?.on("data", (b: Buffer) => { out += b.toString(); });
        const timer = setTimeout(() => {
          try { child.kill(); } catch { /* ignore */ }
          resolve({ success: false, output: out + "\n[Timeout after 30s]" });
        }, 30000);
        child.on("close", code => {
          clearTimeout(timer);
          resolve({ success: code === 0, output: out.trim() || `(exit ${code})` });
        });
        child.on("error", err => { clearTimeout(timer); resolve({ success: false, output: err.message }); });
      });
    },
  },

  file_exists: {
    description: "Check whether a file or directory exists in the workspace",
    params:      ["path"],
    async execute({ path }: Record<string, string>, workspace: string): Promise<ToolResult> {
      try {
        const abs = safePath(workspace, path);
        if (!existsSync(abs)) return { success: true, output: "not found" };
        const type = statSync(abs).isDirectory() ? "directory" : "file";
        return { success: true, output: type };
      } catch (e) { return { success: false, output: String(e) }; }
    },
  },
};

export type ToolName = keyof typeof TOOLS;

export async function executeTool(
  name:      string,
  params:    Record<string, string>,
  workspace: string,
): Promise<ToolResult> {
  const tool = TOOLS[name as ToolName];
  if (!tool) return { success: false, output: `Unknown tool: "${name}"` };
  return tool.execute(params, workspace);
}

export function buildSystemPrompt(workspace: string): string {
  const toolList = (Object.entries(TOOLS) as [ToolName, typeof TOOLS[ToolName]][])
    .map(([n, t]) => `  - **${n}**(${t.params.join(", ")}): ${t.description}`)
    .join("\n");

  return `You are an expert AI coding assistant — like Claude Code or Cursor — with full access to the workspace at:
  ${workspace}

AVAILABLE TOOLS:
${toolList}

TOOL CALL FORMAT — output EXACTLY this XML block (nothing inside the JSON except valid keys):
<tool_call>
{"tool": "tool_name", "param1": "value1", "param2": "value2"}
</tool_call>

RULES:
1. Always read_file before editing — never guess at existing content
2. Use write_file with COMPLETE file content — never truncate or use "..." placeholders
3. After writing, verify with read_file or run_command to confirm correctness
4. Briefly explain your reasoning before each tool call (one sentence)
5. For multi-step tasks: explore → plan → implement → verify
6. If a command fails, diagnose the error output and retry with a fix
7. Maximum 15 tool calls per response — be efficient

WORKSPACE CONTEXT:
- Operating system: Windows (use Windows-compatible commands when running shell commands)
- Always use forward slashes in file paths passed to tools
- For running tests: check package.json first to find the correct test script`;
}
