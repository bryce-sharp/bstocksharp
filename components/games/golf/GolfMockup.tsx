"use client";

import * as React from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import ButtonBase from "@mui/material/ButtonBase";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import AssignmentOutlinedIcon from "@mui/icons-material/AssignmentOutlined";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import CloseIcon from "@mui/icons-material/Close";
import CloseFullscreenIcon from "@mui/icons-material/CloseFullscreen";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import GradientIcon from "@mui/icons-material/Gradient";
import HelpOutlineIcon from "@mui/icons-material/HelpOutlined";
import OpenInFullIcon from "@mui/icons-material/OpenInFull";
import SettingsOutlinedIcon from "@mui/icons-material/SettingsOutlined";
import SouthEastIcon from "@mui/icons-material/SouthEast";
import TerrainOutlinedIcon from "@mui/icons-material/TerrainOutlined";
import TuneIcon from "@mui/icons-material/Tune";
import Link from "@/components/shared/AppLink";
import { useFloatingHeader } from "@/components/shared/SlidingHeader";
import { visuallyHidden } from "@/components/shared/visuallyHidden";
import { todayKey } from "@/components/games/daily";
import { FONT_STACK, arrowCell, drawCells } from "@/components/misc/winter/canvas";
import { Grid, SPACE, clamp, type Rgb } from "@/components/misc/winter/paint";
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
  heading,
  practiceSpot,
  reliefAt,
  strengthChoices,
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
import { FIRST_MONTH_KEY, monthHole, monthPlan, type Month, type MonthHole } from "./month";
import { FEATURES, FEATURE_ODDS, featureFits, type Feature } from "./odds";
import { ACCENT, Choices, INK, LINE, MAP_BG, MUTED, PAGE } from "./ui";
import {
  CLUBS,
  PUTTER,
  SAMPLE_HZ,
  STUCK,
  arcOf,
  isChip,
  isPunch,
  landingCarry,
  previewFlight,
  quarterCarries,
  readGreen,
  readWords,
  strike,
  suggestAim,
  suggestClub,
  unplayable,
  type Ball,
  type Drop,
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
  leadIn,
  leadOrbit,
  makeCamera,
  menuOrbit,
  mapFocus,
  markPoints,
  renderMap,
  renderView,
  text,
  type LeadIn,
  type PlayLook,
  type MapView,
  type View,
} from "./view";
import { drawClipboard, line, pageWidth, pageWords, ruled, scoreMark, wrap, type ClipHits, type Fill, type Ink, type Line, type Page, type Piece, type Rect } from "./clipboard";
import { drawLogo } from "./logo";
import { drawPencil, pencilAt, timeline, type PencilState, type Timeline } from "./pencil";
import { loadRound, nextHole, playOn, practiced, roundStarted, saveRound, type MonthRound, type Standing } from "./round";
import MainMenu from "./MainMenu";

/** How far down the site header's tab hangs at the top of the screen, in pixels; buttons and the clipboard start below it. */
const HEADER_TAB = 22;
/** How far a finger moves, in pixels, before a press on the clipboard is a swipe rather than a tap. */
const SWIPE = 40;
/** Frames a second; the meter runs faster so the cursor on screen trails the real one by less. */
const MAX_FPS = 30;
const METER_FPS = 60;
/** How long after the ball drops the clipboard opens on the scorecard for the pencil to write the score. */
const PENCIL_AFTER_MS = 1500;
const RESULT_MS = 1700;
const NOTICE_MS = 1800;
/** Rows of text under the picture; a narrow screen gives the swing meter a row of its own and puts the prompt under it. */
const hudRows = (cols: number) => (cols < 80 ? 4 : 3);

const HUD: Rgb = [0.85, 0.9, 0.95];
const DIM: Rgb = [0.45, 0.5, 0.56];
const GOOD: Rgb = [0.6, 0.92, 0.5];
const WARN: Rgb = [1, 0.8, 0.35];

/** `menu` circles the green behind the main menu until Play; the flyover (`intro`) then carries on from there. */
type Phase = "menu" | "intro" | "aim" | "power" | "accuracy" | "flight" | "result" | "holed";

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
  /** Where the last stroke was played from, for an unplayable ball played again from there; null before the first. */
  last: Ball | null;
  /** Until when a second U press or tap declares the ball unplayable; the first only asks, so a stray press never costs a stroke. */
  dropUntil: number;
  /** The circle from the menu into the flyover, when it started from the menu. */
  lead: LeadIn | null;
  /** The hole of this month's course this game plays, or null for any other hole. */
  monthly: Monthly | null;
};

/** A hole of this month's course: its month (YYYY-MM), its number, and whether it counts in the official round, which saves every stroke and never starts a hole over, or is practice. */
type Monthly = { month: string; n: number; official: boolean };

function startBall(hole: Hole, mode: Mode): Ball {
  if (mode === "hole" || mode === "range") return { ...hole.tee, lie: Surface.Tee };
  const p = practiceSpot(hole, mode, Math.random);
  return { ...p, lie: surfaceAt(hole, p.x, p.y) };
}

/** A new game; the day's hole opens with the flyover unless `intro` is false, or on the menu when `menu` is true. */
function newGame(hole: Hole, mode: Mode, intro = mode === "hole", menu = false, monthly: Monthly | null = null): Game {
  const ball = startBall(hole, mode);
  const club = suggestClub(hole, ball);
  const aim = suggestAim(hole, ball, club);
  const phase: Phase = menu ? "menu" : intro ? "intro" : "aim";
  return { hole, mode, ball, strokes: 0, aim, club, phase, phaseAt: 0, power: 0, shot: null, note: "", message: "", history: [], notice: "", noticeUntil: 0, pure: false, last: null, dropUntil: 0, lead: null, monthly };
}

/** An official hole: from the tee after the flyover, or, for a hole left partway, straight back where the ball lies. */
function officialGame(hole: Hole, monthly: Monthly, saved: MonthRound["playing"]): Game {
  const g = newGame(hole, "hole", saved?.n !== monthly.n, false, monthly);
  if (saved?.n !== monthly.n) return g;
  const club = suggestClub(hole, saved.ball);
  return { ...g, ball: saved.ball, strokes: saved.strokes, last: saved.last, club, aim: suggestAim(hole, saved.ball, club), notice: "Back where your ball lies", noticeUntil: performance.now() + 2 * NOTICE_MS };
}

/** Where an official hole stands once the ball in the air comes down, so it is saved the moment the ball is struck. */
function standing(g: Game): Standing {
  const shot = g.shot;
  if (!shot || shot.holed) return { holed: !!shot?.holed, strokes: g.strokes, ball: g.ball, last: g.last };
  return { holed: false, strokes: g.strokes + (shot.penalty === null ? 0 : 1), ball: { ...shot.rest, lie: shot.lie }, last: g.ball };
}

/** How far the flyover has come, from 0 to 1, and while it still circles in from the menu, the orbit angle. */
function introAt(g: Game, now: number): { t: number; orbit: number | null } {
  const ms = now - g.phaseAt;
  if (!g.lead) return { t: ms / INTRO_MS, orbit: null };
  if (ms < g.lead.ms) return { t: 0, orbit: leadOrbit(g.hole, g.lead, ms) };
  return { t: INTRO_GREEN + (ms - g.lead.ms) / INTRO_MS, orbit: null };
}

/** Leaves the menu for the flyover, carrying on the circle from where the menu's camera is. */
function playFromMenu(g: Game, now: number) {
  if (g.phase !== "menu") return;
  g.lead = leadIn(g.hole, menuOrbit(g.hole, now - g.phaseAt));
  g.phase = "intro";
  g.phaseAt = now;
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

/** How many yards higher the pin stands than the ball on a mountain hole; a putt reads its rise from the green instead. */
const climbOf = (g: Game) => (g.club === PUTTER ? 0 : Math.round(reliefAt(g.hole, g.hole.pin.x, g.hole.pin.y) - reliefAt(g.hole, g.ball.x, g.ball.y)));

/** The climb to the pin in words, such as "8 YD UP"; empty when it is under 2 yards. */
const climbText = (g: Game) => {
  const climb = climbOf(g);
  return Math.abs(climb) < 2 ? "" : `${Math.abs(climb)} YD ${climb > 0 ? "UP" : "DOWN"}`;
};

/** How far a full swing of the club in hand comes down along the aim: on a hill, shorter uphill and longer downhill. */
const fullCarry = (g: Game) => landingCarry(g.hole, g.ball, g.aim, g.club, 1);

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
    g.message = shot.penalty !== null ? `In the ${surfaceName(g.hole, shot.penalty).toLowerCase()}` : shot.holed ? "In the hole!" : tree + (g.mode === "range" ? rangeResult(g, shot) : `${left} ft from the pin`);
    return;
  }
  if (shot.holed) {
    g.phase = "holed";
    g.message = `${scoreName(g.strokes, g.hole.par)} ${g.strokes} on a par ${g.hole.par}`;
    return;
  }
  g.phase = "result";
  const moved = dist(g.ball, shot.rest);
  g.message = shot.penalty !== null
    ? `In the ${surfaceName(g.hole, shot.penalty).toLowerCase()}: drop, plus one stroke`
    : g.club === PUTTER
      ? `${Math.round(dist(shot.rest, g.hole.pin) * 3)} ft left`
      : `${shot.tree !== null ? "Off a tree: " : ""}${surfaceName(g.hole, shot.lie)}, ${Math.round(moved)} yd`;
}

function advance(g: Game) {
  const shot = g.shot;
  if (!shot) {
    // An unplayable drop has already moved the ball.
    g.phase = "aim";
    g.message = "";
    return;
  }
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
  if (shot.penalty !== null) g.strokes += 1;
  g.last = g.ball;
  g.ball = { ...shot.rest, lie: shot.lie };
  g.club = suggestClub(g.hole, g.ball);
  g.aim = suggestAim(g.hole, g.ball, g.club);
  g.shot = null;
  g.phase = "aim";
  g.message = "";
}

/** Holding an aim key or button turns at the normal speed for `after` ms, then speeds up to `fast` times over the next `ramp` ms. */
const TURN = { after: 2000, ramp: 1000, fast: 6 };

/** The game offers an unplayable ball only where the ball is stuck: in the trees or on rock. */
const canDrop = (g: Game) => g.mode === "hole" && g.phase === "aim" && STUCK.has(g.ball.lie);

