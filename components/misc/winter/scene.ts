import { makeRng, type Rng } from "@/components/games/daily";
import {
  CELL_ASPECT,
  Grid,
  HAZE,
  Layer,
  MOON,
  SNOW,
  SPACE,
  WARM,
  WINDOW,
  clamp,
  mix,
  noise1,
  noise2,
  cabinShape,
  paintCabin,
  paintFirePit,
  paintGround,
  paintLedge,
  paintMountains,
  paintSpruce,
  paintStars,
  paintWater,
  scale,
  type Cabin,
  type CabinSize,
  type Rgb,
  type Star,
} from "./paint";
import {
  COMPANIONS,
  FIGURES,
  TRAVELERS,
  TRAVELER_KINDS,
  figureAt,
  figureSize,
  scarfEnds,
  type CompanionKind,
  type Figure,
  type FigureKind,
  type TravelerKind,
} from "./figures";

// A winter night as a grid of text cells. Each scene paints its still parts once per screen size; snow, fire, smoke, fog, light, the aurora and reflections move.

export type SceneKind = "campfire" | "cabin" | "lake" | "aurora";

/** The moving parts a scene can have; each runs on its own clock. */
export type Part = "fire" | "snow" | "fog" | "water" | "aurora";
export const PARTS: Part[] = ["fire", "snow", "fog", "water", "aurora"];
const PART_NAMES: Record<Part, string> = { fire: "Fire", snow: "Snow", fog: "Fog", water: "Water", aurora: "Aurora" };

export type SceneDef = {
  kind: SceneKind;
  name: string;
  /** Only these parts get settings; a scene without "fire" has no fire, fire speed or glow. */
  parts: Part[];
  /** What this scene calls its fire, when that is not "Fire". */
  fireName?: string;
  /** Whether a traveler and a companion sit in this scene. */
  traveler?: boolean;
};

export const SCENES: SceneDef[] = [
  { kind: "campfire", name: "Campfire", parts: ["fire", "snow", "fog"], traveler: true },
  { kind: "cabin", name: "Cabin", parts: ["fire", "snow", "fog"], fireName: "Hearth" },
  { kind: "lake", name: "Mountain lake", parts: ["water", "snow", "fog"] },
  { kind: "aurora", name: "Aurora", parts: ["aurora", "snow", "fog"], traveler: true },
];

export const isSceneKind = (v: unknown): v is SceneKind => SCENES.some((s) => s.kind === v);
export const sceneDef = (kind: SceneKind): SceneDef => SCENES.find((s) => s.kind === kind) ?? SCENES[0];
export const partName = (scene: SceneDef, part: Part) => (part === "fire" && scene.fireName) || PART_NAMES[part];

export type WinterSettings = {
  /** Multiplies every part's own speed. */
  speed: number;
  speeds: Record<Part, number>;
  wind: number;
  snow: number;
  fire: number;
  glow: boolean;
  moon: boolean;
  /** Whether the traveler shows, which one, and whether each wears its extra (the man's hat, the mage's scarf). */
  traveler: boolean;
  travelerKind: TravelerKind;
  extras: Record<TravelerKind, boolean>;
  companion: boolean;
  companionKind: CompanionKind;
};

export type NumericSetting = "speed" | "wind" | "snow" | "fire";

export const SETTING_LIMITS: Record<NumericSetting, { min: number; max: number; step: number }> = {
  speed: { min: 0.25, max: 3, step: 0.05 },
  wind: { min: -6, max: 6, step: 0.2 },
  snow: { min: 0, max: 3, step: 0.1 },
  fire: { min: 0, max: 3, step: 0.1 },
};

export const PART_SPEED_LIMITS = { min: 0, max: 3, step: 0.05 };

export const DEFAULT_SETTINGS: WinterSettings = {
  speed: 1,
  speeds: { fire: 1, snow: 1, fog: 1, water: 1, aurora: 1 },
  wind: 2.4,
  snow: 1,
  fire: 1.7,
  glow: true,
  moon: true,
  traveler: true,
  travelerKind: "man",
  extras: { man: false, mage: false },
  companion: true,
  companionKind: "dog",
};

/** The drawing of the traveler these settings pick. */
export function travelerFigure(s: WinterSettings): FigureKind {
  const traveler = TRAVELERS[s.travelerKind];
  return s.extras[s.travelerKind] ? traveler.withExtra : traveler.plain;
}

/** The page address value for a traveler or companion picked as "None". */
export const NONE = "none";

/** The default settings, with the traveler drawing and companion that the page address names. */
export function settingsFor(figure?: FigureKind | typeof NONE, companion?: CompanionKind | typeof NONE): WinterSettings {
  const kind = TRAVELER_KINDS.find((k) => figure === TRAVELERS[k].plain || figure === TRAVELERS[k].withExtra);
  return {
    ...DEFAULT_SETTINGS,
    ...(figure === NONE && { traveler: false }),
    ...(kind && { travelerKind: kind, extras: { ...DEFAULT_SETTINGS.extras, [kind]: figure === TRAVELERS[kind].withExtra } }),
    ...(companion === NONE ? { companion: false } : companion && { companionKind: companion }),
  };
}

