"use client";

import dynamic from "next/dynamic";

// The mockup reads the window (the date and the URL) while it starts, so it only renders in the browser.
export const GolfMockupGame = dynamic(() => import("./GolfMockup"), { ssr: false });
export const GolfSoundLab = dynamic(() => import("./SoundLab"), { ssr: false });
export const GolfSlopeLab = dynamic(() => import("./SlopeLab"), { ssr: false });
export const GolfHoleLab = dynamic(() => import("./HoleLab"), { ssr: false });
