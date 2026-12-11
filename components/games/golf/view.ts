import { makeRng, type Rng } from "@/components/games/daily";
import { arrowCell } from "@/components/misc/winter/canvas";
import { CELL_ASPECT, Grid, SPACE, clamp, mix, noise1, noise2, paintSpruce, scale, type Rgb, type SpruceLook } from "@/components/misc/winter/paint";
import { figureCells, type FigureCell, type FigureDef } from "@/components/misc/winter/figures";
import { Surface, dist, groundAt, heading, heightAt, inBlob, nearest, pointAlong, reliefAt, slopeAt, toward, treeReach, underTree, wildOf, type Contour, type Hole, type Point, type SurfaceId, type Terrain, type Tree } from "./course";
import { reliefGrade, reliefHeight, type Relief } from "./relief";
import { BALL_CELL } from "./golfers";
import { PUTTER, SAMPLE_HZ, plannedCarry, quarterCarries, shotReach, type Ball, type Sample } from "./shot";
import { lightOf, type Light, type Weather } from "./sky";

// The hole drawn in text cells: behind the golfer, with real perspective, and from above as a map.

/** The camera, tuned by eye in the mockup: `fov` is the field of view in degrees, `back` the yards from the camera to the ball, `horizon` the sky line's share of the height, and `curve` how much far ground bends up so it gets more rows; real hills bend it less. */
const VIEW = { fov: 30, back: 45, horizon: 0.2, curve: 0.5, hillCurve: 0.25 };
const bendOf = (relief: Relief | null) => (relief ? VIEW.hillCurve : VIEW.curve) / 1000;
/** A laptop screen is about this many text columns per row; `fov` spans that width, so a narrow phone shows the middle of the same view, with the world and the golfer in the same proportion. */
const WIDE = 1.9;
const focalFor = (cols: number, rows: number) => (Math.max(cols, rows * WIDE) * CELL_ASPECT) / 2 / Math.tan((VIEW.fov * Math.PI) / 360);

/** Where the ball sits on screen, as a share of the height. */
const BALL_ROW = 0.86;
/** Ground this far past the end of the hole still shows; beyond it is sky. */
const PAST_HOLE = 110;
/** A putt's view shows only this far past the hole, so the green fills the screen. */
const PUTT_PAST = 20;

type Vec3 = [number, number, number];
export type Camera = {
  eye: Vec3;
  f: Vec3;
  r: Vec3;
  u: Vec3;
  focal: number;
  cx: number;
  cy: number;
  /** The row of the far edge of the ground in the middle of the screen. */
  horizon: number;
  yaw: number;
  /** How much the ground rises with the square of its distance from the camera. */
  bend: number;
  /** Ground farther from the camera than this is sky. */
  range: number;
  /** Trees just behind `ball`, looking along `aim`, are left out so they never hide the golfer; null keeps every tree. */
  cull: { ball: Point; aim: number } | null;
  /** A mountain hole's hills, which everything stands on; null on flat ground. */
  relief: Relief | null;
  cols: number;
  rows: number;
};

/** A camera behind the ball along `aim`, placed so the ball sits low and the far edge (as far as `club` reaches, or the hole's end, plus a margin) meets the sky line. */
export function makeCamera(hole: Hole, ball: Ball, aim: number, club: number, cols: number, rows: number): Camera {
  const putt = club === PUTTER;
  // A putt is short, so the camera comes in close enough to spread its marks over the green.
  const s = putt ? { ...VIEW, back: clamp(plannedCarry(hole, ball, PUTTER, 1) * 1.8, 8, VIEW.back) } : VIEW;
  const past = putt ? PUTT_PAST : PAST_HOLE;
  const reach = shotReach(hole, ball, club, aim);
  const focal = focalFor(cols, rows);
  const cy = middle(rows);
  const bend = bendOf(hole.relief);
  const d = toward(aim);
  const range = s.back + past + clamp(Math.max(...hole.path.map((p) => (p.x - ball.x) * d.x + (p.y - ball.y) * d.y)), 0, reach);
  const ground = reliefAt(hole, ball.x, ball.y);
  const below = (h: number, at: number) => Math.atan((h - bend * at * at) / at);
  const spread = Math.atan((rows * BALL_ROW - cy) / focal) - Math.atan((rows * s.horizon - cy) / focal);
  // On a hill, whichever ground along the aim shows highest meets the sky line instead of the far edge: (distance from the camera, height above the ball) for each.
  const marks = hole.relief
    ? Array.from({ length: Math.ceil((range - s.back) / 12) }, (_, k) => {
        const at = Math.min(range - s.back, 20 + k * 12);
        return [s.back + at, reliefAt(hole, ball.x + d.x * at, ball.y + d.y * at) - ground];
      })
    : [[range, 0]];
  const spreadAt = (h: number) => below(h, s.back) - Math.min(...marks.map(([at, z]) => below(h - z, at)));
  // The angle between the ball and the far edge grows with height up to a peak, then shrinks, so search below the peak only.
  const least = 0.3;
  let lo = least;
  let hi = 400;
  for (let k = 0; k < 60; k++) {
    const [a, b] = [lo + (hi - lo) / 3, hi - (hi - lo) / 3];
    if (spreadAt(a) < spreadAt(b)) lo = a;
    else hi = b;
  }
  hi = lo;
  lo = least;
  for (let k = 0; k < 40; k++) {
    const h = (lo + hi) / 2;
    if (spreadAt(h) < spread) lo = h;
    else hi = h;
  }
  let height = lo;
  const back = { x: ball.x - d.x * s.back, y: ball.y - d.y * s.back };
  if (hole.relief) {
    // The camera stays above the hill behind the ball, and high enough to see the ball over any rise in between.
    height = Math.max(height, reliefAt(hole, back.x, back.y) + 2 - ground);
    for (let k = 1; k < 24; k++) {
      const t = k / 24;
      const hill = reliefAt(hole, back.x + (ball.x - back.x) * t, back.y + (ball.y - back.y) * t) - ground + bend * (t * s.back) ** 2 + 0.8 * (1 - t);
      const line = height + (bend * s.back * s.back + 0.3 - height) * t;
      if (line < hill) height += (hill - line) / (1 - t);
    }
  }
  const pitch = below(height, s.back) - Math.atan((rows * BALL_ROW - cy) / focal);
  const eye: Vec3 = [back.x, back.y, ground + height];
  return cameraAt(eye, aim, pitch, { cull: { ball, aim }, range, horizon: rows * s.horizon, relief: hole.relief }, cols, rows);
}

/** The middle of the screen's middle cell: a point the camera looks straight at never sits on the edge between cells, where rounding would make it flicker. */
const middle = (cells: number) => Math.floor(cells / 2) + 0.5;

/** A camera at `eye` facing `yaw` and tilted down by `pitch`; `horizon` is the first row that can show ground, and `bend`, when given, replaces the terrain's curve. */
function cameraAt(eye: Vec3, yaw: number, pitch: number, o: Pick<Camera, "cull" | "range" | "horizon" | "relief"> & { bend?: number }, cols: number, rows: number): Camera {
  const focal = focalFor(cols, rows);
  const d = toward(yaw);
  const f: Vec3 = [d.x * Math.cos(pitch), d.y * Math.cos(pitch), -Math.sin(pitch)];
  const r: Vec3 = [d.y, -d.x, 0];
  const u: Vec3 = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  return { eye, f, r, u, focal, cx: middle(cols), cy: middle(rows), horizon: o.horizon, yaw, bend: o.bend ?? bendOf(o.relief), range: o.range, cull: o.cull, relief: o.relief, cols, rows };
}

/** How long the opening flyover lasts, and when its parts end: circling the green, then flying back up the hole; the drop onto the golfer follows. */
export const INTRO_MS = 9000;
export const INTRO_GREEN = 0.26;
const INTRO_BACK = 0.62;

const ease = (u: number) => u * u * (3 - 2 * u);

/** The green orbit: how far it swings round to the approach (radians), and how far out and how high the camera sits. */
const ORBIT = { swing: 0.9, out: 130, up: 75 };
/** Where the drop onto the golfer starts: yards behind the play camera, height, and least and most downward tilt. */
const TOP = { back: 40, up: 140, pitch: 0.62, steepest: 1.4 };
/** Extra height halfway through the flight back, so more of the hole fits in view. */
const RISE = 50;

/** A point `u` of the way from `a` to `b` that follows the middle of the hole from yard `sa` to yard `sb`, bent to start and end exactly on them. */
function alongHole(hole: Hole, a: Point, sa: number, b: Point, sb: number, u: number): Point {
  const [pa, pb, p] = [pointAlong(hole, sa), pointAlong(hole, sb), pointAlong(hole, sa + (sb - sa) * u)];
  return { x: p.x + (1 - u) * (a.x - pa.x) + u * (b.x - pb.x), y: p.y + (1 - u) * (a.y - pa.y) + u * (b.y - pb.y) };
}

/** The direction from the pin back toward the approach, where the flyover's circle ends. */
const approachAngle = (hole: Hole) => heading(hole.pin, pointAlong(hole, hole.length - 60));

const TAU = 2 * Math.PI;
/** How fast the menu circles the green, in radians a second: one turn in 40 s. */
const MENU_SPIN = TAU / 40;
/** The fastest the circle from the menu into the flyover turns on average, in radians a second. */
const LEAD_SPIN = 1.4;

/** The menu's orbit angle `ms` after it opened: it starts where the flyover's circle starts and keeps turning the same way. */
export const menuOrbit = (hole: Hole, ms: number) => approachAngle(hole) + ORBIT.swing - (MENU_SPIN * ms) / 1000;

/** The circle from the menu into the flyover: from angle `from`, the arc still to turn to the approach, and how long that takes. */
export type LeadIn = { arc: number; ms: number };
export function leadIn(hole: Hole, from: number): LeadIn {
  const arc = (((from - approachAngle(hole)) % TAU) + TAU) % TAU || TAU;
  // Long enough to stay under LEAD_SPIN, and short enough that a small arc never overshoots the approach.
  const ms = Math.min(Math.max(INTRO_GREEN * INTRO_MS, (arc / LEAD_SPIN) * 1000), ((1.5 * arc) / MENU_SPIN) * 1000);
  return { arc, ms };
}

