import { clamp } from "@/components/misc/winter/paint";
import { Surface, dist, heading, nearest, surfaceAt, toward, treeReach, underTree, type Hole, type Point, type SurfaceId, type Tree } from "./course";
import { effectsOf } from "./sky";

// Clubs and the ball's path: a carry through the air, then a bounce and a roll that each surface slows differently.

export type Club = { name: string; short: string; carry: number; apex: number; roll: number };

export const CLUBS: Club[] = [
  { name: "Driver", short: "1W", carry: 230, apex: 26, roll: 24 },
  { name: "3 wood", short: "3W", carry: 210, apex: 26, roll: 18 },
  { name: "4 iron", short: "4I", carry: 185, apex: 26, roll: 12 },
  { name: "6 iron", short: "6I", carry: 160, apex: 28, roll: 9 },
  { name: "8 iron", short: "8I", carry: 138, apex: 31, roll: 6 },
  { name: "Wedge", short: "PW", carry: 112, apex: 32, roll: 4 },
  { name: "Sand wedge", short: "SW", carry: 80, apex: 30, roll: 2 },
  { name: "Putter", short: "PT", carry: 0, apex: 0, roll: 0 },
];
export const PUTTER = CLUBS.length - 1;
const SAND_WEDGE = PUTTER - 1;
const WEDGE = PUTTER - 2;

/** How high a club flies for how far it goes, as a word for the screen. */
export function arcOf(club: Club): "LOW" | "MID" | "HIGH" {
  const ratio = club.apex / club.carry;
  return ratio < 0.13 ? "LOW" : ratio < 0.2 ? "MID" : "HIGH";
}

export type Ball = Point & { lie: SurfaceId };
export type Sample = Point & { z: number };

/** A struck ball's path, one sample per frame at SAMPLE_HZ, where it comes to rest, and what happened; `tree` is the sample where it hit one. */
export type Shot = { samples: Sample[]; landedAt: number; rest: Point; lie: SurfaceId; penalty: boolean; holed: boolean; tree: number | null };

export const SAMPLE_HZ = 30;
const CUP = 0.16;
/** A ball with more roll left than this, in yards, runs over the cup. */
const DROP_SPEED = 2.5;

const LIE_CARRY: Record<SurfaceId, number> = {
  [Surface.Trees]: 0.6,
  [Surface.Rough]: 0.85,
  [Surface.Fairway]: 1,
  [Surface.Tee]: 1,
  [Surface.Fringe]: 0.97,
  [Surface.Green]: 0.95,
  [Surface.Sand]: 0.65,
  [Surface.Water]: 1,
};
const ROLL_ON_LANDING: Record<SurfaceId, number> = {
  [Surface.Trees]: 0.15,
  [Surface.Rough]: 0.3,
  [Surface.Fairway]: 1,
  [Surface.Tee]: 1,
  [Surface.Fringe]: 0.7,
  [Surface.Green]: 0.75,
  [Surface.Sand]: 0,
  [Surface.Water]: 0,
};
/** Yards of roll used up per yard travelled. */
const FRICTION: Record<SurfaceId, number> = {
  [Surface.Trees]: 6,
  [Surface.Rough]: 4,
  [Surface.Fairway]: 1,
  [Surface.Tee]: 1,
  [Surface.Fringe]: 1.8,
  [Surface.Green]: 1,
  [Surface.Sand]: Infinity,
  [Surface.Water]: Infinity,
};

/** A full putt rolls one of these distances in yards (15, 30, 60 or 120 feet), whichever is the shortest that reaches past the hole. */
const PUTT_REACH = [5, 10, 20, 40];

/** How far a full putt rolls on the green from this far away: a fixed step, slowed by the day, so the swing a putt needs changes from putt to putt. */
function puttReach(hole: Hole, distance: number): number {
  const pace = effectsOf(hole.sky).putt;
  return pace * (PUTT_REACH.find((reach) => reach * pace >= distance * 1.15 + 0.5) ?? PUTT_REACH[PUTT_REACH.length - 1]);
}

