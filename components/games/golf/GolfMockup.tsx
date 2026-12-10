"use client";

import * as React from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import ButtonBase from "@mui/material/ButtonBase";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import CloseIcon from "@mui/icons-material/Close";
import CloseFullscreenIcon from "@mui/icons-material/CloseFullscreen";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import GradientIcon from "@mui/icons-material/Gradient";
import OpenInFullIcon from "@mui/icons-material/OpenInFull";
import SouthEastIcon from "@mui/icons-material/SouthEast";
import TerrainOutlinedIcon from "@mui/icons-material/TerrainOutlined";
import TuneIcon from "@mui/icons-material/Tune";
import Link from "@/components/shared/AppLink";
import { useFloatingHeader } from "@/components/shared/SlidingHeader";
import { visuallyHidden } from "@/components/shared/visuallyHidden";
import { todayKey } from "@/components/games/daily";
import { FONT_STACK, drawCells } from "@/components/misc/winter/canvas";
import { Grid, clamp, type Rgb } from "@/components/misc/winter/paint";
import { audio, audioRunning, holdAudio } from "@/components/games/audio";
import {
  GREEN_NAMES,
  GREEN_SHAPES,
  Surface,
  TERRAINS,
  TERRAIN_NAMES,
  dist,
  generateHole,
  generateRange,
  practiceSpot,
  surfaceAt,
  surfaceName,
  toward,
  withGreen,
  withSky,
  type Course,
  type GreenShape,
  type Hole,
  type Point,
  type SurfaceId,
} from "./course";
import { GOLFERS, type Pose } from "./golfers";
import { FLOOR, OVER, POWER_RATE, PURE, QUARTERS, RETURN_RATE, SWEET } from "./meter";
import { ACCENT, Choices, INK, LINE, MUTED, PAGE } from "./ui";
import {
  CLUBS,
  PUTTER,
  SAMPLE_HZ,
  arcOf,
  isChip,
  isPunch,
  plannedCarry,
  previewFlight,
  quarterCarries,
  readGreen,
  readWords,
  strike,
  suggestAim,
  suggestClub,
  type Ball,
  type Shot,
} from "./shot";
import { TIMES, WEATHERS, describeSky, effectsOf, type Conditions } from "./sky";
import { PICKS_KEY, loadPicks, playPick, startPick, type Hold, type Picks } from "./sounds";
import {
  AIM,
  PLAY_LOOKS,
  INTRO_MS,
  INTRO_GREEN,
  composeMap,
  composeView,
  drawAim,
  drawBall,
  drawFlag,
  drawGolfer,
  drawSide,
  drawYardage,
  fullMapMode,
  introCamera,
  makeCamera,
  mapFocus,
  markPoints,
  renderMap,
  renderView,
  text,
  type PlayLook,
  type MapView,
  type View,
} from "./view";

/** Frames a second; the meter runs faster so the cursor on screen trails the real one by less. */
const MAX_FPS = 30;
const METER_FPS = 60;
const RESULT_MS = 1700;
const NOTICE_MS = 1800;
/** Rows of text under the picture; a narrow screen gives the swing meter a row of its own and puts the prompt under it. */
const hudRows = (cols: number) => (cols < 80 ? 4 : 3);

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
  /** The last swing stopped inside the pure window. */
  pure: boolean;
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
  return { hole, mode, ball, strokes: 0, aim, club, phase, phaseAt: 0, power: 0, shot: null, note: "", message: "", history: [], notice: "", noticeUntil: 0, pure: false };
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
  g.pure = pure;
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
      : `${shot.tree !== null ? "Off a tree: " : ""}${surfaceName(g.hole, shot.lie)}, ${Math.round(moved)} yd`;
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

/** The sounds following a game: its running meter and background, and the last flight sample they have played. */
type Ears = { game: Game | null; meter: Hold | null; air: Hold | null; sky: string; heard: number };

const LANDINGS: Record<SurfaceId, string> = {
  [Surface.Trees]: "rough",
  [Surface.Rough]: "rough",
  [Surface.Fairway]: "fairway",
  [Surface.Tee]: "fairway",
  [Surface.Fringe]: "green",
  [Surface.Green]: "green",
  [Surface.Sand]: "sand",
  [Surface.Water]: "water",
  [Surface.Desert]: "sand",
  [Surface.Deep]: "rough",
};

