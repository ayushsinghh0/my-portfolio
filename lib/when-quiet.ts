import { lowerTier, markRoom } from "@/lib/tier";

/*
  Run something once the page has finished loading, the browser has a spare moment, and it is drawing frames
  evenly again, so decoration never competes with the words and cards for the first paint. On a first visit a
  browser spends a moment preparing its drawing for everything the page uses, and frames stall while it does; a
  scene started then would add its own preparing to those stalls. Ten even frames in a row, a sixth of a second,
  say that it is over. Returns a function that calls it off.

  Setting up a scene can hold the whole browser for a moment, so it also waits until the pointer has rested and
  nothing has scrolled for half a second: a hitch nobody's hand is on is a hitch nobody sees. light: something so
  small that it need not wait for that.

  Nothing is waited for longer than two seconds. If by then most frames still come late, the computer has its
  hands full with something else: a live scene would hold it up altogether. Its sharp still, a finished picture,
  goes on standing in for it, and the question is asked again now and then, so the scene comes when there is room.

  Each time, the machine is judged by how late its own timers have run since the page opened (__late, counted for
  the first seconds from the head of the page in app/layout.tsx): one that was quick at first and is busy now is
  found out the next time something asks.
*/
const LONGEST = 2000;
const AGAIN = 6000;
// by now the opening is taken to be over, whatever the page says
const OPENED = 6000;
// a phone keeps up under 250; one four times slower comes to about 700, six times about 1300, ten times 2300. A
// computer has more to set up and is busier while it does
const MODEST = { touch: 450, desk: 900 };
const SLOW = 1700;
// and one with 2 GB, whose chip is seldom better than the rest of it, has to be quicker than that
const SLOW_SMALL = 700;

const SIGNS = ["pointermove", "pointerdown", "wheel", "scroll", "keydown", "touchmove"] as const;

/** Run something at the first sign of a reader: a move, a scroll, a key. What only gets ready for a hand (the hover
 *  rehearsal, the sound for the first click) is not worth a moment of the page's opening. Returns a function that
 *  calls it off. */
export function whenSomeoneStirs(run: () => void): () => void {
  const off = () => SIGNS.forEach((type) => window.removeEventListener(type, first, true));
  function first() {
    off();
    run();
  }
  SIGNS.forEach((type) => window.addEventListener(type, first, { capture: true, passive: true }));
  return off;
}

let heldUntil = 0;
/** Something is moving over the whole page for a moment: nothing is begun until it is over, or `longest` ms have passed.
 *  Returns what says that it is over. */
export function holdQuiet(longest: number) {
  const until = (heldUntil = performance.now() + longest);
  return () => {
    if (heldUntil === until) heldUntil = 0;
  };
}

let judged = false;
export function judge() {
  const late = (window as unknown as { __late?: number }).__late ?? 0;
  const kind = window.matchMedia("(pointer: coarse)").matches ? "touch" : "desk";
  // Only a phone that says itself that it is a modest one goes back to still pictures for this. Anything else may just
  // have been busy for a moment: its scene finds out what the machine can draw before it is shown (lib/pace.ts).
  const small = ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4) <= 2;
  if (late > (small ? SLOW_SMALL : SLOW) && kind === "touch" && document.documentElement.hasAttribute("data-lite")) lowerTier("low", false);
  else if (late > MODEST[kind]) lowerTier("mid", false);
  else if (!judged && kind === "desk" && late < 250) markRoom();
  judged = true;
}

export function whenQuiet(run: () => void, { light = false } = {}): () => void {
  type Idle = { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
  const w = window as unknown as Idle;
  let cancelled = false;
  let idle = 0;
  let timer = 0;
  let raf = 0;

  let stirred = 0;
  const onStir = () => {
    stirred = performance.now();
  };
  const unhook = () => SIGNS.forEach((e) => window.removeEventListener(e, onStir, true));
  const steady = () => {
    if (cancelled) return;
    // not before the opening is over (data-first in app/layout.tsx): its few frames all come late in a new browser,
    // and counting those made a quick computer look overloaded, now and then, and its scene come six seconds late
    if (document.documentElement.hasAttribute("data-first") && performance.now() < OPENED) return void (timer = window.setTimeout(steady, 60));
    if (performance.now() < heldUntil) return void (timer = window.setTimeout(steady, 60));
    judge();
    if (!light) SIGNS.forEach((e) => window.addEventListener(e, onStir, { passive: true, capture: true }));
    const began = performance.now();
    let last = 0;
    let even = 0;
    let seen = 0;
    let late = 0;
    const tick = (now: number) => {
      if (cancelled) return;
      if (last) {
        seen++;
        // a frame counts as even within 40ms of the last, which a 30-frames-a-second machine also manages
        even = now - last < 40 ? even + 1 : 0;
        if (now - last > 60) late++;
      }
      last = now;
      const over = now - began > LONGEST;
      if (!over && (even < 10 || now - stirred < 500)) raf = requestAnimationFrame(tick);
      else {
        unhook();
        if (over && !light && late > seen / 2) timer = window.setTimeout(steady, AGAIN);
        else run();
      }
    };
    raf = requestAnimationFrame(tick);
  };
  const onLoad = () => {
    if (cancelled) return;
    if (w.requestIdleCallback) idle = w.requestIdleCallback(steady, { timeout: 1000 });
    else timer = window.setTimeout(steady, 200);
  };
  if (document.readyState === "complete") onLoad();
  else window.addEventListener("load", onLoad, { once: true });
  return () => {
    cancelled = true;
    unhook();
    window.removeEventListener("load", onLoad);
    if (idle && w.cancelIdleCallback) w.cancelIdleCallback(idle);
    window.clearTimeout(timer);
    cancelAnimationFrame(raf);
  };
}
