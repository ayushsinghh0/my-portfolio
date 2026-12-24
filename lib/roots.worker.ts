import { runRoots, type FromRoots, type RootsHandle, type ToRoots } from "@/lib/roots";

const scope = self as unknown as { onmessage: ((e: MessageEvent<ToRoots>) => void) | null; postMessage: (m: FromRoots) => void };
let handle: RootsHandle | null = null;
scope.onmessage = (e) => {
  const m = e.data;
  if (m.type === "init") {
    handle = runRoots(m.base, m.glow, m.state, (share) => scope.postMessage({ type: "grown", share }));
    if (!handle) scope.postMessage({ type: "fail" });
  } else if (m.type === "state") handle?.update(m.state);
  else if (m.type === "move") handle?.move(m.x, m.y);
  else if (m.type === "down") handle?.down(m.x, m.y);
  else handle?.scroll();
};
