import { makeRng, type Rng } from "@/components/games/daily";
import { clamp, noise1, noise2 } from "@/components/misc/winter/paint";
import { RANGE_SKY, pickConditions, windSpeed, type Conditions } from "./sky";
import { RELIEF_STEP, RIVER, chasmCut, chasmShare, reliefGrade, reliefHeight, rockAt, type Chasm, type Relief } from "./relief";
import {
  CLIMBS,
  CLIMB_NAMES,
  COURSE_ODDS,
  FEATURES,
  FEATURE_ODDS,
  GROUND_ODDS,
  PARS,
  PAR_ODDS,
  SHAPE_ODDS,
  byWeight,
  climbSize,
  climbWeights,
  featureFits,
  featureWeight,
  greenWeights,
  shapesFor,
  type Climb,
  type Feature,
  type Par,
  type ShapeId,
} from "./odds";

// One hole of golf, in yards: x runs to the right of the tee and y down the hole, so the tee faces +y.

export const Surface = { Trees: 0, Rough: 1, Fairway: 2, Tee: 3, Fringe: 4, Green: 5, Sand: 6, Water: 7, Desert: 8, Deep: 9, Rock: 10, Chasm: 11 } as const;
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
  [Surface.Desert]: "Desert",
  [Surface.Deep]: "Deep grass",
  [Surface.Rock]: "Rock",
  [Surface.Chasm]: "Chasm",
};
/** A ball that comes to rest in one of these is dropped back on dry ground, with a penalty stroke. */
export const isHazard = (s: SurfaceId) => s === Surface.Water || s === Surface.Chasm;

/** The land a course is built on; each one changes the ground, the scenery and how the ball sits. */
export const TERRAINS = ["parkland", "desert", "lakes", "coastal", "mountains"] as const;
export type Terrain = (typeof TERRAINS)[number];
export const TERRAIN_NAMES: Record<Terrain, { name: string; about: string }> = {
  parkland: { name: "Parkland", about: "Fairway and rough, lined with pines." },
  desert: { name: "Desert", about: "Sand everywhere but the grass. A ball on the sand does not roll." },
  lakes: { name: "Lakes", about: "Water between islands of grass. Hop from island to island to an island green." },
  coastal: { name: "Coastal", about: "The ocean along one side, a beach, palms, and deep dune grass instead of woods." },
  mountains: { name: "Mountains", about: "Real hills: high tees, raised greens, terraces, chasms to carry, and lakes in the valleys." },
};
/** A course's terrain, and how hard it plays from 0 to 1. On most terrains 0 keeps the whole fairway, and 1 keeps only the tee and the green, with the terrain's own ground (rough, sand or water) between them; a lake course always keeps small islands. In the mountains it sets how big the climbs are and how often a chasm crosses the hole. */
export type Course = { terrain: Terrain; strength: number };
export const PARKLAND: Course = { terrain: "parkland", strength: 0 };
/** True when the fairway is islands; the mountains keep their whole fairway. */
export const islandsOn = (c: Course) => c.strength > 0 && c.terrain !== "mountains";
/** The three strengths a course can have, named for its terrain: how much fairway it keeps, or in the mountains how big the hills are. */
export const strengthChoices = (t: Terrain) =>
  (t === "mountains" ? ["Gentle hills", "Big climbs", "Chasms"] : ["Full fairway", "Islands", "Tee and green"]).map((label, k) => ({ value: String(k / 2), label }));

/** The day's course, the same for everyone. */
export function pickCourse(seed: string): Course {
  const rng = makeRng(`golf-course:${seed}`);
  const { terrain, strengths } = byWeight(COURSE_ODDS, (c) => c.weight, rng.next());
  return { terrain, strength: rng.pick(strengths) };
}

const RENAMED: Record<Terrain, Partial<Record<SurfaceId, string>>> = {
  parkland: {},
  desert: { [Surface.Trees]: "Scrub" },
  lakes: {},
  coastal: { [Surface.Desert]: "Beach" },
  mountains: {},
};
/** What a surface is called on this hole's terrain. */
export const surfaceName = (h: Hole, s: SurfaceId) => RENAMED[h.course.terrain][s] ?? SURFACE_NAMES[s];

export type Point = { x: number; y: number };
/** An ellipse turned to `angle` (radians from +y toward +x): `rx` across it, `ry` along it, its edge made uneven by `wobble`. */
export type Blob = Point & { rx: number; ry: number; angle: number; wobble: number };
export type Tree = Point & { height: number; seed: number; kind: "pine" | "cactus" | "palm" };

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

export const GREEN_SHAPES = ["tilted", "tiers", "ridge", "bowl", "crown", "double", "swale"] as const;
export type GreenShape = (typeof GREEN_SHAPES)[number];
export const GREEN_NAMES: Record<GreenShape, { name: string; about: string }> = {
  tilted: { name: "Tilted", about: "The whole green leans one way." },
  tiers: { name: "Two tiers", about: "A low level and a high level, with a ramp between them." },
  ridge: { name: "Ridge", about: "A spine across the green. A putt over it breaks one way, then the other." },
  bowl: { name: "Bowl", about: "A dip in the middle that gathers the ball." },
  crown: { name: "Crown", about: "A dome that sends the ball off toward the edges." },
  double: { name: "Double break", about: "A lean, plus a rise to one side." },
  swale: { name: "Swale", about: "A deep dip across the middle, as on a Biarritz green. A putt over it runs down and climbs back up." },
};
/** A green's rises and dips, a few feet high, which make putts break; `low` and `high` are the lowest and highest ground on the green and fringe. */
export type Contour = { shape: GreenShape; parts: ContourPart[]; low: number; high: number };

/** A winding band of water along `pts`, `half` yards from its middle to each bank. */
export type Stream = { pts: Point[]; half: number; box: { x0: number; y0: number; x1: number; y1: number } };
/** The fairway grows `by` yards wider on each side (or narrower, below zero) within `len` yards of `at` along the hole, easing back over 30 yd. */
export type Bulge = { at: number; len: number; by: number };

export type Hole = {
  seed: string;
  par: Par;
  /** The hole's terrain, shape and hazards in words, such as "DESERT, SHARP DOGLEG LEFT, CREEK"; a parkland hole leaves out its terrain. */
  style: string;
  course: Course;
  /** What the hole is built around, besides its shape; see `FEATURE_ODDS`. */
  feature: Feature;
  /** The day's time and weather; the weather sets how hard `wind` blows. */
  sky: Conditions;
  /** Yards along the middle of the hole, from the tee to the middle of the green. */
  length: number;
  tee: Point;
  pin: Point;
  green: Blob;
  /** The green's slopes; null is a flat green. */
  contour: Contour | null;
  /** True when water surrounds the green and its collar, but for any land bridge. */
  islandGreen: boolean;
  /** True when the green keeps a collar of rough that water never covers: an island, moat or peninsula green. */
  collar: boolean;
  /** The side the ocean is on, looking down the hole from the tee (1 is right), or 0 with no ocean. */
  sea: -1 | 0 | 1;
  /** A mountain hole's hills, banks and chasm; null on flat ground. */
  relief: Relief | null;
  bunkers: Blob[];
  ponds: Blob[];
  /** Rivers and creeks. */
  streams: Stream[];
  /** Ground that stays dry inside water: a moat green's bridge, or a peninsula's neck, played as fairway. */
  land: Blob[];
  /** Stands of trees inside the cut grass, such as the one that splits a fairway. */
  stands: Blob[];
  /** Miles per hour, in the hole's axes. */
  wind: Point;
  /** The day's wind before the weather sets its strength: a direction, and a roll from 0 to 1. */
  windDraw: { angle: number; roll: number };
  trees: Tree[];
  /** The middle line, every few yards, a little past both ends; `along` is each point's yards from the tee. */
  path: Point[];
  along: number[];
  /** Where along the hole the fairway runs, its half width and where that changes, or, on an island course, the islands of fairway. */
  fairway: { spans: Span[]; half: number; bulges: Bulge[]; islands: Blob[] };
  /** Offsets the noise, so every hole's edges differ. */
  shift: number;
  /** Path segments near each square of the course, for fast lookups. */
  buckets: Map<number, number[]>;
};

export type Span = { from: number; to: number };
export type Ground = { surface: SurfaceId; along: number; dist: number };

const STEP = 3;
const BUCKET = 24;
const REACH = 95;
const FRINGE = 2.2;
const TEE_HALF = 3.5;
/** Yards of rough around an island green's fringe, and around each island of fairway. */
const COLLAR = 4;
const RING = 7;

export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const heading = (a: Point, b: Point) => Math.atan2(b.x - a.x, b.y - a.y);
export const toward = (angle: number): Point => ({ x: Math.sin(angle), y: Math.cos(angle) });

const bucketKey = (bx: number, by: number) => (bx + 1000) * 4000 + by + 1000;

