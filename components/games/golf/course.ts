import { makeRng, type Rng } from "@/components/games/daily";
import { clamp, noise1, noise2 } from "@/components/misc/winter/paint";
import { RANGE_SKY, pickConditions, windSpeed, type Conditions } from "./sky";

// One hole of golf, in yards: x runs to the right of the tee and y down the hole, so the tee faces +y.

export const Surface = { Trees: 0, Rough: 1, Fairway: 2, Tee: 3, Fringe: 4, Green: 5, Sand: 6, Water: 7 } as const;
export type SurfaceId = (typeof Surface)[keyof typeof Surface];
export const SURFACE_NAMES: Record<SurfaceId, string> = {
  [Surface.Trees]: "Trees",
  [Surface.Rough]: "Rough",
  [Surface.Fairway]: "Fairway",
  [Surface.Tee]: "Tee",
  [Surface.Fringe]: "Fringe",
  [Surface.Green]: "Green",
  [Surface.Sand]: "Bunker",
  [Surface.Water]: "Water",
};

export type Point = { x: number; y: number };
/** An ellipse turned to `angle` (radians from +y toward +x): `rx` across it, `ry` along it, its edge made uneven by `wobble`. */
export type Blob = Point & { rx: number; ry: number; angle: number; wobble: number };
export type Tree = Point & { height: number; seed: number };

/** One part of a green's shape, in yards from the green's middle; the parts add up to its height. */
export type ContourPart =
  /** The whole green leans: `grade` is the rise per yard, pointing uphill. */
  | { kind: "tilt"; grade: Point }
  /** A round rise, or a dip when `h` is below zero. */
  | { kind: "bump"; at: Point; r: number; h: number }
  /** A long rise along `angle`, `w` yards wide. */
  | { kind: "ridge"; at: Point; angle: number; w: number; h: number }
  /** A ramp up to a higher level, rising `h` toward `angle` over about `w` yards each side of `at`. */
  | { kind: "step"; at: Point; angle: number; w: number; h: number };

export const GREEN_SHAPES = ["tilted", "tiers", "ridge", "bowl", "crown", "double"] as const;
export type GreenShape = (typeof GREEN_SHAPES)[number];
export const GREEN_NAMES: Record<GreenShape, { name: string; about: string }> = {
  tilted: { name: "Tilted", about: "The whole green leans one way." },
  tiers: { name: "Two tiers", about: "A low level and a high level, with a ramp between them." },
  ridge: { name: "Ridge", about: "A spine across the green. A putt over it breaks one way, then the other." },
  bowl: { name: "Bowl", about: "A dip in the middle that gathers the ball." },
  crown: { name: "Crown", about: "A dome that sends the ball off toward the edges." },
  double: { name: "Double break", about: "A lean, plus a rise to one side." },
};
/** A green's rises and dips, a few feet high, which make putts break; `low` and `high` are the lowest and highest ground on the green and fringe. */
export type Contour = { shape: GreenShape; parts: ContourPart[]; low: number; high: number };

export type Hole = {
  seed: string;
  par: 3 | 4 | 5;
  /** The hole's shape and hazards in words, such as "SHARP DOGLEG LEFT, CREEK". */
  style: string;
  /** The day's time and weather; the weather sets how hard `wind` blows. */
  sky: Conditions;
  /** Yards along the middle of the hole, from the tee to the middle of the green. */
  length: number;
  tee: Point;
  pin: Point;
  green: Blob;
  /** The green's slopes; null is a flat green. */
  contour: Contour | null;
  bunkers: Blob[];
  ponds: Blob[];
  /** Miles per hour, in the hole's axes. */
  wind: Point;
  /** The day's wind before the weather sets its strength: a direction, and a roll from 0 to 1. */
  windDraw: { angle: number; roll: number };
  trees: Tree[];
  /** The middle line, every few yards, a little past both ends; `along` is each point's yards from the tee. */
  path: Point[];
  along: number[];
  fairway: { from: number; to: number; half: number };
  /** Offsets the noise, so every hole's edges differ. */
  shift: number;
  /** Path segments near each square of the course, for fast lookups. */
  buckets: Map<number, number[]>;
};

export type Ground = { surface: SurfaceId; along: number; dist: number };

const STEP = 3;
const BUCKET = 24;
const REACH = 95;
const FRINGE = 2.2;
const TEE_HALF = 3.5;

