"use client";

// Seasonal decorations, drawn from the day's `Decor` (`themes.ts`): snow behind the game, and lights, a snow drift and small
// sewn touches on its frame. They stay off the board, the basket and the buttons, and they keep red and gold off the board,
// where those colors mean holes and perfect.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { GlobalStyles } from "@mui/material";
import { makeRng } from "../daily";
import { EVERYDAY_FABRICS, FLANNEL_FABRICS, FROST_FABRICS, YARNS, type QuiltFabrics } from "./quilt";
import { WIN_DELAY_MS, WIN_PULL_MS } from "./sewing";
import { BULBS, type Decor } from "./themes";

export const DECOR_FABRICS: Record<Decor["fabrics"], QuiltFabrics> = { everyday: EVERYDAY_FABRICS, flannel: FLANNEL_FABRICS, frost: FROST_FABRICS };

/** Flakes per million square pixels of screen. */
const SNOW_DENSITY: Record<Exclude<Decor["snow"], "none">, number> = { light: 70, heavy: 150 };
/** The room each bulb gets along the string, in px: phones get about 12 bulbs, wide screens all of BULBS. */
const BULB_PITCH = 28;
/** How deep the drift on the top edge is, in px. */
const DRIFT_DEPTH = 11;
const SNOW_WHITE = "#fbfbf7";
const SNOW_EDGE = "rgba(120,138,160,.55)";
const SNOW_STITCH = "#b7c4d2";
const LIGHT_COLORS: Record<NonNullable<Decor["lights"]>["colors"], string[]> = {
  classic: ["#d04a3f", "#3f8f55", "#3f72b8", "#e8a93c", "#a660b0"],
  yarn: YARNS.filter((y) => y.name !== "cocoa").map((y) => y.base),
};

const useStill = () => useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches, []);

/** Snow falling over the backdrop quilt, felt dots and yarn flakes; the game's panel covers it, so it only shows around the game. */
export function SnowBehind({ snow }: { snow: Decor["snow"] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const still = useStill();
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || snow === "none") return;
    type Flake = { x: number; y: number; r: number; speed: number; sway: number; phase: number; spin: number; star: boolean };
    let w = 0;
    let h = 0;
    let flakes: Flake[] = [];
    const make = (anywhere: boolean): Flake => {
      const r = 1.4 + Math.random() * 2.6;
      return {
        x: Math.random() * w,
        y: anywhere ? Math.random() * h : -10,
        r,
        speed: 10 + r * 7 + Math.random() * 8,
        sway: 6 + Math.random() * 14,
        phase: Math.random() * Math.PI * 2,
        spin: Math.random() * Math.PI,
        star: Math.random() < 0.3,
      };
    };
    const size = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      flakes = Array.from({ length: Math.round(((w * h) / 1e6) * SNOW_DENSITY[snow]) }, () => make(true));
    };
    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        const x = f.x + Math.sin(t / 1300 + f.phase) * f.sway;
        if (f.star) {
          ctx.strokeStyle = "rgba(255,255,255,.92)";
          ctx.lineWidth = 1.2;
          ctx.lineCap = "round";
          ctx.beginPath();
          for (let k = 0; k < 3; k++) {
            const a = f.spin + t / 4000 + (k * Math.PI) / 3;
            const len = f.r * 2.2;
            ctx.moveTo(x - Math.cos(a) * len, f.y - Math.sin(a) * len);
            ctx.lineTo(x + Math.cos(a) * len, f.y + Math.sin(a) * len);
          }
          ctx.stroke();
        } else {
          // A felt pom-pom: a soft shadow under a white dot.
          ctx.fillStyle = "rgba(70,85,105,.35)";
          ctx.beginPath();
          ctx.arc(x + 0.4, f.y + 0.8, f.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "rgba(255,255,255,.95)";
          ctx.beginPath();
          ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };
    size();
    if (still) {
      draw(0);
      const onResize = () => {
        size();
        draw(0);
      };
      window.addEventListener("resize", onResize);
      return () => window.removeEventListener("resize", onResize);
    }
    let last = performance.now();
    let frame = window.requestAnimationFrame(function step(now) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      for (const f of flakes) {
        f.y += f.speed * dt;
        if (f.y > h + 10) Object.assign(f, make(false));
      }
      draw(now);
      frame = window.requestAnimationFrame(step);
    });
    window.addEventListener("resize", size);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", size);
    };
  }, [snow, still]);
  if (snow === "none") return null;
  return <canvas ref={ref} aria-hidden style={{ position: "fixed", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 0 }} />;
}

