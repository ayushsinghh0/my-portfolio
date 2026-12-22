import { runRoots, type RootsHandle, type ToRoots } from "@/lib/roots";

const scope = self as unknown as { onmessage: ((e: MessageEvent<ToRoots>) => void) | null; postMessage: (m: "fail") => void };
let handle: RootsHandle | null = null;
scope.onmessage = (e) => {
  const m = e.data;
  if (m.type === "init") {
    handle = runRoots(m.base, m.glow, m.state);
    if (!handle) scope.postMessage("fail");
  } else if (m.type === "state") handle?.update(m.state);
  else if (m.type === "move") handle?.move(m.x, m.y);
  else if (m.type === "down") handle?.down(m.x, m.y);
  else handle?.scroll();
};
