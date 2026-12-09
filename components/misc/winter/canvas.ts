// Draws a grid of colored text cells on a canvas; shared by the winter scenes and the golf game.

export const FONT_STACK = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

/** Arrows in eight directions, from right and turning counterclockwise; cells hold them as the codes 128 to 135, past plain ASCII. */
const ARROWS = ["→", "↗", "↑", "↖", "←", "↙", "↓", "↘"];
const CHARS = [...Array.from({ length: 128 }, (_, i) => String.fromCharCode(i)), ...ARROWS];

/** The cell character for an arrow `k` eighths of a turn counterclockwise from right. */
export const arrowCell = (k: number) => String.fromCharCode(128 + (((k % 8) + 8) % 8));

/** Colors are rounded to 5 bits a channel, so cells of nearly the same color share one fillStyle. */
const colorKey = (r: number, g: number, b: number) => {
  const q = (c: number) => Math.min(31, Math.max(0, (c * 32) | 0));
  return (q(r) << 10) | (q(g) << 5) | q(b);
};
const cssCache = new Map<number, string>();
function cssFor(key: number): string {
  let css = cssCache.get(key);
  if (!css) {
    const c = (shift: number) => Math.round((((key >> shift) & 31) * 255) / 31);
    css = `rgb(${c(10)},${c(5)},${c(0)})`;
    cssCache.set(key, css);
  }
  return css;
}

export type Cells = { cols: number; ch: Uint8Array; r: Float32Array; g: Float32Array; b: Float32Array };

/** Draws every non-blank cell, one fillStyle per color bucket; `buckets` is reused between frames. */
export function drawCells(ctx: CanvasRenderingContext2D, cells: Cells, cellW: number, cellH: number, buckets: Map<number, number[]>, top = 0) {
  const { cols, ch, r, g, b } = cells;
  for (const list of buckets.values()) list.length = 0;
  for (let i = 0; i < ch.length; i++) {
    if (ch[i] === 32) continue;
    const key = colorKey(r[i], g[i], b[i]);
    if (key === 0) continue;
    let list = buckets.get(key);
    if (!list) buckets.set(key, (list = []));
    list.push(i);
  }
  for (const [key, list] of buckets) {
    if (!list.length) continue;
    ctx.fillStyle = cssFor(key);
    for (const i of list) ctx.fillText(CHARS[ch[i]], (i % cols) * cellW, top + Math.floor(i / cols) * cellH);
  }
}
