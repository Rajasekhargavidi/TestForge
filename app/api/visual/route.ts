import { NextRequest } from "next/server";

// Common popup dismiss selectors (tried in order; first visible wins)
const DEFAULT_POPUP_SELECTORS = [
  // OneTrust (widely used)
  "#onetrust-accept-btn-handler",
  ".onetrust-accept-btn-handler",
  // Cookiebot
  "#CybotCookiebotDialogBodyButtonAccept",
  // TrustArc
  ".truste_overlay .btn_main",
  // Generic ARIA labels
  '[aria-label="Accept All"]',
  '[aria-label="Accept all cookies"]',
  '[aria-label="Accept"]',
  '[aria-label="I Accept"]',
  // Generic ID patterns
  'button[id*="accept-all" i]',
  'button[id*="cookie-accept" i]',
  'button[id*="consent-accept" i]',
  // Generic class patterns
  ".cc-btn.cc-allow",
  ".cookie-consent__accept",
  ".cookie-banner__accept",
  ".gdpr-accept-btn",
  // data-testid patterns
  '[data-testid*="cookie-accept" i]',
  '[data-testid*="accept-cookies" i]',
  // Playwright text selectors (last resort)
  'button:has-text("Accept All")',
  'button:has-text("Accept all")',
  'button:has-text("Accept Cookies")',
  'button:has-text("I Accept")',
  'button:has-text("Got it")',
  'button:has-text("Agree")',
  'button:has-text("OK")',
];

type VisualConfig = {
  urls:             string[];
  authUrl?:         string;
  authWaitMs?:      number;
  popupSelectors?:  string[];
  acceptDialogs?:   boolean;
  waitForSelector?: string;
  waitMs?:          number;
  fullPage?:        boolean;
  browserType?:     "chromium" | "firefox" | "webkit";
  viewportWidth?:   number;
  viewportHeight?:  number;
};

export async function POST(req: NextRequest) {
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: object) =>
        controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let browser: any = null;

      try {
        const config: VisualConfig = await req.json();
        const {
          urls = [],
          authUrl,
          authWaitMs    = 2000,
          popupSelectors = [],
          acceptDialogs = true,
          waitForSelector,
          waitMs        = 1500,
          fullPage      = true,
          browserType   = "chromium",
          viewportWidth  = 1280,
          viewportHeight = 720,
        } = config;

        if (!urls.length) throw new Error("No URLs provided");

        // ── Load Playwright (try playwright first, fallback to @playwright/test) ─
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let pw: any;
        try {
          // @ts-ignore — playwright may not be listed in devDeps but present at runtime
          pw = await import("playwright");
        } catch {
          try {
            // @ts-ignore — @playwright/test exports browser launchers too
            pw = await import("@playwright/test");
          } catch {
            throw new Error(
              "Playwright not found. Install it: npm i playwright && npx playwright install chromium"
            );
          }
        }

        send({ type: "status", message: `Launching ${browserType} (headless)…` });

        browser = await pw[browserType].launch({ headless: true });
        const context = await browser.newContext({
          viewport:            { width: viewportWidth, height: viewportHeight },
          ignoreHTTPSErrors:   true,
        });

        // Auto-accept native JS dialogs (alert / confirm / prompt)
        if (acceptDialogs) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          context.on("dialog", async (dialog: any) => {
            try { await dialog.accept(); } catch { /* ignore */ }
          });
        }

        // ── Step 1: Auth / access-token URL ──────────────────────────────────
        if (authUrl?.trim()) {
          send({ type: "status", message: `Opening auth URL: ${authUrl}` });
          const authPage = await context.newPage();
          try {
            await authPage.goto(authUrl, { waitUntil: "networkidle", timeout: 30_000 });
            if (authWaitMs > 0) {
              await authPage.waitForTimeout(authWaitMs);
            }
            send({ type: "status", message: `Auth complete — cookies/session active` });
          } catch (e) {
            // Non-fatal: log and continue (auth might have still set cookies)
            send({ type: "status", message: `Auth note: ${String(e).split("\n")[0]}` });
          } finally {
            await authPage.close();
          }
        }

        const allSelectors = [...DEFAULT_POPUP_SELECTORS, ...popupSelectors];
        let successCount = 0;
        let failCount    = 0;

        // ── Step 2: Screenshot each URL ───────────────────────────────────────
        for (const url of urls) {
          send({ type: "status", message: `Navigating to: ${url}` });
          const page = await context.newPage();

          try {
            await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 });

            // Let the page settle — popups typically appear 1–2s after load
            await page.waitForTimeout(1500);

            // ── Dismiss popup ───────────────────────────────────────────────
            let dismissed = false;
            for (const sel of allSelectors) {
              if (dismissed) break;
              try {
                const el = page.locator(sel).first();
                const visible = await el.isVisible({ timeout: 300 }).catch(() => false);
                if (visible) {
                  await el.click({ force: true, timeout: 2000 });
                  dismissed = true;
                  send({ type: "status", message: `Popup dismissed via: ${sel}` });
                  await page.waitForTimeout(600);
                }
              } catch { /* not found — try next */ }
            }

            // ── Wait for content ────────────────────────────────────────────
            if (waitForSelector?.trim()) {
              try {
                await page.waitForSelector(waitForSelector, { timeout: 10_000 });
              } catch {
                send({ type: "status", message: `Wait-selector not found: ${waitForSelector}` });
              }
            } else {
              await page.waitForTimeout(waitMs);
            }

            // ── Capture ─────────────────────────────────────────────────────
            send({ type: "status", message: `Capturing: ${url}` });
            const buffer = await page.screenshot({ fullPage, type: "png", timeout: 15_000 });
            const dataUrl = `data:image/png;base64,${buffer.toString("base64")}`;

            send({ type: "screenshot", url, dataUrl });
            successCount++;

          } catch (err) {
            const msg = (err instanceof Error ? err.message : String(err)).split("\n")[0];
            send({ type: "screenshot_error", url, message: msg });
            failCount++;
          } finally {
            await page.close();
          }
        }

        send({
          type: "result",
          data: { total: urls.length, success: successCount, failed: failCount },
        });

      } catch (err) {
        send({ type: "error", message: err instanceof Error ? err.message : String(err) });
      } finally {
        try { await browser?.close(); } catch { /* ignore */ }
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache" },
  });
}
