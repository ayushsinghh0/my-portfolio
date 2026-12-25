import { BrandMark } from "@/components/brand-mark";

/*
  The opening: the page stands behind a blur while the site's mark is brushed in over it, with a count from 1 to 100,
  until everything is built and running evenly. Then the blur lifts.

  The count is real. Four things report how far they are (lib/opening.ts): the page itself, what is got ready for the
  reader's hand, the scenery, and in the dark theme the roots; the last ten are for ten even frames in a row. It eases
  toward what is known and creeps a little while a long step runs, so it never jumps, never goes back, and never says
  100 before it is so.

  It must not be able to shut anyone out, so all of it is this small script in the head of the page, which needs
  nothing else to arrive: after LONGEST on screen (UNHEARD, if the page's code never came) the page opens as it is, over the scene's sharp still, and
  the rest is built carefully as it always was. It is not shown at all without scripts, nor to a reader saving data or
  on a very slow line. A Tab or Escape key opens the page at once, and a screen reader is never kept from it.
*/
export const openingScript = `
(() => {
  const root = document.documentElement;
  const line = navigator.connection || {};
  if (line.saveData || /2g/.test(line.effectiveType || "")) return;
  // the longest it may take on screen: with nothing heard from the page's code yet, and once that is at work
  const UNHEARD = 8000;
  const LONGEST = 12000;
  const parts = root.classList.contains("dark") ? { page: 25, hands: 15, scene: 20, roots: 30 } : { page: 25, hands: 15, scene: 50 };
  const got = {};
  let cover = null;
  let shown = 1;
  let drawn = 0;
  let known = 0;
  let since = 0;
  let spent = 0;
  let clocked = performance.now();
  let unseen = document.hidden;
  let last = 0;
  let even = 0;
  let waited = 0;
  let full = 0;
  const off = [];
  const on = (type, run, options) => {
    addEventListener(type, run, options);
    off.push(() => removeEventListener(type, run, options));
  };
  const open = () => {
    if (root.dataset.opening !== "1") return;
    root.dataset.opening = 2;
    off.forEach((stop) => stop());
    // what is written and grown as the page opens was played behind the blur: again, for the reader
    try {
      for (const a of document.getAnimations()) {
        if (!/^(sign-pen|ink-draw|stem-grow|leaf-out|flower-out)$/.test(a.animationName || "")) continue;
        a.currentTime = 0;
        a.play();
      }
    } catch {}
    dispatchEvent(new Event("opened"));
    setTimeout(() => root.removeAttribute("data-opening"), 900);
  };
  window.__opening = (part, share) => {
    got[part] = Math.max(got[part] || 0, Math.min(1, share));
  };
  const limit = () => (got.hands || got.scene || got.roots ? LONGEST : UNHEARD);
  // The time on screen goes by the clock, not by the frames: a machine with no time to draw them must not make the
  // limit longer. Should no frame come at all, the page is opened from here.
  const clock = () => {
    const now = performance.now();
    if (!unseen) spent += now - clocked;
    clocked = now;
    unseen = document.hidden;
    if (spent > limit() + 1500) open();
  };
  const tick = (now) => {
    if (root.dataset.opening !== "1") return;
    requestAnimationFrame(tick);
    const gap = last ? now - last : 16;
    const dt = Math.min(gap, 1000);
    last = now;
    let sum = 0;
    let all = true;
    for (const part in parts) {
      sum += parts[part] * (got[part] || 0);
      if (!(got[part] >= 1)) all = false;
    }
    if (all) {
      waited += dt;
      even = gap < 40 ? even + 1 : 0;
      sum += Math.min(9, even);
    }
    if (sum > known) {
      known = sum;
      since = now;
    }
    const done = (all && (even >= 10 || waited > 1500)) || spent > limit();
    const goal = done ? 100 : known + (99 - known) * 0.3 * (1 - Math.exp((since - now) / 2500));
    // (never back: what is known may still be behind where the creep has got to)
    shown = Math.max(shown, Math.min(goal, shown + Math.max(0, (goal - shown) * (1 - Math.exp(-dt / 170)), done ? dt * 0.14 : 0)));
    const n = Math.floor(shown);
    if (n !== drawn && (cover = cover || document.getElementById("opening"))) {
      drawn = n;
      cover.style.setProperty("--done", n);
      if (n % 5 === 0) cover.setAttribute("aria-valuenow", n);
    }
    if (shown >= 100) {
      if (!full) full = now;
      else if (now - full > 180) open();
    }
  };
  root.dataset.opening = 1;
  on("DOMContentLoaded", () => window.__opening("page", 0.4));
  on("load", () => window.__opening("page", 1));
  on("keydown", (e) => (e.key === "Tab" || e.key === "Escape") && open(), true);
  on("wheel", (e) => e.preventDefault(), { passive: false });
  on("visibilitychange", clock, true);
  const beat = setInterval(clock, 250);
  off.push(() => clearInterval(beat));
  requestAnimationFrame(tick);
})();
`;

/** suppressHydrationWarning: the script above has already moved the count on by the time React arrives */
export function Opening() {
  return (
    <div id="opening" role="progressbar" aria-label="Opening the page" aria-valuemin={1} aria-valuemax={100} aria-valuenow={1} suppressHydrationWarning>
      <BrandMark draw className="opening-mark" />
      {/* what the first press on a card needs of the graphics chip (.opening-press in globals.css) */}
      <span className="opening-press" aria-hidden>
        <i />
        <i />
      </span>
      <span className="opening-press" aria-hidden>
        <svg width="60" height="30" fill="none" stroke="rgba(128,128,128,0.012)" strokeWidth="4" strokeLinecap="round">
          <path d="M4 4h0M12 4h0M20 12h0M28 20h0" />
        </svg>
      </span>
    </div>
  );
}
