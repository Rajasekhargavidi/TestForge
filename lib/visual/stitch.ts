import { PNG } from "pngjs";
import { readFileSync, writeFileSync } from "fs";

export type Segment = {
  path: string;
  index: number;
  y: number; // page scroll offset the segment was captured at
};

/**
 * Merges sequential viewport segments (captured top-to-bottom by the injected
 * visual.helper) into one final page screenshot. Segments are placed at their
 * capture scroll offset; the bottom segment usually overlaps the one above it
 * (the browser clamps scrolling at the page end), so segments are drawn in
 * ascending order and later rows simply overwrite the overlap.
 */
export function stitchSegments(segments: Segment[], outPath: string): void {
  if (!segments.length) throw new Error("No segments to stitch");
  const ordered = [...segments].sort((a, b) => a.index - b.index);
  const pngs = ordered.map((s) => ({ ...s, png: PNG.sync.read(readFileSync(s.path)) }));

  const width = Math.max(...pngs.map((p) => p.png.width));
  const height = Math.max(...pngs.map((p) => p.y + p.png.height));

  const canvas = new PNG({ width, height });
  canvas.data.fill(255);

  for (const seg of pngs) {
    const copyHeight = Math.min(seg.png.height, height - seg.y);
    const copyWidth = Math.min(seg.png.width, width);
    if (copyHeight <= 0) continue;
    PNG.bitblt(seg.png, canvas, 0, 0, copyWidth, copyHeight, 0, seg.y);
  }

  writeFileSync(outPath, PNG.sync.write(canvas));
}
