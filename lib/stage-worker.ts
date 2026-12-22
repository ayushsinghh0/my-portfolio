/*
  The worker's side of a scene. Each scene has a tiny entry file (lib/scenes/<name>.worker.ts) that hands its
  recipe to serveStage. The page sends the canvas once, then the pointer, the scroll and the size as they
  change; the scene is built and drawn here, off the page's own thread.
*/
import { runStage, type StageConfig, type StageEnv, type StageHandle } from "@/lib/stage-engine";

export type ToStage =
  | { type: "init"; canvas: OffscreenCanvas; env: StageEnv }
  | { type: "env"; env: Partial<StageEnv> }
  | { type: "move"; x: number; y: number }
  | { type: "down"; x: number; y: number }
  | { type: "leave" }
  | { type: "stop" };

export type FromStage = { type: "ready" } | { type: "slow" } | { type: "weak" } | { type: "fail"; why: "context" | "shader" };

export function serveStage(make: () => StageConfig) {
  const scope = self as unknown as { onmessage: ((e: MessageEvent<ToStage>) => void) | null; postMessage: (m: FromStage) => void };
  let handle: StageHandle | null = null;
  scope.onmessage = (e) => {
    const m = e.data;
    if (m.type === "init") {
      handle = runStage(m.canvas, make(), m.env, {
        ready: () => scope.postMessage({ type: "ready" }),
        fail: (why) => scope.postMessage({ type: "fail", why }),
        slow: () => scope.postMessage({ type: "slow" }),
        weak: () => scope.postMessage({ type: "weak" }),
      });
    } else if (m.type === "env") handle?.update(m.env);
    else if (m.type === "move") handle?.move(m.x, m.y);
    else if (m.type === "down") handle?.down(m.x, m.y);
    else if (m.type === "leave") handle?.leave();
    else if (handle) handle.dispose(() => self.close());
    else self.close();
  };
}
