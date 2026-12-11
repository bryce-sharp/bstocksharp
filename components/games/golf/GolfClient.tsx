"use client";

import dynamic from "next/dynamic";

// The mockup and the labs read the window (the date and the URL) while they start, so they only render in the browser.
export const GolfMockupGame = dynamic(() => import("./GolfMockup"), { ssr: false });
export const GolfSoundLab = dynamic(() => import("./SoundLab"), { ssr: false });
export const GolfSlopeLab = dynamic(() => import("./SlopeLab"), { ssr: false });
export const GolfHoleLab = dynamic(() => import("./HoleLab"), { ssr: false });
export const GolfMonthLab = dynamic(() => import("./MonthLab"), { ssr: false });
