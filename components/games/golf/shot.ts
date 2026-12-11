import { clamp } from "@/components/misc/winter/paint";
import { Surface, dist, heading, heightAt, isHazard, nearest, reliefAt, slopeAt, surfaceAt, toward, treeReach, underTree, type Hole, type Point, type SurfaceId, type Tree } from "./course";
import { OVER, QUARTERS } from "./meter";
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

/** A struck ball's path, one sample per frame at SAMPLE_HZ (`z` is its height above the ground under it), where it comes to rest, and what happened; `penalty` is the hazard it went into, and `tree` the sample where it hit one. */
export type Shot = { samples: Sample[]; landedAt: number; rest: Point; lie: SurfaceId; penalty: SurfaceId | null; holed: boolean; tree: number | null };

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
  [Surface.Desert]: 0.9,
  [Surface.Deep]: 0.7,
  [Surface.Rock]: 0.8,
  [Surface.Chasm]: 1,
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
  [Surface.Desert]: 0,
  [Surface.Deep]: 0.1,
  [Surface.Rock]: 1.2,
  [Surface.Chasm]: 0,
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
  [Surface.Desert]: Infinity,
  [Surface.Deep]: 8,
  [Surface.Rock]: 2,
  [Surface.Chasm]: Infinity,
};
/** Rock kicks a landing ball up this many times higher than grass does. */
const ROCK_KICK = 2.5;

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

/** The slope that pulls as hard as a green's friction holds, in yards of rise per yard: on a green, a ball stops only where the ground is gentler than this. */
const HOLD = 0.1;

/** A roll's points and the time at each one; time is in the roll's own units, since the samples set how fast it plays. */
type Roll = { pts: Point[]; times: number[]; stop: SurfaceId; holed: boolean; wet: Point | null };

/** Rolls the ball from `from` along `angle`, fast enough to go `budget` yards on a flat green: each surface's friction slows it, slopes pull it downhill, and each step moves it about `step` yards. */
function roll(hole: Hole, from: Point, angle: number, budget: number, step: number): Roll {
  const d = toward(angle);
  const start = Math.sqrt(2 * budget);
  const pts: Point[] = [from];
  const times = [0];
  let v = { x: d.x * start, y: d.y * start };
  let p = from;
  let t = 0;
  let stop = surfaceAt(hole, p.x, p.y);
  for (let k = 0; k < 20000; k++) {
    const grade = slopeAt(hole, p.x, p.y);
    const pull = { x: -grade.x / HOLD, y: -grade.y / HOLD };
    const friction = FRICTION[stop];
    const speed = Math.hypot(v.x, v.y);
    if (speed < 1e-3 && Math.hypot(pull.x, pull.y) <= friction) break;
    const dt = step / Math.max(speed, 0.5);
    const free = { x: v.x + pull.x * dt, y: v.y + pull.y * dt };
    const left = Math.hypot(free.x, free.y);
    const keep = left > friction * dt ? 1 - (friction * dt) / left : 0;
    const after = { x: free.x * keep, y: free.y * keep };
    const next = { x: p.x + (v.x + after.x) * 0.5 * dt, y: p.y + (v.y + after.y) * 0.5 * dt };
    const s = surfaceAt(hole, next.x, next.y);
    if (isHazard(s)) return { pts, times, stop, holed: false, wet: next };
    t += dt;
    pts.push(next);
    times.push(t);
    p = next;
    v = after;
    stop = s;
    if (s === Surface.Sand || s === Surface.Desert) break;
    // The speed left, as yards of roll on a flat green.
    if (dist(p, hole.pin) < CUP && (v.x * v.x + v.y * v.y) / 2 < DROP_SPEED) {
      pts.push(hole.pin);
      times.push(t + step);
      return { pts, times, stop, holed: true, wet: null };
    }
  }
  return { pts, times, stop, holed: false, wet: null };
}

const pathLength = (pts: Point[]) => pts.reduce((sum, p, i) => (i ? sum + dist(pts[i - 1], p) : 0), 0);

