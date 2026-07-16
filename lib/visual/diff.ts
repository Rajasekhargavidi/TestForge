import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import { readFileSync, writeFileSync } from "fs";
import type { DiffRegion } from "@/types";

export type DiffOutcome = {
  diffPixels: number;
  diffRatio: number;
  width: number;
  height: number;
  regions: DiffRegion[];
  dimensionsChanged: boolean;
};

const MATCH_THRESHOLD = 0.1; // pixelmatch per-pixel sensitivity
const CELL = 16;             // clustering grid cell size (px)
const MERGE_GAP = 2;         // merge regions within N cells of each other
const BOX_THICKNESS = 3;     // annotation border thickness (px)

// ── PNG helpers ───────────────────────────────────────────────────────────────

function loadPng(path: string): PNG {
  return PNG.sync.read(readFileSync(path));
}

/** Pad an image onto a larger white canvas so both sides share dimensions */
function padTo(img: PNG, width: number, height: number): PNG {
  if (img.width === width && img.height === height) return img;
  const out = new PNG({ width, height, fill: true });
  out.data.fill(255);
  PNG.bitblt(img, out, 0, 0, img.width, img.height, 0, 0);
  return out;
}

// ── Region clustering ─────────────────────────────────────────────────────────

/**
 * Groups diff pixels into rectangular regions: downsample the diff mask onto
 * a coarse grid, find connected components (8-way BFS), merge components
 * whose bounding boxes are within MERGE_GAP cells, and scale back to pixels.
 */
function clusterRegions(mask: PNG): DiffRegion[] {
  const cols = Math.ceil(mask.width / CELL);
  const rows = Math.ceil(mask.height / CELL);
  const grid = new Uint8Array(cols * rows);

  for (let y = 0; y < mask.height; y++) {
    for (let x = 0; x < mask.width; x++) {
      // diffMask output: changed pixels have alpha > 0
      if (mask.data[(mask.width * y + x) * 4 + 3] > 0) {
        grid[Math.floor(y / CELL) * cols + Math.floor(x / CELL)] = 1;
      }
    }
  }

  const seen = new Uint8Array(cols * rows);
  const boxes: { x0: number; y0: number; x1: number; y1: number }[] = [];

  for (let i = 0; i < grid.length; i++) {
    if (!grid[i] || seen[i]) continue;
    let x0 = cols, y0 = rows, x1 = 0, y1 = 0;
    const queue = [i];
    seen[i] = 1;
    while (queue.length) {
      const cell = queue.pop()!;
      const cx = cell % cols, cy = Math.floor(cell / cols);
      x0 = Math.min(x0, cx); y0 = Math.min(y0, cy);
      x1 = Math.max(x1, cx); y1 = Math.max(y1, cy);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
          const n = ny * cols + nx;
          if (grid[n] && !seen[n]) { seen[n] = 1; queue.push(n); }
        }
      }
    }
    boxes.push({ x0, y0, x1, y1 });
  }

  // Merge nearby boxes until stable
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let a = 0; a < boxes.length; a++) {
      for (let b = a + 1; b < boxes.length; b++) {
        const A = boxes[a], B = boxes[b];
        if (
          A.x0 <= B.x1 + MERGE_GAP && B.x0 <= A.x1 + MERGE_GAP &&
          A.y0 <= B.y1 + MERGE_GAP && B.y0 <= A.y1 + MERGE_GAP
        ) {
          boxes[a] = {
            x0: Math.min(A.x0, B.x0), y0: Math.min(A.y0, B.y0),
            x1: Math.max(A.x1, B.x1), y1: Math.max(A.y1, B.y1),
          };
          boxes.splice(b, 1);
          merged = true;
          break outer;
        }
      }
    }
  }

  return boxes.map((b) => ({
    x: b.x0 * CELL,
    y: b.y0 * CELL,
    width: Math.min((b.x1 - b.x0 + 1) * CELL, mask.width - b.x0 * CELL),
    height: Math.min((b.y1 - b.y0 + 1) * CELL, mask.height - b.y0 * CELL),
  }));
}

// ── Annotation ────────────────────────────────────────────────────────────────

function setPixel(img: PNG, x: number, y: number, r: number, g: number, b: number) {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
  const i = (img.width * y + x) * 4;
  img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
}

/** Draws orange bounding boxes for each region onto a copy of the image */
function annotate(base: PNG, regions: DiffRegion[]): PNG {
  const out = new PNG({ width: base.width, height: base.height });
  base.data.copy(out.data);
  for (const rg of regions) {
    for (let t = 0; t < BOX_THICKNESS; t++) {
      for (let x = rg.x - t; x <= rg.x + rg.width + t; x++) {
        setPixel(out, x, rg.y - t, 249, 115, 22);
        setPixel(out, x, rg.y + rg.height + t, 249, 115, 22);
      }
      for (let y = rg.y - t; y <= rg.y + rg.height + t; y++) {
        setPixel(out, rg.x - t, y, 249, 115, 22);
        setPixel(out, rg.x + rg.width + t, y, 249, 115, 22);
      }
    }
  }
  return out;
}

// ── Main entry ────────────────────────────────────────────────────────────────

/**
 * Compares baseline vs actual PNGs. Writes a classic red-pixel diff image to
 * diffOutPath and an annotated actual (orange region boxes) to annotatedOutPath.
 */
export function compareScreenshots(
  baselinePath: string,
  actualPath: string,
  diffOutPath: string,
  annotatedOutPath: string,
): DiffOutcome {
  const rawBaseline = loadPng(baselinePath);
  const rawActual = loadPng(actualPath);

  const width = Math.max(rawBaseline.width, rawActual.width);
  const height = Math.max(rawBaseline.height, rawActual.height);
  const dimensionsChanged =
    rawBaseline.width !== rawActual.width || rawBaseline.height !== rawActual.height;

  const baseline = padTo(rawBaseline, width, height);
  const actual = padTo(rawActual, width, height);

  const diff = new PNG({ width, height });
  const diffPixels = pixelmatch(baseline.data, actual.data, diff.data, width, height, {
    threshold: MATCH_THRESHOLD,
    includeAA: false, // suppress anti-aliasing noise — the usual false-positive source
  });

  let regions: DiffRegion[] = [];
  if (diffPixels > 0) {
    const mask = new PNG({ width, height });
    pixelmatch(baseline.data, actual.data, mask.data, width, height, {
      threshold: MATCH_THRESHOLD,
      includeAA: false,
      diffMask: true,
    });
    regions = clusterRegions(mask);
    writeFileSync(diffOutPath, PNG.sync.write(diff));
    writeFileSync(annotatedOutPath, PNG.sync.write(annotate(actual, regions)));
  }

  return {
    diffPixels,
    diffRatio: diffPixels / (width * height),
    width,
    height,
    regions,
    dimensionsChanged,
  };
}
