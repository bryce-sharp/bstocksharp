// fairway.exe's sounds, all made in the browser (../audio). Most moments come in three looks: Retro beeps, Lo-fi foley
// (real sounds through a small old speaker, the way the picture is a real scene turned into text) and Clean foley.
// The lab (/games/fairway/lab/sounds) compares them, and the mockup plays the picks saved there.

import { audio, bell, noise, pinkNoise, tone } from "@/components/games/audio";
import { clamp } from "@/components/misc/winter/paint";
import { FLOOR, OVER, POWER_RATE, QUARTERS, RETURN_RATE, SWEET } from "./meter";

export type Style = "retro" | "lofi" | "clean";
export const STYLES: { id: Style; name: string; feel: string }[] = [
  { id: "retro", name: "Retro", feel: "Beeps and bloops, like a game on an old computer." },
  { id: "lofi", name: "Lo-fi foley", feel: "Real golf sounds through a small old speaker, the way the picture is a real scene turned into text." },
  { id: "clean", name: "Clean foley", feel: "Real golf sounds, as they are." },
];

/** One way a moment happens, such as landing on the green; `size` is how many seconds a flight or roll lasts, or the wind in miles an hour. */
export type Case = { id: string; name: string; size?: number };
type Choice = { id: string; name: string; feel: string; style?: Style };
export type Once = Choice & { play: (c: string, size: number) => void };
/** A sound that lasts: `set` follows the meter (or, for the background, the wind across the shot, -1 to 1), and `stop` fades it out. */
export type Hold = { set: (value: number) => void; stop: () => void };
export type Lasting = Choice & { start: (c: string, size: number) => Hold };
/** How the lab moves a meter: from, to, and over how many seconds. */
export type Sweep = [from: number, to: number, seconds: number];
type About = { id: string; name: string; when: string; cases: Case[] };
export type Moment = (About & { kind: "once"; variants: Once[] }) | (About & { kind: "hold"; variants: Lasting[]; sweeps: Record<string, Sweep> | null });

const dry = () => audio().fxDry;
const speakers = new WeakMap<AudioNode, AudioNode>();

/** A small, old speaker in front of `bus`: no deep bass or bright treble, and a little grit from rounding every sample to a few levels. */
function speaker(bus: AudioNode): AudioNode {
  const known = speakers.get(bus);
  if (known) return known;
  const { ac } = audio();
  const thin = ac.createBiquadFilter();
  thin.type = "highpass";
  thin.frequency.value = 320;
  const drive = ac.createGain();
  drive.gain.value = 2.5;
  const grit = ac.createWaveShaper();
  grit.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.round(Math.tanh((i / 1024 - 1) * 1.3) * 20) / 20);
  const dull = ac.createBiquadFilter();
  dull.type = "lowpass";
  dull.frequency.value = 3400;
  const level = ac.createGain();
  level.gain.value = 0.35;
  thin.connect(drive).connect(grit).connect(dull).connect(level).connect(bus);
  speakers.set(bus, thin);
  return thin;
}

const boosts = new WeakMap<AudioNode, AudioNode>();

/** Plain beeps sound quieter than foley at the same level, so retro sounds play through this, twice as loud. */
function beeps(): AudioNode {
  const bus = dry();
  const known = boosts.get(bus);
  if (known) return known;
  const boost = audio().ac.createGain();
  boost.gain.value = 2;
  boost.connect(bus);
  boosts.set(bus, boost);
  return boost;
}

type Voice = (out: AudioNode, c: string, size: number) => void;
const SILENT: Once = { id: "none", name: "Silence", feel: "No sound for this moment.", play: () => {} };
const QUIET: Lasting = { id: "none", name: "Silence", feel: "No sound for this moment.", start: () => ({ set: () => {}, stop: () => {} }) };

/** The three looks: `retro` makes beeps, and `foley` makes real sounds, played as they are and through the old speaker. */
function looks(feel: { retro: string; foley: string }, retro: Voice, foley: Voice): Once[] {
  return [
    { id: "retro", name: "Retro", feel: feel.retro, style: "retro", play: (c, size) => retro(beeps(), c, size) },
    { id: "lofi", name: "Lo-fi foley", feel: `${feel.foley}, through a small old speaker.`, style: "lofi", play: (c, size) => foley(speaker(dry()), c, size) },
    { id: "clean", name: "Clean foley", feel: `${feel.foley}.`, style: "clean", play: (c, size) => foley(dry(), c, size) },
    SILENT,
  ];
}

const notes = (out: AudioNode, freqs: number[], gap: number, type: OscillatorType, gain: number, last = 0.3, start = 0) =>
  freqs.forEach((freq, i) => tone({ freq, type, at: start + i * gap, decay: i === freqs.length - 1 ? last : gap * 1.1, gain, out }));

/** The club's rush of air through the swing. */
const whoosh = (out: AudioNode, gain: number) => noise({ at: 0.01, dur: 0.28, attack: 0.07, freq: 700, to: 2600, q: 1.2, gain, out });