/** Everything that sits on the panel's frame: the drift and the lights, which wave at the finish. Place it inside the panel. */
export function DecorFrame({ decor, finishing, seed }: { decor: Decor; finishing: boolean; seed: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const still = useStill();
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(el.getBoundingClientRect().width);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} aria-hidden style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 1 }}>
      <DecorKeyframes />
      {width > 0 && decor.drift && <TopDrift width={width} seed={seed} />}
      {width > 0 && decor.lights && <Lights width={width} lights={decor.lights} still={still} wave={finishing && !still} seed={seed} />}
    </div>
  );
}

function DecorKeyframes() {
  return (
    <GlobalStyles
      styles={{
        "@keyframes snugTwinkle": { "0%, 100%": { opacity: 0.22 }, "50%": { opacity: 0.75 } },
        "@keyframes snugChase": { "0%, 45%, 100%": { opacity: 0.12 }, "12%": { opacity: 0.95 } },
        "@keyframes snugBulbWave": { "0%": { opacity: 0.1, transform: "scale(1)" }, "30%": { opacity: 1, transform: "scale(2.8)" }, "100%": { opacity: 0.9, transform: "scale(1.5)" } },
        "@keyframes snugBulbPop": { "0%, 100%": { transform: "scale(1)" }, "35%": { transform: "scale(1.5)" } },
      }}
    />
  );
}

/** A lumpy layer of felt snow resting on the panel's top edge, with a few drips over the edge. */
function TopDrift({ width, seed }: { width: number; seed: string }) {
  const h = DRIFT_DEPTH;
  const { body, top } = useMemo(() => {
    const rng = makeRng(`drift:${seed}`);
    const x0 = 18;
    const x1 = width - 18;
    const n = Math.max(3, Math.round((x1 - x0) / 26));
    const pts: [number, number][] = [];
    for (let i = 0; i <= n; i++) pts.push([x0 + ((x1 - x0) * i) / n, i === 0 || i === n ? 1 : -h * (0.55 + 0.45 * rng.next())]);
    let top = `M${x0} 2L${pts[0]![0]} ${pts[0]![1]}`;
    for (let i = 1; i <= n; i++) {
      const [px, py] = pts[i - 1]!;
      const [cx, cy] = pts[i]!;
      top += ` Q${px} ${py} ${(px + cx) / 2} ${(py + cy) / 2}`;
    }
    top += ` L${x1} 1`;
    let body = `${top} L${x1} 3`;
    for (let x = x1 - 20 - rng.int(30); x > x0 + 14; x -= 34 + rng.int(46)) {
      const drop = 3 + rng.next() * 5;
      body += ` L${x + 5} 3 Q${x} ${3 + drop * 2} ${x - 5} 3`;
    }
    body += ` L${x0} 3Z`;
    return { body, top };
  }, [width, h, seed]);
  return (
    <svg
      width={width}
      height={h + 18}
      viewBox={`0 ${-h - 4} ${width} ${h + 18}`}
      style={{ position: "absolute", left: 0, top: -h - 4, overflow: "visible", filter: "drop-shadow(0 1.5px 1.5px rgba(30,15,8,.25))" }}
    >
      <path d={body} fill={SNOW_WHITE} stroke={SNOW_EDGE} strokeWidth={1} />
      <path d={top} fill="none" stroke={SNOW_STITCH} strokeWidth={1.3} strokeDasharray="4 3" strokeLinecap="round" transform="translate(0 3.2)" />
    </svg>
  );
}