/** The orbit angle `ms` into the circle from the menu: it leaves at the menu's speed and slows to a stop at the approach. */
export function leadOrbit(hole: Hole, lead: LeadIn, ms: number): number {
  const u = clamp(ms / lead.ms, 0, 1);
  const start = (MENU_SPIN * lead.ms) / 1000 / lead.arc;
  const done = start * (u ** 3 - 2 * u ** 2 + u) + 3 * u ** 2 - 2 * u ** 3;
  return approachAngle(hole) + lead.arc * (1 - done);
}

/** The flyover at `t` (0 to 1): it circles the green, flies back as its gaze slides down the fairway, then drops onto `play`, leaving out its trees. Given `orbit`, its circle holds at that angle. */
export function introCamera(hole: Hole, play: Camera, t: number, orbit: number | null = null): Camera {
  const { cols, rows, cull, relief } = play;
  // Far enough that no tree ever crosses the far edge while the camera flies over the hole.
  const range = hole.length + VIEW.back + TOP.back + 2 * PAST_HOLE;
  const bend = bendOf(relief);
  // On a mountain hole the heights count from the ground: the green's for the orbit, the ball's for the drop, and never less than a clear height over the hills.
  const pinZ = reliefAt(hole, hole.pin.x, hole.pin.y);
  const ballZ = cull ? reliefAt(hole, cull.ball.x, cull.ball.y) : 0;
  const clear = (eye: Vec3): Vec3 => (relief ? [eye[0], eye[1], Math.max(eye[2], reliefAt(hole, eye[0], eye[1]) + 25)] : eye);
  const approach = approachAngle(hole);
  const orbitEye = (angle: number): Vec3 => clear([hole.pin.x + Math.sin(angle) * ORBIT.out, hole.pin.y + Math.cos(angle) * ORBIT.out, pinZ + ORBIT.up]);
  const ahead = toward(play.yaw);
  const top: Vec3 = clear([play.eye[0] - ahead.x * TOP.back, play.eye[1] - ahead.y * TOP.back, ballZ + TOP.up]);
  // The drop starts tilted down far enough that the play view's far edge is above the screen, so far scenery drops out unseen.
  const far = play.range + TOP.back - 40;
  const tilt = clamp(Math.atan2(TOP.up - bend * far * far, far) + Math.atan(play.cy / play.focal), TOP.pitch, TOP.steepest);
  // Where even the steepest tilt shows ground past that edge, the drop's far edge starts at the farthest ground in view and closes in; that measure takes flat ground, so it uses the height above the ball.
  const first = cameraAt([top[0], top[1], top[2] - ballZ], play.yaw, tilt, { cull, range: Infinity, horizon: 0, relief: null, bend }, cols, rows);
  const extra = Math.max(0, Math.min(range, Math.max(groundDistance(first, 0, 0), groundDistance(first, cols / 2, 0))) - play.range - TOP.back);
  // The ground the drop's first view looks at, where its tilt meets the bent ground straight ahead.
  const tan = Math.tan(tilt);
  const reach = bend ? (Math.sqrt(tan * tan + 4 * bend * TOP.up) - tan) / (2 * bend) : TOP.up / tan;
  const landing = { x: top[0] + ahead.x * reach, y: top[1] + ahead.y * reach };
  const facing = (eye: Vec3, at: Point) => {
    const d = Math.hypot(at.x - eye[0], at.y - eye[1]);
    return cameraAt(eye, heading({ x: eye[0], y: eye[1] }, at), Math.atan2(eye[2] - reliefAt(hole, at.x, at.y) - bend * d * d, d), { cull, range, horizon: 0, relief }, cols, rows);
  };
  if (t < INTRO_GREEN) return facing(orbitEye(orbit ?? approach + ORBIT.swing * (1 - ease(t / INTRO_GREEN))), hole.pin);
  if (t < INTRO_BACK) {
    const v = (t - INTRO_GREEN) / (INTRO_BACK - INTRO_GREEN);
    const u = ease(v);
    const from = orbitEye(approach);
    const p = alongHole(hole, { x: from[0], y: from[1] }, hole.length - ORBIT.out, { x: top[0], y: top[1] }, 0, u);
    const eye = clear([p.x, p.y, from[2] + (top[2] - from[2]) * u + RISE * Math.sin(Math.PI * u)]);
    // The gaze holds on the pin, then slides back down the middle of the hole to where the drop first looks.
    const w = ease(clamp((v - 0.35) / 0.65, 0, 1));
    return facing(eye, alongHole(hole, hole.pin, hole.length, landing, nearest(hole, landing.x, landing.y).along, w));
  }
  const u = ease((t - INTRO_BACK) / (1 - INTRO_BACK));
  const eye: Vec3 = [0, 1, 2].map((k) => top[k] + (play.eye[k] - top[k]) * u) as Vec3;
  const pitch = tilt + (-Math.asin(play.f[2]) - tilt) * u;
  // The far edge stays where the play view's far edge is, so no tree crosses it on the way down.
  const edge = play.range + Math.hypot(eye[0] - play.eye[0], eye[1] - play.eye[1]) + extra * (1 - u);
  return cameraAt(eye, play.yaw, pitch, { cull, range: edge, horizon: 0, relief }, cols, rows);
}

/** How high the ground at (x, y) shows: its hills, plus the bend that lifts far ground. */
const lift = (cam: Camera, x: number, y: number) => cam.bend * ((x - cam.eye[0]) ** 2 + (y - cam.eye[1]) ** 2) + (cam.relief ? reliefHeight(cam.relief, x, y) : 0);

export function project(cam: Camera, x: number, y: number, z: number): { col: number; row: number; depth: number } | null {
  const dx = x - cam.eye[0];
  const dy = y - cam.eye[1];
  const dz = z + lift(cam, x, y) - cam.eye[2];
  const depth = dx * cam.f[0] + dy * cam.f[1] + dz * cam.f[2];
  if (depth < 0.5) return null;
  const across = dx * cam.r[0] + dy * cam.r[1];
  const up = dx * cam.u[0] + dy * cam.u[1] + dz * cam.u[2];
  return { col: cam.cx + ((across / depth) * cam.focal) / CELL_ASPECT, row: cam.cy - (up / depth) * cam.focal, depth };
}

const PINE: Rgb = [0.18, 0.42, 0.26];
const CACTUS: Rgb = [0.26, 0.4, 0.3];
const MESA: Rgb = [0.6, 0.34, 0.22];
const PALM: Rgb = [0.24, 0.44, 0.24];
const PEAK_ROCK: Rgb = [0.42, 0.43, 0.48];
const TRUNK: Rgb = [0.42, 0.32, 0.2];
/** What grows or breaks where water meets land: reeds on a lake, surf on the coast, in about `share` of those cells. */
const SHORE: Partial<Record<Terrain, { ch: string; color: Rgb; share: number }>> = {
  lakes: { ch: "i", color: [0.62, 0.64, 0.34], share: 0.5 },
  coastal: { ch: "~", color: [0.96, 0.96, 0.94], share: 0.8 },
};
const KINDS = Object.keys(Surface).length;
const lit = (c: Rgb, t: Rgb): Rgb => [c[0] * t[0], c[1] * t[1], c[2] * t[2]];
const WHITE: Rgb = [0.96, 0.96, 0.94];
const FLAG: Rgb = [1, 0.84, 0.2];
export const AIM: Rgb = [1, 0.92, 0.55];

/** A surface's color, its characters in the 3D view (darkest first) and on the map, and the map's color when it differs. */
type Look = { color: Rgb; chars: string; map: string; mapColor?: Rgb };
/** Each surface's look; the characters keep surfaces apart without relying on color. */
const LOOKS: Record<SurfaceId, Look> = {
  [Surface.Trees]: { color: [0.2, 0.36, 0.16], chars: ".,:;", map: "^", mapColor: scale(PINE, 0.9) },
  [Surface.Rough]: { color: [0.28, 0.54, 0.22], chars: ",;:\"", map: '"' },
  [Surface.Fairway]: { color: [0.4, 0.72, 0.3], chars: "-=", map: "=" },
  [Surface.Tee]: { color: [0.46, 0.78, 0.34], chars: "=", map: "#" },
  [Surface.Fringe]: { color: [0.42, 0.74, 0.32], chars: "+", map: "+" },
  [Surface.Green]: { color: [0.52, 0.86, 0.4], chars: "_", map: "@" },
  [Surface.Sand]: { color: [0.94, 0.86, 0.64], chars: "*%%", map: "%" },
  [Surface.Water]: { color: [0.3, 0.52, 0.86], chars: "-~", map: "~" },
  [Surface.Desert]: { color: [0.8, 0.64, 0.42], chars: ".`'", map: "." },
  [Surface.Deep]: { color: [0.46, 0.5, 0.26], chars: "/|\\", map: "w" },
  [Surface.Rock]: { color: [0.56, 0.54, 0.5], chars: "nmM", map: "M" },
  [Surface.Chasm]: { color: [0.4, 0.36, 0.33], chars: "H#", map: "V" },
};
/** Each terrain's looks: the desert's scrub, where parkland has trees, is dry brush with its own characters. */
const TERRAIN_LOOKS: Record<Terrain, Record<SurfaceId, Look>> = {
  parkland: LOOKS,
  lakes: LOOKS,
  coastal: { ...LOOKS, [Surface.Desert]: { color: [0.92, 0.84, 0.64], chars: ".`'", map: "." } },
  desert: { ...LOOKS, [Surface.Trees]: { color: [0.46, 0.4, 0.26], chars: "iv", map: "v" } },
  mountains: LOOKS,
};
/** The mark for a tree that stands in play, on the map and in the side view. */
const TREE_MARK: Record<Tree["kind"], { map: string; top: string; body: string; color: Rgb }> = {
  pine: { map: "A", top: "^", body: "A", color: scale(PINE, 1.5) },
  cactus: { map: "Y", top: "Y", body: "|", color: scale(CACTUS, 1.5) },
  palm: { map: "T", top: "T", body: "|", color: scale(PALM, 1.5) },
};

