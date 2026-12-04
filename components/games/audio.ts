// Sound for the games: one Web Audio graph per page, made on the first sound, and the simple voices the games build on.

/** Effects go through a light reverb (`fx`) or around it (`fxDry`); music and background sound share one volume, with and without the reverb. */
export type Ctx = { ac: AudioContext; master: GainNode; fx: GainNode; fxDry: GainNode; music: GainNode; musicDry: GainNode; room: ConvolverNode };
let shared: Ctx | null = null;

/** The audio graph, made on the first sound (browsers only allow audio after a tap). */
export function audio(): Ctx {
  if (shared) {
    if (shared.ac.state === "suspended") void shared.ac.resume();
    return shared;
  }
  // Mixes with the player's own music or podcast instead of pausing it, where the browser supports this (Safari).
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) session.type = "ambient";
  const ac = new AudioContext();
  const out = ac.createDynamicsCompressor();
  out.threshold.value = -18;
  out.ratio.value = 3;
  // Every stop and start fades through this gain, because cutting a wave mid-cycle makes a click.
  const master = ac.createGain();
  out.connect(master).connect(ac.destination);
  // Covers stops the game does not ask for too, such as a phone call or headphones being unplugged.
  ac.onstatechange = () => fadeMaster(ac, master, 0, ac.state === "running" ? 1 : 0);
  // A small, warm room: decaying noise as the impulse.
  const room = ac.createConvolver();
  const len = Math.floor(ac.sampleRate * 1.6);
  const ir = ac.createBuffer(2, len, ac.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
  }
  room.buffer = ir;
  const wet = ac.createGain();
  wet.gain.value = 0.22;
  room.connect(wet).connect(out);
  const fx = ac.createGain();
  fx.gain.value = 0.7;
  fx.connect(out);
  fx.connect(room);
  const fxDry = ac.createGain();
  fxDry.gain.value = 0.7;
  fxDry.connect(out);
  const music = ac.createGain();
  music.gain.value = 0.35;
  music.connect(out);
  music.connect(room);
  // Recorded songs already include reverb, so they do not go through the game's reverb.
  const musicDry = ac.createGain();
  musicDry.gain.value = 0.35;
  musicDry.connect(out);
  shared = { ac, master, fx, fxDry, music, musicDry, room };
  return shared;
}

/** The audio graph if a sound has already made it; never makes it. */
export const audioIfStarted = (): Ctx | null => shared;

export function setVolumes(fx: number, music: number) {
  const { fx: f, fxDry, music: m, musicDry, ac } = audio();
  f.gain.setTargetAtTime(fx, ac.currentTime, 0.05);
  fxDry.gain.setTargetAtTime(fx, ac.currentTime, 0.05);
  m.gain.setTargetAtTime(music, ac.currentTime, 0.05);
  musicDry.gain.setTargetAtTime(music, ac.currentTime, 0.05);
}

type Tone = {
  freq: number;
  to?: number; // glide to this pitch
  type?: OscillatorType;
  at?: number; // seconds from now
  attack?: number;
  decay?: number;
  gain?: number;
  lowpass?: number;
  out?: AudioNode;
};

export function tone({ freq, to, type = "sine", at = 0, attack = 0.005, decay = 0.3, gain = 0.3, lowpass, out }: Tone) {
  const { ac, fx } = audio();
  const t = ac.currentTime + at;
  const o = ac.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + attack + decay * 0.6);
  const g = ac.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  let node: AudioNode = o.connect(g);
  if (lowpass) {
    const f = ac.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = lowpass;
    node = node.connect(f);
  }
  node.connect(out ?? fx);
  o.start(t);
  o.stop(t + attack + decay + 0.05);
}

/** A bell or music-box note: a few inharmonic partials that fade at different rates. */
export function bell(freq: number, at = 0, gain = 0.18, decay = 1.2, out?: AudioNode) {
  const partials: [number, number, number][] = [
    [1, 1, 1],
    [2.76, 0.35, 0.55],
    [5.4, 0.12, 0.3],
  ];
  for (const [ratio, level, life] of partials) tone({ freq: freq * ratio, at, decay: decay * life, gain: gain * level, out });
}

/** Pinkish noise (a gentle low-pass on white), which sounds softer than plain hiss. */
export function pinkNoise(ac: BaseAudioContext, seconds: number): AudioBuffer {
  const len = Math.max(1, Math.floor(ac.sampleRate * seconds));
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    last = last * 0.6 + (Math.random() * 2 - 1) * 0.4;
    d[i] = last;
  }
  return buf;
}

/** A short burst of filtered noise: cloth, paper, breath. */
export function noise({
  at = 0,
  dur = 0.15,
  attack = 0.02,
  gain = 0.2,
  type = "bandpass",
  freq = 1200,
  to,
  q = 0.8,
  out,
}: { at?: number; dur?: number; attack?: number; gain?: number; type?: BiquadFilterType; freq?: number; to?: number; q?: number; out?: AudioNode }) {
  const { ac, fx } = audio();
  const t = ac.currentTime + at;
  const src = ac.createBufferSource();
  src.buffer = pinkNoise(ac, dur + 0.05);
  const f = ac.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ac.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(out ?? fx);
  src.start(t);
  src.stop(t + dur + 0.05);
}

/** True once the browser lets sound play. */
export const audioRunning = () => shared?.ac.state === "running";

/** Seconds to fade all sound in or out when the audio stops or starts. */
const FADE = 0.12;
let holdTimer = 0;

/** Moves the master gain from `from` to `to` over FADE; while the audio is stopped its clock is frozen, so `from` is the first sample it plays again. */
function fadeMaster(ac: AudioContext, master: GainNode, from: number, to: number) {
  const t = ac.currentTime;
  master.gain.cancelScheduledValues(t);
  master.gain.setValueAtTime(from, t);
  if (to !== from) master.gain.linearRampToValueAtTime(to, t + FADE);
}

/** Fades everything out while the page is hidden, and fades back in where it was when the page shows again. */
export function holdAudio(hidden: boolean) {
  if (!shared) return;
  const { ac, master } = shared;
  window.clearTimeout(holdTimer);
  if (hidden) {
    fadeMaster(ac, master, master.gain.value, 0);
    holdTimer = window.setTimeout(() => void ac.suspend().catch(() => {}), FADE * 1000 + 50);
  } else if (ac.state === "running") {
    // Shown again before the fade finished: turn the sound back up from where it is.
    fadeMaster(ac, master, master.gain.value, 1);
  } else void ac.resume().catch(() => {});
}
