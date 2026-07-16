import { NextRequest }                          from "next/server";
import { callProvider, type Message, type ProviderConfig } from "@/lib/agentProviders";
import { executeTool, buildSystemPrompt }        from "@/lib/agentTools";

const TOOL_CALL_RE  = /<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/g;
const TOOL_TAG_RE   = /<\/?tool_call>/g;
const MAX_ITERS     = 15;

function stripToolCallTags(text: string): string {
  return text.replace(/<tool_call>[\s\S]*?<\/tool_call>/g, "").trim();
}

export async function POST(req: NextRequest) {
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (ev: object) =>
        controller.enqueue(encoder.encode(JSON.stringify(ev) + "\n"));

      try {
        const { messages, workspace, provider } = await req.json() as {
          messages:  Message[];
          workspace: string;
          provider:  ProviderConfig;
        };

        if (!workspace) throw new Error("No workspace path set — configure it in Settings");

        const systemPrompt  = buildSystemPrompt(workspace);
        const conversation: Message[] = [
          { role: "system", content: systemPrompt },
          ...messages,
        ];

        let hitMax = false;

        for (let iter = 0; iter < MAX_ITERS; iter++) {
          send({ type: "status", message: iter === 0 ? "Agent thinking…" : `Continuing (step ${iter + 1})…` });

          // Collect full LLM response (no per-token streaming — parse before showing)
          let fullText = "";
          await callProvider(provider, conversation, tok => { fullText += tok; });

          // Emit visible text (tool call blocks stripped)
          const visibleText = stripToolCallTags(fullText);
          if (visibleText) send({ type: "chunk", text: visibleText });

          // Parse tool calls
          const calls: { tool: string; params: Record<string, string> }[] = [];
          let m: RegExpExecArray | null;
          TOOL_CALL_RE.lastIndex = 0;
          while ((m = TOOL_CALL_RE.exec(fullText)) !== null) {
            try {
              const { tool, ...params } = JSON.parse(m[1]);
              if (tool) calls.push({ tool, params: params as Record<string, string> });
            } catch { /* skip malformed */ }
          }

          // No more tool calls → agent is done
          if (calls.length === 0) {
            send({ type: "result", done: true });
            break;
          }

          // Append assistant turn, execute tools
          conversation.push({ role: "assistant", content: fullText });
          const resultBlocks: string[] = [];

          for (const { tool, params } of calls) {
            const id = Math.random().toString(36).slice(2, 7);
            send({ type: "tool_call", id, name: tool, params });

            const result = await executeTool(tool, params, workspace);

            send({ type: "tool_result", id, output: result.output, success: result.success });
            resultBlocks.push(
              `<tool_result tool="${tool}" success="${result.success}">\n${result.output}\n</tool_result>`,
            );
          }

          // Feed results back into conversation
          conversation.push({ role: "user", content: resultBlocks.join("\n\n") });

          if (iter === MAX_ITERS - 1) hitMax = true;
        }

        if (hitMax) {
          send({ type: "chunk", text: "\n\n⚠️ Reached maximum tool-call limit (15). Stopping." });
          send({ type: "result", done: true });
        }

      } catch (err) {
        send({ type: "error", message: err instanceof Error ? err.message : String(err) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache" },
  });
}