/** Where an unplayable ball would go now, or null when the rule offers no clear spot. */
const dropFor = (g: Game) => unplayable(g.hole, g.ball, g.last ?? { ...g.hole.tee, lie: Surface.Tee });

/** Declares the ball unplayable: one penalty stroke, then the ball goes to `drop`. */
function dropUnplayable(g: Game, drop: Drop, now: number) {
  g.strokes += 1;
  g.dropUntil = 0;
  g.noticeUntil = 0;
  g.ball = drop.ball;
  g.club = suggestClub(g.hole, g.ball);
  g.aim = suggestAim(g.hole, g.ball, g.club);
  g.shot = null;
  g.note = "";
  g.phase = "result";
  g.phaseAt = now;
  const where = { beside: "drop beside the ball", back: `drop ${drop.back} yd back on the line`, last: "back to your last shot" }[drop.how];
  g.message = `Unplayable: ${where}, plus one stroke`;
}

/** A press of space, a tap or the swing button; `now` is when the press happened, not when the page got to it. */
function press(g: Game, now: number) {
  if (g.phase === "menu") return;
  if (g.phase === "intro") {
    g.phase = "aim";
    g.phaseAt = now;
  } else if (g.phase === "aim") {
    g.phase = "power";
    g.phaseAt = now;
    g.noticeUntil = 0;
    g.dropUntil = 0;
  } else if (g.phase === "power") {
    g.power = meterAt(g, now);
    g.phase = "accuracy";
    g.phaseAt = now;
  } else if (g.phase === "accuracy") swing(g, meterAt(g, now), now);
  else if (g.phase === "result") advance(g);
}

