"use client";

import * as React from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import Slider from "@mui/material/Slider";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import CloseIcon from "@mui/icons-material/Close";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import MapOutlinedIcon from "@mui/icons-material/MapOutlined";
import TuneIcon from "@mui/icons-material/Tune";
import { useFloatingHeader } from "@/components/shared/SlidingHeader";
import { visuallyHidden } from "@/components/shared/visuallyHidden";
import { todayKey } from "@/components/games/daily";
import { FONT_STACK, drawCells } from "@/components/misc/winter/canvas";
import { Grid, clamp, type Rgb } from "@/components/misc/winter/paint";
import { SURFACE_NAMES, Surface, dist, generateHole, generateRange, practiceSpot, surfaceAt, toward, withSky, type Hole, type Point } from "./course";
import { GOLFERS, type Pose } from "./golfers";
import { CLUBS, PUTTER, SAMPLE_HZ, arcOf, isChip, isPunch, plannedCarry, previewFlight, strike, suggestAim, suggestClub, type Ball, type Shot } from "./shot";
import { TIMES, WEATHERS, describeSky, effectsOf, type Conditions } from "./sky";
import {
  AIM,
  INTRO_MS,
  INTRO_GREEN,
  VIEW_LIMITS,
  DEFAULT_VIEW,
  composeMap,
  composeView,
  drawAim,
  drawBall,
  drawFlag,
  drawGolfer,
  drawSide,
  drawYardage,
  introCamera,
  makeCamera,
  mapFocus,
  renderMap,
  renderView,
  text,
  type ViewSettings,
  type MapView,
  type View,
} from "./view";

/** Frames a second; the meter runs faster so the cursor on screen trails the real one by less. */
const MAX_FPS = 30;
const METER_FPS = 60;
/** The meter runs from FLOOR to OVER: 0 is the impact line, 1 a full swing, past 1 an overswing. */
const OVER = 1.1;
const FLOOR = -0.14;
const POWER_RATE = 0.95;
const RETURN_RATE = 1.6;
/** How far from the impact line a press can stop before the miss is as big as it gets; inside PURE it is no miss at all. */
const SWEET = 0.16;
const PURE = 0.02;
const RESULT_MS = 1700;
const NOTICE_MS = 1800;
/** Rows of text under the picture; a narrow screen gives the swing meter a row of its own and puts the prompt under it. */
const hudRows = (cols: number) => (cols < 80 ? 4 : 3);
const ACCENT = "#9be27a";

const HUD: Rgb = [0.85, 0.9, 0.95];
const DIM: Rgb = [0.45, 0.5, 0.56];
const GOOD: Rgb = [0.6, 0.92, 0.5];
const WARN: Rgb = [1, 0.8, 0.35];

type Phase = "intro" | "aim" | "power" | "accuracy" | "flight" | "result" | "holed";

/** The day's hole, or practice: the range from one tee, chips from around the green, or putts on it. */
type Mode = "hole" | "range" | "chip" | "putt";
const MODES: { mode: Mode; label: string }[] = [
  { mode: "hole", label: "Hole" },
  { mode: "range", label: "Range" },
  { mode: "chip", label: "Chipping" },
  { mode: "putt", label: "Putting" },
];
/** How many practice balls stay marked on the map. */
const HISTORY = 12;

type Game = {
  hole: Hole;
  mode: Mode;
  ball: Ball;
  /** Strokes taken so far, penalties included; in practice, balls hit. */
  strokes: number;
  aim: number;
  club: number;
  phase: Phase;
  phaseAt: number;
  power: number;
  shot: Shot | null;
  note: string;
  message: string;
  /** Where practice balls came to rest, newest last. */
  history: Point[];
  /** A short line in place of the swing prompt, shown until `noticeUntil`. */
  notice: string;
  noticeUntil: number;
};

function startBall(hole: Hole, mode: Mode): Ball {
  if (mode === "hole" || mode === "range") return { ...hole.tee, lie: Surface.Tee };
  const p = practiceSpot(hole, mode, Math.random);
  return { ...p, lie: surfaceAt(hole, p.x, p.y) };
}

/** A new game; the day's hole opens with the flyover unless `intro` is false. */
function newGame(hole: Hole, mode: Mode, intro = mode === "hole"): Game {
  const ball = startBall(hole, mode);
  const club = suggestClub(hole, ball);
  const aim = suggestAim(hole, ball, club);
  const phase: Phase = intro ? "intro" : "aim";
  return { hole, mode, ball, strokes: 0, aim, club, phase, phaseAt: 0, power: 0, shot: null, note: "", message: "", history: [], notice: "", noticeUntil: 0 };
}

function meterAt(g: Game, now: number): number {
  const s = (now - g.phaseAt) / 1000;
  if (g.phase === "power") return clamp(s * POWER_RATE, 0, OVER);
  if (g.phase === "accuracy") return Math.max(FLOOR, g.power - s * RETURN_RATE);
  return 0;
}

function scoreName(strokes: number, par: number): string {
  if (strokes === 1) return "Hole in one!";
  const names: Record<number, string> = { [-3]: "Albatross!", [-2]: "Eagle!", [-1]: "Birdie!", 0: "Par", 1: "Bogey", 2: "Double bogey", 3: "Triple bogey" };
  return names[strokes - par] ?? `${strokes - par} over par`;
}

const toPinText = (g: Game) => {
  const d = dist(g.ball, g.hole.pin);
  return g.club === PUTTER ? `${Math.round(d * 3)} FT` : `${Math.round(d)} YD`;
};

