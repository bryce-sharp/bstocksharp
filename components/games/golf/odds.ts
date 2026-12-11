import type { Course, GreenShape, Terrain } from "./course";

// Every chance the daily hole is drawn from, in one place: the course, the par, the hole's shape, its feature, its ground and its green.

export type Par = 3 | 4 | 5;
export const PARS: readonly Par[] = [3, 4, 5];

/** How often each par comes up, as weights. */
export const PAR_ODDS: Record<Par, number> = { 3: 1, 4: 2, 5: 1 };

/** How often each course comes up, as weights, and the strengths it is drawn from (each entry equally likely). */
export const COURSE_ODDS: { terrain: Terrain; weight: number; strengths: readonly number[] }[] = [
  { terrain: "parkland", weight: 40, strengths: [0] },
  { terrain: "desert", weight: 15, strengths: [0, 0.5, 0.5, 0.5, 1] },
  { terrain: "lakes", weight: 15, strengths: [0, 0.5, 0.5, 1] },
  { terrain: "coastal", weight: 15, strengths: [0, 0, 0.5] },
  { terrain: "mountains", weight: 15, strengths: [0, 0.5, 0.5, 1] },
];

/** The hole's shapes for each par, as weights; `bent` shapes turn enough to have an inside corner. */
export const SHAPE_ODDS = {
  short3: { par: 3, name: "Short par 3", weight: 1, bent: false },
  mid3: { par: 3, name: "Par 3", weight: 2, bent: false },
  long3: { par: 3, name: "Long par 3", weight: 1, bent: false },
  straight: { par: 4, name: "Straight", weight: 18, bent: false },
  dogleg: { par: 4, name: "Dogleg", weight: 28, bent: true },
  sharp4: { par: 4, name: "Sharp dogleg", weight: 22, bent: true },
  boomerang: { par: 4, name: "Boomerang", weight: 17, bent: true },
  short4: { par: 4, name: "Short par 4", weight: 15, bent: false },
  double: { par: 5, name: "Double dogleg", weight: 40, bent: true },
  sweeping: { par: 5, name: "Sweeping", weight: 25, bent: true },
  sharp5: { par: 5, name: "Sharp dogleg", weight: 20, bent: true },
  long5: { par: 5, name: "Long and straight", weight: 15, bent: false },
  drivable: { par: 4, name: "Drivable par 4", weight: 1, bent: false },
} as const satisfies Record<string, { par: Par; name: string; weight: number; bent: boolean }>;
export type ShapeId = keyof typeof SHAPE_ODDS;
export const SHAPES = Object.keys(SHAPE_ODDS) as ShapeId[];

/** A hole's signature: the one thing besides its shape, bunkers and trees that it is built around. */
export const FEATURES = [
  "none",
  "creek",
  "sidePond",
  "pondFront",
  "island",
  "moat",
  "peninsula",
  "cliff",
  "chasm",
  "split",
  "diagonal",
  "hourglass",
  "crossBunker",
  "river",
  "snake",
  "loneTree",
  "redan",
  "cape",
  "alps",
  "hogsBack",
  "drivable",
] as const;
export type Feature = (typeof FEATURES)[number];

type FeatureRow = {
  name: string;
  about: string;
  /** Weight for each par; a par left out never gets the feature. */
  pars: Partial<Record<Par, number>>;
  /** Terrains that never get it. */
  not?: readonly Terrain[];
  /** The only terrains that get it. */
  only?: readonly Terrain[];
  /** It reshapes the fairway, so an island course (the fairway setting on Islands or Tee and green) skips it. */
  wholeFairway?: boolean;
  /** It needs a hole that bends. */
  bent?: boolean;
  /** In the mountains it is a chasm: none on Gentle hills, and twice as likely on Chasms as on Big climbs. */
  chasm?: boolean;
  /** The one shape it is built on; no other hole type uses that shape. */
  shape?: ShapeId;
  /** The green shape it always has. */
  green?: GreenShape;
  /** The climb it always has. */
  climb?: Climb;
  /** It needs the fairway level from side to side, so the mountains never give it terraces. */
  noTerraces?: boolean;
};