/** How lit a spot of ground is, 0 to 1: mowing stripes, tufts and ripples. */
function shade(surface: SurfaceId, along: number, x: number, y: number): number {
  switch (surface) {
    case Surface.Fairway:
    case Surface.Tee:
      return (Math.floor(along / 8) % 2 ? 0.42 : 0.66) + 0.1 * (noise2(x * 0.9, y * 0.9) - 0.5);
    case Surface.Rough:
    case Surface.Trees:
      return 0.25 + 0.7 * noise2(x * 1.7, y * 1.7);
    case Surface.Green:
      return 0.6 + 0.15 * noise2(x * 0.25, y * 0.25);
    case Surface.Sand:
      return 0.55 + 0.45 * noise2(x * 2.1, y * 2.1);
    case Surface.Desert:
      return 0.3 + 0.65 * noise2(x * 0.5 + y * 0.2, y * 1.4 - x * 0.3);
    case Surface.Deep:
      return 0.2 + 0.75 * noise2(x * 1.2, y * 0.7);
    default:
      return 0.5 + 0.5 * noise2(x * 0.6, y * 0.6);
  }
}

/** Ways to show a green's slopes; the slope lab shows them side by side, and any of them can be on at once. */
export const SLOPE_LOOKS = [
  { id: "flow", name: "Flowing dots", about: "Dots drift downhill over the green. The faster they drift, the steeper it is." },
  { id: "arrows", name: "Arrows", about: "Marks point downhill. Brighter marks mean steeper ground; flat ground has none." },
  { id: "shade", name: "Shading", about: "Lower ground is darker, so the ball rolls from light toward dark." },
  { id: "lines", name: "Contour lines", about: "Lines of equal height, like a hiking map. Lines close together mean steep ground." },
  { id: "read", name: "Read-out", about: "Words for the rise and the break, and the first part of the putt's curve." },
] as const;
export type SlopeLook = (typeof SLOPE_LOOKS)[number]["id"];
/** The looks a player can turn on and off in the game. */
export const PLAY_LOOKS = ["arrows", "shade"] as const;
export type PlayLook = (typeof PLAY_LOOKS)[number];

/** Height between contour lines, in yards (about 4 inches). */
const CONTOUR_STEP = 0.1;
/** In the shading look, the green's lowest ground is this bright and its highest ground this bright. */
const DEPTH_SHADE = { low: 0.45, high: 1.35 };
/** A green that rises less than this (about a foot, in yards) uses only part of the shading, so a nearly flat green stays nearly even. */
const DEPTH_SPAN = 0.3;
/** Slopes gentler than this get no arrow. */
const FLAT = 0.006;

const onGreen = (s: SurfaceId) => s === Surface.Green || s === Surface.Fringe;

/** The line character nearest a direction on screen, given in columns right and rows down. */
function lineChar(dc: number, dr: number): string {
  const k = (((Math.round(Math.atan2(-dr, dc * CELL_ASPECT) / (Math.PI / 4)) % 4) + 4) % 4);
  return "-/|\\"[k];
}

/** The arrow for a direction on the ground, measured against `facing`: up the screen is the way the view looks, so one slope gets one arrow everywhere. */
function arrowFor(d: Point, facing: number): string {
  const ahead = toward(facing);
  return arrowCell(Math.round(Math.atan2(d.x * ahead.x + d.y * ahead.y, d.x * ahead.y - d.y * ahead.x) / (Math.PI / 4)));
}

/** How bright the shading look makes ground at height `z`: dark at the green's lowest ground, light at its highest. */
function depthShade(z: number, c: Contour): number {
  const t = clamp(0.5 + (z - (c.low + c.high) / 2) / Math.max(c.high - c.low, DEPTH_SPAN), 0, 1);
  return DEPTH_SHADE.low + (DEPTH_SHADE.high - DEPTH_SHADE.low) * t;
}

/** A contour line or arrow color: the green's own, paler as the slope gets steeper. */
const markColor = (steep: number, tint: Rgb) => lit(mix(LOOKS[Surface.Green].color, WHITE, clamp(0.3 + steep / 0.06, 0.3, 0.95)), tint);

/** One camera's still picture and what the moving parts need: the `water` cells that ripple, each column's first ground row, the light, and the sun or moon. */
export type View = {
  grid: Grid;
  cam: Camera;
  water: number[];
  colAngle: Float32Array;
  groundTop: Int16Array;
  light: Light;
  weather: Weather;
  wind: Point;
  orb: number;
};

/** How far along a ray it meets the ground, which rises by `bend` times the squared distance; null for sky. */
function hitGround(cam: Camera, dx: number, dy: number, dz: number): number | null {
  const a2 = dx * dx + dy * dy;
  const h = cam.eye[2];
  let t: number;
  if (cam.bend === 0) {
    if (dz > -1e-5) return null;
    t = -h / dz;
  } else t = (dz + Math.sqrt(dz * dz + 4 * cam.bend * a2 * h)) / (2 * cam.bend * a2);
  return t * Math.sqrt(a2) > cam.range ? null : t;
}

/** How far from the camera, along the ground, the screen point (`col`, `row`) meets the ground; Infinity for sky. */
function groundDistance(cam: Camera, col: number, row: number): number {
  const ux = ((col - cam.cx) * CELL_ASPECT) / cam.focal;
  const uy = (cam.cy - row) / cam.focal;
  const dx = cam.f[0] + cam.r[0] * ux + cam.u[0] * uy;
  const dy = cam.f[1] + cam.r[1] * ux + cam.u[1] * uy;
  const t = hitGround(cam, dx, dy, cam.f[2] + cam.u[2] * uy);
  return t === null ? Infinity : t * Math.hypot(dx, dy);
}

/** Where the screen point (`col`, `row`) meets the ground, or null for sky. */
function groundPoint(cam: Camera, col: number, row: number): Point | null {
  const ux = ((col - cam.cx) * CELL_ASPECT) / cam.focal;
  const uy = (cam.cy - row) / cam.focal;
  const dx = cam.f[0] + cam.r[0] * ux + cam.u[0] * uy;
  const dy = cam.f[1] + cam.r[1] * ux + cam.u[1] * uy;
  const t = hitGround(cam, dx, dy, cam.f[2] + cam.u[2] * uy);
  return t === null ? null : { x: cam.eye[0] + dx * t, y: cam.eye[1] + dy * t };
}

/** The mark for the slope at `p` as the camera sees it: a contour line across the slope (`across`), or an arrow pointing downhill; null where it is flat. */
function slopeMark(cam: Camera, hole: Hole, p: Point, across: boolean): { ch: string; steep: number } | null {
  const grade = slopeAt(hole, p.x, p.y);
  const steep = Math.hypot(grade.x, grade.y);
  if (steep < (across ? 1e-4 : FLAT)) return null;
  if (!across) return { ch: arrowFor({ x: -grade.x, y: -grade.y }, cam.yaw), steep };
  // A contour line follows its true direction on screen, so its cells join up into one line.
  const a = project(cam, p.x, p.y, 0);
  const b = project(cam, p.x - (grade.y / steep) * 0.5, p.y + (grade.x / steep) * 0.5, 0);
  return a && b ? { ch: lineChar(b.col - a.col, b.row - a.row), steep } : null;
}

/** Rays' meeting points with the ground, reused from view to view: x, y and distance along the ground for each ray, NaN for sky. */
let rayHits = new Float64Array(0);

/** Where each of `rays` by `rays` rays per cell meets the ground, from row `first` down. On flat ground that is worked out directly; on a hill each column of rays marches out from the bottom of the screen up, each ray starting where the one below it met the ground, since a higher ray never meets nearer ground. */
function castRays(cam: Camera, rays: number, first: number): Float64Array {
  const { cols, rows, eye, f, r, u, focal, cx, cy, relief } = cam;
  const wide = cols * rays;
  const size = wide * rows * rays * 3;
  if (rayHits.length < size) rayHits = new Float64Array(size);
  const hits = rayHits;
  const put = (sr: number, sc: number, x: number, y: number, d: number) => {
    const i = (sr * wide + sc) * 3;
    hits[i] = x;
    hits[i + 1] = y;
    hits[i + 2] = d;
  };
  for (let col = 0; col < cols; col++) {
    for (let sx = 0; sx < rays; sx++) {
      const sc = col * rays + sx;
      const ux = ((col + (sx + 0.5) / rays - cx) * CELL_ASPECT) / focal;
      let s = 0.2;
      let sky = false;
      for (let sr = rows * rays - 1; sr >= first * rays; sr--) {
        const row = Math.floor(sr / rays);
        const uy = (cy - (row + ((sr % rays) + 0.5) / rays)) / focal;
        const dx = f[0] + r[0] * ux + u[0] * uy;
        const dy = f[1] + r[1] * ux + u[1] * uy;
        const dz = f[2] + u[2] * uy;
        if (!relief) {
          const t = hitGround(cam, dx, dy, dz);
          if (t === null) put(sr, sc, NaN, NaN, NaN);
          else put(sr, sc, eye[0] + dx * t, eye[1] + dy * t, t * Math.hypot(dx, dy));
          continue;
        }
        const flat = Math.hypot(dx, dy);
        if (sky || flat < 1e-6) {
          put(sr, sc, sky ? NaN : eye[0], sky ? NaN : eye[1], sky ? NaN : 0);
          continue;
        }
        const [ex, ey, climb] = [dx / flat, dy / flat, dz / flat];
        const gap = (d: number) => eye[2] + climb * d - reliefHeight(relief, eye[0] + ex * d, eye[1] + ey * d) - cam.bend * d * d;
        let g = gap(s);
        for (let d = s; g > 0; ) {
          const next = d + 0.4 + d * 0.012;
          if (next > cam.range) {
            sky = true;
            break;
          }
          const ahead = gap(next);
          if (ahead <= 0) s = d + ((next - d) * g) / (g - ahead);
          [d, g] = [next, ahead];
        }
        if (sky) put(sr, sc, NaN, NaN, NaN);
        else put(sr, sc, eye[0] + ex * s, eye[1] + ey * s, s);
      }
    }
  }
  return hits;
}

/** How much a hill's slope brightens or darkens its ground, lit from behind the camera and to its left: 1 on level ground. */
function slopeLight(cam: Camera, grade: Point): number {
  const [fx, fy, rx, ry] = [Math.sin(cam.yaw), Math.cos(cam.yaw), cam.r[0], cam.r[1]];
  const lx = -0.6 * fx - 0.8 * rx;
  const ly = -0.6 * fy - 0.8 * ry;
  return clamp((1 - grade.x * lx - grade.y * ly) / Math.hypot(grade.x, grade.y, 1), 0.4, 1.4);
}