/** Swings with the meter stopped at `at`: above the impact line is early and slices, below it is late and hooks. */
function swing(g: Game, at: number, now: number) {
  const pure = Math.abs(at) < PURE;
  const a = pure ? 0 : clamp(at / SWEET, -1, 1);
  g.shot = strike(g.hole, g.ball, g.aim, g.club, g.power, a);
  g.strokes += 1;
  const size = Math.abs(a) < 0.35 ? "Slight " : Math.abs(a) > 0.7 ? "Big " : "";
  const side = g.club === PUTTER ? (a < 0 ? "Pulled left" : "Pushed right") : `${size}${a < 0 ? "hook" : "slice"}`;
  const ms = Math.round((Math.abs(at) / RETURN_RATE) * 1000);
  const timing = ms ? `, ${ms} ms ${at > 0 ? "early" : "late"}` : "";
  g.note = `${g.power > 1.02 && g.club !== PUTTER ? "Overswing" : pure ? "Pure!" : side[0].toUpperCase() + side.slice(1)}${timing}`;
  g.phase = "flight";
  g.phaseAt = now;
}

/** A range ball's carry, its total, and how far it finished off the aim line (right is positive). */
function rangeResult(g: Game, shot: Shot): string {
  const d = toward(g.aim);
  const ahead = (p: Point) => (p.x - g.ball.x) * d.x + (p.y - g.ball.y) * d.y;
  const off = (shot.rest.x - g.ball.x) * d.y - (shot.rest.y - g.ball.y) * d.x;
  const side = Math.round(Math.abs(off)) ? `${Math.round(Math.abs(off))} yd ${off > 0 ? "right" : "left"}` : "on line";
  return `Carry ${Math.round(ahead(shot.samples[shot.landedAt]))}, total ${Math.round(ahead(shot.rest))} yd, ${side}`;
}

function finishShot(g: Game, now: number) {
  const shot = g.shot!;
  g.phaseAt = now;
  if (g.mode !== "hole") {
    g.phase = "result";
    const left = Math.round(dist(shot.rest, g.hole.pin) * 3);
    const tree = shot.tree !== null ? "Off a tree: " : "";
    g.message = shot.penalty ? "In the water" : shot.holed ? "In the hole!" : tree + (g.mode === "range" ? rangeResult(g, shot) : `${left} ft from the pin`);
    return;
  }
  if (shot.holed) {
    g.phase = "holed";
    g.message = `${scoreName(g.strokes, g.hole.par)} ${g.strokes} on a par ${g.hole.par}`;
    return;
  }
  g.phase = "result";
  const moved = dist(g.ball, shot.rest);
  g.message = shot.penalty
    ? "In the water: drop, plus one stroke"
    : g.club === PUTTER
      ? `${Math.round(dist(shot.rest, g.hole.pin) * 3)} ft left`
      : `${shot.tree !== null ? "Off a tree: " : ""}${SURFACE_NAMES[shot.lie]}, ${Math.round(moved)} yd`;
}

function advance(g: Game) {
  const shot = g.shot!;
  if (g.mode !== "hole") {
    g.history = [...g.history, shot.rest].slice(-HISTORY);
    g.shot = null;
    g.phase = "aim";
    g.message = "";
    // The range keeps the club and the aim so a swing can be repeated; chips and putts move to a new spot.
    if (g.mode === "range") return;
    g.ball = startBall(g.hole, g.mode);
    g.club = suggestClub(g.hole, g.ball);
    g.aim = suggestAim(g.hole, g.ball, g.club);
    return;
  }
  if (shot.penalty) g.strokes += 1;
  g.ball = { ...shot.rest, lie: shot.lie };
  g.club = suggestClub(g.hole, g.ball);
  g.aim = suggestAim(g.hole, g.ball, g.club);
  g.shot = null;
  g.phase = "aim";
  g.message = "";
}

/** A press of space, a tap or the swing button; `now` is when the press happened, not when the page got to it. */
function press(g: Game, now: number) {
  if (g.phase === "intro") {
    g.phase = "aim";
    g.phaseAt = now;
  } else if (g.phase === "aim") {
    g.phase = "power";
    g.phaseAt = now;
    g.noticeUntil = 0;
  } else if (g.phase === "power") {
    g.power = meterAt(g, now);
    g.phase = "accuracy";
    g.phaseAt = now;
  } else if (g.phase === "accuracy") swing(g, meterAt(g, now), now);
  else if (g.phase === "result") advance(g);
}

/** Moves the game on by the clock; a power meter left to run out is only a practice swing, with no stroke. */
function tick(g: Game, now: number) {
  if (g.phase === "intro") {
    if (!g.phaseAt) g.phaseAt = now;
    else if (now - g.phaseAt > INTRO_MS) {
      g.phase = "aim";
      g.phaseAt = now;
    }
  } else if (g.phase === "power" && meterAt(g, now) >= OVER) {
    g.phase = "aim";
    g.notice = "Practice swing, no stroke";
    g.noticeUntil = now + NOTICE_MS;
  } else if (g.phase === "accuracy" && meterAt(g, now) <= FLOOR) swing(g, FLOOR, now);
  else if (g.phase === "flight" && shotIndex(g, now) >= g.shot!.samples.length - 1) finishShot(g, now);
  else if (g.phase === "result" && now - g.phaseAt > RESULT_MS * (g.mode === "hole" ? 1 : 2)) advance(g);
}