/** Two irons touching in the bag; `pitch` is a little higher for a shorter club. */
function clink(out: AudioNode, pitch: number) {
  for (const at of [0, 0.07]) {
    for (const [ratio, life] of [[1, 1], [1.58, 0.6], [2.2, 0.4]] as const) tone({ freq: 2350 * pitch * ratio * (at ? 1.06 : 1), at, decay: 0.16 * life, gain: at ? 0.03 : 0.05, out });
  }
  noise({ dur: 0.08, attack: 0.002, type: "highpass", freq: 4000, gain: 0.02, out });
}

/** `people` clapping `times` each, a little out of step with each other. */
function applause(out: AudioNode, people: number, times: number) {
  for (let p = 0; p < people; p++) {
    const gap = 0.16 + Math.random() * 0.08;
    const start = Math.random() * 0.15;
    for (let i = 0; i < times; i++) noise({ at: start + i * gap + Math.random() * 0.02, dur: 0.04, attack: 0.001, freq: 1100 + Math.random() * 900, q: 1.1, gain: 0.12 + Math.random() * 0.1, out });
  }
}

/** Birdsong and cricket chances in each fifth of a second, by time of day. */
const BIRDS: Record<string, number> = { morning: 0.07, midday: 0.035, sunset: 0.025 };
const CRICKETS: Record<string, number> = { sunset: 0.15, evening: 0.6, night: 0.7 };
/** Golf claps by score: how many people, and how many times each. */
const CLAPS: Record<string, [people: number, times: number]> = { eagle: [7, 12], birdie: [4, 8], par: [2, 4], bogey: [1, 2] };

const JINGLES: Record<string, number[]> = {
  eagle: [523.25, 659.25, 783.99, 1046.5, 783.99, 1318.51],
  birdie: [659.25, 783.99, 1046.5],
  par: [783.99, 1046.5],
  bogey: [523.25, 440],
  double: [440, 369.99, 311.13],
};

/** One note for each quarter mark, climbing. */
const TICK_NOTES = [659.25, 783.99, 987.77, 1318.51];

/** The power meter: a tick at each quarter mark, a buzz past full, and under them, if asked, a tone or a rush of air that rises with the power. */
function powerHold(out: AudioNode, under: "tone" | "air" | null, tick: OscillatorType): Hold {
  const { ac } = audio();
  const level = ac.createGain();
  level.connect(out);
  const sources: AudioScheduledSourceNode[] = [];
  let rise: (v: number) => void = () => {};
  if (under === "tone") {
    const o = ac.createOscillator();
    o.type = "triangle";
    o.frequency.value = 200;
    const g = ac.createGain();
    g.gain.value = 0.045;
    o.connect(g).connect(level);
    sources.push(o);
    rise = (v) => o.frequency.setTargetAtTime(200 * 2 ** (Math.max(0, v) * 1.6), ac.currentTime, 0.02);
  } else if (under === "air") {
    const src = ac.createBufferSource();
    src.buffer = pinkNoise(ac, 2);
    src.loop = true;
    const f = ac.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = 1.4;
    f.frequency.value = 400;
    const g = ac.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(level);
    sources.push(src);
    rise = (v) => {
      const p = clamp(v, 0, OVER);
      f.frequency.setTargetAtTime(400 + p * 1800, ac.currentTime, 0.03);
      g.gain.setTargetAtTime(0.02 + p * 0.07, ac.currentTime, 0.03);
    };
  }
  const buzz = ac.createOscillator();
  buzz.type = "square";
  buzz.frequency.value = 92;
  const buzzLevel = ac.createGain();
  buzzLevel.gain.value = 0;
  buzz.connect(buzzLevel).connect(level);
  sources.push(buzz);
  for (const s of sources) s.start();
  let marks = 0;
  let stopped = false;
  return {
    set: (v) => {
      rise(v);
      for (; marks < QUARTERS.length && v >= QUARTERS[marks]; marks++) tone({ freq: TICK_NOTES[marks], type: tick, decay: 0.05, gain: 0.06, out: level });
      buzzLevel.gain.setTargetAtTime(v > 1 ? 0.04 : 0, ac.currentTime, 0.01);
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      level.gain.setTargetAtTime(0, ac.currentTime, 0.02);
      for (const s of sources) s.stop(ac.currentTime + 0.15);
      window.setTimeout(() => level.disconnect(), 300);
    },
  };
}

