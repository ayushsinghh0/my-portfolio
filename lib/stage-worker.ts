/*
  The worker's side of a scene. Each scene has a tiny entry file (lib/scenes/<name>.worker.ts, lib/sky.worker.ts)
  that hands what draws it to serve. The page sends the canvas once, then the pointer, the scroll and the size as
  they change; the scene is built and drawn here, off the page's own thread.
*/
import type { StageEnv, StageHandle, StageRun } from "@/lib/stage-engine";

export type ToStage =
  | { type: "init"; canvas: OffscreenCanvas; env: StageEnv }
  | { type: "env"; env: Partial<StageEnv> }
  | { type: "move"; x: number; y: number }
  | { type: "down"; x: number; y: number }
  | { type: "leave" }
  | { type: "stop" };

export type FromStage = { type: "ready" } | { type: "progress"; share: number } | { type: "slow" } | { type: "weak" } | { type: "lost" } | { type: "fail"; why: "context" | "shader" };

export function serve(run: StageRun) {
  const scope = self as unknown as { onmessage: ((e: MessageEvent<ToStage>) => void) | null; postMessage: (m: FromStage) => void };
  let handle: StageHandle | null = null;
  scope.onmessage = (e) => {
    const m = e.data;
    if (m.type === "init") {
      handle = run(m.canvas, m.env, {
        ready: () => scope.postMessage({ type: "ready" }),
        progress: (share) => scope.postMessage({ type: "progress", share }),
        fail: (why) => scope.postMessage({ type: "fail", why }),
        slow: () => scope.postMessage({ type: "slow" }),
        weak: () => scope.postMessage({ type: "weak" }),
        lost: () => scope.postMessage({ type: "lost" }),
      });
    } else if (m.type === "env") handle?.update(m.env);
    else if (m.type === "move") handle?.move(m.x, m.y);
    else if (m.type === "down") handle?.down(m.x, m.y);
    else if (m.type === "leave") handle?.leave();
    else if (handle) handle.dispose(() => self.close());
    else self.close();
  };
}