/** The golfer's pose: the backswing follows the meter up and back down, then the finish holds while the ball flies. */
function poseOf(g: Game, now: number): Pose {
  if (g.club === PUTTER || g.phase === "aim") return "address";
  if (g.phase === "power") return meterAt(g, now) > 0.35 ? "top" : "address";
  if (g.phase === "accuracy") return meterAt(g, now) > 0.25 ? "top" : "address";
  return "finish";
}

const shotIndex = (g: Game, now: number) => Math.floor(((now - g.phaseAt) / 1000) * SAMPLE_HZ);

/** The meter's four quarter marks, as the distance each one carries; the aim line, the map and the meter all number them 1 to 4. */
const QUARTERS = [0.25, 0.5, 0.75, 1];
const marksOf = (g: Game) => QUARTERS.map((power) => plannedCarry(g.hole, g.ball, g.club, power));

/** The quarter marks the map must fit: those short of the pin and the first one past it, so a chip's map stays on the green. */
const markPoints = (g: Game): Point[] => {
  const d = toward(g.aim);
  const carries = marksOf(g);
  const past = carries.findIndex((carry) => carry >= dist(g.ball, g.hole.pin));
  return carries.slice(0, past < 0 ? carries.length : past + 1).map((carry) => ({ x: g.ball.x + d.x * carry, y: g.ball.y + d.y * carry }));
};

/** The farthest this club can send the ball, which is as far as the view needs to show. */
const reachOf = (g: Game) =>
  g.club === PUTTER ? plannedCarry(g.hole, g.ball, PUTTER, 1) * 1.5 : plannedCarry(g.hole, g.ball, g.club, OVER) + CLUBS[g.club].roll;

/** A putt is short, so the camera comes in close enough to spread its marks over the green. */
const cameraFor = (g: Game, cam: ViewSettings): ViewSettings =>
  g.club === PUTTER ? { ...cam, back: clamp(plannedCarry(g.hole, g.ball, PUTTER, 1) * 1.8, 8, cam.back) } : cam;

/** The wind in words, measured against the shot: helping or against it, and which way it pushes the ball. */
function windText(g: Game, short: boolean): string {
  const { x, y } = g.hole.wind;
  const speed = Math.round(Math.hypot(x, y));
  if (!speed) return "NO WIND";
  const d = toward(g.aim);
  const along = (x * d.x + y * d.y) / Math.hypot(x, y);
  const across = (x * d.y - y * d.x) / Math.hypot(x, y);
  const words = [
    ...(Math.abs(along) > 0.38 ? [along > 0 ? (short ? "HELPS" : "HELPING") : "AGAINST"] : []),
    ...(Math.abs(across) > 0.38 ? [across > 0 ? (short ? "L TO R" : "LEFT TO RIGHT") : short ? "R TO L" : "RIGHT TO LEFT"] : []),
  ];
  return `WIND ${speed}${short ? "" : " MPH"}, ${words.join(", ")}`;
}

/** What the day's weather does to this shot, in words: a long form and a one-word form, or null on a day that changes nothing. */
function groundWords(g: Game): { long: string; short: string } | null {
  const fx = effectsOf(g.hole.sky);
  const words =
    g.club === PUTTER ? [...(fx.putt < 1 ? ["SLOW GREEN"] : [])] : [...(fx.carry < 1 ? ["SHORTER CARRY"] : []), ...(fx.roll < 1 ? ["LESS ROLL"] : [])];
  return words.length ? { long: `${fx.name}: ${words.join(", ")}`, short: fx.name } : null;
}

/** The first of `options` no longer than `width`, or the last one cut to fit. */
const firstFit = (width: number, options: string[]) => (options.find((o) => o.length <= width) ?? options[options.length - 1]).slice(0, Math.max(0, width));

function meterLine(g: Game, now: number, width: number): { s: string; colors: Rgb[] } {
  const cells: string[] = [];
  const colors: Rgb[] = [];
  const v = meterAt(g, now);
  const at = (value: number) => Math.round(((value - FLOOR) / (OVER - FLOOR)) * (width - 1));
  const zero = at(0);
  const quarters = QUARTERS.map(at);
  for (let i = 0; i < width; i++) {
    const value = FLOOR + ((OVER - FLOOR) * i) / (width - 1);
    const quarter = quarters.indexOf(i);
    // The quarters share the aim line's yellow numbers; past 4, the overswing, is drawn in warning marks.
    let ch = i === zero ? "|" : quarter >= 0 ? String(quarter + 1) : value > 1 ? "!" : "-";
    let c: Rgb = i === zero ? HUD : quarter >= 0 ? AIM : value > 1 ? WARN : DIM;
    const filled = (g.phase === "power" && value >= 0 && value <= v) || (g.phase === "accuracy" && value >= v && value <= g.power);
    if (filled && quarter < 0 && value <= 1) ch = "=";
    if (filled && quarter < 0) c = g.phase === "accuracy" ? DIM : value > 1 ? WARN : GOOD;
    cells.push(ch);
    colors.push(c);
  }
  if (g.phase === "accuracy") {
    cells[at(g.power)] = "*";
    colors[at(g.power)] = WARN;
  }
  if (g.phase === "power" || g.phase === "accuracy") {
    cells[at(v)] = "#";
    colors[at(v)] = HUD;
  }
  return { s: `[${cells.join("")}]`, colors: [DIM, ...colors, DIM] };
}

