"use client";

import dynamic from "next/dynamic";
import { useTheme } from "next-themes";
import { Stage, type StageKind } from "@/components/stage";
import { Starfield } from "@/components/starfield";
import { useMounted } from "@/components/ui/use-mounted";

/*
  The light-mode scene behind a page. A scene's code is large (its shaders are long strings), so none of it is
  in the page: each scene is fetched by a worker of its own, only on the page and in the theme that shows it,
  and dark mode carries none at all. Until a scene is drawn, its colour wash stands in for it.
*/

export type SceneKind = "meadow" | StageKind;

function MeadowWash() {
  return <div className="meadow-stage pointer-events-none fixed inset-0 z-0" aria-hidden="true" />;
}

const Meadow = dynamic(() => import("@/components/meadow-stage").then((m) => m.MeadowStage), { ssr: false, loading: MeadowWash });

export function SceneBackdrop({ kind }: { kind: SceneKind }) {
  const mounted = useMounted();
  const { resolvedTheme } = useTheme();
  if (!mounted || resolvedTheme !== "light") return <Starfield />;
  return kind === "meadow" ? <Meadow /> : <Stage kind={kind} />;
}
