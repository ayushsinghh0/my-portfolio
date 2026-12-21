/*
  Run something once the page has finished loading, the browser has a spare moment, and it is drawing frames
  evenly again, so decoration never competes with the words and cards for the first paint. On a first visit a
  browser spends a second or two preparing its drawing for everything the page uses, and frames stall while it
  does; a scene started then would add its own preparing to those stalls. So this waits for ten even frames in
  a row (at most four seconds), which on a warmed-up browser is a sixth of a second. Returns a function that
  calls it off.

  Behind the loading screen (components/warmup.tsx) it is the other way round: the screen is there so that
  everything is built before the page is shown, so a scene starts the moment the warm-up asks for the scenery.

  modest: a scene that has a sharp still of itself to show meanwhile (a phone, a machine with little memory; see
  data-poster in app/layout.tsx). It never competes with the page: it starts a moment after the screen has
  lifted, once frames come evenly.
*/
type Warm = { scenes?: boolean; done?: boolean };

export function whenQuiet(run: () => void, { modest = false, timeout = 1500 } = {}): () => void {
  type Idle = { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
  const w = window as unknown as Idle;
  let cancelled = false;
  let idle = 0;
  let timer = 0;
  let raf = 0;
  const go = () => {
    if (!cancelled) run();
  };

  const warm = (window as unknown as { __warm?: Warm }).__warm;
  const behindScreen = !!warm && !warm.done && document.documentElement.hasAttribute("data-loading");
  if (behindScreen && !modest) {
    let started = false;
    const now = () => {
      if (started || cancelled) return;
      started = true;
      window.removeEventListener("warm-scenes", now);
      window.removeEventListener("warm-done", now);
      raf = requestAnimationFrame(go);
    };
    if (warm.scenes) now();
    else {
      window.addEventListener("warm-scenes", now);
      window.addEventListener("warm-done", now);
    }
    return () => {
      cancelled = true;
      window.removeEventListener("warm-scenes", now);
      window.removeEventListener("warm-done", now);
      cancelAnimationFrame(raf);
    };
  }

  // a frame counts as even within 40ms of the last, which a 30-frames-a-second machine also manages
  const steady = () => {
    if (cancelled) return;
    const began = performance.now();
    let last = 0;
    let even = 0;
    const tick = (now: number) => {
      if (cancelled) return;
      if (last) even = now - last < 40 ? even + 1 : 0;
      last = now;
      if (even >= 10 || now - began > 4000) go();
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  };
  const onLoad = () => {
    if (cancelled) return;
    if (w.requestIdleCallback) idle = w.requestIdleCallback(steady, { timeout });
    else timer = window.setTimeout(steady, 200);
  };
  const opened = () => {
    timer = window.setTimeout(onLoad, 900);
  };
  if (behindScreen) window.addEventListener("warm-done", opened, { once: true });
  else if (document.readyState === "complete") onLoad();
  else window.addEventListener("load", onLoad, { once: true });
  return () => {
    cancelled = true;
    window.removeEventListener("warm-done", opened);
    window.removeEventListener("load", onLoad);
    if (idle && w.cancelIdleCallback) w.cancelIdleCallback(idle);
    window.clearTimeout(timer);
    cancelAnimationFrame(raf);
  };
}
