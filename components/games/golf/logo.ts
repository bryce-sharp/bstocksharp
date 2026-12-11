import { SPACE, type Grid, type Rgb } from "@/components/misc/winter/paint";
import { text } from "./view";

// The fairway.exe wordmark for the menu: each letter five rows tall, drawn by hand so every letter reads at menu size.

const GLYPHS: Record<string, readonly string[]> = {
  F: [" _____ ", "|  ___|", "| |_   ", "|  _|  ", "|_|    "],
  A: ["    _    ", "   / \\   ", "  / _ \\  ", " / ___ \\ ", "/_/   \\_\\"],
  I: [" ___ ", "|_ _|", " | | ", " | | ", "|___|"],
  R: [" ____  ", "|  _ \\ ", "| |_) |", "|  _ < ", "|_| \\_\\"],
  W: ["__        __", "\\ \\      / /", " \\ \\ /\\ / / ", "  \\ V  V /  ", "   \\_/\\_/   "],
  Y: ["__   __", "\\ \\ / /", " \\ V / ", "  | |  ", "  |_|  "],
  ".": ["   ", "   ", "   ", " _ ", "(_)"],
  E: [" _____ ", "| ____|", "|  _|  ", "| |___ ", "|_____|"],
  X: ["__  __", "\\ \\/ /", " \\  / ", " /  \\ ", "/_/\\_\\"],
};

const word = (w: string) => [0, 1, 2, 3, 4].map((r) => [...w].map((ch) => GLYPHS[ch]![r]).join(""));

/** The wordmark with a flag on its end, on one line, then on two lines for narrower screens, then as plain text. */
const FLAG = ["  |>", "  | ", "  | ", "    ", "    "];
const LOOKS: readonly (readonly string[])[] = [word("FAIRWAY.EXE").map((row, r) => row + FLAG[r]), [...word("FAIRWAY"), ...word(".EXE")], ["FAIRWAY.EXE"]];

/** Draws the wordmark and `tagline` centered from row `top` on a cleared band, so the scene never shows through the letters; returns the row below them. */
export function drawLogo(frame: Grid, top: number, tagline: string, mark: Rgb, ink: Rgb): number {
  const rows = LOOKS.find((look) => Math.max(...look.map((r) => r.length)) + 4 <= frame.cols) ?? LOOKS[LOOKS.length - 1]!;
  const lines = [...rows, "", tagline.slice(0, frame.cols - 2)];
  const wide = Math.max(...lines.map((l) => l.length));
  const x = Math.max(0, Math.floor((frame.cols - wide) / 2));
  for (let y = top - 1; y <= top + lines.length; y++) {
    if (y < 0 || y >= frame.rows) continue;
    frame.ch.fill(SPACE, y * frame.cols + Math.max(0, x - 2), y * frame.cols + Math.min(frame.cols, x + wide + 2));
  }
  rows.forEach((row, i) => text(frame, x + Math.floor((wide - row.length) / 2), top + i, row, mark));
  const last = lines[lines.length - 1]!;
  text(frame, x + Math.floor((wide - last.length) / 2), top + lines.length - 1, last, ink);
  return top + lines.length + 1;
}
