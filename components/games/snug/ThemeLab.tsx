"use client";

// Theme lab: what any date's quilt wears, from the same rules the game uses (`themes.ts`). Pick a day on the winter
// calendar or any date, and see it on a real test quilt at phone and computer sizes. The previews are frames of
// /embed/snug/themes, which read the picked date from localStorage and follow every change.

import { useEffect, useState, type ReactNode } from "react";
import { addDays, formatLongDate, localDateKey, weekday } from "../daily";
import { BINDING, FLANNEL_FABRICS, FROST_FABRICS } from "./quilt";
import { Btn, FONT, INK, PanelStitches, QuiltBackdrop, SCRIPT, panelStyle } from "./parts";
import { SNUG_FONTS } from "./fonts";
import { BULBS, THEME_RULES, themeFor, type Decor } from "./themes";
import { SnugPlayground } from "./Snug";

const DATE_KEY = "snug.themeLab.date";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function loadDate(): string {
  try {
    const v = localStorage.getItem(DATE_KEY);
    if (v && DATE_RE.test(v)) return v;
  } catch {
    // Storage can be blocked; fall through to today.
  }
  return localDateKey();
}

/** One sentence for what a day wears. */
function describe(decor: Decor | null): string {
  if (!decor) return "No theme: the everyday quilt.";
  const parts = [
    decor.fabrics === "flannel" ? "winter flannel fabrics" : "frost fabrics",
    decor.snow === "none" ? "no snow falling" : `${decor.snow} snow falling`,
    decor.drift ? "a drift on the top edge" : "",
    decor.lights
      ? `${decor.lights.lit === BULBS ? "all" : decor.lights.lit} of ${BULBS} ${decor.lights.colors === "yarn" ? "yarn-color" : "classic"} bulbs lit, ${decor.lights.chase ? "chasing" : "twinkling"}`
      : "",
    decor.hat ? "a knit hat on the S" : "",
    `${decor.label} on the label`,
  ].filter(Boolean);
  return `${decor.name}: ${parts.join(", ")}.`;
}

/** The test quilt inside each preview frame: wears the picked date's look and follows the lab as it changes. */
export function ThemeStage() {
  const [date, setDate] = useState(loadDate);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === DATE_KEY) setDate(loadDate());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  return (
    <div className={SNUG_FONTS}>
      <SnugPlayground quickHelp decor={themeFor(date)} />
    </div>
  );
}

type View = "both" | "phone" | "computer";

