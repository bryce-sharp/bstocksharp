import WinterNight from "@/components/misc/winter/WinterNight";
import { isCompanionKind, isFigureKind } from "@/components/misc/winter/figures";
import { isSceneKind } from "@/components/misc/winter/scene";

export const metadata = { title: "Winter night" };

export default async function WinterPage({ searchParams }: { searchParams: Promise<{ scene?: string; figure?: string; companion?: string }> }) {
  const { scene, figure, companion } = await searchParams;
  return (
    <WinterNight
      initialScene={isSceneKind(scene) ? scene : "campfire"}
      figure={isFigureKind(figure) ? figure : undefined}
      companion={isCompanionKind(companion) ? companion : undefined}
    />
  );
}
