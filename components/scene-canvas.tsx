"use client";

import { Roots } from "@/components/roots";
import { useStageMount } from "@/components/stage";
import type { StageSource } from "@/lib/stage-host";

/*
  The dark theme's backdrop: a near-black sky with a few stars (lib/sky.ts), under a network of living roots
  (components/roots.tsx). The sky is started, told about the page, rested and let go of exactly like the light
  scenes; a very modest machine gets it too, as a picture that does not move.

  It keeps its slow drift even when the system asks for reduced motion: it is ambient, never flashes, and the page
  would otherwise look broken on the many Windows machines that ship with animation effects switched off.
*/
const SKY: StageSource = {
  worker: () => new Worker(new URL("../lib/sky.worker.ts", import.meta.url)),
  local: () => import("@/lib/sky").then((m) => m.runSky),
  always: true,
  anywhere: true,
};

/** standby: kept ready for the dark theme while the light one is on show; the stylesheet hides it until then */
export function NightSky({ standby = false }: { standby?: boolean }) {
  const { canvasRef, key } = useStageMount(SKY, standby);
  return (
    <div className="starfield pointer-events-none fixed inset-0 z-0 overflow-hidden" data-only-dark aria-hidden="true">
      <canvas key={key} ref={canvasRef} className="scene-canvas" />
      <Roots />
    </div>
  );
}