/** The accuracy meter, centered in stereo at the impact line: ticks that come faster and higher as the marker nears it, or a note that swells only in the sweet window. */
function accuracyHold(out: AudioNode, kind: "beeps" | "clicks" | "note"): Hold {
  const { ac } = audio();
  const side = ac.createStereoPanner();
  side.connect(out);
  const hum = kind === "note" ? ac.createOscillator() : null;
  const humLevel = ac.createGain();
  humLevel.gain.value = 0;
  if (hum) {
    hum.frequency.value = 784;
    hum.connect(humLevel).connect(side);
    hum.start();
  }
  let next = 0;
  let stopped = false;
  return {
    set: (v) => {
      side.pan.setTargetAtTime(clamp(v * 1.5, -1, 1), ac.currentTime, 0.01);
      if (hum) {
        const zone = Math.max(0, 1 - Math.abs(v) / SWEET);
        humLevel.gain.setTargetAtTime(0.07 * zone ** 1.5, ac.currentTime, 0.015);
        hum.frequency.setTargetAtTime(784 + 262 * zone, ac.currentTime, 0.015);
        return;
      }
      const now = performance.now();
      if (now < next) return;
      const near = 1 - Math.min(1, Math.abs(v) / 0.8);
      next = now + 45 + 170 * (1 - near);
      if (kind === "beeps") tone({ freq: 900 + 900 * near, type: "square", decay: 0.02, gain: 0.035, out: side });
      else {
        noise({ dur: 0.02, attack: 0.001, type: "highpass", freq: 3000 + 2000 * near, gain: 0.07, out: side });
        tone({ freq: 1800 + 1200 * near, decay: 0.012, gain: 0.025, out: side });
      }
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      humLevel.gain.setTargetAtTime(0, ac.currentTime, 0.02);
      hum?.stop(ac.currentTime + 0.15);
      window.setTimeout(() => side.disconnect(), 300);
    },
  };
}

/** The day's background: wind (louder with its speed, from the side it blows from), rain, and birds by day or crickets and an owl at night. */
function background(bus: AudioNode, sky: string, mph: number, o: { animals: boolean; retro: boolean }): Hold {
  const { ac } = audio();
  const [time = "midday", weather = "clear"] = sky.split("-");
  const out = ac.createGain();
  out.gain.setValueAtTime(0, ac.currentTime);
  out.gain.setTargetAtTime(1, ac.currentTime, 0.6);
  out.connect(bus);
  const sources: AudioScheduledSourceNode[] = [];
  const loop = (seconds: number) => {
    const s = ac.createBufferSource();
    s.buffer = pinkNoise(ac, seconds);
    s.loop = true;
    sources.push(s);
    return s;
  };
  const side = ac.createStereoPanner();
  const windTone = ac.createBiquadFilter();
  windTone.type = "lowpass";
  windTone.frequency.value = 300 + mph * 14;
  const level = (weather === "snow" ? 0.5 : 1) * (0.015 + (mph / 25) * 0.08);
  const windLevel = ac.createGain();
  windLevel.gain.value = level;
  // Gusts: a slow wave that swings the wind's loudness up and down.
  const gusts = ac.createOscillator();
  gusts.frequency.value = 0.09 + Math.random() * 0.06;
  const depth = ac.createGain();
  depth.gain.value = level * 0.6;
  gusts.connect(depth).connect(windLevel.gain);
  sources.push(gusts);
  loop(4).connect(windTone).connect(windLevel).connect(side).connect(out);
  if (weather === "rain") {
    const hiss = ac.createBiquadFilter();
    hiss.type = o.retro ? "highpass" : "bandpass";
    hiss.frequency.value = o.retro ? 3000 : 2400;
    hiss.Q.value = 0.4;
    const rainLevel = ac.createGain();
    rainLevel.gain.value = 0.05;
    loop(3).connect(hiss).connect(rainLevel).connect(out);
  }
  for (const s of sources) s.start();
  const voice: OscillatorType = o.retro ? "square" : "sine";
  const loud = o.retro ? 0.5 : 1;
  const placed = (pan: number) => {
    const p = ac.createStereoPanner();
    p.pan.value = pan;
    p.connect(out);
    window.setTimeout(() => p.disconnect(), 3000);
    return p;
  };
  const calm = weather !== "rain" && weather !== "snow";
  const birds = BIRDS[time] ?? 0;
  const crickets = CRICKETS[time] ?? 0;
  const timer = window.setInterval(() => {
    if (ac.state !== "running") return;
    if (weather === "rain" && Math.random() < 0.5) tone({ freq: 2500 + Math.random() * 3500, type: voice, decay: 0.012, gain: 0.012 * loud, out: placed(Math.random() * 2 - 1) });
    if (!o.animals || !calm) return;
    if (Math.random() < birds) {
      const at = placed(Math.random() * 1.6 - 0.8);
      const count = 2 + Math.floor(Math.random() * 4);
      for (let i = 0; i < count; i++) {
        const freq = 2600 + Math.random() * 1400;
        tone({ freq, to: freq * (1.15 + Math.random() * 0.3), type: voice, at: i * 0.1, attack: 0.008, decay: 0.07, gain: 0.02 * loud, out: at });
      }
    }
    if (Math.random() < crickets) {
      const at = placed(Math.random() < 0.5 ? -0.6 : 0.55);
      for (let i = 0; i < 3; i++) tone({ freq: 4400, type: voice, at: i * 0.035, decay: 0.012, gain: 0.01 * loud, out: at });
    }
    if (time === "night" && Math.random() < 0.006) {
      const at = placed(Math.random() * 1.2 - 0.6);
      tone({ freq: 410, to: 370, type: voice, attack: 0.06, decay: 0.35, gain: 0.035 * loud, lowpass: 900, out: at });
      tone({ freq: 390, to: 350, type: voice, at: 0.5, attack: 0.06, decay: 0.4, gain: 0.03 * loud, lowpass: 900, out: at });
    }
  }, 200);
  let stopped = false;
  return {
    set: (across) => side.pan.setTargetAtTime(clamp(-across, -1, 1) * 0.8, ac.currentTime, 0.4),
    stop: () => {
      if (stopped) return;
      stopped = true;
      window.clearInterval(timer);
      out.gain.setTargetAtTime(0, ac.currentTime, 0.25);
      for (const s of sources) s.stop(ac.currentTime + 1.2);
      window.setTimeout(() => out.disconnect(), 1500);
    },
  };
}

