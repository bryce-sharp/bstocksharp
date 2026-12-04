// The engine behind scripts/winter-figures.mts. It shades a figure built from simple shapes, with moonlight from the upper left,
// then turns each text cell into a character by its brightness, like an image-to-ASCII tool, and writes the figure's entry for
// components/misc/winter/figures.ts. Where Python rounding, sums or number formatting are copied below, it is because the figures
// were first drawn with a Python version of this engine; copying them keeps every figure exactly as it was.

import { CELL_ASPECT, type Rgb } from "../components/misc/winter/paint.ts";

/** A shape as a signed distance: negative inside. One row is 1.0 tall and one column CELL_ASPECT wide; y grows downward. */
export type Sdf = (x: number, y: number) => number;

export type Layer = {
  sdf: Sdf;
  color: Rgb;
  /** How far in from the edge the surface still curves away, so larger is rounder. */
  bulge: number;
  /** A dark rim this wide, which keeps overlapping parts apart. */
  edge: number;
  noise: number;
  /** A glowing part ignores the light and shows this color and `char`. */
  glow: Rgb | null;
  char: string | null;
  /** Whether a glowing part pulses in the scene. */
  pulse: boolean;
  /** Whether the part shades the parts drawn before it. */
  casts: boolean;
};

/** A cell set by hand after shading: the row, the column, and its character and color, or null to clear it. */
export type Patch = [row: number, col: number, cell: [string, Rgb] | null];

export type FigureSpec = {
  key: string;
  group: "travelers" | "companions" | "golfers";
  name: string;
  note: string;
  cols: number;
  rows: number;
  layers: Layer[];
  /** Draws the shapes this much larger, in more cells. */
  scale?: number;
  patch?: Patch[];
  /** A second pose, such as a wagging tail, shaded with the first so both share one palette. */
  alt?: Layer[];
  /** More properties for the entry, such as a scarf. */
  extra?: string;
};

const SX = 4;
const SY = 6;
const RAMP = " .:-=+*#%@";
const LETTERS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
const MAX_LINE = 150;

const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);

/** Python's round(): halves go to the even neighbor. */
function pyRound(x: number): number {
  const r = Math.round(x);
  return Math.abs(x - Math.trunc(x)) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

/** Python's sum() of floats, which compensates for rounding (Neumaier). */
function pySum(values: number[]): number {
  let sum = 0;
  let c = 0;
  for (const x of values) {
    const t = sum + x;
    c += Math.abs(sum) >= Math.abs(x) ? sum - t + x : x - t + sum;
    sum = t;
  }
  return c && Number.isFinite(c) ? sum + c : sum;
}

/** Python's f"{v:g}" for numbers between 0 and 1. */
const pyG = (v: number) => String(Number(v.toPrecision(6)));

const LIGHT = (() => {
  const raw = [-0.5, -0.75, 0.6];
  const length = Math.sqrt(pySum(raw.map((v) => v * v)));
  return raw.map((v) => v / length);
})();
const TOWARD_LIGHT = [LIGHT[0] / Math.hypot(LIGHT[0], LIGHT[1]), LIGHT[1] / Math.hypot(LIGHT[0], LIGHT[1])];

/** The middle of a column, in shape units. */
export const cx = (col: number) => (col + 0.5) * CELL_ASPECT;

export const circle =
  (x0: number, y0: number, r: number): Sdf =>
  (x, y) =>
    Math.hypot(x - x0, y - y0) - r;

export const ellipse =
  (x0: number, y0: number, rx: number, ry: number): Sdf =>
  (x, y) =>
    (Math.hypot((x - x0) / rx, (y - y0) / ry) - 1) * Math.min(rx, ry);

export function box(x1: number, y1: number, x2: number, y2: number, r = 0): Sdf {
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const hx = (x2 - x1) / 2 - r;
  const hy = (y2 - y1) / 2 - r;
  return (x, y) => {
    const qx = Math.abs(x - mx) - hx;
    const qy = Math.abs(y - my) - hy;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  };
}

/** A rounded stroke from one point to another. */
export function seg(ax: number, ay: number, bx: number, by: number, r: number): Sdf {
  return (x, y) => {
    const px = x - ax;
    const py = y - ay;
    const ex = bx - ax;
    const ey = by - ay;
    const t = clamp((px * ex + py * ey) / (ex * ex + ey * ey));
    return Math.hypot(px - ex * t, py - ey * t) - r;
  };
}

export function poly(...pts: [number, number][]): Sdf {
  const n = pts.length;
  return (x, y) => {
    let d = (x - pts[0][0]) * (x - pts[0][0]) + (y - pts[0][1]) * (y - pts[0][1]);
    let s = 1;
    let j = n - 1;
    for (let i = 0; i < n; i++) {
      const ex = pts[j][0] - pts[i][0];
      const ey = pts[j][1] - pts[i][1];
      const wx = x - pts[i][0];
      const wy = y - pts[i][1];
      const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey));
      const bx = wx - ex * t;
      const by = wy - ey * t;
      d = Math.min(d, bx * bx + by * by);
      const c1 = y >= pts[i][1];
      const c2 = y < pts[j][1];
      const c3 = ex * wy > ey * wx;
      if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
      j = i;
    }
    return s * Math.sqrt(d);
  };
}

