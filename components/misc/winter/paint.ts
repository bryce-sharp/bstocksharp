import type { Rng } from "@/components/games/daily";

// The still parts of a winter scene, painted once per screen size into a grid of text cells.

export type Rgb = [number, number, number];

/** Width of a text cell divided by its height, for round shapes. */
export const CELL_ASPECT = 0.6;
export const SPACE = 32;

export const SNOW: Rgb = [0.86, 0.9, 1];
export const HAZE: Rgb = [0.22, 0.27, 0.38];
export const WARM: Rgb = [1, 0.55, 0.2];
export const MOON: Rgb = [0.98, 0.95, 0.82];
export const WINDOW: Rgb = [1, 0.82, 0.45];
const PINE: Rgb = [0.2, 0.4, 0.3];
const BARK: Rgb = [0.38, 0.28, 0.2];
const LOG: Rgb = [0.5, 0.3, 0.15];
const SHADOW_SNOW: Rgb = [0.42, 0.48, 0.7];
const ROCK: Rgb = [0.2, 0.22, 0.28];
const WATER: Rgb = [0.2, 0.27, 0.42];

export const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const scale = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Smooth value noise in 0..1. */
export function noise1(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return hash(i) * (1 - u) + hash(i + 1) * u;
}

export function noise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const u = x - ix;
  const v = y - iy;
  const su = u * u * (3 - 2 * u);
  const sv = v * v * (3 - 2 * v);
  const n = (a: number, b: number) => hash(a + b * 57);
  const top = n(ix, iy) * (1 - su) + n(ix + 1, iy) * su;
  const bottom = n(ix, iy + 1) * (1 - su) + n(ix + 1, iy + 1) * su;
  return top * (1 - sv) + bottom * sv;
}

/** Which painter last wrote each cell: open sky, a star, or anything else. */
export const Layer = { Empty: 0, Star: 1, Solid: 2 } as const;
type LayerId = (typeof Layer)[keyof typeof Layer];

/** A grid of text cells, each with a character code and a color. */
export class Grid {
  readonly cols: number;
  readonly rows: number;
  readonly ch: Uint8Array;
  readonly r: Float32Array;
  readonly g: Float32Array;
  readonly b: Float32Array;
  readonly layer: Uint8Array;

  constructor(cols: number, rows: number) {
    this.cols = cols;
    this.rows = rows;
    const n = cols * rows;
    this.ch = new Uint8Array(n).fill(SPACE);
    this.r = new Float32Array(n);
    this.g = new Float32Array(n);
    this.b = new Float32Array(n);
    this.layer = new Uint8Array(n);
  }

  inside(x: number, y: number) {
    return x >= 0 && y >= 0 && x < this.cols && y < this.rows;
  }

  isEmpty(x: number, y: number) {
    return this.inside(x, y) && this.ch[y * this.cols + x] === SPACE;
  }

  put(x: number, y: number, ch: string, c: Rgb, layer: LayerId = Layer.Solid) {
    x = Math.round(x);
    y = Math.round(y);
    if (!this.inside(x, y)) return;
    const i = y * this.cols + x;
    this.ch[i] = ch.charCodeAt(0);
    this.r[i] = c[0];
    this.g[i] = c[1];
    this.b[i] = c[2];
    this.layer[i] = layer;
  }
}

export type Star = { i: number; rate: number; phase: number };

/** Stars on the open sky above each column's ground. */
export function paintStars(grid: Grid, rng: Rng, groundTop: Int16Array): Star[] {
  const stars: Star[] = [];
  for (let x = 0; x < grid.cols; x++) {
    for (let y = 0; y < groundTop[x]; y++) {
      if (!grid.isEmpty(x, y) || rng.next() > 0.03 * (1 - (y / groundTop[x]) * 0.6)) continue;
      const roll = rng.next();
      const ch = roll < 0.55 ? "." : roll < 0.75 ? "'" : roll < 0.9 ? "+" : "*";
      grid.put(x, y, ch, scale([0.85, 0.9, 1], 0.35 + rng.next() * 0.6), Layer.Star);
      stars.push({ i: y * grid.cols + x, rate: 0.6 + rng.next() * 2.5, phase: rng.next() * 7 });
    }
  }
  return stars;
}