/** Samples a roll as it slows to a stop, with one small hop at the start; its playing time follows its length. */
function rollSamples(r: Roll, hop: number, putt: boolean): Sample[] {
  const length = pathLength(r.pts);
  const time = putt ? Math.min(4.5, 0.5 + length / 6) : 0.35 + length / 14;
  const n = Math.max(1, Math.round(time * SAMPLE_HZ));
  const total = r.times[r.times.length - 1];
  const samples: Sample[] = [];
  let i = 1;
  for (let k = 1; k <= n; k++) {
    const t = k / n;
    const at = total * t;
    while (i < r.pts.length - 1 && r.times[i] < at) i++;
    const a = r.pts[Math.max(0, i - 1)];
    const b = r.pts[Math.min(i, r.pts.length - 1)];
    const span = r.times[Math.min(i, r.pts.length - 1)] - r.times[Math.max(0, i - 1)];
    const u = span > 0 ? clamp((at - r.times[i - 1]) / span, 0, 1) : 1;
    samples.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: t < 0.3 ? hop * Math.sin((Math.PI * t) / 0.3) : 0 });
  }
  if (r.holed) samples.push({ ...samples[samples.length - 1], z: -0.1 });
  return samples;
}

/** Where a ball that went into a hazard is dropped: back toward where it came from, on dry ground. */
function drop(hole: Hole, from: Point, wet: Point): Point {
  const d = toward(heading(wet, from));
  let p = wet;
  const steps = Math.ceil(dist(wet, from) / 0.5);
  for (let k = 0; k < steps && isHazard(surfaceAt(hole, p.x, p.y)); k++) p = { x: p.x + d.x * 0.5, y: p.y + d.y * 0.5 };
  const back = { x: p.x + d.x * 2, y: p.y + d.y * 2 };
  return isHazard(surfaceAt(hole, back.x, back.y)) ? from : back;
}