/** The still picture for `cam`; `rays` is rays per cell each way, 2 for a still view and 1 (four times fewer) for a moving one. `looks` draws the green's slopes that stand still. */
export function renderView(hole: Hole, cam: Camera, rays = 2, looks: readonly SlopeLook[] = []): View {
  const { cols, rows, eye, focal, cx, relief } = cam;
  const light = lightOf(hole.sky);
  const depth = hole.contour && looks.includes("shade") ? hole.contour : null;
  const lines = hole.contour !== null && looks.includes("lines");
  const arrows = hole.contour !== null && looks.includes("arrows");
  const grid = new Grid(cols, rows);
  const water: number[] = [];
  const groundTop = new Int16Array(cols).fill(rows);
  const counts = new Uint8Array(KINDS);
  const looks3d = TERRAIN_LOOKS[hole.course.terrain];
  const edge = SHORE[hole.course.terrain];
  const seaward = new Uint8Array(cols);
  // Hills can rise above the sky line, so a hilly view looks for ground from the top row.
  const first = relief ? 0 : Math.max(0, Math.floor(Math.min(cam.horizon, rows * 0.2) - 2));
  const ground = castRays(cam, rays, first);
  const wide = cols * rays;
  /** How far away the ground in each cell is, so a hill can hide the trees behind it. */
  const groundDist = relief ? new Float32Array(cols * rows).fill(Infinity) : null;
  for (let row = first; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      counts.fill(0);
      let hits = 0;
      let bright = 0;
      let low = Infinity;
      let high = -Infinity;
      let away = 0;
      const mid = { x: 0, y: 0 };
      const sum: Rgb = [0, 0, 0];
      for (let sy = 0; sy < rays; sy++) {
        for (let sx = 0; sx < rays; sx++) {
          const i = ((row * rays + sy) * wide + col * rays + sx) * 3;
          const gx = ground[i];
          if (Number.isNaN(gx)) continue;
          const gy = ground[i + 1];
          const g = groundAt(hole, gx, gy);
          const fog = clamp((Math.hypot(gx - eye[0], gy - eye[1]) - light.fogFrom) / 520, 0, 1) ** 0.7 * light.fog;
          // A hill's slopes facing the light are brighter, and those facing away darker, in both color and character.
          const shine = relief ? slopeLight(cam, reliefGrade(relief, gx, gy)) : 1;
          const l = relief ? Math.min(0.999, shade(g.surface, g.along, gx, gy) * shine) : shade(g.surface, g.along, gx, gy);
          // Far ground turns grey and a little dimmer, never brighter than near grass, so distance reads softly on the dark screen.
          let c = scale(mix(lit(scale(looks3d[g.surface].color, (0.75 + 0.45 * l) * (relief ? Math.sqrt(shine) : 1)), light.tint), light.haze, fog), 1 - 0.35 * fog);
          if ((depth || lines) && onGreen(g.surface)) {
            const z = heightAt(hole, gx, gy);
            if (depth) c = scale(c, depthShade(z, depth));
            low = Math.min(low, z);
            high = Math.max(high, z);
          }
          counts[g.surface]++;
          hits++;
          bright += l;
          away += ground[i + 2];
          mid.x += gx;
          mid.y += gy;
          for (let k = 0; k < 3; k++) sum[k] += c[k];
        }
      }
      if (hits * 2 < rays * rays) continue;
      if (groundDist) groundDist[row * cols + col] = away / hits;
      let surface: SurfaceId = Surface.Trees;
      for (let s = 1; s < KINDS; s++) if (counts[s] > counts[surface]) surface = s as SurfaceId;
      if (row < groundTop[col]) {
        groundTop[col] = row;
        seaward[col] = surface === Surface.Water ? 1 : 0;
      }
      const chars = looks3d[surface].chars;
      const ch = chars[clamp(Math.floor((bright / hits) * chars.length), 0, chars.length - 1)];
      const shore = edge && surface === Surface.Water && counts[Surface.Water] < hits && hash(col, row) < edge.share;
      grid.put(col, row, shore ? edge.ch : ch, shore ? mix(scale(sum, 1 / hits), lit(edge.color, light.tint), 0.6) : scale(sum, 1 / hits));
      if (surface === Surface.Water && !shore) water.push(row * cols + col);
      // On a hill the cell's own ground stands in for the flat ground under its middle.
      const spot = () => (relief ? { x: mid.x / hits, y: mid.y / hits } : groundPoint(cam, col + 0.5, row + 0.5));
      if (lines && onGreen(surface) && Math.floor(low / CONTOUR_STEP) !== Math.floor(high / CONTOUR_STEP)) {
        const p = spot();
        const mark = p && slopeMark(cam, hole, p, true);
        if (mark) grid.put(col, row, mark.ch, markColor(mark.steep, light.tint));
      }
      // Arrows sit on every second row and every fifth column, staggered.
      if (arrows && onGreen(surface) && row % 2 === 0 && (col + (row % 4 ? 2 : 0)) % 5 === 0) {
        const p = spot();
        const mark = p && slopeMark(cam, hole, p, false);
        if (mark) grid.put(col, row, mark.ch, markColor(mark.steep, light.tint));
      }
    }
  }

  const taken = new Uint8Array(cols * rows);
  const pineLook: SpruceLook = { snow: light.snowyTrees, haze: light.haze };
  const trees = hole.trees
    .map((t) => ({ t, d: (t.x - eye[0]) ** 2 + (t.y - eye[1]) ** 2 }))
    .sort((a, b) => a.d - b.d)
    .map(({ t }) => t);
  const paintTree = (t: Tree, col: number, base: number, h: number, distance: number) => {
    const depth = clamp(1.08 - distance / 420, 0.22, 1);
    const far = (c: Rgb) => scale(mix(light.haze, c, depth), 0.7 + 0.5 * depth);
    if (t.kind === "cactus") {
      paintCactus(grid, taken, col, base, h, far(CACTUS), makeRng(`tree:${t.seed}`));
      return;
    }
    if (t.kind === "palm") {
      paintPalm(grid, taken, col, base, h, far(TRUNK), far(PALM), makeRng(`tree:${t.seed}`));
      return;
    }
    if (h >= 9) {
      paintSpruce(grid, makeRng(`tree:${t.seed}`), col, base, Math.round(h), depth, taken, pineLook);
      return;
    }
    paintSmallPine(grid, taken, col, base, h, scale(mix(light.haze, PINE, depth), 0.7 + 0.5 * depth));
  };
  for (const t of trees) {
    // A tree between the play camera and the ball would hide the golfer, so it is left out; trees beside that line stay.
    if (cam.cull) {
      const ahead = toward(cam.cull.aim);
      const dx = t.x - cam.cull.ball.x;
      const dy = t.y - cam.cull.ball.y;
      if (dx * ahead.x + dy * ahead.y < 2 && Math.abs(dx * ahead.y - dy * ahead.x) < 3 + t.height * 0.3) continue;
    }
    const base = project(cam, t.x, t.y, 0);
    const top = project(cam, t.x, t.y, t.height);
    if (!base || !top || base.depth < 4 || top.row > rows || Math.hypot(t.x - eye[0], t.y - eye[1]) > cam.range) continue;
    const col = Math.floor(base.col);
    if (col < -40 || col > cols + 40) continue;
    const h = base.row - top.row;
    // Ground nearer than the tree, such as a ridge in front of it, hides that part of it.
    const hidden: number[] = [];
    if (groundDist) {
      const limit = Math.hypot(t.x - eye[0], t.y - eye[1]) * 0.97 - 3;
      const span = Math.ceil(h * 0.7) + 3;
      for (let y = Math.max(0, Math.floor(top.row) - 2); y <= Math.min(rows - 1, Math.round(base.row)); y++) {
        for (let x = Math.max(0, col - span); x <= Math.min(cols - 1, col + span); x++) {
          const i = y * cols + x;
          if (taken[i] || groundDist[i] >= limit) continue;
          taken[i] = 1;
          hidden.push(i);
        }
      }
    }
    paintTree(t, col, Math.round(base.row), h, base.depth);
    for (const i of hidden) taken[i] = 0;
  }
  // The spruce painter is tuned for a winter night; daylight brightens its trees, then the day's light tints them.
  for (let i = 0; i < taken.length; i++) {
    if (!taken[i] || grid.ch[i] === SPACE) continue;
    grid.r[i] *= 1.45 * light.tint[0];
    grid.g[i] *= 1.45 * light.tint[1];
    grid.b[i] *= 1.45 * light.tint[2];
  }

  const colAngle = Float32Array.from({ length: cols }, (_, col) => cam.yaw + Math.atan(((col + 0.5 - cx) * CELL_ASPECT) / focal));
  if (hole.course.terrain === "desert") paintMesas(grid, taken, colAngle, groundTop, focal, scale(mix(light.haze, lit(MESA, light.tint), 0.7), 0.95));
  else if (hole.course.terrain === "mountains") paintPeaks(grid, taken, colAngle, groundTop, focal, scale(mix(light.haze, lit(PEAK_ROCK, light.tint), 0.55), 0.85), scale(mix(light.haze, lit(WHITE, light.tint), 0.7), 0.95));
  else if (hole.sea) paintHills(grid, taken, colAngle, groundTop, focal, scale(mix(light.haze, lit([0.5, 0.48, 0.32], light.tint), 0.5), 0.8), 0.05, seaward);
  else paintHills(grid, taken, colAngle, groundTop, focal, scale(mix(light.haze, lit([0.16, 0.3, 0.3], light.tint), 0.45), 0.75));
  // The sun or moon hangs within 40 degrees of the line from tee to pin, so it is usually in view from the tee.
  const orb = heading(hole.tee, hole.pin) + (hole.shift / 100 - 0.5) * 1.4;
  // Only open water ripples; a tree standing in front of it keeps its own characters.
  return { grid, cam, water: water.filter((i) => !taken[i]), colAngle, groundTop, light, weather: hole.sky.weather, wind: hole.wind, orb };
}

const RAMP = " .:-=+*#%@";

