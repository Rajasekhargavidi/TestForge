import Anthropic from "@anthropic-ai/sdk";
import { readFileSync, existsSync } from "fs";
import { loadRun, runImagePath } from "./store";
import type { TriageVerdict, VisualSnapshot } from "@/types";

// AI triage of a visual diff: given baseline/actual/annotated images, classify
// the change and recommend approve/reject/mask. Uses Claude vision when
// ANTHROPIC_API_KEY is set; falls back to a local Ollama vision model
// (OLLAMA_URL + VISUAL_TRIAGE_OLLAMA_MODEL) otherwise.

const TRIAGE_SCHEMA = {
  type: "object" as const,
  properties: {
    classification: {
      type: "string",
      enum: ["layout-shift", "content-change", "dynamic-data", "rendering-noise", "mixed"],
    },
    severity: { type: "string", enum: ["low", "medium", "high"] },
    description: { type: "string" },
    recommendation: { type: "string", enum: ["approve", "reject", "mask"] },
    suggestedMasks: { type: "array", items: { type: "string" } },
  },
  required: ["classification", "severity", "description", "recommendation"],
  additionalProperties: false,
};

function buildPrompt(snap: VisualSnapshot): string {
  const regions = (snap.regions ?? [])
    .map((r) => `${r.width}x${r.height}px at (${r.x},${r.y})`)
    .join("; ");
  return `You are a visual regression triage assistant for UI tests.
Image 1 is the approved BASELINE screenshot. Image 2 is the ACTUAL screenshot from the latest test run. Image 3 is the actual screenshot with changed regions outlined in orange boxes.

Snapshot "${snap.name}" (${snap.browser}): ${snap.diffPixels} pixels differ (${((snap.diffRatio ?? 0) * 100).toFixed(2)}% of the page)${snap.dimensionsChanged ? ", and the page dimensions changed" : ""}. Changed regions: ${regions || "n/a"}.

Analyze what changed and classify it:
- "dynamic-data": timestamps, counters, ads, user-specific data — recommend "mask" and suggest likely CSS selectors in suggestedMasks
- "rendering-noise": anti-aliasing, font rendering, sub-pixel shifts — recommend "approve"
- "content-change": text/image content changed — judge whether it looks intentional
- "layout-shift": elements moved/resized/broke — usually recommend "reject" unless it clearly accompanies an intentional new element
- "mixed": combination of the above

Describe the change in plain English (what moved/changed and the likely cause), pick a severity, and recommend approve, reject, or mask.`;
}

function imageBlock(path: string) {
  return {
    type: "image" as const,
    source: {
      type: "base64" as const,
      media_type: "image/png" as const,
      data: readFileSync(path).toString("base64"),
    },
  };
}

async function triageWithClaude(prompt: string, images: string[]): Promise<TriageVerdict> {
  const client = new Anthropic();
  const model = process.env.VISUAL_TRIAGE_MODEL || "claude-sonnet-5";
  const response = await client.messages.create({
    model,
    max_tokens: 1024,
    tools: [
      {
        name: "triage_result",
        description: "Report the visual diff triage result",
        input_schema: TRIAGE_SCHEMA,
      },
    ],
    tool_choice: { type: "tool", name: "triage_result" },
    messages: [
      {
        role: "user",
        content: [...images.map(imageBlock), { type: "text", text: prompt }],
      },
    ],
  });
  const toolUse = response.content.find((b) => b.type === "tool_use");
  if (!toolUse || toolUse.type !== "tool_use") throw new Error("No structured response from Claude");
  return { ...(toolUse.input as TriageVerdict), _model: model };
}

async function triageWithOllama(prompt: string, images: string[]): Promise<TriageVerdict> {
  const baseUrl = process.env.OLLAMA_URL || "http://localhost:11434";
  const model = process.env.VISUAL_TRIAGE_OLLAMA_MODEL || "llama3.2-vision";
  const res = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      stream: false,
      format: "json",
      messages: [
        {
          role: "user",
          content: `${prompt}\n\nRespond ONLY with JSON matching this schema: ${JSON.stringify(TRIAGE_SCHEMA)}`,
          images: images.map((p) => readFileSync(p).toString("base64")),
        },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Ollama request failed: ${res.status} ${await res.text()}`);
  const data = (await res.json()) as { message?: { content?: string } };
  const content = data.message?.content;
  if (!content) throw new Error("Empty response from Ollama");
  return { ...(JSON.parse(content) as TriageVerdict), _model: `ollama/${model}` };
}

export async function triageSnapshot(runId: string, key: string): Promise<TriageVerdict> {
  const run = loadRun(runId);
  if (!run) throw new Error(`Run not found: ${runId}`);
  const snap = run.snapshots.find((s) => s.key === key);
  if (!snap) throw new Error(`Snapshot not found: ${key}`);

  const baseline = runImagePath(runId, "baseline", key);
  const actual = runImagePath(runId, "actual", key);
  const annotated = runImagePath(runId, "annotated", key);
  const images = [baseline, actual, annotated].filter(existsSync);
  if (images.length < 2) {
    throw new Error("Triage needs at least a baseline and actual image — nothing to compare for new snapshots");
  }

  const prompt = buildPrompt(snap);

  if (process.env.ANTHROPIC_API_KEY) {
    return triageWithClaude(prompt, images);
  }
  if (process.env.OLLAMA_URL || process.env.VISUAL_TRIAGE_OLLAMA_MODEL) {
    return triageWithOllama(prompt, images);
  }
  throw new Error(
    "AI triage is not configured. Set ANTHROPIC_API_KEY (recommended, Claude vision) or OLLAMA_URL with a vision-capable model (VISUAL_TRIAGE_OLLAMA_MODEL, e.g. llama3.2-vision).",
  );
}
