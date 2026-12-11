import { makeRng, type Rng } from "@/components/games/daily";
import { TERRAINS, TERRAIN_NAMES, generateHole, withSky, type Course, type Hole, type Terrain } from "./course";
import { COURSE_ODDS, FEATURES, PARS, byWeight, featureWeight, type Feature, type Par } from "./odds";
import { pickConditions, type TimeOfDay, type Weather } from "./sky";

// The monthly 9: one course a month, the same for everyone, on one terrain, with three par 3s, three par 4s and three par 5s.

/** How hard each hole type plays on a full fairway, from 1 (gentle) to 3 (hard). */
export const LEVELS: Record<Feature, 1 | 2 | 3> = {
  none: 1,
  loneTree: 1,
  crossBunker: 1,
  creek: 2,
  sidePond: 2,
  pondFront: 2,
  split: 2,
  hourglass: 2,
  river: 2,
  alps: 2,
  hogsBack: 2,
  redan: 2,
  drivable: 2,
  cape: 2,
  island: 3,
  moat: 3,
  peninsula: 3,
  cliff: 3,
  chasm: 3,
  diagonal: 3,
  snake: 3,
};

/** Hole types that make a standout last hole. */
export const FINALES: readonly Feature[] = ["island", "peninsula", "cliff", "chasm", "redan", "cape", "drivable", "diagonal", "alps", "snake", "river", "moat"];

/** How hard a hole plays: its type's level, plus 1 for Islands or Big climbs and 2 for Tee and green or Chasms. */
export const holeLevel = (f: Feature, course: Course) => LEVELS[f] + Math.round(course.strength * 2);

/** The level each hole aims for, lowest and highest: the round eases in, is hardest on holes 4 to 6, and ends on a standout hole. */
export const ARC: readonly (readonly [lo: number, hi: number])[] = [
  [1, 1],
  [1, 2],
  [2, 2],
  [3, 4],
  [4, 5],
  [3, 4],
  [2, 2],
  [2, 3],
  [2, 4],
];

const times = (...runs: [TimeOfDay, number][]) => runs.flatMap(([time, holes]) => Array<TimeOfDay>(holes).fill(time));

/** How the light moves through a round, as weights: most run from morning to sunset, some start in the dark and wake up, some stay in one light, and a few play on into the night. */
export const ROUND_LIGHTS: readonly { name: string; weight: number; times: readonly TimeOfDay[] }[] = [
  { name: "Morning to sunset", weight: 4, times: times(["morning", 3], ["midday", 3], ["sunset", 3]) },
  { name: "Up before dawn", weight: 2, times: times(["night", 2], ["morning", 4], ["midday", 3]) },
  { name: "A bright morning", weight: 1, times: times(["morning", 9]) },
  { name: "Midday sun", weight: 1, times: times(["midday", 9]) },
  { name: "Into the night", weight: 1, times: times(["midday", 3], ["sunset", 3], ["evening", 2], ["night", 1]) },
];

/** The order the holes are drawn in: the last hole, then the hardest, so the holes with the tightest rules get the widest choice. */
const DRAW_ORDER = [8, 4, 3, 5, 2, 6, 7, 0, 1];

/** Every order of the nine pars that opens on a par 4 and never has the same par on two holes in a row. */
const PAR_ORDERS: readonly Par[][] = (() => {
  const orders: Par[][] = [];
  const grow = (order: Par[], left: Record<Par, number>) => {
    if (order.length === 9) return void orders.push(order);
    for (const p of PARS) if (left[p] && p !== order.at(-1) && (order.length || p === 4)) grow([...order, p], { ...left, [p]: left[p] - 1 });
  };
  grow([], { 3: 3, 4: 3, 5: 3 });
  return orders;
})();

export type MonthHole = { n: number; seed: string; par: Par; feature: Feature; course: Course; time: TimeOfDay; level: number };
export type Month = { key: string; terrain: Terrain; name: string; weather: Weather; light: string; holes: MonthHole[] };