/** Snowy ground below each column's top, denser and brighter toward the viewer and near light. */
export function paintGround(grid: Grid, rng: Rng, groundTop: Int16Array, lit: Float32Array, water?: Uint8Array) {
  const { cols, rows } = grid;
  const highest = Math.min(...groundTop);
  const far = "..-.";
  const near = "_=-~.";
  for (let x = 0; x < cols; x++) {
    for (let y = groundTop[x]; y < rows; y++) {
      const i = y * cols + x;
      if (water?.[i]) continue;
      const u = (y - highest) / Math.max(1, rows - highest);
      if (rng.next() > 0.15 + 0.45 * u + lit[i] * 0.4) continue;
      const set = rng.next() < u ? near : far;
      grid.put(x, y, set[rng.int(set.length)], scale(mix(HAZE, SNOW, u), 0.3 + 0.5 * u));
    }
  }
}

const RAMP = " .:-=+*#%@";
/** Needles, darkest first: upward strokes like the old hand-drawn trees. */
const NEEDLE_CHARS = ":^^A";
const NEEDLES: Rgb = [0.2, 0.46, 0.3];

export type SpruceLook = { snow: boolean; haze: Rgb };
const WINTER_SPRUCE: SpruceLook = { snow: true, haze: HAZE };

/** A tall spruce shaded like an image turned into text: drooping tiers with snow on top (unless `look` says not) and green needles below, sloped edges. */
export function paintSpruce(grid: Grid, rng: Rng, bx: number, by: number, h: number, depth: number, taken?: Uint8Array, look = WINTER_SPRUCE) {
  const trunkRows = Math.max(1, Math.round(h * (0.07 + rng.next() * 0.05)));
  const crown = h - trunkRows;
  const tiers = clamp(Math.round(crown / (2.6 + rng.next() * 1.2)), 2, 18);
  const spacing = crown / (tiers + 0.6);
  const half = crown * (0.21 + rng.next() * 0.13);
  const lean = (rng.next() - 0.5) * 0.1 * crown;
  const sag = spacing * (0.5 + rng.next() * 0.5);
  const snowy = 0.28 + rng.next() * 0.17;
  const stagger = 0.2 + rng.next() * 0.2;
  const seed = rng.next() * 1000;
  const reach = Array.from({ length: tiers }, (_, i) => {
    const r = half * (0.08 + 0.92 * ((i + 1) / tiers) ** 0.95);
    return [r * (0.8 + 0.35 * rng.next()), r * (0.8 + 0.35 * rng.next())];
  });
  // Ragged branch tips: each tier side's reach per quarter row, over the rows the tier can cover.
  const tips = reach.map(([left, right], i) =>
    [left, right].map((r, side) =>
      Float32Array.from(
        { length: Math.ceil((sag + (1.2 + stagger) * spacing) * 4) + 8 },
        (_, k) => r * (0.8 + 0.4 * noise1(seed + i * 5.3 + side * 50 + k * 0.35)),
      ),
    ),
  );
  const axis = (y: number) => lean * (1 - y / crown);
  const first = (y: number) => Math.max(0, Math.floor((y - sag) / spacing - 1.1 - stagger));

  // Where a point sits inside tier i: rows below the tier's upper surface, and the tier's thickness there.
  const inTier = (i: number, x: number, y: number) => {
    const dx = x - axis(y);
    const side = dx < 0 ? 0 : 1;
    const u = Math.abs(dx) / Math.max(0.5, tips[i][side][clamp(Math.floor((y - i * spacing) * 4) + 4, 0, tips[i][side].length - 1)]);
    const upper = (i + stagger * clamp(dx + 0.5, 0, 1)) * spacing + sag * u ** 1.6;
    const thick = spacing * (1.1 - 0.6 * u * u);
    return u <= 1 && y >= upper && y <= upper + thick ? { below: y - upper, thick } : null;
  };

  const sample = (x: number, y: number): { c: Rgb; b: number } | null => {
    const lit = clamp((axis(y) - x) / half, -1, 1);
    for (let i = first(y); i < tiers && i * spacing <= y; i++) {
      const at = inTier(i, x, y);
      if (!at) continue;
      const shaded = i > 0 && (inTier(i - 1, x - 0.5, y - 0.45) || inTier(i - 1, x - 1, y - 0.9)) ? 1 : 0;
      const snowDepth = clamp(spacing * snowy, 0.6, 1.3) * (0.55 + 0.9 * noise2(seed + x * 0.9, i * 3.7));
      if (look.snow && at.below < snowDepth) {
        const b = 0.9 + 0.12 * lit - 0.15 * (at.below / snowDepth) - 0.15 * shaded;
        return { c: mix(SHADOW_SNOW, SNOW, clamp(b, 0, 1)), b };
      }
      const grain = 0.12 * (noise2(seed + x * 1.7, y * 1.1) - 0.5);
      return { c: NEEDLES, b: 0.4 + 0.14 * lit + grain - 0.16 * (at.below / at.thick) - 0.12 * shaded };
    }
    return Math.abs(x - axis(y)) < 0.25 + h * 0.008 && y > crown * 0.3 ? { c: BARK, b: 0.4 + 0.1 * lit } : null;
  };

  const top = by - h;
  for (let row = 0; row < h; row++) {
    const lowest = Math.min(tiers - 1, Math.floor((row + 1) / spacing));
    const width = Math.ceil(Math.max(...reach[lowest]) * 1.2 + Math.abs(lean)) + 1;
    const line: { x: number; ch: string; c: Rgb }[] = [];
    for (let cx = -width; cx <= width; cx++) {
      const cell = grid.inside(bx + cx, top + row) ? (top + row) * grid.cols + bx + cx : -1;
      if (cell < 0 || taken?.[cell]) continue;
      let hits = 0;
      let bark = 0;
      let needles = 0;
      let b = 0;
      const sum: Rgb = [0, 0, 0];
      for (let sy = 0; sy < 3; sy++) {
        for (let sx = 0; sx < 2; sx++) {
          const s = sample(cx + (sx + 0.5) / 2 - 0.5, row + (sy + 0.5) / 3);
          if (!s) continue;
          hits++;
          if (s.c === BARK) bark++;
          if (s.c === NEEDLES) needles++;
          b += s.b;
          for (let k = 0; k < 3; k++) sum[k] += s.c[k];
        }
      }
      const cover = hits / 6;
      if (cover < 0.35) continue;
      const lum = clamp((b / hits) * (0.6 + 0.4 * cover), 0, 1) ** 0.8;
      const c = scale(mix(look.haze, scale(sum, 1 / hits), depth), (0.4 + 0.6 * depth) * (0.7 + 0.6 * lum));
      const ch =
        bark > hits / 2
          ? "|"
          : needles > hits / 2
            ? NEEDLE_CHARS[clamp(Math.floor(lum * 1.6 * NEEDLE_CHARS.length), 0, NEEDLE_CHARS.length - 1)]
            : RAMP[Math.max(4, Math.round(lum * (RAMP.length - 1)))];
      line.push({ x: cx, ch, c });
      if (taken) taken[cell] = 1;
    }
    // Outermost cells slope like drooping branches, unless a nearer tree hides that side; a lone top cell is the tip.
    const leftmost = line[0];
    const rightmost = line[line.length - 1];
    const hidden = (x: number) => !!taken && grid.inside(bx + x, top + row) && taken[(top + row) * grid.cols + bx + x] === 1;
    if (leftmost && leftmost.ch !== "|" && !hidden(leftmost.x - 1)) leftmost.ch = leftmost === rightmost ? "^" : "/";
    if (rightmost && rightmost !== leftmost && rightmost.ch !== "|" && !hidden(rightmost.x + 1)) rightmost.ch = "\\";
    for (const cell of line) grid.put(bx + cell.x, top + row, cell.ch, cell.c);
    const left = leftmost?.x ?? Infinity;
    const right = rightmost?.x ?? -Infinity;
    // A one-cell gap keeps a near tree's outline clear of the trees behind it.
    if (depth > 0.3 && left <= right) {
      for (const x of [bx + left - 1, bx + right + 1]) {
        if (!grid.inside(x, top + row) || taken?.[(top + row) * grid.cols + x]) continue;
        grid.put(x, top + row, " ", look.haze);
        if (taken) taken[(top + row) * grid.cols + x] = 1;
      }
    }
  }
}

