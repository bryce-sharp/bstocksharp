"use client";

import * as React from "react";
import Link from "@/components/shared/AppLink";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { makeRng } from "@/components/games/daily";
import { FONT_STACK, drawCells } from "@/components/misc/winter/canvas";
import { Grid, type Rgb } from "@/components/misc/winter/paint";
import { GREEN_NAMES, GREEN_SHAPES, Surface, dist, generateHole, heading, practiceSpot, surfaceAt, toward, withGreen, withSky, type GreenShape, type Hole, type Point } from "./course";
import { GOLFERS } from "./golfers";
import { PUTTER, SAMPLE_HZ, plannedCarry, puttLine, quarterCarries, readGreen, readWords, shotReach, strike, type Ball, type Shot } from "./shot";
import { TIMES, type TimeOfDay } from "./sky";
import { ACCENT, Choices, INK, LINE, MUTED, PAGE } from "./ui";
import {
  CLOSE_PUTT_PAST,
  DEFAULT_VIEW,
  PLAY_LOOKS,
  SLOPE_LOOKS,
  composeMap,
  composeView,
  drawAim,
  drawBall,
  drawFlag,
  drawFlow,
  drawGolfer,
  drawPuttLine,
  flowDots,
  makeCamera,
  mapFocus,
  markPoints,
  puttLineStart,
  renderMap,
  renderView,
  text,
  viewFor,
  type MapView,
  type SlopeLook,
  type View,
} from "./view";

const panelSx = { p: 2, bgcolor: "rgba(10,12,18,0.94)", color: INK, border: `1px solid ${LINE}`, fontFamily: FONT_STACK } as const;
const smallText = { fontFamily: FONT_STACK, color: MUTED, fontSize: 13 } as const;
const HUD: Rgb = [0.85, 0.9, 0.95];
const CELL_H = 11;
const FPS = 24;
/** How long a rolled putt stays at rest before the panels go back to aiming. */
const REST_MS = 1500;

/** The lab's panels: no help, each look on its own, then the pair the game offers. */
const PANELS: { name: string; about: string; looks: readonly SlopeLook[] }[] = [
  { name: "No help", about: "The slopes show only in how the ball rolls.", looks: [] },
  ...SLOPE_LOOKS.map((l) => ({ name: l.name, about: l.about, looks: [l.id] })),
  { name: "Arrows and shading", about: "Both at once, as the mockup starts. A player can turn each one off.", looks: PLAY_LOOKS },
];
/** True when the game can show these looks, so the panel can link to it. */
const playable = (looks: readonly SlopeLook[]) => looks.every((l) => PLAY_LOOKS.some((p) => p === l));

/** A putt of 15 to 45 feet on the green, the same for every shape, since the shapes share one green and pin. */
function puttSpot(hole: Hole, seed: string): Ball {
  const rng = makeRng(seed);
  for (let k = 0; k < 300; k++) {
    const d = toward(rng.next() * Math.PI * 2);
    const yards = 5 + rng.next() * 10;
    const p = { x: hole.pin.x + d.x * yards, y: hole.pin.y + d.y * yards };
    if (surfaceAt(hole, p.x, p.y) === Surface.Green) return { ...p, lie: Surface.Green };
  }
  const p = practiceSpot(hole, "putt", () => rng.next());
  return { ...p, lie: surfaceAt(hole, p.x, p.y) };
}

/** A pure putt straight at the pin, struck to roll a foot past it on a flat green, so it shows the break. */
function straightPutt(hole: Hole, ball: Ball): Shot {
  const power = (dist(ball, hole.pin) + 1 / 3) / plannedCarry(hole, ball, PUTTER, 1);
  return strike(hole, ball, heading(ball, hole.pin), PUTTER, power, 0);
}

type Scene = { hole: Hole; ball: Ball; aim: number; words: string; close: boolean };
type Built = { scene: Scene; key: string; frame: Grid; view: View; map: MapView; box: { x: number; y: number; w: number; h: number }; line: Point[] };
type Cache = { built: Built | null; buckets: Map<number, number[]> };