export function inBlob(b: Blob, x: number, y: number, grow = 0): boolean {
  const dx = x - b.x;
  const dy = y - b.y;
  // The wobble never pushes the edge past half again the larger radius.
  const far = (Math.max(b.rx, b.ry) + grow) * 1.5;
  if (dx > far || dx < -far || dy > far || dy < -far) return false;
  const s = Math.sin(b.angle);
  const c = Math.cos(b.angle);
  const u = (dx * c - dy * s) / (b.rx + grow);
  const v = (dx * s + dy * c) / (b.ry + grow);
  const edge = 1 + b.wobble * (noise2(x * 0.13 + b.x, y * 0.13 + b.y) - 0.5);
  return u * u + v * v < edge * edge;
}

/** How far the middle line is, how far along the hole that nearest point sits, and its side (1 is right, looking down the hole); far from the line the distance is Infinity. */
export function nearest(h: Hole, x: number, y: number): { dist: number; along: number; side: number } {
  const list = h.buckets.get(bucketKey(Math.floor(x / BUCKET), Math.floor(y / BUCKET)));
  if (!list) return { dist: Infinity, along: 0, side: 0 };
  let best = Infinity;
  let along = 0;
  let side = 0;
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
      side = (x - a.x) * ey - (y - a.y) * ex < 0 ? -1 : 1;
    }
  }
  return { dist: Math.sqrt(best), along, side };
}

/** How many yards wider the fairway is on each side here; `wider` counts only the places it grows. */
function bulgeAt(h: Hole, along: number, wider = false): number {
  let by = 0;
  for (const b of h.fairway.bulges) if (!wider || b.by > 0) by += b.by * smoothstep((b.len - Math.abs(along - b.at)) / 30 + 1);
  return by;
}

/** Half the fairway's width here, or of the fairway grown by `grow` yards all around. */
function fairwayHalf(h: Hole, along: number, x: number, y: number, grow = 0): number {
  const { half } = h.fairway;
  const span = h.fairway.spans.find((s) => along >= s.from - grow && along <= s.to + grow);
  if (!span) return 0;
  const ends = clamp(Math.min(along - span.from + grow, span.to + grow - along) / 14, 0, 1);
  const width = half * (0.82 + 0.36 * noise1(along * 0.015 + h.shift)) + 3 * (noise2(x * 0.08 + h.shift, y * 0.08) - 0.5);
  return Math.max(0, width + bulgeAt(h, along) + grow) * Math.sqrt(ends);
}

/** Half the width of the cut grass, fairway and rough together; trees grow beyond it. */
function corridor(h: Hole, along: number, x: number, y: number): number {
  return h.fairway.half + bulgeAt(h, along, true) + 15 + 10 * noise1(along * 0.02 + h.shift + 40) + 4 * (noise2(x * 0.06 + h.shift, y * 0.06 + 9) - 0.5);
}

/** Yards from the middle line to the water's edge on a coastal hole, and the beach's width inside it. */
const shoreAt = (h: Hole, along: number) => (h.fairway.half + bulgeAt(h, along, true)) * 1.15 + 4 + 16 * noise1(along * 0.012 + h.shift + 70);
const beachAt = (h: Hole, along: number) => 5 + 8 * noise1(along * 0.03 + h.shift + 20);

/** Far from the hole, the ocean covers the sea's side of the line from the tee to the green. */
function farSea(h: Hole, x: number, y: number): boolean {
  const ex = h.green.x - h.tee.x;
  const ey = h.green.y - h.tee.y;
  return ((x - h.tee.x) * ey - (y - h.tee.y) * ex < 0 ? -1 : 1) === h.sea;
}

/** The ground past the corridor of play: woods, or deep dune grass on a coastal hole. */
export const wildOf = (h: Hole): SurfaceId => (h.sea ? Surface.Deep : Surface.Trees);

/** True when (x, y) is in a stream's water; its banks waver by a yard or so. */
function inStream(s: Stream, x: number, y: number): boolean {
  const reach = s.half + 2;
  if (x < s.box.x0 - reach || x > s.box.x1 + reach || y < s.box.y0 - reach || y > s.box.y1 + reach) return false;
  const bank = s.half + 1.6 * (noise2(x * 0.11 + s.box.x0, y * 0.11) - 0.5);
  const limit = bank * bank;
  for (let i = 0; i < s.pts.length - 1; i++) {
    const a = s.pts[i];
    const b = s.pts[i + 1];
    if (Math.min(a.x, b.x) - reach > x || Math.max(a.x, b.x) + reach < x || Math.min(a.y, b.y) - reach > y || Math.max(a.y, b.y) + reach < y) continue;
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const t = clamp(((x - a.x) * ex + (y - a.y) * ey) / (ex * ex + ey * ey || 1), 0, 1);
    if ((a.x + ex * t - x) ** 2 + (a.y + ey * t - y) ** 2 < limit) return true;
  }
  return false;
}

export function groundAt(h: Hole, x: number, y: number): Ground {
  const near = nearest(h, x, y);
  const at = (surface: SurfaceId): Ground => ({ surface, along: near.along, dist: near.dist });
  if (inBlob(h.green, x, y)) return at(Surface.Green);
  for (const b of h.bunkers) if (inBlob(b, x, y)) return at(Surface.Sand);
  if (inBlob(h.green, x, y, FRINGE)) return at(Surface.Fringe);
  const desert = h.course.terrain === "desert";
  const lakes = h.course.terrain === "lakes";
  // On an island course the tee, every island and the green sit in a ring of rough, and the gaps between them are the terrain's hazard.
  const islandCourse = islandsOn(h.course);
  if ((h.collar || islandCourse) && inBlob(h.green, x, y, FRINGE + COLLAR)) return at(Surface.Rough);
  for (const l of h.land) if (inBlob(l, x, y)) return at(Surface.Fairway);
  // Water cuts through islands of fairway, which are placed without regard to it.
  for (const p of h.ponds) if (inBlob(p, x, y)) return at(Surface.Water);
  for (const s of h.streams) if (inStream(s, x, y)) return at(Surface.Water);
  const { islands } = h.fairway;
  for (const f of islands) if (inBlob(f, x, y)) return at(Surface.Fairway);
  if (islands.some((f) => inBlob(f, x, y, RING))) return at(Surface.Rough);
  const { relief } = h;
  const chasm = relief?.chasm ? chasmShare(relief.chasm, x, y) : Infinity;
  if (chasm < 1) return at(chasm < RIVER ? Surface.Water : Surface.Chasm);
  const wild = relief && rockAt(relief, x, y) ? Surface.Rock : wildOf(h);
  for (const s of h.stands) if (inBlob(s, x, y)) return at(wild);
  if (near.dist === Infinity) return at(h.sea && farSea(h, x, y) ? Surface.Water : wild);
  if (Math.abs(near.along) < 4 && near.dist < TEE_HALF) return at(Surface.Tee);
  if (near.dist < fairwayHalf(h, near.along, x, y)) {
    // Ground too steep for fairway, and the rim of a chasm, are rough.
    const rim = relief?.chasm ? chasm < 1 + RIM / relief.chasm.half : false;
    const grade = relief ? reliefGrade(relief, x, y) : null;
    const steep = rim || (grade !== null && Math.hypot(grade.x, grade.y) > STEEP);
    return at(steep ? Surface.Rough : Surface.Fairway);
  }
  if (lakes || islandCourse) {
    const teeIsland = near.along > -12 && near.along < 14 && near.dist < 10;
    if (teeIsland || near.dist < fairwayHalf(h, near.along, x, y, RING)) return at(Surface.Rough);
  }
  if (h.sea) {
    const out = near.side * h.sea * near.dist;
    const shore = shoreAt(h, near.along);
    if (out > shore) return at(Surface.Water);
    if (out > shore - beachAt(h, near.along)) return at(Surface.Desert);
  }
  if (lakes) return at(near.dist < corridor(h, near.along, x, y) + 20 ? Surface.Water : Surface.Trees);
  if (near.dist < corridor(h, near.along, x, y)) return at(desert ? Surface.Desert : islandCourse ? Surface.Deep : Surface.Rough);
  return at(wild);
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

/** A mountain hole's hills in yards; zero on flat ground. */
export const reliefAt = (h: Hole, x: number, y: number) => (h.relief ? reliefHeight(h.relief, x, y) : 0);

/** The ground's height in yards: a mountain hole's hills, plus a green's contour and the run-off around it. */
export const heightAt = (h: Hole, x: number, y: number) => reliefAt(h, x, y) + contourAt(h, x, y);

function contourAt(h: Hole, x: number, y: number): number {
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
  if (!h.contour && !h.relief) return { x: 0, y: 0 };
  const e = 0.1;
  return { x: (heightAt(h, x + e, y) - heightAt(h, x - e, y)) / (2 * e), y: (heightAt(h, x, y + e) - heightAt(h, x, y - e)) / (2 * e) };
}

/** A green's slopes for a shape; real greens lean 1 to 3 percent, and a tier rises about a foot. `uphill` fixes the direction the green rises toward. */
function makeParts(g: Blob, shape: GreenShape, rng: Rng, uphill?: number): ContourPart[] {
  const up = uphill ?? rng.next() * Math.PI * 2;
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
    swale: () => [lean(0.006), { kind: "ridge", at: off((rng.next() - 0.5) * 0.4, g.angle), angle: g.angle + Math.PI / 2, w: 3.5 + rng.next(), h: -(0.4 + rng.next() * 0.1) }],
  };
  return parts[shape]();
}