export const union =
  (...fs: Sdf[]): Sdf =>
  (x, y) =>
    Math.min(...fs.map((f) => f(x, y)));

export const cut =
  (a: Sdf, b: Sdf): Sdf =>
  (x, y) =>
    Math.max(a(x, y), -b(x, y));

export function layer(sdf: Sdf, color: Rgb, options: Partial<Omit<Layer, "sdf" | "color">> = {}): Layer {
  return { sdf, color, bulge: 1.2, edge: 0.3, noise: 0.12, glow: null, char: null, pulse: true, casts: false, ...options };
}

function hash01(a: number, b: number, c: number): number {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) % 4294967296;
  h = Math.imul((h ^ (h >>> 13)) >>> 0, 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 0xffffffff;
}

/** The brightness of layer k at a point: lit by the moon, rimmed dark at its edge, shaded by parts in front of it. */
function shade(layers: Layer[], k: number, x: number, y: number): number {
  const L = layers[k];
  const d = L.sdf(x, y);
  const e = 0.02;
  const gx = L.sdf(x + e, y) - L.sdf(x - e, y);
  const gy = L.sdf(x, y + e) - L.sdf(x, y - e);
  const gl = Math.hypot(gx, gy) || 1;
  const rim = clamp(1 - -d / L.bulge) ** 1.5;
  const normal = [(gx / gl) * rim, (gy / gl) * rim, 1 - rim * 0.85];
  const length = Math.sqrt(pySum(normal.map((v) => v * v)));
  const diffuse = Math.max(0, pySum(normal.map((v, i) => (v / length) * LIGHT[i])));
  let b = 0.42 + 0.62 * diffuse;
  if (-d < L.edge) b *= 0.18;
  for (const t of [0.35, 0.7, 1.1]) {
    const qx = x + TOWARD_LIGHT[0] * t;
    const qy = y + TOWARD_LIGHT[1] * t;
    if (layers.some((other, j) => j > k && other.casts && other.sdf(qx, qy) < 0)) {
      b *= 0.55;
      break;
    }
  }
  return b * (1 + L.noise * (hash01(Math.trunc(x * 5), Math.trunc(y * 7), k) - 0.5) * 2);
}

type Shaded = null | { glow: true; color: Rgb; char: string; pulse: boolean } | { glow: false; base: Rgb; lum: number };
type Drawn = null | { ch: string; color: Rgb; pulse: boolean };

