// The seasonal look for each date: the one place that decides what a day's quilt wears. No React, so the lab and checks can
// read it too. `decor.tsx` draws the result.

import { makeRng } from "../daily";

/** A full string of lights has this many bulbs (narrow screens show fewer); Advent lights one more each day. */
export const BULBS = 24;
/** The share of winter days with snow falling. */
export const SNOW_CHANCE = 0.6;
/** The share of snowy days whose snow is heavy. */
export const HEAVY_SHARE = 0.25;

export type Decor = {
  /** What the day is called in the lab. */
  name: string;
  fabrics: "everyday" | "flannel" | "frost";
  snow: "none" | "light" | "heavy";
  /** Snow lying on the panel's top edge. */
  drift: boolean;
  /** Felt bulbs along the top edge; they light up in a wave at the finish. */
  lights: { colors: "yarn" | "classic"; chase: boolean; lit: number } | null;
  /** A knit hat on the title's S. */
  hat: boolean;
  label: "plain" | "snow" | "holly";
};

/** The rules, as the lab lists them. */
export const THEME_RULES = [
  "Winter runs from December 1 to the end of February: winter flannel fabrics in December, frost in January and February, and a snow drift on the top edge every day.",
  `Snow falls on about ${Math.round(SNOW_CHANCE * 100)}% of winter days, picked from the date, so everyone gets the same weather and a reload never changes it. About ${Math.round(HEAVY_SHARE * 100)}% of snowy days are heavy.`,
  "Christmas Eve and Christmas Day always have snow; Christmas Day's is heavy.",
  `Advent (December 1 to 24): a string of ${BULBS} lights in Snug's yarn colors, twinkling slowly, with one more bulb lit each day (phones have room for about half as many bulbs, so there one lights about every other day). A knit hat on the S, and holly on the maker's label instead of snow.`,
  "Christmas Day: every bulb lit in classic colors, chasing.",
  "Lights brighten in a wave around the quilt at the finish. Nothing moves for players who turn on reduced motion.",
  "Every other day has no theme.",
];

/** The look for a puzzle's date, or null for an everyday quilt. */
export function themeFor(dateKey: string): Decor | null {
  const [, month, day] = dateKey.split("-").map(Number) as [number, number, number];
  if (month !== 12 && month !== 1 && month !== 2) return null;
  const christmas = month === 12 && day === 25;
  const eve = month === 12 && day === 24;
  const advent = month === 12 && day <= 24;
  const rng = makeRng(`snug-weather:${dateKey}`);
  const falls = rng.next() < SNOW_CHANCE;
  const heavy = rng.next() < HEAVY_SHARE;
  const snow = christmas ? "heavy" : eve || falls ? (heavy ? "heavy" : "light") : "none";
  return {
    name: christmas ? "Christmas Day" : advent ? `Advent, day ${day}` : "Winter",
    fabrics: month === 12 ? "flannel" : "frost",
    snow,
    drift: true,
    lights: christmas ? { colors: "classic", chase: true, lit: BULBS } : advent ? { colors: "yarn", chase: false, lit: day } : null,
    hat: advent || christmas,
    label: advent || christmas ? "holly" : "snow",
  };
}
