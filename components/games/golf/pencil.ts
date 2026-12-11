// The pencil that writes the score on the scorecard when the ball drops: its strokes, their timing, and the pencil itself.

export type Pt = { x: number; y: number };
/** One stroke of the pencil, `x` columns into the score's mark, and the character it leaves. */
export type Stroke = { x: number; ch: string; kind: "digit" | "mark" };

/** The strokes that write a mark such as "((3))": the digits from left to right, then each pair of marks from the inside out. */
export function markStrokes(mark: string): Stroke[] {
  const first = mark.search(/\d/);
  const last = first + (/^\d+/.exec(mark.slice(first))?.[0].length ?? 1) - 1;
  const out: Stroke[] = [];
  for (let i = first; i <= last; i++) out.push({ x: i, ch: mark[i]!, kind: "digit" });
  for (let k = 1; first - k >= 0 || last + k < mark.length; k++) {
    if (first - k >= 0) out.push({ x: first - k, ch: mark[first - k]!, kind: "mark" });
    if (last + k < mark.length) out.push({ x: last + k, ch: mark[last + k]!, kind: "mark" });
  }
  return out;
}

/** Milliseconds: gliding in, each kind of stroke, moving per column, the shortest move, resting, and gliding away. */
const PACE = { enter: 400, digit: 240, mark: 170, perCol: 28, minMove: 90, rest: 250, leave: 400 } as const;
/** Where the pencil glides in from and away to, in cells from the start of the mark: off the board, to the right and below. */
const AWAY: Pt = { x: 60, y: 4 };

type Seg = { kind: "enter" | "move" | "stroke" | "rest" | "leave"; t0: number; ms: number; a: Pt; b: Pt; i: number };
export type Timeline = { mark: string; strokes: Stroke[]; segs: Seg[]; total: number };

/** The pencil's path for a mark, in cells from its start: in from away, a lifted move before each stroke, a rest, and away again. */
export function timeline(mark: string): Timeline {
  const strokes = markStrokes(mark);
  const segs: Seg[] = [];
  let t = 0;
  const add = (kind: Seg["kind"], ms: number, a: Pt, b: Pt, i: number) => {
    segs.push({ kind, t0: t, ms, a, b, i });
    t += ms;
  };
  let at = AWAY;
  strokes.forEach((s, i) => {
    // The point rests just right of the character it writes, so the character shows.
    const tip = { x: s.x + 1, y: 0 };
    if (i === 0) add("enter", PACE.enter, AWAY, tip, i);
    else add("move", Math.max(PACE.minMove, PACE.perCol * Math.abs(tip.x - at.x)), at, tip, i);
    add("stroke", PACE[s.kind], tip, tip, i);
    at = tip;
  });
  add("rest", PACE.rest, at, at, strokes.length);
  add("leave", PACE.leave, at, AWAY, strokes.length);
  return { mark, strokes, segs, total: t };
}

/** The pencil at a moment: its point, how far it is lifted (0 to 1), the mark as written so far, whether the writing is done, and whether the pencil is out of sight. */
export type PencilState = { at: Pt; lift: number; ink: string; done: boolean; gone: boolean };

const lerp = (a: Pt, b: Pt, k: number): Pt => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k));

/** The pencil `ms` after it starts; each character shows as "." for the first part of its stroke. */
export function pencilAt(tl: Timeline, ms: number): PencilState {
  if (ms < 0 || ms >= tl.total) return { at: AWAY, lift: 1, ink: ms < 0 ? "" : tl.mark, done: ms >= 0, gone: true };
  const seg = tl.segs.find((s) => ms < s.t0 + s.ms)!;
  const p = (ms - seg.t0) / seg.ms;
  const shown = tl.strokes.slice(0, seg.i);
  const wet = seg.kind === "stroke" ? tl.strokes[seg.i]! : null;
  if (wet) shown.push(p < 0.45 ? { ...wet, ch: "." } : wet);
  const ink = shown.length ? Array.from(tl.mark, (_, x) => shown.find((s) => s.x === x)?.ch ?? " ").join("") : "";
  const at = seg.kind === "stroke" || seg.kind === "rest" ? seg.a : lerp(seg.a, seg.b, ease(p));
  const lift = { enter: Math.min(1, (1 - p) / 0.3), move: Math.min(1, p / 0.25, (1 - p) / 0.25), stroke: 0, rest: Math.min(1, p / 0.3), leave: 1 }[seg.kind];
  return { at, lift, ink, done: seg.kind === "rest" || seg.kind === "leave", gone: false };
}

/** The pencil lying along the row to the right of its point: the sharpened point, the painted wood, the metal band and the eraser. */
const PENCIL = Array.from("<=======#o", (ch, dx) => {
  const [ink, bg] = dx === 0 ? ["#2f3138", "#e2c48e"] : ch === "=" ? ["#6b4c1c", "#c99a3b"] : ch === "#" ? ["#4c5058", "#a4a9b1"] : ["#7a3f45", "#d99a9e"];
  return { dx, ch, ink, bg };
});

/** Draws the pencil straight onto the canvas with its point at any spot between cells, over the drawn grid; the canvas font must be the grid's. */
export function drawPencil(ctx: CanvasRenderingContext2D, tip: Pt, cellW: number, cellH: number) {
  for (const part of PENCIL) {
    const x = (tip.x + part.dx) * cellW;
    const y = tip.y * cellH;
    ctx.fillStyle = part.bg;
    ctx.fillRect(x, y, cellW + 0.5, cellH + 0.5);
    ctx.fillStyle = part.ink;
    ctx.fillText(part.ch, x, y);
  }
}