export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const heading = (a: Point, b: Point) => Math.atan2(b.x - a.x, b.y - a.y);
export const toward = (angle: number): Point => ({ x: Math.sin(angle), y: Math.cos(angle) });

const bucketKey = (bx: number, by: number) => (bx + 1000) * 4000 + by + 1000;

export function inBlob(b: Blob, x: number, y: number, grow = 0): boolean {
  const dx = x - b.x;
  const dy = y - b.y;
  const s = Math.sin(b.angle);
  const c = Math.cos(b.angle);
  const u = (dx * c - dy * s) / (b.rx + grow);
  const v = (dx * s + dy * c) / (b.ry + grow);
  const edge = 1 + b.wobble * (noise2(x * 0.13 + b.x, y * 0.13 + b.y) - 0.5);
  return u * u + v * v < edge * edge;
}

/** How far the middle line is, and how far along the hole that nearest point sits; far from the line the distance is Infinity. */
export function nearest(h: Hole, x: number, y: number): { dist: number; along: number } {
  const list = h.buckets.get(bucketKey(Math.floor(x / BUCKET), Math.floor(y / BUCKET)));
  if (!list) return { dist: Infinity, along: 0 };
  let best = Infinity;
  let along = 0;
  for (const i of list) {
    const a = h.path[i];
    const b = h.path[i + 1];
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const t = clamp(((x - a.x) * ex + (y - a.y) * ey) / (ex * ex + ey * ey), 0, 1);
    const px = a.x + ex * t - x;
    const py = a.y + ey * t - y;
    const d = px * px + py * py;
    if (d < best) {
      best = d;
      along = h.along[i] + (h.along[i + 1] - h.along[i]) * t;
    }
  }
  return { dist: Math.sqrt(best), along };
}

function fairwayHalf(h: Hole, along: number, x: number, y: number): number {
  const { from, to, half } = h.fairway;
  if (along < from || along > to) return 0;
  const ends = clamp(Math.min(along - from, to - along) / 14, 0, 1);
  return (half * (0.82 + 0.36 * noise1(along * 0.015 + h.shift)) + 3 * (noise2(x * 0.08 + h.shift, y * 0.08) - 0.5)) * Math.sqrt(ends);
}

/** Half the width of the cut grass, fairway and rough together; trees grow beyond it. */
function corridor(h: Hole, along: number, x: number, y: number): number {
  return h.fairway.half + 15 + 10 * noise1(along * 0.02 + h.shift + 40) + 4 * (noise2(x * 0.06 + h.shift, y * 0.06 + 9) - 0.5);
}

export function groundAt(h: Hole, x: number, y: number): Ground {
  const near = nearest(h, x, y);
  const at = (surface: SurfaceId): Ground => ({ surface, along: near.along, dist: near.dist });
  if (inBlob(h.green, x, y)) return at(Surface.Green);
  for (const b of h.bunkers) if (inBlob(b, x, y)) return at(Surface.Sand);
  if (inBlob(h.green, x, y, FRINGE)) return at(Surface.Fringe);
  for (const p of h.ponds) if (inBlob(p, x, y)) return at(Surface.Water);
  if (near.dist === Infinity) return at(Surface.Trees);
  if (Math.abs(near.along) < 4 && near.dist < TEE_HALF) return at(Surface.Tee);
  if (near.dist < fairwayHalf(h, near.along, x, y)) return at(Surface.Fairway);
  if (near.dist < corridor(h, near.along, x, y)) return at(Surface.Rough);
  return at(Surface.Trees);
}

export const surfaceAt = (h: Hole, x: number, y: number) => groundAt(h, x, y).surface;

/** Past the green and its fringe, the slopes settle to the flat course over this many yards. */
const RUNOFF = 12;

const smoothstep = (t: number) => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};

function partHeight(part: ContourPart, x: number, y: number): number {
  switch (part.kind) {
    case "tilt":
      return part.grade.x * x + part.grade.y * y;
    case "bump":
      return part.h * Math.exp(-((x - part.at.x) ** 2 + (y - part.at.y) ** 2) / part.r ** 2);
    case "ridge": {
      const across = toward(part.angle + Math.PI / 2);
      return part.h * Math.exp(-(((x - part.at.x) * across.x + (y - part.at.y) * across.y) ** 2) / part.w ** 2);
    }
    case "step": {
      const up = toward(part.angle);
      return part.h * 0.5 * (1 + Math.tanh(((x - part.at.x) * up.x + (y - part.at.y) * up.y) / part.w));
    }
  }
}

