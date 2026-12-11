import { SPACE, type Grid, type Rgb } from "@/components/misc/winter/paint";
import { text } from "./view";

// The clipboard: the game's scorecard, hole notes and settings, drawn in the character grid as papers clipped to a wooden board.

/** A box of cells. */
export type Rect = { x: number; y: number; w: number; h: number };
/** A box of cells filled with a color behind the characters. */
export type Fill = Rect & { color: string };

/** How a piece of text is written: printed, in pencil, printed in green, a small note, or a ruled line. */
export type Ink = "print" | "pencil" | "green" | "note" | "rule";
/** A piece of a line, starting `at` columns in from the page's text edge. */
export type Piece = { at: number; text: string; ink: Ink };
export type Line = Piece[];
/** A page: its lines, which of them can be picked (in order), boxes to shade (`line` counts from the first line), where the pencil writes (kept in view), and words for screen readers. */
export type Page = { name: string; lines: Line[]; picks?: number[]; shades?: { at: number; line: number; w: number; h: number }[]; pen?: { at: number; line: number }; say?: string };

/** Where things were drawn, for taps: the board, each page sticking out below the top one, each line that can be picked, and what turns back a page. */
export type ClipHits = { board: Rect; pages: { page: number; box: Rect }[]; picks: { pick: number; box: Rect }[]; back: Rect[] };

const hex = (h: string): Rgb => {
  const at = (i: number) => Number.parseInt(h.slice(i, i + 2), 16) / 255;
  return [at(1), at(3), at(5)];
};
const WOOD = "#4a3220";
const GRAIN = ["#5e4129", "#6b4a2e", "#3f2a1b", "#55391f"].map(hex);
const STEEL_BG = "#2a2e35";
const STEEL = hex("#c9ced6");
/** The top paper, then each page under it a shade darker. */
const PAPERS = ["#ebe3cc", "#d6cbad", "#c4b894"];
const SHADE = "#ddd2b4";
const INKS: Record<Ink, Rgb> = { print: hex("#2b2620"), pencil: hex("#44464f"), green: hex("#2e5b2a"), note: hex("#7d7562"), rule: hex("#b3a888") };
const CLIP = [".---------------------.", "|  ()   fairway   ()  |", "'---------------------'"];

/** The board's width for a screen `cols` wide. */
const boardWidth = (cols: number) => Math.min(cols - 2, 88);
/** How wide a page's text runs, for a screen `cols` wide. */
export const pageWidth = (cols: number) => boardWidth(cols) - 10;

/** A line of one piece. */
export const line = (s: string, ink: Ink = "print", at = 0): Line => [{ at, text: s, ink }];
/** A ruled line across the page. */
export const ruled = (width: number): Line => line("-".repeat(width), "rule");

/** Splits `s` into lines no wider than `width`, breaking between words; text that fits keeps its own spacing. */
export function wrap(s: string, width: number): string[] {
  if (s.length <= width) return s ? [s] : [];
  const out: string[] = [];
  let cur = "";
  for (const word of s.split(/\s+/).filter(Boolean)) {
    if (cur && cur.length + 1 + word.length > width) {
      out.push(cur);
      cur = word;
    } else cur = cur ? `${cur} ${word}` : word;
  }
  if (cur) out.push(cur);
  return out;
}

/** A score as a scorecard marks it: a circle for under par, a box for over, doubled for two strokes or more; par is plain. */
export function scoreMark(strokes: number, par: number): string {
  const d = strokes - par;
  if (d <= -2) return `((${strokes}))`;
  if (d === -1) return `(${strokes})`;
  if (d === 1) return `[${strokes}]`;
  if (d >= 2) return `[[${strokes}]]`;
  return String(strokes);
}
export const MARKS_KEY = "(3) under par   ((2)) 2 under   [5] over par   [[6]] 2 over";

/** A steady grain pattern, so the wood never shimmers from frame to frame. */
const grain = (x: number, y: number) => {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
};

/** Clears the characters in a box, so the picture under the clipboard never shows through its spaces. */
const clear = (frame: Grid, box: Rect) => {
  for (let y = Math.max(0, box.y); y < Math.min(frame.rows, box.y + box.h); y++) frame.ch.fill(SPACE, y * frame.cols + box.x, y * frame.cols + box.x + box.w);
};