/** Draws one panel: the putt from behind the golfer with a map in the corner, showing the slopes one way. */
function paint(canvas: HTMLCanvasElement, looks: readonly SlopeLook[], scene: Scene, roll: { shot: Shot; at: number } | null, now: number, cache: Cache) {
  const ctx = canvas.getContext("2d");
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!ctx || !width || !height) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.font = `600 ${CELL_H}px ${FONT_STACK}`;
  ctx.textBaseline = "top";
  const cellW = ctx.measureText("M").width;
  const cols = Math.floor(width / cellW);
  const rows = Math.floor(height / CELL_H);
  const { hole, ball, aim } = scene;
  const key = `${cols}x${rows}`;
  if (cache.built?.scene !== scene || cache.built.key !== key) {
    const cam = viewFor(DEFAULT_VIEW, hole, ball, PUTTER);
    const view = renderView(hole, makeCamera(hole, ball, aim, shotReach(hole, ball, PUTTER), cols, rows, cam, scene.close ? CLOSE_PUTT_PAST : undefined), 2, looks);
    const w = Math.round(cols * 0.3);
    const box = { w, h: Math.round(rows * 0.5), x: cols - w - 1, y: 1 };
    const map = renderMap(hole, box.w, box.h, ball, mapFocus(hole, ball, false, markPoints(hole, ball, aim, PUTTER)), looks);
    const line = looks.includes("read") ? puttLineStart(puttLine(hole, ball, aim)) : [];
    cache.built = { scene, key, frame: new Grid(cols, rows), view, map, box, line };
  }
  const { frame, view, map, box, line } = cache.built;
  const time = now / 1000;
  const upTo = roll ? Math.min(Math.floor(((now - roll.at) / 1000) * SAMPLE_HZ), roll.shot.samples.length - 1) : 0;
  const dots = looks.includes("flow") ? flowDots(hole, time) : [];
  composeView(view, frame, time);
  drawFlow(frame, view, dots);
  if (!roll) {
    drawPuttLine(frame, view.cam, line);
    drawAim(frame, view.cam, ball, aim, quarterCarries(hole, ball, PUTTER));
  }
  drawFlag(frame, view.cam, hole, time);
  drawGolfer(frame, view.cam, ball, GOLFERS.address);
  if (roll) drawBall(frame, view.cam, roll.shot.samples, upTo, true);
  else drawBall(frame, view.cam, [{ ...ball, z: 0 }], 0, false);
  composeMap(map, frame, box.x, box.y, {
    hole,
    ball,
    aim: roll ? null : aim,
    marks: quarterCarries(hole, ball, PUTTER),
    samples: roll?.shot.samples ?? null,
    upTo,
    history: [],
    flow: dots,
    line: roll ? [] : line,
  });
  if (looks.includes("read")) {
    frame.ch.fill(32, (rows - 1) * cols);
    text(frame, 1, rows - 1, scene.words.slice(0, cols - 2), HUD);
  }
  ctx.fillStyle = PAGE;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#06100a";
  ctx.fillRect(box.x * cellW, box.y * CELL_H, box.w * cellW, box.h * CELL_H);
  drawCells(ctx, frame, cellW, CELL_H, cache.buckets);
}