/** The ground's height in yards; only a green with a contour, and the run-off around it, is above zero. */
export function heightAt(h: Hole, x: number, y: number): number {
  if (!h.contour) return 0;
  const dx = x - h.green.x;
  const dy = y - h.green.y;
  const out = Math.hypot(dx, dy) - Math.max(h.green.rx, h.green.ry) - FRINGE;
  if (out >= RUNOFF) return 0;
  let z = 0;
  for (const part of h.contour.parts) z += partHeight(part, dx, dy);
  return z * (1 - smoothstep(out / RUNOFF));
}

/** The ground's slope: yards of rise per yard, pointing uphill. */
export function slopeAt(h: Hole, x: number, y: number): Point {
  if (!h.contour) return { x: 0, y: 0 };
  const e = 0.1;
  return { x: (heightAt(h, x + e, y) - heightAt(h, x - e, y)) / (2 * e), y: (heightAt(h, x, y + e) - heightAt(h, x, y - e)) / (2 * e) };
}

/** A green's slopes for a shape; real greens lean 1 to 3 percent, and a tier rises about a foot. */
function makeParts(g: Blob, shape: GreenShape, rng: Rng): ContourPart[] {
  const up = rng.next() * Math.PI * 2;
  const size = Math.min(g.rx, g.ry);
  const lean = (grade: number, angle = up): ContourPart => ({ kind: "tilt", grade: { x: Math.sin(angle) * grade, y: Math.cos(angle) * grade } });
  const off = (share: number, angle: number): Point => ({ x: Math.sin(angle) * size * share, y: Math.cos(angle) * size * share });
  const side = rng.next() < 0.5 ? -1 : 1;
  const parts: Record<GreenShape, () => ContourPart[]> = {
    tilted: () => [lean(0.018 + rng.next() * 0.012)],
    tiers: () => [lean(0.008), { kind: "step", at: off((rng.next() - 0.5) * 0.6, up), angle: up, w: 1.6, h: 0.3 + rng.next() * 0.08 }],
    ridge: () => [lean(0.008, up + Math.PI / 2), { kind: "ridge", at: off((rng.next() - 0.5) * 0.5, up), angle: up + Math.PI / 2, w: 3 + rng.next(), h: 0.22 + rng.next() * 0.06 }],
    bowl: () => [lean(0.006), { kind: "bump", at: off(rng.next() * 0.3, up), r: size * 0.75, h: -(0.3 + rng.next() * 0.08) }],
    crown: () => [{ kind: "bump", at: off(rng.next() * 0.3, up), r: size * 0.8, h: 0.33 + rng.next() * 0.08 }],
    double: () => [lean(0.016), { kind: "bump", at: off(0.5, up + (side * Math.PI) / 2), r: size * 0.5, h: 0.24 }],
  };
  return parts[shape]();
}

/** The same hole with a green of this shape, or flat; a hole and a shape always give the same slopes. */
export function withGreen(h: Hole, shape: GreenShape | null): Hole {
  if (!shape) return { ...h, contour: null };
  const contour: Contour = { shape, parts: makeParts(h.green, shape, makeRng(`green:${h.seed}:${shape}`)), low: Infinity, high: -Infinity };
  const sloped = { ...h, contour };
  // The wobbly edge reaches at most half again past the green's radius.
  const reach = (Math.max(h.green.rx, h.green.ry) + FRINGE) * 1.5;
  for (let dx = -reach; dx <= reach; dx += 0.5) {
    for (let dy = -reach; dy <= reach; dy += 0.5) {
      const x = h.green.x + dx;
      const y = h.green.y + dy;
      if (!inBlob(h.green, x, y, FRINGE)) continue;
      const z = heightAt(sloped, x, y);
      contour.low = Math.min(contour.low, z);
      contour.high = Math.max(contour.high, z);
    }
  }
  return sloped;
}

/** How far a tree's branches reach from its trunk at height `z`, in yards: a thin trunk, then a cone from a tenth of its height up, as the painters draw it. */
export function treeReach(t: Tree, z: number): number {
  if (z < 0 || z >= t.height) return 0;
  return z < t.height * 0.1 ? 0.4 : ((t.height - z) * 0.15) / 0.9;
}

