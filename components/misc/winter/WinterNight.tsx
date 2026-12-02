"use client";

import * as React from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Slider from "@mui/material/Slider";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import CloseIcon from "@mui/icons-material/Close";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import TuneIcon from "@mui/icons-material/Tune";
import { useFloatingHeader } from "@/components/shared/SlidingHeader";
import {
  DEFAULT_SETTINGS,
  NONE,
  PART_SPEED_LIMITS,
  SCENES,
  SETTING_LIMITS,
  WinterScene,
  isSceneKind,
  partName,
  sceneDef,
  settingsFor,
  travelerFigure,
  type NumericSetting,
  type Part,
  type SceneDef,
  type SceneKind,
  type WinterSettings,
} from "./scene";
import { COMPANIONS, COMPANION_KINDS, TRAVELERS, TRAVELER_KINDS, type CompanionKind, type FigureKind } from "./figures";

const FONT_STACK = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
const MAX_FPS = 30;
const KEY_STEPS: Record<NumericSetting, number> = { speed: 0.25, wind: 0.4, snow: 0.2, fire: 0.2 };
const DIGITS: Record<NumericSetting, number> = { speed: 2, wind: 1, snow: 1, fire: 1 };
const CHARS = Array.from({ length: 128 }, (_, i) => String.fromCharCode(i));
const ACCENT = "#f0a050";

