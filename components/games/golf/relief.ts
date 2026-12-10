import { clamp, noise1 } from "@/components/misc/winter/paint";
import type { Point } from "./course";

// A mountain hole's ground: heights in yards on a grid, read smoothly between its points.

/** Yards between the grid's points. */
export const RELIEF_STEP = 3;

/** A ravine across the hole, square to `angle` (the hole's direction where it crosses) through `at`: `half` yards from its middle to each rim, `depth` yards deep, with a river along its floor; `shift` varies its rims. */
export type Chasm = { at: Point; angle: number; half: number; depth: number; shift: number };

export type Relief = {
  /** The grid's first point, and its size in points; past its edges the edge heights carry on. */
  x0: number;
  y0: number;
  cols: number;
  rows: number;
  z: Float32Array;
  /** 1 where bare rock shows: cliffs, and the slopes above the trees. */
  rock: Uint8Array;
  chasm: Chasm | null;
};

/** The grid square holding (x, y), and how far across it the point sits. */
function cellOf(r: Relief, x: number, y: number) {
  const gx = clamp((x - r.x0) / RELIEF_STEP, 0, r.cols - 1.0001);
  const gy = clamp((y - r.y0) / RELIEF_STEP, 0, r.rows - 1.0001);
  const i = Math.floor(gx);
  const j = Math.floor(gy);
  return { k: j * r.cols + i, u: gx - i, v: gy - j };
}

export function reliefHeight(r: Relief, x: number, y: number): number {
  const { k, u, v } = cellOf(r, x, y);
  const z = r.z;
  return (z[k] * (1 - u) + z[k + 1] * u) * (1 - v) + (z[k + r.cols] * (1 - u) + z[k + r.cols + 1] * u) * v;
}

/** The ground's rise per yard, pointing uphill. */
export function reliefGrade(r: Relief, x: number, y: number): Point {
  const { k, u, v } = cellOf(r, x, y);
  const z = r.z;
  const [a, b, c, d] = [z[k], z[k + 1], z[k + r.cols], z[k + r.cols + 1]];
  return { x: ((b - a) * (1 - v) + (d - c) * v) / RELIEF_STEP, y: ((c - a) * (1 - u) + (d - b) * u) / RELIEF_STEP };
}

export const rockAt = (r: Relief, x: number, y: number) => {
  const i = clamp(Math.round((x - r.x0) / RELIEF_STEP), 0, r.cols - 1);
  const j = clamp(Math.round((y - r.y0) / RELIEF_STEP), 0, r.rows - 1);
  return r.rock[j * r.cols + i] === 1;
};

/** How far a point sits from a chasm's middle line, as a share of the way to its rim: below 1 is inside. */
export function chasmShare(c: Chasm, x: number, y: number): number {
  const s = Math.sin(c.angle);
  const co = Math.cos(c.angle);
  const dx = x - c.at.x;
  const dy = y - c.at.y;
  const across = dx * co - dy * s;
  // The ravine winds a little, and its rims come and go.
  const along = dx * s + dy * co - 14 * (noise1(across * 0.012 + c.shift) - 0.5);
  return Math.abs(along) / (c.half * (1 + 0.35 * (noise1(across * 0.05 + c.shift + 10) - 0.5)));
}

/** A river runs along the floor of a chasm, out to this share of the way to its rims. */
export const RIVER = 0.3;

/** How much of a chasm's depth is cut away at a share of the way to its rim: all of it across the floor, then near-sheer walls. */
export function chasmCut(share: number): number {
  const t = clamp((share - 0.55) / 0.45, 0, 1);
  return 1 - t * t * (3 - 2 * t);
}