/** Near the pin a wedge swings to one of these carries in yards instead of its full one, so a short chip uses the whole meter. */
const CHIP_REACH = [20, 35, 50];

/** The share of a swing's carry that the lie and the day allow. */
const carryShare = (hole: Hole, ball: Ball, clubIndex: number) =>
  (ball.lie === Surface.Sand && clubIndex === SAND_WEDGE ? 0.95 : LIE_CARRY[ball.lie]) * effectsOf(hole.sky).carry;

/** How far a full swing of this club carries from here before the lie: the club's carry, or a chip's step when a wedge is near the pin. */
function swingCarry(hole: Hole, ball: Ball, clubIndex: number): number {
  const full = CLUBS[clubIndex].carry;
  if (clubIndex < WEDGE) return full;
  const need = dist(ball, hole.pin) * 1.15 + 2;
  return CHIP_REACH.find((reach) => reach < full && reach * carryShare(hole, ball, clubIndex) >= need) ?? full;
}

/** True when this swing is a chip: a wedge near the pin, swinging short of its full carry. */
export const isChip = (hole: Hole, ball: Ball, clubIndex: number) => clubIndex !== PUTTER && swingCarry(hole, ball, clubIndex) < CLUBS[clubIndex].carry;

type Roll = { pts: Point[]; stop: SurfaceId; holed: boolean; wet: Point | null };

function roll(hole: Hole, from: Point, angle: number, budget: number, step: number): Roll {
  const d = toward(angle);
  const pts: Point[] = [from];
  let p = from;
  let left = budget;
  let stop = surfaceAt(hole, p.x, p.y);
  while (left > 0) {
    const next = { x: p.x + d.x * step, y: p.y + d.y * step };
    const s = surfaceAt(hole, next.x, next.y);
    if (s === Surface.Water) return { pts, stop, holed: false, wet: next };
    pts.push(next);
    p = next;
    stop = s;
    if (s === Surface.Sand) break;
    left -= step * FRICTION[s];
    if (dist(p, hole.pin) < CUP && left < DROP_SPEED) {
      pts.push(hole.pin);
      return { pts, stop, holed: true, wet: null };
    }
  }
  return { pts, stop, holed: false, wet: null };
}

/** The point `s` yards along a path of points. */
function along(pts: Point[], s: number): Point {
  for (let i = 1; i < pts.length; i++) {
    const seg = dist(pts[i - 1], pts[i]);
    if (s <= seg || i === pts.length - 1) {
      const t = seg ? clamp(s / seg, 0, 1) : 1;
      return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t };
    }
    s -= seg;
  }
  return pts[pts.length - 1];
}

const pathLength = (pts: Point[]) => pts.reduce((sum, p, i) => (i ? sum + dist(pts[i - 1], p) : 0), 0);

/** Samples a roll that slows to a stop, with one small hop at the start. */
function rollSamples(r: Roll, hop: number, putt: boolean): Sample[] {
  const length = pathLength(r.pts);
  const time = putt ? Math.min(4.5, 0.5 + length / 6) : 0.35 + length / 14;
  const n = Math.max(1, Math.round(time * SAMPLE_HZ));
  const samples: Sample[] = [];
  for (let k = 1; k <= n; k++) {
    const t = k / n;
    const p = along(r.pts, length * (1 - (1 - t) ** 2));
    samples.push({ ...p, z: t < 0.3 ? hop * Math.sin((Math.PI * t) / 0.3) : 0 });
  }
  if (r.holed) samples.push({ ...samples[samples.length - 1], z: -0.1 });
  return samples;
}

/** Where a ball that went into water is dropped: back toward where it came from, on dry ground. */
function drop(hole: Hole, from: Point, wet: Point): Point {
  const d = toward(heading(wet, from));
  let p = wet;
  for (let k = 0; k < 400 && surfaceAt(hole, p.x, p.y) === Surface.Water; k++) p = { x: p.x + d.x * 0.5, y: p.y + d.y * 0.5 };
  return { x: p.x + d.x * 2, y: p.y + d.y * 2 };
}

