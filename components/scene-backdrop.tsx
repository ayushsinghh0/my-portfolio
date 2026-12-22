"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { Stage, type StageKind } from "@/components/stage";
import { Starfield } from "@/components/starfield";
import { useMounted } from "@/components/ui/use-mounted";
import type { SceneReady } from "@/lib/stage-host";
import { hasRoom } from "@/lib/tier";

/*
  The light-mode scene behind a page. A scene's code is large (its shaders are long strings), so none of it is
  in the page: each scene is fetched by a worker of its own, only on the page that shows it. Until a scene is
  drawn, its colour wash stands in for it.

  Every light scene has a sharp still of itself, so switching the theme shows it at once and the live scene fades
  in over it. A computer found to have power to spare (hasRoom) goes one further: once the scenery on show has
  been drawn and the reader has paused for a few seconds, the other theme's is built too, draws its first frames
  and then waits out of sight (the stylesheet shows each only in its own theme, so the swap happens with the
  page's colours, not a frame later). And once a reader on a computer has switched, both are kept, so switching
  back is instant. Never while the page opens: two scenes at once is what a busy laptop chokes on.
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

/** true once both themes' scenery is to be kept: see the note above */
function useBothReady(theme: string | undefined) {
  const [both, setBoth] = useState(false);
  const first = useRef(theme);
  useEffect(() => {
    if (both || document.documentElement.hasAttribute("data-lite") || window.matchMedia("(pointer: coarse)").matches) return;
    first.current ??= theme;
    if (theme && theme !== first.current) return setBoth(true);
    let drawn = false;
    const onReady = (e: Event) => {
      if (!(e as SceneReady).detail?.standby) drawn = true;
    };
    const onCalm = () => {
      if (drawn && hasRoom() && !document.hidden && document.documentElement.hasAttribute("data-calm")) setBoth(true);
    };
    window.addEventListener("scene-ready", onReady);
    window.addEventListener("calm", onCalm);
    return () => {
      window.removeEventListener("scene-ready", onReady);
      window.removeEventListener("calm", onCalm);
    };
  }, [theme, both]);
  return both;
}

export function SceneBackdrop({ kind }: { kind: SceneKind }) {
  const mounted = useMounted();
  const { resolvedTheme } = useTheme();
  const both = useBothReady(resolvedTheme);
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