function wetShot(hole: Hole, samples: Sample[], landedAt: number, from: Point, wet: Point, tree: number | null = null): Shot {
  const rest = drop(hole, from, wet);
  return { samples, landedAt, rest, lie: surfaceAt(hole, rest.x, rest.y), penalty: surfaceAt(hole, wet.x, wet.y), holed: false, tree };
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
  // A tree's height counts from the ground at its trunk, which on a hill differs from the ground under the ball.
  const bases = near.map((t) => reliefAt(hole, t.x, t.y));
  for (let k = 1; k < samples.length; k++) {
    const a = samples[k - 1];
    const b = samples[k];
    const steps = Math.max(1, Math.ceil(dist(a, b) / 0.5));
    for (let j = 1; j <= steps; j++) {
      const u = j / steps;
      const p = { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u };
      for (const [i, t] of near.entries()) {
        if (Math.abs(p.x - t.x) > pad || Math.abs(p.y - t.y) > pad) continue;
        const reach = treeReach(t, p.z + reliefAt(hole, p.x, p.y) - bases[i]);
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
  if (isHazard(landing)) return wetShot(hole, flown, landedAt, from, land, hit.index);
  const r = roll(hole, land, angle, (1 + scatter(hit, 4) * 2) * ROLL_ON_LANDING[landing] * effectsOf(hole.sky).roll, 0.1);
  flown.push(...rollSamples(r, 0, false));
  if (r.wet) return wetShot(hole, flown, landedAt, from, r.wet, hit.index);
  return { samples: flown, landedAt, rest: r.pts[r.pts.length - 1], lie: r.stop, penalty: null, holed: r.holed, tree: hit.index };
}

/** Where a swing of this power carries (a putt: rolls) with no wind or miss; the marks, aim line and map all use it, so they match. */
export function plannedCarry(hole: Hole, ball: Ball, clubIndex: number, power: number): number {
  if (clubIndex === PUTTER) return puttReach(hole, dist(ball, hole.pin)) * power;
  return swingCarry(hole, ball, clubIndex) * Math.min(power, 1.1) * carryShare(hole, ball, clubIndex);
}

/** Where a pure, windless swing of this power along `aim` comes down, in yards from the ball: its carry on flat ground, shorter uphill and longer downhill (a putt: its roll). */
export function landingCarry(hole: Hole, ball: Ball, aim: number, clubIndex: number, power: number): number {
  const carry = plannedCarry(hole, ball, clubIndex, power);
  if (clubIndex === PUTTER || !hole.relief) return carry;
  const samples = flight(hole, ball, aim, carry, apexOf(ball, CLUBS[clubIndex], Math.min(power, 1.1), swingShare(hole, ball, clubIndex)), 0, 0);
  return dist(ball, samples[samples.length - 1]);
}

/** The quarter marks as the distance each one comes down along `aim`; the meter, the aim line and the map all number them 1 to 4. */
export const quarterCarries = (hole: Hole, ball: Ball, clubIndex: number, aim: number) => QUARTERS.map((power) => landingCarry(hole, ball, aim, clubIndex, power));

/** The farthest this club can send the ball along `aim`, which is as far as the view needs to show. */
export const shotReach = (hole: Hole, ball: Ball, clubIndex: number, aim: number) =>
  clubIndex === PUTTER ? plannedCarry(hole, ball, PUTTER, 1) * 1.5 : landingCarry(hole, ball, aim, clubIndex, OVER) + CLUBS[clubIndex].roll;

/** A chip is a shorter swing of the same club, so its height, roll and curve all shrink with it. */
const swingShare = (hole: Hole, ball: Ball, clubIndex: number) => swingCarry(hole, ball, clubIndex) / CLUBS[clubIndex].carry;

const SPIN = 1.2;
const SPIN_NORM = 1 - Math.exp(-SPIN);

/** How steeply a ball falls past its flat landing: the slope of its height against time as it comes down. */
const DESCENT = 0.8 * Math.PI;

/** The ball through the air, one sample per frame: it slows as it goes, `bend` and `drift` push it sideways more and more, and it lands where it comes down to the ground, which on a hill is short of its flat carry or past it. */
function flight(hole: Hole, ball: Ball, aim: number, carry: number, apex: number, bend: number, drift: number): Sample[] {
  const dir = toward(aim);
  const right = { x: dir.y, y: -dir.x };
  const n = Math.max(2, Math.round((1.3 + carry / 100) * SAMPLE_HZ));
  const start = reliefAt(hole, ball.x, ball.y);
  const samples: Sample[] = [];
  // A punch keeps low over the ground the whole way, uphill or down, so it stays under the branches.
  const hills = hole.relief !== null && ball.lie !== Surface.Trees;
  const last = hills ? 12 * n : n;
  for (let k = 0; k <= last; k++) {
    const u = k / n;
    const s = (carry * (1 - Math.exp(-SPIN * u))) / SPIN_NORM;
    const side = bend * u * u + drift * u ** 1.5;
    const x = ball.x + dir.x * s + right.x * side;
    const y = ball.y + dir.y * s + right.y * side;
    // Past its flat landing the ball keeps falling as steeply as it came down.
    const rise = u <= 1 ? apex * Math.sin(Math.PI * u ** 0.8) : -DESCENT * apex * (u - 1);
    const above = hills ? rise + start - reliefAt(hole, x, y) : rise;
    if (hills && k > 0 && (above <= 0 || k === last)) {
      const prev = samples[k - 1];
      const t = above < 0 ? prev.z / (prev.z - above) : 1;
      samples.push({ x: prev.x + (x - prev.x) * t, y: prev.y + (y - prev.y) * t, z: 0 });
      break;
    }
    samples.push({ x, y, z: above });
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
  const samples = flight(hole, ball, aim, plannedCarry(hole, ball, clubIndex, 1), apexOf(ball, CLUBS[clubIndex], 1, swingShare(hole, ball, clubIndex)), 0, 0);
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
    return { samples, landedAt: 0, rest, lie: r.stop, penalty: null, holed: r.holed, tree: null };
  }

  const club = CLUBS[clubIndex];
  const dir = toward(aim);
  const right = { x: dir.y, y: -dir.x };
  const windAlong = hole.wind.x * dir.x + hole.wind.y * dir.y;
  const windCross = hole.wind.x * right.x + hole.wind.y * right.y;
  const strength = Math.min(power, 1.1);
  const shaky = ball.lie === Surface.Rough ? 1.3 : ball.lie === Surface.Deep ? 1.6 : ball.lie === Surface.Trees ? 1.8 : 1;
  const miss = clamp(accuracy * shaky + Math.max(0, power - 1) * 4 * (accuracy < 0 ? -1 : 1), -1.6, 1.6);
  const share = swingShare(hole, ball, clubIndex);
  const carry = plannedCarry(hole, ball, clubIndex, power) * (1 + windAlong * 0.008);
  const bend = curveOf(miss) * club.carry * share * 0.12;
  const drift = (windCross * carry) / 160;
  const apex = apexOf(ball, club, strength, share);
  const samples = flight(hole, ball, aim, carry, apex, bend, drift);
  const hit = hitTree(hole, samples);
  if (hit) return offTree(hole, ball, samples, hit);
  const n = samples.length - 1;
  const land = samples[n];
  const landing = surfaceAt(hole, land.x, land.y);
  if (isHazard(landing)) return wetShot(hole, samples, n, ball, land);

  const forward = (carry * SPIN * Math.exp(-SPIN)) / SPIN_NORM;
  const sideways = 2 * bend + 1.5 * drift;
  const travel = Math.atan2(dir.x * forward + right.x * sideways, dir.y * forward + right.y * sideways);
  const soft = effectsOf(hole.sky).roll;
  const budget = Math.max(0, club.roll * share * Math.min(1, strength) * ROLL_ON_LANDING[landing] * soft * (1 + windAlong * 0.01));
  const r = roll(hole, land, travel, budget, 0.1);
  const hop = ROLL_ON_LANDING[landing] ? Math.min(1.5, apex * 0.05) * soft * (landing === Surface.Rock ? ROCK_KICK : 1) : 0;
  samples.push(...rollSamples(r, hop, false));
  if (r.wet) return wetShot(hole, samples, n, ball, r.wet);
  return { samples, landedAt: n, rest: r.pts[r.pts.length - 1], lie: r.stop, penalty: null, holed: r.holed, tree: null };
}

/** A driver's length in yards; an unplayable ball may be dropped within two of them. */
const CLUB_LENGTH = 1.25;
/** How far back along the line from the hole an unplayable ball's drop is looked for. */
const BACK_LINE = 150;
/** Lies a full swing can be played from: not in the woods, on rock, in a bunker or in a hazard. */
const CLEAR: ReadonlySet<SurfaceId> = new Set([Surface.Tee, Surface.Fairway, Surface.Rough, Surface.Fringe, Surface.Green, Surface.Desert, Surface.Deep]);

/** Lies a ball is stuck in: the game offers an unplayable ball from them, and never drops one back into them. */
export const STUCK: ReadonlySet<SurfaceId> = new Set([Surface.Trees, Surface.Rock]);

/** How an unplayable ball is played (Rule 19): dropped beside it, dropped back on the line from the hole through it, or played again from where the last stroke was. */
export type Drop = { ball: Ball; how: "beside" | "back" | "last"; back: number };

/** Where a ball stuck in the trees or on rock and declared unplayable is played from, for one penalty stroke: of the spots the rule allows, the clear lie nearest the hole, or null when none is clear. */
export function unplayable(hole: Hole, ball: Point, last: Ball): Drop | null {
  const toPin = dist(ball, hole.pin);
  const clear = (p: Point) => CLEAR.has(surfaceAt(hole, p.x, p.y)) && !hole.trees.some((t) => underTree(t, p));
  const spots: { p: Point; how: Drop["how"]; back: number }[] = [];
  const reach = 2 * CLUB_LENGTH;
  for (let dx = -reach; dx <= reach; dx += 0.5) {
    for (let dy = -reach; dy <= reach; dy += 0.5) {
      const p = { x: ball.x + dx, y: ball.y + dy };
      if (Math.hypot(dx, dy) <= reach && dist(p, hole.pin) >= toPin) spots.push({ p, how: "beside", back: 0 });
    }
  }
  const away = toward(heading(hole.pin, ball));
  for (let k = 1; k <= BACK_LINE; k++) spots.push({ p: { x: ball.x + away.x * k, y: ball.y + away.y * k }, how: "back", back: k });
  const options = spots.filter((s) => clear(s.p));
  if (!STUCK.has(last.lie)) options.push({ p: last, how: "last", back: 0 });
  const best = options.sort((a, b) => dist(a.p, hole.pin) - dist(b.p, hole.pin))[0];
  if (!best) return null;
  if (best.how === "last") return { ball: last, how: "last", back: 0 };
  return { ball: { ...best.p, lie: surfaceAt(hole, best.p.x, best.p.y) }, how: best.how, back: best.back };
}

/** The path of a pure putt along `aim`, struck to roll a foot past the pin on a flat green. */
export const puttLine = (hole: Hole, ball: Point, aim: number) => roll(hole, ball, aim, dist(ball, hole.pin) + 1 / 3, 0.05).pts;

/** How a putt straight at the pin plays, in yards: the rise to the pin, and how far the ball ends up beside it (right is positive). */
export function readGreen(hole: Hole, ball: Point): { rise: number; across: number } {
  const d = toward(heading(ball, hole.pin));
  const reach = dist(ball, hole.pin);
  const line = puttLine(hole, ball, heading(ball, hole.pin));
  // Beside the pin: where the ball passes the pin's distance, or where it stops short of it.
  const at = line.find((p) => (p.x - ball.x) * d.x + (p.y - ball.y) * d.y >= reach) ?? line[line.length - 1];
  return { rise: heightAt(hole, hole.pin.x, hole.pin.y) - heightAt(hole, ball.x, ball.y), across: (at.x - ball.x) * d.y - (at.y - ball.y) * d.x };
}

/** A green read in words, to the nearest half foot, such as "UPHILL 1 FT, BREAKS 2.5 FT LEFT TO RIGHT". */
export function readWords(read: { rise: number; across: number }): string {
  const feet = (yards: number) => String(Math.round(Math.abs(yards) * 6) / 2);
  const rise = Math.abs(read.rise) * 3 < 0.25 ? "LEVEL" : `${read.rise > 0 ? "UPHILL" : "DOWNHILL"} ${feet(read.rise)} FT`;
  const way = read.across > 0 ? "LEFT TO RIGHT" : "RIGHT TO LEFT";
  const breaks = Math.abs(read.across) * 3 < 0.25 ? "STRAIGHT" : `BREAKS ${feet(read.across)} FT ${way}`;
  return `${rise}, ${breaks}`;
}

/** The shortest club that reaches the pin, or the putter on the green. */
export function suggestClub(hole: Hole, ball: Ball): number {
  const d = dist(ball, hole.pin);
  if (ball.lie === Surface.Green || (ball.lie === Surface.Fringe && d < 12)) return PUTTER;
  const soft = effectsOf(hole.sky).roll;
  const aim = heading(ball, hole.pin);
  for (let i = PUTTER - 1; i >= 0; i--) if (landingCarry(hole, ball, aim, i, 1) + CLUBS[i].roll * 0.5 * soft >= d) return i;
  return ball.lie === Surface.Tee ? 0 : 1;
}

/** At the pin when the club reaches it, else the hole's middle one shot ahead or nearer, so a full swing misses the trees; failing that, the nearest clear line. */
export function suggestAim(hole: Hole, ball: Ball, clubIndex: number): number {
  if (clubIndex === PUTTER) return heading(ball, hole.pin);
  const reach = landingCarry(hole, ball, heading(ball, hole.pin), clubIndex, 1) + CLUBS[clubIndex].roll * 0.6 * effectsOf(hole.sky).roll;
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
