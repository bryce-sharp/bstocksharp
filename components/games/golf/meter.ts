// The swing meter's rules, shared by the game and its sounds.

/** The meter runs from FLOOR to OVER: 0 is the impact line, 1 a full swing, past 1 an overswing. */
export const OVER = 1.1;
export const FLOOR = -0.14;
/** Meter units a second: up for power, then back down for accuracy. */
export const POWER_RATE = 0.95;
export const RETURN_RATE = 1.6;
/** How far from the impact line a press can stop before the miss is as big as it gets; inside PURE it is no miss at all. */
export const SWEET = 0.16;
export const PURE = 0.02;
/** The meter's four quarter marks; the aim line, the map and the meter all number them 1 to 4. */
export const QUARTERS = [0.25, 0.5, 0.75, 1];