/** The figure's art and paint rows, its palette, and the palette letters that pulse. */
function render(layers: Layer[], cols: number, rows: number, scale: number, patch: Patch[]) {
  const total = SX * SY;
  const cells: Shaded[][] = [];
  for (let row = 0; row < rows; row++) {
    const line: Shaded[] = [];
    for (let col = 0; col < cols; col++) {
      const hits: [number, number, number][] = [];
      for (let sy = 0; sy < SY; sy++) {
        for (let sx = 0; sx < SX; sx++) {
          const x = ((col + (sx + 0.5) / SX) * CELL_ASPECT) / scale;
          const y = (row + (sy + 0.5) / SY) / scale;
          for (let k = layers.length - 1; k >= 0; k--) {
            if (layers[k].sdf(x, y) < 0) {
              hits.push([k, x, y]);
              break;
            }
          }
        }
      }
      if (hits.length / total < 0.4) {
        line.push(null);
        continue;
      }
      const glowing = hits.flatMap(([k]) => {
        const glow = layers[k].glow;
        return glow ? [{ k, glow }] : [];
      });
      if (glowing.length / total >= 0.18) {
        // The glowing part with the most samples; on a tie, the one drawn first.
        const count = (k: number) => glowing.filter((g) => g.k === k).length;
        const top = glowing.reduce((best, g) => (count(g.k) > count(best.k) || (count(g.k) === count(best.k) && g.k < best.k) ? g : best));
        line.push({ glow: true, color: top.glow, char: layers[top.k].char ?? "@", pulse: layers[top.k].pulse });
        continue;
      }
      const lit = hits.filter(([k]) => !layers[k].glow);
      const base = [0, 1, 2].map((i) => pySum(lit.map(([k]) => layers[k].color[i])) / lit.length) as Rgb;
      const lum =
        pySum(
          lit.map(([k, x, y]) => {
            const c = layers[k].color;
            return shade(layers, k, x, y) * (0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]);
          }),
        ) / lit.length;
      line.push({ glow: false, base, lum: lum * (0.55 + (0.45 * hits.length) / total) });
    }
    cells.push(line);
  }

  const lums = cells.flatMap((line) => line.flatMap((c) => (c && !c.glow ? [c.lum] : []))).sort((a, b) => a - b);
  const lo = lums[Math.trunc(lums.length * 0.04)];
  const hi = lums[Math.trunc(lums.length * 0.97) - 1];
  const raw: Drawn[][] = cells.map((line) =>
    line.map((c) => {
      if (!c) return null;
      if (c.glow) return { ch: c.char, color: c.color, pulse: c.pulse };
      const t = clamp((c.lum - lo) / (hi - lo || 1)) ** 0.8;
      return { ch: RAMP[pyRound(t * (RAMP.length - 1))], color: c.base.map((v) => clamp(v * (0.55 + 0.75 * t))) as Rgb, pulse: false };
    }),
  );
  for (const [row, col, cell] of patch) raw[row][col] = cell && { ch: cell[0], color: cell[1], pulse: false };

  // The fewest color steps that fit the palette letters.
  let quantize = (c: Rgb) => c;
  for (const steps of [20, 16, 12, 10, 8, 6, 5, 4]) {
    quantize = (c: Rgb) => c.map((v) => pyRound(v * steps) / steps) as Rgb;
    if (new Set(raw.flat().flatMap((c) => (c ? [quantize(c.color).join()] : []))).size <= LETTERS.length) break;
  }
  const palette = new Map<string, { letter: string; color: Rgb }>();
  const glowLetters = new Set<string>();
  const art: string[] = [];
  const paint: string[] = [];
  for (const line of raw) {
    let a = "";
    let p = "";
    for (const c of line) {
      if (!c) {
        a += " ";
        p += " ";
        continue;
      }
      const color = quantize(c.color);
      let slot = palette.get(color.join());
      if (!slot) {
        if (palette.size === LETTERS.length) throw new Error(`more than ${LETTERS.length} colors, one for each palette letter`);
        slot = { letter: LETTERS[palette.size], color };
        palette.set(color.join(), slot);
      }
      if (c.pulse) glowLetters.add(slot.letter);
      a += c.ch;
      p += slot.letter;
    }
    art.push(a.trimEnd());
    paint.push(p.trimEnd());
  }
  return { art, paint, palette: [...palette.values()], glows: [...glowLetters].sort().join("") };
}