const contactOf = (g: Game) =>
  g.club === PUTTER ? "putt" : g.ball.lie === Surface.Sand ? "sand" : isChip(g.hole, g.ball, g.club) ? "chip" : g.pure ? "pure" : "miss";

function scoreOf(strokes: number, par: number): string {
  const over = strokes - par;
  return strokes === 1 || over <= -2 ? "eagle" : over === -1 ? "birdie" : over === 0 ? "par" : over === 1 ? "bogey" : "double";
}

/** Plays what changed since the phase was `before`: the meters start and stop with their phases, and a shot sounds its tree, landing and roll as the ball reaches them. */
function hear(g: Game, before: Phase, now: number, picks: Picks, ears: Ears) {
  if (ears.game !== g) {
    ears.meter?.stop();
    Object.assign(ears, { game: g, meter: null, heard: -1 });
  }
  if (g.phase !== before) {
    ears.meter?.stop();
    ears.meter = null;
    if (g.phase === "power") ears.meter = startPick(picks, "power", "full");
    else if (g.phase === "accuracy") ears.meter = startPick(picks, "accuracy", "pure");
    else if (g.phase === "aim" && before === "power") playPick(picks, "practice", "swing");
    else if (g.phase === "flight" && g.shot) {
      playPick(picks, "contact", contactOf(g));
      ears.heard = 0;
      const { landedAt, samples } = g.shot;
      if (landedAt > 0) playPick(picks, "flight", "drive", landedAt / SAMPLE_HZ);
      else playPick(picks, "roll", "green", samples.length / SAMPLE_HZ);
    }
    if (before === "flight" && g.shot?.holed) playPick(picks, "cup", "in");
    if (g.phase === "holed" && g.mode === "hole") window.setTimeout(() => playPick(picks, "result", scoreOf(g.strokes, g.hole.par)), 700);
  }
  if (g.phase === "power" || g.phase === "accuracy") ears.meter?.set(meterAt(g, now));
  if (g.phase !== "flight" || !g.shot) return;
  const { tree, landedAt, samples } = g.shot;
  const upTo = Math.min(shotIndex(g, now), samples.length - 1);
  for (let i = ears.heard + 1; i <= upTo; i++) {
    if (i === tree) playPick(picks, "tree", "hit");
    if (i !== landedAt || !landedAt) continue;
    const where = LANDINGS[surfaceAt(g.hole, samples[i].x, samples[i].y)];
    playPick(picks, "land", where);
    const rolling = (samples.length - 1 - landedAt) / SAMPLE_HZ;
    if (rolling > 0.3 && (where === "fairway" || where === "green")) playPick(picks, "roll", where, rolling);
  }
  ears.heard = Math.max(ears.heard, upTo);
}

/** Keeps the background on the hole's sky, restarting it when the sky changes, with the wind coming from its side of the shot. */
function hearSky(g: Game, picks: Picks, ears: Ears) {
  const wind = windOf(g);
  const sky = `${g.hole.sky.time}-${g.hole.sky.weather}`;
  if (ears.sky !== `${sky}|${wind.speed}`) {
    ears.air?.stop();
    ears.air = startPick(picks, "background", sky, wind.speed);
    ears.sky = `${sky}|${wind.speed}`;
  }
  ears.air?.set(wind.across);
}

/** The wind in words, measured against the shot: helping or against it, and which way it pushes the ball. */
/** The wind in miles an hour, and how much of it blows along the shot and across it (left to right is positive), each from -1 to 1. */
function windOf(g: Game): { speed: number; along: number; across: number } {
  const { x, y } = g.hole.wind;
  const speed = Math.hypot(x, y);
  if (!speed) return { speed, along: 0, across: 0 };
  const d = toward(g.aim);
  return { speed, along: (x * d.x + y * d.y) / speed, across: (x * d.y - y * d.x) / speed };
}