const HORIZON: Record<SceneKind, number> = { campfire: 0.5, cabin: 0.58, lake: 0.48, aurora: 0.62 };
/** Where across the sky each scene would like its moon, as a share of the width. */
const MOON_AIM: Record<SceneKind, number> = { campfire: 0.75, cabin: 0.72, lake: 0.5, aurora: 0.2 };
const FIRE_HZ = 22;
const FIRE_CHARS = " .:-=+*oO0@";
const FIRE_STOPS: [number, Rgb][] = [
  [0, [0.3, 0.03, 0]],
  [0.3, [0.85, 0.14, 0.02]],
  [0.55, [1, 0.45, 0.05]],
  [0.8, [1, 0.8, 0.25]],
  [1, [1, 1, 0.85]],
];
const AURORA_LOW: Rgb = [0.25, 1, 0.55];
const AURORA_HIGH: Rgb = [0.65, 0.3, 0.95];
const SMOKE: Rgb = [0.6, 0.6, 0.66];
/** Characters seen upside down in still water. */
const MIRROR_CODES = (() => {
  const codes = new Uint8Array(128).map((_, i) => i);
  const pairs: [string, string][] = [
    ["/", "\\"],
    ["^", "v"],
    ["A", "V"],
    ["'", ","],
    ["_", "-"],
  ];
  for (const [a, b] of pairs) {
    codes[a.charCodeAt(0)] = b.charCodeAt(0);
    codes[b.charCodeAt(0)] = a.charCodeAt(0);
  }
  return codes;
})();

function fireColor(h: number): Rgb {
  for (let i = 1; i < FIRE_STOPS.length; i++) {
    const [p1, c1] = FIRE_STOPS[i];
    const [p0, c0] = FIRE_STOPS[i - 1];
    if (h <= p1) return mix(c0, c1, (h - p0) / (p1 - p0));
  }
  return FIRE_STOPS[FIRE_STOPS.length - 1][1];
}

type Flake = { x: number; y: number; z: number; phase: number };
type Ember = { x: number; y: number; vx: number; vy: number; life: number; age: number };
type Puff = { x: number; y: number; life: number; age: number; phase: number };
type Fire = { x: number; y: number; w: number; h: number; heat: Float32Array; shown: Float32Array };
type Water = { top: number; bottom: number; mask: Uint8Array };
type Tree = { x: number; by: number; height: number; depth: number };

export class WinterScene {
  readonly kind: SceneKind;
  readonly cols: number;
  readonly rows: number;
  /** Output of `compose`: a character code and a color per cell. */
  readonly ch: Uint8Array;
  readonly r: Float32Array;
  readonly g: Float32Array;
  readonly b: Float32Array;
  /** Moon center and radius in cells, for the halo drawn behind the text. */
  readonly moon: { x: number; y: number; radius: number };
  readonly horizon: number;

  private readonly rng: Rng;
  private readonly base: Grid;
  /** The first ground (or water) row of each column. */
  private readonly groundTop: Int16Array;
  private readonly glowWeight: Float32Array;
  private stars: Star[] = [];
  private readonly moonCells: { i: number; ch: number; c: Rgb }[] = [];
  private fire: Fire | null = null;
  private cabin: Cabin | null = null;
  private water: Water | null = null;
  private readonly figure: FigureKind | undefined;
  private readonly pet: CompanionKind | undefined;
  private traveler: Figure | null = null;
  private companion: Figure | null = null;
  private aurora = false;
  private flakes: Flake[] = [];
  private embers: Ember[] = [];
  private puffs: Puff[] = [];
  /** The sky's clock, for twinkling stars and wind gusts; every part also has its own. */
  private t = 0;
  private readonly clock: Record<Part, number> = { fire: 0, snow: 0, fog: 0, water: 0, aurora: 0 };
  private windNow = 0;
  /** How far the fog has drifted with the wind, in cells. */
  private fogDrift = 0;
  private fireClock = 0;
  private emberClock = 0;
  private puffClock = 0;

  constructor(cols: number, rows: number, kind: SceneKind, figure?: FigureKind, companion?: CompanionKind) {
    this.kind = kind;
    this.figure = figure;
    this.pet = companion;
    this.cols = cols;
    this.rows = rows;
    const n = cols * rows;
    this.ch = new Uint8Array(n);
    this.r = new Float32Array(n);
    this.g = new Float32Array(n);
    this.b = new Float32Array(n);
    this.rng = makeRng(`winter-${kind}`);
    this.base = new Grid(cols, rows);
    this.glowWeight = new Float32Array(n);
    this.horizon = Math.round(rows * HORIZON[kind]);
    this.groundTop = new Int16Array(cols).fill(this.horizon);
    if (kind === "campfire") this.layoutCampfire();
    else if (kind === "cabin") this.layoutCabin();
    else if (kind === "lake") this.layoutLake();
    else this.layoutAurora();
    this.stars = this.stars.filter((s) => this.base.layer[s.i] === Layer.Star);
    this.moon = this.placeMoon(MOON_AIM[kind]);
    this.buildMoon();
  }