export function ThemeLab() {
  const [date, setDate] = useState(loadDate);
  const [view, setView] = useState<View>("both");
  const [round, setRound] = useState(0);
  const today = localDateKey();
  // The coming winter, or the one under way: December to February.
  const [ty, tm] = today.split("-").map(Number) as [number, number];
  const winterYear = tm <= 2 ? ty - 1 : ty;
  const months: [number, number][] = [
    [winterYear, 12],
    [winterYear + 1, 1],
    [winterYear + 1, 2],
  ];

  const pick = (key: string) => {
    if (!DATE_RE.test(key)) return;
    setDate(key);
    try {
      localStorage.setItem(DATE_KEY, key);
    } catch {
      // Storage can be blocked; then the previews keep the date they opened with.
    }
  };

  return (
    <div className={SNUG_FONTS} style={{ fontFamily: FONT, color: INK, display: "grid", gap: 24 }}>
      <QuiltBackdrop dateKey="2026-09-15" />
      <section style={{ ...panelStyle, width: "100%" }}>
        <PanelStitches seed="theme-head" />
        <h1 style={{ fontFamily: SCRIPT, fontSize: 44, margin: 0, color: BINDING }}>Theme lab</h1>
        <p style={{ fontSize: 14, opacity: 0.8, margin: "6px 0 10px", maxWidth: 760 }}>
          Every quilt wears the look of its own date, from one set of rules. Pick a day to see it below; &ldquo;Fill it&rdquo; finishes a
          quilt at once so you can see the finish.
        </p>
        <h2 style={{ fontFamily: SCRIPT, fontSize: 28, margin: "4px 0 2px", color: BINDING }}>The rules</h2>
        <ul style={{ fontSize: 14, margin: 0, paddingLeft: 20, display: "grid", gap: 4, maxWidth: 900 }}>
          {THEME_RULES.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </section>

      <section style={{ ...panelStyle, width: "100%" }}>
        <PanelStitches seed="theme-days" />
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
          <h2 style={{ fontFamily: SCRIPT, fontSize: 32, margin: 0, color: BINDING, marginRight: 8 }}>{formatLongDate(date)}</h2>
          <Btn small tight onClick={() => pick(addDays(date, -1))} label="Previous day">
            &lsaquo;
          </Btn>
          <Btn small tight onClick={() => pick(addDays(date, 1))} label="Next day">
            &rsaquo;
          </Btn>
          <Btn small tight onClick={() => pick(today)}>
            Today
          </Btn>
          <input type="date" value={date} onChange={(e) => pick(e.target.value)} style={{ fontFamily: "inherit", fontSize: 14, padding: "3px 6px", borderRadius: 8, border: `1.5px solid ${BINDING}` }} />
        </div>
        <p style={{ fontSize: 15, margin: "6px 0 14px" }}>{describe(themeFor(date))}</p>
        <div style={{ display: "grid", gap: 18, gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
          {months.map(([y, m]) => (
            <Month key={`${y}-${m}`} year={y} month={m} picked={date} today={today} onPick={pick} />
          ))}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "center", marginTop: 12, fontSize: 13, opacity: 0.8 }}>
          <Key mark={<Flake size={9} />}>light snow</Key>
          <Key mark={<Flake size={13} />}>heavy snow</Key>
          <Key mark={<Bulb lit />}>lights, with how many are lit</Key>
          <Key mark={<Swatch color={FLANNEL_FABRICS.colors[0]!} />}>flannel</Key>
          <Key mark={<Swatch color={FROST_FABRICS.colors[0]!} />}>frost</Key>
        </div>
      </section>

      <section style={{ ...panelStyle, width: "100%", display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <PanelStitches seed="theme-view" />
        {(["both", "phone", "computer"] as const).map((v) => (
          <Btn key={v} small tight primary={view === v} onClick={() => setView(v)}>
            {v === "both" ? "Phone and computer" : v === "phone" ? "Phone" : "Computer"}
          </Btn>
        ))}
        <span style={{ flex: 1 }} />
        <Btn onClick={() => setRound((n) => n + 1)}>Reset the quilts</Btn>
      </section>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "flex-start", justifyContent: "center" }}>
        {view !== "computer" && <Preview key={`phone-${round}`} name="Phone, 390 by 844" width={390} height={844} />}
        {view !== "phone" && <Preview key={`computer-${round}`} name="Computer" width={1100} height={800} grow />}
      </div>
    </div>
  );
}

/** One month of the winter calendar: each day's snow, lights and fabric at a glance. */
function Month({ year, month, picked, today, onPick }: { year: number; month: number; picked: string; today: string; onPick: (key: string) => void }) {
  const first = `${year}-${String(month).padStart(2, "0")}-01`;
  const days: string[] = [];
  for (let d = first; d.slice(0, 7) === first.slice(0, 7); d = addDays(d, 1)) days.push(d);
  const snowy = days.filter((d) => themeFor(d)?.snow !== "none").length;
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 4 }}>
        <span style={{ fontFamily: SCRIPT, fontSize: 24, color: BINDING }}>
          {MONTHS[month - 1]} {year}
        </span>
        <span style={{ fontSize: 12, opacity: 0.7 }}>
          snow on {snowy} of {days.length} days
        </span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 3 }}>
        {["S", "M", "T", "W", "T", "F", "S"].map((w, i) => (
          <div key={i} style={{ fontSize: 11, textAlign: "center", opacity: 0.6 }}>
            {w}
          </div>
        ))}
        {Array.from({ length: weekday(first) }, (_, i) => (
          <div key={`gap${i}`} />
        ))}
        {days.map((d) => {
          const decor = themeFor(d);
          const fabric = decor?.fabrics === "flannel" ? FLANNEL_FABRICS.colors[0]! : FROST_FABRICS.colors[0]!;
          const on = d === picked;
          return (
            <button
              key={d}
              type="button"
              onClick={() => onPick(d)}
              title={describe(decor)}
              style={{
                position: "relative",
                height: 44,
                padding: "2px 3px",
                borderRadius: 6,
                cursor: "pointer",
                fontFamily: "inherit",
                color: "inherit",
                textAlign: "left",
                background: on ? "rgba(246,196,69,.35)" : "rgba(255,255,255,.55)",
                border: `1.5px ${d === today ? "solid" : "dashed"} ${on ? BINDING : "rgba(123,59,46,.25)"}`,
                borderTop: `4px solid ${fabric}`,
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 600 }}>{Number(d.slice(8))}</span>
              {decor && decor.snow !== "none" && (
                <span style={{ position: "absolute", right: 3, top: 3 }}>
                  <Flake size={decor.snow === "heavy" ? 13 : 9} />
                </span>
              )}
              {decor?.lights && (
                <span style={{ position: "absolute", left: 3, bottom: 2, display: "flex", alignItems: "center", gap: 2, fontSize: 10 }}>
                  <Bulb lit color={decor.lights.colors === "classic" ? "#d04a3f" : "#58a6d4"} />
                  {decor.lights.lit}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Flake({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="-6 -6 12 12" aria-hidden style={{ display: "block" }}>
      <path d="M0 -5V5M-4.3 -2.5L4.3 2.5M-4.3 2.5L4.3 -2.5" stroke="#5b7a99" strokeWidth={1.4} strokeLinecap="round" />
    </svg>
  );
}

function Bulb({ lit, color = "#e8a93c" }: { lit: boolean; color?: string }) {
  return (
    <svg width={8} height={11} viewBox="-5 -1 10 14" aria-hidden style={{ display: "block" }}>
      <rect x={-2.2} y={-1} width={4.4} height={3.6} rx={0.8} fill="#2d4a35" />
      <path d="M0 2.2C4.6 3.2 5 9 0 13C-5 9 -4.6 3.2 0 2.2Z" fill={lit ? color : "#d6cfbf"} />
    </svg>
  );
}

function Swatch({ color }: { color: string }) {
  return <span style={{ display: "block", width: 14, height: 4, borderRadius: 2, background: color }} />;
}

function Key({ mark, children }: { mark: ReactNode; children: ReactNode }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
      {mark}
      {children}
    </span>
  );
}

/** One preview frame: its own window size, so the game lays out exactly as it would on that screen. */
function Preview({ name, width, height, grow }: { name: string; width: number; height: number; grow?: boolean }) {
  return (
    <figure style={{ margin: 0, flex: grow ? "1 1 600px" : "0 0 auto", maxWidth: grow ? width : undefined, display: "grid", gap: 6 }}>
      <figcaption style={{ fontFamily: SCRIPT, fontSize: 24, color: "#fff6e6", textShadow: "0 1px 3px rgba(30,15,8,.7)" }}>{name}</figcaption>
      <iframe
        src="/embed/snug/themes"
        title={`Theme preview, ${name}`}
        style={{ width: grow ? "100%" : width, height, border: 0, borderRadius: grow ? 14 : 36, boxShadow: "0 0 0 6px #2b1a12, 0 18px 50px rgba(30,15,8,.55)", background: "#8a6a55" }}
      />
    </figure>
  );
}