/** True when a ball at `p` lies under this tree's branches; the swing gets out from under it, so it cannot hit that tree. */
export const underTree = (t: Tree, p: Point) => dist(t, p) < treeReach(t, t.height * 0.1) + 1;

/** The point on the middle line `s` yards from the tee, and the hole's direction there. */
export function pointAlong(h: Hole, s: number): Point & { angle: number } {
  let i = 0;
  while (i < h.path.length - 2 && h.along[i + 1] < s) i++;
  const a = h.path[i];
  const b = h.path[i + 1];
  const t = clamp((s - h.along[i]) / (h.along[i + 1] - h.along[i]), 0, 1);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, angle: heading(a, b) };
}

type Leg = [length: number, bend: number];

/** A hole's shape: legs (length, turn in radians, + right), name, green bunkers, guard trees (yards from the tee, side), and any creek. */
type Layout = { legs: Leg[]; shape: string; bunkers: number; guard: { at: number; side: -1 | 1 } | null; creek: number | null; sharp?: boolean };

function layout(rng: Rng, par: 3 | 4 | 5): Layout {
  const side: -1 | 1 = rng.next() < 0.5 ? -1 : 1;
  const way = side < 0 ? "LEFT" : "RIGHT";
  const wiggle = () => (rng.next() - 0.5) * 0.1;
  const greenside = 1 + rng.int(3);
  /** A curve of `count` equal legs turning `total` radians in all, after a straight first leg. */
  const sweep = (first: number, rest: number, total: number, count: number): Leg[] => [
    [first, wiggle()],
    ...Array.from({ length: count }, (): Leg => [rest / count, (side * total) / count]),
  ];
  const pick = rng.next();
  if (par === 3) {
    const length = pick < 0.25 ? 115 + rng.int(30) : pick < 0.75 ? 145 + rng.int(40) : 185 + rng.int(40);
    const shape = pick < 0.25 ? "SHORT" : pick < 0.75 ? "" : "LONG";
    return { legs: [[length, (rng.next() - 0.5) * 0.25]], shape, bunkers: pick < 0.25 ? 3 + rng.int(2) : greenside, guard: null, creek: null };
  }
  if (par === 4) {
    if (pick < 0.18) {
      const length = 350 + rng.int(70);
      const creek = rng.next() < 0.5 ? length - 70 - rng.int(30) : null;
      return { legs: [[length, wiggle()]], shape: "STRAIGHT", bunkers: greenside, guard: null, creek };
    }
    if (pick < 0.46) {
      const a = 220 + rng.int(45);
      const legs: Leg[] = [[a, wiggle()], [120 + rng.int(85), side * (0.2 + rng.next() * 0.3)]];
      return { legs, shape: `DOGLEG ${way}`, bunkers: greenside, guard: null, creek: rng.next() < 0.25 ? a + legs[1][0] - 75 : null };
    }
    if (pick < 0.68) {
      const a = 205 + rng.int(35);
      const legs: Leg[] = [[a, wiggle()], [125 + rng.int(60), side * (0.8 + rng.next() * 0.3)]];
      return { legs, shape: `SHARP DOGLEG ${way}`, bunkers: greenside, guard: { at: a, side }, creek: null, sharp: true };
    }
    if (pick < 0.85) {
      const first = 90 + rng.int(30);
      const rest = 250 + rng.int(60);
      return { legs: sweep(first, rest, 0.75 + rng.next() * 0.3, 6), shape: `BOOMERANG ${way}`, bunkers: greenside, guard: { at: first + rest * 0.45, side }, creek: null };
    }
    return { legs: [[285 + rng.int(40), side * rng.next() * 0.15]], shape: "SHORT PAR 4", bunkers: 3 + rng.int(2), guard: null, creek: null };
  }
  if (pick < 0.4) {
    const a = 230 + rng.int(40);
    const b = 150 + rng.int(40);
    const t = side * (0.15 + rng.next() * 0.4);
    return { legs: [[a, wiggle()], [b, t], [100 + rng.int(40), -t]], shape: "DOUBLE DOGLEG", bunkers: greenside, guard: null, creek: null };
  }
  if (pick < 0.65) {
    const first = 150 + rng.int(40);
    const rest = 330 + rng.int(50);
    return { legs: sweep(first, rest, 0.8 + rng.next() * 0.3, 7), shape: `SWEEPING ${way}`, bunkers: greenside, guard: { at: first + rest * 0.4, side }, creek: null };
  }
  if (pick < 0.85) {
    const a = 250 + rng.int(40);
    const legs: Leg[] = [[a, wiggle()], [230 + rng.int(40), side * (0.75 + rng.next() * 0.3)]];
    return { legs, shape: `SHARP DOGLEG ${way}`, bunkers: greenside, guard: { at: a, side }, creek: null, sharp: true };
  }
  const length = 520 + rng.int(50);
  return { legs: [[length, wiggle()]], shape: "LONG AND STRAIGHT", bunkers: greenside, guard: null, creek: length - 100 - rng.int(30) };
}