function wetShot(hole: Hole, samples: Sample[], landedAt: number, from: Point, wet: Point, tree: number | null = null): Shot {
  const rest = drop(hole, from, wet);
  return { samples, landedAt, rest, lie: surfaceAt(hole, rest.x, rest.y), penalty: true, holed: false, tree };
}

type TreeHit = { index: number; at: Sample; tree: Tree };

/** Where a path through the air first runs into a tree, with every tree `margin` yards wider: the sample after the contact, and the contact point. */
function hitTree(hole: Hole, samples: Sample[], margin = 0): TreeHit | null {
  const xs = samples.map((p) => p.x);
  const ys = samples.map((p) => p.y);
  const pad = 5 + margin;
  const [x0, x1, y0, y1] = [Math.min(...xs) - pad, Math.max(...xs) + pad, Math.min(...ys) - pad, Math.max(...ys) + pad];
  const near = hole.trees.filter((t) => t.x > x0 && t.x < x1 && t.y > y0 && t.y < y1 && !underTree(t, samples[0]));
  if (!near.length) return null;
  for (let k = 1; k < samples.length; k++) {
    const a = samples[k - 1];
    const b = samples[k];
    const steps = Math.max(1, Math.ceil(dist(a, b) / 0.5));
    for (let j = 1; j <= steps; j++) {
      const u = j / steps;
      const p = { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u };
      for (const t of near) {
        if (Math.abs(p.x - t.x) > pad || Math.abs(p.y - t.y) > pad) continue;
        const reach = treeReach(t, p.z);
        if (reach && dist(p, t) < reach + margin) return { index: k, at: p, tree: t };
      }
    }
  }
  return null;
}

/** Steady numbers from 0 to 1 for a tree hit, so the same shot always comes out of the tree the same way. */
const scatter = (hit: TreeHit, k: number) => {
  const v = Math.sin(hit.tree.seed * 0.0013 + hit.at.x * 12.9898 + hit.at.y * 78.233 + k * 37.719) * 43758.5453;
  return v - Math.floor(v);
};

/** Yards a second squared: slower than free fall, since the branches hold the ball back. */
const DROP_PULL = 9;

/** A ball that hits a tree drops out of it, mostly knocked back or aside a few yards, sometimes on past it, and barely rolls. */
function offTree(hole: Hole, from: Point, samples: Sample[], hit: TreeHit): Shot {
  const flown = [...samples.slice(0, hit.index), hit.at];
  const before = samples[hit.index - 1];
  const back = scatter(hit, 1) < 0.7;
  const angle = heading(before, hit.at) + (back ? Math.PI : 0) + (scatter(hit, 2) - 0.5) * 2.2;
  const d = toward(angle);
  const kick = back ? 1 + scatter(hit, 3) * 4 : 2 + scatter(hit, 3) * 6;
  const n = Math.max(2, Math.round(Math.sqrt((2 * hit.at.z) / DROP_PULL) * SAMPLE_HZ));
  for (let k = 1; k <= n; k++) {
    const u = k / n;
    const s = kick * (1 - (1 - u) ** 2);
    flown.push({ x: hit.at.x + d.x * s, y: hit.at.y + d.y * s, z: hit.at.z * (1 - u * u) });
  }
  const landedAt = flown.length - 1;
  const land = flown[landedAt];
  const landing = surfaceAt(hole, land.x, land.y);
  if (landing === Surface.Water) return wetShot(hole, flown, landedAt, from, land, hit.index);
  const r = roll(hole, land, angle, (1 + scatter(hit, 4) * 2) * ROLL_ON_LANDING[landing] * effectsOf(hole.sky).roll, 0.1);
  flown.push(...rollSamples(r, 0, false));
  if (r.wet) return wetShot(hole, flown, landedAt, from, r.wet, hit.index);
  return { samples: flown, landedAt, rest: r.pts[r.pts.length - 1], lie: r.stop, penalty: false, holed: r.holed, tree: hit.index };
}