const motionQuery = "(prefers-reduced-motion: reduce)";
function subscribeMotion(onChange: () => void) {
  const query = window.matchMedia(motionQuery);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
const prefersStill = () => window.matchMedia(motionQuery).matches;

const clampSetting = (key: NumericSetting, v: number) =>
  Math.round(Math.min(SETTING_LIMITS[key].max, Math.max(SETTING_LIMITS[key].min, v)) * 100) / 100;
const hasFire = (def: SceneDef) => def.parts.includes("fire");

/** The sliders a scene shows, in order; the fire slider only where there is a fire. */
function slidersFor(def: SceneDef): { key: NumericSetting; label: string }[] {
  const sliders: { key: NumericSetting; label: string }[] = [
    { key: "wind", label: "Wind" },
    { key: "snow", label: "Snow amount" },
  ];
  if (hasFire(def)) sliders.push({ key: "fire", label: `${partName(def, "fire")} strength` });
  return sliders;
}

function keysHelp(def: SceneDef): string {
  const fire = hasFire(def) ? `, f and F ${partName(def, "fire").toLowerCase()}, g glow` : "";
  const traveler = def.traveler ? ", t traveler, c companion" : "";
  return `Keys: 1 to 4 scene, space pause, [ ] speed, left and right wind, up and down snow${fire}, m moon${traveler}, h this panel.`;
}

type Toggle = "glow" | "moon";
const TOGGLE_NAMES: Record<Toggle, string> = { glow: "Glow", moon: "Moon" };
const togglesFor = (def: SceneDef): Toggle[] => (hasFire(def) ? ["glow", "moon"] : ["moon"]);
const SWITCH_SX = { "& .Mui-checked": { color: ACCENT }, "& .Mui-checked + .MuiSwitch-track": { bgcolor: ACCENT } };

const SCENE_CHOICES = SCENES.map((sc) => ({ value: sc.kind, label: sc.name }));
const TRAVELER_CHOICES = [...TRAVELER_KINDS.map((kind) => ({ value: kind, label: TRAVELERS[kind].name })), { value: NONE, label: "None" }];
const COMPANION_CHOICES = [...COMPANION_KINDS.map((kind) => ({ value: kind, label: COMPANIONS[kind].name })), { value: NONE, label: "None" }];

/** A dropdown styled for the dark panel. */
function Picker({
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: string;
  choices: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <TextField
      select
      size="small"
      label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      sx={{
        flex: 1,
        "& .MuiInputBase-root": { color: "inherit" },
        "& .MuiOutlinedInput-notchedOutline": { borderColor: "#2a3142" },
        "& .MuiInputLabel-root, & .MuiSvgIcon-root": { color: "#9aa3b5" },
        "& .MuiInputLabel-root.Mui-focused": { color: ACCENT },
        "& .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline": { borderColor: ACCENT },
      }}
    >
      {choices.map((choice) => (
        <MenuItem key={choice.value} value={choice.value}>
          {choice.label}
        </MenuItem>
      ))}
    </TextField>
  );
}

/** Colors are rounded to 5 bits a channel, so cells of nearly the same color share one fillStyle. */
const colorKey = (r: number, g: number, b: number) => {
  const q = (c: number) => Math.min(31, Math.max(0, (c * 32) | 0));
  return (q(r) << 10) | (q(g) << 5) | q(b);
};
const cssCache = new Map<number, string>();
function cssFor(key: number): string {
  let css = cssCache.get(key);
  if (!css) {
    const c = (shift: number) => Math.round((((key >> shift) & 31) * 255) / 31);
    css = `rgb(${c(10)},${c(5)},${c(0)})`;
    cssCache.set(key, css);
  }
  return css;
}

function statusLine(def: SceneDef, s: WinterSettings, fps: number, paused: boolean): string {
  const fire = hasFire(def) ? [`${partName(def, "fire").toLowerCase()} ${s.fire.toFixed(1)}`, `glow ${s.glow ? "on" : "off"}`] : [];
  const parts = [
    `WINTER NIGHT: ${def.name.toUpperCase()}`,
    `speed ${s.speed.toFixed(2)}`,
    `wind ${s.wind.toFixed(1)}`,
    `snow ${s.snow.toFixed(1)}`,
    ...fire,
    `moon ${s.moon ? "on" : "off"}`,
    paused ? "paused" : `${Math.round(fps)} fps`,
    "[h]elp",
  ];
  return ` ${parts.join(" | ")}`;
}

/** The built scene and its cell size; a different traveler or companion builds the scene again. */
type View = { scene: WinterScene; figure: FigureKind; companion: CompanionKind; cellW: number; cellH: number; width: number; height: number };

function draw(ctx: CanvasRenderingContext2D, view: View, s: WinterSettings, paused: boolean, fps: number, buckets: Map<number, number[]>) {
  const { scene, cellW, cellH, width, height } = view;
  const { cols, ch, r, g, b } = scene;
  const sceneHeight = scene.rows * cellH;

  const sky = ctx.createLinearGradient(0, 0, 0, sceneHeight);
  sky.addColorStop(0, "#020309");
  sky.addColorStop(scene.horizon / scene.rows, "#0b1222");
  sky.addColorStop(1, "#04060b");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  if (s.moon) {
    const mx = (scene.moon.x + 0.5) * cellW;
    const my = (scene.moon.y + 0.5) * cellH;
    const halo = ctx.createRadialGradient(mx, my, 0, mx, my, scene.moon.radius * cellH * 5);
    halo.addColorStop(0, "rgba(200,210,255,0.18)");
    halo.addColorStop(1, "rgba(200,210,255,0)");
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, width, sceneHeight);
  }

  for (const list of buckets.values()) list.length = 0;
  for (let i = 0; i < ch.length; i++) {
    if (ch[i] === 32) continue;
    const key = colorKey(r[i], g[i], b[i]);
    if (key === 0) continue;
    let list = buckets.get(key);
    if (!list) buckets.set(key, (list = []));
    list.push(i);
  }
  for (const [key, list] of buckets) {
    if (!list.length) continue;
    ctx.fillStyle = cssFor(key);
    for (const i of list) ctx.fillText(CHARS[ch[i]], (i % cols) * cellW, Math.floor(i / cols) * cellH);
  }

  ctx.fillStyle = "#0d1016";
  ctx.fillRect(0, sceneHeight, width, height - sceneHeight);
  ctx.fillStyle = "#9aa3b5";
  ctx.fillText(statusLine(sceneDef(scene.kind), s, fps, paused).slice(0, cols), 0, sceneHeight);
}

