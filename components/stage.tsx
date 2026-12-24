"use client";

import { useEffect, useRef, useState } from "react";
import { mountStage, sceneReady, type StageMount, type StageSource } from "@/lib/stage-host";
import type { StageConfig } from "@/lib/stage-engine";

/*
  The canvas a light-mode scene is drawn on. The scene itself (its shaders, its grass and leaves) is not part
  of the page's code at all: it lives in a worker of its own, started once the page has loaded, so the page
  never waits for it. Until it is ready the wrapper shows a still of the same scene (a tiny soft picture of a
  few kilobytes, from public/posters).
  On standby (kept ready while the dark theme is on show) it draws its first frames and then waits, hidden by
  the stylesheet, so the light theme comes up with its scene already there.
*/

export type StageKind = "valley" | "hill" | "road" | "peak" | "bloom" | "meadow";

const recipe = (load: () => Promise<() => StageConfig>) => () => Promise.all([load(), import("@/lib/stage-engine")]).then(([make, { stageRun }]) => stageRun(make));

const SCENES: Record<StageKind, StageSource> = {
  valley: {
    worker: () => new Worker(new URL("../lib/scenes/valley.worker.ts", import.meta.url)),
    local: recipe(() => import("@/lib/scenes/valley").then((m) => m.valleyStage)),
  },
  hill: {
    worker: () => new Worker(new URL("../lib/scenes/hill.worker.ts", import.meta.url)),
    local: recipe(() => import("@/lib/scenes/hill").then((m) => m.hillStage)),
  },
  road: {
    worker: () => new Worker(new URL("../lib/scenes/road.worker.ts", import.meta.url)),
    local: recipe(() => import("@/lib/scenes/road").then((m) => m.roadStage)),
  },
  peak: {
    worker: () => new Worker(new URL("../lib/scenes/peak.worker.ts", import.meta.url)),
    local: recipe(() => import("@/lib/scenes/peak").then((m) => m.peakStage)),
  },
  bloom: {
    worker: () => new Worker(new URL("../lib/scenes/bloom.worker.ts", import.meta.url)),
    local: recipe(() => import("@/lib/scenes/bloom").then((m) => m.bloomStage)),
  },
  meadow: {
    worker: () => new Worker(new URL("../lib/scenes/meadow.worker.ts", import.meta.url)),
    local: () => import("@/lib/scenes/meadow").then((m) => m.runMeadow),
  },
};

/** how often a scene whose graphics the browser took away is begun again before its still picture stays */
const AGAIN = 3;

/** A canvas handed to a worker cannot be taken back. So a scene that must begin again (its worker could not draw, or
 *  the browser took its graphics away) does so on a fresh canvas: `key` is that canvas's. */
export function useStageMount(source: StageSource, standby: boolean) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [useWorker, setUseWorker] = useState(true);
  const [round, setRound] = useState(0);
  const standbyRef = useRef(standby);
  const mountRef = useRef<StageMount | null>(null);

  useEffect(() => {
    standbyRef.current = standby;
    mountRef.current?.sync();
  }, [standby]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // a machine with very little memory keeps the sharp still of the scene (the stylesheet swaps it in), and
    // nothing is started at all
    if (document.documentElement.hasAttribute("data-still") && !source.always) {
      canvas.style.display = "none";
      canvas.parentElement?.setAttribute("data-failed", "");
      sceneReady(standbyRef.current);
      return;
    }
    const mount = mountStage(canvas, source, {
      useWorker,
      onWorkerFailed: () => setUseWorker(false),
      onLost: () => {
        if (round >= AGAIN) return false;
        setRound(round + 1);
        return true;
      },
      standby: standbyRef,
    });
    mountRef.current = mount;
    return () => {
      mountRef.current = null;
      mount.stop();
    };
  }, [source, useWorker, round]);

  return { canvasRef, key: `${useWorker ? "worker" : "page"}-${round}` };
}

export function Stage({ kind, standby = false }: { kind: StageKind; standby?: boolean }) {
  const { canvasRef, key } = useStageMount(SCENES[kind], standby);
  // About's meadow has a frame of its own in the stylesheet, from before the scenes shared one
  const frame = kind === "meadow" ? "meadow" : "stage";
  return (
    <div className={`${frame === "meadow" ? "meadow-stage" : "stage"} pointer-events-none fixed inset-0 z-0`} aria-hidden="true" data-stage={kind} data-standby={standby || undefined}>
      <canvas key={key} ref={canvasRef} className={`${frame}-canvas`} />
      <div className={`${frame}-veil`} />
    </div>
  );
}