/**
 * A mountain range resting on row `base` (painted down to `floor` when given), its tallest peak near row `peak`. Light comes from the left, so slopes
 * rising to the right are bright snow and the others blue shadow; dark trees line the foot of nearer ranges.
 */
export function paintMountains(grid: Grid, rng: Rng, o: { base: number; peak: number; depth: number; freq: number; floor?: number }) {
  const { cols } = grid;
  const seed = rng.next() * 1000;
  const ridge: number[] = [];
  for (let x = 0; x < cols; x++) {
    const n = 0.55 * noise1(seed + x * o.freq) + 0.3 * noise1(seed + 50 + x * o.freq * 2.3) + 0.15 * noise1(seed + 90 + x * o.freq * 5.1);
    ridge.push(o.base - (o.base - o.peak) * clamp((n - 0.2) / 0.65, 0, 1) ** 1.3);
  }
  const sunny = scale(mix(HAZE, SNOW, 0.35 + 0.65 * o.depth), 0.5 + 0.45 * o.depth);
  const shadow = scale(mix(HAZE, SHADOW_SNOW, o.depth), 0.45 + 0.4 * o.depth);
  const rock = scale(ROCK, 0.6 + 0.4 * o.depth);
  const pines = scale(mix(HAZE, PINE, o.depth), 0.3 + 0.3 * o.depth);
  for (let x = 0; x < cols; x++) {
    const top = Math.round(ridge[x]);
    const floor = o.floor ?? o.base;
    if (top >= floor) continue;
    const slope = (ridge[x + 1] ?? ridge[x]) - (ridge[x - 1] ?? ridge[x]);
    const lit = slope < 0;
    const height = Math.max(1, o.base - top);
    const snowDepth = height * (0.3 + 0.4 * noise1(seed + 200 + x * 0.45)) + 1;
    const treeLine = o.depth > 0.4 ? height * (0.55 + 0.2 * noise1(seed + 300 + x * 0.3)) : Infinity;
    for (let y = top; y < floor; y++) {
      const d = y - top;
      const pick = rng.next();
      if (d === 0) grid.put(x, y, slope < -0.5 ? "/" : slope > 0.5 ? "\\" : "^", lit ? sunny : shadow);
      else if (d > treeLine) grid.put(x, y, pick < 0.6 ? "^" : "A", scale(pines, 0.8 + 0.4 * rng.next()));
      else if (d < snowDepth) {
        const streak = noise2(seed + x * 0.9, y * 0.2);
        if (lit) grid.put(x, y, streak > 0.5 ? "@%#"[Math.floor(pick * 3)] : "*+:"[Math.floor(pick * 3)], scale(sunny, 0.75 + 0.35 * streak));
        else grid.put(x, y, ":;.'"[Math.floor(pick * 4)], scale(shadow, 0.7 + 0.4 * streak));
      } else grid.put(x, y, pick < 0.5 ? "." : ":", rock);
    }
  }
}

