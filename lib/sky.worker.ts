import { runSky, type FromSky, type SkyHandle, type ToSky } from "@/lib/sky";

const scope = self as unknown as { onmessage: ((e: MessageEvent<ToSky>) => void) | null; postMessage: (m: FromSky) => void };
let handle: SkyHandle | null = null;
scope.onmessage = (e) => {
  const m = e.data;
  if (m.type === "init") handle = runSky(m.canvas, m.state, { ready: () => scope.postMessage({ type: "ready" }), fail: (why) => scope.postMessage({ type: "fail", why }) });
  else if (m.type === "state") handle?.update(m.state);
  else if (m.type === "move") handle?.move(m.x, m.y);
  else if (m.type === "down") handle?.down(m.x, m.y);
  else if (m.type === "gone") handle?.gone();
  else if (handle) handle.dispose(() => self.close());
  else self.close();
};