export const MOMENTS: Moment[] = [
  {
    id: "aim",
    name: "Aim",
    when: "Each step left or right while you aim.",
    kind: "once",
    cases: [{ id: "step", name: "One step" }],
    variants: looks(
      { retro: "A tiny beep for each step.", foley: "A soft click for each step, like turning a dial" },
      (out) => tone({ freq: 1320, type: "square", decay: 0.025, gain: 0.018, out }),
      (out) => {
        noise({ dur: 0.025, attack: 0.002, type: "highpass", freq: 3500, gain: 0.06, out });
        tone({ freq: 2600, decay: 0.012, gain: 0.03, out });
      },
    ),
  },
  {
    id: "club",
    name: "Change club",
    when: "Up or down to a longer or shorter club.",
    kind: "once",
    cases: [
      { id: "longer", name: "Longer club" },
      { id: "shorter", name: "Shorter club" },
    ],
    variants: looks(
      { retro: "Two beeps, going up for a longer club and down for a shorter one.", foley: "Two irons clinking in the bag" },
      (out, c) => notes(out, c === "longer" ? [659.25, 880] : [880, 659.25], 0.05, "square", 0.04, 0.05),
      (out, c) => clink(out, c === "longer" ? 0.92 : 1.08),
    ),
  },
  {
    id: "power",
    name: "Power meter",
    when: "The meter climbs after your first press. The quarter marks are the numbers 1 to 4 on the aim line.",
    kind: "hold",
    cases: [
      { id: "full", name: "Full swing" },
      { id: "half", name: "Half swing" },
      { id: "over", name: "Overswing" },
    ],
    sweeps: { full: [0, 1, 1 / POWER_RATE], half: [0, 0.5, 0.5 / POWER_RATE], over: [0, OVER, OVER / POWER_RATE] },
    variants: [
      { id: "retro", name: "Rising tone", feel: "A soft tone that climbs with the power, a beep at each quarter mark, and a buzz past full.", style: "retro", start: () => powerHold(dry(), "tone", "square") },
      { id: "ticks", name: "Quarter ticks", feel: "Only a tick at each quarter mark, higher each time, and a buzz past full.", start: () => powerHold(dry(), null, "triangle") },
      { id: "lofi", name: "Wind-up, lo-fi", feel: "A rush of air that rises with the power and soft ticks at the quarter marks, through a small old speaker.", style: "lofi", start: () => powerHold(speaker(dry()), "air", "sine") },
      { id: "clean", name: "Wind-up", feel: "A rush of air that rises with the power and soft ticks at the quarter marks.", style: "clean", start: () => powerHold(dry(), "air", "sine") },
      QUIET,
    ],
  },
  {
    id: "accuracy",
    name: "Accuracy meter",
    when: "The meter runs back toward the impact line after your second press. These sounds let you time the swing by ear.",
    kind: "hold",
    cases: [
      { id: "pure", name: "Stopped on the line" },
      { id: "late", name: "Ran out, late" },
    ],
    sweeps: { pure: [0.95, 0, 0.95 / RETURN_RATE], late: [0.95, FLOOR, (0.95 - FLOOR) / RETURN_RATE] },
    variants: [
      { id: "retro", name: "Closing beeps", feel: "Beeps that come faster and higher as the marker nears the line. They move from the right ear to the middle at the line.", style: "retro", start: () => accuracyHold(dry(), "beeps") },
      { id: "lofi", name: "Closing clicks, lo-fi", feel: "Soft clicks that come faster as the marker nears the line, moving to the middle at the line, through a small old speaker.", style: "lofi", start: () => accuracyHold(speaker(dry()), "clicks") },
      { id: "clean", name: "Closing clicks", feel: "Soft clicks that come faster as the marker nears the line, moving to the middle at the line.", style: "clean", start: () => accuracyHold(dry(), "clicks") },
      { id: "note", name: "Sweet-spot note", feel: "Silent until the sweet window, then a soft note that swells and rises, loudest right on the line.", start: () => accuracyHold(dry(), "note") },
      QUIET,
    ],
  },
  {
    id: "contact",
    name: "Strike",
    when: "The club meets the ball, on your third press.",
    kind: "once",
    cases: [
      { id: "pure", name: "Pure strike" },
      { id: "miss", name: "Mishit" },
      { id: "sand", name: "From a bunker" },
      { id: "chip", name: "Chip" },
      { id: "putt", name: "Putt" },
    ],
    variants: looks(
      { retro: "A bright rising ping for a pure strike, a dull drop for a miss, a hiss from the sand, short blips for chips and putts.", foley: "A crisp crack for a pure strike, a dull thud for a miss, a spray of sand, a light click for a chip and a soft tock for a putt" },
      (out, c) => {
        if (c === "pure") tone({ freq: 523.25, to: 2093, type: "square", decay: 0.14, gain: 0.06, out });
        else if (c === "miss") tone({ freq: 330, to: 196, type: "square", decay: 0.12, gain: 0.06, out });
        else if (c === "sand") {
          noise({ dur: 0.25, attack: 0.005, type: "highpass", freq: 2500, gain: 0.14, out });
          tone({ freq: 220, type: "square", decay: 0.04, gain: 0.04, out });
        } else if (c === "chip") tone({ freq: 1046.5, type: "square", decay: 0.05, gain: 0.05, out });
        else tone({ freq: 783.99, type: "triangle", decay: 0.06, gain: 0.1, out });
      },
      (out, c) => {
        if (c === "pure") {
          noise({ dur: 0.03, attack: 0.001, type: "highpass", freq: 2500, gain: 0.32, out });
          tone({ freq: 1750, to: 1500, decay: 0.07, gain: 0.12, out });
          tone({ freq: 210, to: 160, decay: 0.06, gain: 0.18, out });
          whoosh(out, 0.08);
        } else if (c === "miss") {
          noise({ dur: 0.05, attack: 0.002, type: "lowpass", freq: 1100, gain: 0.25, out });
          tone({ freq: 240, to: 150, decay: 0.12, gain: 0.2, out });
          tone({ freq: 900, to: 800, decay: 0.04, gain: 0.05, out });
          whoosh(out, 0.05);
        } else if (c === "sand") {
          tone({ freq: 160, to: 110, decay: 0.07, gain: 0.15, out });
          noise({ dur: 0.45, attack: 0.008, freq: 3200, to: 1800, q: 0.5, gain: 0.2, out });
        } else if (c === "chip") {
          noise({ dur: 0.02, attack: 0.001, type: "highpass", freq: 3000, gain: 0.16, out });
          tone({ freq: 2100, decay: 0.035, gain: 0.07, out });
          tone({ freq: 300, decay: 0.04, gain: 0.08, out });
        } else {
          tone({ freq: 950, to: 820, decay: 0.05, gain: 0.14, out });
          tone({ freq: 2400, decay: 0.015, gain: 0.04, out });
          noise({ dur: 0.02, attack: 0.001, type: "highpass", freq: 2000, gain: 0.04, out });
        }
      },
    ),
  },
  {
    id: "flight",
    name: "Ball in the air",
    when: "While the ball flies, from the strike until it lands.",
    kind: "once",
    cases: [
      { id: "drive", name: "Drive", size: 5 },
      { id: "iron", name: "Iron", size: 4 },
      { id: "chip", name: "Chip", size: 1.6 },
    ],
    variants: looks(
      { retro: "A quiet beep that falls the whole time the ball is up.", foley: "A faint whistle that fades as the ball flies away" },
      (out, _c, size) => tone({ freq: 1400, to: 500, type: "square", attack: 0.05, decay: size, gain: 0.008, lowpass: 2500, out }),
      (out, _c, size) => noise({ dur: Math.min(size, 1.8), attack: 0.03, freq: 2600, to: 1200, q: 7, gain: 0.1, out }),
    ),
  },
  {
    id: "land",
    name: "Landing",
    when: "The ball comes down. Each surface sounds different.",
    kind: "once",
    cases: [
      { id: "fairway", name: "Fairway" },
      { id: "rough", name: "Rough" },
      { id: "green", name: "Green" },
      { id: "sand", name: "Bunker" },
      { id: "water", name: "Water" },
    ],
    variants: looks(
      { retro: "A blip for each surface, a hiss for sand and a falling bloop for water.", foley: "A thump on the fairway, a muffled swish in the rough, a soft thud on the green, sand, and a splash" },
      (out, c) => {
        if (c === "fairway") tone({ freq: 196, type: "square", decay: 0.07, gain: 0.06, lowpass: 1500, out });
        else if (c === "rough") {
          tone({ freq: 146.83, type: "triangle", decay: 0.1, gain: 0.08, lowpass: 800, out });
          noise({ dur: 0.1, type: "lowpass", freq: 1000, gain: 0.05, out });
        } else if (c === "green") tone({ freq: 261.63, type: "triangle", decay: 0.06, gain: 0.08, out });
        else if (c === "sand") {
          noise({ dur: 0.18, type: "lowpass", freq: 3000, gain: 0.1, out });
          tone({ freq: 130.81, type: "square", decay: 0.05, gain: 0.04, out });
        } else {
          tone({ freq: 880, to: 110, type: "square", decay: 0.35, gain: 0.05, lowpass: 2000, out });
          notes(out, [523.25, 659.25, 783.99], 0.08, "square", 0.025, 0.04, 0.3);
        }
      },
      (out, c) => {
        if (c === "fairway") {
          tone({ freq: 120, to: 70, decay: 0.14, gain: 0.3, out });
          noise({ dur: 0.07, attack: 0.002, type: "lowpass", freq: 1000, gain: 0.22, out });
        } else if (c === "rough") {
          noise({ dur: 0.2, attack: 0.005, type: "lowpass", freq: 1300, gain: 0.14, out });
          tone({ freq: 95, to: 70, decay: 0.08, gain: 0.12, out });
        } else if (c === "green") {
          tone({ freq: 150, to: 110, decay: 0.09, gain: 0.2, out });
          noise({ dur: 0.04, attack: 0.002, type: "lowpass", freq: 900, gain: 0.05, out });
        } else if (c === "sand") {
          noise({ dur: 0.3, attack: 0.004, freq: 2800, to: 1500, q: 0.6, gain: 0.16, out });
          tone({ freq: 90, decay: 0.05, gain: 0.1, out });
        } else {
          noise({ dur: 0.35, attack: 0.004, type: "highpass", freq: 1500, to: 600, gain: 0.22, out });
          tone({ freq: 180, to: 90, decay: 0.15, gain: 0.15, out });
          for (let i = 0; i < 5; i++) {
            const freq = 500 + Math.random() * 500;
            tone({ freq, to: freq * 1.6, at: 0.12 + i * 0.07 + Math.random() * 0.03, decay: 0.05, gain: 0.05, out });
          }
        }
      },
    ),
  },
  {
    id: "roll",
    name: "Roll",
    when: "The ball rolls after it lands, and every putt.",
    kind: "once",
    cases: [
      { id: "fairway", name: "On the fairway", size: 2 },
      { id: "green", name: "On the green", size: 3 },
    ],
    variants: looks(
      { retro: "A low hum that fades as the ball slows.", foley: "A low rumble of grass that fades as the ball slows" },
      (out, _c, size) => tone({ freq: 98, type: "triangle", attack: 0.03, decay: size, gain: 0.05, lowpass: 400, out }),
      (out, c, size) => noise({ dur: size, attack: 0.05, type: "lowpass", freq: c === "green" ? 700 : 500, to: 180, gain: c === "green" ? 0.05 : 0.07, out }),
    ),
  },
  {
    id: "tree",
    name: "Hit a tree",
    when: "The ball hits a tree, and needles fall with it.",
    kind: "once",
    cases: [{ id: "hit", name: "Hit" }],
    variants: looks(
      { retro: "A double bonk, then tiny falling blips for the needles.", foley: "A wooden knock, a rustle of branches and needles falling" },
      (out) => {
        tone({ freq: 620, to: 300, type: "square", decay: 0.1, gain: 0.06, out });
        tone({ freq: 460, to: 220, type: "square", at: 0.09, decay: 0.12, gain: 0.05, out });
        for (let i = 0; i < 6; i++) tone({ freq: 2000 - i * 150, type: "square", at: 0.2 + i * 0.06, decay: 0.015, gain: 0.015, out });
      },
      (out) => {
        tone({ freq: 540, to: 400, decay: 0.07, gain: 0.28, out });
        tone({ freq: 1230, decay: 0.03, gain: 0.08, out });
        noise({ dur: 0.04, attack: 0.001, freq: 1600, q: 2, gain: 0.12, out });
        noise({ at: 0.03, dur: 0.35, attack: 0.04, type: "highpass", freq: 3500, gain: 0.05, out });
        for (let i = 0; i < 6; i++) noise({ at: 0.15 + i * 0.08 + Math.random() * 0.04, dur: 0.04, attack: 0.003, type: "highpass", freq: 5000, gain: 0.025, out });
      },
    ),
  },
  {
    id: "cup",
    name: "In the hole",
    when: "The ball drops into the cup.",
    kind: "once",
    cases: [{ id: "in", name: "Holed" }],
    variants: looks(
      { retro: "Four quick notes climbing.", foley: "A rattle against the cup, then the drop" },
      (out) => notes(out, [523.25, 659.25, 783.99, 1046.5], 0.07, "square", 0.05, 0.12),
      (out) => {
        [0, 0.06, 0.1, 0.13].forEach((at, i) => tone({ freq: 2900 - i * 120, at, decay: 0.02, gain: 0.1 - i * 0.015, out }));
        tone({ freq: 320, to: 170, at: 0.17, decay: 0.2, gain: 0.25, out });
        noise({ at: 0.17, dur: 0.06, type: "lowpass", freq: 900, gain: 0.08, out });
      },
    ),
  },
  {
    id: "result",
    name: "Score",
    when: "After the ball drops on the day's hole, by how you scored.",
    kind: "once",
    cases: [
      { id: "eagle", name: "Eagle or better" },
      { id: "birdie", name: "Birdie" },
      { id: "par", name: "Par" },
      { id: "bogey", name: "Bogey" },
      { id: "double", name: "Double bogey or worse" },
    ],
    variants: [
      { id: "retro", name: "Retro jingle", feel: "A short tune: a fanfare for an eagle, rising for a birdie, falling for a bogey.", style: "retro", play: (c) => notes(beeps(), JINGLES[c] ?? [], 0.1, "square", 0.04) },
      ...(["lofi", "clean"] as const).map((style) => ({
        id: style,
        name: style === "lofi" ? "Golf claps, lo-fi" : "Golf claps",
        feel: `A crowd for an eagle, a few people for a birdie, polite claps for par, one slow clap for a bogey and a cough for worse${style === "lofi" ? ", through a small old speaker" : ""}.`,
        style,
        play: (c: string) => {
          const out = style === "lofi" ? speaker(dry()) : dry();
          if (c === "double") {
            noise({ dur: 0.12, attack: 0.01, type: "lowpass", freq: 900, gain: 0.2, out });
            noise({ at: 0.18, dur: 0.1, attack: 0.01, type: "lowpass", freq: 800, gain: 0.14, out });
          } else applause(out, ...(CLAPS[c] ?? CLAPS.bogey));
        },
      })),
      { id: "chimes", name: "Soft chimes", feel: "The same tunes as the jingle, on soft bells.", play: (c) => (JINGLES[c] ?? []).forEach((f, i, all) => bell(f, i * 0.12, 0.05, i === all.length - 1 ? 1.8 : 0.9, dry())) },
      SILENT,
    ],
  },
  {
    id: "practice",
    name: "Practice swing",
    when: "The power meter runs out with no second press: a swing with no stroke.",
    kind: "once",
    cases: [{ id: "swing", name: "Swing" }],
    variants: looks(
      { retro: "A falling whiff.", foley: "The club swishing through the air" },
      (out) => tone({ freq: 1200, to: 300, type: "square", decay: 0.22, gain: 0.012, lowpass: 3000, out }),
      (out) => whoosh(out, 0.11),
    ),
  },
  {
    id: "ui",
    name: "Small buttons",
    when: "Opening the map, and the other buttons with no sound of their own.",
    kind: "once",
    cases: [{ id: "click", name: "Click" }],
    variants: looks(
      { retro: "A tiny blip.", foley: "A soft click" },
      (out) => tone({ freq: 1046.5, type: "square", decay: 0.03, gain: 0.015, out }),
      (out) => {
        noise({ dur: 0.02, attack: 0.001, type: "highpass", freq: 2500, gain: 0.05, out });
        tone({ freq: 1800, decay: 0.01, gain: 0.03, out });
      },
    ),
  },
  {
    id: "background",
    name: "Background",
    when: "All the time the hole is open, set by the day's time and weather. The wind comes from the side it blows from.",
    kind: "hold",
    cases: [
      { id: "morning-clear", name: "Clear morning", size: 5 },
      { id: "midday-windy", name: "Windy midday", size: 20 },
      { id: "sunset-cloudy", name: "Cloudy sunset", size: 8 },
      { id: "evening-rain", name: "Rainy evening", size: 9 },
      { id: "night-clear", name: "Clear night", size: 4 },
      { id: "night-snow", name: "Snowy night", size: 7 },
    ],
    sweeps: null,
    variants: [
      { id: "retro", name: "Retro nature", feel: "Wind and rain as hiss, with birds, crickets and the owl as beeps.", style: "retro", start: (c, size) => background(audio().musicDry, c, size, { animals: true, retro: true }) },
      { id: "lofi", name: "Nature, lo-fi", feel: "Wind, rain, birds by day, crickets in the evening and an owl at night, through a small old speaker.", style: "lofi", start: (c, size) => background(speaker(audio().musicDry), c, size, { animals: true, retro: false }) },
      { id: "clean", name: "Nature", feel: "Wind, rain, birds by day, crickets in the evening and an owl at night.", style: "clean", start: (c, size) => background(audio().musicDry, c, size, { animals: true, retro: false }) },
      { id: "weather", name: "Weather only", feel: "Only the wind and the rain: no birds, crickets or owl.", start: (c, size) => background(audio().musicDry, c, size, { animals: false, retro: false }) },
      QUIET,
    ],
  },
];