/** Water cells take reflections; a few dashes give the surface some texture. */
export function paintWater(grid: Grid, rng: Rng, water: Uint8Array, top: number, bottom: number) {
  for (let i = 0; i < water.length; i++) {
    if (!water[i]) continue;
    const y = Math.floor(i / grid.cols);
    const u = (y - top) / Math.max(1, bottom - top);
    const roll = rng.next();
    if (roll < 0.1) grid.put(i % grid.cols, y, roll < 0.03 ? "~" : "-", scale(WATER, 0.5 + 0.5 * u));
    else grid.put(i % grid.cols, y, " ", WATER);
  }
}

export type Cabin = { windows: number[]; chimneyX: number; chimneyY: number; left: number; right: number; top: number };
export type CabinSize = { gable: number; wall: number; depth: number };

/** Where a three-quarter view cabin's parts fall, from the front wall's left edge and the ground row. */
export function cabinShape(x0: number, groundY: number, o: CabinSize) {
  const apexX = x0 + o.gable - 1;
  const wallTop = groundY - o.wall;
  const frontRight = apexX + o.gable;
  return { apexX, apexY: wallTop - o.gable, wallTop, frontLeft: x0, frontRight, sideLeft: frontRight + 1, sideRight: frontRight + o.depth };
}

/**
 * A log cabin seen from three quarters: a gable front facing the light with the door, a shaded side wall with lit
 * windows running back, a deep snowy roof, a stone chimney, icicles and a woodpile.
 */