/** A string of felt bulbs on a twisted yarn wire, pinned along the panel's top edge in scallops. */
function Lights({ width, lights, still, wave, seed }: { width: number; lights: NonNullable<Decor["lights"]>; still: boolean; wave: boolean; seed: string }) {
  const colors = LIGHT_COLORS[lights.colors];
  const x0 = 20;
  const x1 = width - 20;
  const scallops = Math.max(2, Math.round((x1 - x0) / 150));
  const sag = 11;
  const pin = -2;
  const span = (x1 - x0) / scallops;
  // Each scallop is a quadratic curve from pin to pin; its control point makes the middle hang `sag` below the pins.
  const yc = 2 * sag - pin;
  const yAt = (x: number) => {
    const u = ((x - x0) % span) / span;
    return pin * (1 - u) ** 2 + 2 * u * (1 - u) * yc + pin * u * u;
  };
  let wire = `M${x0} ${pin}`;
  for (let i = 0; i < scallops; i++) wire += ` Q${x0 + span * (i + 0.5)} ${yc} ${x0 + span * (i + 1)} ${pin}`;
  const count = Math.min(BULBS, Math.max(8, Math.round((x1 - x0) / BULB_PITCH)));
  // A shorter string lights the same share of its bulbs, so on a phone Advent adds a bulb about every other day.
  const lit = Math.ceil((lights.lit / BULBS) * count);
  const rng = makeRng(`lights:${seed}`);
  const bulbs = Array.from({ length: count }, (_, i) => {
    const x = x0 + ((i + 0.5) / count) * (x1 - x0);
    return { x, y: yAt(x), color: colors[i % colors.length]!, tilt: (rng.next() - 0.5) * 24, dur: 3.5 + rng.next() * 2, delay: -rng.next() * 5, lit: i < lit };
  });
  /** When the finish reaches bulb `i`, in step with the binding's pull. */
  const waveAt = (i: number) => WIN_DELAY_MS + (i / count) * WIN_PULL_MS * 0.9;
  const glowStyle = (i: number, b: (typeof bulbs)[number]): CSSProperties => {
    const box: CSSProperties = { transformBox: "fill-box", transformOrigin: "center" };
    if (wave) return { ...box, animation: `snugBulbWave 900ms ease-out ${waveAt(i)}ms both` };
    if (still) return { ...box, opacity: 0.55 };
    if (lights.chase) return { ...box, animation: `snugChase 2.2s ease-in-out ${((i * 2.9) / count).toFixed(2)}s infinite` };
    return { ...box, animation: `snugTwinkle ${b.dur.toFixed(2)}s ease-in-out ${b.delay.toFixed(2)}s infinite` };
  };
  return (
    <svg width={width} height={50} viewBox={`0 -20 ${width} 50`} style={{ position: "absolute", left: 0, top: -20, overflow: "visible" }}>
      <defs>
        {colors.map((c, i) => (
          <radialGradient key={c} id={`snug-glow-${i}`}>
            <stop offset="0" stopColor={c} stopOpacity={0.9} />
            <stop offset="1" stopColor={c} stopOpacity={0} />
          </radialGradient>
        ))}
      </defs>
      <path d={wire} fill="none" stroke="#2d4a35" strokeWidth={2.2} strokeLinecap="round" />
      <path d={wire} fill="none" stroke="#5d7d5f" strokeWidth={1} strokeDasharray="2.5 2.5" strokeLinecap="round" />
      {Array.from({ length: scallops + 1 }, (_, i) => (
        <circle key={i} cx={x0 + span * i} cy={pin} r={2.4} fill="#c9b48a" stroke="#7b5b3a" strokeWidth={0.8} />
      ))}
      {bulbs.map((b, i) => (
        <g key={i} transform={`translate(${b.x.toFixed(1)} ${b.y.toFixed(1)}) rotate(${b.tilt})`}>
          {b.lit && <circle cx={0} cy={8} r={9} fill={`url(#snug-glow-${i % colors.length})`} style={glowStyle(i, b)} />}
          <g style={wave && b.lit ? { transformBox: "fill-box", transformOrigin: "50% 0", animation: `snugBulbPop 600ms ease-out ${waveAt(i)}ms both` } : undefined}>
            <rect x={-2.2} y={-1} width={4.4} height={3.6} rx={0.8} fill="#2d4a35" />
            <path d="M0 2.2C4.6 3.2 5 9 0 13C-5 9 -4.6 3.2 0 2.2Z" fill={b.lit ? b.color : "#d6cfbf"} stroke="rgba(40,20,10,.35)" strokeWidth={0.8} />
            <ellipse cx={-1.6} cy={6} rx={1.1} ry={2} fill="#fff" opacity={b.lit ? 0.55 : 0.3} />
          </g>
        </g>
      ))}
    </svg>
  );
}