  private isSky(i: number) {
    return this.base.layer[i] <= Layer.Star && Math.floor(i / this.cols) < this.groundTop[i % this.cols];
  }

  private addLights(lights: { x: number; y: number; reach: number }[]) {
    const { cols, rows } = this;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        let w = 0;
        for (const l of lights) w += Math.max(0, 1 - Math.hypot((x - l.x) * CELL_ASPECT, y - l.y) / l.reach) ** 2;
        this.glowWeight[y * cols + x] = w * (y >= this.groundTop[x] ? 1.3 : 0.5);
      }
    }
  }

  /** Height and base row of a spruce at this depth (0 far, 1 near). */
  private treeAt(depth: number, x: number): Tree {
    const { rows, horizon } = this;
    return {
      x: Math.round(x),
      depth,
      height: Math.round(rows * (0.12 + 0.88 * depth ** 1.2)),
      by: Math.round(horizon + depth ** 1.6 * (rows * 0.95 - horizon)),
    };
  }

  /** Paints the nearest trees first, skipping cells they already cover, and returns the cells they cover. */
  private paintSpruces(trees: Tree[]): Uint8Array {
    const taken = new Uint8Array(this.cols * this.rows);
    for (const t of trees.sort((a, b) => b.depth - a.depth)) paintSpruce(this.base, this.rng, t.x, t.by, t.height, t.depth, taken);
    return taken;
  }

  private layoutCampfire() {
    const { cols, rows, rng, base } = this;
    const w = clamp(Math.round(cols * 0.1), 11, 31) | 1;
    const h = clamp(Math.round(rows * 0.3), 10, 30);
    // On a narrow screen the fire moves right, so the traveler and companion still fit on its left.
    const seated = this.figure ? figureSize(FIGURES[this.figure]).width + (this.pet ? figureSize(COMPANIONS[this.pet]).width : 0) : 0;
    const fireX = Math.min(cols - 1 - Math.floor(w / 2), Math.max(Math.floor(cols / 2), seated + 2 + Math.floor(w / 2)));
    const fire: Fire = { x: fireX, y: Math.round(rows * 0.86), w, h, heat: new Float32Array(w * h), shown: new Float32Array(w * h) };
    this.fire = fire;
    this.addLights([{ x: fire.x, y: fire.y - h * 0.3, reach: rows * 0.5 }]);
    this.stars = paintStars(base, rng, this.groundTop);
    paintGround(base, rng, this.groundTop, this.glowWeight);
    for (let y = fire.y + 1; y < rows; y++) {
      const half = Math.round(w * 0.3 + (y - fire.y) * 0.6);
      for (let x = fire.x - half; x <= fire.x + half; x++) base.put(x, y, rng.next() < 0.6 ? "=" : "_", scale(SNOW, 0.75));
    }
    // Far trees line the whole horizon; nearer ones keep clear of the path to the fire.
    const trees = Array.from({ length: Math.round((cols * rows) / 120) }, () => {
      const depth = rng.next();
      const tree = this.treeAt(depth, 0);
      const open = depth < 0.3 ? 0 : cols * (0.06 + (0.25 * (depth - 0.3)) / 0.7) + tree.height * 0.32;
      const side = rng.next() < 0.5 ? -1 : 1;
      tree.x = Math.round(cols / 2 + (fire.x - Math.floor(cols / 2)) + side * (open + rng.next() * Math.max(cols * 0.1, cols * 0.55 - open * 0.5)));
      return tree;
    });
    this.paintSpruces(trees);
    paintFirePit(base, fire.x, fire.y, w);
    if (!this.figure) return;
    const traveler = FIGURES[this.figure];
    const x0 = fire.x - Math.floor(w / 2) - 2 - figureSize(traveler).width;
    this.traveler = figureAt(traveler, cols, rows, x0, fire.y);
    if (this.pet) this.companion = figureAt(COMPANIONS[this.pet], cols, rows, x0 - figureSize(COMPANIONS[this.pet]).width, fire.y);
  }

  private layoutCabin() {
    const { cols, rows, rng, base, horizon } = this;
    paintMountains(base, rng, { base: horizon, peak: rows * 0.05, depth: 0.25, freq: 0.02 });
    paintMountains(base, rng, { base: horizon, peak: rows * 0.18, depth: 0.6, freq: 0.035 });
    const size: CabinSize = {
      gable: clamp(Math.round(rows * 0.08), 4, 9),
      wall: clamp(Math.round(rows * 0.09), 4, 9),
      depth: clamp(Math.round(cols * 0.16), 14, 44),
    };
    const groundY = Math.round(rows * 0.76);
    const x0 = Math.round(cols * 0.3 - (2 * size.gable + size.depth) / 2);
    const shape = cabinShape(x0, groundY, size);
    this.addLights([{ x: (shape.frontLeft + shape.sideRight) / 2, y: shape.wallTop + 1, reach: rows * 0.4 }]);
    this.stars = paintStars(base, rng, this.groundTop);
    paintGround(base, rng, this.groundTop, this.glowWeight);
    const doorX = shape.apexX + 0.5;
    for (let y = groundY + 1; y < rows; y++) {
      const k = y - groundY;
      const half = 1 + Math.round(k * 0.5);
      const bend = Math.round(Math.sin(k * 0.35) * k * 0.4);
      for (let x = -half; x <= half; x++) base.put(doorX + bend + x, y, rng.next() < 0.6 ? "=" : "_", scale(SNOW, 0.7));
    }

    // A low treeline in the distance, and taller trees only toward the sides, so the mountains stay in view.
    const cabinDepth = ((groundY - horizon) / (rows * 0.95 - horizon)) ** (1 / 1.6);
    const trees: Tree[] = [];
    for (let i = 0; i < Math.round((cols * rows) / 300); i++) {
      const depth = rng.next() * 0.5;
      const side = rng.next() < 0.5 ? -1 : 1;
      const tree = this.treeAt(depth, depth < 0.25 ? rng.next() * cols : cols / 2 + side * cols * (0.22 + rng.next() * 0.3));
      if (depth < 0.25) tree.height = Math.round(rows * (0.04 + rng.next() * 0.06));
      trees.push(tree);
    }
    for (const [from, to] of [
      [0, 0.1],
      [0.8, 1],
    ]) {
      for (let i = 0; i < 3; i++) trees.push(this.treeAt(0.82 + rng.next() * 0.18, cols * (from + rng.next() * (to - from))));
    }
    const middle = (shape.frontLeft + shape.sideRight + 4) / 2;
    const reach = (shape.sideRight + 4 - shape.frontLeft) / 2 + 4;
    const inFront = (t: Tree) => t.depth > cabinDepth;
    const kept = trees.filter((t) => !inFront(t) || Math.abs(t.x - middle) > reach + t.height * 0.35);
    this.paintSpruces(kept.filter((t) => !inFront(t)));
    this.cabin = paintCabin(base, rng, x0, groundY, size);
    this.paintSpruces(kept.filter(inFront));
  }

  private layoutLake() {
    const { cols, rows, rng, base, horizon } = this;
    paintMountains(base, rng, { base: horizon, peak: rows * 0.05, depth: 0.15, freq: 0.03 });
    paintMountains(base, rng, { base: horizon, peak: rows * 0.16, depth: 0.55, freq: 0.055 });
    const bottom = Math.round(rows * 0.8);
    const mask = new Uint8Array(cols * rows);
    const banks: [number, number][] = [];
    for (let y = horizon; y < bottom; y++) {
      const u = (y - horizon) / (bottom - horizon);
      const left = cols * (0.02 + 0.3 * u ** 1.4) + (noise1(y * 0.25) - 0.5) * 4;
      const right = cols * (0.98 - 0.2 * u ** 1.2) + (noise1(50 + y * 0.25) - 0.5) * 4;
      banks.push([left, right]);
      for (let x = Math.max(0, Math.ceil(left)); x < Math.min(cols, right); x++) mask[y * cols + x] = 1;
    }
    this.water = { top: horizon, bottom, mask };
    this.stars = paintStars(base, rng, this.groundTop);
    paintGround(base, rng, this.groundTop, this.glowWeight, mask);
    paintWater(base, rng, mask, horizon, bottom);

    const trees: Tree[] = [];
    for (let i = 0; i < Math.round(cols / 3); i++) {
      trees.push({
        x: Math.round(rng.next() * cols),
        by: horizon,
        depth: 0.03 + rng.next() * 0.1,
        height: Math.round(rows * (0.04 + rng.next() * 0.05)),
      });
    }
    // Bigger trees stand on the near banks, never in the water.
    for (let i = 0; i < 7; i++) {
      const tree = this.treeAt(0.55 + rng.next() * 0.45, 0);
      const [left, right] = banks[clamp(tree.by - horizon, 0, banks.length - 1)];
      const half = tree.height * 0.3;
      tree.x = Math.round(i < 4 ? rng.next() * Math.max(2, left - half) : right + half + rng.next() * Math.max(2, cols - right - half));
      trees.push(tree);
    }
    // The lake lies behind the bank trees, so the reflection never draws over them.
    const covered = this.paintSpruces(trees);
    for (let i = 0; i < mask.length; i++) if (covered[i]) mask[i] = 0;
  }

  /** High on a mountain: a snowy ledge in front, ranges and misty valleys below, the northern lights above. */
  private layoutAurora() {
    const { cols, rows, rng, base } = this;
    paintMountains(base, rng, { base: rows * 0.5, peak: rows * 0.34, floor: rows, depth: 0.12, freq: 0.03 });
    paintMountains(base, rng, { base: rows * 0.62, peak: rows * 0.45, floor: rows, depth: 0.3, freq: 0.045 });
    paintMountains(base, rng, { base: rows * 0.8, peak: rows * 0.57, floor: rows, depth: 0.5, freq: 0.06 });

    const tip = Math.round(cols * 0.42);
    const ledge = new Int16Array(cols);
    for (let x = 0; x < cols; x++) {
      const lip = rows * (0.7 - 0.08 * (1 - Math.min(x, tip) / tip)) + (noise1(x * 0.2 + 7) - 0.5) * 2;
      ledge[x] = Math.min(rows, Math.round(x <= tip ? lip : lip + (x - tip) * 2.5));
    }
    paintLedge(base, rng, ledge);

    for (let x = 0; x < cols; x++) {
      let y = 0;
      while (y < rows && base.layer[y * cols + x] !== Layer.Solid) y++;
      this.groundTop[x] = y;
    }
    this.stars = paintStars(base, rng, this.groundTop);
    const width = this.figure ? figureSize(FIGURES[this.figure]).width : 0;
    const pet = this.figure && this.pet ? COMPANIONS[this.pet] : null;
    const petWidth = pet ? figureSize(pet).width : 0;
    const seat = Math.max(0, tip - 5 - width - petWidth);
    for (const [at, height] of [
      [0.04, 0.34],
      [0.13, 0.22],
    ]) {
      const x = Math.round(cols * at);
      // On narrow screens the smaller tree would stand on the traveler, so it stays out.
      if (at > 0.1 && x + rows * height * 0.3 >= seat) continue;
      paintSpruce(base, rng, x, ledge[x] + 1, Math.round(rows * height), 0.9);
    }
    if (this.figure) this.traveler = figureAt(FIGURES[this.figure], cols, rows, seat, ledge[seat + Math.floor(width / 2)]);
    if (pet) this.companion = figureAt(pet, cols, rows, seat + width, ledge[seat + width + Math.floor(petWidth / 2)]);
    this.aurora = true;
  }

  /** Puts the moon where the sky is most open, so nothing covers it at any width. */
  private placeMoon(aim: number) {
    const { cols, rows, horizon } = this;
    const radius = Math.max(2, Math.round(rows * 0.06));
    const rx = radius / CELL_ASPECT;
    let best = { x: Math.round(cols * aim), y: radius + 1, score: -Infinity };
    for (let y = radius + 1; y <= horizon * 0.55; y++) {
      for (let x = Math.ceil(rx) + 1; x < cols - rx - 1; x++) {
        let open = 0;
        let total = 0;
        for (let dy = -radius - 1; dy <= radius + 1; dy++) {
          for (let dx = -Math.ceil(rx) - 1; dx <= Math.ceil(rx) + 1; dx++) {
            if ((dx / (rx + 1)) ** 2 + (dy / (radius + 1)) ** 2 > 1 || y + dy < 0) continue;
            total++;
            if (this.isSky((y + dy) * cols + x + dx)) open++;
          }
        }
        const score = open / total - 0.3 * Math.abs(x / cols - aim) - 0.2 * (y / rows);
        if (score > best.score) best = { x, y, score };
      }
    }
    return { x: best.x, y: best.y, radius };
  }

  private buildMoon() {
    const { x: mx, y: my, radius } = this.moon;
    const rx = radius / CELL_ASPECT;
    for (let y = my - radius; y <= my + radius; y++) {
      for (let x = Math.floor(mx - rx); x <= Math.ceil(mx + rx); x++) {
        const dx = (x - mx) / rx;
        const dy = (y - my) / radius;
        if (dx * dx + dy * dy > 1 || x < 0 || y < 0 || x >= this.cols) continue;
        const i = y * this.cols + x;
        if (!this.isSky(i)) continue;
        const shade = clamp(1 - 0.35 * (dx + dy + 1) * 0.5 - 0.3 * noise2(x * 0.7, y * 0.9), 0.35, 1);
        this.moonCells.push({ i, ch: "o0O@".charCodeAt(Math.min(3, Math.floor(shade * 4))), c: scale(MOON, shade) });
      }
    }
  }

  /** Runs the scene for a few seconds so snow, fire and smoke are already going on the first frame. */
  warmUp(s: WinterSettings) {
    for (let i = 0; i < 90; i++) this.step(1 / 30, s);
  }

  step(dt: number, s: WinterSettings) {
    const sky = dt * s.speed;
    const part = (p: Part) => sky * s.speeds[p];
    this.t += sky;
    for (const p of PARTS) this.clock[p] += part(p);
    this.windNow = s.wind * (0.55 + 0.9 * noise1(this.t * 0.25));
    this.fogDrift += part("fog") * this.windNow * 0.5;
    const fire = this.fire;
    if (fire) {
      this.fireClock += part("fire") * FIRE_HZ;
      while (this.fireClock >= 1) {
        this.fireClock -= 1;
        this.stepFire(fire, s);
      }
      const k = Math.min(1, part("fire") * 18);
      for (let i = 0; i < fire.heat.length; i++) fire.shown[i] += (fire.heat[i] - fire.shown[i]) * k;
      this.stepEmbers(fire, part("fire"), s);
    }
    if (this.cabin) this.stepSmoke(this.cabin, part("fire"), s);
    this.stepSnow(part("snow"), s);
  }

  private stepFire(fire: Fire, s: WinterSettings) {
    const { w: fw, h: fh, heat } = fire;
    const rng = this.rng;
    const center = (fw - 1) / 2;
    const strength = s.fire / DEFAULT_SETTINGS.fire;
    for (let x = 0; x < fw; x++) {
      const d = Math.abs(x - center) / (fw / 2);
      const profile = Math.max(0, 1 - d ** 1.6);
      const gate = 0.55 + 0.9 * noise1(this.clock.fire * 4 + x * 0.8);
      heat[(fh - 1) * fw + x] = Math.min(1.6, 1.3 * profile * strength * gate * (0.8 + 0.4 * rng.next()));
    }
    const lean = this.windNow > 0.8 ? 1 : this.windNow < -0.8 ? -1 : 0;
    const decay = 1.0 / fh;
    for (let y = 0; y < fh - 1; y++) {
      for (let x = 0; x < fw; x++) {
        const roll = rng.next();
        let sx = x + (roll < 0.28 ? -1 : roll > 0.72 ? 1 : 0);
        if (lean && rng.next() < 0.2) sx -= lean;
        sx = clamp(sx, 0, fw - 1);
        const below = heat[(y + 1) * fw + sx];
        const edge = (0.02 * Math.abs(x - center)) / (fw / 2);
        heat[y * fw + x] = Math.max(0, below - decay * (0.45 + rng.next()) - edge);
      }
    }
  }

  private stepEmbers(fire: Fire, dt: number, s: WinterSettings) {
    const rng = this.rng;
    this.emberClock += dt * s.fire * 4;
    while (this.emberClock >= 1 && this.embers.length < 80) {
      this.emberClock -= 1;
      this.embers.push({
        x: fire.x + (rng.next() - 0.5) * fire.w * 0.6,
        y: fire.y - 2 - rng.next() * fire.h * 0.5,
        vx: (rng.next() - 0.5) * 2,
        vy: -(4 + rng.next() * 6),
        life: 1 + rng.next() * 1.5,
        age: 0,
      });
    }
    this.emberClock = Math.min(this.emberClock, 1);
    for (const e of this.embers) {
      e.age += dt;
      e.x += (e.vx + this.windNow * 0.8) * dt;
      e.y += e.vy * dt;
      e.vx += (rng.next() - 0.5) * 6 * dt;
    }
    this.embers = this.embers.filter((e) => e.age < e.life && e.y > 0);
  }

  private stepSmoke(cabin: Cabin, dt: number, s: WinterSettings) {
    const rng = this.rng;
    this.puffClock += dt * 6 * (s.fire / DEFAULT_SETTINGS.fire);
    while (this.puffClock >= 1 && this.puffs.length < 160) {
      this.puffClock -= 1;
      this.puffs.push({ x: cabin.chimneyX + (rng.next() - 0.5) * 0.8, y: cabin.chimneyY, age: 0, life: 4 + rng.next() * 3, phase: rng.next() * 7 });
    }
    this.puffClock = Math.min(this.puffClock, 1);
    for (const p of this.puffs) {
      p.age += dt;
      const a = p.age / p.life;
      p.y -= (1.8 - a * 0.8) * dt;
      p.x += (this.windNow * (0.25 + a) * 0.9 + Math.sin(this.clock.fire * 0.9 + p.phase) * 0.4) * dt;
    }
    this.puffs = this.puffs.filter((p) => p.age < p.life && p.y > 0);
  }

  private stepSnow(dt: number, s: WinterSettings) {
    const { cols, rows, horizon, rng } = this;
    const target = Math.round(cols * rows * 0.03 * s.snow);
    const landing = (z: number) => horizon + z * (rows - horizon);
    // New flakes start anywhere along their fall, so more snow thickens evenly instead of arriving as one band; most are small and far.
    while (this.flakes.length < target) {
      const z = 0.2 + 0.8 * rng.next() ** 1.5;
      this.flakes.push({ x: rng.next() * cols, y: rng.next() * landing(z), z, phase: rng.next() * 7 });
    }
    if (this.flakes.length > target) this.flakes.length = target;
    for (const f of this.flakes) {
      f.y += (1.5 + 5 * f.z) * dt;
      f.x += (this.windNow * (0.5 + f.z) * 1.2 + Math.sin(this.clock.snow * 1.3 + f.phase) * 0.6 * f.z) * dt;
      f.x = ((f.x % cols) + cols) % cols;
      if (f.y > landing(f.z)) {
        f.y = -rng.next() * 2;
        f.x = rng.next() * cols;
      }
    }
  }

  private glowLevel(s: WinterSettings): number {
    if (!s.glow) return 0;
    const strength = s.fire / DEFAULT_SETTINGS.fire;
    if (this.cabin) return strength * (0.6 + 0.15 * noise1(this.clock.fire * 2.5));
    const fire = this.fire;
    if (!fire) return 0;
    let base = 0;
    for (let x = 0; x < fire.w; x++) base += fire.shown[(fire.h - 1) * fire.w + x];
    return strength * (0.8 + 0.35 * noise1(this.clock.fire * 7)) * Math.min(1.2, (base / fire.w) * 2.2);
  }

  /** Fills `ch` and the colors for the current moment. */
  compose(s: WinterSettings) {
    const { ch, r, g, b, t, base } = this;
    ch.set(base.ch);
    r.set(base.r);
    g.set(base.g);
    b.set(base.b);

    for (const star of this.stars) {
      const k = 0.55 + 0.45 * Math.sin(t * star.rate + star.phase);
      r[star.i] *= k;
      g[star.i] *= k;
      b[star.i] *= k;
    }
    if (this.aurora) this.composeAurora();
    if (s.moon) {
      for (const m of this.moonCells) {
        ch[m.i] = m.ch;
        [r[m.i], g[m.i], b[m.i]] = m.c;
      }
    }
    this.composeFog();

    const glow = this.glowLevel(s);
    if (glow > 0) {
      for (let i = 0; i < ch.length; i++) {
        const w = this.glowWeight[i] * glow;
        if (w < 0.01 || ch[i] === SPACE) continue;
        const lift = w * (0.6 + (r[i] + g[i] + b[i]) / 3);
        r[i] += WARM[0] * lift;
        g[i] += WARM[1] * lift;
        b[i] += WARM[2] * lift;
      }
    }

    if (this.traveler && s.traveler) this.composeFigure(this.traveler, glow);
    if (this.companion && s.companion) this.composeFigure(this.companion, glow);
    if (this.cabin) {
      const level = Math.min(1, s.fire / DEFAULT_SETTINGS.fire);
      for (const i of this.cabin.windows) {
        const c = mix(scale(WINDOW, 0.12), WINDOW, level * (0.85 + 0.15 * noise1(this.clock.fire * 3 + i * 0.01)));
        [r[i], g[i], b[i]] = c;
      }
      this.composePuffs();
    }
    if (this.fire) this.composeFire(this.fire);
    if (this.water) this.composeReflection(this.water);
    this.composeSnow(glow);
  }

  private put(x: number, y: number, code: number, c: Rgb) {
    x = Math.floor(x);
    y = Math.floor(y);
    if (x < 0 || x >= this.cols || y < 0 || y >= this.rows) return;
    const i = y * this.cols + x;
    this.ch[i] = code;
    [this.r[i], this.g[i], this.b[i]] = c;
  }

  /** Drawn after the glow so firelight catches only the side facing the fire, keeping the figure's shape. */
  private composeFigure(figure: Figure, glow: number) {
    const { cols, ch, r, g, b } = this;
    const pulse = 0.65 + 0.35 * Math.sin(this.t * 2);
    // A second pose, such as a wagging tail, flips in for about a second and a half out of every five.
    const cells = figure.alt && this.t % 5 < 1.5 && Math.floor(this.t * 6) % 2 === 1 ? figure.alt : figure.cells;
    for (const cell of cells) {
      const c = cell.glows ? scale(cell.c, pulse) : cell.c;
      const w = this.glowWeight[cell.i] * glow * (cell.i % cols > figure.center ? 0.9 : 0.2);
      ch[cell.i] = cell.code;
      r[cell.i] = c[0] + WARM[0] * w;
      g[cell.i] = c[1] + WARM[1] * w;
      b[cell.i] = c[2] + WARM[2] * w;
    }
    if (figure.scarf) this.composeScarf(figure, figure.scarf, glow);
  }

  /** A scarf's loose ends, blown by the wind of this moment, gusts included. */
  private composeScarf(figure: Figure, scarf: { x: number; y: number; c: Rgb }, glow: number) {
    const { cols, rows, ch, r, g, b } = this;
    for (const end of scarfEnds(this.windNow, this.t)) {
      const x = scarf.x + end.dx;
      const y = scarf.y + end.dy;
      if (x < 0 || x >= cols || y < 0 || y >= rows) continue;
      const i = y * cols + x;
      const w = this.glowWeight[i] * glow * (x > figure.center ? 0.9 : 0.2);
      ch[i] = end.code;
      r[i] = scarf.c[0] * end.shade + WARM[0] * w;
      g[i] = scarf.c[1] * end.shade + WARM[1] * w;
      b[i] = scarf.c[2] * end.shade + WARM[2] * w;
    }
  }

  /** Curtains of light: a bright, wavy lower edge with faint rays rising from it. */
  private composeAurora() {
    const { cols, rows, ch, r, g, b } = this;
    const t = this.clock.aurora;
    let total = 0;
    for (let x = 0; x < cols; x++) {
      const strength = (0.35 + 0.65 * noise1(x * 0.03 - t * 0.2)) * (0.65 + 0.35 * Math.sin(x * 0.011 + t * 0.09));
      const bottom = rows * (0.24 + 0.07 * Math.sin(x * 0.025 + t * 0.1) + 0.05 * Math.sin(x * 0.07 - t * 0.17));
      const ray = 0.3 + 0.7 * noise1(x * 0.5 + t * 0.6) ** 1.2;
      const height = rows * 0.16 * (0.7 + 0.6 * ray);
      for (let y = Math.max(0, Math.floor(bottom - height)); y <= Math.min(this.groundTop[x] - 1, Math.ceil(bottom)); y++) {
        const i = y * cols + x;
        if (!this.isSky(i)) continue;
        const v = clamp((bottom - y) / height, 0, 1);
        const level = Math.min(1, 1.4 * strength * ray * (v < 0.1 ? 0.5 + v * 5 : (1 - v) ** 1.6));
        if (level < 0.08) continue;
        total += level;
        ch[i] = (level > 0.5 ? "|" : level > 0.3 ? ":" : level > 0.15 ? "'" : ".").charCodeAt(0);
        [r[i], g[i], b[i]] = scale(mix(AURORA_LOW, AURORA_HIGH, clamp(v * 1.4, 0, 1)), Math.min(1, 0.4 + level * 1.2));
      }
    }
    // The snow picks up a little of the green.
    const lift = clamp(total / (cols * rows * 0.02), 0, 1) * 0.12;
    for (let x = 0; x < cols; x++) {
      for (let y = this.groundTop[x]; y < rows; y++) {
        const i = y * cols + x;
        if (ch[i] === SPACE) continue;
        g[i] += lift;
        b[i] += lift * 0.4;
      }
    }
  }

  private composeFog() {
    const { cols, rows, ch, r, g, b, horizon } = this;
    const t = this.clock.fog;
    const fogTop = horizon - 4;
    const fogBottom = horizon + Math.round(rows * 0.15);
    for (let y = Math.max(0, fogTop); y < Math.min(rows, fogBottom); y++) {
      const band = 1 - Math.abs(y - (horizon + 1)) / ((fogBottom - fogTop) / 2);
      if (band <= 0) continue;
      for (let x = 0; x < cols; x++) {
        const f = band * noise2((x - this.fogDrift) * 0.06, y * 0.3 + t * 0.05) * 0.45;
        const i = y * cols + x;
        if (ch[i] === SPACE) {
          if (f < 0.2) continue;
          ch[i] = "~".charCodeAt(0);
          [r[i], g[i], b[i]] = scale(HAZE, f * 1.6);
          continue;
        }
        r[i] += (HAZE[0] * 1.6 - r[i]) * f;
        g[i] += (HAZE[1] * 1.6 - g[i]) * f;
        b[i] += (HAZE[2] * 1.6 - b[i]) * f;
      }
    }
  }

  private composeFire(fire: Fire) {
    const left = fire.x - Math.floor(fire.w / 2);
    const top = fire.y - fire.h;
    for (let y = 0; y < fire.h; y++) {
      for (let x = 0; x < fire.w; x++) {
        const h = Math.min(1, fire.shown[y * fire.w + x]);
        if (h < 0.06) continue;
        this.put(left + x, top + y, FIRE_CHARS.charCodeAt(Math.min(FIRE_CHARS.length - 1, Math.floor(h * FIRE_CHARS.length))), fireColor(h));
      }
    }
    for (const e of this.embers) {
      const fade = 1 - e.age / e.life;
      this.put(e.x, e.y, (fade > 0.6 ? "*" : fade > 0.3 ? "'" : ".").charCodeAt(0), fireColor(0.3 + fade * 0.5));
    }
  }

  private composePuffs() {
    for (const p of this.puffs) {
      const a = p.age / p.life;
      const code = (a < 0.15 ? "o" : a < 0.5 ? "O" : a < 0.8 ? "o" : ".").charCodeAt(0);
      const c = scale(SMOKE, 0.75 * (1 - a) + 0.1);
      this.put(p.x, p.y, code, c);
      if (a > 0.35 && a < 0.8) this.put(p.x + 1, p.y, code, scale(c, 0.8));
    }
  }

  /** Still water shows the scene above it upside down, broken up by slow ripples. */
  private composeReflection(water: Water) {
    const { cols, ch, r, g, b } = this;
    const t = this.clock.water;
    for (let y = water.top; y < water.bottom; y++) {
      const k = y - water.top;
      const sy = water.top - 1 - k;
      if (sy < 0) break;
      const sway = Math.sin(y * 1.3 + t * 1.6) * (0.3 + k * 0.04);
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        if (!water.mask[i]) continue;
        const sx = clamp(Math.round(x + sway + (noise2(x * 0.15, y * 0.6 + t * 0.5) - 0.5) * 1.5), 0, cols - 1);
        const si = sy * cols + sx;
        if (ch[si] === SPACE || noise2(x * 0.3 + t * 0.8, y * 1.1) < 0.18) continue;
        ch[i] = MIRROR_CODES[ch[si]];
        r[i] = r[si] * 0.6 + 0.02;
        g[i] = g[si] * 0.6 + 0.04;
        b[i] = b[si] * 0.65 + 0.08;
      }
    }
  }

  private composeSnow(glow: number) {
    for (const f of this.flakes) {
      const x = Math.floor(f.x);
      const y = Math.floor(f.y);
      if (x < 0 || x >= this.cols || y < 0 || y >= this.rows) continue;
      const w = this.glowWeight[y * this.cols + x] * glow;
      const level = 0.4 + 0.6 * f.z;
      const code = (f.z < 0.45 ? "." : f.z < 0.75 ? "*" : "o").charCodeAt(0);
      this.put(x, y, code, [SNOW[0] * level + WARM[0] * w, SNOW[1] * level + WARM[1] * w, SNOW[2] * level + WARM[2] * w]);
    }
  }
}