function writeHud(frame: Grid, g: Game, now: number, touch: boolean) {
  const { cols, rows } = frame;
  const top = rows - hudRows(cols);
  const own = hudRows(cols) === 4;
  frame.ch.fill(32, top * cols);
  const stroke = g.phase === "aim" || g.phase === "power" || g.phase === "accuracy" ? g.strokes + 1 : g.strokes;
  const practice = { range: "RANGE", chip: "CHIPPING", putt: "PUTTING", hole: "" }[g.mode];
  const wide = practice
    ? [practice, `BALL ${stroke}`, ...(g.mode === "range" ? [] : [`TO PIN ${toPinText(g)}`]), windText(g, false)].join("   ")
    : [`PAR ${g.hole.par}`, `${g.hole.length} YD`, `STROKE ${stroke}`, `TO PIN ${toPinText(g)}`, windText(g, false)].join("   ");
  const narrow = practice
    ? [practice, `BALL ${stroke}`, ...(g.mode === "range" ? [] : [`PIN ${toPinText(g)}`]), windText(g, true)].join("  ")
    : [`PAR ${g.hole.par}`, `SHOT ${stroke}`, `PIN ${toPinText(g)}`, windText(g, true)].join("  ");
  text(frame, 1, top, (wide.length <= cols - 2 ? wide : narrow).slice(0, cols - 2), HUD);
  const club = CLUBS[g.club];
  const full = plannedCarry(g.hole, g.ball, g.club, 1);
  const punch = isPunch(g.ball, g.club);
  const name = `${club.name.toUpperCase()}${punch ? " PUNCH" : isChip(g.hole, g.ball, g.club) ? " CHIP" : ""}`;
  const reach = g.club === PUTTER ? `(4) ${Math.round(full * 3)} FT` : `(4) ${Math.round(full)} YD`;
  const arc = g.club === PUTTER || punch ? "" : `  ${arcOf(club)} ARC`;
  const lie = SURFACE_NAMES[g.ball.lie].toUpperCase();
  const ground = groundWords(g);
  const word = ground ? `   ${ground.short}` : "";
  // Narrow screens drop the long weather words first, then the arc, so the lie and the weather word both stay.
  const clubLine = firstFit(cols - 2, [
    `${name} ${reach}${arc}   LIE ${lie}${ground ? `   ${ground.long}` : ""}`,
    `${name} ${reach}${arc}   LIE ${lie}${word}`,
    `${name} ${reach}   LIE ${lie}${word}`,
    `${name} ${reach}  ${lie}${word}`,
  ]);
  text(frame, 1, top + 1, clubLine, HUD);
  const meter = meterLine(g, now, own ? cols - 4 : clamp(cols - 26, 10, 44));
  for (let k = 0; k < meter.s.length; k++) frame.put(1 + k, top + 2, meter.s[k], meter.colors[k]);
  const after = own ? 1 : 2 + meter.s.length;
  // The first wording that fits beside the meter; phones get the shorter ones.
  const fit = (...options: string[]) => options.find((o) => o.length <= cols - after - 1) ?? options[options.length - 1];
  const verb = touch ? "TAP" : "SPACE";
  const percent = (power: number) => {
    const shown = `${Math.round(power * 100)}%`;
    return power > 1 ? fit(`${shown} OVERSWING`, `${shown} OVER`, shown) : shown;
  };
  const notice = g.notice.toUpperCase();
  const tree = g.shot?.tree ?? null;
  const struck = tree !== null && (g.phase !== "flight" || shotIndex(g, now) >= tree);
  const note = struck ? fit(`${g.note.toUpperCase()}, HIT A TREE`, "HIT A TREE") : g.note.toUpperCase();
  const prompt =
    g.phase === "intro"
      ? `${verb} TO SKIP`
      : g.phase === "aim"
        ? now < g.noticeUntil
          ? fit(notice, notice.split(",")[0])
          : fit(`${verb} TO SWING, 4 IS FULL POWER`, "4 IS FULL POWER", `${verb} TO SWING`)
        : g.phase === "power"
          ? percent(meterAt(g, now))
          : g.phase === "accuracy"
            ? percent(g.power)
            : g.phase === "flight" || g.phase === "result"
              ? note
              : "";
  const calm = !struck && g.note.startsWith("Pure");
  text(frame, after, rows - 1, prompt.slice(0, Math.max(0, cols - after - 1)), (g.phase === "flight" || g.phase === "result") && !calm ? WARN : HUD);
  if (g.phase === "result" || g.phase === "holed") {
    banner(frame, Math.floor(rows * 0.45), g.phase === "holed" ? `${g.message.toUpperCase()}   R: PLAY AGAIN` : g.message.toUpperCase(), g.phase === "holed" ? GOOD : HUD);
  }
  if (g.phase === "intro") {
    const t = (now - g.phaseAt) / INTRO_MS;
    const title = t < INTRO_GREEN / 2 ? "fairway.exe" : t < INTRO_GREEN ? "THE HOLE OF THE DAY" : `PAR ${g.hole.par}   ${g.hole.length} YARDS`;
    const under = t < INTRO_GREEN / 2 ? "" : t < INTRO_GREEN ? describeSky(g.hole.sky) : g.hole.style;
    banner(frame, Math.floor(rows * 0.18), title, HUD);
    if (under) banner(frame, Math.floor(rows * 0.18) + 2, under, HUD);
  }
}

