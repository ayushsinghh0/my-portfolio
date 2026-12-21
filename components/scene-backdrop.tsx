"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Stage, type StageKind } from "@/components/stage";
import { Starfield } from "@/components/starfield";
import { useMounted } from "@/components/ui/use-mounted";
import type { SceneReady } from "@/lib/stage-host";

/*
  The light-mode scene behind a page. A scene's code is large (its shaders are long strings), so none of it is
  in the page: each scene is fetched by a worker of its own, only on the page that shows it. Until a scene is
  drawn, its colour wash stands in for it.

  So that switching the theme is instant, a capable computer keeps the other theme's scenery ready too: once the
  scenery on show has been drawn, the other one is built, draws its first frames and then waits out of sight
  (the stylesheet shows each only in its own theme, so the swap happens with the page's colours, not a frame
  later). Phones and modest machines build only what is on show, as before.
*/

export type SceneKind = "meadow" | StageKind;

function MeadowWash() {
  return (
    <div className="scene-wash meadow-stage pointer-events-none fixed inset-0 z-0" aria-hidden="true">
      <div className="meadow-veil" />
    </div>
  );
}

/** The frame of the light scene with its still picture and no canvas. It is part of the page the server sends, so
 *  the scene is behind the words from the first paint, before any code has arrived; in the dark theme the
 *  stylesheet leaves it out, and the picture is not even fetched. */
function Wash({ kind }: { kind: SceneKind }) {
  if (kind === "meadow") return <MeadowWash />;
  return (
    <div className="scene-wash stage pointer-events-none fixed inset-0 z-0" aria-hidden="true" data-stage={kind}>
      <div className="stage-veil" />
    </div>
  );
}

const Meadow = dynamic(() => import("@/components/meadow-stage").then((m) => m.MeadowStage), { ssr: false, loading: MeadowWash });

/** true once the scenery on show is drawn, on a machine with room for both themes' scenery */
function useBothReady() {
  const [both, setBoth] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    if (root.hasAttribute("data-lite") || root.hasAttribute("data-still") || window.matchMedia("(pointer: coarse)").matches) return;
    const onReady = (e: Event) => {
      if (!(e as SceneReady).detail?.standby) setBoth(true);
    };
    window.addEventListener("scene-ready", onReady);
    return () => window.removeEventListener("scene-ready", onReady);
  }, []);
  return both;
}

export function SceneBackdrop({ kind }: { kind: SceneKind }) {
  const mounted = useMounted();
  const { resolvedTheme } = useTheme();
  const both = useBothReady();
  // the scenery outlives the page (components/shell.tsx); a scene of its own needs a canvas of its own, hence the key
  // the same two places on every render (dark scenery first, then light), so nothing is rebuilt when the theme
  // switches or the other one is added
  const light = mounted && resolvedTheme === "light";
  return (
    <>
      {!light || both ? <Starfield onlyDark standby={light} /> : null}
      {!mounted ? <Wash kind={kind} /> : light || both ? kind === "meadow" ? <Meadow standby={!light} /> : <Stage key={kind} kind={kind} standby={!light} /> : null}
    </>
  );
}
