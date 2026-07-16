import { NextRequest } from "next/server";
import { runTests, runTestsMultiBrowser } from "@/lib/testRunner";
import type { GeneratedFile } from "@/types";

export async function POST(req: NextRequest) {
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: object) =>
        controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));

      try {
        const { files, framework, language, headed, browser, browsers } = await req.json() as {
          files:       GeneratedFile[];
          framework:   string;
          language:    string;
          headed?:     boolean;
          browser?:    string;
          browsers?:   string[];
        };

        if (!files?.length) throw new Error("No files provided");

        if (browsers && browsers.length > 0) {
          const results = await runTestsMultiBrowser(
            { files, framework, language, headed, browsers },
            send,
          );
          send({ type: "result", data: results });
        } else {
          const result = await runTests({ files, framework, language, headed, browser }, send);
          send({ type: "result", data: result });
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