/** A steady random number from 0 to 1 for a pair of integers. */
const hash = (a: number, b: number) => {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const wrap = (v: number, n: number) => ((v % n) + n) % n;

/** Copies the still picture into `frame`, then adds what moves: the sky with its clouds, stars and sun or moon, rippling water, and the weather. */
export function composeView(view: View, frame: Grid, time: number) {
  const { grid, cam, water, colAngle, groundTop, light } = view;
  const speed = Math.hypot(view.wind.x, view.wind.y);
  const across = view.wind.x * cam.r[0] + view.wind.y * cam.r[1];
  const threshold = 0.58 - 0.4 * light.clouds;
  frame.ch.set(grid.ch);
  frame.r.set(grid.r);
  frame.g.set(grid.g);
  frame.b.set(grid.b);
  for (let x = 0; x < frame.cols; x++) {
    const foot = groundTop[x];
    for (let y = 0; y < Math.min(foot, frame.rows); y++) {
      const i = y * frame.cols + x;
      if (frame.ch[i] !== SPACE) continue;
      const low = clamp(y / Math.max(1, foot), 0, 1);
      const up = (foot - y) / cam.focal;
      const a = colAngle[x] * 5 + time * (0.03 + speed * 0.004);
      const c = 0.65 * noise2(a, up * 9) + 0.35 * noise2(a * 3.1 + 20, up * 26);
      const cloud = clamp((c - threshold) * 3, 0, 1) * clamp(up * 8, 0, 1);
      // Clouds stay soft: light characters and a dim color, so an overcast sky never outshines the course.
      const b = 0.1 + 0.14 * low + 0.32 * cloud + 0.06 * (noise2(x * 0.9, y * 1.7) - 0.5);
      frame.put(x, y, RAMP[clamp(Math.floor(b * RAMP.length), 1, RAMP.length - 1)], scale(mix(mix(light.skyHigh, light.skyLow, low), light.cloud, cloud * 0.8), 0.5 + 0.4 * b));
      if (light.stars && cloud < 0.2 && up > 0.03) {
        // Stars stay put in the world: keyed to the column's direction and the rows above the horizon.
        const star = hash(Math.floor((colAngle[x] * cam.focal) / CELL_ASPECT), foot - y);
        if (star < 0.03) frame.put(x, y, star < 0.007 ? "*" : ".", scale([0.95, 0.95, 0.85], 0.55 + 0.4 * Math.sin(time * 2 + star * 900)));
      }
    }
  }
  if (light.orb) drawOrb(view, frame, light.orb);
  for (const i of water) {
    const x = i % frame.cols;
    const y = Math.floor(i / frame.cols);
    frame.ch[i] = (noise2(x * 0.7 + time * 1.4, y * 1.1) > 0.55 ? "~" : "-").charCodeAt(0);
  }
  drawWeather(frame, view.weather, across, time);
}

/** The sun or moon as a small disc, only where the sky shows; trees and hills stand in front of it. */
function drawOrb(view: View, frame: Grid, orb: NonNullable<Light["orb"]>) {
  const { cam, grid } = view;
  const d: Vec3 = [Math.sin(view.orb) * Math.cos(orb.elevation), Math.cos(view.orb) * Math.cos(orb.elevation), Math.sin(orb.elevation)];
  const depth = d[0] * cam.f[0] + d[1] * cam.f[1] + d[2] * cam.f[2];
  if (depth <= 0.05) return;
  const col = cam.cx + ((d[0] * cam.r[0] + d[1] * cam.r[1]) / depth) * (cam.focal / CELL_ASPECT);
  const row = cam.cy - ((d[0] * cam.u[0] + d[1] * cam.u[1] + d[2] * cam.u[2]) / depth) * cam.focal;
  const radius = orb.moon ? 1.4 : 1.8;
  for (let y = Math.floor(row - radius); y <= Math.ceil(row + radius); y++) {
    for (let x = Math.floor(col - radius / CELL_ASPECT); x <= Math.ceil(col + radius / CELL_ASPECT); x++) {
      if (!frame.inside(x, y) || grid.ch[y * frame.cols + x] !== SPACE) continue;
      const r = Math.hypot((x + 0.5 - col) * CELL_ASPECT, y + 0.5 - row) / radius;
      if (r < 1) frame.put(x, y, r < 0.55 ? "@" : orb.moon ? "o" : "*", scale(orb.color, r < 0.55 ? 1 : 0.8));
    }
  }
}

/** Rain streaks slanted by the wind, drifting snow, or gusts on a windy day, all over the 3D view; `across` is the wind's push to the right. */
function drawWeather(frame: Grid, weather: Weather, across: number, time: number) {
  const { cols, rows } = frame;
  const cells = cols * rows;
  if (weather === "rain") {
    const vx = across * 0.6;
    const ch = Math.abs(vx) < 3 ? "|" : vx > 0 ? "\\" : "/";
    for (let i = 0; i < cells * 0.01; i++) {
      const vy = 22 + 10 * hash(i, 3);
      const y = Math.floor(wrap(hash(i, 2) * rows + vy * time, rows));
      const x = Math.floor(wrap(hash(i, 1) * cols + vx * time, cols));
      frame.put(x, y, ch, [0.5, 0.58, 0.7]);
    }
  } else if (weather === "snow") {
    for (let i = 0; i < cells * 0.006; i++) {
      const vy = 2.5 + 2 * hash(i, 3);
      const y = Math.floor(wrap(hash(i, 2) * rows + vy * time, rows));
      const x = Math.floor(wrap(hash(i, 1) * cols + across * 0.25 * time + Math.sin(time * 1.3 + i) * 1.5, cols));
      frame.put(x, y, hash(i, 4) < 0.3 ? "*" : ".", [0.9, 0.92, 0.98]);
    }
  } else if (weather === "windy") {
    const dir = across < 0 ? -1 : 1;
    for (let i = 0; i < cells * 0.0015; i++) {
      const x = Math.floor(wrap(hash(i, 1) * cols * 2 + dir * (35 + 25 * hash(i, 3)) * time, cols * 2)) - Math.floor(cols / 2);
      const y = Math.floor(hash(i, 2) * rows + Math.sin(time * 2 + i) * 0.6);
      for (let k = 0; k < 2 + Math.floor(hash(i, 4) * 3); k++) frame.put(x - k * dir, y, k ? "-" : "~", scale([0.78, 0.84, 0.8], 0.75 - k * 0.12));
    }
  }
}

/** Low hills along the horizon, behind the trees, rising up to `rise` radians; none where `open` marks the ground at the horizon as water, so the sea runs out to the sky. */
function paintHills(grid: Grid, taken: Uint8Array, colAngle: Float32Array, groundTop: Int16Array, focal: number, hill: Rgb, rise = 0.11, open: Uint8Array | null = null) {
  for (let col = 0; col < grid.cols; col++) {
    if (open?.[col]) continue;
    const a = colAngle[col];
    const n = 0.55 * noise1(a * 4 + 7) + 0.3 * noise1(a * 9 + 50) + 0.15 * noise1(a * 21 + 90);
    const foot = groundTop[col];
    const ridge = foot - focal * Math.tan(rise * clamp(n - 0.15, 0, 1));
    for (let y = Math.max(0, Math.floor(ridge)); y < foot; y++) {
      const i = y * grid.cols + col;
      if (grid.ch[i] !== SPACE || taken[i]) continue;
      const tip = y === Math.floor(ridge);
      grid.put(col, y, tip ? "^" : noise2(col * 0.8, y * 1.3) > 0.5 ? ":" : ".", scale(hill, tip ? 1.1 : 0.8 + 0.2 * noise2(col, y)));
      taken[i] = 1;
    }
  }
}

/** Jagged peaks along the horizon, rising up to `rise` radians, with snow on their upper slopes; faces turned to the left catch the light. */
function paintPeaks(grid: Grid, taken: Uint8Array, colAngle: Float32Array, groundTop: Int16Array, focal: number, rock: Rgb, snow: Rgb, rise = 0.09) {
  const { cols } = grid;
  // Folded noise makes sharp summits and ridges.
  const fold = (a: number, k: number, o: number) => 1 - Math.abs(2 * noise1(a * k + o) - 1);
  // The peaks rise from the highest treetop or ground near each column, so the far woods never hide them.
  const canopy = Int16Array.from({ length: cols }, (_, col) => {
    let y = 0;
    while (y < groundTop[col] && grid.ch[y * cols + col] === SPACE && !taken[y * cols + col]) y++;
    return y;
  });
  const bases = Int16Array.from({ length: cols }, (_, col) => Math.min(...canopy.subarray(Math.max(0, col - 8), col + 9)));
  const tops = Float32Array.from({ length: cols }, (_, col) => {
    const a = colAngle[col];
    const n = 0.62 * fold(a, 3.1, 7) ** 2 + 0.28 * fold(a, 8.3, 40) + 0.1 * noise1(a * 31 + 90);
    return bases[col] - focal * Math.tan(rise * clamp(n - 0.12, 0, 1));
  });
  for (let col = 0; col < cols; col++) {
    const foot = groundTop[col];
    const top = Math.max(0, Math.floor(tops[col]));
    const left = tops[col - 1] ?? tops[col];
    const right = tops[col + 1] ?? tops[col];
    // Snow caps the top part of each peak taller than a few rows.
    const snowline = bases[col] - top > 2 ? top + (bases[col] - top) * 0.45 : -1;
    const lit = right < left ? 1.15 : 0.8;
    for (let y = top; y < foot; y++) {
      const i = y * cols + col;
      if (grid.ch[i] !== SPACE || taken[i]) continue;
      const tip = y === top;
      const ch = tip ? (left > tops[col] && right > tops[col] ? "^" : right < left ? "/" : "\\") : y < snowline ? (noise2(col * 0.7, y * 1.3) > 0.45 ? "*" : "'") : noise2(col * 0.8, y * 1.3) > 0.5 ? ":" : ".";
      grid.put(col, y, ch, scale(y < snowline || tip ? snow : rock, lit * (0.85 + 0.15 * noise2(col, y))));
      taken[i] = 1;
    }
  }
}

/** Flat-topped mesas with steep sides and banded rock along the horizon, over low dunes. */
function paintMesas(grid: Grid, taken: Uint8Array, colAngle: Float32Array, groundTop: Int16Array, focal: number, rock: Rgb) {
  const { cols } = grid;
  const tops = Int16Array.from({ length: cols }, (_, col) => {
    const a = colAngle[col];
    const n = 0.6 * noise1(a * 8 + 7) + 0.4 * noise1(a * 17 + 50);
    // Each stretch of sky about 7 degrees wide has one height, so a mesa's top stays flat or takes one step.
    const plateau = clamp((n - 0.6) * 18, 0, 1) * (0.5 + 0.5 * noise1(Math.round(a * 8 + 7) * 1.37));
    const dunes = 0.15 * noise1(a * 25 + 90);
    return Math.round(groundTop[col] - focal * Math.tan(0.045 * Math.max(plateau, dunes)));
  });
  for (let col = 0; col < cols; col++) {
    const top = Math.max(0, tops[col]);
    const left = tops[col - 1] ?? top;
    const right = tops[col + 1] ?? top;
    for (let y = top; y < groundTop[col]; y++) {
      const i = y * cols + col;
      if (grid.ch[i] !== SPACE || taken[i]) continue;
      const band = y % 3 === 0;
      const ch = y === top ? (left > top && right > top ? "^" : left > top ? "/" : right > top ? "\\" : "_") : y < left || y < right ? "|" : band ? ":" : ".";
      grid.put(col, y, ch, scale(rock, y === top ? 1.1 : band ? 0.8 : 0.95));
      taken[i] = 1;
    }
  }
}

/** A saguaro: a ribbed trunk with one or two arms that bend up, lit on the left; a far one is a "Y". */
function paintCactus(grid: Grid, taken: Uint8Array, x: number, base: number, h: number, c: Rgb, rng: Rng) {
  const tall = Math.max(1, Math.round(h));
  const cells = new Map<number, string>();
  const put = (dx: number, k: number, ch: string) => cells.set(k * 1000 + dx + 500, ch);
  if (tall <= 3) {
    put(0, 0, "Y");
    for (let k = 1; k < tall; k++) put(0, k, "|");
  } else {
    const trunk = tall < 8 ? 1 : tall < 16 ? 2 : 3;
    const arm = Math.max(1, trunk - 1);
    const left = -Math.floor((trunk - 1) / 2);
    const right = left + trunk - 1;
    const caps = ["n", "()", ".-."];
    const column = (x0: number, w: number, k0: number, k1: number) => {
      for (let j = 0; j < w; j++) put(x0 + j, k0, caps[w - 1][j]);
      for (let k = k0 + 1; k <= k1; k++) for (let j = 0; j < w; j++) put(x0 + j, k, w > 2 && j > 0 && j < w - 1 ? ":" : "|");
    };
    column(left, trunk, 0, tall - 1);
    const sides = rng.next() < 0.5 ? [-1, 1] : [1, -1];
    const arms = tall < 8 || rng.next() < 0.2 ? 1 : 2;
    for (let a = 0; a < arms; a++) {
      const side = sides[a];
      const elbow = Math.max(2, tall - 1 - Math.round(tall * (0.3 + rng.next() * 0.15) + a * tall * 0.1));
      const top = Math.max(1, Math.min(elbow - 1, Math.round(elbow - tall * (0.22 + rng.next() * 0.14))));
      const gap = tall < 8 ? 1 : 1 + Math.round(rng.next());
      const ax = side < 0 ? left - gap - arm : right + gap + 1;
      column(ax, arm, top, elbow);
      for (let j = side < 0 ? ax : right + 1; j <= (side < 0 ? left - 1 : ax + arm - 1); j++) put(j, elbow, "_");
      put(side < 0 ? ax : ax + arm - 1, elbow, side < 0 ? "\\" : "/");
    }
  }
  for (const [key, ch] of cells) {
    const dx = (key % 1000) - 500;
    const row = base - tall + Math.floor(key / 1000);
    const i = row * grid.cols + x + dx;
    if (!grid.inside(x + dx, row) || taken[i]) continue;
    grid.put(x + dx, row, ch, scale(c, !cells.has(key - 1) ? 1.15 : !cells.has(key + 1) ? 0.8 : 1));
    taken[i] = 1;
  }
}

/** A palm: a ringed trunk that curves to one side as it rises, under a crown of drooping fronds with coconuts; a far one is a "T". */
function paintPalm(grid: Grid, taken: Uint8Array, x: number, base: number, h: number, trunk: Rgb, leaves: Rgb, rng: Rng) {
  const tall = Math.max(1, Math.round(h));
  const cells = new Map<number, [string, Rgb]>();
  const put = (dx: number, k: number, ch: string, c: Rgb) => cells.set(k * 1000 + dx + 500, [ch, c]);
  if (tall <= 3) {
    put(0, 0, "T", leaves);
    for (let k = 1; k < tall; k++) put(0, k, "|", trunk);
  } else {
    const crown = tall < 7 ? 1 : 2;
    const lean = Math.round((rng.next() - 0.5) * tall * 0.35);
    let prev = 0;
    for (let k = tall - 1; k >= crown; k--) {
      const u = (tall - 1 - k) / Math.max(1, tall - 1 - crown);
      const dx = Math.round(lean * u * u);
      put(dx, k, dx !== prev ? (lean > 0 ? "/" : "\\") : k % 2 ? ")" : "(", trunk);
      prev = dx;
    }
    put(lean - 1, 0, "\\", leaves);
    put(lean, 0, "|", leaves);
    put(lean + 1, 0, "/", leaves);
    if (crown === 1) {
      put(lean - 2, 0, "_", leaves);
      put(lean + 2, 0, "_", leaves);
    } else {
      const reach = Math.max(2, Math.round(tall * 0.45));
      for (let d = 2; d <= reach; d++) {
        const droop = d > reach * 0.6 ? 1 : 0;
        put(lean - d, droop, d === reach ? "/" : droop ? "'" : "_", leaves);
        put(lean + d, droop, d === reach ? "\\" : droop ? "'" : "_", leaves);
      }
      put(lean - 1, 1, "/", leaves);
      put(lean, 1, "@", trunk);
      put(lean + 1, 1, "\\", leaves);
    }
  }
  for (const [key, [ch, c]] of cells) {
    const dx = (key % 1000) - 500;
    const row = base - tall + Math.floor(key / 1000);
    const i = row * grid.cols + x + dx;
    if (!grid.inside(x + dx, row) || taken[i]) continue;
    grid.put(x + dx, row, ch, scale(c, !cells.has(key - 1) ? 1.15 : !cells.has(key + 1) ? 0.8 : 1));
    taken[i] = 1;
  }
}

/** A far pine as a filled cone: a tip, sloped edges, and needles lit on the left. */
function paintSmallPine(grid: Grid, taken: Uint8Array, x: number, base: number, h: number, c: Rgb) {
  const tall = Math.max(1, Math.round(h));
  for (let k = 0; k < tall; k++) {
    const y = base - tall + k;
    const half = Math.floor(((k + 1) / tall) * h * 0.3);
    for (let dx = -half; dx <= half; dx++) {
      const i = y * grid.cols + x + dx;
      if (!grid.inside(x + dx, y) || taken[i]) continue;
      const ch = k === 0 ? "^" : half && dx === -half ? "/" : half && dx === half ? "\\" : dx <= 0 ? "A" : "^";
      grid.put(x + dx, y, ch, scale(c, dx <= 0 ? 1.1 : 0.8));
      taken[i] = 1;
    }
  }
}

const put = (grid: Grid, x: number, y: number, ch: string, c: Rgb) => grid.put(Math.floor(x), Math.floor(y), ch, c);

/** How many flowing dots, how many seconds each one lives, and yards a second per unit of slope. */
const FLOW = { dots: 90, life: 2.6, speed: 50 };

export type FlowDot = { p: Point; glow: number };

/** Dots that drift downhill over the green, each from a fresh random spot every FLOW.life seconds; steeper ground carries them faster. */
export function flowDots(hole: Hole, time: number): FlowDot[] {
  if (!hole.contour) return [];
  const g = hole.green;
  const [sin, cos] = [Math.sin(g.angle), Math.cos(g.angle)];
  const dots: FlowDot[] = [];
  for (let i = 0; i < FLOW.dots; i++) {
    const clock = time / FLOW.life + hash(i, 7);
    const cycle = Math.floor(clock);
    const age = clock - cycle;
    const a = hash(i, cycle * 3 + 1) * Math.PI * 2;
    const r = Math.sqrt(hash(i, cycle * 3 + 2)) * 0.95;
    const [across, along] = [Math.cos(a) * r * g.rx, Math.sin(a) * r * g.ry];
    let p = { x: g.x + across * cos + along * sin, y: g.y - across * sin + along * cos };
    const steps = Math.ceil(age * 8);
    const dt = (age * FLOW.life) / Math.max(1, steps);
    for (let k = 0; k < steps; k++) {
      const grade = slopeAt(hole, p.x, p.y);
      p = { x: p.x - grade.x * FLOW.speed * dt, y: p.y - grade.y * FLOW.speed * dt };
    }
    if (inBlob(g, p.x, p.y)) dots.push({ p, glow: Math.sin(Math.PI * age) });
  }
  return dots;
}

const flowColor = (glow: number, tint: Rgb) => scale(lit(mix(LOOKS[Surface.Green].color, WHITE, 0.7), tint), 0.4 + 0.6 * glow);

/** The flowing dots on the 3D view; draw them before the golfer, flag and ball so those stay on top. */
export function drawFlow(frame: Grid, view: View, dots: FlowDot[]) {
  for (const d of dots) {
    const at = project(view.cam, d.p.x, d.p.y, 0);
    if (at) put(frame, at.col, at.row, ".", flowColor(d.glow, view.light.tint));
  }
}

/** How much of a putt's path the read-out shows: enough to see the curve start, not where it ends. */
const PUTT_LINE_SHARE = 0.45;

/** The first part of a putt's path, the part the read-out shows. */
export function puttLineStart(line: Point[]): Point[] {
  const total = line.reduce((sum, p, i) => (i ? sum + dist(line[i - 1], p) : 0), 0);
  const start = [line[0]];
  for (let i = 1, walked = 0; i < line.length; i++) {
    walked += dist(line[i - 1], line[i]);
    if (walked > total * PUTT_LINE_SHARE) break;
    start.push(line[i]);
  }
  return start;
}

/** A putt's path as a line of ":" marks, one a cell. */
export function drawPuttLine(frame: Grid, cam: Camera, line: Point[]) {
  let last = -1;
  for (const point of line) {
    const p = project(cam, point.x, point.y, 0);
    if (!p) continue;
    const cell = Math.floor(p.row) * frame.cols + Math.floor(p.col);
    if (cell === last) continue;
    last = cell;
    put(frame, p.col, p.row, ":", AIM);
  }
}

/** The flag on its pin, at least two rows tall and streaming with the wind; it covers the aim line's dots but never a mark's number. */
export function drawFlag(frame: Grid, cam: Camera, hole: Hole, time: number) {
  const base = project(cam, hole.pin.x, hole.pin.y, 0);
  const top = project(cam, hole.pin.x, hole.pin.y, 2.6);
  if (!base || !top) return;
  const mark = (x: number, y: number, ch: string, c: Rgb) => {
    const inside = x >= 0 && y >= 0 && x < frame.cols && y < frame.rows;
    if (inside && !/[0-9()]/.test(String.fromCharCode(frame.ch[y * frame.cols + x]))) frame.put(x, y, ch, c);
  };
  // Never shorter than two rows, so it can be found from the tee, and never towering over a close putt.
  const tall = clamp(Math.round(base.row - top.row), 2, Math.max(4, Math.round(frame.rows * 0.07)));
  const x = Math.floor(base.col);
  const y = Math.floor(base.row);
  for (let k = 1; k <= tall; k++) mark(x, y - k, "|", WHITE);
  const across = hole.wind.x * cam.r[0] + hole.wind.y * cam.r[1];
  const side = across < 0 ? -1 : 1;
  const flap = Math.sin(time * (3 + Math.hypot(hole.wind.x, hole.wind.y) * 0.4)) > 0;
  mark(x + side, y - tall, side > 0 ? ">" : "<", FLAG);
  if (tall > 4) mark(x + 2 * side, y - tall, flap ? "-" : side > 0 ? ">" : "<", FLAG);
  mark(x, y, "o", scale(WHITE, 0.75));
}

/** A dotted aim line, numbered 1 to (4) where each quarter of the meter carries; `marks` holds those four distances. */
export function drawAim(frame: Grid, cam: Camera, ball: Point, aim: number, marks: number[]) {
  const d = toward(aim);
  const reach = marks[marks.length - 1];
  const at = (s: number) => project(cam, ball.x + d.x * s, ball.y + d.y * s, 0);
  let last = -1;
  for (let s = 2; s < reach; s += 1) {
    const p = at(s);
    if (!p) continue;
    const row = Math.floor(p.row);
    if (row === last) continue;
    last = row;
    if ((row & 1) === 0) put(frame, p.col, p.row, ".", scale(AIM, 0.7));
  }
  marks.forEach((s, k) => {
    const p = at(s);
    if (!p) return;
    put(frame, p.col, p.row, String(k + 1), AIM);
    if (k === marks.length - 1) {
      put(frame, p.col - 1, p.row, "(", AIM);
      put(frame, p.col + 1, p.row, ")", AIM);
    }
  });
}

/** The side view's scale, the same for every club: yards across the box and yards up it. */
const SIDE_YARDS = 250;
const SIDE_HEIGHT = 36;

/** The shot from the side, one scale for every club: the ground along the aim line, trees on it, the full swing's arc (an "x" at a tree hit), then the real flight. On a hill the box also fits the ground's rise and fall. */
export function drawSide(
  frame: Grid,
  box: { x: number; y: number; w: number; h: number },
  o: { hole: Hole; start: Point; aim: number; plan: { samples: Sample[]; tree: boolean } | null; flight: Sample[] | null; upTo: number },
) {
  const { x: x0, y: y0, w, h } = box;
  for (let y = y0; y < y0 + h; y++) frame.ch.fill(32, y * frame.cols + x0, y * frame.cols + x0 + w);
  const d = toward(o.aim);
  const from = reliefAt(o.hole, o.start.x, o.start.y);
  const yards = (col: number) => ((col - x0 - 1) / (w - 2)) * SIDE_YARDS;
  /** The ground's height along the aim line, from the ball's ground. */
  const riseAt = (s: number) => reliefAt(o.hole, o.start.x + d.x * s, o.start.y + d.y * s) - from;
  const profile = Array.from({ length: w }, (_, k) => riseAt(yards(x0 + k)));
  const low = Math.min(0, ...profile);
  const span = SIDE_HEIGHT + Math.max(0, ...profile) - low;
  const rowOf = (z: number) => y0 + h - 1 - ((z - low) / span) * (h - 1);
  const ahead = (p: Point) => (p.x - o.start.x) * d.x + (p.y - o.start.y) * d.y;
  /** A sample's cell; its height counts from the ground under it, so it is lifted by that ground's height. */
  const cell = (s: Sample) => ({ col: x0 + 1 + (ahead(s) / SIDE_YARDS) * (w - 2), row: rowOf(s.z + reliefAt(o.hole, s.x, s.y) - from) });
  const grass = scale(LOOKS[Surface.Fairway].color, 0.7);
  for (let k = 0; k < w; k++) put(frame, x0 + k, Math.round(rowOf(profile[k])), "_", grass);
  for (const t of o.hole.trees) {
    const off = Math.abs((t.x - o.start.x) * d.y - (t.y - o.start.y) * d.x);
    if (ahead(t) < 1 || off > treeReach(t, t.height * 0.1) + 0.5 || underTree(t, o.start)) continue;
    const base = cell({ ...t, z: 0 });
    const top = cell({ ...t, z: t.height });
    if (base.col >= x0 + w) continue;
    const mark = TREE_MARK[t.kind];
    for (let y = Math.round(base.row) - 1; y >= Math.max(y0, Math.round(top.row)); y--) put(frame, base.col, y, y === Math.round(top.row) ? mark.top : mark.body, mark.color);
  }
  const trace = (samples: Sample[], upTo: number, c: Rgb) => {
    for (let k = 1; k <= upTo; k++) {
      const p = cell(samples[k]);
      if (p.col >= x0 && p.col < x0 + w && p.row >= y0) put(frame, p.col, p.row, samples[k].z > 0.3 ? "." : "_", c);
    }
  };
  if (o.plan) {
    const plan = o.plan.samples;
    trace(plan, plan.length - 1, scale(AIM, 0.8));
    const end = cell(plan[plan.length - 1]);
    put(frame, end.col, end.row, o.plan.tree ? "x" : "4", AIM);
  }
  const ball = cell({ ...o.start, z: 0 });
  if (o.flight) {
    const last = Math.min(o.upTo, o.flight.length - 1);
    trace(o.flight, last, scale(WHITE, 0.6));
    const p = cell(o.flight[last]);
    if (p.col >= x0 && p.col < x0 + w) put(frame, p.col, Math.max(y0, p.row), "o", WHITE);
  } else put(frame, ball.col, ball.row, "o", WHITE);
}

/** Distance boards down the left side of the range, every 50 yards. */
export function drawYardage(frame: Grid, cam: Camera, hole: Hole) {
  for (let s = 50; s < hole.length; s += 50) {
    const at = pointAlong(hole, s);
    const p = project(cam, at.x - Math.cos(at.angle) * hole.fairway.half * 0.8, at.y + Math.sin(at.angle) * hole.fairway.half * 0.8, 0);
    if (p && p.row < cam.rows) text(frame, Math.floor(p.col) - 1, Math.floor(p.row), String(s), scale(WHITE, 0.85));
  }
}

/** The ball, its shadow on the ground, and the trail of where it has flown; after a tree hit (sample `hit`), a few needles fall. */
export function drawBall(frame: Grid, cam: Camera, samples: Sample[], upTo: number, trail: boolean, hit: number | null = null) {
  if (hit !== null && upTo >= hit) {
    const at = samples[hit];
    const t = (upTo - hit) / SAMPLE_HZ;
    for (let k = 0; k < 6; k++) {
      const z = at.z + 1 - t * (2 + 3 * hash(k, 3));
      const p = z > 0 ? project(cam, at.x + (hash(k, 1) - 0.5) * 4, at.y + (hash(k, 2) - 0.5) * 4, z) : null;
      if (p) put(frame, p.col, p.row, k % 2 ? "," : "'", scale(PINE, 2.2));
    }
  }
  if (trail) {
    for (let k = 0; k < upTo; k += 2) {
      const s = samples[k];
      const p = project(cam, s.x, s.y, s.z);
      if (p) put(frame, p.col, p.row, s.z > 0.5 ? "'" : ".", scale(WHITE, 0.45));
    }
  }
  const s = samples[Math.min(upTo, samples.length - 1)];
  if (s.z < 0) return;
  if (s.z > 0.3) {
    const shadow = project(cam, s.x, s.y, 0);
    if (shadow) put(frame, shadow.col, shadow.row, ".", [0.1, 0.2, 0.08]);
  }
  const p = project(cam, s.x, s.y, s.z);
  if (p) put(frame, p.col, p.row, p.depth < 120 ? "o" : "*", WHITE);
}

const poseCells = new Map<FigureDef, FigureCell[]>();

/** The golfer standing at the ball, the club head just behind it; figures are shaded for moonlight, so daylight brightens them. */
export function drawGolfer(frame: Grid, cam: Camera, ball: Point, pose: FigureDef) {
  const at = project(cam, ball.x, ball.y, 0);
  if (!at) return;
  let cells = poseCells.get(pose);
  if (!cells) poseCells.set(pose, (cells = figureCells(pose)));
  const x0 = Math.floor(at.col) - BALL_CELL.x;
  const y0 = Math.floor(at.row) - BALL_CELL.y;
  const own = new Set(cells.map((cell) => `${cell.x},${cell.y}`));
  // A one-cell gap on each side keeps the golfer's outline clear of the grass behind.
  for (const cell of cells) {
    for (const dx of [-1, 1]) {
      const x = x0 + cell.x + dx;
      const y = y0 + cell.y;
      if (!own.has(`${cell.x + dx},${cell.y}`) && frame.inside(x, y)) frame.ch[y * frame.cols + x] = SPACE;
    }
  }
  for (const cell of cells) frame.put(x0 + cell.x, y0 + cell.y, String.fromCharCode(cell.code), scale(cell.c, 1.2));
}

/** Writes text into a row, clipped to the grid. */
export function text(grid: Grid, x: number, y: number, s: string, c: Rgb) {
  for (let k = 0; k < s.length; k++) if (s[k] !== " ") grid.put(x + k, y, s[k], c);
}

/** The hole seen from above. */
export type MapView = { grid: Grid; toCell: (p: Point) => { col: number; row: number } };

/** The map never shows less than this many yards up and down, so a short putt still has some green around it. */
const MAP_MIN_SPAN = 16;

/** The quarter marks the map must fit: those short of the pin and the first one past it, so a chip's map stays on the green. */
export function markPoints(hole: Hole, ball: Ball, aim: number, clubIndex: number): Point[] {
  const d = toward(aim);
  const carries = quarterCarries(hole, ball, clubIndex, aim);
  const past = carries.findIndex((carry) => carry >= dist(ball, hole.pin));
  return carries.slice(0, past < 0 ? carries.length : past + 1).map((carry) => ({ x: ball.x + d.x * carry, y: ball.y + d.y * carry }));
}

/** What a map shows: the shot from the ball (the corner map), the whole hole, or the green up close. */
export type MapMode = "shot" | "hole" | "green";
/** The green up close shows this many yards past its edge, so bunkers and water beside it show. */
const GREEN_MARGIN = 10;
/** A ball this close to the pin stays in the green close-up, so a chip shows where it starts. */
const CHIP_RANGE = 60;

/** The full map shows the green up close when `club` can reach it, so the player sees what the shot lands on, and the whole hole otherwise. */
export function fullMapMode(hole: Hole, ball: Ball, club: number): MapMode {
  return shotReach(hole, ball, club, heading(ball, hole.pin)) >= dist(ball, hole.green) - Math.max(hole.green.rx, hole.green.ry) ? "green" : "hole";
}

/** What the map must show: `fit` both ways, while `ahead` (the green and the hole just past the pin) only stretches it up and down. */
export function mapFocus(hole: Hole, ball: Point, mode: MapMode, marks: Point[]): { fit: Point[]; ahead: Point[] } {
  if (mode === "hole") return { fit: hole.path, ahead: [] };
  if (mode === "green") {
    const g = hole.green;
    const reach = Math.max(g.rx, g.ry) + GREEN_MARGIN;
    const ring = Array.from({ length: 8 }, (_, k) => {
      const d = toward((k * Math.PI) / 4);
      return { x: g.x + d.x * reach, y: g.y + d.y * reach };
    });
    return { fit: dist(ball, hole.pin) <= CHIP_RANGE ? [...ring, ball] : ring, ahead: [] };
  }
  const d = toward(heading(ball, hole.pin));
  const forward = (p: Point) => (p.x - ball.x) * d.x + (p.y - ball.y) * d.y;
  const far = forward(hole.pin) + 12;
  const g = hole.green;
  const [along, across] = [toward(g.angle), toward(g.angle + Math.PI / 2)];
  const edges = [1, -1].flatMap((k) => [
    { x: g.x + along.x * g.ry * k, y: g.y + along.y * g.ry * k },
    { x: g.x + across.x * g.rx * k, y: g.y + across.y * g.rx * k },
  ]);
  return { fit: [ball, hole.pin, ...marks], ahead: [...edges, ...hole.path.filter((p) => forward(p) > 0 && forward(p) <= far)] };
}

/** The map turned so the shot from `from` to the pin runs straight up, scaled to show `focus` (see mapFocus); `looks` draws the green's slopes that stand still. */
export function renderMap(hole: Hole, cols: number, rows: number, from: Point, focus: { fit: Point[]; ahead: Point[] }, looks: readonly SlopeLook[] = []): MapView {
  const grid = new Grid(cols, rows);
  const f = toward(heading(from, hole.pin));
  const r = { x: f.y, y: -f.x };
  let minA = Infinity;
  let maxA = -Infinity;
  let minF = Infinity;
  let maxF = -Infinity;
  for (const p of [...focus.fit, ...focus.ahead]) {
    const b = p.x * f.x + p.y * f.y;
    minF = Math.min(minF, b);
    maxF = Math.max(maxF, b);
  }
  for (const p of focus.fit) {
    const a = p.x * r.x + p.y * r.y;
    minA = Math.min(minA, a);
    maxA = Math.max(maxA, a);
  }
  const pad = clamp((maxF - minF) * 0.15, 4, 38);
  minA -= pad;
  maxA += pad;
  const grow = Math.max(pad * 0.4, (MAP_MIN_SPAN - (maxF - minF)) / 2);
  minF -= grow;
  maxF += grow;
  const yards = Math.max((maxF - minF) / rows, (maxA - minA) / (cols * CELL_ASPECT));
  const midA = (minA + maxA) / 2;
  // Spare rows go past the far end, where a long shot ends up, rather than behind the ball.
  const midF = minF + (rows * yards) / 2;
  const toWorld = (col: number, row: number): Point => {
    const a = midA + (col - cols / 2) * CELL_ASPECT * yards;
    const b = midF + (rows / 2 - row) * yards;
    return { x: r.x * a + f.x * b, y: r.y * a + f.y * b };
  };
  const counts = new Uint8Array(KINDS);
  const terrain = TERRAIN_LOOKS[hole.course.terrain];
  const depth = hole.contour && looks.includes("shade") ? hole.contour : null;
  const lines = hole.contour !== null && looks.includes("lines");
  const arrows = hole.contour !== null && looks.includes("arrows");
  /** A world direction as cells on the map: columns right and rows down. */
  const onMap = (d: Point) => ({ dc: (d.x * r.x + d.y * r.y) / (CELL_ASPECT * yards), dr: -(d.x * f.x + d.y * f.y) / yards });
  const light = lightOf(hole.sky);
  // Hills are lit from the map's top left, as on a printed map: slopes facing that way are brighter.
  const glow = { x: (f.x - r.x) / Math.SQRT2, y: (f.y - r.y) / Math.SQRT2 };
  const hillShade = (relief: Relief, p: Point) => {
    const g = reliefGrade(relief, p.x, p.y);
    return clamp((1 - g.x * glow.x - g.y * glow.y) / Math.hypot(g.x, g.y, 1), 0.45, 1.35);
  };
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      counts.fill(0);
      let low = Infinity;
      let high = -Infinity;
      for (let k = 0; k < 4; k++) {
        const p = toWorld(col + 0.25 + (k % 2) * 0.5, row + 0.25 + Math.floor(k / 2) * 0.5);
        counts[groundAt(hole, p.x, p.y).surface]++;
        if (lines) {
          const z = heightAt(hole, p.x, p.y);
          low = Math.min(low, z);
          high = Math.max(high, z);
        }
      }
      let surface: SurfaceId = Surface.Trees;
      for (let s = 1; s < KINDS; s++) if (counts[s] > counts[surface]) surface = s as SurfaceId;
      const look = terrain[surface];
      const mid = toWorld(col + 0.5, row + 0.5);
      const green = onGreen(surface);
      const grade = green && (lines || arrows) ? slopeAt(hole, mid.x, mid.y) : null;
      const steep = grade ? Math.hypot(grade.x, grade.y) : 0;
      if (grade && lines && Math.floor(low / CONTOUR_STEP) !== Math.floor(high / CONTOUR_STEP) && steep > 1e-4) {
        const m = onMap({ x: -grade.y, y: grade.x });
        grid.put(col, row, lineChar(m.dc, m.dr), markColor(steep, light.tint));
      } else if (grade && arrows && steep >= FLAT && row % 2 === 0 && (col + (row % 4 ? 1 : 0)) % 3 === 0) {
        grid.put(col, row, arrowFor({ x: -grade.x, y: -grade.y }, heading(from, hole.pin)), markColor(steep, light.tint));
      } else {
        const shaded = (depth && green ? depthShade(heightAt(hole, mid.x, mid.y), depth) : 1) * (hole.relief ? hillShade(hole.relief, mid) : 1);
        grid.put(col, row, look.map, scale(look.mapColor ?? scale(look.color, 0.85), shaded));
      }
    }
  }
  const toCell = (p: Point) => {
    const a = p.x * r.x + p.y * r.y;
    const b = p.x * f.x + p.y * f.y;
    return { col: cols / 2 + (a - midA) / (CELL_ASPECT * yards), row: rows / 2 - (b - midF) / yards };
  };
  // A tree standing out in the rough or the fairway is one a shot must play around, so it gets its own mark.
  for (const t of hole.trees) {
    if (groundAt(hole, t.x, t.y).surface === wildOf(hole)) continue;
    const cell = toCell(t);
    if (grid.inside(Math.floor(cell.col), Math.floor(cell.row))) grid.put(Math.floor(cell.col), Math.floor(cell.row), TREE_MARK[t.kind].map, TREE_MARK[t.kind].color);
  }
  return { grid, toCell };
}