/**
 * The word "Snug", with a knit hat on the S when the day has one. Offsets are in em from the S's own box, measured on Caveat:
 * the S's ink runs 0.13 to 0.70 across and 0.25 to 1.02 down.
 */
export function SnugTitle({ hat }: { hat: boolean }) {
  if (!hat) return <>Snug</>;
  return (
    <>
      <span style={{ position: "relative" }}>
        S
        <svg viewBox="0 0 40 36" aria-hidden style={{ position: "absolute", width: "0.46em", left: "0.2em", top: "0.01em", transform: "rotate(-12deg)", overflow: "visible" }}>
          <path d="M5 26C5 9 35 6 35 26Z" fill="#a8483c" />
          <path d="M12 25C12 15 14 12 16 11M20 25V9M28 25C28 15 26 12 24 11" stroke="#c9645a" strokeWidth={1.6} fill="none" strokeLinecap="round" />
          <rect x={2} y={22} width={36} height={9} rx={3.5} fill="#efe6d2" stroke="rgba(40,20,10,.3)" strokeWidth={0.8} />
          <path d="M7 23.5V29.5M12 23.5V29.5M17 23.5V29.5M22 23.5V29.5M27 23.5V29.5M32 23.5V29.5" stroke="#cfc3a8" strokeWidth={1.4} strokeLinecap="round" />
          <circle cx={21} cy={6} r={5.5} fill="#efe6d2" stroke="rgba(40,20,10,.3)" strokeWidth={0.8} />
        </svg>
      </span>
      nug
    </>
  );
}

/** A small touch on the "Sewn by Bryce" label; place it inside the label. */
export function LabelDecor({ label }: { label: Decor["label"] }) {
  if (label === "holly") {
    const leaf = "M0 0C3 -4 6 -2 8 -5C9 -2 12 -3 14 -5C15 -2 18 -2 20 -4C19 0 21 2 22 3C18 3 16 6 13 5C11 7 8 6 6 8C5 5 2 4 0 0Z";
    return (
      <svg viewBox="0 0 40 30" aria-hidden style={{ position: "absolute", width: 30, left: -14, top: -12, transform: "rotate(-12deg)", overflow: "visible" }}>
        <path d={leaf} transform="translate(2 18) rotate(-20)" fill="#3f7a4a" stroke="#28502f" strokeWidth={0.9} />
        <path d={leaf} transform="translate(38 16) scale(-1 1) rotate(-14)" fill="#4d8a57" stroke="#28502f" strokeWidth={0.9} />
        <circle cx={18} cy={14} r={3.6} fill="#b93a35" stroke="#7d2420" strokeWidth={0.7} />
        <circle cx={23.5} cy={15.5} r={3.4} fill="#c8443d" stroke="#7d2420" strokeWidth={0.7} />
        <circle cx={20.5} cy={19.5} r={3.4} fill="#b93a35" stroke="#7d2420" strokeWidth={0.7} />
        <circle cx={17} cy={13} r={1} fill="#fff" opacity={0.6} />
      </svg>
    );
  }
  if (label === "snow") {
    return (
      <svg
        viewBox="0 0 100 12"
        preserveAspectRatio="none"
        aria-hidden
        style={{ position: "absolute", left: -3, right: -3, top: -7, width: "calc(100% + 6px)", height: 11, overflow: "visible", filter: "drop-shadow(0 1px 1px rgba(30,15,8,.25))" }}
      >
        <path d="M0 9Q4 2 14 4Q22 0 32 4Q42 1 52 3Q62 0 72 4Q84 1 92 4Q99 4 100 9L100 10L0 10Z" fill={SNOW_WHITE} stroke={SNOW_EDGE} strokeWidth={0.6} vectorEffect="non-scaling-stroke" />
      </svg>
    );
  }
  return null;
}