/** Every feature, with its chances by par and where it can come up. A lake course's green is always an island, unless the feature gives it a way in. */
export const FEATURE_ODDS: Record<Feature, FeatureRow> = {
  none: { name: "Plain", about: "Just the shape, the bunkers and the trees.", pars: { 3: 20, 4: 16, 5: 14 } },
  creek: { name: "Creek", about: "A creek straight across the fairway, short of the green.", pars: { 4: 6, 5: 7 }, not: ["lakes", "mountains"] },
  sidePond: { name: "Side pond", about: "A pond beside the fairway, where a wide shot finds it.", pars: { 4: 6, 5: 6 }, not: ["lakes"] },
  pondFront: { name: "Water before the green", about: "A pond across the front of the green: go for it, or lay up short.", pars: { 3: 22, 4: 6, 5: 11 }, not: ["lakes"] },
  island: { name: "Island green", about: "Water all around the green and its collar.", pars: { 3: 12 }, not: ["lakes"] },
  moat: { name: "Moat green", about: "A thin ring of water around the green, with one land bridge.", pars: { 3: 10, 4: 4, 5: 3 }, not: ["lakes"] },
  peninsula: { name: "Peninsula green", about: "The green on a point of land: water on three sides, and the safe way in along the point.", pars: { 3: 10, 4: 6, 5: 5 }, wholeFairway: true },
  cliff: { name: "Cliff to cliff", about: "Nothing but chasm, or open water, between the tee and the green.", pars: { 3: 12 }, not: ["desert"], chasm: true },
  chasm: { name: "Chasm", about: "A ravine across the hole, with a river on its floor.", pars: { 3: 14, 4: 14, 5: 14 }, only: ["mountains"], chasm: true },
  split: { name: "Split fairway", about: "A stand of trees splits the drive's landing into two routes, or three on a par 5.", pars: { 4: 10, 5: 12 }, wholeFairway: true },
  diagonal: { name: "Diagonal carry", about: "Water, or a chasm, across the bend at an angle: the more you cut off, the longer the carry.", pars: { 4: 10, 5: 8 }, not: ["coastal"], wholeFairway: true, bent: true, chasm: true },
  hourglass: { name: "Hourglass", about: "The fairway pinches to a narrow neck at drive length, between bunkers or water.", pars: { 4: 8, 5: 8 }, wholeFairway: true },
  crossBunker: { name: "Cross bunker", about: "A band of sand across the fairway about 100 yd short of the green.", pars: { 5: 4 }, not: ["desert", "lakes"], wholeFairway: true },
  river: { name: "River", about: "A river down one side of the hole, turning across the front of the green.", pars: { 4: 7, 5: 8 }, not: ["lakes", "mountains"], wholeFairway: true },
  snake: { name: "Winding creek", about: "A creek that crosses the fairway twice: once for the drive, once for the approach.", pars: { 4: 7, 5: 8 }, not: ["mountains"], wholeFairway: true },
  loneTree: { name: "Lone tree", about: "One big tree in the middle of the fairway, short of the green.", pars: { 4: 7, 5: 5 }, wholeFairway: true },
  redan: {
    name: "Redan",
    about: "A par 3 whose green turns away at an angle behind a deep bunker, and falls away from the tee. The safe shot lands short on the open side and runs on.",
    pars: { 3: 12 },
    green: "tilted",
  },
  cape: { name: "Cape", about: "Water along the inside of the bend: carry as much of it as you dare, and the hole gets shorter.", pars: { 4: 10 }, not: ["mountains"], wholeFairway: true, bent: true },
  alps: {
    name: "Alps",
    about: "A tall hill across the fairway hides the green, so the approach is blind, into a bowl.",
    pars: { 4: 7, 5: 5 },
    not: ["lakes"],
    wholeFairway: true,
    climb: "rolling",
    green: "bowl",
  },
  hogsBack: { name: "Hog's back", about: "Where the drive lands, the fairway runs along a ridge that falls away on both sides.", pars: { 4: 7, 5: 6 }, not: ["lakes", "coastal"], wholeFairway: true, noTerraces: true },
  drivable: {
    name: "Drivable par 4",
    about: "A short par 4 with a small, guarded green: go for it with the driver, or lay up to the wide fairway.",
    pars: { 4: 9 },
    wholeFairway: true,
    shape: "drivable",
  },
};

/** True when a course can have this feature on some par. */
export function featureFits(f: Feature, course: Course): boolean {
  const row = FEATURE_ODDS[f];
  if (row.only && !row.only.includes(course.terrain)) return false;
  if (row.not?.includes(course.terrain)) return false;
  if (row.wholeFairway && course.strength > 0 && course.terrain !== "mountains") return false;
  return !(row.chasm && course.terrain === "mountains" && course.strength === 0);
}

/** A feature's weight on this par and course; zero when it cannot come up there. */
export function featureWeight(f: Feature, par: Par, course: Course): number {
  const row = FEATURE_ODDS[f];
  const weight = row.pars[par] ?? 0;
  if (!weight || !featureFits(f, course)) return 0;
  return row.chasm && course.terrain === "mountains" ? weight * course.strength * 2 : weight;
}

