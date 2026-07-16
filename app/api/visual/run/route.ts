import { NextRequest } from "next/server";
import { runVisualTests } from "@/lib/visual/visualRunner";
import { buildQuickCaptureSpec, buildBatchCaptureSpec, type CaptureOptions } from "@/lib/visual/helperTemplate";
import { SAFE_SEGMENT } from "@/lib/visual/store";
import type { GeneratedFile } from "@/types";

export const maxDuration = 600;

export async function POST(req: NextRequest) {
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: object) =>
        controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));

      try {
        const { files, url, urls, name, masks, project, browser, mode, authUrl, authWaitMs, popupSelectors } = await req.json() as {
          files?:           GeneratedFile[];
          url?:             string;
          urls?:            string[];
          name?:            string;
          masks?:           string[];
          project?:         string;
          browser?:         string;
          mode?:            "baseline" | "current";
          authUrl?:         string;
          authWaitMs?:      number;
          popupSelectors?:  string[];
        };

        const captureOpts: CaptureOptions = {
          masks:           masks ?? [],
          authUrl:         authUrl?.trim() || undefined,
          authWaitMs:      authWaitMs ?? 2000,
          popupSelectors:  popupSelectors ?? [],
        };

        const proj = (project || "default").trim();
        if (!SAFE_SEGMENT.test(proj)) throw new Error("Project name may only contain letters, numbers, dots, @ and dashes");

        let specFiles: GeneratedFile[];
        if (files?.length) {
          specFiles = files;
        } else if (urls?.length) {
          specFiles = [{
            path: "tests/batch-capture.spec.ts",
            content: buildBatchCaptureSpec(urls, captureOpts),
            description: "Batch capture spec",
          }];
        } else if (url) {
          const snapName = (name || "page").trim() || "page";
          specFiles = [{
            path: "tests/quick-capture.spec.ts",
            content: buildQuickCaptureSpec(url, snapName, captureOpts),
            description: "Quick capture spec",
          }];
        } else {
          throw new Error("Provide either spec files or a URL to capture");
        }

        const run = await runVisualTests(
          { files: specFiles, project: proj, mode: mode === "baseline" ? "baseline" : "current", browser, sourceUrl: url },
          send,
        );
        send({ type: "result", data: run });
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