/** Draws the clipboard between rows `top` and `bottom` with page `at` on top and the later pages sticking out below; returns its colors, where things are, and the cell where the pencil writes if it is in view. */
export function drawClipboard(
  frame: Grid,
  top: number,
  bottom: number,
  pages: readonly Page[],
  at: number,
  pick: number | null,
): { fills: Fill[]; hits: ClipHits; pen: { x: number; y: number } | null } {
  const W = boardWidth(frame.cols);
  const below = pages.length - 1;
  const most = Math.max(...pages.map((p) => p.lines.length));
  // The paper keeps one height for every page, so turning a page never moves the board.
  const paperH = Math.max(9, Math.min(most + 8, bottom - top - below - 4));
  const x0 = Math.floor((frame.cols - W) / 2);
  const board: Rect = { x: x0, y: top + 1, w: W, h: paperH + below + 2 };
  const paper: Rect = { x: x0 + 2, y: top + 2, w: W - 4, h: paperH };
  const clip: Rect = { x: Math.floor(frame.cols / 2 - CLIP[0]!.length / 2), y: top, w: CLIP[0]!.length, h: CLIP.length };
  clear(frame, board);
  const fills: Fill[] = [{ ...board, color: WOOD }, { ...paper, color: PAPERS[0]! }];
  for (let y = board.y; y < board.y + board.h; y++) {
    for (let x = board.x; x < board.x + board.w; x++) {
      const onPaper = x >= paper.x && x < paper.x + paper.w && y >= paper.y && y < paper.y + paper.h + below;
      if (!onPaper && grain(x, y) < 0.5) frame.put(x, y, "-=_~"[Math.floor(grain(y, x) * 4)]!, GRAIN[Math.floor(grain(x + 1, y) * 4)]!);
    }
  }

  const hits: ClipHits = { board, pages: [], picks: [], back: [] };
  const left = paper.x + 3;
  const right = paper.x + paper.w - 3;
  for (let k = at + 1; k < pages.length; k++) {
    const box: Rect = { x: paper.x, y: paper.y + paper.h + (k - at - 1), w: paper.w, h: 1 };
    fills.push({ ...box, color: PAPERS[Math.min(k - at, PAPERS.length - 1)]! });
    text(frame, left, box.y, pages[k]!.name.toUpperCase(), INKS.print);
    const label = `PAGE ${k + 1}`;
    text(frame, right - label.length, box.y, label, INKS.note);
    hits.pages.push({ page: k, box });
  }

  clear(frame, clip);
  fills.push({ ...clip, color: STEEL_BG });
  CLIP.forEach((row, i) => text(frame, clip.x, clip.y + i, row, STEEL));

  // A folded corner shows the back of the page before, with its name; the fold and the clip both turn back to it.
  if (at > 0) {
    const { x, y } = paper;
    const flap = PAPERS[2]!;
    fills.push({ x, y, w: 4, h: 1, color: WOOD }, { x, y: y + 1, w: 2, h: 1, color: WOOD }, { x: x + 4, y, w: 1, h: 1, color: flap }, { x: x + 2, y: y + 1, w: 3, h: 1, color: flap }, { x, y: y + 2, w: 5, h: 1, color: flap });
    text(frame, x + 4, y, "/", INKS.print);
    text(frame, x + 2, y + 1, "/ |", INKS.print);
    text(frame, x, y + 2, "/___|", INKS.print);
    const label = `< ${pages[at - 1]!.name.toUpperCase()}`;
    text(frame, x + 7, y + 1, label, INKS.print);
    hits.back.push({ x: board.x, y: board.y, w: x + 9 + label.length - board.x, h: 4 }, clip);
  }

  const page = pages[at]!;
  const width = paper.w - 6;
  // A paper too short for its longest page drops the page number and the gap under the title.
  const tight = most + 8 > paperH;
  const first = paper.y + (tight ? 4 : 5);
  text(frame, left, paper.y + 3, page.name.toUpperCase(), INKS.print);
  const room = paper.h - (tight ? 5 : 8);
  // The lines in view slide down to keep the picked line, or else the line the pencil writes on, in view.
  const keep = (pick === null ? undefined : page.picks?.[pick]) ?? page.pen?.line;
  const from = keep === undefined ? 0 : Math.max(0, keep - room + 2);
  for (const s of page.shades ?? []) {
    const y0 = Math.max(s.line, from);
    const y1 = Math.min(s.line + s.h, from + room);
    if (y1 > y0) fills.push({ x: left + s.at, y: first + y0 - from, w: s.w, h: y1 - y0, color: SHADE });
  }
  page.lines.slice(from, from + room).forEach((ln, i) => {
    const y = first + i;
    const k = page.picks?.indexOf(from + i) ?? -1;
    if (k >= 0) {
      if (k === pick) {
        fills.push({ x: paper.x + 1, y, w: paper.w - 2, h: 1, color: SHADE });
        text(frame, left - 2, y, ">", INKS.pencil);
      }
      // A pick's tap area runs down to the next pick, so a finger need not land on one row.
      const next = page.picks?.[k + 1] ?? from + i + 2;
      hits.picks.push({ pick: k, box: { x: paper.x, y, w: paper.w, h: Math.max(1, Math.min(next, from + room) - from - i) } });
    }
    for (const piece of ln) text(frame, left + piece.at, y, piece.text.slice(0, Math.max(0, width - piece.at)), INKS[piece.ink]);
  });
  if (!tight) text(frame, left, paper.y + paper.h - 2, `PAGE ${at + 1} OF ${pages.length}`, INKS.note);
  const pen = page.pen && page.pen.line >= from && page.pen.line < from + room ? { x: left + page.pen.at, y: first + page.pen.line - from } : null;
  return { fills, hits, pen };
}

/** What a screen reader hears for a page: its own words, or its lines in order without ruled lines or drawn symbols. */
export function pageWords(page: Page): string {
  if (page.say) return page.say;
  const lines = page.lines.map((ln) =>
    ln
      .filter((p) => p.ink !== "rule")
      .map((p) => p.text.replace(/[^\x20-\x7e]/g, "").trim())
      .filter(Boolean)
      .join(" "),
  );
  return [page.name, ...lines.filter(Boolean)].join(". ").replace(/\.\./g, ".");
}