/** Shapes that belong to one hole type. */
const OWN_SHAPES = new Set(FEATURES.map((f) => FEATURE_ODDS[f].shape));

/** The shapes a hole of this par and feature draws from: the feature's own shape, or the shared ones, only bent ones when the feature needs a bend. */
export function shapesFor(par: Par, f: Feature): ShapeId[] {
  const { shape, bent } = FEATURE_ODDS[f];
  if (shape) return [shape];
  return SHAPES.filter((s) => SHAPE_ODDS[s].par === par && !OWN_SHAPES.has(s) && (!bent || SHAPE_ODDS[s].bent));
}

/** Picks one of `items` by weight from a roll between 0 and 1. */
export function byWeight<T>(items: readonly T[], weight: (item: T) => number, roll: number): T {
  const total = items.reduce((sum, item) => sum + weight(item), 0);
  let left = roll * total;
  for (const item of items) {
    left -= weight(item);
    if (left < 0) return item;
  }
  return items[items.length - 1];
}

/** Each feature's share of this course's holes on a par, from 0 to 1. */
export function featureShares(par: Par, course: Course): Record<Feature, number> {
  const total = FEATURES.reduce((sum, f) => sum + featureWeight(f, par, course), 0);
  return Object.fromEntries(FEATURES.map((f) => [f, total ? featureWeight(f, par, course) / total : 0])) as Record<Feature, number>;
}

/** How a hole's middle line climbs from the tee to the green: gentle rolls, a high tee, a high green, both, or level terraces with banks between them. */
export const CLIMBS = ["rolling", "downhill", "uphill", "valley", "terraced"] as const;
export type Climb = (typeof CLIMBS)[number];
export const CLIMB_NAMES: Record<Climb, string> = { rolling: "Rolling", downhill: "Downhill", uphill: "Uphill green", valley: "Down and up", terraced: "Terraces" };

type GroundRow = {
  /** The climbs as weights. */
  climbs: Partial<Record<Climb, number>>;
  /** Scales every climb: 1 is a mountain's, so a high tee stands about 12 to 26 yd above the fairway. */
  size: number;
  /** The most a tee box rises above the ground in front of it, in yards, on a hole that does not fall from the tee. */
  box: number;
  /** About how high the ground beside the hole rises, in yards. */
  hills: number;
};

/** How the ground rises and falls on each course. The mountains on Gentle hills climb as `GENTLE_HILLS`, and their climbs grow with the course's strength. */
export const GROUND_ODDS: Record<Terrain, GroundRow> = {
  parkland: { climbs: { rolling: 6, downhill: 3, uphill: 2 }, size: 0.35, box: 2, hills: 5 },
  desert: { climbs: { rolling: 4, downhill: 4, uphill: 2 }, size: 0.45, box: 2, hills: 7 },
  lakes: { climbs: { rolling: 8, downhill: 2, uphill: 1 }, size: 0.25, box: 1.5, hills: 2 },
  coastal: { climbs: { rolling: 5, downhill: 3, uphill: 2 }, size: 0.4, box: 2, hills: 6 },
  mountains: { climbs: { downhill: 1, uphill: 1, valley: 1, terraced: 1 }, size: 0.8, box: 0, hills: 70 },
};
export const GENTLE_HILLS: Partial<Record<Climb, number>> = { rolling: 2, downhill: 1 };

/** The climbs a hole draws from, as weights: a hole type's own climb, else the course's, where a chasm or a hog's back in the mountains rules out terraces. */
export function climbWeights(course: Course, f: Feature): Partial<Record<Climb, number>> {
  const row = FEATURE_ODDS[f];
  if (row.climb) return { [row.climb]: 1 };
  const mountains = course.terrain === "mountains";
  const weights = mountains && course.strength === 0 ? GENTLE_HILLS : GROUND_ODDS[course.terrain].climbs;
  return mountains && (row.chasm || row.noTerraces) ? { ...weights, terraced: 0 } : weights;
}

/** How big a course's climbs are; in the mountains they grow with the course's strength. */
export const climbSize = (course: Course) => GROUND_ODDS[course.terrain].size + (course.terrain === "mountains" ? 0.5 * course.strength : 0);

/** How often each green shape comes up, as weights; every green has slopes to read. */
export const GREEN_ODDS: Record<GreenShape, number> = { tilted: 30, double: 20, tiers: 15, ridge: 12, bowl: 12, crown: 11, swale: 10 };

/** The green shapes a hole type draws from, as weights: its own shape, else `GREEN_ODDS`. */
export const greenWeights = (f: Feature): Partial<Record<GreenShape, number>> => {
  const own = FEATURE_ODDS[f].green;
  return own ? { [own]: 1 } : GREEN_ODDS;
};