export type Picks = Record<string, string>;

/** Where the lab starts before you pick: Lo-fi foley, with the quieter quarter ticks on the power meter. */
export const DEFAULT_PICKS: Picks = Object.fromEntries(MOMENTS.map((m) => [m.id, m.id === "power" ? "ticks" : "lofi"]));

/** The lab saves the picks here, and the mockup reads them. */
export const PICKS_KEY = "fairway.soundPicks";

export function loadPicks(): Picks {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(PICKS_KEY) ?? "null");
    const known = (id: string, v: unknown) => typeof v === "string" && !!MOMENTS.find((m) => m.id === id)?.variants.some((x) => x.id === v);
    const kept = saved && typeof saved === "object" ? Object.entries(saved).filter(([id, v]) => known(id, v)) : [];
    return { ...DEFAULT_PICKS, ...Object.fromEntries(kept) };
  } catch {
    return DEFAULT_PICKS;
  }
}

export function savePicks(picks: Picks) {
  try {
    localStorage.setItem(PICKS_KEY, JSON.stringify(picks));
  } catch {
    // Storage can be blocked; the picks still last while the page is open.
  }
}

const momentOf = (id: string) => MOMENTS.find((m) => m.id === id);
const sizeOf = (m: Moment, c: string) => m.cases.find((k) => k.id === c)?.size ?? 0;

