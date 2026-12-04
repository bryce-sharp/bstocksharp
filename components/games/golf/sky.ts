import { makeRng } from "@/components/games/daily";
import { mix, scale, type Rgb } from "@/components/misc/winter/paint";

// The day's time and weather, and how they light the hole. Colors change the mood only; every surface keeps its own characters.

export const TIMES = ["morning", "midday", "sunset", "evening", "night"] as const;
export const WEATHERS = ["clear", "cloudy", "windy", "rain", "snow"] as const;
export type TimeOfDay = (typeof TIMES)[number];
export type Weather = (typeof WEATHERS)[number];
export type Conditions = { time: TimeOfDay; weather: Weather };

/** The conditions in two words, such as "RAINY SUNSET". */
export const describeSky = (c: Conditions) => `${{ clear: "CLEAR", cloudy: "CLOUDY", windy: "WINDY", rain: "RAINY", snow: "SNOWY" }[c.weather]} ${c.time.toUpperCase()}`;

/** Midday and no wind: the driving range never changes. */
export const RANGE_SKY: Conditions = { time: "midday", weather: "clear" };

const weighted = <T,>(roll: number, items: readonly (readonly [T, number])[]): T => {
  let left = roll * items.reduce((sum, [, w]) => sum + w, 0);
  for (const [item, w] of items) if ((left -= w) < 0) return item;
  return items[items.length - 1][0];
};

/** The day's conditions, the same for everyone; snow only falls on a winter date (or a practice seed). */
export function pickConditions(seed: string): Conditions {
  const rng = makeRng(`golf-sky:${seed}`);
  const month = /^\d{4}-(\d{2})-\d{2}$/.exec(seed)?.[1];
  const winter = !month || ["12", "01", "02"].includes(month);
  const time = weighted(rng.next(), [["morning", 2], ["midday", 3], ["sunset", 2], ["evening", 1.5], ["night", 1]] as const);
  const weather = weighted(rng.next(), [["clear", 4.5], ["cloudy", 2.5], ["windy", 1.5], ["rain", 1], ["snow", winter ? 0.8 : 0]] as const);
  return { time, weather };
}

/** Miles per hour for a wind `roll` from 0 to 1: a windy day blows 15 to 25, any other day up to 13. */
export const windSpeed = (weather: Weather, roll: number) => Math.round(weather === "windy" ? 15 + roll * 10 : roll * 13);

/** How the day changes the ball, as shares of carry, of roll after landing, and of how far a putt rolls; `name` is the HUD's word for it. */
export type Effects = { carry: number; roll: number; putt: number; name: string };

const CALM: Effects = { carry: 1, roll: 1, putt: 1, name: "" };
const WEATHER_EFFECTS: Record<Weather, Effects> = {
  clear: CALM,
  cloudy: CALM,
  windy: CALM,
  rain: { carry: 1, roll: 0.45, putt: 0.85, name: "WET" },
  snow: { carry: 0.95, roll: 0.55, putt: 0.9, name: "COLD" },
};

/** The day's effects on the ball; the wind is separate, in the hole's own `wind`. */
export const effectsOf = (c: Conditions): Effects => WEATHER_EFFECTS[c.weather];

/** A sun or moon: its direction above the horizon (radians) and its color. */
export type Orb = { elevation: number; color: Rgb; moon: boolean };

/** How a time and weather light the hole: `tint` multiplies colors; far ground fades toward `haze` (at most `fog`, from `fogFrom` yd); `clouds` is sky cover. */
export type Light = {
  tint: Rgb;
  haze: Rgb;
  fog: number;
  fogFrom: number;
  skyHigh: Rgb;
  skyLow: Rgb;
  cloud: Rgb;
  clouds: number;
  stars: boolean;
  orb: Orb | null;
  snowyTrees: boolean;
};

const BASE: Record<TimeOfDay, Light> = {
  morning: {
    tint: [1, 0.96, 0.88],
    haze: [0.56, 0.54, 0.5],
    fog: 0.6,
    fogFrom: 50,
    skyHigh: [0.24, 0.34, 0.54],
    skyLow: [0.8, 0.66, 0.48],
    cloud: [1, 0.9, 0.8],
    clouds: 0.2,
    stars: false,
    orb: { elevation: 0.1, color: [1, 0.88, 0.55], moon: false },
    snowyTrees: false,
  },
  midday: {
    tint: [1, 1, 1],
    haze: [0.5, 0.53, 0.55],
    fog: 0.5,
    fogFrom: 60,
    skyHigh: [0.2, 0.36, 0.62],
    skyLow: [0.55, 0.72, 0.86],
    cloud: [0.95, 0.96, 1],
    clouds: 0.2,
    stars: false,
    orb: null,
    snowyTrees: false,
  },
  sunset: {
    tint: [1.04, 0.88, 0.74],
    haze: [0.55, 0.4, 0.36],
    fog: 0.55,
    fogFrom: 60,
    skyHigh: [0.3, 0.2, 0.46],
    skyLow: [0.95, 0.5, 0.28],
    cloud: [1, 0.66, 0.5],
    clouds: 0.25,
    stars: false,
    orb: { elevation: 0.04, color: [1, 0.56, 0.26], moon: false },
    snowyTrees: false,
  },
  evening: {
    tint: [0.74, 0.74, 0.92],
    haze: [0.3, 0.29, 0.4],
    fog: 0.55,
    fogFrom: 50,
    skyHigh: [0.08, 0.08, 0.22],
    skyLow: [0.44, 0.3, 0.5],
    cloud: [0.56, 0.46, 0.62],
    clouds: 0.2,
    stars: true,
    orb: null,
    snowyTrees: false,
  },
  night: {
    tint: [0.58, 0.64, 0.86],
    haze: [0.15, 0.18, 0.26],
    fog: 0.6,
    fogFrom: 40,
    skyHigh: [0.03, 0.04, 0.1],
    skyLow: [0.1, 0.12, 0.22],
    cloud: [0.34, 0.37, 0.48],
    clouds: 0.15,
    stars: true,
    orb: { elevation: 0.32, color: [0.92, 0.93, 0.86], moon: true },
    snowyTrees: false,
  },
};

const GRAY: Rgb = [0.5, 0.52, 0.55];

/** The light for a time and weather: grey weather dulls the colors, thickens the haze and hides the sun and stars. */
export function lightOf(c: Conditions): Light {
  const base = BASE[c.time];
  const grey = c.weather === "cloudy" ? 0.45 : c.weather === "rain" ? 0.6 : c.weather === "snow" ? 0.5 : 0;
  if (!grey) return { ...base, clouds: c.weather === "windy" ? 0.4 : base.clouds };
  const dull = (rgb: Rgb, dark: number) => scale(mix(rgb, scale(GRAY, (rgb[0] + rgb[1] + rgb[2]) / 1.55), grey), dark);
  const dark = c.weather === "rain" ? 0.78 : 0.88;
  return {
    ...base,
    tint: dull(base.tint, dark),
    haze: dull(base.haze, c.weather === "snow" ? 1.15 : 1),
    fog: Math.min(0.8, base.fog + 0.15),
    fogFrom: base.fogFrom * 0.6,
    skyHigh: dull(base.skyHigh, dark),
    skyLow: dull(base.skyLow, dark),
    cloud: dull(base.cloud, dark),
    clouds: c.weather === "cloudy" ? 0.75 : 0.95,
    stars: false,
    orb: null,
    snowyTrees: c.weather === "snow",
  };
}