/** The corner points of a hole's legs, starting at the tee and facing +y. */
function corners(legs: Leg[]): Point[] {
  const pts: Point[] = [{ x: 0, y: 0 }];
  let angle = 0;
  for (const [len, bend] of legs) {
    angle += bend;
    const last = pts[pts.length - 1];
    pts.push({ x: last.x + Math.sin(angle) * len, y: last.y + Math.cos(angle) * len });
  }
  return pts;
}

/** Adds points `r` yards either side of each inner corner, so smoothing rounds that corner tightly rather than across both legs. */
function tighten(pts: Point[], r: number): Point[] {
  const near = (from: Point, to: Point) => {
    const t = Math.min(r, dist(from, to) / 3) / dist(from, to);
    return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
  };
  return [pts[0], ...pts.slice(1, -1).flatMap((b, i) => [near(b, pts[i]), b, near(b, pts[i + 2])]), pts[pts.length - 1]];
}

/** Rounds the corners (Chaikin), then spaces the points evenly. */
function smooth(corners: Point[]): Point[] {
  let pts = corners;
  for (let k = 0; k < 4; k++) {
    const next: Point[] = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (i > 0) next.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
      if (i < pts.length - 2) next.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
    }
    next.push(pts[pts.length - 1]);
    pts = next;
  }
  const even: Point[] = [pts[0]];
  let carry = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const seg = dist(pts[i], pts[i + 1]);
    let s = STEP - carry;
    while (s <= seg) {
      const t = s / seg;
      even.push({ x: pts[i].x + (pts[i + 1].x - pts[i].x) * t, y: pts[i].y + (pts[i + 1].y - pts[i].y) * t });
      s += STEP;
    }
    carry = seg - (s - STEP);
  }
  if (dist(even[even.length - 1], pts[pts.length - 1]) < STEP / 2) even.pop();
  even.push(pts[pts.length - 1]);
  return even;
}

function bucketize(path: Point[]): Map<number, number[]> {
  const buckets = new Map<number, number[]>();
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    for (let bx = Math.floor((Math.min(a.x, b.x) - REACH) / BUCKET); bx <= Math.floor((Math.max(a.x, b.x) + REACH) / BUCKET); bx++) {
      for (let by = Math.floor((Math.min(a.y, b.y) - REACH) / BUCKET); by <= Math.floor((Math.max(a.y, b.y) + REACH) / BUCKET); by++) {
        const key = bucketKey(bx, by);
        let list = buckets.get(key);
        if (!list) buckets.set(key, (list = []));
        list.push(i);
      }
    }
  }
  return buckets;
}

/** The radius of a blob in a direction `phi` from its own `angle`. */
const radiusToward = (b: Blob, phi: number) => 1 / Math.hypot(Math.sin(phi) / b.rx, Math.cos(phi) / b.ry);

/** The hole for a seed: the same seed always gives the same hole. */
export const generateHole = (seed: string) => build(seed, false);

/** A practice range: one wide, straight, calm fairway with nothing in the way. */
export const generateRange = () => build("range", true);

const RANGE_LENGTH = 320;