/** What a screen reader hears, since the canvas is one picture: the hole while aiming, the club, and each shot's result. */
function spoken(g: Game): string {
  if (g.phase === "intro") return `The hole of the day: par ${g.hole.par}, ${g.hole.length} yards, ${g.hole.style.toLowerCase()}, ${describeSky(g.hole.sky).toLowerCase()}.`;
  if (g.phase === "result" || g.phase === "holed") return `${g.message}.`;
  if (g.phase !== "aim") return "";
  const units = (yards: number) => (g.club === PUTTER ? `${Math.round(yards * 3)} feet` : `${Math.round(yards)} yards`);
  const wind = Math.round(Math.hypot(g.hole.wind.x, g.hole.wind.y));
  const where = `${units(dist(g.ball, g.hole.pin))} to the pin from the ${SURFACE_NAMES[g.ball.lie].toLowerCase()}`;
  return `Stroke ${g.strokes + 1}, ${where}, wind ${wind} miles an hour. ${CLUBS[g.club].name}, a full swing goes ${units(plannedCarry(g.hole, g.ball, g.club, 1))}.`;
}

/** Space or Enter on a focused button, which the page's own key handler leaves alone. */
const onKeys = (act: (e: React.KeyboardEvent) => void, repeat = true) => ({
  onKeyDown: (e: React.KeyboardEvent) => {
    if ((e.key !== " " && e.key !== "Enter") || (!repeat && e.repeat)) return;
    e.preventDefault();
    act(e);
  },
});

/** A line of text centered on row `y`, with the picture cleared around it so it reads cleanly. */
function banner(frame: Grid, y: number, s: string, c: Rgb) {
  const line = s.slice(0, frame.cols - 4);
  const x = Math.max(2, Math.floor((frame.cols - line.length) / 2));
  frame.ch.fill(32, y * frame.cols + x - 2, y * frame.cols + x + line.length + 2);
  text(frame, x, y, line, c);
}

/** Sizes of the screen and its text cells, and the pictures built for them; a picture is rebuilt when its hole or its key changes. */
type Screen = { cellW: number; cellH: number; width: number; height: number; cols: number; rows: number };
type Built = { hole: Hole; key: string; view: View };
type BuiltMap = { hole: Hole; key: string; map: MapView };

/** The map fills the screen, or sits in the top right corner at `share` of the width, with room below it for the side view. */
function mapBox(cols: number, rows: number, full: boolean, share: number): Rect {
  if (full) return { w: cols - 2, h: rows - hudRows(cols) - 2, x: 1, y: 1 };
  const w = clamp(Math.round(cols * share), 13, cols - 2);
  return { w, h: clamp(Math.round(rows * share * 2.1), 11, rows - hudRows(cols) - 9), x: cols - w - 1, y: 1 };
}

/** The side view of the shot sits under the map inset; the full-screen map has none. */
function sideBox(map: Rect, full: boolean): Rect | null {
  return full ? null : { x: map.x, y: map.y + map.h + 1, w: map.w, h: 6 };
}

type Rect = { x: number; y: number; w: number; h: number };

function draw(ctx: CanvasRenderingContext2D, screen: Screen, frame: Grid, boxes: Rect[], buckets: Map<number, number[]>) {
  const { width, height, cellW, cellH, rows } = screen;
  const top = rows - hudRows(screen.cols);
  ctx.fillStyle = "#05080b";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#020304";
  ctx.fillRect(0, top * cellH, width, height - top * cellH);
  ctx.fillStyle = "#06100a";
  for (const box of boxes) ctx.fillRect(box.x * cellW, box.y * cellH, box.w * cellW, box.h * cellH);
  drawCells(ctx, frame, cellW, cellH, buckets);
}

function startSeed(): string {
  return new URLSearchParams(window.location.search).get("seed") ?? todayKey();
}

/** View settings from the URL, so a tuned view can be shared as a link. */
function startView(): ViewSettings {
  const query = new URLSearchParams(window.location.search);
  const read = (key: keyof ViewSettings) => {
    const v = Number(query.get(key));
    return query.has(key) && Number.isFinite(v) ? clamp(v, VIEW_LIMITS[key].min, VIEW_LIMITS[key].max) : DEFAULT_VIEW[key];
  };
  return { fov: read("fov"), back: read("back"), horizon: read("horizon"), curve: read("curve"), map: read("map") };
}

function startMode(): Mode {
  const mode = new URLSearchParams(window.location.search).get("mode");
  return MODES.find((m) => m.mode === mode)?.mode ?? "hole";
}

/** A time or weather picked in the panel to try out, from the URL; anything not picked is the day's own. */
function startSky(): Partial<Conditions> {
  const query = new URLSearchParams(window.location.search);
  const time = TIMES.find((t) => t === query.get("time"));
  const weather = WEATHERS.find((w) => w === query.get("weather"));
  return { ...(time && { time }), ...(weather && { weather }) };
}

/** A row of buttons that picks one of `items`; the picked one is filled. */
function Choices<T extends string>({ items, value, onPick }: { items: readonly { value: T; label: string }[]; value: T; onPick: (v: T) => void }) {
  return (
    <Stack direction="row" sx={{ gap: 0.5, flexWrap: "wrap" }}>
      {items.map((item) => (
        <Button
          key={item.value}
          size="small"
          variant={item.value === value ? "contained" : "outlined"}
          aria-pressed={item.value === value}
          onClick={() => onPick(item.value)}
          sx={item.value === value ? { bgcolor: ACCENT, color: "#05080b", minWidth: 0 } : { color: ACCENT, borderColor: "#2a3142", minWidth: 0 }}
        >
          {item.label}
        </Button>
      ))}
    </Stack>
  );
}

const labelled = <T extends string>(items: readonly T[]) => items.map((value) => ({ value, label: value[0].toUpperCase() + value.slice(1) }));