const shifted = (layers: Layer[], dx: number): Layer[] => layers.map((L) => ({ ...L, sdf: (x: number, y: number) => L.sdf(x - dx, y) }));

/** The figure's entry for figures.ts, and its art (and second pose) as text to look at. */
export function entry(spec: FigureSpec): { text: string; preview: string[] } {
  const scale = spec.scale ?? 1;
  const cols = pyRound(spec.cols * scale);
  const rows = pyRound(spec.rows * scale);
  const patch = spec.patch ?? [];
  let art: string[];
  let paint: string[];
  let alt: { art: string[]; paint: string[] } | null = null;
  let rendered: ReturnType<typeof render>;
  if (spec.alt) {
    const both = [...spec.layers, ...shifted(spec.alt, (cols * CELL_ASPECT) / scale)];
    rendered = render(both, cols * 2, rows, scale, [...patch, ...patch.map(([row, col, cell]): Patch => [row, col + cols, cell])]);
    art = rendered.art.map((l) => l.slice(0, cols).trimEnd());
    paint = rendered.paint.map((l) => l.slice(0, cols).trimEnd());
    alt = { art: rendered.art.map((l) => l.slice(cols).trimEnd()), paint: rendered.paint.map((l) => l.slice(cols).trimEnd()) };
  } else {
    rendered = render(spec.layers, cols, rows, scale, patch);
    ({ art, paint } = rendered);
  }
  for (const block of [art, alt?.art ?? [""]]) {
    if (block.some((l) => l.includes("`") || l.includes("${")) || block[block.length - 1].endsWith("\\")) {
      throw new Error(`${spec.key}: the art cannot sit in a String.raw template`);
    }
  }
  const pairs = rendered.palette.map(({ letter, color }) => `${letter}: [${color.map(pyG).join(", ")}]`);
  const oneLine = `    colors: { ${pairs.join(", ")} },`;
  const colors = oneLine.length <= MAX_LINE ? oneLine : `    colors: {\n${pairs.map((p) => `      ${p},`).join("\n")}\n    },`;
  const glows = rendered.glows ? `\n    glows: "${rendered.glows}",` : "";
  const second = alt
    ? `\n    alt: {\n      art: String.raw\`\n${alt.art.join("\n")}\`,\n      paint: String.raw\`\n${alt.paint.join("\n")}\`,\n    },`
    : "";
  const text =
    `  ${spec.key}: {\n    name: "${spec.name}",\n    note: "${spec.note}",\n` +
    `    art: String.raw\`\n${art.join("\n")}\`,\n    paint: String.raw\`\n${paint.join("\n")}\`,\n` +
    `${colors}${glows}${second}${spec.extra ?? ""}\n  },\n`;
  return { text, preview: [...art, ...(alt ? ["-- second pose --", ...alt.art] : [])] };
}

const GROUP_OBJECTS: Record<FigureSpec["group"], string> = { travelers: "FIGURES", companions: "COMPANIONS", golfers: "GOLFERS" };

/** Puts the figure's entry into a figures file's source: in place of the entry with its key, or else at the end of its group. */
export function placeEntry(source: string, spec: FigureSpec, text: string): string {
  const existing = new RegExp(`\\n  ${spec.key}: \\{\\n[\\s\\S]*?\\n  \\},\\n`);
  if (existing.test(source)) return source.replace(existing, () => `\n${text}`);
  const name = GROUP_OBJECTS[spec.group];
  const start = source.indexOf(`export const ${name}:`);
  const end = source.indexOf("\n};\n", start);
  if (start < 0 || end < 0) throw new Error(`the figures file has no ${name} object`);
  return `${source.slice(0, end + 1)}${text}${source.slice(end + 1)}`;
}