function build(seed: string, range: boolean): Hole {
  const rng = makeRng(`golf:${seed}`);
  const roll = rng.next();
  const par = range ? 4 : roll < 0.25 ? 3 : roll < 0.75 ? 4 : 5;
  const plan: Layout = range ? { legs: [[RANGE_LENGTH, 0]], shape: "RANGE", bunkers: 0, guard: null, creek: null } : layout(rng, par);
  const middle = smooth(plan.sharp ? tighten(corners(plan.legs), 20) : corners(plan.legs));
  const first = heading(middle[0], middle[1]);
  const last = heading(middle[middle.length - 2], middle[middle.length - 1]);
  const end = middle[middle.length - 1];
  const behind = Array.from({ length: 5 }, (_, k) => ({ x: -Math.sin(first) * STEP * (5 - k), y: -Math.cos(first) * STEP * (5 - k) }));
  const beyond = Array.from({ length: 10 }, (_, k) => ({ x: end.x + Math.sin(last) * STEP * (k + 1), y: end.y + Math.cos(last) * STEP * (k + 1) }));
  const path = [...behind, ...middle, ...beyond];
  const along: number[] = [-behind.length * STEP];
  for (let i = 1; i < path.length; i++) along.push(along[i - 1] + dist(path[i - 1], path[i]));
  const length = Math.round(along[behind.length + middle.length - 1]);

  const green: Blob = { ...end, rx: 11 + rng.next() * 4, ry: 12 + rng.next() * 6, angle: last, wobble: 0.18 };
  const pinAcross = (rng.next() - 0.5) * 1.2 * green.rx * 0.6;
  const pinAlong = (rng.next() - 0.5) * 1.2 * green.ry * 0.55;
  const pin = {
    x: end.x + Math.cos(last) * pinAcross + Math.sin(last) * pinAlong,
    y: end.y - Math.sin(last) * pinAcross + Math.cos(last) * pinAlong,
  };
  const half = range ? 32 : par === 3 ? 9 : 13 + rng.int(6);
  const fairway = { from: range ? 6 : par === 3 ? length - 55 : 25 + rng.int(35), to: length - green.ry + 3, half };

  const bunkers: Blob[] = [];
  const sides = rng.shuffle([-1.9, -1.1, 1.1, 1.9, Math.PI]).slice(0, plan.bunkers);
  for (const phi of sides) {
    const rb = 3.2 + rng.next() * 2.8;
    const reach = radiusToward(green, phi) + FRINGE + rb * 0.7;
    const a = last + phi;
    bunkers.push({ x: end.x + Math.sin(a) * reach, y: end.y + Math.cos(a) * reach, rx: rb * 1.7, ry: rb, angle: a, wobble: 0.35 });
  }
  const ponds: Blob[] = [];
  const hole: Hole = {
    seed,
    par,
    style: "",
    sky: range ? RANGE_SKY : pickConditions(seed),
    length,
    tee: { x: 0, y: 0 },
    pin,
    green,
    contour: null,
    bunkers,
    ponds,
    wind: { x: 0, y: 0 },
    windDraw: { angle: 0, roll: 0 },
    trees: [],
    path,
    along,
    fairway,
    shift: rng.next() * 100,
    buckets: bucketize(path),
  };
  if (par !== 3 && !range) {
    for (let k = 1 + rng.int(2); k > 0; k--) {
      const at = pointAlong(hole, 205 + rng.int(55));
      const side = rng.next() < 0.5 ? -1 : 1;
      const out = half + 2 + rng.next() * 4;
      bunkers.push({
        x: at.x + Math.cos(at.angle) * out * side,
        y: at.y - Math.sin(at.angle) * out * side,
        rx: 4 + rng.next() * 2,
        ry: 7 + rng.next() * 5,
        angle: at.angle,
        wobble: 0.3,
      });
    }
  }
  if (plan.creek !== null) {
    const at = pointAlong(hole, plan.creek);
    ponds.push({ x: at.x, y: at.y, rx: half + 32, ry: 3 + rng.next() * 2, angle: at.angle, wobble: 0.25 });
  }
  if (!range && plan.creek === null && (par === 3 ? rng.next() < 0.5 : rng.next() < 0.4)) {
    if (par === 3) {
      const at = pointAlong(hole, length - green.ry - 15 - rng.next() * 10);
      ponds.push({ ...at, rx: 30 + rng.next() * 12, ry: 7 + rng.next() * 4, wobble: 0.3 });
    } else {
      const at = pointAlong(hole, 140 + rng.next() * (length - 300));
      const side = rng.next() < 0.5 ? -1 : 1;
      const rx = 10 + rng.next() * 8;
      const out = (half + rx * 0.55) * side;
      ponds.push({ x: at.x + Math.cos(at.angle) * out, y: at.y - Math.sin(at.angle) * out, rx, ry: 24 + rng.next() * 18, angle: at.angle, wobble: 0.3 });
    }
  }

  hole.windDraw = { angle: rng.next() * Math.PI * 2, roll: range ? 0 : rng.next() };
  hole.wind = windOf(hole.windDraw, hole.sky);

  const SPACING = 8;
  const xs = path.map((p) => p.x);
  const ys = path.map((p) => p.y);
  for (let gx = Math.min(...xs) - REACH; gx < Math.max(...xs) + REACH; gx += SPACING) {
    for (let gy = Math.min(...ys) - REACH; gy < Math.max(...ys) + REACH; gy += SPACING) {
      const x = gx + rng.next() * SPACING * 0.9;
      const y = gy + rng.next() * SPACING * 0.9;
      const ground = groundAt(hole, x, y);
      if (ground.surface !== Surface.Trees || ground.dist === Infinity) continue;
      if (ground.dist > corridor(hole, ground.along, x, y) + 50) continue;
      hole.trees.push({ x, y, height: 15 + rng.next() * 12, seed: rng.int(1e9) });
    }
  }
  for (let k = range ? 0 : rng.int(4); k > 0; k--) {
    const at = pointAlong(hole, 60 + rng.next() * (length - 140));
    const side = rng.next() < 0.5 ? -1 : 1;
    const out = (half + 6 + rng.next() * 6) * side;
    const x = at.x + Math.cos(at.angle) * out;
    const y = at.y - Math.sin(at.angle) * out;
    if (surfaceAt(hole, x, y) === Surface.Rough) hole.trees.push({ x, y, height: 12 + rng.next() * 8, seed: rng.int(1e9) });
  }
  if (plan.guard) {
    // One tall tree at the inside edge of the bend, right where a shot cutting the corner wants to go, and a few behind it.
    const { at, side } = plan.guard;
    for (let k = 3 + rng.int(2); k > 0; k--) {
      const lead = k === 1;
      const p = pointAlong(hole, at + (lead ? 0 : (rng.next() - 0.5) * 36));
      const out = side * (lead ? half * (0.6 + rng.next() * 0.3) : half + 4 + rng.next() * 12);
      const x = p.x + Math.cos(p.angle) * out;
      const y = p.y - Math.sin(p.angle) * out;
      const ground = surfaceAt(hole, x, y);
      if (ground === Surface.Fairway || ground === Surface.Rough) hole.trees.push({ x, y, height: lead ? 24 + rng.next() * 6 : 17 + rng.next() * 8, seed: rng.int(1e9) });
    }
  }
  const hazards = [plan.creek !== null && "CREEK", plan.creek === null && ponds.length > 0 && "WATER"].filter(Boolean);
  hole.style = [plan.shape, ...hazards].filter(Boolean).join(", ");
  return hole;
}