/** Copies the map into `frame` at (x0, y0) with the pin, the ball, the aim and the last shot drawn on it. */
export function composeMap(
  map: MapView,
  frame: Grid,
  x0: number,
  y0: number,
  o: { hole: Hole; ball: Point; aim: number | null; marks: number[]; samples: Sample[] | null; upTo: number; history: Point[]; flow?: FlowDot[]; line?: Point[] },
) {
  const { grid } = map;
  for (let row = 0; row < grid.rows; row++) {
    for (let col = 0; col < grid.cols; col++) {
      const i = row * grid.cols + col;
      frame.put(x0 + col, y0 + row, String.fromCharCode(grid.ch[i]), [grid.r[i], grid.g[i], grid.b[i]]);
    }
  }
  const at = (p: Point, ch: string, c: Rgb) => {
    const cell = map.toCell(p);
    if (cell.col >= 0 && cell.row >= 0 && cell.col < grid.cols && cell.row < grid.rows) frame.put(x0 + Math.floor(cell.col), y0 + Math.floor(cell.row), ch, c);
  };
  for (const d of o.flow ?? []) at(d.p, ".", flowColor(d.glow, [1, 1, 1]));
  for (const p of o.history) at(p, "x", scale(WHITE, 0.6));
  if (o.samples) for (let k = 0; k <= Math.min(o.upTo, o.samples.length - 1); k += 3) at(o.samples[k], ".", WHITE);
  const d = toward(o.aim ?? 0);
  const along = (s: number) => ({ x: o.ball.x + d.x * s, y: o.ball.y + d.y * s });
  if (o.aim !== null) for (let s = 6; s < o.marks[o.marks.length - 1]; s += 6) at(along(s), ".", scale(AIM, 0.8));
  for (const p of o.line ?? []) at(p, ":", AIM);
  at(o.hole.pin, "P", FLAG);
  // As in the 3D view, a quarter mark's number on the pin wins: it says that mark reaches the hole.
  if (o.aim !== null) o.marks.forEach((s, k) => at(along(s), String(k + 1), AIM));
  const shown = o.samples ? o.samples[Math.min(o.upTo, o.samples.length - 1)] : o.ball;
  at(shown, "o", WHITE);
}