/** Plays a once-off moment's picked sound; `size` is seconds for a flight or roll. */
export function playPick(picks: Picks, id: string, c: string, size?: number) {
  const m = momentOf(id);
  if (m?.kind === "once") m.variants.find((v) => v.id === picks[id])?.play(c, size ?? sizeOf(m, c));
}

/** Starts a lasting moment's picked sound, or null when it is silent; `size` is the wind in miles an hour for the background. */
export function startPick(picks: Picks, id: string, c: string, size?: number): Hold | null {
  const m = momentOf(id);
  if (m?.kind !== "hold" || picks[id] === QUIET.id) return null;
  return m.variants.find((v) => v.id === picks[id])?.start(c, size ?? sizeOf(m, c)) ?? null;
}

/** Moves a lasting sound along a sweep, then stops it; returns a function that stops it early. */
export function sweepHold(h: Hold, [from, to, seconds]: Sweep, done?: () => void): () => void {
  const start = performance.now();
  const timer = window.setInterval(() => {
    const u = Math.min(1, (performance.now() - start) / 1000 / seconds);
    h.set(from + (to - from) * u);
    if (u < 1) return;
    window.clearInterval(timer);
    h.stop();
    done?.();
  }, 16);
  return () => {
    window.clearInterval(timer);
    h.stop();
  };
}