/** The wind for a day's draw under its weather. */
const windOf = (draw: Hole["windDraw"], sky: Conditions): Point => {
  const speed = windSpeed(sky.weather, draw.roll);
  return { x: Math.sin(draw.angle) * speed, y: Math.cos(draw.angle) * speed };
};

/** The same hole under other conditions, for trying out a time or weather; the wind keeps its direction but takes the weather's strength. */
export const withSky = (h: Hole, sky: Conditions): Hole => ({ ...h, sky, wind: windOf(h.windDraw, sky) });

/** A practice ball's spot: 8 to 50 yd off the green for a chip, or 3 to 70 ft from the pin for a putt (long ones most often), where it fits. */
export function practiceSpot(h: Hole, kind: "chip" | "putt", random: () => number): Point {
  const approach = heading(h.pin, pointAlong(h, h.length - 40));
  const band = random();
  let want = kind === "chip" ? 8 + random() * 42 : (band < 0.25 ? 3 + random() * 5 : band < 0.6 ? 8 + random() * 14 : 22 + random() * 48) / 3;
  for (let k = 0; k < 400; k++) {
    // A long putt that never fits on the green shrinks a little every 40 tries.
    if (k && k % 40 === 0) want *= 0.85;
    const a = kind === "putt" ? random() * Math.PI * 2 : approach + (random() - 0.5) * 2.4;
    const d = want * (0.9 + random() * 0.2);
    const p = { x: h.pin.x + Math.sin(a) * d, y: h.pin.y + Math.cos(a) * d };
    const s = surfaceAt(h, p.x, p.y);
    if (kind === "putt" ? s === Surface.Green : s === Surface.Rough || s === Surface.Fairway || s === Surface.Fringe || s === Surface.Sand) return p;
  }
  return pointAlong(h, h.length - 25);
}
