import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GolfSlopeLab } from "@/components/games/golf/GolfClient";
import { isDevSite } from "@/lib/dev";

export const metadata: Metadata = { title: "fairway.exe slope lab", robots: { index: false } };

// A dev page (lib/dev): only on your own machine.
export default function FairwaySlopeLabPage() {
  if (!isDevSite) notFound();
  return <GolfSlopeLab />;
}