/** Where a swing of this power carries (a putt: rolls) with no wind or miss; the marks, aim line and map all use it, so they match. */
export function plannedCarry(hole: Hole, ball: Ball, clubIndex: number, power: number): number {
  if (clubIndex === PUTTER) return puttReach(hole, dist(ball, hole.pin)) * power;
  return swingCarry(hole, ball, clubIndex) * Math.min(power, 1.1) * carryShare(hole, ball, clubIndex);
}

/** A chip is a shorter swing of the same club, so its height, roll and curve all shrink with it. */
const swingShare = (hole: Hole, ball: Ball, clubIndex: number) => swingCarry(hole, ball, clubIndex) / CLUBS[clubIndex].carry;

const SPIN = 1.2;
const SPIN_NORM = 1 - Math.exp(-SPIN);

/** The ball through the air, one sample per frame: it slows as it goes, and `bend` and `drift` push it sideways more and more. */
function flight(ball: Point, aim: number, carry: number, apex: number, bend: number, drift: number): Sample[] {
  const dir = toward(aim);
  const right = { x: dir.y, y: -dir.x };
  const n = Math.max(2, Math.round((1.3 + carry / 100) * SAMPLE_HZ));
  const samples: Sample[] = [];
  for (let k = 0; k <= n; k++) {
    const u = k / n;
    const s = (carry * (1 - Math.exp(-SPIN * u))) / SPIN_NORM;
    const side = bend * u * u + drift * u ** 1.5;
    samples.push({ x: ball.x + dir.x * s + right.x * side, y: ball.y + dir.y * s + right.y * side, z: apex * Math.sin(Math.PI * u ** 0.8) });
  }
  return samples;
}

/** From under the trees every swing is a punch: a low shot that stays under the branches, so only a trunk can stop it. */
const PUNCH_APEX = 1.2;
export const isPunch = (ball: Ball, clubIndex: number) => clubIndex !== PUTTER && ball.lie === Surface.Trees;

const apexOf = (ball: Ball, club: Club, strength: number, share: number) =>
  ball.lie === Surface.Trees ? PUNCH_APEX : club.apex * share * (0.45 + 0.55 * Math.min(1, strength));

/** A full, pure, windless swing's arc, cut at a tree hit (the putter has none); `margin` widens every tree, to pick a line with room to spare. */
export function previewFlight(hole: Hole, ball: Ball, aim: number, clubIndex: number, margin = 0): { samples: Sample[]; tree: boolean } | null {
  if (clubIndex === PUTTER) return null;
  const samples = flight(ball, aim, plannedCarry(hole, ball, clubIndex, 1), apexOf(ball, CLUBS[clubIndex], 1, swingShare(hole, ball, clubIndex)), 0, 0);
  const hit = hitTree(hole, samples, margin);
  return hit ? { samples: [...samples.slice(0, hit.index), hit.at], tree: true } : { samples, tree: false };
}

/** How much a miss curves the ball: a small miss only a little, a big one a lot. */
const curveOf = (miss: number) => Math.sign(miss) * Math.abs(miss) ** 1.6;