export function paintCabin(grid: Grid, rng: Rng, x0: number, groundY: number, o: CabinSize): Cabin {
  const k = cabinShape(x0, groundY, o);
  const windows: number[] = [];
  const glass = (x: number, y: number, ch: string) => {
    grid.put(x, y, ch, WINDOW);
    if (grid.inside(x, y)) windows.push(y * grid.cols + x);
  };
  const front = scale(LOG, 0.95);
  const side = scale(LOG, 0.5);
  const logEnd: Rgb = [0.8, 0.64, 0.45];
  const stone: Rgb = [0.5, 0.48, 0.46];

  for (let y = k.wallTop; y < groundY; y++) {
    const course = (y - k.wallTop) % 2 === 0;
    for (let x = k.frontLeft; x <= k.sideRight; x++) {
      if (x === k.frontLeft || x === k.frontRight) grid.put(x, y, course ? "o" : "=", scale(logEnd, x === k.frontLeft ? 1 : 0.75));
      else if (x === k.sideRight) grid.put(x, y, "|", scale(side, 0.8));
      else grid.put(x, y, course ? "=" : "-", scale(x < k.frontRight ? front : side, 0.85 + 0.3 * rng.next()));
    }
  }

  const doorX = k.apexX;
  const doorH = clamp(Math.round(o.wall * 0.75), 2, o.wall - 1);
  for (let y = groundY - doorH; y < groundY; y++) {
    grid.put(doorX - 1, y, "|", scale(LOG, 0.6));
    grid.put(doorX, y, y === groundY - Math.ceil(doorH / 2) ? "." : "#", scale(LOG, y === groundY - Math.ceil(doorH / 2) ? 0.9 : 0.28));
    grid.put(doorX + 1, y, "#", scale(LOG, 0.28));
    grid.put(doorX + 2, y, "|", scale(LOG, 0.6));
  }
  for (let x = doorX - 1; x <= doorX + 2; x++) grid.put(x, groundY - doorH - 1, "_", scale(LOG, 0.6));
  if (doorX - 2 > k.frontLeft) glass(doorX - 2, groundY - doorH, "*");

  const panes = o.depth >= 24 ? 3 : 2;
  const paneRows = o.wall >= 6 ? 2 : 1;
  for (let n = 0; n < panes; n++) {
    const wx = k.sideLeft + Math.round(((n + 0.5) * o.depth) / panes) - 2;
    for (let y = k.wallTop + 1; y < k.wallTop + 1 + paneRows; y++) {
      grid.put(wx, y, "[", scale(LOG, 0.8));
      glass(wx + 1, y, "#");
      glass(wx + 2, y, "#");
      grid.put(wx + 3, y, "]", scale(LOG, 0.8));
    }
  }

  for (let j = 0; j < o.gable; j++) {
    const y = k.apexY + j;
    const left = k.apexX - j;
    const right = k.apexX + 1 + j;
    for (let x = left; x <= right; x++) {
      if (x === left) grid.put(x, y, "/", SNOW);
      else if (x === right) grid.put(x, y, "\\", scale(SNOW, 0.85));
      else if (x === left + 1 || x === right - 1) grid.put(x, y, "@%"[rng.int(2)], scale(SNOW, 0.9));
      else if (j === Math.round(o.gable * 0.6) && (x === k.apexX || x === k.apexX + 1)) glass(x, y, "#");
      else grid.put(x, y, j % 2 ? "-" : "=", scale(front, 0.8 + 0.25 * rng.next()));
    }
    const start = k.apexX + 2 + j;
    const end = start + o.depth - 1;
    for (let x = start; x <= end; x++) {
      const shade = 0.62 + 0.3 * (1 - j / o.gable) + 0.2 * (noise2(x * 0.5, y * 0.9) - 0.5);
      if (x === end) grid.put(x, y, "\\", scale(SNOW, 0.7));
      else if (j === o.gable - 1) grid.put(x, y, "_", scale(SNOW, 0.7));
      else grid.put(x, y, "@%#*"[rng.int(4)], scale(SNOW, shade));
    }
  }
  for (let x = k.apexX + 1; x <= k.apexX + o.depth; x++) grid.put(x, k.apexY - 1, "_", SNOW);

  const chimX = k.apexX + 2 + Math.round(o.depth * 0.7);
  for (let y = k.apexY - 3; y <= k.apexY; y++) {
    grid.put(chimX, y, "[", stone);
    grid.put(chimX + 1, y, "]", scale(stone, 0.7));
  }
  grid.put(chimX, k.apexY - 4, "_", SNOW);
  grid.put(chimX + 1, k.apexY - 4, "_", SNOW);

  for (let x = k.frontLeft; x <= k.sideRight; x++) if (rng.next() < 0.25) grid.put(x, k.wallTop, "'", scale(SNOW, 0.85));
  for (let y = groundY - 2; y < groundY; y++) {
    for (let x = k.sideRight + 1; x <= k.sideRight + 4; x++) grid.put(x, y, rng.next() < 0.5 ? "o" : "O", scale(logEnd, 0.55 + 0.3 * rng.next()));
  }
  for (let x = k.sideRight + 1; x <= k.sideRight + 4; x++) grid.put(x, groundY - 3, ".", scale(SNOW, 0.8));
  for (let x = k.frontLeft - 2; x <= k.sideRight + 6; x++) {
    if (x < doorX - 1 || x > doorX + 2) grid.put(x, groundY, "@%#"[rng.int(3)], scale(SNOW, 0.85));
  }

  return { windows, chimneyX: chimX + 0.5, chimneyY: k.apexY - 5, left: k.frontLeft - 2, right: k.sideRight + 6, top: k.apexY - 5 };
}

