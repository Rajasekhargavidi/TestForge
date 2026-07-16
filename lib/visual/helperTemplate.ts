// Template for the `visual.helper.ts` file injected into every visual test run
// directory. Generated specs import `visualSnapshot` from it.
//
// Capture strategy (Percy-style): scroll the page viewport-by-viewport from top
// to bottom, wait for lazy-loaded content to appear in each viewport, take a
// viewport screenshot per segment, and let the TestForge server stitch the
// segments into one final image. Because every section genuinely enters the
// viewport, IntersectionObserver / loading="lazy" content is always triggered.

export const VISUAL_HELPER_FILENAME = "visual.helper.ts";

export const VISUAL_OUT_DIRNAME = "__visual__";

/** Segment files are named <name>__seg_<index>_<yOffset>.png */
export const SEGMENT_RE = /^(.+)__seg_(\d+)_(\d+)\.png$/;

export const VISUAL_HELPER_TS = `import type { Page, Locator } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";

export type VisualSnapshotOptions = {
  /** Selectors or Locators for dynamic regions to mask before capture */
  mask?: (string | Locator)[];
  /** Settle time in ms per viewport segment (default 300) */
  settleMs?: number;
  /** "stitch" (default): Percy-style sequential segments merged server-side; "fullpage": single Playwright full-page shot */
  mode?: "stitch" | "fullpage";
  /** Safety cap for infinite-scroll pages (default 30 segments) */
  maxSegments?: number;
};

async function waitForViewportContent(page: Page, settleMs: number): Promise<void> {
  await page.waitForTimeout(settleMs);
  // Every image currently intersecting the viewport must be decoded
  await page
    .waitForFunction(
      () => {
        const vh = window.innerHeight;
        return Array.from(document.images)
          .filter((img) => {
            const r = img.getBoundingClientRect();
            return r.bottom > 0 && r.top < vh;
          })
          .every((img) => img.complete && img.naturalWidth > 0);
      },
      undefined,
      { timeout: 10_000 },
    )
    .catch(() => {});
  await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {});
}

async function preparePage(page: Page): Promise<void> {
  // Force any native-lazy images to load eagerly once they're requested
  await page.evaluate(() => {
    document.querySelectorAll('img[loading="lazy"]').forEach((img) => {
      img.setAttribute("loading", "eager");
    });
  });
  // Fonts ready
  await page.evaluate(() => (document as unknown as { fonts?: { ready: Promise<unknown> } }).fonts?.ready).catch(() => {});
  // Freeze animations/transitions/carets for deterministic pixels
  await page.addStyleTag({
    content:
      "*, *::before, *::after { animation-play-state: paused !important; transition: none !important; caret-color: transparent !important; } html { scroll-behavior: auto !important; }",
  });
}

/** Hide fixed/sticky elements so they don't repeat in every stitched segment */
async function hidePinnedElements(page: Page): Promise<void> {
  await page.evaluate(() => {
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
      const pos = getComputedStyle(el).position;
      if (pos === "fixed" || pos === "sticky") el.style.visibility = "hidden";
    }
  });
}

/**
 * Percy-style snapshot. Writes either segment PNGs (stitch mode) or a single
 * full-page PNG into __visual__/ where the TestForge visual runner picks them
 * up for stitching and baseline comparison.
 */
export async function visualSnapshot(
  page: Page,
  name: string,
  options: VisualSnapshotOptions = {},
): Promise<void> {
  const { mask = [], settleMs = 300, mode = "stitch", maxSegments = 30 } = options;

  await preparePage(page);

  // Black out dynamic regions so they never produce diffs
  for (const m of mask) {
    const locator = typeof m === "string" ? page.locator(m) : m;
    const count = await locator.count();
    for (let i = 0; i < count; i++) {
      await locator
        .nth(i)
        .evaluate((el) => {
          (el as HTMLElement).style.visibility = "hidden";
        })
        .catch(() => {});
    }
  }

  const safeName = name.replace(/[^\\w.@-]+/g, "_");
  const outDir = path.resolve("${VISUAL_OUT_DIRNAME}");
  fs.mkdirSync(outDir, { recursive: true });

  if (mode === "fullpage") {
    await page.evaluate(() => window.scrollTo(0, 0));
    await waitForViewportContent(page, settleMs);
    await page.screenshot({
      path: path.join(outDir, safeName + ".png"),
      fullPage: true,
      animations: "disabled",
    });
    return;
  }

  // ── Sequential top-to-bottom segment capture ──────────────────────────────
  const viewportHeight = page.viewportSize()?.height ?? 720;
  let index = 0;
  let requestedY = 0;

  while (index < maxSegments) {
    await page.evaluate((top) => window.scrollTo(0, top), requestedY);
    await waitForViewportContent(page, settleMs);

    // Repeat-scroll: lazy content may have grown the page after the wait
    await page.evaluate((top) => window.scrollTo(0, top), requestedY);
    await page.waitForTimeout(50);

    // Pinned headers/footers belong to the first segment only
    if (index === 1) {
      await hidePinnedElements(page);
      await page.waitForTimeout(50);
    }

    const actualY = Math.round(await page.evaluate(() => window.scrollY));
    await page.screenshot({
      path: path.join(outDir, \`\${safeName}__seg_\${String(index).padStart(3, "0")}_\${actualY}.png\`),
      animations: "disabled",
    });

    const totalHeight = await page.evaluate(() =>
      Math.max(document.body?.scrollHeight ?? 0, document.documentElement?.scrollHeight ?? 0),
    );
    if (actualY + viewportHeight >= totalHeight) break;

    index++;
    requestedY = actualY + viewportHeight;
  }
}

// ── Built-in popup / cookie-banner handling ───────────────────────────────────
const _POPUP_DEFAULTS: string[] = [
  "#onetrust-accept-btn-handler",
  ".onetrust-accept-btn-handler",
  "#CybotCookiebotDialogBodyButtonAccept",
  "[aria-label='Accept All']",
  "[aria-label='Accept all cookies']",
  ".cc-btn.cc-allow",
  "[data-testid*='cookie-accept' i]",
  "button:has-text('Accept All')",
  "button:has-text('Accept all')",
  "button:has-text('Got it')",
  "button:has-text('Agree')",
  "button:has-text('OK')",
];

/**
 * Click the first visible popup/cookie-banner dismiss button.
 * Waits 1500ms after navigation before checking, then silently skips if none found.
 */
export async function dismissPopups(page: Page, extra: string[] = []): Promise<void> {
  await page.waitForTimeout(1500);
  for (const sel of [..._POPUP_DEFAULTS, ...extra]) {
    try {
      const el   = page.locator(sel).first();
      const ok   = await el.isVisible({ timeout: 300 }).catch(() => false);
      if (ok) {
        await el.click({ force: true, timeout: 2000 });
        await page.waitForTimeout(600);
        return;
      }
    } catch { /* not found — try next */ }
  }
}
`;