/** Hits the ball: `power` 0 to 1.1 (past 1 is an overswing), `accuracy` -1 to 1 (0 is pure, below hooks left, above slices right). */
export function strike(hole: Hole, ball: Ball, aim: number, clubIndex: number, power: number, accuracy: number): Shot {
  if (clubIndex === PUTTER) {
    const r = roll(hole, ball, aim + curveOf(accuracy) * 0.05, plannedCarry(hole, ball, PUTTER, power), 0.05);
    const samples = [{ ...ball, z: 0 }, ...rollSamples(r, 0, true)];
    if (r.wet) return wetShot(hole, samples, 0, ball, r.wet);
    const rest = r.pts[r.pts.length - 1];
    return { samples, landedAt: 0, rest, lie: r.stop, penalty: false, holed: r.holed, tree: null };
  }

  const club = CLUBS[clubIndex];
  const dir = toward(aim);
  const right = { x: dir.y, y: -dir.x };
  const windAlong = hole.wind.x * dir.x + hole.wind.y * dir.y;
  const windCross = hole.wind.x * right.x + hole.wind.y * right.y;
  const strength = Math.min(power, 1.1);
  const shaky = ball.lie === Surface.Rough ? 1.3 : ball.lie === Surface.Trees ? 1.8 : 1;
  const miss = clamp(accuracy * shaky + Math.max(0, power - 1) * 4 * (accuracy < 0 ? -1 : 1), -1.6, 1.6);
  const share = swingShare(hole, ball, clubIndex);
  const carry = plannedCarry(hole, ball, clubIndex, power) * (1 + windAlong * 0.008);
  const bend = curveOf(miss) * club.carry * share * 0.12;
  const drift = (windCross * carry) / 160;
  const apex = apexOf(ball, club, strength, share);
  const samples = flight(ball, aim, carry, apex, bend, drift);
  const hit = hitTree(hole, samples);
  if (hit) return offTree(hole, ball, samples, hit);
  const n = samples.length - 1;
  const land = samples[n];
  const landing = surfaceAt(hole, land.x, land.y);
  if (landing === Surface.Water) return wetShot(hole, samples, n, ball, land);

  const forward = (carry * SPIN * Math.exp(-SPIN)) / SPIN_NORM;
  const sideways = 2 * bend + 1.5 * drift;
  const travel = Math.atan2(dir.x * forward + right.x * sideways, dir.y * forward + right.y * sideways);
  const soft = effectsOf(hole.sky).roll;
  const budget = Math.max(0, club.roll * share * Math.min(1, strength) * ROLL_ON_LANDING[landing] * soft * (1 + windAlong * 0.01));
  const r = roll(hole, land, travel, budget, 0.1);
  samples.push(...rollSamples(r, ROLL_ON_LANDING[landing] ? Math.min(1.5, apex * 0.05) * soft : 0, false));
  if (r.wet) return wetShot(hole, samples, n, ball, r.wet);
  return { samples, landedAt: n, rest: r.pts[r.pts.length - 1], lie: r.stop, penalty: false, holed: r.holed, tree: null };
}

/** The shortest club that reaches the pin, or the putter on the green. */
export function suggestClub(hole: Hole, ball: Ball): number {
  const d = dist(ball, hole.pin);
  if (ball.lie === Surface.Green || (ball.lie === Surface.Fringe && d < 12)) return PUTTER;
  const soft = effectsOf(hole.sky).roll;
  for (let i = PUTTER - 1; i >= 0; i--) if (plannedCarry(hole, ball, i, 1) + CLUBS[i].roll * 0.5 * soft >= d) return i;
  return ball.lie === Surface.Tee ? 0 : 1;
}

/** At the pin when the club reaches it, else the hole's middle one shot ahead or nearer, so a full swing misses the trees; failing that, the nearest clear line. */
export function suggestAim(hole: Hole, ball: Ball, clubIndex: number): number {
  if (clubIndex === PUTTER) return heading(ball, hole.pin);
  const reach = plannedCarry(hole, ball, clubIndex, 1) + CLUBS[clubIndex].roll * 0.6 * effectsOf(hole.sky).roll;
  const here = nearest(hole, ball.x, ball.y).along;
  const ahead = hole.path.filter((p, i) => hole.along[i] > here && hole.along[i] <= hole.length);
  const end = ahead.findIndex((p) => dist(p, ball) >= reach);
  const atPin = reach >= dist(ball, hole.pin) - 15 || !ahead.length;
  const lines = (atPin ? [hole.pin] : (end < 0 ? ahead : ahead.slice(0, end + 1)).reverse()).map((p) => heading(ball, p));
  // Aiming at the pin, only a tree short of it counts, since past it how far the ball goes is the player's call.
  const clear = (aim: number) => {
    const f = previewFlight(hole, ball, aim, clubIndex, 2);
    return !f?.tree || (atPin && dist(ball, f.samples[f.samples.length - 1]) > dist(ball, hole.pin) + 10);
  };
  const open = lines.find(clear);
  if (open !== undefined) return open;
  for (let k = 1; k <= 20; k++) for (const side of [1, -1]) if (clear(lines[0] + side * k * 0.03)) return lines[0] + side * k * 0.03;
  return lines[0];
}
