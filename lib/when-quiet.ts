/*
  Run something once the page has finished loading, the browser has a spare moment, and it is drawing frames
  evenly again, so decoration never competes with the words and cards for the first paint. On a first visit a
  browser spends a second or two preparing its drawing for everything the page uses, and frames stall while it
  does; a scene started then would add its own preparing to those stalls. So this waits for ten even frames in
  a row (at most four seconds), which on a warmed-up browser is a sixth of a second. Returns a function that
  calls it off.

  Behind the loading screen a scene starts the moment the warm-up asks for the scenery (components/warmup.tsx),
  which it does once the page itself is drawn and there is time left. On a busy machine there is none, and the
  scene waits for the screen to lift and the page to go quiet, as below.

  modest: a scene that has a sharp still of itself to show meanwhile (see data-poster in app/layout.tsx). It
  always waits for the screen to lift. The still is a finished picture, so on a machine that is struggling it can
  stand for as long as it takes for frames to come evenly.

  Setting up a scene can hold the whole browser for a moment, so it also waits until the pointer has rested and
  nothing has scrolled for half a second: a hitch nobody's hand is on is a hitch nobody sees. light: something so
  small that it need not wait for that.
*/
type Warm = { scenes?: boolean; done?: boolean };

export function whenQuiet(run: () => void, { modest = false, light = false, timeout = 1500 } = {}): () => void {
  type Idle = { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
  const w = window as unknown as Idle;
  let cancelled = false;
  let idle = 0;
  let timer = 0;
  let raf = 0;
  const go = () => {
    if (!cancelled) run();
  };

  // a frame counts as even within 40ms of the last, which a 30-frames-a-second machine also manages
  const STIRS = ["pointermove", "pointerdown", "wheel", "scroll", "keydown", "touchmove"] as const;
  let stirred = 0;
  const onStir = () => {
    stirred = performance.now();
  };
  const unhook = () => STIRS.forEach((e) => window.removeEventListener(e, onStir, true));
  const steady = () => {
    if (cancelled) return;
    if (!light) STIRS.forEach((e) => window.addEventListener(e, onStir, { passive: true, capture: true }));
    const began = performance.now();
    let last = 0;
    let even = 0;
    const tick = (now: number) => {
      if (cancelled) return;
      if (last) even = now - last < 40 ? even + 1 : 0;
      last = now;
      if ((even >= 10 && now - stirred > 500) || now - began > (modest ? 20000 : 6000)) {
        unhook();
        go();
      } else raf = requestAnimationFrame(tick);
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
  const stop = () => {
    cancelled = true;
    unhook();
    window.removeEventListener("warm-done", opened);
    window.removeEventListener("load", onLoad);
    if (idle && w.cancelIdleCallback) w.cancelIdleCallback(idle);
    window.clearTimeout(timer);
    cancelAnimationFrame(raf);
  };

  const warm = (window as unknown as { __warm?: Warm }).__warm;
  const behindScreen = !!warm && !warm.done && document.documentElement.hasAttribute("data-loading");
  if (behindScreen && !modest) {
    let started = false;
    const now = () => {
      if (started || cancelled) return;
      started = true;
      raf = requestAnimationFrame(go);
    };
    if (warm.scenes) now();
    else {
      window.addEventListener("warm-scenes", now, { once: true });
      window.addEventListener("warm-done", () => {
        if (started || cancelled) return;
        window.removeEventListener("warm-scenes", now);
        opened();
      }, { once: true });
    }
    return () => {
      window.removeEventListener("warm-scenes", now);
      stop();
    };
  }

  if (behindScreen) window.addEventListener("warm-done", opened, { once: true });
  else if (document.readyState === "complete") onLoad();
  else window.addEventListener("load", onLoad, { once: true });
  return stop;
}
