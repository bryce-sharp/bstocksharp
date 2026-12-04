import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GolfSoundLab } from "@/components/games/golf/GolfClient";
import { isDevSite } from "@/lib/dev";

export const metadata: Metadata = { title: "fairway.exe sound lab", robots: { index: false } };

// A dev page (lib/dev): only on your own machine.
export default function FairwaySoundLabPage() {
  if (!isDevSite) notFound();
  return <GolfSoundLab />;
}
