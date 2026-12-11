import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GolfHoleLab } from "@/components/games/golf/GolfClient";
import { isDevSite } from "@/lib/dev";

export const metadata: Metadata = { title: "fairway.exe hole lab", robots: { index: false } };

// A dev page (lib/dev): only on your own machine.
export default function FairwayHoleLabPage() {
  if (!isDevSite) notFound();
  return <GolfHoleLab />;
}