/** The same hole with a green of this shape, or flat; a hole and a shape always give the same slopes. */
export function withGreen(h: Hole, shape: GreenShape | null): Hole {
  if (!shape) return { ...h, contour: null };
  // A Redan's green rises toward its near end, so it falls away from the tee.
  const uphill = h.feature === "redan" ? h.green.angle + Math.PI : undefined;
  const contour: Contour = { shape, parts: makeParts(h.green, shape, makeRng(`green:${h.seed}:${shape}`), uphill), low: Infinity, high: -Infinity };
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

/** How far a tree's branches reach from its trunk at height `z`, in yards: a pine is a thin trunk, then a cone from a tenth of its height up; a cactus is a column with arms near its middle. */
export function treeReach(t: Tree, z: number): number {
  if (z < 0 || z >= t.height) return 0;
  if (t.kind === "cactus") return z > t.height * 0.3 && z < t.height * 0.75 ? 1.4 : 0.5;
  if (t.kind === "palm") return z > t.height * 0.8 ? 2.5 : 0.4;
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

/** A hole's shape: legs (length, turn in radians, + right), name, green bunkers, guard trees (yards from the tee, side), and the way it bends (0 for a straight hole). */
type Layout = { legs: Leg[]; shape: string; bunkers: number; guard: { at: number; side: -1 | 1 } | null; bend: -1 | 0 | 1; sharp?: boolean };

/** Builds each shape in `SHAPE_ODDS`. */
function layout(rng: Rng, id: ShapeId): Layout {
  const side: -1 | 1 = rng.next() < 0.5 ? -1 : 1;
  const way = side < 0 ? "LEFT" : "RIGHT";
  const wiggle = () => (rng.next() - 0.5) * 0.1;
  const greenside = 1 + rng.int(3);
  /** A curve of `count` equal legs turning `total` radians in all, after a straight first leg. */
  const sweep = (first: number, rest: number, total: number, count: number): Leg[] => [
    [first, wiggle()],
    ...Array.from({ length: count }, (): Leg => [rest / count, (side * total) / count]),
  ];
  const straight = (legs: Leg[], shape: string, bunkers = greenside): Layout => ({ legs, shape, bunkers, guard: null, bend: 0 });
  const bent = (legs: Leg[], shape: string, guard: number | null, sharp = false): Layout => ({ legs, shape: `${shape} ${way}`, bunkers: greenside, guard: guard === null ? null : { at: guard, side }, bend: side, sharp });
  switch (id) {
    case "short3":
      return straight([[115 + rng.int(30), (rng.next() - 0.5) * 0.25]], "SHORT", 3 + rng.int(2));
    case "mid3":
      return straight([[145 + rng.int(40), (rng.next() - 0.5) * 0.25]], "");
    case "long3":
      return straight([[185 + rng.int(40), (rng.next() - 0.5) * 0.25]], "LONG");
    case "straight":
      return straight([[350 + rng.int(70), wiggle()]], "STRAIGHT");
    case "dogleg":
      return bent([[220 + rng.int(45), wiggle()], [120 + rng.int(85), side * (0.2 + rng.next() * 0.3)]], "DOGLEG", null);
    case "sharp4": {
      const a = 205 + rng.int(35);
      return bent([[a, wiggle()], [125 + rng.int(60), side * (0.8 + rng.next() * 0.3)]], "SHARP DOGLEG", a, true);
    }
    case "boomerang": {
      const first = 90 + rng.int(30);
      const rest = 250 + rng.int(60);
      return bent(sweep(first, rest, 0.75 + rng.next() * 0.3, 6), "BOOMERANG", first + rest * 0.45);
    }
    case "short4":
      return straight([[285 + rng.int(40), side * rng.next() * 0.15]], "SHORT PAR 4", 3 + rng.int(2));
    case "double": {
      const t = side * (0.15 + rng.next() * 0.4);
      return { ...straight([[230 + rng.int(40), wiggle()], [150 + rng.int(40), t], [100 + rng.int(40), -t]], "DOUBLE DOGLEG"), bend: side };
    }
    case "sweeping": {
      const first = 150 + rng.int(40);
      const rest = 330 + rng.int(50);
      return bent(sweep(first, rest, 0.8 + rng.next() * 0.3, 7), "SWEEPING", first + rest * 0.4);
    }
    case "sharp5": {
      const a = 250 + rng.int(40);
      return bent([[a, wiggle()], [230 + rng.int(40), side * (0.75 + rng.next() * 0.3)]], "SHARP DOGLEG", a, true);
    }
    case "long5":
      return straight([[520 + rng.int(50), wiggle()]], "LONG AND STRAIGHT");
    case "drivable":
      return straight([[250 + rng.int(25), (rng.next() - 0.5) * 0.25]], "", 0);
  }
}

/** The hole's par, feature and shape for a seed; a feature asked for (and fit for the course) sets the par and shape to ones it can have, and a par asked for is kept when the feature allows it. */
function pickPlan(seed: string, course: Course, asked?: Feature, askedPar?: Par): { par: Par; feature: Feature; shape: ShapeId } {
  const rng = makeRng(`golf-plan:${seed}`);
  const parRoll = rng.next();
  const featureRoll = rng.next();
  const shapeRoll = rng.next();
  const forced = asked && featureFits(asked, course) ? asked : null;
  const allowed = forced ? PARS.filter((p) => FEATURE_ODDS[forced].pars[p]) : PARS;
  const pars = askedPar && allowed.includes(askedPar) ? [askedPar] : allowed;
  const par = byWeight(pars, (p) => PAR_ODDS[p], parRoll);
  const feature = forced ?? byWeight(FEATURES, (f) => featureWeight(f, par, course), featureRoll);
  const shape = byWeight(shapesFor(par, feature), (s) => SHAPE_ODDS[s].weight, shapeRoll);
  return { par, feature, shape };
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

/** The hole for a seed: the same seed always gives the same hole. `feature` asks for a hole built around that feature, when the course can have it; its par and shape then come from the ones that feature fits. */
export const generateHole = (seed: string, pick: { course?: Course; feature?: Feature; par?: Par } = {}) => build(seed, false, pick.course ?? pickCourse(seed), pick.feature, pick.par);

/** A practice range: one wide, straight, calm fairway with nothing in the way. */
export const generateRange = () => build("range", true, PARKLAND);

/** Islands of fairway in place of a whole one: at each landing (the drive, and the second shot on a par 5) a shorter island to one side and a longer one to the other, sometimes a lay-up island short of them, and one in front of the green, so the wind or the lie can favor either route. Each is long enough to hold a drive's roll. `strength` shrinks them, until only the tee and the green are left; a lake course always keeps them. */
function fairwayIslands(h: Hole, course: Course, rng: Rng): Blob[] {
  const lakes = course.terrain === "lakes";
  const size = lakes ? Math.max(0.3, 1 - course.strength) : 1 - course.strength;
  if (!islandsOn(course) || size < 0.05) return [];
  const scale = 0.55 + 0.45 * size;
  // Islands sit about 10 yd past where the ball lands, to hold its roll.
  const drive = (lakes ? 200 : 230) + 10;
  const stages = h.par === 3 ? [] : h.par === 4 ? [Math.min(drive, h.length - 130)] : [Math.min(drive, h.length - 300), Math.min(drive + 190, h.length - 110)];
  const islands: Blob[] = [];
  const add = (along: number, out: number, rx: number, ry: number) => {
    const at = pointAlong(h, along);
    const vary = () => (0.85 + 0.3 * rng.next()) * scale;
    islands.push({ x: at.x + Math.cos(at.angle) * out, y: at.y - Math.sin(at.angle) * out, rx: rx * vary(), ry: ry * vary(), angle: at.angle + (rng.next() - 0.5) * 0.5, wobble: 0.22 });
  };
  for (const stage of stages) {
    const first = rng.next() < 0.5 ? -1 : 1;
    for (const side of [first, -first]) add(stage + (side === first ? -22 : 22), side * (14 + rng.next() * 8), 20, 36);
    if (rng.next() < 0.5) add(stage - 85 - rng.next() * 15, (rng.next() - 0.5) * 10, 15, 24);
  }
  add(h.length - h.green.ry - 18, (rng.next() - 0.5) * 8, 16, 20);
  return islands;
}

/** The point `out` yards to the right of the middle line (left below zero), `along` yards from the tee, and the hole's direction there. */
function aside(h: Hole, along: number, out: number): Point & { angle: number } {
  const at = pointAlong(h, along);
  return { x: at.x + Math.cos(at.angle) * out, y: at.y - Math.sin(at.angle) * out, angle: at.angle };
}

/** A stream through (yards along the hole, yards to the right) points, smoothed into a curve. */
function makeStream(h: Hole, pts: [along: number, out: number][], half: number): Stream {
  const line = smooth(pts.map(([along, out]) => aside(h, along, out)));
  const xs = line.map((p) => p.x);
  const ys = line.map((p) => p.y);
  return { pts: line, half, box: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) } };
}

/** A bunker beside the green, `phi` radians around from the far side, `rb` yards across. */
function bunkerBeside(green: Blob, phi: number, rb: number): Blob {
  const reach = radiusToward(green, phi) + FRINGE + rb * 0.7;
  const a = green.angle + phi;
  return { x: green.x + Math.sin(a) * reach, y: green.y + Math.cos(a) * reach, rx: rb * 1.7, ry: rb, angle: a, wobble: 0.35 };
}

/** Yards from the tee to where the hole turns most, between `lo` and `hi`. */
function sharpestTurn(h: Hole, lo: number, hi: number): number {
  let best = lo;
  let most = -1;
  for (let s = lo; s <= hi; s += 5) {
    const turn = Math.abs(Math.sin(pointAlong(h, s + 25).angle - pointAlong(h, s - 25).angle));
    if (turn > most) [best, most] = [s, turn];
  }
  return best;
}

/** Builds a feature's water, sand, trees or land onto a hole, and says it in words for the hole's style. A chasm, and the lone tree, are added elsewhere. `bend` is the side the hole turns toward, or 0. */
function shapeFeature(h: Hole, feature: Feature, bend: -1 | 0 | 1, rng: Rng): string {
  const { green, length } = h;
  const half = h.fairway.half;
  const front = length - green.ry - FRINGE;
  const side: -1 | 1 = bend || (rng.next() < 0.5 ? -1 : 1);
  const mountains = h.course.terrain === "mountains";
  switch (feature) {
    case "none":
    case "chasm":
    case "loneTree":
      return "";
    case "hogsBack":
      return "HOG'S BACK";
    case "alps":
      return "ALPS";
    case "creek": {
      const at = pointAlong(h, length - 70 - rng.next() * 60);
      h.ponds.push({ x: at.x, y: at.y, rx: half + 32, ry: 3 + rng.next() * 2, angle: at.angle, wobble: 0.25 });
      return "CREEK";
    }
    case "sidePond": {
      const rx = 10 + rng.next() * 8;
      const at = aside(h, 140 + rng.next() * Math.max(0, length - 300), (half + rx * 0.55) * side);
      h.ponds.push({ ...at, rx, ry: 24 + rng.next() * 18, wobble: 0.3 });
      return "POND";
    }
    case "pondFront": {
      if (h.par === 3) {
        const at = pointAlong(h, length - green.ry - 15 - rng.next() * 10);
        h.ponds.push({ ...at, rx: 30 + rng.next() * 12, ry: 7 + rng.next() * 4, wobble: 0.3 });
      } else {
        const ry = 9 + rng.next() * 6;
        const at = pointAlong(h, front - ry - 4 - rng.next() * 6);
        h.ponds.push({ ...at, rx: half + 14 + rng.next() * 10, ry, wobble: 0.3 });
      }
      return "WATER IN FRONT";
    }
    case "island":
      return h.course.terrain === "lakes" ? "" : "ISLAND GREEN";
    case "moat": {
      const width = 6 + rng.next() * 3;
      const out = FRINGE + COLLAR + width;
      h.ponds.push({ x: green.x, y: green.y, rx: green.rx + out, ry: green.ry + out, angle: green.angle, wobble: 0.12 });
      // One land bridge crosses the moat, at the front of the green or toward one side of it.
      const phi = Math.PI + (rng.next() - 0.5) * 1.4;
      const a = green.angle + phi;
      const r = radiusToward(green, phi) + FRINGE + COLLAR + width / 2;
      h.land.push({ x: green.x + Math.sin(a) * r, y: green.y + Math.cos(a) * r, rx: 3.5, ry: width / 2 + 4, angle: a, wobble: 0.1 });
      // The green's one bunker never blocks the bridge.
      h.bunkers = h.bunkers.filter((b) => Math.abs(Math.atan2(Math.sin(b.angle - a), Math.cos(b.angle - a))) > 1);
      return "MOAT GREEN";
    }
    case "peninsula": {
      // A lake off to one side of the green and past it covers the front corner on that side; a neck of land joins the green to the other side.
      const r = 40 + rng.next() * 12;
      const f = toward(green.angle);
      const right = { x: f.y, y: -f.x };
      h.ponds.push({ x: green.x + right.x * side * r * 0.55 + f.x * r * 0.2, y: green.y + right.y * side * r * 0.55 + f.y * r * 0.2, rx: r, ry: r * (0.9 + rng.next() * 0.2), angle: green.angle, wobble: 0.2 });
      const neck = green.rx + FRINGE + COLLAR + 8;
      h.land.push({ x: green.x - right.x * side * neck, y: green.y - right.y * side * neck, rx: 7, ry: 14, angle: green.angle + Math.PI / 2, wobble: 0.2 });
      h.bunkers.length = 0;
      h.bunkers.push(bunkerBeside(green, -side * (0.8 + rng.next() * 0.4), 3.5 + rng.next() * 2));
      return "PENINSULA GREEN";
    }
    case "cliff": {
      if (mountains) return "";
      // Open water from just past the tee to just short of the green.
      const from = 30;
      const to = front - 14;
      const at = pointAlong(h, (from + to) / 2);
      h.ponds.push({ ...at, rx: 42 + rng.next() * 16, ry: (to - from) / 2, wobble: 0.15 });
      return "ALL CARRY";
    }
    case "split": {
      // Lanes from left to right, with a stand of trees between each pair; on a par 4 the narrow lane is on the side the hole bends to.
      const three = h.par === 5;
      const narrow = 12 + rng.next() * 4;
      const lanes = three ? rng.shuffle([narrow, 18 + rng.next() * 4, 26 + rng.next() * 4]) : side > 0 ? [26 + rng.next() * 6, narrow] : [narrow, 26 + rng.next() * 6];
      const stand = 4 + rng.next() * 2;
      const at = Math.min(215 + rng.next() * 20, length - 150);
      const len = 30 + rng.next() * 10;
      const wide = lanes.reduce((sum, w) => sum + w, 0) + (lanes.length - 1) * stand * 2;
      let x = -wide / 2;
      lanes.forEach((w, i) => {
        x += w;
        if (i === lanes.length - 1) return;
        h.stands.push({ ...aside(h, at, x + stand), rx: stand, ry: len, wobble: 0.25 });
        x += stand * 2;
      });
      h.fairway.bulges.push({ at, len: len + 15, by: wide / 2 - half });
      // A bunker guards the green on the widest lane's side, so the narrow lane has the open look.
      const widest = lanes.indexOf(Math.max(...lanes));
      const toSide = widest === 0 ? -1 : widest === lanes.length - 1 ? 1 : 0;
      h.bunkers.push(bunkerBeside(green, toSide ? toSide * (2 + rng.next() * 0.4) : Math.PI, 4 + rng.next() * 1.5));
      return three ? "THREE ROUTES" : "SPLIT FAIRWAY";
    }
    case "diagonal": {
      if (mountains) return "";
      // Water across the drive's landing at an angle, farther from the tee on the inside of the bend.
      const at = aside(h, 165 + rng.next() * 25, side * half * 0.5);
      h.ponds.push({ ...at, rx: half + 38 + rng.next() * 10, ry: 11 + rng.next() * 5, angle: at.angle - side * (0.55 + rng.next() * 0.2), wobble: 0.25 });
      return "DIAGONAL CARRY";
    }
    case "hourglass": {
      const along = Math.min(215 + rng.next() * 25, length - 120);
      const neck = 6 + rng.next() * 1.5;
      const base = half * (0.82 + 0.36 * noise1(along * 0.015 + h.shift));
      h.fairway.bulges.push({ at: along, len: 10, by: neck - base });
      // The desert's sand and a lake's water close in on their own.
      if (h.course.terrain !== "desert" && h.course.terrain !== "lakes") {
        for (const s of [-1, 1]) {
          const rx = 4 + rng.next() * 2;
          h.bunkers.push({ ...aside(h, along, s * (neck + 2.5 + rx)), rx, ry: 10 + rng.next() * 4, wobble: 0.3 });
        }
      }
      return "HOURGLASS";
    }
    case "crossBunker": {
      const at = pointAlong(h, length - 95 - rng.next() * 20);
      h.bunkers.push({ ...at, rx: half + 10 + rng.next() * 6, ry: 6 + rng.next() * 2, wobble: 0.3 });
      return "CROSS BUNKER";
    }
    case "river": {
      // Down one side, away from any ocean, then across the front of the green and off the other side.
      const s = h.sea ? (-h.sea as -1 | 1) : side;
      const cross = front - 20 - rng.next() * 10;
      const out = half + 11 + rng.next() * 4;
      const pts: [number, number][] = [];
      for (let a = -15; a < cross - 45; a += 35) pts.push([a, s * (out + 8 * (noise1(a * 0.01 + h.shift + 30) - 0.5))]);
      pts.push([cross - 8, s * out * 0.8], [cross, 0], [cross + 6, -s * out * 0.8], [cross + 10, -s * (out + 40)], [cross + 12, -s * (out + 100)]);
      h.streams.push(makeStream(h, pts, 5 + rng.next() * 2));
      return "RIVER";
    }
    case "snake": {
      // Across for the drive, down one side, then back across for the approach.
      const a1 = Math.min(190 + rng.next() * 25, length - 150);
      const late = h.par === 5 ? length - 110 - rng.next() * 30 : front - 45 - rng.next() * 20;
      const a2 = clamp(late, a1 + (h.par === 5 ? 120 : 80), front - 25);
      const edge = half + 7;
      const pts: [number, number][] = [[a1 - 50, -side * (half + 50)], [a1 - 14, -side * edge], [a1 + 14, side * edge]];
      for (let a = a1 + 45; a < a2 - 35; a += 40) pts.push([a, side * (edge + 3)]);
      pts.push([a2 - 14, side * edge], [a2 + 14, -side * edge], [a2 + 50, -side * (half + 50)]);
      h.streams.push(makeStream(h, pts, 2.5 + rng.next()));
      return "WINDING CREEK";
    }
    case "redan": {
      // The green turns away to one side: a deep bunker guards its front on that side, and an apron of fairway short of its near end feeds the ball on.
      const turn = Math.sin(green.angle - pointAlong(h, length).angle) < 0 ? -1 : 1;
      h.bunkers.length = 0;
      h.bunkers.push(bunkerBeside(green, turn * (Math.PI / 2 - 0.35), 5 + rng.next() * 1.5));
      if (rng.next() < 0.5) h.bunkers.push(bunkerBeside(green, -turn * (Math.PI / 2 - 0.5), 3 + rng.next()));
      const f = toward(green.angle);
      const reach = green.ry + FRINGE + 6;
      h.land.push({ x: green.x - f.x * reach, y: green.y - f.y * reach, rx: 8, ry: 12, angle: green.angle, wobble: 0.2 });
      return "REDAN";
    }
    case "cape": {
      // A lake inside the bend, along the fairway's edge: the drive that cuts the corner carries some of it.
      const at = sharpestTurn(h, 120, Math.min(300, length - 80));
      const rx = 24 + rng.next() * 8;
      const ry = 50 + rng.next() * 20;
      // It moves out from the fairway's edge, and shortens if it must, until the middle line stays dry, so the way round never crosses water.
      const wet = (b: Blob) => h.path.some((p) => inBlob(b, p.x, p.y, half * 0.4));
      const place = (): Blob | null => {
        for (let long = ry; long >= 20; long -= 10)
          for (let out = half + 2 + rx * 0.9; out < half + 70; out += 3) {
            const b = { ...aside(h, at, side * out), rx, ry: long, wobble: 0.25 };
            if (!wet(b)) return b;
          }
        return null;
      };
      const pond = place();
      if (!pond) return "";
      h.ponds.push(pond);
      h.bunkers = h.bunkers.filter((b) => !inBlob(pond, b.x, b.y, Math.max(b.rx, b.ry)));
      return "CAPE";
    }
    case "drivable": {
      // A green behind a gate of two bunkers with water along one side, and a wide fairway to lay up to that narrows near the green.
      h.bunkers.length = 0;
      for (const s of [-1, 1]) h.bunkers.push(bunkerBeside(green, Math.PI + s * (0.55 + rng.next() * 0.2), 3.5 + rng.next() * 1.5));
      const narrow = 7;
      if (h.course.terrain !== "lakes") {
        const rx = 8 + rng.next() * 3;
        h.ponds.push({ ...aside(h, front - 8, side * (narrow + 2 + rx)), rx, ry: 18 + rng.next() * 8, wobble: 0.3 });
      }
      h.fairway.bulges.push({ at: 175, len: 25, by: 6 + rng.next() * 4 }, { at: front - 28, len: 12, by: narrow - half });
      return "DRIVABLE PAR 4";
    }
  }
}

const RANGE_LENGTH = 320;

/** `asked` is a feature to build the hole around, when the course can have it. */
function build(seed: string, range: boolean, course: Course, asked?: Feature, askedPar?: Par): Hole {
  const desert = course.terrain === "desert";
  const lakes = course.terrain === "lakes";
  const coastal = course.terrain === "coastal";
  const mountains = course.terrain === "mountains";
  const rng = makeRng(`golf:${seed}`);
  const pick = range ? null : pickPlan(seed, course, asked, askedPar);
  const par = pick?.par ?? 4;
  const feature = pick?.feature ?? "none";
  const plan: Layout = pick ? layout(rng, pick.shape) : { legs: [[RANGE_LENGTH, 0]], shape: "RANGE", bunkers: 0, guard: null, bend: 0 };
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
  if (feature === "redan") {
    // A long, narrow green turned 35 to 50 degrees off the line of play.
    const turn = makeRng(`golf-redan:${seed}`);
    Object.assign(green, { rx: 8 + turn.next() * 1.5, ry: 17 + turn.next() * 4, angle: last + (turn.next() < 0.5 ? -1 : 1) * (0.6 + turn.next() * 0.25) });
  }
  const pinAcross = (rng.next() - 0.5) * 1.2 * green.rx * 0.6;
  const pinAlong = (rng.next() - 0.5) * 1.2 * green.ry * 0.55;
  const pin = {
    x: end.x + Math.cos(green.angle) * pinAcross + Math.sin(green.angle) * pinAlong,
    y: end.y - Math.sin(green.angle) * pinAcross + Math.cos(green.angle) * pinAlong,
  };
  const half = range ? 32 : par === 3 ? 9 : 13 + rng.int(6);
  const from = range ? 6 : par === 3 ? length - 55 : 25 + rng.int(35);
  const to = length - green.ry + 3;
  const fairway = { spans: islandsOn(course) ? [] : [{ from, to }], half, bulges: [], islands: [] };

  const bunkers = rng
    .shuffle([-1.9, -1.1, 1.1, 1.9, Math.PI])
    .slice(0, plan.bunkers)
    .map((phi) => bunkerBeside(green, phi, 3.2 + rng.next() * 2.8));
  const ponds: Blob[] = [];
  const islandGreen = !range && (feature === "island" || feature === "moat" || (lakes && feature !== "peninsula"));
  // One bunker by an island or moat green stays on it; water fills the rest.
  if (islandGreen) bunkers.splice(1);
  const hole: Hole = {
    seed,
    par,
    style: "",
    course,
    feature,
    sky: range ? RANGE_SKY : pickConditions(seed),
    length,
    tee: { x: 0, y: 0 },
    pin,
    green,
    contour: null,
    islandGreen,
    collar: islandGreen || feature === "peninsula",
    // A cape on the coast is a cove of the ocean, on the inside of the bend.
    sea: coastal ? (feature === "cape" && plan.bend ? plan.bend : seaSide(seed, first, last)) : 0,
    relief: null,
    bunkers,
    ponds,
    streams: [],
    land: [],
    stands: [],
    wind: { x: 0, y: 0 },
    windDraw: { angle: 0, roll: 0 },
    trees: [],
    path,
    along,
    fairway,
    shift: rng.next() * 100,
    buckets: bucketize(path),
  };
  if (!range) hole.fairway.islands = fairwayIslands(hole, course, makeRng(`golf-islands:${seed}`));
  // A split or hourglass fairway is shaped by its own trees and bunkers.
  if (par !== 3 && !range && feature !== "split" && feature !== "hourglass") {
    for (let k = 1 + rng.int(2); k > 0; k--) {
      const at = pointAlong(hole, 205 + rng.int(55));
      const side = rng.next() < 0.5 ? -1 : 1;
      const out = half + 2 + rng.next() * 4;
      const bunker = {
        x: at.x + Math.cos(at.angle) * out * side,
        y: at.y - Math.sin(at.angle) * out * side,
        rx: 4 + rng.next() * 2,
        ry: 7 + rng.next() * 5,
        angle: at.angle,
        wobble: 0.3,
      };
      // The desert's sand, a lake's water and the gaps between islands are already the hazard.
      if (!desert && !lakes && !islandsOn(course)) bunkers.push(bunker);
    }
  }
  const word = range ? "" : shapeFeature(hole, feature, plan.bend, makeRng(`golf-feature:${seed}`));
  if (islandGreen && !lakes && feature !== "moat") {
    const out = FRINGE + COLLAR + 15;
    ponds.push({ x: green.x, y: green.y, rx: green.rx + out, ry: green.ry + out, angle: green.angle, wobble: 0.15 });
  }
  const ground = range ? null : groundPlan(hole, course, from, feature, plan.bend, makeRng(`golf-mountain:${seed}`));
  if (ground) {
    if (ground.lake) ponds.push(ground.lake);
    hole.relief = buildRelief(hole, ground);
  }

  hole.windDraw = { angle: rng.next() * Math.PI * 2, roll: range ? 0 : rng.next() };
  hole.wind = windOf(hole.windDraw, hole.sky);

  const SPACING = 8;
  const kind = desert ? "cactus" : coastal ? "palm" : "pine";
  /** A tree's height in yards: pines from `pine`, cacti and palms shorter. */
  const shrink = desert ? 0.5 : coastal ? 0.6 : mountains ? 1.15 : 1;
  const tall = (pine: number, spread: number) => pine * shrink + rng.next() * spread * shrink;
  const offPath = desert ? Surface.Desert : Surface.Rough;
  // Woods are full of pines. Cacti stand apart in the scrub, and a few stand on the sand, away from the tee, the line of play and the green; palms dot the dunes and the beach.
  const sparse = makeRng(`golf-cactus:${seed}`);
  /** `outside` is true past the corridor of play, where the woods or the dunes begin. */
  const planted = (ground: Ground, x: number, y: number, outside: boolean) => {
    if (hole.stands.some((s) => inBlob(s, x, y))) return desert ? sparse.next() < 0.3 : coastal ? sparse.next() < 0.35 : ground.surface === Surface.Trees;
    if (desert) {
      if (ground.surface === Surface.Trees) return sparse.next() < 0.12;
      return ground.surface === Surface.Desert && ground.dist > half + 8 && ground.along > 40 && dist({ x, y }, green) > 30 && sparse.next() < 0.03 + 0.04 * course.strength;
    }
    if (coastal) return (ground.surface === Surface.Deep && outside && sparse.next() < 0.05) || (ground.surface === Surface.Desert && sparse.next() < 0.08);
    return ground.surface === Surface.Trees;
  };
  const xs = path.map((p) => p.x);
  const ys = path.map((p) => p.y);
  for (let gx = Math.min(...xs) - REACH; gx < Math.max(...xs) + REACH; gx += SPACING) {
    for (let gy = Math.min(...ys) - REACH; gy < Math.max(...ys) + REACH; gy += SPACING) {
      const x = gx + rng.next() * SPACING * 0.9;
      const y = gy + rng.next() * SPACING * 0.9;
      const ground = groundAt(hole, x, y);
      if (ground.dist === Infinity) continue;
      const edge = corridor(hole, ground.along, x, y);
      if (ground.dist > edge + 50 || !planted(ground, x, y, ground.dist > edge)) continue;
      hole.trees.push({ x, y, height: tall(15, 12), seed: rng.int(1e9), kind });
    }
  }
  for (let k = range ? 0 : rng.int(4); k > 0; k--) {
    const at = pointAlong(hole, 60 + rng.next() * (length - 140));
    const side = rng.next() < 0.5 ? -1 : 1;
    const out = (half + 6 + rng.next() * 6) * side;
    const x = at.x + Math.cos(at.angle) * out;
    const y = at.y - Math.sin(at.angle) * out;
    if (surfaceAt(hole, x, y) === offPath) hole.trees.push({ x, y, height: tall(12, 8), seed: rng.int(1e9), kind });
  }
  if (plan.guard && feature !== "cape") {
    // One tall tree at the inside edge of the bend, right where a shot cutting the corner wants to go, and a few behind it.
    const { at, side } = plan.guard;
    for (let k = 3 + rng.int(2); k > 0; k--) {
      const lead = k === 1;
      const p = pointAlong(hole, at + (lead ? 0 : (rng.next() - 0.5) * 36));
      const out = side * (lead ? half * (0.6 + rng.next() * 0.3) : half + 4 + rng.next() * 12);
      const x = p.x + Math.cos(p.angle) * out;
      const y = p.y - Math.sin(p.angle) * out;
      const ground = surfaceAt(hole, x, y);
      const open = ground === Surface.Fairway ? !islandsOn(course) : ground === offPath || ground === Surface.Deep;
      if (open) hole.trees.push({ x, y, height: lead ? tall(24, 6) : tall(17, 8), seed: rng.int(1e9), kind });
    }
  }
  if (feature === "loneTree") {
    // One big tree in the middle of the fairway, short of the green, standing alone.
    const lone = makeRng(`golf-lone:${seed}`);
    const p = aside(hole, length - green.ry - FRINGE - 75 - lone.next() * 35, (lone.next() - 0.5) * 6);
    hole.trees = hole.trees.filter((t) => dist(t, p) > 20);
    hole.trees.push({ x: p.x, y: p.y, height: tall(25, 5) * (desert || coastal ? 1.6 : 1), seed: lone.int(1e9), kind });
  }
  const chasmWord = ground?.chasm ? (feature === "cliff" ? "CLIFF TO CLIFF" : ground.tilted ? "DIAGONAL CHASM" : "CHASM") : "";
  const terrain = { parkland: "", desert: "DESERT", lakes: "LAKES", coastal: "COASTAL", mountains: "MOUNTAINS" }[course.terrain];
  const lone = feature === "loneTree" ? `LONE ${{ pine: "PINE", cactus: "CACTUS", palm: "PALM" }[kind]}` : "";
  const climb = ground && ground.climb !== "rolling" ? CLIMB_NAMES[ground.climb].toUpperCase() : "";
  hole.style = [terrain, climb, plan.shape, chasmWord || word || lone].filter(Boolean).join(", ");
  const greens = greenWeights(feature);
  return range ? hole : withGreen(hole, byWeight(GREEN_SHAPES, (s) => greens[s] ?? 0, makeRng(`golf-green:${seed}`).next()));
}

/** How steeply a stretch of the middle line climbs between banks, at most, in yards per yard. */
const GENTLE = 0.02;
/** Ground steeper than this, in yards per yard, is rough instead of fairway, so a ball on the fairway never runs away downhill. */
const STEEP = 0.06;
/** Yards of rough along each rim of a chasm. */
const RIM = 4;
/** How far above the hole the trees stop and bare rock begins, in yards. */
const TREELINE = 36;
/** Yards of mountain around the hole that the height grid covers; past it, its edge heights carry on. */
const MARGIN = 220;
/** How far lake and sea banks ease down to the water, in yards. */
const BANK = 8;

/** A hole's ground: its climb, any chasm, how its sides rise or fall, and any lake down on the low side. */
type GroundPlan = {
  climb: Climb;
  /** The height of the hole's middle line: (yards from the tee, height) points, joined by smooth slopes. */
  keys: [number, number][];
  chasm: Chasm | null;
  /** True when the chasm crosses the hole at an angle. */
  tilted: boolean;
  /** The side the mountain rises on, looking down the hole (1 is right); in a valley it rises on both. */
  side: -1 | 1;
  valley: boolean;
  /** How much the fairway leans toward the low side, in yards per yard. */
  lean: number;
  /** How steeply the mountain rises past the rough. */
  wall: number;
  /** How far the low side falls, in yards, and how steeply it starts. */
  floor: number;
  fall: number;
  lake: Blob | null;
  /** About how high the ground beside the hole rises, in yards. */
  peak: number;
  /** How bumpy the ground away from the hole is: 1 in the mountains. */
  rough: number;
  /** True in the mountains, where cliffs and the ground above the trees are bare rock. */
  rock: boolean;
  /** True when lakes or the sea lie level at height zero, with the land never below them. */
  level: boolean;
  /** A hog's back: for `len` yards each side of `at` along the hole, the ground past `top` yards from the middle line falls `h` yards over `fall` yards. */
  ridge: { at: number; len: number; top: number; fall: number; h: number } | null;
};

/** A hole's ground from the course's row of `GROUND_ODDS`: a little height on the lowland courses, real hills in the mountains, where a chasm feature (a chasm, cliff to cliff, or a diagonal carry) also cuts its chasm. */
function groundPlan(h: Hole, course: Course, from: number, feature: Feature, bend: -1 | 0 | 1, rng: Rng): GroundPlan {
  const mountains = course.terrain === "mountains";
  const row = GROUND_ODDS[course.terrain];
  const crossing = mountains && FEATURE_ODDS[feature].chasm === true;
  const weights = climbWeights(course, feature);
  const climb = byWeight(CLIMBS, (c) => weights[c] ?? 0, rng.next());
  const level = course.terrain === "lakes" || course.terrain === "coastal";
  // Where lakes or the sea lie level, the hole never dips below them.
  const keys = climbKeys(h, climb, climbSize(course), row.box, from, feature === "alps", level ? 0.5 : -Infinity, rng);
  const ridge =
    feature === "hogsBack" ? { at: clamp(205 + 30 * rng.next(), 170, h.length - 140), len: 25 + 15 * rng.next(), top: 8 + 3 * rng.next(), fall: 14 + 4 * rng.next(), h: 4.5 + 1.5 * rng.next() } : null;
  if (!mountains) {
    // Low rises on both sides of the hole, and a fairway that leans a little.
    const lean = 0.003 + 0.005 * rng.next();
    const side = rng.next() < 0.5 ? -1 : 1;
    return { climb, keys, chasm: null, tilted: false, side, valley: true, lean, wall: 0.05 + 0.05 * rng.next(), floor: 0, fall: 0, lake: null, peak: row.hills, rough: 0.3, rock: false, level, ridge };
  }
  const chasm = feature === "cliff" ? cliffChasm(h, rng) : crossing ? placeChasm(h, climb, rng) : null;
  // A diagonal chasm turns so its far rim lies farther from the tee on the inside of the bend, unless it would then cross the hole twice.
  const tilted = feature === "diagonal" && chasm !== null && bend !== 0 && tilt(h, chasm, bend);
  const side = rng.next() < 0.5 ? -1 : 1;
  const valley = rng.next() < 0.4;
  const plan: GroundPlan = {
    climb,
    keys,
    chasm,
    tilted,
    side,
    valley,
    lean: 0.006 + 0.008 * rng.next(),
    wall: 0.14 + 0.12 * rng.next(),
    floor: 18 + 14 * rng.next(),
    fall: 0.14 + 0.1 * rng.next(),
    lake: null,
    peak: row.hills,
    rough: 1,
    rock: true,
    level: false,
    ridge,
  };
  if (!valley && rng.next() < 0.6) {
    // A lake down on the low side, beside the middle of the hole, which only a big miss finds.
    const at = pointAlong(h, h.length * (0.35 + 0.3 * rng.next()));
    const rx = 26 + 20 * rng.next();
    const out = -side * (h.fairway.half + 50 + rx + 20 * rng.next());
    plan.lake = { x: at.x + Math.cos(at.angle) * out, y: at.y - Math.sin(at.angle) * out, rx, ry: 50 + 40 * rng.next(), angle: at.angle, wobble: 0.3 };
  }
  return plan;
}

/** The height of a hole's middle line, never below `floor`; `size` scales every climb, `box` is the most a tee box rises when the hole does not fall from the tee, and a fairway's stretches stay gentle; `alps` puts a tall hill across the hole short of the green. */
function climbKeys(h: Hole, climb: Climb, size: number, box: number, from: number, alps: boolean, floor: number, rng: Rng): [number, number][] {
  const end = h.length;
  const front = end - h.green.ry - FRINGE;
  const keys: [number, number][] = [[0, 0]];
  const last = () => keys[keys.length - 1];
  const to = (s: number, z: number) => {
    if (s > last()[0] + 1) keys.push([s, z]);
  };
  const gentle = (s: number) => to(s, last()[1] + (rng.next() - 0.5) * 2 * GENTLE * (s - last()[0]));
  if (climb === "downhill" || climb === "valley") {
    // A high tee falls away to where the fairway starts; on a par 3 it falls most of the way to the green.
    const high = (12 + 14 * rng.next()) * size;
    keys[0] = [0, high];
    to(10, high);
    to(h.par === 3 ? Math.max(40, end - 60) : clamp(from, 40, 70), high * 0.15);
  } else if (box > 0) {
    const lift = box * (0.5 + 0.5 * rng.next());
    keys[0] = [0, lift];
    to(8, lift);
    to(26, 0);
  }
  if (climb === "terraced") {
    const banks = h.par === 3 ? [end * 0.5] : h.par === 4 ? [140 + rng.int(25), front - 30] : [150 + rng.int(25), end - 190, front - 30];
    for (const middle of banks) {
      to(middle - 7, last()[1]);
      to(middle + 7, last()[1] + (rng.next() < 0.5 ? -1 : 1) * (5 + 4 * rng.next()) * size);
    }
  } else for (let s = last()[0] + 110; s < front - (alps ? 100 : 40); s += 110) gentle(s);
  if (alps) {
    // A hill as tall as a house, flat on top, that hides the green below it on the far side.
    const top = 7 + 3 * rng.next();
    const crest = front - 32 - 8 * rng.next();
    const base = Math.max(last()[1], floor);
    to(crest - 38, base);
    to(crest - 6, base + top);
    to(crest + 6, base + top);
    to(front - 4, base);
  }
  if (climb === "uphill" || climb === "valley") {
    // A bank of rough below a raised green.
    gentle(front - 34);
    to(front - 8, last()[1] + (6 + 6 * rng.next()) * size);
  }
  to(end, last()[1]);
  for (const key of keys) key[1] = Math.max(key[1], floor);
  return keys;
}

/** A chasm square across the hole: a par 3 plays over it; a longer hole has it where the drive must carry, or just short of the green. */
function placeChasm(h: Hole, climb: Climb, rng: Rng): Chasm | null {
  const front = h.length - h.green.ry - FRINGE;
  const half = (h.par === 3 ? 14 : 12) + rng.next() * 8;
  // A raised green already has a bank in front of it, so its chasm sits farther back.
  const highGreen = climb === "uphill" || climb === "valley";
  const approach = h.par !== 3 && !highGreen && rng.next() < 0.4;
  const [lo, hi] = h.par === 3 ? [40 + half, front - (highGreen ? 40 : 16) - half] : approach ? [front - 16 - half, front - 16 - half] : [150 - half, 185 - half];
  if (hi < lo) return null;
  const at = pointAlong(h, lo + (hi - lo) * rng.next());
  return { at: { x: at.x, y: at.y }, angle: at.angle, half, depth: 24 + 16 * rng.next(), shift: rng.next() * 100 };
}

/** A chasm filling a par 3 from just past the tee to just short of the green. */
function cliffChasm(h: Hole, rng: Rng): Chasm {
  const from = 34;
  const to = h.length - h.green.ry - FRINGE - 16;
  const at = pointAlong(h, (from + to) / 2);
  return { at: { x: at.x, y: at.y }, angle: at.angle, half: (to - from) / 2, depth: 30 + 14 * rng.next(), shift: rng.next() * 100 };
}

/** Turns a chasm to cross the hole at an angle, when it then still crosses the hole's middle line only once and misses the tee and the green; true when it turned. */
function tilt(h: Hole, chasm: Chasm, bend: -1 | 1): boolean {
  const square = chasm.angle;
  chasm.angle = square - bend * 0.6;
  const crossing = h.along[h.path.findIndex((p) => chasmShare(chasm, p.x, p.y) < 1)] ?? -1;
  const clear = h.path.every((p, i) => Math.abs(h.along[i] - crossing) < chasm.half * 3 || chasmShare(chasm, p.x, p.y) > 1.4);
  const greenClear = chasmShare(chasm, h.green.x, h.green.y) > 1 + (Math.max(h.green.rx, h.green.ry) + 10) / chasm.half;
  if (crossing >= 0 && clear && greenClear) return true;
  chasm.angle = square;
  return false;
}

/** How far a point is from a line through `pts`, how far along the hole the nearest point is, and how far to the side of that piece's line (right is positive); unlike `nearest`, it works at any distance. */
function frameOf(pts: Point[], along: number[], x: number, y: number) {
  let best = Infinity;
  let at = 0;
  let side = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const ex = pts[i + 1].x - a.x;
    const ey = pts[i + 1].y - a.y;
    const len2 = ex * ex + ey * ey;
    const t = clamp(((x - a.x) * ex + (y - a.y) * ey) / len2, 0, 1);
    const d = (a.x + ex * t - x) ** 2 + (a.y + ey * t - y) ** 2;
    if (d < best) {
      best = d;
      at = along[i] + (along[i + 1] - along[i]) * t;
      side = ((x - a.x) * ey - (y - a.y) * ex) / Math.sqrt(len2);
    }
  }
  return { dist: Math.sqrt(best), along: at, side };
}