/** A pretend hole with these picks: a drive, a chip onto the green and a putt that drops for a birdie. Returns a function that stops it. */
export function playHole(picks: Picks): () => void {
  const timers: number[] = [];
  const stops: (() => void)[] = [];
  const stop = () => {
    timers.forEach((t) => window.clearTimeout(t));
    stops.splice(0).forEach((s) => s());
  };
  const at = (seconds: number, act: () => void) => timers.push(window.setTimeout(act, seconds * 1000));
  const meter = (id: string, sweep: Sweep) => {
    const h = startPick(picks, id, "full");
    if (h) stops.push(sweepHold(h, sweep));
  };
  /** One swing from `t`: the meter up to `power`, back down to just short of the line, then the strike; returns when the ball leaves. */
  const swing = (t: number, power: number, contact: string) => {
    const up = power / POWER_RATE;
    const down = (power - 0.01) / RETURN_RATE;
    at(t, () => meter("power", [0, power, up]));
    at(t + up, () => meter("accuracy", [power, 0.01, down]));
    at(t + up + down, () => playPick(picks, "contact", contact));
    return t + up + down;
  };
  const air = startPick(picks, "background", "morning-clear");
  if (air) stops.push(air.stop);
  [0.6, 0.75, 0.9, 1.05].forEach((t) => at(t, () => playPick(picks, "aim", "step")));
  at(1.5, () => playPick(picks, "club", "longer"));
  let t = swing(2.2, 0.95, "pure");
  at(t, () => playPick(picks, "flight", "drive", 4));
  at(t + 4, () => playPick(picks, "land", "fairway"));
  at(t + 4.1, () => playPick(picks, "roll", "fairway", 1.6));
  [0, 0.25, 0.5].forEach((d) => at(t + 6.5 + d, () => playPick(picks, "club", "shorter")));
  t = swing(t + 7.6, 0.6, "chip");
  at(t, () => playPick(picks, "flight", "chip", 1.8));
  at(t + 1.8, () => playPick(picks, "land", "green"));
  at(t + 1.9, () => playPick(picks, "roll", "green", 1.2));
  t = swing(t + 4.2, 0.35, "putt");
  at(t, () => playPick(picks, "roll", "green", 2.2));
  at(t + 2.2, () => playPick(picks, "cup", "in"));
  at(t + 2.9, () => playPick(picks, "result", "birdie"));
  at(t + 6.5, stop);
  return stop;
}