/** A first playable look at the golf game: one hole, seen from behind the golfer, with a map of the hole. */
export default function GolfMockup() {
  useFloatingHeader();
  const [seed, setSeed] = React.useState(startSeed);
  const [settings, setSettings] = React.useState<ViewSettings>(startView);
  const [mode, setMode] = React.useState<Mode>(startMode);
  const [panelOpen, setPanelOpen] = React.useState(false);
  const [fullMap, setFullMap] = React.useState(false);
  const [skyPick, setSkyPick] = React.useState<Partial<Conditions>>(startSky);
  const hole = React.useMemo(() => {
    const base = mode === "range" ? generateRange() : generateHole(seed);
    return mode === "range" || !Object.keys(skyPick).length ? base : withSky(base, { ...base.sky, ...skyPick });
  }, [mode, seed, skyPick]);
  const game = React.useRef<Game | null>(null);
  const live = React.useRef({ settings, fullMap });
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const statusRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const touch = React.useSyncExternalStore(
    () => () => {},
    () => window.matchMedia("(pointer: coarse)").matches,
    () => false,
  );

  React.useEffect(() => {
    live.current = { settings, fullMap };
  }, [settings, fullMap]);

  React.useEffect(() => {
    // Trying another time or weather keeps the round going: same seed and mode means the same hole under a new sky.
    const g = game.current;
    if (g && g.mode === mode && g.hole.seed === hole.seed) g.hole = hole;
    else game.current = newGame(hole, mode);
  }, [hole, mode]);

  React.useEffect(() => {
    const query = new URLSearchParams({
      ...(seed !== todayKey() && { seed }),
      ...(mode !== "hole" && { mode }),
      ...skyPick,
      ...Object.fromEntries((Object.keys(settings) as (keyof ViewSettings)[]).filter((k) => settings[k] !== DEFAULT_VIEW[k]).map((k) => [k, String(settings[k])])),
    }).toString();
    window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname);
  }, [seed, mode, settings, skyPick]);

  React.useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!wrap || !canvas || !ctx) return;
    let screen: Screen | null = null;
    let frame: Grid | null = null;
    let built: Built | null = null;
    let builtMap: BuiltMap | null = null;
    const buckets = new Map<number, number[]>();

    const resize = () => {
      const width = wrap.clientWidth;
      const height = wrap.clientHeight;
      if (!width || !height) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cellH = Math.min(16, Math.max(10, Math.round(height / 60)));
      ctx.font = `600 ${cellH}px ${FONT_STACK}`;
      ctx.textBaseline = "top";
      const cellW = ctx.measureText("M").width;
      screen = { cellW, cellH, width, height, cols: Math.floor(width / cellW), rows: Math.floor(height / cellH) };
      frame = new Grid(screen.cols, screen.rows);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(wrap);

    let last = 0;
    let raf = requestAnimationFrame(function loop(now) {
      raf = requestAnimationFrame(loop);
      const g = game.current;
      const fps = g?.phase === "power" || g?.phase === "accuracy" ? METER_FPS : MAX_FPS;
      if (!screen || !frame || !g || now - last < 1000 / fps - 2) return;
      last = now;
      tick(g, now);
      const line = spoken(g);
      if (line && statusRef.current && statusRef.current.textContent !== line) statusRef.current.textContent = line;
      const { fullMap: full } = live.current;
      const cam = cameraFor(g, live.current.settings);
      const { cols, rows } = screen;
      const reach = reachOf(g);
      // A new time or weather keeps the seed but makes a new hole object, so the hole itself is part of what is cached.
      const key = `${cols}x${rows}|${g.ball.x},${g.ball.y}|${g.aim}|${reach}|${cam.fov},${cam.back},${cam.horizon},${cam.curve}`;
      if (built?.hole !== g.hole || built.key !== key) built = { hole: g.hole, key, view: renderView(g.hole, makeCamera(g.hole, g.ball, g.aim, reach, cols, rows, cam)) };
      const box = mapBox(cols, rows, full, live.current.settings.map);
      const mapKey = `${box.w}x${box.h}|${full || `${g.ball.x},${g.ball.y}|${g.aim}|${g.club}`}`;
      if (builtMap?.hole !== g.hole || builtMap.key !== mapKey) {
        builtMap = { hole: g.hole, key: mapKey, map: renderMap(g.hole, box.w, box.h, full ? g.hole.tee : g.ball, mapFocus(g.hole, g.ball, full, markPoints(g))) };
      }

      const view = built.view;
      const flying = g.phase === "flight" || g.phase === "result" || g.phase === "holed";
      const upTo = g.phase === "flight" ? shotIndex(g, now) : (g.shot?.samples.length ?? 1) - 1;
      if (g.phase === "intro") {
        const cam = introCamera(g.hole, view.cam, (now - g.phaseAt) / INTRO_MS, live.current.settings);
        composeView(renderView(g.hole, cam, 1), frame, now / 1000);
        drawFlag(frame, cam, g.hole, now / 1000);
        writeHud(frame, g, now, touch);
        draw(ctx, screen, frame, [], buckets);
        return;
      }
      if (full) {
        frame.ch.fill(32);
      } else {
        composeView(view, frame, now / 1000);
        if (g.mode === "range") drawYardage(frame, view.cam, g.hole);
        if (g.phase === "aim" || g.phase === "power" || g.phase === "accuracy") drawAim(frame, view.cam, g.ball, g.aim, marksOf(g));
        drawFlag(frame, view.cam, g.hole, now / 1000);
        drawGolfer(frame, view.cam, g.ball, GOLFERS[poseOf(g, now)]);
        if (flying && g.shot) drawBall(frame, view.cam, g.shot.samples, upTo, true, g.shot.tree);
        else drawBall(frame, view.cam, [{ ...g.ball, z: 0 }], 0, false);
      }
      const showAim = g.phase === "aim" || g.phase === "power" || g.phase === "accuracy";
      composeMap(builtMap.map, frame, box.x, box.y, {
        hole: g.hole,
        ball: g.ball,
        aim: showAim ? g.aim : null,
        marks: marksOf(g),
        samples: flying ? (g.shot?.samples ?? null) : null,
        upTo,
        history: g.history,
      });
      const side = sideBox(box, full);
      const putting = g.club === PUTTER;
      if (side && !putting) {
        drawSide(frame, side, {
          hole: g.hole,
          start: g.ball,
          aim: g.aim,
          plan: flying ? null : previewFlight(g.hole, g.ball, g.aim, g.club),
          flight: flying ? (g.shot?.samples ?? null) : null,
          upTo,
        });
      }
      writeHud(frame, g, now, touch);
      draw(ctx, screen, frame, [box, ...(side && !putting ? [side] : [])], buckets);
    });
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [touch]);

  const aimBy = React.useCallback((dir: 1 | -1, big = false) => {
    const g = game.current;
    if (g?.phase !== "aim") return;
    const step = ((g.club === PUTTER ? 0.25 : 1) * (big ? 5 : 1) * Math.PI) / 180;
    g.aim += dir * step;
  }, []);
  const clubBy = React.useCallback((dir: 1 | -1) => {
    const g = game.current;
    if (g?.phase !== "aim") return;
    g.club = clamp(g.club + dir, 0, PUTTER);
  }, []);
  const newHole = React.useCallback(() => setSeed(Math.random().toString(36).slice(2, 8)), []);
  const restart = React.useCallback(() => {
    game.current = newGame(hole, mode, false);
  }, [hole, mode]);
  const replayIntro = React.useCallback(() => {
    if (mode === "hole") game.current = newGame(hole, mode, true);
    else setMode("hole");
  }, [hole, mode]);
  // The event's own time stamp, so a busy frame on a big screen never makes a press count late.
  const swingNow = React.useCallback((at: number) => game.current && press(game.current, at), []);

  React.useEffect(() => {
    const actions: Record<string, (e: KeyboardEvent) => void> = {
      " ": (e) => swingNow(e.timeStamp),
      Enter: (e) => swingNow(e.timeStamp),
      ArrowLeft: (e) => aimBy(-1, e.shiftKey),
      ArrowRight: (e) => aimBy(1, e.shiftKey),
      ArrowUp: () => clubBy(-1),
      ArrowDown: () => clubBy(1),
      m: () => setFullMap((v) => !v),
      n: newHole,
      t: () => setSeed(todayKey()),
      r: restart,
      h: () => setPanelOpen((v) => !v),
      i: replayIntro,
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      // Keys act only from the page itself, so menus, dropdowns and other controls keep their own keys.
      if (e.target instanceof Element && e.target !== document.body) return;
      const action = actions[e.key];
      if (!action) return;
      e.preventDefault();
      if (e.repeat && (e.key === " " || e.key === "Enter")) return;
      action(e);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [aimBy, clubBy, newHole, restart, replayIntro, swingNow]);

  const repeat = React.useRef<number | null>(null);
  const hold = (act: () => void) => ({
    onPointerDown: () => {
      act();
      const start = performance.now();
      repeat.current = window.setInterval(() => performance.now() - start > 300 && act(), 50);
    },
    onPointerUp: () => repeat.current !== null && window.clearInterval(repeat.current),
    onPointerLeave: () => repeat.current !== null && window.clearInterval(repeat.current),
    onPointerCancel: () => repeat.current !== null && window.clearInterval(repeat.current),
  });
  React.useEffect(() => () => void (repeat.current !== null && window.clearInterval(repeat.current)), []);

  // Buttons never take focus, so space keeps swinging after a click.
  const keepFocus = { onMouseDown: (e: React.MouseEvent) => e.preventDefault() };
  const controlSx = { color: "#d8deea", border: "1px solid #2a3142", borderRadius: 1, minWidth: 44, height: 40, fontFamily: FONT_STACK };
  return (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100dvh", bgcolor: "#05080b", color: "#d8deea", overflow: "hidden" }}>
      <Box ref={wrapRef} sx={{ position: "relative", flex: 1, minHeight: 0 }}>
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="A hole of golf drawn in text characters, seen from behind the golfer. Press space three times to swing: start, power, then accuracy. Left and right arrows aim; up and down arrows change club."
          onPointerDown={(e) => e.button === 0 && swingNow(e.timeStamp)}
          style={{ display: "block", width: "100%", height: "100%", touchAction: "none" }}
        />
        <Box ref={statusRef} aria-live="polite" sx={visuallyHidden} />
        <IconButton
          aria-label="Mockup settings"
          onClick={() => setPanelOpen((v) => !v)}
          sx={{ position: "absolute", left: 6, top: 22, color: "#9aa3b5", bgcolor: "rgba(5,8,11,0.6)" }}
        >
          <TuneIcon fontSize="small" />
        </IconButton>
        {panelOpen ? (
          <Paper
            elevation={8}
            sx={{
              position: "absolute",
              top: 24,
              left: 12,
              width: 290,
              maxWidth: "calc(100% - 24px)",
              maxHeight: "calc(100% - 36px)",
              overflowY: "auto",
              p: 2,
              bgcolor: "rgba(10,12,18,0.94)",
              color: "#d8deea",
              border: "1px solid #2a3142",
            }}
          >
            <Stack spacing={1.5}>
              <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
                <Typography variant="subtitle2" sx={{ fontFamily: FONT_STACK }}>
                  fairway.exe mockup
                </Typography>
                <IconButton aria-label="Close settings" size="small" onClick={() => setPanelOpen(false)} sx={{ color: "inherit" }}>
                  <CloseIcon fontSize="small" />
                </IconButton>
              </Stack>
              <Choices items={MODES.map((m) => ({ value: m.mode, label: m.label }))} value={mode} onPick={setMode} />
              <Typography variant="caption" sx={{ fontFamily: FONT_STACK, color: "#9aa3b5" }}>
                {mode === "range"
                  ? "Driving range, 320 yd, no wind"
                  : `Hole ${seed}: par ${hole.par}, ${hole.length} yd, ${hole.style.toLowerCase()}; ${describeSky(hole.sky).toLowerCase()}`}
              </Typography>
              {mode !== "range" ? (
                <>
                  <Choices items={labelled(TIMES)} value={hole.sky.time} onPick={(time) => setSkyPick((p) => ({ ...p, time }))} />
                  <Choices items={labelled(WEATHERS)} value={hole.sky.weather} onPick={(weather) => setSkyPick((p) => ({ ...p, weather }))} />
                  {Object.keys(skyPick).length ? (
                    <Button size="small" variant="text" onClick={() => setSkyPick({})} sx={{ color: ACCENT, alignSelf: "flex-start" }}>
                      Back to the day&apos;s own sky
                    </Button>
                  ) : null}
                </>
              ) : null}
              {(
                [
                  ["fov", "Field of view", (v: number) => `${v} deg`],
                  ["back", "Camera behind the ball", (v: number) => `${v} yd`],
                  ["horizon", "Sky line", (v: number) => `${Math.round(v * 100)}%`],
                  ["curve", "Ground curve", (v: number) => (v ? v.toFixed(1) : "flat")],
                  ["map", "Map size", (v: number) => `${Math.round(v * 100)}% of the width`],
                ] as const
              ).map(([key, label, show]) => (
                <Box key={key}>
                  <Typography variant="caption" sx={{ fontFamily: FONT_STACK }}>
                    {label}: {show(settings[key])}
                  </Typography>
                  <Slider
                    aria-label={label}
                    size="small"
                    value={settings[key]}
                    {...VIEW_LIMITS[key]}
                    onChange={(_, v) => setSettings((c) => ({ ...c, [key]: v as number }))}
                    sx={{ color: ACCENT }}
                  />
                </Box>
              ))}
              <Stack direction="row" sx={{ gap: 1, flexWrap: "wrap" }}>
                <Button size="small" variant="outlined" onClick={newHole} sx={{ color: ACCENT, borderColor: "#2a3142" }}>
                  New hole
                </Button>
                <Button size="small" variant="outlined" onClick={() => setSeed(todayKey())} sx={{ color: ACCENT, borderColor: "#2a3142" }}>
                  Today
                </Button>
                <Button size="small" variant="outlined" onClick={() => setSettings(DEFAULT_VIEW)} sx={{ color: ACCENT, borderColor: "#2a3142" }}>
                  Reset view
                </Button>
                <Button size="small" variant="outlined" onClick={replayIntro} sx={{ color: ACCENT, borderColor: "#2a3142" }}>
                  Play intro
                </Button>
              </Stack>
              <Typography variant="caption" sx={{ fontFamily: FONT_STACK, color: "#9aa3b5" }}>
                Keys: space or tap three times (start, power, accuracy), left and right aim (shift for big steps), up and down club, m map, r
                restart, n new hole, t today, i intro, h this panel.
              </Typography>
            </Stack>
          </Paper>
        ) : null}
      </Box>
      <Stack direction="row" spacing={1} sx={{ p: 1, justifyContent: "center", borderTop: "1px solid #1a2030" }}>
        <Button aria-label="Aim left" {...keepFocus} {...hold(() => aimBy(-1))} {...onKeys(() => aimBy(-1))} sx={controlSx}>
          <ChevronLeftIcon />
        </Button>
        <Button aria-label="Aim right" {...keepFocus} {...hold(() => aimBy(1))} {...onKeys(() => aimBy(1))} sx={controlSx}>
          <ChevronRightIcon />
        </Button>
        <Button aria-label="Longer club" {...keepFocus} onClick={() => clubBy(-1)} sx={controlSx}>
          <ExpandLessIcon />
        </Button>
        <Button aria-label="Shorter club" {...keepFocus} onClick={() => clubBy(1)} sx={controlSx}>
          <ExpandMoreIcon />
        </Button>
        <Button aria-label="Map" {...keepFocus} aria-pressed={fullMap} onClick={() => setFullMap((v) => !v)} sx={{ ...controlSx, color: fullMap ? ACCENT : controlSx.color }}>
          <MapOutlinedIcon />
        </Button>
        <Button {...keepFocus} onPointerDown={(e) => swingNow(e.timeStamp)} {...onKeys((e) => swingNow(e.timeStamp), false)} sx={{ ...controlSx, px: 3, color: "#05080b", bgcolor: ACCENT, "&:hover": { bgcolor: ACCENT } }}>
          Swing
        </Button>
      </Stack>
    </Box>
  );
}