/** The winter night ASCII scene, filling the screen, with keyboard keys and a settings panel. */
export default function WinterNight({
  initialScene,
  figure,
  companion,
}: {
  initialScene: SceneKind;
  figure?: FigureKind | typeof NONE;
  companion?: CompanionKind | typeof NONE;
}) {
  useFloatingHeader();
  const still = React.useSyncExternalStore(subscribeMotion, prefersStill, () => false);
  const [pausedChoice, setPausedChoice] = React.useState<boolean | null>(null);
  const paused = pausedChoice ?? still;
  const [settings, setSettings] = React.useState<WinterSettings>(() => settingsFor(figure, companion));
  const [panelOpen, setPanelOpen] = React.useState(false);
  const [scene, setScene] = React.useState(initialScene);
  const [partsOpen, setPartsOpen] = React.useState(false);
  const def = sceneDef(scene);
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const live = React.useRef({ settings, paused, scene });

  React.useEffect(() => {
    live.current = { settings, paused, scene };
  }, [settings, paused, scene]);

  const figureParam = settings.traveler ? travelerFigure(settings) : NONE;
  const companionParam = settings.companion ? settings.companionKind : NONE;
  React.useEffect(() => {
    const query = new URLSearchParams({
      ...(scene !== "campfire" && { scene }),
      ...(figureParam !== travelerFigure(DEFAULT_SETTINGS) && { figure: figureParam }),
      ...(companionParam !== DEFAULT_SETTINGS.companionKind && { companion: companionParam }),
    }).toString();
    window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname);
  }, [scene, figureParam, companionParam]);

  React.useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!wrap || !canvas || !ctx) return;
    let view: View | null = null;
    let drawn: { settings: WinterSettings; paused: boolean } | null = null;
    const buckets = new Map<number, number[]>();

    const resize = () => {
      const width = wrap.clientWidth;
      const height = wrap.clientHeight;
      if (!width || !height) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cellH = Math.min(16, Math.max(10, Math.round(height / 70)));
      ctx.font = `600 ${cellH}px ${FONT_STACK}`;
      ctx.textBaseline = "top";
      const cellW = ctx.measureText("M").width;
      const s = live.current.settings;
      const look = { figure: travelerFigure(s), companion: s.companionKind };
      const built = new WinterScene(Math.floor(width / cellW), Math.floor(height / cellH) - 1, live.current.scene, look.figure, look.companion);
      built.warmUp(s);
      view = { scene: built, ...look, cellW, cellH, width, height };
      drawn = null;
    };
    const observer = new ResizeObserver(resize);
    observer.observe(wrap);

    let last = performance.now();
    let fps = 0;
    let frame = requestAnimationFrame(function tick(now) {
      frame = requestAnimationFrame(tick);
      const want = live.current;
      if (view && (view.scene.kind !== want.scene || view.figure !== travelerFigure(want.settings) || view.companion !== want.settings.companionKind))
        resize();
      if (!view || now - last < 1000 / MAX_FPS - 2) return;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { settings: s, paused: p } = live.current;
      if (p && drawn?.settings === s && drawn.paused === p) return;
      if (!p) {
        view.scene.step(dt, s);
        fps = fps ? fps * 0.9 + 0.1 / dt : 1 / dt;
      }
      view.scene.compose(s);
      draw(ctx, view, s, p, fps, buckets);
      drawn = { settings: s, paused: p };
    });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  React.useEffect(() => {
    const nudge = (key: NumericSetting, dir: 1 | -1) => setSettings((s) => ({ ...s, [key]: clampSetting(key, s[key] + dir * KEY_STEPS[key]) }));
    const actions: Record<string, () => void> = {
      " ": () => setPausedChoice(!paused),
      "[": () => nudge("speed", -1),
      "]": () => nudge("speed", 1),
      ArrowLeft: () => nudge("wind", -1),
      ArrowRight: () => nudge("wind", 1),
      ArrowDown: () => nudge("snow", -1),
      ArrowUp: () => nudge("snow", 1),
      ...(hasFire(sceneDef(scene)) && {
        f: () => nudge("fire", -1),
        F: () => nudge("fire", 1),
        g: () => setSettings((s) => ({ ...s, glow: !s.glow })),
      }),
      m: () => setSettings((s) => ({ ...s, moon: !s.moon })),
      ...(sceneDef(scene).traveler && {
        t: () => setSettings((s) => ({ ...s, traveler: !s.traveler })),
        c: () => setSettings((s) => ({ ...s, companion: !s.companion })),
      }),
      h: () => setPanelOpen((open) => !open),
      ...Object.fromEntries(SCENES.map((sc, i) => [String(i + 1), () => setScene(sc.kind)])),
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      // Keys act only from the page itself, so menus, dropdowns and other controls keep their own keys.
      if (e.target instanceof Element && e.target !== document.body) return;
      const action = actions[e.key];
      if (!action) return;
      e.preventDefault();
      action();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [paused, scene]);

  return (
    <Box ref={wrapRef} sx={{ position: "relative", height: "100dvh", overflow: "hidden", bgcolor: "#020309" }}>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={`ASCII art of a winter night: ${def.name}`}
        style={{ display: "block", width: "100%", height: "100%" }}
      />
      {panelOpen ? (
        <Paper
          elevation={8}
          sx={{
            position: "absolute",
            top: 44,
            right: 12,
            width: 280,
            maxWidth: "calc(100% - 24px)",
            maxHeight: "calc(100% - 56px)",
            overflowY: "auto",
            p: 2,
            bgcolor: "rgba(10,12,18,0.92)",
            color: "#d8deea",
            border: "1px solid #2a3142",
          }}
        >
          <Stack spacing={1}>
            <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
              <Typography variant="subtitle2" sx={{ fontFamily: FONT_STACK }}>
                WINTER NIGHT
              </Typography>
              <IconButton aria-label="Close settings" size="small" onClick={() => setPanelOpen(false)} sx={{ color: "inherit" }}>
                <CloseIcon fontSize="small" />
              </IconButton>
            </Stack>
            <Stack spacing={1.5} sx={{ pt: 1 }}>
              <Picker
                label="Scene"
                value={scene}
                choices={SCENE_CHOICES}
                onChange={(value) => {
                  if (isSceneKind(value)) setScene(value);
                }}
              />
              {def.traveler ? (
                <>
                  <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
                    <Picker
                      label="Traveler"
                      value={settings.traveler ? settings.travelerKind : NONE}
                      choices={TRAVELER_CHOICES}
                      onChange={(value) =>
                        setSettings((s) => {
                          const kind = TRAVELER_KINDS.find((k) => k === value);
                          return kind ? { ...s, traveler: true, travelerKind: kind } : { ...s, traveler: false };
                        })
                      }
                    />
                    {settings.traveler ? (
                      <FormControlLabel
                        label={TRAVELERS[settings.travelerKind].extra}
                        sx={{ mr: 0 }}
                        control={
                          <Switch
                            size="small"
                            checked={settings.extras[settings.travelerKind]}
                            onChange={(e) => setSettings((s) => ({ ...s, extras: { ...s.extras, [s.travelerKind]: e.target.checked } }))}
                            sx={SWITCH_SX}
                          />
                        }
                      />
                    ) : null}
                  </Stack>
                  <Picker
                    label="Companion"
                    value={settings.companion ? settings.companionKind : NONE}
                    choices={COMPANION_CHOICES}
                    onChange={(value) =>
                      setSettings((s) => {
                        const kind = COMPANION_KINDS.find((k) => k === value);
                        return kind ? { ...s, companion: true, companionKind: kind } : { ...s, companion: false };
                      })
                    }
                  />
                </>
              ) : null}
            </Stack>
            <Box>
              <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
                <Typography variant="caption" sx={{ fontFamily: FONT_STACK }}>
                  Speed {settings.speed.toFixed(DIGITS.speed)}
                </Typography>
                <Button
                  size="small"
                  onClick={() => setPartsOpen((open) => !open)}
                  endIcon={partsOpen ? <ExpandLessIcon /> : <ExpandMoreIcon />}
                  sx={{ color: "#9aa3b5", py: 0 }}
                >
                  Each part
                </Button>
              </Stack>
              <Slider
                size="small"
                aria-label="Speed of everything"
                {...SETTING_LIMITS.speed}
                value={settings.speed}
                onChange={(_, v) => setSettings((s) => ({ ...s, speed: clampSetting("speed", v as number) }))}
                sx={{ color: ACCENT, py: 1 }}
              />
              {partsOpen ? (
                <Box sx={{ pl: 1.5, borderLeft: "1px solid #2a3142" }}>
                  <Typography variant="caption" sx={{ color: "#9aa3b5" }}>
                    Speed above multiplies each of these.
                  </Typography>
                  {def.parts.map((part: Part) => (
                    <Box key={part}>
                      <Typography variant="caption" sx={{ fontFamily: FONT_STACK }}>
                        {partName(def, part)} speed {settings.speeds[part].toFixed(2)}
                      </Typography>
                      <Slider
                        size="small"
                        aria-label={`${partName(def, part)} speed`}
                        {...PART_SPEED_LIMITS}
                        value={settings.speeds[part]}
                        onChange={(_, v) => setSettings((s) => ({ ...s, speeds: { ...s.speeds, [part]: v as number } }))}
                        sx={{ color: ACCENT, py: 1 }}
                      />
                    </Box>
                  ))}
                </Box>
              ) : null}
            </Box>
            {slidersFor(def).map(({ key, label }) => (
              <Box key={key}>
                <Typography variant="caption" sx={{ fontFamily: FONT_STACK }}>
                  {label} {settings[key].toFixed(DIGITS[key])}
                </Typography>
                <Slider
                  size="small"
                  aria-label={label}
                  {...SETTING_LIMITS[key]}
                  value={settings[key]}
                  onChange={(_, v) => setSettings((s) => ({ ...s, [key]: clampSetting(key, v as number) }))}
                  sx={{ color: ACCENT, py: 1 }}
                />
              </Box>
            ))}
            <Stack direction="row" sx={{ flexWrap: "wrap", columnGap: 1 }}>
              {togglesFor(def).map((key) => (
                <FormControlLabel
                  key={key}
                  label={TOGGLE_NAMES[key]}
                  control={
                    <Switch
                      size="small"
                      checked={settings[key]}
                      onChange={(e) => setSettings((s) => ({ ...s, [key]: e.target.checked }))}
                      sx={SWITCH_SX}
                    />
                  }
                />
              ))}
            </Stack>
            <Stack direction="row" spacing={1}>
              <Button size="small" variant="outlined" onClick={() => setPausedChoice(!paused)} sx={{ color: ACCENT, borderColor: ACCENT }}>
                {paused ? "Play" : "Pause"}
              </Button>
              <Button size="small" onClick={() => setSettings(DEFAULT_SETTINGS)} sx={{ color: "#9aa3b5" }}>
                Reset
              </Button>
            </Stack>
            <Typography variant="caption" sx={{ color: "#9aa3b5" }}>
              {keysHelp(def)}
            </Typography>
          </Stack>
        </Paper>
      ) : (
        <IconButton
          aria-label="Scene settings"
          onClick={() => setPanelOpen(true)}
          sx={{ position: "absolute", top: 12, right: 12, color: "#9aa3b5", bgcolor: "rgba(10,12,18,0.6)" }}
        >
          <TuneIcon />
        </IconButton>
      )}
    </Box>
  );
}
