import WinterNight from "@/components/misc/winter/WinterNight";
import { isCompanionKind, isFigureKind } from "@/components/misc/winter/figures";
import { NONE, isSceneKind } from "@/components/misc/winter/scene";

export const metadata = { title: "Winter night" };

export default async function WinterPage({ searchParams }: { searchParams: Promise<{ scene?: string; figure?: string; companion?: string }> }) {
  const { scene, figure, companion } = await searchParams;
  return (
    <WinterNight
      initialScene={isSceneKind(scene) ? scene : "campfire"}
      figure={figure === NONE || isFigureKind(figure) ? figure : undefined}
      companion={companion === NONE || isCompanionKind(companion) ? companion : undefined}
    />
  );
}