/** Every way to show a green's slopes, side by side on the same putt, for any green shape and time of day. */
export default function SlopeLab() {
  const [shape, setShape] = React.useState<GreenShape>("tilted");
  const [time, setTime] = React.useState<TimeOfDay>("midday");
  const [greenNo, setGreenNo] = React.useState(1);
  const [puttNo, setPuttNo] = React.useState(1);
  const [close, setClose] = React.useState(false);
  const canvases = React.useRef<(HTMLCanvasElement | null)[]>([]);
  const roll = React.useRef<{ shot: Shot; at: number } | null>(null);

  const scene = React.useMemo<Scene>(() => {
    const hole = withGreen(withSky(generateHole(`slope-lab-${greenNo}`), { time, weather: "clear" }), shape);
    const ball = puttSpot(hole, `slope-lab-putt:${greenNo}:${puttNo}`);
    return { hole, ball, aim: heading(ball, hole.pin), words: readWords(readGreen(hole, ball)), close };
  }, [shape, time, greenNo, puttNo, close]);
  const live = React.useRef(scene);

  React.useEffect(() => {
    live.current = scene;
    roll.current = null;
  }, [scene]);

  React.useEffect(() => {
    const caches: Cache[] = PANELS.map(() => ({ built: null, buckets: new Map() }));
    let last = 0;
    let raf = requestAnimationFrame(function loop(now) {
      raf = requestAnimationFrame(loop);
      if (now - last < 1000 / FPS) return;
      last = now;
      const r = roll.current;
      if (r && now - r.at > (r.shot.samples.length / SAMPLE_HZ) * 1000 + REST_MS) roll.current = null;
      PANELS.forEach((panel, i) => {
        const canvas = canvases.current[i];
        if (canvas) paint(canvas, panel.looks, live.current, roll.current, now, caches[i]);
      });
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  const rollPutt = () => {
    roll.current = { shot: straightPutt(scene.hole, scene.ball), at: performance.now() };
  };
  const feet = Math.round(dist(scene.ball, scene.hole.pin) * 3);

  return (
    <Box sx={{ minHeight: "100dvh", bgcolor: PAGE, color: INK, px: { xs: 1.5, md: 3 }, py: { xs: 2, md: 4 } }}>
      <Stack spacing={3} sx={{ maxWidth: 1400, mx: "auto" }}>
        <Paper elevation={0} sx={panelSx}>
          <Typography variant="h4" component="h1" sx={{ fontFamily: FONT_STACK, color: ACCENT }}>
            fairway.exe slope lab
          </Typography>
          <Typography sx={{ ...smallText, mt: 1, maxWidth: 820 }}>
            The same putt, with the green&apos;s slopes shown several ways. Pick a green shape, then roll a putt straight at the pin to see how far it breaks.
            The panels the game offers have a button to try them in the mockup, on the putting green.
          </Typography>
          <Stack spacing={1.5} sx={{ mt: 2 }}>
            <Choices label="Green shape" items={GREEN_SHAPES.map((s) => ({ value: s, label: GREEN_NAMES[s].name }))} value={shape} onPick={setShape} />
            <Typography sx={smallText}>
              {GREEN_NAMES[shape].about} This putt is {feet} ft. Straight at the pin: {scene.words.toLowerCase()}.
            </Typography>
            <Choices label="Time of day" items={TIMES.map((t) => ({ value: t, label: t[0].toUpperCase() + t.slice(1) }))} value={time} onPick={setTime} />
            <Choices
              label="Putting camera"
              items={[
                { value: "mockup", label: "Camera like the mockup" },
                { value: "close", label: "Closer to the green" },
              ]}
              value={close ? "close" : "mockup"}
              onPick={(v) => setClose(v === "close")}
            />
            <Stack direction="row" sx={{ gap: 1.5, flexWrap: "wrap" }}>
              <Button variant="contained" onClick={rollPutt} sx={{ bgcolor: ACCENT, color: PAGE, "&:hover": { bgcolor: ACCENT } }}>
                Roll a putt at the pin
              </Button>
              <Button variant="outlined" onClick={() => setPuttNo((n) => n + 1)} sx={{ color: ACCENT, borderColor: LINE }}>
                New putt
              </Button>
              <Button variant="outlined" onClick={() => setGreenNo((n) => n + 1)} sx={{ color: ACCENT, borderColor: LINE }}>
                New green
              </Button>
            </Stack>
          </Stack>
        </Paper>

        <Box sx={{ display: "grid", gap: 3, gridTemplateColumns: { xs: "1fr", xl: "repeat(2, 1fr)" } }}>
          {PANELS.map((panel, i) => (
            <Paper key={panel.name} elevation={0} component="section" aria-label={panel.name} sx={panelSx}>
              <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "flex-start", gap: 2, mb: 1 }}>
                <Box>
                  <Typography variant="h6" component="h2" sx={{ fontFamily: FONT_STACK }}>
                    {panel.name}
                  </Typography>
                  <Typography sx={smallText}>{panel.about}</Typography>
                </Box>
                {playable(panel.looks) ? (
                  <Button
                    size="small"
                    variant="outlined"
                    component={Link}
                    href={`/games/fairway?mode=putt&green=${shape}&slopes=${panel.looks.join(",") || "none"}${close ? "&putts=close" : ""}`}
                    sx={{ color: ACCENT, borderColor: LINE, flexShrink: 0 }}
                  >
                    Putt with this
                  </Button>
                ) : null}
              </Stack>
              <canvas
                ref={(el) => {
                  canvases.current[i] = el;
                }}
                role="img"
                aria-label={`The putt with the slopes shown as ${panel.name.toLowerCase()}.`}
                style={{ display: "block", width: "100%", height: 560 }}
              />
            </Paper>
          ))}
        </Box>
      </Stack>
    </Box>
  );
}