function windText(g: Game, short: boolean): string {
  const wind = windOf(g);
  const speed = Math.round(wind.speed);
  if (!speed) return "NO WIND";
  const { along, across } = wind;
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

/** A green read in words; null when there are no slopes to read. */
type Read = string | null;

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
  const lie = surfaceName(g.hole, g.ball.lie).toUpperCase();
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

/** What a screen reader hears, since the canvas is one picture: the hole while aiming, the club, the green's read on a putt, and each shot's result. */
function spoken(g: Game, read: Read): string {
  if (g.phase === "intro") return `The hole of the day: par ${g.hole.par}, ${g.hole.length} yards, ${g.hole.style.toLowerCase()}, ${describeSky(g.hole.sky).toLowerCase()}.`;
  if (g.phase === "result" || g.phase === "holed") return `${g.message}.`;
  if (g.phase !== "aim") return "";
  const units = (yards: number) => (g.club === PUTTER ? `${Math.round(yards * 3)} feet` : `${Math.round(yards)} yards`);
  const wind = Math.round(Math.hypot(g.hole.wind.x, g.hole.wind.y));
  const where = `${units(dist(g.ball, g.hole.pin))} to the pin from the ${surfaceName(g.hole, g.ball.lie).toLowerCase()}`;
  const green = read ? ` The green: ${read.toLowerCase().replace(/\b1 ft\b/g, "1 foot").replaceAll(" ft", " feet")}.` : "";
  return `Stroke ${g.strokes + 1}, ${where}, wind ${wind} miles an hour. ${CLUBS[g.club].name}, a full swing goes ${units(plannedCarry(g.hole, g.ball, g.club, 1))}.${green}`;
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

/** The map's share of the screen's width when it sits in the corner. */
const MAP_SHARE = 0.2;

/** The map fills the screen, or sits in the top right corner, with room below it for the side view. */
function mapBox(cols: number, rows: number, full: boolean): Rect {
  if (full) return { w: cols - 2, h: rows - hudRows(cols) - 2, x: 1, y: 1 };
  const w = clamp(Math.round(cols * MAP_SHARE), 13, cols - 2);
  return { w, h: clamp(Math.round(rows * MAP_SHARE * 2.1), 11, rows - hudRows(cols) - 9), x: cols - w - 1, y: 1 };
}

/** The side view of the shot sits under the map inset; the full-screen map has none. */
function sideBox(map: Rect, full: boolean): Rect | null {
  return full ? null : { x: map.x, y: map.y + map.h + 1, w: map.w, h: 6 };
}

type Rect = { x: number; y: number; w: number; h: number };
/** A box on the page, in pixels. */
type PxBox = { left: number; top: number; width: number; height: number };

function draw(ctx: CanvasRenderingContext2D, screen: Screen, frame: Grid, boxes: Rect[], buckets: Map<number, number[]>) {
  const { width, height, cellW, cellH, rows } = screen;
  const top = rows - hudRows(screen.cols);
  ctx.fillStyle = PAGE;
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

/** A course picked in the panel to try out, from the URL (`terrain`, and `strength` from 0 to 1); null is the day's own. */
function startCourse(): Course | null {
  const query = new URLSearchParams(window.location.search);
  const terrain = TERRAINS.find((t) => t === query.get("terrain"));
  if (!terrain) return null;
  const strength = Number.parseFloat(query.get("strength") ?? "");
  return { terrain, strength: Number.isFinite(strength) ? clamp(strength, 0, 1) : 0 };
}

/** An island green forced on or off from the URL (`island=1` or `0`); null is the day's own. */
function startIsland(): boolean | null {
  const asked = new URLSearchParams(window.location.search).get("island");
  return asked === "1" ? true : asked === "0" ? false : null;
}

/** How much fairway a course keeps, from the panel's three choices. */
const FAIRWAYS: { value: string; label: string }[] = [
  { value: "0", label: "Full fairway" },
  { value: "0.5", label: "Islands" },
  { value: "1", label: "Tee and green" },
];

/** A green shape from the URL; with no shape the green is flat. */
function startGreen(): GreenShape | null {
  return GREEN_SHAPES.find((s) => s === new URLSearchParams(window.location.search).get("green")) ?? null;
}

/** The slope helps that are on, from the URL; both are on unless the link says otherwise. */
function startSlopes(): readonly PlayLook[] {
  const asked = new URLSearchParams(window.location.search).get("slopes");
  return asked === null ? PLAY_LOOKS : PLAY_LOOKS.filter((l) => asked.split(",").includes(l));
}

const SLOPE_NAMES: Record<PlayLook, string> = { arrows: "Arrows", shade: "Shading" };
/** The slope helps the g key and the slopes button step through, in this order. */
const SLOPE_STEPS: readonly (readonly PlayLook[])[] = [PLAY_LOOKS, ["arrows"], ["shade"], []];
const slopeWords = (looks: readonly PlayLook[]) => looks.map((l) => SLOPE_NAMES[l].toLowerCase()).join(" and ") || "off";

/** The slopes button's face: an arrow, a shaded square, both, or a crossed-out hill, so each setting has its own shape and not only its own color. */
function SlopesFace({ looks }: { looks: readonly PlayLook[] }) {
  if (!looks.length) {
    return (
      <Box sx={{ position: "relative", display: "flex" }}>
        <TerrainOutlinedIcon />
        <Box sx={{ position: "absolute", left: -3, right: -3, top: "50%", height: 2, bgcolor: "currentColor", transform: "rotate(-35deg)" }} />
      </Box>
    );
  }
  return (
    <>
      {looks.includes("arrows") ? <SouthEastIcon fontSize="small" /> : null}
      {looks.includes("shade") ? <GradientIcon fontSize="small" /> : null}
    </>
  );
}

/** A row of buttons that picks one of `items`; the picked one is filled. */
const labelled = <T extends string>(items: readonly T[]) => items.map((value) => ({ value, label: value[0].toUpperCase() + value.slice(1) }));

/** A first playable look at the golf game: one hole, seen from behind the golfer, with a map of the hole. */
export default function GolfMockup() {
  useFloatingHeader();
  const [seed, setSeed] = React.useState(startSeed);
  const [mode, setMode] = React.useState<Mode>(startMode);
  const [panelOpen, setPanelOpen] = React.useState(false);
  const [fullMap, setFullMap] = React.useState(false);
  /** Where the corner map and the full map are on screen, so a tap on the map can open or close it and the slopes button can sit beside it. */
  const [mapAt, setMapAt] = React.useState<{ corner: PxBox; full: PxBox } | null>(null);
  const [skyPick, setSkyPick] = React.useState<Partial<Conditions>>(startSky);
  const [coursePick, setCoursePick] = React.useState<Course | null>(startCourse);
  const [islandPick, setIslandPick] = React.useState<boolean | null>(startIsland);
  const [soundOn, setSoundOn] = React.useState(true);
  const [green, setGreen] = React.useState<GreenShape | null>(startGreen);
  const [slopes, setSlopes] = React.useState<readonly PlayLook[]>(startSlopes);
  const hole = React.useMemo(() => {
    if (mode === "range") return generateRange();
    const base = generateHole(seed, { course: coursePick ?? undefined, island: islandPick ?? undefined });
    const lit = Object.keys(skyPick).length ? withSky(base, { ...base.sky, ...skyPick }) : base;
    return green ? withGreen(lit, green) : lit;
  }, [mode, seed, skyPick, coursePick, islandPick, green]);
  const game = React.useRef<Game | null>(null);
  const live = React.useRef({ fullMap, slopes });
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const statusRef = React.useRef<HTMLDivElement>(null);
  const toolsRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  /** The sound lab's picks once sound may play, or null while it is off or waiting for the first tap or key. */
  const picks = React.useRef<Picks | null>(null);
  const ears = React.useRef<Ears>({ game: null, meter: null, air: null, sky: "", heard: -1 });
  const touch = React.useSyncExternalStore(
    () => () => {},
    () => window.matchMedia("(pointer: coarse)").matches,
    () => false,
  );

  React.useEffect(() => {
    live.current = { fullMap, slopes };
  }, [fullMap, slopes]);

  React.useEffect(() => {
    if (!soundOn) return;
    const heard = ears.current;
    const silence = () => {
      heard.meter?.stop();
      heard.air?.stop();
      Object.assign(heard, { meter: null, air: null, sky: "" });
    };
    // Browsers allow sound only after a tap or a key press, so it starts on the first one.
    const start = () => {
      audio();
      picks.current = loadPicks();
      window.removeEventListener("pointerdown", start, true);
      window.removeEventListener("keydown", start, true);
    };
    if (audioRunning()) start();
    else {
      window.addEventListener("pointerdown", start, true);
      window.addEventListener("keydown", start, true);
    }
    // New picks in the lab, in another tab, apply here at once.
    const onStorage = (e: StorageEvent) => {
      if (e.key !== PICKS_KEY || !picks.current) return;
      picks.current = loadPicks();
      silence();
    };
    const onVisibility = () => holdAudio(document.hidden);
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pointerdown", start, true);
      window.removeEventListener("keydown", start, true);
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisibility);
      picks.current = null;
      silence();
    };
  }, [soundOn]);

  React.useEffect(() => {
    // Trying another time or weather keeps the round going; another course changes the ground, so the round starts again.
    const g = game.current;
    const sameGround = g && g.hole.course.terrain === hole.course.terrain && g.hole.course.strength === hole.course.strength && g.hole.islandGreen === hole.islandGreen;
    if (g && sameGround && g.mode === mode && g.hole.seed === hole.seed) g.hole = hole;
    else game.current = newGame(hole, mode);
  }, [hole, mode]);

  React.useEffect(() => {
    const query = new URLSearchParams({
      ...(seed !== todayKey() && { seed }),
      ...(mode !== "hole" && { mode }),
      ...skyPick,
      ...(green && { green }),
      ...(slopes.join() !== PLAY_LOOKS.join() && { slopes: slopes.join(",") || "none" }),
      ...(coursePick && { terrain: coursePick.terrain, strength: String(coursePick.strength) }),
      ...(islandPick !== null && { island: islandPick ? "1" : "0" }),
    }).toString();
    window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname);
  }, [seed, mode, skyPick, green, slopes, coursePick, islandPick]);

  React.useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!wrap || !canvas || !ctx) return;
    let screen: Screen | null = null;
    let frame: Grid | null = null;
    let built: Built | null = null;
    let builtMap: BuiltMap | null = null;
    // A green read rolls a putt, so it is kept until the ball or the hole changes.
    let read: { hole: Hole; at: string; words: Read } | null = null;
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
      const px = (r: Rect): PxBox => ({ left: r.x * cellW, top: r.y * cellH, width: r.w * cellW, height: r.h * cellH });
      setMapAt({ corner: px(mapBox(screen.cols, screen.rows, false)), full: px(mapBox(screen.cols, screen.rows, true)) });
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
      const before = g.phase;
      tick(g, now);
      // The map's tap area and the slopes button stay hidden until the first frame, and out of the opening flyover.
      if (toolsRef.current) toolsRef.current.style.visibility = g.phase === "intro" ? "hidden" : "visible";
      if (picks.current) {
        hear(g, before, now, picks.current, ears.current);
        hearSky(g, picks.current, ears.current);
      }
      const putting = g.club === PUTTER;
      const ballAt = `${g.ball.x},${g.ball.y}`;
      if (read?.hole !== g.hole || read.at !== ballAt) {
        const r = g.hole.contour && g.ball.lie === Surface.Green ? readGreen(g.hole, g.ball) : null;
        read = { hole: g.hole, at: ballAt, words: r && readWords(r) };
      }
      const said = spoken(g, putting ? read.words : null);
      if (said && statusRef.current && statusRef.current.textContent !== said) statusRef.current.textContent = said;
      const { fullMap: full, slopes: looks } = live.current;
      const { cols, rows } = screen;
      // A new time or weather keeps the seed but makes a new hole object, so the hole itself is part of what is cached.
      const key = `${cols}x${rows}|${g.ball.x},${g.ball.y}|${g.aim}|${g.club}|${looks.join()}`;
      if (built?.hole !== g.hole || built.key !== key) built = { hole: g.hole, key, view: renderView(g.hole, makeCamera(g.hole, g.ball, g.aim, g.club, cols, rows), 2, looks) };
      const box = mapBox(cols, rows, full);
      const mapMode = full ? fullMapMode(g.hole, g.ball, g.club) : "shot";
      // The whole hole never moves; the green close-up moves with the ball; the corner map also follows the aim and the club.
      const follows = { hole: "", green: ballAt, shot: `${ballAt}|${g.aim}|${g.club}` }[mapMode];
      const mapKey = `${box.w}x${box.h}|${mapMode}|${follows}|${looks.join()}`;
      if (builtMap?.hole !== g.hole || builtMap.key !== mapKey) {
        const focus = mapFocus(g.hole, g.ball, mapMode, markPoints(g.hole, g.ball, g.aim, g.club));
        builtMap = { hole: g.hole, key: mapKey, map: renderMap(g.hole, box.w, box.h, mapMode === "hole" ? g.hole.tee : g.ball, focus, looks) };
      }

      const view = built.view;
      const flying = g.phase === "flight" || g.phase === "result" || g.phase === "holed";
      const upTo = g.phase === "flight" ? shotIndex(g, now) : (g.shot?.samples.length ?? 1) - 1;
      if (g.phase === "intro") {
        const cam = introCamera(g.hole, view.cam, (now - g.phaseAt) / INTRO_MS);
        composeView(renderView(g.hole, cam, 1), frame, now / 1000);
        drawFlag(frame, cam, g.hole, now / 1000);
        writeHud(frame, g, now, touch);
        draw(ctx, screen, frame, [], buckets);
        return;
      }
      const showAim = g.phase === "aim" || g.phase === "power" || g.phase === "accuracy";
      if (full) {
        frame.ch.fill(32);
      } else {
        composeView(view, frame, now / 1000);
        if (g.mode === "range") drawYardage(frame, view.cam, g.hole);
        if (showAim) drawAim(frame, view.cam, g.ball, g.aim, quarterCarries(g.hole, g.ball, g.club));
        drawFlag(frame, view.cam, g.hole, now / 1000);
        drawGolfer(frame, view.cam, g.ball, GOLFERS[poseOf(g, now)]);
        if (flying && g.shot) drawBall(frame, view.cam, g.shot.samples, upTo, true, g.shot.tree);
        else drawBall(frame, view.cam, [{ ...g.ball, z: 0 }], 0, false);
      }
      composeMap(builtMap.map, frame, box.x, box.y, {
        hole: g.hole,
        ball: g.ball,
        aim: showAim ? g.aim : null,
        marks: quarterCarries(g.hole, g.ball, g.club),
        samples: flying ? (g.shot?.samples ?? null) : null,
        upTo,
        history: g.history,
      });
      const side = sideBox(box, full);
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

  const sound = React.useCallback((id: string, c: string) => picks.current && playPick(picks.current, id, c), []);
  const aimBy = React.useCallback(
    (dir: 1 | -1, big = false) => {
      const g = game.current;
      if (g?.phase !== "aim") return;
      const step = ((g.club === PUTTER ? 0.25 : 1) * (big ? 5 : 1) * Math.PI) / 180;
      g.aim += dir * step;
      sound("aim", "step");
    },
    [sound],
  );
  const clubBy = React.useCallback(
    (dir: 1 | -1) => {
      const g = game.current;
      const club = g ? clamp(g.club + dir, 0, PUTTER) : 0;
      if (g?.phase !== "aim" || club === g.club) return;
      g.club = club;
      sound("club", dir < 0 ? "longer" : "shorter");
    },
    [sound],
  );
  const toggleMap = React.useCallback(() => {
    sound("ui", "click");
    setFullMap((v) => !v);
  }, [sound]);
  const stepSlopes = React.useCallback(() => {
    const g = game.current;
    if (!g?.hole.contour) return;
    const next = SLOPE_STEPS[(SLOPE_STEPS.findIndex((s) => s.join() === slopes.join()) + 1) % SLOPE_STEPS.length];
    setSlopes(next);
    g.notice = `Slopes: ${slopeWords(next)}`;
    g.noticeUntil = performance.now() + NOTICE_MS;
    sound("ui", "click");
  }, [slopes, sound]);
  const newHole = React.useCallback(() => setSeed(Math.random().toString(36).slice(2, 8)), []);
  const restart = React.useCallback(() => {
    game.current = newGame(hole, mode, false);
  }, [hole, mode]);
  const replayIntro = React.useCallback(() => {
    if (mode === "hole") game.current = newGame(hole, mode, true);
    else setMode("hole");
  }, [hole, mode]);
  // The event's own time stamp, so a busy frame on a big screen never makes a press count late.
  const swingNow = React.useCallback((at: number) => {
    const g = game.current;
    if (!g) return;
    const before = g.phase;
    press(g, at);
    if (picks.current) hear(g, before, at, picks.current, ears.current);
  }, []);

  React.useEffect(() => {
    const actions: Record<string, (e: KeyboardEvent) => void> = {
      " ": (e) => swingNow(e.timeStamp),
      Enter: (e) => swingNow(e.timeStamp),
      ArrowLeft: (e) => aimBy(-1, e.shiftKey),
      ArrowRight: (e) => aimBy(1, e.shiftKey),
      ArrowUp: () => clubBy(-1),
      ArrowDown: () => clubBy(1),
      m: toggleMap,
      g: stepSlopes,
      s: () => setSoundOn((v) => !v),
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
  }, [aimBy, clubBy, newHole, restart, replayIntro, stepSlopes, swingNow, toggleMap]);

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
  const controlSx = { color: INK, border: `1px solid ${LINE}`, borderRadius: 1, minWidth: 44, px: { xs: 1, sm: 2 }, height: 40, fontFamily: FONT_STACK };
  return (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100dvh", bgcolor: PAGE, color: INK, overflow: "hidden" }}>
      <Box ref={wrapRef} sx={{ position: "relative", flex: 1, minHeight: 0 }}>
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="A hole of golf drawn in text characters, seen from behind the golfer. Press space three times to swing: start, power, then accuracy. Left and right arrows aim; up and down arrows change club."
          onPointerDown={(e) => e.button === 0 && swingNow(e.timeStamp)}
          style={{ display: "block", width: "100%", height: "100%", touchAction: "none" }}
        />
        <Box ref={statusRef} aria-live="polite" sx={visuallyHidden} />
        {mapAt ? (
          <Box ref={toolsRef} sx={{ position: "absolute", inset: 0, pointerEvents: "none", visibility: "hidden" }}>
            <ButtonBase
              aria-label={fullMap ? "Close the full map" : "Open the full map"}
              disableRipple
              {...keepFocus}
              onClick={toggleMap}
              sx={{ position: "absolute", ...(fullMap ? mapAt.full : mapAt.corner), pointerEvents: "auto", alignItems: "flex-start", justifyContent: fullMap ? "flex-end" : "flex-start", color: MUTED }}
            >
              <Box component="span" sx={{ display: "flex", m: 0.5, p: 0.25, borderRadius: 0.5, bgcolor: "rgba(5,8,11,0.8)" }}>
                {fullMap ? <CloseFullscreenIcon sx={{ fontSize: 14 }} /> : <OpenInFullIcon sx={{ fontSize: 14 }} />}
              </Box>
            </ButtonBase>
            {hole.contour ? (
              <Button
                aria-label={`Green slopes: ${slopeWords(slopes)}`}
                {...keepFocus}
                onClick={stepSlopes}
                sx={{
                  ...controlSx,
                  position: "absolute",
                  // Beside the corner map, or in the full map's top right corner just left of its close mark.
                  left: fullMap ? mapAt.full.left + mapAt.full.width - 76 : mapAt.corner.left - 54,
                  top: fullMap ? mapAt.full.top + 4 : mapAt.corner.top,
                  width: 48,
                  minWidth: 0,
                  px: 0,
                  gap: 0.25,
                  pointerEvents: "auto",
                  color: slopes.length ? ACCENT : INK,
                  bgcolor: "rgba(5,8,11,0.75)",
                  "&:hover": { bgcolor: "rgba(5,8,11,0.9)" },
                }}
              >
                <SlopesFace looks={slopes} />
              </Button>
            ) : null}
          </Box>
        ) : null}
        <IconButton
          aria-label="Mockup settings"
          onClick={() => setPanelOpen((v) => !v)}
          sx={{ position: "absolute", left: 6, top: 22, color: MUTED, bgcolor: "rgba(5,8,11,0.6)" }}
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
              color: INK,
              border: `1px solid ${LINE}`,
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
              <Choices label="Mode" items={MODES.map((m) => ({ value: m.mode, label: m.label }))} value={mode} onPick={setMode} />
              <Typography variant="caption" sx={{ fontFamily: FONT_STACK, color: MUTED }}>
                {mode === "range"
                  ? "Driving range, 320 yd, no wind"
                  : `Hole ${seed}: par ${hole.par}, ${hole.length} yd, ${hole.style.toLowerCase()}; ${describeSky(hole.sky).toLowerCase()}`}
              </Typography>
              {mode !== "range" ? (
                <>
                  <Choices label="Time of day" items={labelled(TIMES)} value={hole.sky.time} onPick={(time) => setSkyPick((p) => ({ ...p, time }))} />
                  <Choices label="Weather" items={labelled(WEATHERS)} value={hole.sky.weather} onPick={(weather) => setSkyPick((p) => ({ ...p, weather }))} />
                  {Object.keys(skyPick).length ? (
                    <Button size="small" variant="text" onClick={() => setSkyPick({})} sx={{ color: ACCENT, alignSelf: "flex-start" }}>
                      Back to the day&apos;s own sky
                    </Button>
                  ) : null}
                  <Typography variant="caption" sx={{ fontFamily: FONT_STACK }}>
                    Course: {TERRAIN_NAMES[hole.course.terrain].about}
                  </Typography>
                  <Choices
                    label="Course"
                    items={TERRAINS.map((t) => ({ value: t, label: TERRAIN_NAMES[t].name }))}
                    value={hole.course.terrain}
                    onPick={(terrain) => setCoursePick({ ...hole.course, terrain })}
                  />
                  <Choices
                    label="Fairway"
                    items={FAIRWAYS}
                    value={FAIRWAYS.find((f) => Number(f.value) === hole.course.strength)?.value ?? ""}
                    onPick={(v) => setCoursePick({ ...hole.course, strength: Number(v) })}
                  />
                  <Choices
                    label="Island green"
                    items={[
                      { value: "on", label: "Island green" },
                      { value: "off", label: "No island" },
                    ]}
                    value={hole.islandGreen ? "on" : "off"}
                    onPick={(v) => setIslandPick(v === "on")}
                  />
                  {coursePick || islandPick !== null ? (
                    <Button
                      size="small"
                      variant="text"
                      onClick={() => {
                        setCoursePick(null);
                        setIslandPick(null);
                      }}
                      sx={{ color: ACCENT, alignSelf: "flex-start" }}
                    >
                      Back to the day&apos;s own course
                    </Button>
                  ) : null}
                  <Typography variant="caption" sx={{ fontFamily: FONT_STACK }}>
                    Green slopes
                  </Typography>
                  <Choices
                    label="Green slopes"
                    items={[{ value: "flat", label: "Flat" }, ...GREEN_SHAPES.map((s) => ({ value: s, label: GREEN_NAMES[s].name }))]}
                    value={green ?? "flat"}
                    onPick={(v) => setGreen(v === "flat" ? null : v)}
                  />
                  <Typography variant="caption" sx={{ fontFamily: FONT_STACK }}>
                    Show slopes with
                  </Typography>
                  {PLAY_LOOKS.map((l) => (
                    <Choices
                      key={l}
                      label={SLOPE_NAMES[l]}
                      items={[
                        { value: "on", label: `${SLOPE_NAMES[l]} on` },
                        { value: "off", label: `${SLOPE_NAMES[l]} off` },
                      ]}
                      value={slopes.includes(l) ? "on" : "off"}
                      onPick={(v) => setSlopes(PLAY_LOOKS.filter((k) => (k === l ? v === "on" : slopes.includes(k))))}
                    />
                  ))}
                  <Button size="small" variant="text" component={Link} href="/games/fairway/lab/slopes" sx={{ color: ACCENT, alignSelf: "flex-start" }}>
                    Slope lab
                  </Button>
                </>
              ) : null}
              <Stack direction="row" sx={{ gap: 1, alignItems: "center", flexWrap: "wrap" }}>
                <Choices
                  label="Sound"
                  items={[
                    { value: "on", label: "Sound on" },
                    { value: "off", label: "Sound off" },
                  ]}
                  value={soundOn ? "on" : "off"}
                  onPick={(v) => setSoundOn(v === "on")}
                />
                <Button size="small" variant="text" component={Link} href="/games/fairway/lab/sounds" sx={{ color: ACCENT }}>
                  Sound lab
                </Button>
              </Stack>
              <Stack direction="row" sx={{ gap: 1, flexWrap: "wrap" }}>
                <Button size="small" variant="outlined" onClick={newHole} sx={{ color: ACCENT, borderColor: LINE }}>
                  New hole
                </Button>
                <Button size="small" variant="outlined" onClick={() => setSeed(todayKey())} sx={{ color: ACCENT, borderColor: LINE }}>
                  Today
                </Button>
                <Button size="small" variant="outlined" onClick={replayIntro} sx={{ color: ACCENT, borderColor: LINE }}>
                  Play intro
                </Button>
              </Stack>
              <Typography variant="caption" sx={{ fontFamily: FONT_STACK, color: MUTED }}>
                Keys: space or tap three times (start, power, accuracy), left and right aim (shift for big steps), up and down club, m or a tap on the map for the full map, g green slopes, s sound,
                r restart, n new hole, t today, i intro, h this panel. Sound starts with your first key or tap.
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
        <Button {...keepFocus} onPointerDown={(e) => swingNow(e.timeStamp)} {...onKeys((e) => swingNow(e.timeStamp), false)} sx={{ ...controlSx, px: { xs: 2, sm: 3 }, color: PAGE, bgcolor: ACCENT, "&:hover": { bgcolor: ACCENT } }}>
          Swing
        </Button>
      </Stack>
    </Box>
  );
}