/** Minimal playwright config injected when the run has none */
export const VISUAL_PLAYWRIGHT_CONFIG = `import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  timeout: 120_000,
  fullyParallel: false,
  retries: 0,
  reporter: [["list"]],
  use: {
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
  },
});
`;

/** Derives a stable, filesystem-safe snapshot name from a URL */
export function snapshotNameFromUrl(url: string): string {
  const parsed = new URL(url);
  const path = parsed.pathname.replace(/\/+$/, "").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "");
  return `${parsed.hostname}${path ? "-" + path : ""}`.slice(0, 80);
}

export type CaptureOptions = {
  masks?:          string[];
  authUrl?:        string;
  authWaitMs?:     number;
  popupSelectors?: string[];
};

function buildTestBody(
  gotoUrl:        string,
  snapshotName:   string,
  maskArg:        string,
  extraSelArg:    string,
  authUrl?:       string,
  authWaitMs      = 2000,
): string {
  const lines: string[] = [
    `  page.on("dialog", async d => { try { await d.accept(); } catch {} });`,
  ];
  if (authUrl) {
    lines.push(`  await page.goto(${JSON.stringify(authUrl)}, { waitUntil: "networkidle", timeout: 30_000 });`);
    lines.push(`  await page.waitForTimeout(${authWaitMs});`);
  }
  lines.push(`  await page.goto(${JSON.stringify(gotoUrl)}, { waitUntil: "load", timeout: 60_000 });`);
  lines.push(`  await dismissPopups(page, ${extraSelArg});`);
  lines.push(`  await visualSnapshot(page, ${JSON.stringify(snapshotName)}${maskArg});`);
  return lines.join("\n");
}

/** Batch spec: one visual test per URL (used for uploaded URL lists) */
export function buildBatchCaptureSpec(urls: string[], opts: CaptureOptions = {}): string {
  const { masks = [], authUrl, authWaitMs = 2000, popupSelectors = [] } = opts;
  const maskArg     = masks.length ? `, { mask: ${JSON.stringify(masks)} }` : "";
  const extraSelArg = popupSelectors.length ? JSON.stringify(popupSelectors) : "[]";

  const used = new Set<string>();
  const tests = urls.map((url) => {
    let name = snapshotNameFromUrl(url);
    let suffix = 2;
    while (used.has(name)) name = `${snapshotNameFromUrl(url)}-${suffix++}`;
    used.add(name);
    const body = buildTestBody(url, name, maskArg, extraSelArg, authUrl, authWaitMs);
    return `test("visual: ${name.replace(/"/g, '\\"')}", async ({ page }) => {\n${body}\n});`;
  });

  return `import { test } from "@playwright/test";
import { visualSnapshot, dismissPopups } from "../visual.helper";

${tests.join("\n\n")}
`;
}

/** Quick-capture spec: snapshot a URL without writing a test by hand */
export function buildQuickCaptureSpec(url: string, name: string, opts: CaptureOptions = {}): string {
  const { masks = [], authUrl, authWaitMs = 2000, popupSelectors = [] } = opts;
  const maskArg     = masks.length ? `, { mask: ${JSON.stringify(masks)} }` : "";
  const extraSelArg = popupSelectors.length ? JSON.stringify(popupSelectors) : "[]";
  const body        = buildTestBody(url, name, maskArg, extraSelArg, authUrl, authWaitMs);

  return `import { test } from "@playwright/test";
import { visualSnapshot, dismissPopups } from "../visual.helper";

test("visual: ${name.replace(/"/g, '\\"')}", async ({ page }) => {
${body}
});
`;
}