/** About how many yards a point is outside a blob's edge, as `inBlob` draws it; below zero is inside. */
function blobGap(b: Blob, x: number, y: number): number {
  const dx = x - b.x;
  const dy = y - b.y;
  const s = Math.sin(b.angle);
  const c = Math.cos(b.angle);
  const [u, v] = [(dx * c - dy * s) / b.rx, (dx * s + dy * c) / b.ry];
  const share = Math.hypot(u, v) / (1 + b.wobble * (noise2(x * 0.13 + b.x, y * 0.13 + b.y) - 0.5));
  // The blob's radius toward the point turns a share of the way to the edge into yards.
  return (share - 1) * (Math.hypot(u * b.rx, v * b.ry) / (Math.hypot(u, v) || 1));
}

/** A hole's heights: the climb along its middle, a fairway that leans gently, ground rising past the rough (or in the mountains a slope falling away), rougher the farther out, cut by any chasm, then levelled for its water, its tee and its green. */
function buildRelief(h: Hole, plan: GroundPlan): Relief {
  const keep = (_: unknown, i: number) => i % 4 === 0 || i === h.path.length - 1;
  const pts = h.path.filter(keep);
  const alongs = h.along.filter(keep);
  const k = plan.keys;
  const middle = (s: number) => {
    for (let i = 1; i < k.length; i++) if (s < k[i][0]) return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * smoothstep((s - k[i - 1][0]) / (k[i][0] - k[i - 1][0]));
    return k[k.length - 1][1];
  };
  const xs = h.path.map((p) => p.x);
  const ys = h.path.map((p) => p.y);
  const x0 = Math.min(...xs) - MARGIN;
  const y0 = Math.min(...ys) - MARGIN;
  const cols = Math.ceil((Math.max(...xs) + MARGIN - x0) / RELIEF_STEP) + 1;
  const rows = Math.ceil((Math.max(...ys) + MARGIN - y0) / RELIEF_STEP) + 1;
  const z = new Float32Array(cols * rows);
  const relief: Relief = { x0, y0, cols, rows, z, rock: new Uint8Array(cols * rows), chasm: plan.chasm };
  const out = new Float32Array(cols * rows);
  const base = new Float32Array(cols * rows);
  const each = (fn: (k: number, x: number, y: number) => void) => {
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) fn(j * cols + i, x0 + i * RELIEF_STEP, y0 + j * RELIEF_STEP);
  };
  each((n, x, y) => {
    const f = frameOf(pts, alongs, x, y);
    const w = corridor(h, f.along, x, y);
    // The valley's sides rise square to the hole, so past its ends it runs on straight and the view down it stays open.
    const past = Math.max(0, Math.abs(f.side) - w);
    const up = plan.valley ? 1 : smoothstep((f.side * plan.side + 15) / 30);
    const lean = plan.lean * plan.side * clamp(f.side, -w, w);
    // The mountainside steepens as it climbs, then eases off toward its peaks.
    const rise = plan.peak * Math.tanh((plan.wall * (past + (past * past) / 160)) / plan.peak);
    const sink = up < 1 ? -plan.floor * (1 - Math.exp(-(past * plan.fall) / plan.floor)) : 0;
    // A hog's back lowers the ground beside the hole, easing in and out over 100 yd, so the fairway along its top stays level.
    const { ridge } = plan;
    const hump = ridge ? -ridge.h * smoothstep((ridge.len + 100 - Math.abs(f.along - ridge.at)) / 100) * smoothstep((Math.abs(f.side) - ridge.top) / ridge.fall) : 0;
    const swell = plan.rough * (0.6 + past * 0.08) * 2 * (noise2(x / 80 + h.shift, y / 80) - 0.5);
    const crags = plan.rough * Math.min(past, 90) * (0.12 * (noise2(x / 30 + 5, y / 30 - h.shift) - 0.5) + 0.05 * (noise2(x / 11, y / 11 + 9) - 0.5));
    base[n] = middle(f.along);
    out[n] = past;
    z[n] = base[n] + hump + lean + up * rise + (1 - up) * sink + swell + crags;
  });
  const { chasm } = plan;
  if (chasm) each((n, x, y) => (z[n] -= chasm.depth * chasmCut(chasmShare(chasm, x, y))));
  const near = (b: Point, reach: number, fn: (n: number, x: number, y: number) => void) => {
    const [i0, i1] = [Math.max(0, Math.floor((b.x - reach - x0) / RELIEF_STEP)), Math.min(cols - 1, Math.ceil((b.x + reach - x0) / RELIEF_STEP))];
    const [j0, j1] = [Math.max(0, Math.floor((b.y - reach - y0) / RELIEF_STEP)), Math.min(rows - 1, Math.ceil((b.y + reach - y0) / RELIEF_STEP))];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * cols + i, x0 + i * RELIEF_STEP, y0 + j * RELIEF_STEP);
  };
  // Heights held level under water and one grid step past its edge, so water stays level between grid points too; NaN elsewhere.
  const still = new Float32Array(cols * rows).fill(Number.NaN);
  /** Grid points that are water themselves, which the tee and the green never lift. */
  const wet = new Uint8Array(cols * rows);
  const isWater = (x: number, y: number) => groundAt(h, x, y).surface === Surface.Water && !h.streams.some((s) => inStream(s, x, y));
  // A pond lies level, a little below the ground at its middle, with its banks eased up from it.
  for (const p of h.ponds) {
    const level = reliefHeight(relief, p.x, p.y) - 0.5;
    near(p, Math.max(p.rx, p.ry) * 1.4 + 12, (n, x, y) => {
      // Grown by two grid steps, since `blobGap` is rough near the ends of a long, thin pond.
      if (inBlob(p, x, y, RELIEF_STEP * 2)) {
        still[n] = z[n] = level;
        if (inBlob(p, x, y) && isWater(x, y)) wet[n] = 1;
      }
      else if (Number.isNaN(still[n])) z[n] = level + (z[n] - level) * smoothstep(Math.max(0, blobGap(p, x, y) - RELIEF_STEP * 2) / 10);
    });
  }
  // Lakes and the sea lie level at zero, and the land eases down to them at their banks; streams run with the ground.
  if (plan.level) {
    each((n, x, y) => (wet[n] = isWater(x, y) ? 1 : 0));
    const reach = Math.ceil(BANK / RELIEF_STEP) + 2;
    each((n) => {
      const [i0, j0] = [n % cols, Math.floor(n / cols)];
      let gap = Infinity;
      for (let j = Math.max(0, j0 - reach); j <= Math.min(rows - 1, j0 + reach); j++) {
        for (let i = Math.max(0, i0 - reach); i <= Math.min(cols - 1, i0 + reach); i++) if (wet[j * cols + i]) gap = Math.min(gap, Math.hypot(i - i0, j - j0));
      }
      // Grid points next to the water, diagonals too, stay at its level.
      const yards = (gap - 1.5) * RELIEF_STEP;
      if (yards <= 0) still[n] = z[n] = 0;
      else z[n] = Math.max(z[n], 0.3) * smoothstep(yards / BANK);
    });
  }
  const free = (n: number) => Number.isNaN(still[n]);
  // The tee and the green sit on level ground at the height of the hole's middle there.
  const teeZ = middle(0);
  // The tee and the green themselves stay level even beside water; only their banks give way to it.
  near(h.tee, 25, (n, x, y) => {
    const t = (Math.hypot(x - h.tee.x, y - h.tee.y) - 9) / 12;
    if ((t <= 0 && !wet[n]) || free(n)) z[n] = teeZ + (z[n] - teeZ) * smoothstep(t);
  });
  const g = h.green;
  const greenZ = middle(h.length);
  const [gs, gc] = [Math.sin(g.angle), Math.cos(g.angle)];
  const grow = FRINGE + (h.islandGreen ? COLLAR : 3);
  const ease = (h.islandGreen ? 5 : 12) / (Math.min(g.rx, g.ry) + grow);
  near(g, Math.max(g.rx, g.ry) + grow + 30, (n, x, y) => {
    const [dx, dy] = [x - g.x, y - g.y];
    const q = Math.hypot((dx * gc - dy * gs) / (g.rx + grow), (dx * gs + dy * gc) / (g.ry + grow));
    if ((q <= 1.05 && !wet[n]) || free(n)) z[n] = greenZ + (z[n] - greenZ) * smoothstep((q - 1.05) / ease);
  });
  // Bare rock on cliffs, and above the trees.
  const { rock } = relief;
  each((n, x, y) => {
    if (!plan.rock || out[n] < 6) return;
    const i = n % cols;
    const j = (n - i) / cols;
    const dx = (z[n + (i < cols - 1 ? 1 : 0)] - z[n - (i > 0 ? 1 : 0)]) / (2 * RELIEF_STEP);
    const dy = (z[n + (j < rows - 1 ? cols : 0)] - z[n - (j > 0 ? cols : 0)]) / (2 * RELIEF_STEP);
    const line = TREELINE + 20 * (noise2(x / 40, y / 40 + 3) - 0.5);
    rock[n] = Math.hypot(dx, dy) > 0.85 || z[n] - base[n] > line ? 1 : 0;
  });
  return relief;
}

/** The ocean's side: on a bent hole most often the inside of the bend, so cutting the corner means carrying the water. */
function seaSide(seed: string, first: number, last: number): -1 | 1 {
  const rng = makeRng(`golf-coast:${seed}`);
  const turn = Math.atan2(Math.sin(last - first), Math.cos(last - first));
  const inside = turn < 0 ? -1 : 1;
  if (Math.abs(turn) > 0.35) return rng.next() < 0.6 ? inside : (-inside as -1 | 1);
  return rng.next() < 0.5 ? -1 : 1;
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
    if (kind === "putt" ? s === Surface.Green : s === Surface.Rough || s === Surface.Fairway || s === Surface.Fringe || s === Surface.Sand || s === Surface.Desert || s === Surface.Deep) return p;
  }
  return pointAlong(h, h.length - 25);
}
