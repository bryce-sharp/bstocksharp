import { Surface } from "./course";
import type { Ball } from "./shot";

// The month's official round and practice bests, kept in this browser until the game has its own tables.

const key = (month: string) => `fairway.month.${month}`;

/** Where an official hole stands: holed, or the ball to play next, the strokes taken, and where the last stroke was played from. */
export type Standing = { holed: boolean; strokes: number; ball: Ball; last: Ball | null };

/** A month in this browser: the official score on each hole (null until holed), the hole left partway, and the best practice score on each hole. */
export type MonthRound = { scores: (number | null)[]; playing: (Standing & { n: number }) | null; best: (number | null)[] };

/** Nine scores from saved data; anything but a whole number of strokes reads as not played. */
const slots = (v: unknown) =>
  Array.from({ length: 9 }, (_, i) => {
    const s: unknown = Array.isArray(v) ? v[i] : null;
    return typeof s === "number" && Number.isInteger(s) && s > 0 ? s : null;
  });

const empty = (): MonthRound => ({ scores: slots(null), playing: null, best: slots(null) });

const SURFACES: readonly number[] = Object.values(Surface);
const isBall = (b: unknown): b is Ball =>
  typeof b === "object" && b !== null && "x" in b && "y" in b && "lie" in b && Number.isFinite(b.x) && Number.isFinite(b.y) && typeof b.lie === "number" && SURFACES.includes(b.lie);

/** The hole left partway from saved data, or null when it is not a whole one. */
function readPlaying(v: unknown): MonthRound["playing"] {
  if (typeof v !== "object" || v === null || !("n" in v) || !("strokes" in v) || !("ball" in v)) return null;
  const { n, strokes, ball } = v;
  const last = "last" in v && isBall(v.last) ? v.last : null;
  return typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 9 && typeof strokes === "number" && Number.isInteger(strokes) && strokes > 0 && isBall(ball) ? { holed: false, n, strokes, ball, last } : null;
}

/** The month's round as this browser saved it; anything missing or unreadable reads as not played. */
export function loadRound(month: string): MonthRound {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key(month)) ?? "null");
    if (typeof saved !== "object" || saved === null) return empty();
    const scores = slots("scores" in saved ? saved.scores : null);
    const playing = readPlaying("playing" in saved ? saved.playing : null);
    // A hole left partway can only be the round's next hole.
    return { scores, playing: playing?.n === scores.indexOf(null) + 1 ? playing : null, best: slots("best" in saved ? saved.best : null) };
  } catch {
    return empty();
  }
}

export function saveRound(month: string, round: MonthRound) {
  try {
    localStorage.setItem(key(month), JSON.stringify(round));
  } catch {
    // Storage can be blocked; the round then only lasts while the page is open.
  }
}

/** The official round's next hole, from 1 to 9, or null once all nine are holed. */
export function nextHole(r: MonthRound): number | null {
  const i = r.scores.findIndex((s) => s === null);
  return i < 0 ? null : i + 1;
}

export const roundStarted = (r: MonthRound) => r.playing !== null || r.scores.some((s) => s !== null);

/** The round with official hole `n` where it now stands; a holed score is fixed for good. Returns the same round when nothing changed. */
export function playOn(r: MonthRound, n: number, s: Standing): MonthRound {
  if (r.scores[n - 1] !== null || !s.strokes) return r;
  if (s.holed) return { ...r, scores: r.scores.map((v, i) => (i === n - 1 ? s.strokes : v)), playing: null };
  const p = r.playing;
  if (p?.n === n && p.strokes === s.strokes && p.ball.x === s.ball.x && p.ball.y === s.ball.y) return r;
  return { ...r, playing: { ...s, n } };
}

/** The round with a practice score on hole `n` kept if it is the best yet. Returns the same round when it is not. */
export function practiced(r: MonthRound, n: number, strokes: number): MonthRound {
  const best = r.best[n - 1] ?? null;
  return best !== null && best <= strokes ? r : { ...r, best: r.best.map((v, i) => (i === n - 1 ? strokes : v)) };
}
