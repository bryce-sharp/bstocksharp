import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GolfMonthLab } from "@/components/games/golf/GolfClient";
import { isDevSite } from "@/lib/dev";

export const metadata: Metadata = { title: "fairway.exe month lab", robots: { index: false } };

// A dev page (lib/dev): only on your own machine.
export default function FairwayMonthLabPage() {
  if (!isDevSite) notFound();
  return <GolfMonthLab />;
}
