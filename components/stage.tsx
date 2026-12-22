"use client";

import { useEffect, useRef, useState } from "react";
import { mountStage, sceneReady, type StageMount, type StageSource } from "@/lib/stage-host";

/*
  The canvas a light-mode scene is drawn on. The scene itself (its shaders, its grass and leaves) is not part
  of the page's code at all: it lives in a worker of its own, started once the page has loaded, so the page
  never waits for it. Until it is ready the wrapper shows a still of the same scene (a tiny soft picture of a
  few kilobytes, from public/posters), and if that takes a while, a small handwritten note says it is coming.
  On standby (kept ready while the dark theme is on show) it draws its first frames and then waits, hidden by
  the stylesheet, so the light theme comes up with its scene already there.
*/

export type StageKind = "valley" | "hill" | "road" | "peak" | "bloom";

const SCENES: Record<StageKind, StageSource> = {
  valley: {
    worker: () => new Worker(new URL("../lib/scenes/valley.worker.ts", import.meta.url)),
    local: () => import("@/lib/scenes/valley").then((m) => m.valleyStage),
  },
  hill: {
    worker: () => new Worker(new URL("../lib/scenes/hill.worker.ts", import.meta.url)),
    local: () => import("@/lib/scenes/hill").then((m) => m.hillStage),
  },
  road: {
    worker: () => new Worker(new URL("../lib/scenes/road.worker.ts", import.meta.url)),
    local: () => import("@/lib/scenes/road").then((m) => m.roadStage),
  },
  peak: {
    worker: () => new Worker(new URL("../lib/scenes/peak.worker.ts", import.meta.url)),
    local: () => import("@/lib/scenes/peak").then((m) => m.peakStage),
  },
  bloom: {
    worker: () => new Worker(new URL("../lib/scenes/bloom.worker.ts", import.meta.url)),
    local: () => import("@/lib/scenes/bloom").then((m) => m.bloomStage),
  },
};

export function Stage({ kind, standby = false }: { kind: StageKind; standby?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // a canvas handed to a worker cannot be taken back: if the worker cannot draw, a fresh canvas is drawn on here
  const [useWorker, setUseWorker] = useState(true);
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
    if (document.documentElement.hasAttribute("data-still")) {
      canvas.style.display = "none";
      canvas.parentElement?.setAttribute("data-failed", "");
      sceneReady(standbyRef.current);
      return;
    }
    const mount = mountStage(canvas, SCENES[kind], { useWorker, onWorkerFailed: () => setUseWorker(false), standby: standbyRef });
    mountRef.current = mount;
    return () => {
      mountRef.current = null;
      mount.stop();
    };
  }, [kind, useWorker]);

  return (
    <div className="stage pointer-events-none fixed inset-0 z-0" aria-hidden="true" data-stage={kind} data-standby={standby || undefined}>
      <canvas key={useWorker ? "worker" : "page"} ref={canvasRef} className="stage-canvas" />
      <div className="stage-veil" />
      <span className="stage-wait">
        painting the scene
        <i />
        <i />
        <i />
      </span>
    </div>
  );
}
