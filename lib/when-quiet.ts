/*
  Run something once the page has finished loading and the browser has a spare moment, so decoration never
  competes with the words and cards for the first paint. Returns a function that calls it off.
*/
export function whenQuiet(run: () => void, timeout = 1500): () => void {
  type Idle = { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
  const w = window as unknown as Idle;
  let cancelled = false;
  let idle = 0;
  let timer = 0;
  const go = () => {
    if (!cancelled) run();
  };
  const onLoad = () => {
    if (cancelled) return;
    if (w.requestIdleCallback) idle = w.requestIdleCallback(go, { timeout });
    else timer = window.setTimeout(go, 200);
  };
  if (document.readyState === "complete") onLoad();
  else window.addEventListener("load", onLoad, { once: true });
  return () => {
    cancelled = true;
    window.removeEventListener("load", onLoad);
    if (idle && w.cancelIdleCallback) w.cancelIdleCallback(idle);
    window.clearTimeout(timer);
  };
}