/** Moves the game on by the clock; a power meter left to run out is only a practice swing, with no stroke. */
function tick(g: Game, now: number) {
  if (g.phase === "menu") {
    if (!g.phaseAt) g.phaseAt = now;
  } else if (g.phase === "intro") {
    if (!g.phaseAt) g.phaseAt = now;
    else if (introAt(g, now).t > 1) {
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
  if (g.club === PUTTER || g.phase === "aim" || !g.shot) return "address";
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
  [Surface.Rock]: "fairway",
  [Surface.Chasm]: "rough",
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
function windOf(g: Game, up = g.aim): { speed: number; along: number; across: number } {
  const { x, y } = g.hole.wind;
  const speed = Math.hypot(x, y);
  if (!speed) return { speed, along: 0, across: 0 };
  const d = toward(up);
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
  return `WIND ${speed}${short ? "" : " MPH"} ${windArrow(Math.atan2(across, along))}, ${words.join(", ")}`;
}

/** The arrow cell for a direction `turn` radians clockwise from straight up the screen. */
const windArrow = (turn: number) => arrowCell(Math.round((Math.PI / 2 - turn) / (Math.PI / 4)));

/** The wind dial's ring, round on cells 0.6 as wide as they are tall; the ^ on top is the way the golfer aims. */
const DIAL = [
  "   .-^-.   ",
  " .'     '. ",
  "/         \\",
  "|    o    |",
  "\\         /",
  " '.     .' ",
  "   '---'   ",
];
const DIAL_MID = { col: 5, row: 3 };

type Step = [right: number, down: number, ch: string];
const [RIGHT, UP_RIGHT, UP, DOWN, DOWN_RIGHT] = [0, 1, 2, 6, 7].map(arrowCell);
/** The dial's hand for each sixteenth of a turn clockwise from the aim, from straight ahead to straight back, as steps from the middle; winds to the left mirror these. */
const HANDS: Step[][] = [
  [[0, -1, "|"], [0, -2, UP]],
  [[0, -1, "|"], [1, -2, UP_RIGHT]],
  [[1, -1, "/"], [2, -2, UP_RIGHT]],
  [[1, 0, "-"], [2, 0, "'"], [3, -1, "-"], [4, -1, UP_RIGHT]],
  [[1, 0, "-"], [2, 0, "-"], [3, 0, RIGHT]],
  [[1, 0, "-"], [2, 0, "."], [3, 1, "-"], [4, 1, DOWN_RIGHT]],
  [[1, 1, "\\"], [2, 2, DOWN_RIGHT]],
  [[0, 1, "|"], [1, 2, DOWN_RIGHT]],
  [[0, 1, "|"], [0, 2, DOWN]],
];
/** A hand character seen in a mirror, for a wind toward the left. */
const mirrored = (ch: string) => (ch === "/" ? "\\" : ch === "\\" ? "/" : ch.charCodeAt(0) >= 128 ? arrowCell(132 - ch.charCodeAt(0)) : ch);

/** The dial's box in the top left, under the settings button: the ring, then the speed under it. */
const dialBox = (cellH: number): Rect => ({ x: 1, y: Math.ceil(62 / cellH), w: DIAL[0].length + 2, h: DIAL.length + 1 });

/** The wind dial: a ring whose top is the heading `up` (the aim, marked in the aim's color), a hand from the middle the way the wind blows (to the nearest sixteenth of a turn), and the speed. */
function drawWindDial(frame: Grid, box: Rect, g: Game, up = g.aim) {
  for (let row = box.y; row < box.y + box.h; row++) frame.ch.fill(32, row * frame.cols + box.x, row * frame.cols + box.x + box.w);
  const x0 = box.x + 1;
  const mid = { x: x0 + DIAL_MID.col, y: box.y + DIAL_MID.row };
  DIAL.forEach((line, row) => text(frame, x0, box.y + row, line, DIM));
  if (up === g.aim) frame.put(mid.x, box.y, "^", AIM);
  frame.put(mid.x, mid.y, "o", HUD);
  const wind = windOf(g, up);
  const speed = Math.round(wind.speed);
  const label = speed ? `${speed} MPH` : "CALM";
  text(frame, mid.x - Math.floor(label.length / 2), box.y + DIAL.length, label, HUD);
  if (!speed) return;
  const k = (((Math.round(Math.atan2(wind.across, wind.along) / (Math.PI / 8)) % 16) + 16) % 16);
  const steps = k <= 8 ? HANDS[k] : HANDS[16 - k].map(([x, y, ch]): Step => [-x, y, mirrored(ch)]);
  for (const [x, y, ch] of steps) frame.put(mid.x + x, mid.y + y, ch, HUD);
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

function writeHud(frame: Grid, g: Game, now: number, touch: boolean, title: string) {
  const { cols, rows } = frame;
  const top = rows - hudRows(cols);
  const own = hudRows(cols) === 4;
  frame.ch.fill(32, top * cols);
  const stroke = g.phase === "aim" || g.phase === "power" || g.phase === "accuracy" ? g.strokes + 1 : g.strokes;
  const practice = { range: "RANGE", chip: "CHIPPING", putt: "PUTTING", hole: "" }[g.mode];
  const wide = practice
    ? [practice, `BALL ${stroke}`, ...(g.mode === "range" ? [] : [`TO PIN ${toPinText(g)}`]), windText(g, false)].join("   ")
    : [`PAR ${g.hole.par}`, `${g.hole.length} YD`, `STROKE ${stroke}`, `TO PIN ${toPinText(g)}${climbText(g) && `, ${climbText(g)}`}`, windText(g, false)].join("   ");
  const narrow = practice
    ? [practice, `BALL ${stroke}`, ...(g.mode === "range" ? [] : [`PIN ${toPinText(g)}`]), windText(g, true)].join("  ")
    : [`PAR ${g.hole.par}`, `SHOT ${stroke}`, `PIN ${toPinText(g)}${climbText(g) && ` ${climbText(g)}`}`, windText(g, true)].join("  ");
  text(frame, 1, top, (wide.length <= cols - 2 ? wide : narrow).slice(0, cols - 2), HUD);
  const club = CLUBS[g.club];
  const full = fullCarry(g);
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
          : !touch && canDrop(g)
            ? fit(`${verb} TO SWING, U: UNPLAYABLE`, "U: UNPLAYABLE")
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
    const on = g.monthly?.official ? (now - g.phaseAt > PENCIL_AFTER_MS ? `   ${verb}: ${g.monthly.n === 9 ? "SEE YOUR ROUND" : "NEXT HOLE"}` : "") : "   R: PLAY AGAIN";
    banner(frame, Math.floor(rows * 0.45), g.phase === "holed" ? `${g.message.toUpperCase()}${on}` : g.message.toUpperCase(), g.phase === "holed" ? GOOD : HUD);
  }
  if (g.phase === "intro") {
    const { t } = introAt(g, now);
    // From the menu the name was just on screen, so the circle in shows the day's hole at once.
    const named = t < INTRO_GREEN / 2 && !g.lead;
    const head = named ? "fairway.exe" : t < INTRO_GREEN ? title.toUpperCase() : `PAR ${g.hole.par}   ${g.hole.length} YARDS`;
    const under = named ? "" : t < INTRO_GREEN ? describeSky(g.hole.sky) : g.hole.style;
    banner(frame, Math.floor(rows * 0.18), head, HUD);
    if (under) banner(frame, Math.floor(rows * 0.18) + 2, under, HUD);
  }
}

/** What a screen reader hears, since the canvas is one picture: the hole while aiming, the club, the green's read on a putt, and each shot's result. */
function spoken(g: Game, read: Read, now: number, touch: boolean, title: string): string {
  if (g.phase === "menu") return `fairway.exe. A new hole every day, a new course every month. Today's hole: par ${g.hole.par}, ${g.hole.length} yards.`;
  if (g.phase === "intro") return `${title}: par ${g.hole.par}, ${g.hole.length} yards, ${g.hole.style.toLowerCase()}, ${describeSky(g.hole.sky).toLowerCase()}.`;
  if (g.phase === "result" || g.phase === "holed") return `${g.message}.`;
  if (g.phase !== "aim") return "";
  if (now < g.noticeUntil) return `${g.notice}.`;
  const units = (yards: number) => (g.club === PUTTER ? `${Math.round(yards * 3)} feet` : `${Math.round(yards)} yards`);
  const wind = Math.round(Math.hypot(g.hole.wind.x, g.hole.wind.y));
  const climb = climbOf(g);
  const hill = Math.abs(climb) < 2 ? "" : `, ${Math.abs(climb)} yards ${climb > 0 ? "uphill" : "downhill"},`;
  const where = `${units(dist(g.ball, g.hole.pin))} to the pin${hill} from the ${surfaceName(g.hole, g.ball.lie).toLowerCase()}`;
  const green = read ? ` The green: ${read.toLowerCase().replace(/\b1 ft\b/g, "1 foot").replaceAll(" ft", " feet")}.` : "";
  const stuck = canDrop(g) ? ` ${touch ? "Tap the drop button twice" : "Press U twice"} to declare it unplayable, for one stroke.` : "";
  return `Stroke ${g.strokes + 1}, ${where}, wind ${wind} miles an hour. ${CLUBS[g.club].name}, a full swing goes ${units(fullCarry(g))}.${green}${stuck}`;
}

/** The clipboard's pages, in order. */
const CLIP_PAGES = ["Scorecard", "This hole", "Settings", "How to play"] as const;
const SETTINGS_PAGE = 2;
const HOW_PAGE = 3;
/** The clipboard Play Monthly opens over the menu: the month's course and round, then the same settings and help. */
const HUB_PAGES = ["Monthly 9", "Settings", "How to play"] as const;
/** The clipboard on the main menu, where no hole is being played: only the settings and the help. */
const MENU_PAGES = ["Settings", "How to play"] as const;
/** Which clipboard is open: the one for the hole being played, the month's hub over the menu, or the menu's own. */
type ClipSet = "game" | "hub" | "menu";
const PAGE_SETS: Record<ClipSet, readonly string[]> = { game: CLIP_PAGES, hub: HUB_PAGES, menu: MENU_PAGES };
/** The lines that can be picked on the Settings page, in order. */
const SETTING_PICKS = [
  { id: "sound", name: "Sound" },
  { id: "slopes", name: "Green slopes" },
  { id: "how", name: "How to play" },
  { id: "menu", name: "Back to the menu" },
] as const;
/** What picking a line does: a setting, the official round, the round's next hole, playing a hole again, going back to the month's course, or practice on a hole. */
type Act = (typeof SETTING_PICKS)[number]["id"] | "round" | "next" | "again" | "hub" | { practice: number };
/** A clipboard page, with what each of its picks does (and its name for screen readers) and the keys for them on the bottom row, long and short. */
type ClipPage = Page & { acts?: { act: Act; name: string }[]; keys?: { long: string; short: string } };
/** The clipboard while it is open: the page on top, the picked line (-1 for none), which clipboard it is, and whether the official round's first press has been made. */
type Clip = { page: number; pick: number; set: ClipSet; sure?: boolean };
/** A hole of a month's course to play, and whether it counts in this month's official round. */
type MonthPick = { month: Month; hole: MonthHole; official: boolean };
/** What the clipboard shows besides the game: the hole's name, the date of the day's hole, the monthly hole, this month's course and round (its lengths worked out on first use), and the settings. */
type ClipInfo = {
  title: string;
  date: string | null;
  month: MonthPick | null;
  round: { month: Month; saved: MonthRound; lengths: () => readonly number[] };
  sound: boolean;
  slopes: readonly PlayLook[];
};

/** A date key (YYYY-MM-DD, or YYYY-MM for a month) in words, such as "December 11, 2026" or "December 2026"; always in English, as the grid holds only plain characters. */
function dateWords(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y!, m! - 1, d ?? 1).toLocaleDateString("en-US", { month: "long", year: "numeric", ...(d && { day: "numeric" }) });
}

/** "MOUNTAINS, DOWNHILL" as "Mountains, downhill". */
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

/** A label and its value, the value wrapped in a column of its own starting `col` columns in. */
const field = (label: string, value: string, width: number, ink: Ink = "print", col = 10): Line[] =>
  wrap(value, width - col).map((s, i): Line => [...(i ? [] : [{ at: 0, text: label, ink: "print" as const }]), { at: col, text: s, ink }]);

/** Two texts at the ends of one line, or on two lines when they do not fit. */
const ends = (a: string, b: string, width: number): Line[] =>
  !b ? [line(a)] : a.length + b.length + 3 <= width ? [[{ at: 0, text: a, ink: "print" }, { at: width - b.length, text: b, ink: "print" }]] : [line(a), line(b)];

const courseWords = (c: Course) => `${TERRAIN_NAMES[c.terrain].name}, ${(strengthChoices(c.terrain).find((s) => s.value === String(c.strength))?.label ?? "").toLowerCase()}`;

/** A score as a scorecard marks it, or `none` when there is no score. */
const markOr = (strokes: number | null | undefined, par: number, none: string) => (strokes === null || strokes === undefined ? none : scoreMark(strokes, par));

/** The bottom row's keys for a page with lines to pick. */
const PICK_KEYS = { long: "UP, DOWN, ENTER: PICK A LINE", short: "ARROWS: PAGES, LINES" };

/** A page with lines added at its foot, under a blank line, that play on or leave when picked. */
function withExits(page: ClipPage, exits: { act: Act; text: string }[]): ClipPage {
  if (!exits.length) return page;
  const first = page.lines.length + 1;
  return {
    ...page,
    lines: [...page.lines, [], ...exits.map((e) => line(`${e.text}  >`))],
    picks: exits.map((_, i) => first + i),
    acts: exits.map((e) => ({ act: e.act, name: sentence(e.text) })),
    keys: PICK_KEYS,
  };
}

/** The scorecard: the day's hole, practice on a monthly hole, or the month's nine with this hole shaded and the official scores so far; a practice mode scores nothing. While the pencil writes, the score shows as far as it is written, and the result and the lines that play on or leave wait. */
function scorecardPage(g: Game, info: ClipInfo, width: number, pen: PencilState | null): ClipPage {
  const name = CLIP_PAGES[0];
  if (g.mode !== "hole") {
    const what = { range: "the range", chip: "chipping", putt: "putting" }[g.mode];
    return { name, lines: [line(`PRACTICE: ${what.toUpperCase()}`), ruled(width), line("Nothing is scored in practice."), [], ...field("BALLS HIT", String(g.strokes), width, "pencil")] };
  }
  const holed = g.phase === "holed";
  const mark = scoreMark(g.strokes, g.hole.par);
  const inked = holed ? (pen?.ink ?? mark) : "";
  const you = inked.trim() ? inked : "_";
  const ink: Ink = you === "_" ? "rule" : "pencil";
  const result = holed ? `${g.message}.` : g.strokes ? `${g.strokes} ${g.strokes === 1 ? "stroke" : "strokes"} so far.` : "Not started yet.";
  // The result waits on a blank line until the pencil has written the score.
  const waiting = holed && pen !== null && !pen.done;
  const so = waiting ? " " : result;
  const m = info.month;
  // A holed hole outside the official round can be played again; a monthly hole goes back to the month's course, any other to the menu.
  const again = holed && !g.monthly?.official ? [{ act: "again" as const, text: "PLAY IT AGAIN" }] : [];
  const back = g.monthly ? { act: "hub" as const, text: "BACK TO THE MONTHLY 9" } : { act: "menu" as const, text: "BACK TO THE MENU" };
  if (!m) {
    const lines = [
      ...ends(info.title.toUpperCase(), info.date?.toUpperCase() ?? "", width),
      ruled(width),
      ...field("COURSE", courseWords(g.hole.course), width),
      ...field("PAR", String(g.hole.par), width),
      ...field("YARDS", String(g.hole.length), width),
      ...field("YOU", you, width, ink),
      ruled(width),
      [],
      ...wrap(so, width).map((s) => line(s, "pencil")),
    ];
    const say = `Scorecard. ${info.title}${info.date ? `, ${info.date}` : ""}. ${courseWords(g.hole.course)}. Par ${g.hole.par}, ${g.hole.length} yards. ${result}`;
    return withExits({ name, lines, pen: { line: lines.findIndex((l) => l[0]?.text === "YOU"), at: 10 }, say }, waiting ? [] : [...again, back]);
  }
  if (g.monthly && !g.monthly.official) {
    // Practice on a monthly hole: this try, where the pencil writes, above the best in practice and the score in the official round.
    const n = g.monthly.n;
    const best = info.round.saved.best[n - 1] ?? null;
    const official = info.round.saved.scores[n - 1] ?? null;
    const mine = (label: string, what: string, value: string, ink: Ink): Line => [{ at: 0, text: label, ink: "print" }, { at: 6, text: what, ink: "print" }, { at: 24, text: value, ink }];
    const lines = [
      ...ends(`${m.month.name.toUpperCase()}, HOLE ${n}`, "PRACTICE", width),
      ruled(width),
      ...wrap(`PAR ${g.hole.par}  .  ${g.hole.length} YARDS  .  ${FEATURE_ODDS[g.hole.feature].name.toUpperCase()}`, width).map((s) => line(s)),
      [],
      mine("YOU", "THIS TRY", you, ink),
      mine("", "BEST PRACTICE", markOr(best, g.hole.par, "None yet"), best === null ? "note" : "pencil"),
      mine("", "OFFICIAL", markOr(official, g.hole.par, "Not played yet"), official === null ? "note" : "pencil"),
      ruled(width),
      [],
      ...wrap(so, width).map((s) => line(s, "pencil")),
    ];
    const say = `Scorecard. ${m.month.name}, hole ${n}, practice, not scored. Par ${g.hole.par}, ${g.hole.length} yards, ${FEATURE_ODDS[g.hole.feature].name.toLowerCase()}. Your best in practice: ${best ?? "none yet"}. Your official score: ${official ?? "not played yet"}. ${result}`;
    return withExits({ name, lines, pen: { line: lines.findIndex((l) => l[1]?.text === "THIS TRY"), at: 24 }, say }, waiting ? [] : [...again, back]);
  }
  const holes = m.month.holes;
  const cur = m.hole.n - 1;
  const par = holes.reduce((sum, h) => sum + h.par, 0);
  const when = dateWords(m.month.key);
  const head = ends(m.month.name.toUpperCase(), when.toUpperCase(), width);
  // The official round's other scores, in pencil; this hole's own comes from the game, so the card never shows it before the ball drops.
  const scores = g.monthly?.official ? info.round.saved.scores : [];
  const marks = holes.map((h, i) => (i === cur ? null : markOr(scores[i], h.par, "") || null));
  const written = holed && !waiting;
  const total = holes.reduce((sum, _, i) => sum + (i === cur ? 0 : (scores[i] ?? 0)), written ? g.strokes : 0);
  const counted = written || marks.some(Boolean);
  let card: Line[];
  let shade: NonNullable<Page["shades"]>[number];
  let spot: Page["pen"];
  if (width >= 65) {
    // Nine columns across, as on a paper card.
    const col = (i: number) => 7 + i * 6;
    const cell = (s: string, i: number, ink: Ink): Piece => ({ at: col(i) + Math.floor((5 - s.length) / 2), text: s, ink });
    const row = (label: string, cells: Piece[], total = ""): Line => [{ at: 0, text: label, ink: "print" }, ...cells, ...(total ? [{ at: col(9) + 1, text: total, ink: "print" as const }] : [])];
    card = [
      row("HOLE", holes.map((h, i) => cell(String(h.n), i, "print")), "TOT"),
      ruled(width),
      row("PAR", holes.map((h, i) => cell(String(h.par), i, "print")), String(par)),
      ruled(width),
      row("YOU", marks.flatMap((s, i) => (i === cur ? [cell(you, cur, ink)] : s ? [cell(s, i, "pencil")] : [])), counted ? String(total) : ""),
    ];
    shade = { at: col(cur) + Math.min(0, Math.floor((5 - you.length) / 2)), line: head.length + 1, w: Math.max(5, you.length), h: card.length };
    spot = { at: col(cur) + Math.floor((5 - mark.length) / 2), line: head.length + 5 };
  } else {
    // A phone lists the holes down the page.
    card = [
      line("HOLE   PAR   YOU"),
      ...holes.map((h, i): Line => {
        const s = i === cur ? you : marks[i];
        return [{ at: 1, text: String(h.n), ink: "print" }, { at: 8, text: String(h.par), ink: "print" }, ...(s ? [{ at: 14, text: s, ink: i === cur ? ink : ("pencil" as const) }] : [])];
      }),
      [{ at: 0, text: "TOT", ink: "print" }, { at: 7, text: String(par), ink: "print" }, ...(counted ? [{ at: 14, text: String(total), ink: "print" as const }] : [])],
    ];
    shade = { at: 0, line: head.length + 2 + cur, w: Math.min(width, 18), h: 1 };
    spot = { at: 14, line: head.length + 2 + cur };
  }
  // Once an official hole's score is written, the first line under it plays on to the next hole, or after the ninth shows the round.
  const next = g.monthly?.official && written ? [{ act: "next" as const, text: m.hole.n === 9 ? "SEE YOUR ROUND" : `NEXT: HOLE ${m.hole.n + 1}, PAR ${holes[m.hole.n]!.par}` }] : [];
  const lines = [...head, ruled(width), ...card, ruled(width), [], ...wrap(waiting ? " " : `HOLE ${m.hole.n} OF 9: ${result}`, width).map((s) => line(s, "pencil"))];
  const say = `Scorecard. ${m.month.name}, ${when}, hole ${m.hole.n} of 9. Pars: ${holes.map((h) => h.par).join(", ")}; par ${par} in all.${counted ? ` Your round so far: ${total}.` : ""} This hole: ${result}`;
  return withExits({ name, lines, shades: [shade], pen: spot, say }, waiting ? [] : [...next, ...again, back]);
}

/** This month's course: the official round under its own heading, then every hole to practice, each with its par, length, type, official score and best practice score. */
function hubPage(info: ClipInfo, width: number, touch: boolean, sure: boolean): ClipPage {
  const { month, saved, lengths } = info.round;
  const yards = lengths();
  const holes = month.holes;
  const scores = holes.map((_, i) => saved.scores[i] ?? null);
  const bests = holes.map((_, i) => saved.best[i] ?? null);
  const started = roundStarted(saved);
  const next = saved.playing?.n ?? nextHole(saved);
  const total = scores.reduce<number>((sum, s) => sum + (s ?? 0), 0);
  const over = total - holes.reduce((sum, h, i) => sum + (scores[i] === null ? 0 : h.par), 0);
  const versus = over === 0 ? "even par" : `${Math.abs(over)} ${over > 0 ? "over" : "under"} par`;
  // Starting the round takes a second press, so a stray one never starts it; carrying on takes one.
  const round =
    next === null
      ? null
      : !started
        ? sure
          ? `${touch ? "TAP" : "PRESS"} AGAIN TO START YOUR ROUND`
          : "PLAY YOUR OFFICIAL ROUND"
        : saved.playing
          ? `CONTINUE YOUR ROUND: HOLE ${next}, STROKE ${saved.playing.strokes + 1}`
          : `CONTINUE YOUR ROUND AT HOLE ${next}`;
  // A phone leaves out the hole type.
  const typed = width >= 60;
  const you = typed ? width - 18 : 18;
  const best = you + 10;
  const p = (at: number, text: string, ink: Ink = "print"): Piece => ({ at, text, ink });
  const lines: Line[] = [...ends(month.name.toUpperCase(), dateWords(month.key).toUpperCase(), width), ruled(width)];
  const picks: number[] = [];
  const acts: NonNullable<ClipPage["acts"]> = [];
  // Each part has its own heading, so it is clear which line counts and which do not.
  lines.push(line(round ? "OFFICIAL ROUND: ONE TRY, NO RESTARTS" : `OFFICIAL ROUND: ${total}, ${versus.toUpperCase()}`, "green"));
  if (round) {
    picks.push(lines.length);
    acts.push({ act: "round", name: sentence(round) });
    lines.push(line(`${round}  >`));
  }
  lines.push([], line("PRACTICE: PICK ANY HOLE, NOT SCORED", "green"), [p(0, "HOLE"), p(6, "PAR"), p(11, "YARDS"), ...(typed ? [p(18, "TYPE")] : []), p(you, "OFFICIAL"), p(best, "BEST")], ruled(width));
  holes.forEach((h, i) => {
    const s = scores[i]!;
    const b = bests[i]!;
    picks.push(lines.length);
    acts.push({ act: { practice: h.n }, name: `Practice hole ${h.n}` });
    lines.push([
      p(0, String(h.n).padStart(2)),
      p(7, String(h.par)),
      p(11, String(yards[i]).padStart(5)),
      ...(typed ? [p(18, FEATURE_ODDS[h.feature].name)] : []),
      s === null ? p(you, "_", "rule") : p(you, scoreMark(s, h.par), "pencil"),
      b === null ? p(best, "-", "rule") : p(best, scoreMark(b, h.par), "pencil"),
      p(width - 1, ">"),
    ]);
  });
  const par = holes.reduce((sum, h) => sum + h.par, 0);
  const length = yards.reduce((sum, y) => sum + y, 0);
  lines.push(ruled(width), [p(0, "TOT"), p(6, String(par).padStart(3)), p(11, String(length).padStart(5)), ...(scores.some((s) => s !== null) ? [p(you, String(total), "pencil")] : [])], []);
  const note = "OFFICIAL is your score in the round; BEST is your best in practice. Leave the round any time and it waits where your ball lies.";
  lines.push(...wrap(note, width).map((s) => line(s, "note")));
  const each = holes.map((h, i) => `Hole ${h.n}, par ${h.par}, ${yards[i]} yards, ${FEATURE_ODDS[h.feature].name.toLowerCase()}${scores[i] === null ? "" : `, official ${scores[i]}`}${bests[i] === null ? "" : `, best in practice ${bests[i]}`}.`);
  const official = round ? `Official round: one try, no restarts. ${sentence(round)}` : `Official round: ${total}, ${versus}`;
  const say = `${HUB_PAGES[0]}. ${month.name}, ${dateWords(month.key)}. ${official}. Practice: pick any hole, not scored. ${each.join(" ")} ${note}`;
  return { name: HUB_PAGES[0], lines, picks, acts, say, keys: PICK_KEYS };
}

/** This hole: its type and what it is about, the course, the layout, the green, the sky, the wind and what the weather does to the ground. */
function holePage(g: Game, info: ClipInfo, width: number): Page {
  const name = CLIP_PAGES[1];
  const h = g.hole;
  if (g.mode === "range") return { name, lines: [line("THE DRIVING RANGE"), ruled(width), line(`Flat, ${h.length} yards long, with no wind.`)] };
  const type = FEATURE_ODDS[h.feature];
  const green = h.contour ? GREEN_NAMES[h.contour.shape] : null;
  const ground = groundWords(g);
  const lines = [
    ...ends(`PAR ${h.par}  .  ${h.length} YARDS`, info.month ? `HOLE ${info.month.hole.n} OF 9` : "", width),
    ruled(width),
    line(type.name.toUpperCase(), "green"),
    ...wrap(type.about, width).map((s) => line(s)),
    [],
    ...field("COURSE", courseWords(h.course), width),
    ...field("LAYOUT", sentence(h.style), width),
    ...field("GREEN", green ? `${green.name}. ${green.about}` : "Flat.", width),
    ...field("SKY", sentence(describeSky(h.sky)), width),
    ...field("WIND", sentence(windText(g, false).replace(/^WIND /, "")), width),
    ...(ground ? field("GROUND", sentence(ground.long), width) : []),
  ];
  return { name, lines };
}

/** The settings; over the menu there is no way back to the menu to offer. */
function settingsPage(info: ClipInfo, width: number, touch: boolean, onMenu: boolean): ClipPage {
  const now = slopeWords(info.slopes);
  const all = SLOPE_STEPS.map((step) => `${slopeWords(step) === now ? "(*)" : "( )"} ${slopeWords(step)}`).join("  ");
  const [sound, slopes, how, menu] = SETTING_PICKS.map((p) => p.name.toUpperCase());
  // A phone shows only the slope setting in use, wrapped under itself; each setting is picked by its first line, with a blank line under it for a finger.
  const soundRows = field(sound!, info.sound ? "[x] on" : "[ ] off", width, "pencil", 14);
  const slopeRows = field(slopes!, all.length <= width - 14 ? all : `(*) ${now}`, width, "pencil", 14);
  const links = soundRows.length + slopeRows.length + 2;
  const lines: Line[] = [
    ...soundRows,
    [],
    ...slopeRows,
    [],
    line(`${how}  >`),
    [],
    ...(onMenu ? [] : [line(`${menu}  >`), []]),
    ...wrap(touch ? "Tap a line to change it." : "Up and down pick a line; Enter or space changes it. V and G change the sound and the slopes during play too.", width).map((s) => line(s, "note")),
  ];
  return {
    name: CLIP_PAGES[SETTINGS_PAGE],
    lines,
    picks: [0, soundRows.length + 1, links, ...(onMenu ? [] : [links + 2])],
    acts: SETTING_PICKS.filter((p) => !onMenu || p.id !== "menu").map((p) => ({ act: p.id, name: p.name })),
    keys: { long: "UP, DOWN, ENTER: CHANGE A SETTING", short: "ARROWS: PAGES, SETTINGS" },
    say: `Settings. Sound: ${info.sound ? "on" : "off"}. Green slopes: ${now}. How to play.${onMenu ? "" : " Back to the menu."}`,
  };
}

function howPage(width: number, touch: boolean): Page {
  const rows: [string, string][] = [
    ["SWING", touch ? "Tap Swing, or the picture, three times: start, power, then accuracy." : "Space three times: start, power, then accuracy."],
    ["", "Stop the power at 4 for a full swing. Past 4 is an overswing."],
    ["", "Stop the accuracy on the | line for a pure strike. Early slices, late hooks."],
    ["AIM", touch ? "The arrow buttons aim and change the club." : "Left and right aim, with shift for big steps. Up and down change the club."],
    ["MAP", touch ? "Tap the corner map for the full map." : "M, or a tap on the corner map, opens the full map."],
    ["SLOPES", touch ? "The button beside the map shows the green's slopes as arrows, shading, both or neither." : "G shows the green's slopes as arrows, shading, both or neither."],
    ["STUCK", touch ? "In trees or on rock, tap DROP twice for an unplayable ball, for one stroke." : "In trees or on rock, press U twice for an unplayable ball, for one stroke."],
    ["CARD", touch ? "The clipboard button opens this clipboard. Swipe to turn its pages." : "C or Tab opens and closes this clipboard. Left and right turn its pages."],
  ];
  const lines = [...rows.flatMap(([k, v]) => field(k, v, width)), [], ...wrap("A new hole every day, the same for everyone. A new course of nine holes every month.", width).map((s) => line(s, "note"))];
  return { name: CLIP_PAGES[HOW_PAGE], lines };
}

const clipPages = (g: Game, info: ClipInfo, width: number, touch: boolean, pen: PencilState | null): ClipPage[] => [
  scorecardPage(g, info, width, pen),
  holePage(g, info, width),
  settingsPage(info, width, touch, false),
  howPage(width, touch),
];

const hubPages = (info: ClipInfo, width: number, touch: boolean, sure: boolean): ClipPage[] => [hubPage(info, width, touch, sure), settingsPage(info, width, touch, true), howPage(width, touch)];

const menuPages = (info: ClipInfo, width: number, touch: boolean): ClipPage[] => [settingsPage(info, width, touch, true), howPage(width, touch)];

/** The keys or taps the open clipboard takes, for the bottom row; once the ball is holed outside the official round, R plays again. */
function clipHint(page: ClipPage, cols: number, touch: boolean, again: boolean): string {
  if (touch && page.acts?.length) return firstFit(cols - 2, ["TAP A LINE WITH A > TO PICK IT, SWIPE TO TURN THE PAGE, TAP OUTSIDE TO CLOSE", "TAP A > LINE, SWIPE TO TURN, TAP OUTSIDE TO CLOSE"]);
  if (touch) return firstFit(cols - 2, ["SWIPE OR TAP A PAGE NAME TO TURN THE PAGE, TAP OUTSIDE THE BOARD TO CLOSE", "SWIPE TO TURN, TAP OUTSIDE TO CLOSE"]);
  const r = again ? "R: PLAY AGAIN   " : "";
  const keys = page.keys;
  return firstFit(cols - 2, [`C: CLOSE   ${r}LEFT, RIGHT: TURN THE PAGE${keys ? `   ${keys.long}` : ""}`, `C: CLOSE   ${r}${keys?.short ?? "ARROWS: PAGES"}`, ...(again ? ["C: CLOSE   R: PLAY AGAIN"] : [])]);
}

/** What a screen reader hears while the clipboard is open: the page, the picked line, and how to move around. */
function clipSpoken(pages: ClipPage[], clip: Clip, touch: boolean): string {
  const page = pages[clip.page]!;
  const acts = page.acts ?? [];
  const picked = acts[clip.pick] ? ` Picked: ${acts[clip.pick]!.name}.` : "";
  const keys = touch
    ? "Swipe left or up for the next page, and right or down to go back. Tap outside the board to close."
    : `Left and right arrows turn the pages${acts.length ? ", up and down pick a line, and Enter picks it" : ""}. Escape closes.`;
  return `Clipboard, page ${clip.page + 1} of ${pages.length}. ${pageWords(page)}${picked} ${keys}`;
}

/** What a point on the canvas hits on the clipboard as it was last drawn: a page name, a line to pick, the folded corner, or the board. */
function clipHit(at: ClipHits & { cellW: number; cellH: number }, px: number, py: number) {
  const x = Math.floor(px / at.cellW);
  const y = Math.floor(py / at.cellH);
  const inside = (b: Rect) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
  return { page: at.pages.find((p) => inside(p.box))?.page ?? null, pick: at.picks.find((p) => inside(p.box))?.pick ?? null, back: at.back.some(inside), board: inside(at.board) };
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

/** A box on the page, in pixels. */
type PxBox = { left: number; top: number; width: number; height: number };

function draw(ctx: CanvasRenderingContext2D, screen: Screen, frame: Grid, boxes: Rect[], fills: Fill[], buckets: Map<number, number[]>) {
  const { width, height, cellW, cellH, rows } = screen;
  const top = rows - hudRows(screen.cols);
  ctx.fillStyle = PAGE;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#020304";
  ctx.fillRect(0, top * cellH, width, height - top * cellH);
  ctx.fillStyle = MAP_BG;
  for (const box of boxes) ctx.fillRect(box.x * cellW, box.y * cellH, box.w * cellW, box.h * cellH);
  for (const f of fills) {
    ctx.fillStyle = f.color;
    ctx.fillRect(f.x * cellW, f.y * cellH, f.w * cellW, f.h * cellH);
  }
  drawCells(ctx, frame, cellW, cellH, buckets);
}

function startSeed(): string {
  return new URLSearchParams(window.location.search).get("seed") ?? todayKey();
}

/** A hole of a monthly course from the URL (`month=YYYY-MM&hole=1` to `9`, from the first month on), played as practice, or null for the day's hole. */
function startMonthHole(): MonthPick | null {
  const query = new URLSearchParams(window.location.search);
  const key = query.get("month") ?? "";
  const n = Number(query.get("hole"));
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(key) || key < FIRST_MONTH_KEY || !Number.isInteger(n) || n < 1 || n > 9) return null;
  const month = monthPlan(key);
  return { month, hole: month.holes[n - 1]!, official: false };
}

/** The plain page opens on the menu; a link to a seed, a month's hole, a course, a hole type or a practice mode goes straight to it. */
function startMenu(): boolean {
  const query = new URLSearchParams(window.location.search);
  return !["seed", "month", "mode", "terrain", "type"].some((k) => query.has(k));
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

/** A hole type picked in the panel to try out, from the URL (`type`); null is the day's own. */
function startFeature(): Feature | null {
  return FEATURES.find((f) => f === new URLSearchParams(window.location.search).get("type")) ?? null;
}

/** A green shape picked to try out, or flat, from the URL; null is the hole's own green. */
function startGreen(): GreenShape | "flat" | null {
  const asked = new URLSearchParams(window.location.search).get("green");
  return asked === "flat" ? "flat" : (GREEN_SHAPES.find((s) => s === asked) ?? null);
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
const nextSlopes = (looks: readonly PlayLook[]) => SLOPE_STEPS[(SLOPE_STEPS.findIndex((s) => s.join() === looks.join()) + 1) % SLOPE_STEPS.length];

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
  const [monthPick, setMonthPick] = React.useState(startMonthHole);
  const [menu, setMenu] = React.useState(startMenu);
  const thisMonth = React.useMemo(() => monthPlan(todayKey().slice(0, 7)), []);
  const [round, setRound] = React.useState(() => loadRound(thisMonth.key));
  /** The lengths of this month's holes, built the first time the hub needs them, since building nine holes takes a moment. */
  const lengths = React.useRef<readonly number[] | null>(null);
  const monthLengths = React.useCallback(() => (lengths.current ??= thisMonth.holes.map((h) => monthHole(thisMonth, h).length)), [thisMonth]);
  const [mode, setMode] = React.useState<Mode>(startMode);
  const [panelOpen, setPanelOpen] = React.useState(false);
  const [fullMap, setFullMap] = React.useState(false);
  /** Where the corner map and the full map are on screen, so a tap on the map can open or close it and the slopes button can sit beside it. */
  const [mapAt, setMapAt] = React.useState<{ corner: PxBox; full: PxBox } | null>(null);
  const [skyPick, setSkyPick] = React.useState<Partial<Conditions>>(startSky);
  // A monthly hole keeps the month's course and type, so a link's course and type picks only count without a month.
  const [coursePick, setCoursePick] = React.useState<Course | null>(() => (monthPick ? null : startCourse()));
  const [featurePick, setFeaturePick] = React.useState<Feature | null>(() => (monthPick ? null : startFeature()));
  const [soundOn, setSoundOn] = React.useState(true);
  const [green, setGreen] = React.useState<GreenShape | "flat" | null>(startGreen);
  const [slopes, setSlopes] = React.useState<readonly PlayLook[]>(startSlopes);
  const hole = React.useMemo(() => {
    if (mode === "range") return generateRange();
    const base = monthPick ? monthHole(monthPick.month, monthPick.hole) : generateHole(seed, { course: coursePick ?? undefined, feature: featurePick ?? undefined });
    const lit = Object.keys(skyPick).length ? withSky(base, { ...base.sky, ...skyPick }) : base;
    return green ? withGreen(lit, green === "flat" ? null : green) : lit;
  }, [mode, seed, monthPick, skyPick, coursePick, featurePick, green]);
  const game = React.useRef<Game | null>(null);
  const [clip, setClip] = React.useState<Clip | null>(null);
  /** Where the clipboard was last drawn, and the size of a cell, so a tap can find what it hit. */
  const clipAt = React.useRef<(ClipHits & { cellW: number; cellH: number; page: number; acts: NonNullable<ClipPage["acts"]> }) | null>(null);
  /** Where a press on the open clipboard started, so lifting it can tell a tap from a swipe. */
  const pressAt = React.useRef<{ x: number; y: number } | null>(null);
  /** What the intro and screen readers call the hole being played. */
  const title = monthPick ? `${monthPick.month.name}, hole ${monthPick.hole.n}` : "The hole of the day";
  const info: ClipInfo = {
    title,
    date: !monthPick && seed === todayKey() ? dateWords(seed) : null,
    month: monthPick,
    round: { month: thisMonth, saved: round, lengths: monthLengths },
    sound: soundOn,
    slopes,
  };
  const live = React.useRef({ fullMap, slopes, clip, info, round });
  /** Puts a monthly hole on record: the official round the moment each ball is struck or dropped, so leaving mid-hole, even mid-flight, resumes where it lies; practice only a best holed score. */
  const keepRound = React.useCallback((g: Game) => {
    const m = g.monthly;
    const saved = live.current.round;
    const record = !m ? saved : m.official ? playOn(saved, m.n, standing(g)) : g.phase === "holed" ? practiced(saved, m.n, g.strokes) : saved;
    if (!m || record === saved) return;
    live.current.round = record;
    saveRound(m.month, record);
    setRound(record);
  }, []);
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const statusRef = React.useRef<HTMLDivElement>(null);
  const toolsRef = React.useRef<HTMLDivElement>(null);
  const dropRef = React.useRef<HTMLButtonElement>(null);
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
    live.current = { fullMap, slopes, clip, info, round };
  });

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
    // Another time or weather keeps the round going; another course, opening or leaving the menu, or going between the official round and practice starts it again.
    const g = game.current;
    const monthly = monthPick && mode === "hole" && monthPick.month.key === thisMonth.key ? { month: thisMonth.key, n: monthPick.hole.n, official: monthPick.official } : null;
    const sameGround = g && g.hole.course.terrain === hole.course.terrain && g.hole.course.strength === hole.course.strength && g.hole.feature === hole.feature;
    const sameRound = g?.monthly?.n === monthly?.n && g?.monthly?.official === monthly?.official;
    if (g && sameGround && sameRound && g.mode === mode && g.hole.seed === hole.seed && (g.phase === "menu") === menu) g.hole = hole;
    else game.current = monthly?.official ? officialGame(hole, monthly, live.current.round.playing) : newGame(hole, mode, mode === "hole", menu, monthly);
  }, [hole, mode, menu, monthPick, thisMonth]);

  React.useEffect(() => {
    const query = new URLSearchParams({
      // The official round stays out of the address, so a reload goes back through the hub and never into practice on it.
      ...(monthPick ? !monthPick.official && { month: monthPick.month.key, hole: String(monthPick.hole.n) } : seed !== todayKey() && { seed }),
      ...(mode !== "hole" && { mode }),
      ...skyPick,
      ...(green && { green }),
      ...(slopes.join() !== PLAY_LOOKS.join() && { slopes: slopes.join(",") || "none" }),
      ...(!monthPick && coursePick && { terrain: coursePick.terrain, strength: String(coursePick.strength) }),
      ...(!monthPick && featurePick && { type: featurePick }),
    }).toString();
    window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname);
  }, [seed, monthPick, mode, skyPick, green, slopes, coursePick, featurePick]);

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
    // The pencil writing a holed score, for the game it belongs to.
    let writer: { g: Game; tl: Timeline; start: number; opened: boolean } | null = null;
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

    /** Draws the open clipboard over the frame, with its keys on the bottom row; returns its colors and the cell where the pencil writes. */
    const overClip = (f: Grid, scr: Screen, clip: Clip | null, pages: ClipPage[] | null, again: boolean): { fills: Fill[]; pen: { x: number; y: number } | null } => {
      clipAt.current = null;
      const page = clip && pages?.[clip.page];
      if (!clip || !pages || !page) return { fills: [], pen: null };
      const acts = page.acts ?? [];
      const drawn = drawClipboard(f, Math.ceil(HEADER_TAB / scr.cellH), scr.rows - hudRows(scr.cols), pages, clip.page, acts.length ? clip.pick : null);
      clipAt.current = { ...drawn.hits, cellW: scr.cellW, cellH: scr.cellH, page: clip.page, acts };
      f.ch.fill(SPACE, (scr.rows - 1) * scr.cols);
      text(f, 1, scr.rows - 1, clipHint(page, scr.cols, touch, again), HUD);
      return drawn;
    };

    let last = 0;
    let raf = requestAnimationFrame(function loop(now) {
      raf = requestAnimationFrame(loop);
      const g = game.current;
      const gliding = writer?.g === g && live.current.clip?.page === 0 && now > writer.start && now - writer.start < writer.tl.total;
      const fps = g?.phase === "power" || g?.phase === "accuracy" || gliding ? METER_FPS : MAX_FPS;
      if (!screen || !frame || !g || now - last < 1000 / fps - 2) return;
      last = now;
      const before = g.phase;
      tick(g, now);
      // The clock can swing a ball that runs out of accuracy, and a practice ball drops in the hole here.
      keepRound(g);
      const { fullMap: full, slopes: looks, clip, info } = live.current;
      // The map's tap area and the slopes button stay hidden until the first frame, out of the opening flyover, and under the clipboard.
      if (toolsRef.current) toolsRef.current.style.visibility = g.phase === "intro" || g.phase === "menu" || clip ? "hidden" : "visible";
      if (dropRef.current) dropRef.current.style.display = canDrop(g) && !full && !clip ? "" : "none";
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
      // The pencil's clock starts when the ball drops, so a scorecard opened early waits for it; the clipboard then opens on the scorecard.
      if (g.phase === "holed" && g.mode === "hole" && writer?.g !== g) writer = { g, tl: timeline(scoreMark(g.strokes, g.hole.par)), start: g.phaseAt + PENCIL_AFTER_MS + 250, opened: false };
      if (writer?.g === g && !writer.opened && now - g.phaseAt > PENCIL_AFTER_MS) {
        writer.opened = true;
        if (picks.current) playPick(picks.current, "ui", "click");
        setClip({ page: 0, pick: 0, set: "game" });
      }
      const pen = writer?.g === g ? pencilAt(writer.tl, now - writer.start) : null;
      const width = pageWidth(screen.cols);
      const pages = !clip ? null : clip.set === "hub" ? hubPages(info, width, touch, !!clip.sure) : clip.set === "menu" ? menuPages(info, width, touch) : clipPages(g, info, width, touch, pen);
      const said = clip && pages ? clipSpoken(pages, clip, touch) : spoken(g, putting ? read.words : null, now, touch, info.title);
      if (said && statusRef.current && statusRef.current.textContent !== said) statusRef.current.textContent = said;
      const { cols, rows } = screen;
      // A new time or weather keeps the seed but makes a new hole object, so the hole itself is part of what is cached.
      const key = `${cols}x${rows}|${g.ball.x},${g.ball.y}|${g.aim}|${g.club}|${looks.join()}`;
      if (built?.hole !== g.hole || built.key !== key) built = { hole: g.hole, key, view: renderView(g.hole, makeCamera(g.hole, g.ball, g.aim, g.club, cols, rows), 2, looks) };
      const box = mapBox(cols, rows, full);
      const mapMode = full ? fullMapMode(g.hole, g.ball, g.club) : "shot";
      const mapFrom = mapMode === "hole" ? g.hole.tee : g.ball;
      // The whole hole never moves; the green close-up moves with the ball; the corner map also follows the aim and the club.
      const follows = { hole: "", green: ballAt, shot: `${ballAt}|${g.aim}|${g.club}` }[mapMode];
      const mapKey = `${box.w}x${box.h}|${mapMode}|${follows}|${looks.join()}`;
      if (builtMap?.hole !== g.hole || builtMap.key !== mapKey) {
        const focus = mapFocus(g.hole, g.ball, mapMode, markPoints(g.hole, g.ball, g.aim, g.club));
        builtMap = { hole: g.hole, key: mapKey, map: renderMap(g.hole, box.w, box.h, mapFrom, focus, looks) };
      }

      const view = built.view;
      const flying = g.phase === "flight" || g.phase === "result" || g.phase === "holed";
      const upTo = g.phase === "flight" ? shotIndex(g, now) : (g.shot?.samples.length ?? 1) - 1;
      if (g.phase === "menu" || g.phase === "intro") {
        const at = introAt(g, now);
        const cam = g.phase === "menu" ? introCamera(g.hole, view.cam, 0, menuOrbit(g.hole, now - g.phaseAt)) : introCamera(g.hole, view.cam, at.t, at.orbit);
        composeView(renderView(g.hole, cam, 1), frame, now / 1000);
        drawFlag(frame, cam, g.hole, now / 1000);
        if (g.phase === "menu") drawLogo(frame, Math.max(1, Math.floor(rows * 0.08)), "A NEW HOLE EVERY DAY. A NEW COURSE EVERY MONTH.", GOOD, HUD);
        else writeHud(frame, g, now, touch, info.title);
        draw(ctx, screen, frame, [], overClip(frame, screen, clip, pages, false).fills, buckets);
        return;
      }
      const showAim = g.phase === "aim" || g.phase === "power" || g.phase === "accuracy";
      if (full) {
        frame.ch.fill(32);
      } else {
        composeView(view, frame, now / 1000);
        if (g.mode === "range") drawYardage(frame, view.cam, g.hole);
        if (showAim) drawAim(frame, view.cam, g.ball, g.aim, quarterCarries(g.hole, g.ball, g.club, g.aim));
        drawFlag(frame, view.cam, g.hole, now / 1000);
        drawGolfer(frame, view.cam, g.ball, GOLFERS[poseOf(g, now)]);
        if (flying && g.shot) drawBall(frame, view.cam, g.shot.samples, upTo, true, g.shot.tree);
        else drawBall(frame, view.cam, [{ ...g.ball, z: 0 }], 0, false);
      }
      composeMap(builtMap.map, frame, box.x, box.y, {
        hole: g.hole,
        ball: g.ball,
        aim: showAim ? g.aim : null,
        marks: quarterCarries(g.hole, g.ball, g.club, g.aim),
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
      // On the full map the dial turns with the map, whose top is the line from the tee or the ball to the pin.
      const dial = dialBox(screen.cellH);
      drawWindDial(frame, dial, g, full ? heading(mapFrom, g.hole.pin) : g.aim);
      writeHud(frame, g, now, touch, info.title);
      const onClip = overClip(frame, screen, clip, pages, g.phase === "holed" && !g.monthly?.official);
      draw(ctx, screen, frame, [box, ...(side && !putting ? [side] : []), dial], onClip.fills, buckets);
      if (pen && !pen.gone && onClip.pen) drawPencil(ctx, { x: onClip.pen.x + pen.at.x, y: onClip.pen.y + pen.at.y - 0.8 * pen.lift }, screen.cellW, screen.cellH);
    });
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [keepRound, touch]);

  const sound = React.useCallback((id: string, c: string) => picks.current && playPick(picks.current, id, c), []);
  const turning = React.useRef({ dir: 0, since: 0 });
  const aimBy = React.useCallback(
    (dir: 1 | -1, big: boolean, at: number, held: boolean) => {
      const g = game.current;
      if (g?.phase !== "aim") return;
      const t = turning.current;
      if (!held || t.dir !== dir) Object.assign(t, { dir, since: at });
      const speed = 1 + (TURN.fast - 1) * clamp((at - t.since - TURN.after) / TURN.ramp, 0, 1);
      const step = ((g.club === PUTTER ? 0.25 : 1) * (big ? 5 : 1) * speed * Math.PI) / 180;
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
    const next = nextSlopes(slopes);
    setSlopes(next);
    g.notice = `Slopes: ${slopeWords(next)}`;
    g.noticeUntil = performance.now() + NOTICE_MS;
    sound("ui", "click");
  }, [slopes, sound]);
  const newHole = React.useCallback(() => {
    setMenu(false);
    setMonthPick(null);
    setSeed(Math.random().toString(36).slice(2, 8));
  }, []);
  const goToday = React.useCallback(() => {
    setMenu(false);
    setMonthPick(null);
    setSeed(todayKey());
  }, []);
  const playToday = React.useCallback(() => {
    if (game.current) playFromMenu(game.current, performance.now());
    setMenu(false);
  }, []);
  /** Plays hole `n` of this month's course, in the official round or as practice, with the month's own course and sky. */
  const playMonth = React.useCallback(
    (n: number, official: boolean) => {
      setClip(null);
      setMenu(false);
      setMode("hole");
      setCoursePick(null);
      setFeaturePick(null);
      setGreen(null);
      setSkyPick({});
      setMonthPick({ month: thisMonth, hole: thisMonth.holes[n - 1]!, official });
    },
    [thisMonth],
  );
  const restart = React.useCallback(() => {
    const g = game.current;
    // The official round never starts a hole over.
    if (g?.monthly?.official) {
      g.notice = "No restarts in your official round";
      g.noticeUntil = performance.now() + NOTICE_MS;
      return;
    }
    setClip(null);
    setMenu(false);
    game.current = newGame(hole, mode, false, false, g?.monthly ?? null);
  }, [hole, mode]);
  const replayIntro = React.useCallback(() => {
    const g = game.current;
    if (g?.monthly?.official) return;
    setMenu(false);
    if (mode === "hole") game.current = newGame(hole, mode, true, false, g?.monthly ?? null);
    else setMode("hole");
  }, [hole, mode]);
  const backToMenu = React.useCallback(() => {
    setClip(null);
    setMonthPick(null);
    setCoursePick(null);
    setFeaturePick(null);
    setGreen(null);
    setSkyPick({});
    setSeed(todayKey());
    setMode("hole");
    setMenu(true);
  }, []);
  /** Opens this month's course on the clipboard over the menu. */
  const openHub = React.useCallback(() => {
    backToMenu();
    setClip({ page: 0, pick: -1, set: "hub" });
  }, [backToMenu]);
  /** After an official hole: the round's next hole, or once all nine are holed, the month's course with the round's score. */
  const playNext = React.useCallback(() => {
    const n = nextHole(live.current.round);
    if (n === null) openHub();
    else playMonth(n, true);
  }, [openHub, playMonth]);
  // The clipboard opens between swings, never during one, so it never cuts a swing short; on the menu it opens the menu's own pages, on Settings when the page asked for is not one of them.
  const openClip = React.useCallback(
    (name: (typeof CLIP_PAGES)[number]) => {
      const g = game.current;
      if (!g || g.phase === "intro" || g.phase === "power" || g.phase === "accuracy") return;
      sound("ui", "click");
      const set = menu ? "menu" : "game";
      setClip({ page: Math.max(0, PAGE_SETS[set].indexOf(name)), pick: -1, set });
    },
    [menu, sound],
  );
  const closeClip = React.useCallback(() => {
    sound("ui", "click");
    setClip(null);
  }, [sound]);
  const turnTo = React.useCallback(
    (page: number) => {
      if (!clip || page < 0 || page >= PAGE_SETS[clip.set].length || page === clip.page) return;
      sound("ui", "click");
      setClip({ page, pick: -1, set: clip.set });
    },
    [clip, sound],
  );
  const pickBy = React.useCallback(
    (dir: 1 | -1) => {
      const count = clipAt.current?.acts.length ?? 0;
      if (!clip || !count) return;
      const pick = clamp(clip.pick + dir, 0, count - 1);
      if (pick === clip.pick) return;
      sound("aim", "step");
      // Moving off the official round's line takes back its first press.
      setClip({ page: clip.page, pick, set: clip.set });
    },
    [clip, sound],
  );
  /** Acts on a picked line of the page on top, as it was last drawn. */
  const choose = React.useCallback(
    (pick: number) => {
      const at = clipAt.current;
      const act = clip && at?.page === clip.page ? at.acts[pick]?.act : undefined;
      if (!clip || act === undefined) return;
      sound("ui", "click");
      if (typeof act === "object") playMonth(act.practice, false);
      else if (act === "next") playNext();
      else if (act === "again") restart();
      else if (act === "hub") openHub();
      else if (act === "round") {
        const saved = live.current.round;
        const n = saved.playing?.n ?? nextHole(saved);
        if (n !== null && (clip.sure || roundStarted(saved))) playMonth(n, true);
        else setClip({ ...clip, pick, sure: true });
      } else {
        if (act === "sound") setSoundOn((v) => !v);
        if (act === "slopes") setSlopes(nextSlopes(slopes));
        if (act === "how") setClip({ page: PAGE_SETS[clip.set].indexOf(CLIP_PAGES[HOW_PAGE]), pick: -1, set: clip.set });
        else if (act === "menu") backToMenu();
        else setClip({ ...clip, pick });
      }
    },
    [backToMenu, clip, openHub, playMonth, playNext, restart, slopes, sound],
  );
  /** A press on the open clipboard: a swipe left or up turns to the next page and right or down goes back; a tap acts on what it hits, or closes outside the board. */
  const pressClip = React.useCallback(
    (from: { x: number; y: number }, to: { x: number; y: number }) => {
      const at = clipAt.current;
      if (!clip || !at) return;
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) >= SWIPE) return turnTo(clip.page + ((Math.abs(dx) > Math.abs(dy) ? dx : dy) < 0 ? 1 : -1));
      const hit = clipHit(at, from.x, from.y);
      if (hit.page !== null) turnTo(hit.page);
      else if (hit.pick !== null) choose(hit.pick);
      else if (hit.back) turnTo(clip.page - 1);
      else if (!hit.board) closeClip();
    },
    [choose, clip, closeClip, turnTo],
  );
  /** A mouse over the open clipboard picks the line under it, and shows a hand over anything a click acts on. */
  const hoverClip = React.useCallback(
    (px: number, py: number, mouse: boolean, el: HTMLElement) => {
      const at = clipAt.current;
      const hit = clip && at && mouse ? clipHit(at, px, py) : null;
      el.style.cursor = hit && (hit.pick !== null || hit.page !== null || hit.back) ? "pointer" : "";
      if (clip && hit && hit.pick !== null && hit.pick !== clip.pick) setClip({ page: clip.page, pick: hit.pick, set: clip.set });
    },
    [clip],
  );
  // The event's own time stamp, so a busy frame on a big screen never makes a press count late.
  const swingNow = React.useCallback(
    (at: number) => {
      const g = game.current;
      if (!g) return;
      // A holed official hole plays on to the next once the pencil has had its moment.
      if (g.phase === "holed" && g.monthly?.official) return void (at - g.phaseAt > PENCIL_AFTER_MS && playNext());
      const before = g.phase;
      press(g, at);
      keepRound(g);
      if (picks.current) hear(g, before, at, picks.current, ears.current);
    },
    [keepRound, playNext],
  );

  const dropNow = React.useCallback((at: number, tap: boolean) => {
    const g = game.current;
    if (!g || !canDrop(g)) return;
    const drop = dropFor(g);
    if (!drop) {
      // No clear spot within the rule, so a penalty would leave the ball as stuck as it is.
      g.notice = "No clear drop here, play it out";
      g.noticeUntil = at + 2 * NOTICE_MS;
      g.dropUntil = 0;
    } else if (at < g.dropUntil) {
      dropUnplayable(g, drop, at);
      keepRound(g);
    } else {
      g.notice = `${tap ? "Tap" : "Press U"} again to declare it unplayable, plus one stroke`;
      g.noticeUntil = g.dropUntil = at + 2 * NOTICE_MS;
    }
    sound("ui", "click");
  }, [keepRound, sound]);

  React.useEffect(() => {
    const left = (e: KeyboardEvent) => aimBy(-1, e.shiftKey, e.timeStamp, e.repeat);
    const right = (e: KeyboardEvent) => aimBy(1, e.shiftKey, e.timeStamp, e.repeat);
    const longer = () => clubBy(-1);
    const shorter = () => clubBy(1);
    const actions: Record<string, (e: KeyboardEvent) => void> = {
      " ": (e) => swingNow(e.timeStamp),
      Enter: (e) => swingNow(e.timeStamp),
      // W, A, S and D work as the arrows; shift gives A and D their big steps.
      ArrowLeft: left,
      a: left,
      A: left,
      ArrowRight: right,
      d: right,
      D: right,
      ArrowUp: longer,
      w: longer,
      W: longer,
      ArrowDown: shorter,
      s: shorter,
      S: shorter,
      m: toggleMap,
      g: stepSlopes,
      v: () => setSoundOn((v) => !v),
      n: newHole,
      t: goToday,
      r: restart,
      h: () => setPanelOpen((v) => !v),
      i: replayIntro,
      u: (e) => dropNow(e.timeStamp, false),
      c: () => openClip("Scorecard"),
      C: () => openClip("Scorecard"),
      Tab: () => openClip("Scorecard"),
    };
    // While the clipboard is open, the arrows turn its pages and pick settings, and nothing reaches the swing.
    const back = () => clip && turnTo(clip.page - 1);
    const next = () => clip && turnTo(clip.page + 1);
    const choosePicked = () => clip && choose(clip.pick);
    const clipKeys: Record<string, (e: KeyboardEvent) => void> = {
      ArrowLeft: back,
      a: back,
      A: back,
      ArrowRight: next,
      d: next,
      D: next,
      ArrowUp: () => pickBy(-1),
      w: () => pickBy(-1),
      W: () => pickBy(-1),
      ArrowDown: () => pickBy(1),
      s: () => pickBy(1),
      S: () => pickBy(1),
      " ": choosePicked,
      Enter: choosePicked,
      Escape: closeClip,
      c: closeClip,
      C: closeClip,
      Tab: closeClip,
      v: () => setSoundOn((v) => !v),
      // R plays again from the scorecard once the ball drops, and closes it; a new hole or today's closes it first.
      r: restart,
      n: () => {
        setClip(null);
        newHole();
      },
      t: () => {
        setClip(null);
        goToday();
      },
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      // Keys act only from the page itself, so menus, dropdowns and other controls keep their own keys.
      if (e.target instanceof Element && e.target !== document.body) return;
      const action = (clip ? clipKeys : actions)[e.key];
      if (!action) return;
      e.preventDefault();
      // A held key repeats, so the swing, the unplayable ball, the clipboard and a new round each need a fresh press.
      if (e.repeat && [" ", "Enter", "u", "c", "C", "Tab", "Escape", "r", "n", "t", "i"].includes(e.key)) return;
      action(e);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [aimBy, choose, clip, closeClip, clubBy, dropNow, goToday, newHole, openClip, pickBy, restart, replayIntro, stepSlopes, swingNow, toggleMap, turnTo]);

  const repeat = React.useRef<number | null>(null);
  const hold = (act: (held: boolean) => void) => ({
    onPointerDown: () => {
      act(false);
      const start = performance.now();
      repeat.current = window.setInterval(() => performance.now() - start > 300 && act(true), 50);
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
          aria-label="A hole of golf drawn in text characters, seen from behind the golfer. Press space three times to swing: start, power, then accuracy. Left and right arrows aim; up and down arrows change club. C opens the clipboard: the scorecard, this hole, settings and how to play."
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            if (!clip) return swingNow(e.timeStamp);
            e.currentTarget.setPointerCapture(e.pointerId);
            pressAt.current = { x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY };
          }}
          onPointerMove={(e) => hoverClip(e.nativeEvent.offsetX, e.nativeEvent.offsetY, e.pointerType === "mouse", e.currentTarget)}
          onPointerUp={(e) => {
            const from = pressAt.current;
            pressAt.current = null;
            if (from) pressClip(from, { x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY });
          }}
          onPointerCancel={() => {
            pressAt.current = null;
          }}
          style={{ display: "block", width: "100%", height: "100%", touchAction: "none" }}
        />
        <Box ref={statusRef} aria-live="polite" sx={visuallyHidden} />
        {menu && !clip ? (
          <>
            <MainMenu today={hole} month={thisMonth} played={round.scores.filter((s) => s !== null).length} onToday={playToday} onMonthly={openHub} />
            <Stack direction="row" spacing={1} sx={{ position: "absolute", right: 8, top: HEADER_TAB }}>
              <IconButton aria-label="How to play" onClick={() => openClip("How to play")} sx={{ color: INK, bgcolor: "rgba(5,8,11,0.6)" }}>
                <HelpOutlineIcon fontSize="small" />
              </IconButton>
              <IconButton aria-label="Settings" onClick={() => openClip("Settings")} sx={{ color: INK, bgcolor: "rgba(5,8,11,0.6)" }}>
                <SettingsOutlinedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </>
        ) : null}
        {mapAt ? (
          <Box ref={toolsRef} sx={{ position: "absolute", inset: 0, pointerEvents: "none", visibility: "hidden" }}>
            <IconButton
              aria-label="Open the clipboard: scorecard, this hole, settings and how to play"
              {...keepFocus}
              onClick={() => openClip("Scorecard")}
              sx={{ position: "absolute", left: 50, top: HEADER_TAB, color: MUTED, bgcolor: "rgba(5,8,11,0.6)", pointerEvents: "auto" }}
            >
              <AssignmentOutlinedIcon fontSize="small" />
            </IconButton>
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
            {touch ? (
              <Button
                ref={dropRef}
                aria-label="Drop: declare the ball unplayable, plus one stroke"
                {...keepFocus}
                onClick={(e) => dropNow(e.timeStamp, true)}
                style={{ display: "none" }}
                sx={{
                  ...controlSx,
                  position: "absolute",
                  // Beside the corner map, under the slopes button when the hole has one.
                  left: mapAt.corner.left - 54,
                  top: mapAt.corner.top + (hole.contour ? 46 : 0),
                  width: 48,
                  minWidth: 0,
                  px: 0,
                  fontSize: 12,
                  pointerEvents: "auto",
                  bgcolor: "rgba(5,8,11,0.75)",
                  "&:hover": { bgcolor: "rgba(5,8,11,0.9)" },
                }}
              >
                DROP
              </Button>
            ) : null}
          </Box>
        ) : null}
        {/* The mockup panel steps aside while the clipboard is open, so it never covers the board or changes the game behind it. */}
        {clip ? null : (
          <IconButton
            aria-label="Mockup settings"
            onClick={() => setPanelOpen((v) => !v)}
            sx={{ position: "absolute", left: 6, top: HEADER_TAB, color: MUTED, bgcolor: "rgba(5,8,11,0.6)" }}
          >
            <TuneIcon fontSize="small" />
          </IconButton>
        )}
        {panelOpen && !clip ? (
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
                  : `${monthPick ? title : `Hole ${seed}`}: par ${hole.par}, ${hole.length} yd, ${hole.style.toLowerCase()}; ${describeSky(hole.sky).toLowerCase()}`}
              </Typography>
              {mode !== "range" ? (
                <>
                  <Choices label="Time of day" items={labelled(TIMES)} value={hole.sky.time} onPick={(time) => setSkyPick((p) => ({ ...p, time }))} />
                  <Choices label="Weather" items={labelled(WEATHERS)} value={hole.sky.weather} onPick={(weather) => setSkyPick((p) => ({ ...p, weather }))} />
                  {Object.keys(skyPick).length ? (
                    <Button size="small" variant="text" onClick={() => setSkyPick({})} sx={{ color: ACCENT, alignSelf: "flex-start" }}>
                      {monthPick ? "Back to the hole's own sky" : "Back to the day's own sky"}
                    </Button>
                  ) : null}
                  {monthPick ? (
                    <Typography variant="caption" sx={{ fontFamily: FONT_STACK, color: MUTED }}>
                      {monthPick.month.name}, hole {monthPick.hole.n}: the month sets this hole&apos;s course and type. New hole or Today leaves the month.
                    </Typography>
                  ) : (
                    <>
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
                        label={hole.course.terrain === "mountains" ? "Hills" : "Fairway"}
                        items={strengthChoices(hole.course.terrain)}
                        value={String(hole.course.strength)}
                        onPick={(v) => setCoursePick({ ...hole.course, strength: Number(v) })}
                      />
                      <Typography variant="caption" sx={{ fontFamily: FONT_STACK }}>
                        Hole type: {FEATURE_ODDS[hole.feature].about}
                      </Typography>
                      <Choices
                        label="Hole type"
                        items={FEATURES.filter((f) => featureFits(f, hole.course)).map((f) => ({ value: f, label: FEATURE_ODDS[f].name }))}
                        value={hole.feature}
                        onPick={setFeaturePick}
                      />
                    </>
                  )}
                  {coursePick || featurePick || green ? (
                    <Button
                      size="small"
                      variant="text"
                      onClick={() => {
                        setCoursePick(null);
                        setFeaturePick(null);
                        setGreen(null);
                      }}
                      sx={{ color: ACCENT, alignSelf: "flex-start" }}
                    >
                      {monthPick ? "Back to the hole's own green" : "Back to the day's own hole"}
                    </Button>
                  ) : null}
                  <Typography variant="caption" sx={{ fontFamily: FONT_STACK }}>
                    Green slopes
                  </Typography>
                  <Choices
                    label="Green slopes"
                    items={[{ value: "flat", label: "Flat" }, ...GREEN_SHAPES.map((s) => ({ value: s, label: GREEN_NAMES[s].name }))]}
                    value={hole.contour?.shape ?? "flat"}
                    onPick={setGreen}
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
                <Button size="small" variant="outlined" onClick={goToday} sx={{ color: ACCENT, borderColor: LINE }}>
                  Today
                </Button>
                <Button size="small" variant="outlined" onClick={replayIntro} sx={{ color: ACCENT, borderColor: LINE }}>
                  Play intro
                </Button>
              </Stack>
              <Typography variant="caption" sx={{ fontFamily: FONT_STACK, color: MUTED }}>
                Keys: space or tap three times (start, power, accuracy), left and right aim (shift for big steps), up and down club, m or a tap on the map for the full map, g green slopes, u twice for an unplayable ball, c or Tab the clipboard, v sound,
                r restart, n new hole, t today, i intro, h this panel. Sound starts with your first key or tap.
              </Typography>
            </Stack>
          </Paper>
        ) : null}
      </Box>
      {/* Hidden rather than removed on the menu, so the play area keeps its size and the flyover never jumps. */}
      <Stack direction="row" spacing={1} sx={{ p: 1, justifyContent: "center", borderTop: "1px solid #1a2030", visibility: menu || clip ? "hidden" : "visible" }}>
        <Button aria-label="Aim left" {...keepFocus} {...hold((held) => aimBy(-1, false, performance.now(), held))} {...onKeys((e) => aimBy(-1, false, e.timeStamp, e.repeat))} sx={controlSx}>
          <ChevronLeftIcon />
        </Button>
        <Button aria-label="Aim right" {...keepFocus} {...hold((held) => aimBy(1, false, performance.now(), held))} {...onKeys((e) => aimBy(1, false, e.timeStamp, e.repeat))} sx={controlSx}>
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