/** A snowy rock ledge: a thick snow cap along each column's top, then dark, cracked rock. */
export function paintLedge(grid: Grid, rng: Rng, tops: Int16Array) {
  const { cols, rows } = grid;
  for (let x = 0; x < cols; x++) {
    const top = tops[x];
    if (top >= rows) continue;
    const slope = (tops[x + 1] ?? rows) - (tops[x - 1] ?? top);
    for (let y = top; y < rows; y++) {
      const d = y - top;
      const pick = rng.next();
      if (d === 0) grid.put(x, y, slope < -1 ? "/" : slope > 1 ? "\\" : "_", SNOW);
      else if (d < 3) grid.put(x, y, "@%#"[Math.floor(pick * 3)], scale(SNOW, 0.85 - d * 0.15));
      else {
        const crack = noise2(x * 0.35, y * 0.5);
        const ch = crack > 0.72 ? (crack > 0.8 ? "/" : "\\") : pick < 0.15 ? "#" : pick < 0.35 ? ":" : pick < 0.6 ? "." : " ";
        grid.put(x, y, ch, scale(ROCK, 0.9 + 0.6 * crack));
      }
    }
  }
}

/** A log fire pit: crossed logs over a ring of split wood. */
export function paintFirePit(grid: Grid, x0: number, y0: number, w: number) {
  const half = Math.floor(w / 2) + 1;
  for (let x = -half; x <= half; x++) {
    grid.put(x0 + x, y0, x % 2 ? "=" : "-", LOG);
    if (Math.abs(x) < half - 1) grid.put(x0 + x, y0 - 1, Math.abs(x) === 1 ? (x < 0 ? "\\" : "/") : "X", scale(LOG, 0.8));
  }
}