const monthIndex = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return y! * 12 + m! - 1;
};

/** The first month of the monthly 9; each month's theme depends on the months before it. */
export const FIRST_MONTH_KEY = "2026-01";
const FIRST_MONTH = monthIndex(FIRST_MONTH_KEY);
/** A theme comes back no sooner than this many months after it was used. */
const THEME_REST = 3;
const themes: Terrain[] = [];

/** The month's terrain: never one used in the last three months, and the longer one has waited, the likelier it is. */
export function monthTerrain(key: string): Terrain {
  const i = Math.max(0, monthIndex(key) - FIRST_MONTH);
  while (themes.length <= i) {
    const n = themes.length;
    // A theme not used yet counts as rested since before the first month.
    const waited = (t: Terrain) => n - (themes.includes(t) ? themes.lastIndexOf(t) : -THEME_REST - 1);
    const options = TERRAINS.filter((t) => waited(t) > THEME_REST);
    themes.push(byWeight(options, (t) => waited(t) ** 2, makeRng(`golf-theme:${n}`).next()));
  }
  return themes[i]!;
}

/** What a round has only once: each hole type, except a plain hole, which plays differently on each fairway setting. */
const roundKey = (f: Feature, strength: number) => (f === "none" ? `none:${strength}` : f);

/** One hole's type and fairway setting for its par and level range, by the usual odds; the range widens when nothing fits. */
function pickHole(rng: Rng, terrain: Terrain, par: Par, [lo, hi]: readonly [number, number], used: Set<string>, finale: boolean) {
  const { strengths } = COURSE_ODDS.find((c) => c.terrain === terrain)!;
  for (const standout of finale ? [true, false] : [false]) {
    for (let widen = 0; widen <= 4; widen++) {
      const options = [...new Set(strengths)].flatMap((strength) => {
        const course = { terrain, strength };
        const share = strengths.filter((s) => s === strength).length / strengths.length;
        return FEATURES.flatMap((feature) => {
          const level = holeLevel(feature, course);
          const weight = featureWeight(feature, par, course) * share;
          const fresh = !used.has(roundKey(feature, strength));
          const fits = level >= lo - widen && level <= hi + widen && (!standout || FINALES.includes(feature));
          return weight > 0 && fresh && fits ? [{ feature, course, level, weight }] : [];
        });
      });
      if (options.length) return byWeight(options, (o) => o.weight, rng.next());
    }
  }
  return { feature: "none" as const, course: { terrain, strength: 0 }, level: 1 };
}

/** The month's course, the same for everyone; `key` is YYYY-MM. */
export function monthPlan(key: string): Month {
  const terrain = monthTerrain(key);
  const rng = makeRng(`golf-month:${key}`);
  const pars = rng.pick(PAR_ORDERS);
  // Drawn apart from the holes, so a change to the light never changes them.
  const light = byWeight(ROUND_LIGHTS, (l) => l.weight, makeRng(`golf-light:${key}`).next());
  const used = new Set<string>();
  const holes: MonthHole[] = [];
  for (const i of DRAW_ORDER) {
    const { feature, course, level } = pickHole(rng, terrain, pars[i]!, ARC[i]!, used, i === 8);
    used.add(roundKey(feature, course.strength));
    holes[i] = { n: i + 1, seed: `${key}:${i + 1}`, par: pars[i]!, feature, course, time: light.times[i]!, level };
  }
  return { key, terrain, name: `The ${TERRAIN_NAMES[terrain].name} 9`, weather: pickConditions(`${key}-01`).weather, light: light.name, holes };
}

/** A hole of the month's course, built with the round's time of day and the month's weather. */
export const monthHole = (month: Month, h: MonthHole): Hole =>
  withSky(generateHole(h.seed, { course: h.course, feature: h.feature, par: h.par }), { time: h.time, weather: month.weather });
