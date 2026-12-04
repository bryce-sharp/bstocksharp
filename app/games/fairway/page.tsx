import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GolfMockupGame } from "@/components/games/golf/GolfClient";
import { isDevSite } from "@/lib/dev";

export const metadata: Metadata = { title: "fairway.exe mockup", robots: { index: false } };

// A dev page (lib/dev) until the game is ready: only on your own machine.
export default function FairwayPage() {
  if (!isDevSite) notFound();
  return <GolfMockupGame />;
}
