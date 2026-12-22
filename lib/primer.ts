import { judge, whenQuiet } from "@/lib/when-quiet";

/*
  The first time a browser draws a new kind of thing (a glow under a card, a masked logo, the light theme's
  shadows) its graphics chip has to be prepared for it, a tenth of a second each, and the whole page stands still
  meanwhile: that was a hitch on the first card hovered and half a second on the first switch of the light.

  So once the page is up and the reader's hand rests, a copy of it is drawn where nobody can see it: in a frame of
  the same size over the page, without scripts, all but transparent. Its cards are hovered, its light is switched,
  and then it is thrown away. Nothing of the page itself is touched. A hand that moves puts the next step off.

  Only on a computer with power to spare: a phone has no hovers and prepares far quicker, and a modest machine is
  better left alone. A computer can also be quick as the page opens and busy a second later, so it is judged again
  first, and writing the copy, a few thousandths of a second's work, is timed: one that takes long over it is
  never asked to draw it.
*/
const QUICK = 30;
const HOVER = "primed-hover";
const KEY = "ar-primed";
const STIRS = ["pointermove", "pointerdown", "wheel", "scroll", "keydown"] as const;

/** every :hover rule of the page's stylesheets again, with a class in place of :hover */
function hoverRules() {
  const out: string[] = [];
  const walk = (rules: CSSRuleList, wrap: (css: string) => string) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSStyleRule) {
        if (rule.selectorText.includes(":hover")) out.push(wrap(`${rule.selectorText.replace(/:hover/g, "." + HOVER)}{${rule.style.cssText}}`));
      } else if (rule instanceof CSSMediaRule) walk(rule.cssRules, (css) => wrap(`@media ${rule.conditionText}{${css}}`));
      else if (rule instanceof CSSSupportsRule) walk(rule.cssRules, (css) => wrap(`@supports ${rule.conditionText}{${css}}`));
      else if ("cssRules" in rule) walk((rule as CSSGroupingRule).cssRules, wrap);
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      walk(sheet.cssRules, (css) => css);
    } catch {}
  }
  return out.join("\n");
}

const frames = (n: number) =>
  new Promise<void>((resolve) => {
    // a few frames in a row on time: what was just shown has been drawn
    let last = 0;
    let even = 0;
    const began = performance.now();
    const tick = (now: number) => {
      if (last) even = now - last < 40 ? even + 1 : 0;
      last = now;
      if (even >= n || now - began > 2500) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

async function prime(rested: () => Promise<void>, stopped: () => boolean) {
  const root = document.documentElement;
  const began = performance.now();
  const copy = root.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("script, noscript, iframe, canvas, link[rel=preload], next-route-announcer").forEach((el) => el.remove());
  copy.removeAttribute("data-first");
  const still = document.createElement("style");
  still.textContent = "*,*::before,*::after{animation:none!important;transition:none!important}" + hoverRules();
  copy.querySelector("head")?.append(still);
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0;opacity:.004;pointer-events:none;z-index:2147483000";
  frame.srcdoc = "<!doctype html>" + copy.outerHTML;
  if (performance.now() - began > QUICK) return;
  const loaded = new Promise((resolve) => {
    frame.onload = resolve;
    window.setTimeout(resolve, 3000);
  });
  document.body.append(frame);
  try {
    await loaded;
    const doc = frame.contentDocument;
    if (!doc) return;
    const page = doc.documentElement;
    const cards = Array.from(doc.querySelectorAll<HTMLElement>("main .home-grid > *, main .tile, main [data-premium], .dock a, .rail a, .bulb-toggle, .gpt-dock"));
    const hover = (els: HTMLElement[], on: boolean) => {
      for (const el of els) {
        el.classList.toggle(HOVER, on);
        el.querySelectorAll("*").forEach((inner) => inner.classList.toggle(HOVER, on));
        for (let up = el.parentElement; up; up = up.parentElement) up.classList.toggle(HOVER, on);
      }
    };
    const light = () => {
      const dark = !page.classList.contains("dark");
      page.classList.toggle("dark", dark);
      page.classList.toggle("light", !dark);
      page.style.colorScheme = dark ? "dark" : "light";
    };
    const steps = [
      ...[0, 1, 2, 3].map((part) => () => hover(cards.filter((_, i) => i % 4 === part), true)),
      light,
      () => hover(cards, false),
    ];
    await frames(6);
    for (const step of steps) {
      await rested();
      if (stopped()) return;
      step();
      await frames(6);
    }
    try {
      sessionStorage.setItem(KEY, "1");
    } catch {}
  } finally {
    frame.remove();
  }
}

/** Do it once a visit, when the page has settled. Returns a function that calls it off. */
export function primeWhenQuiet() {
  const root = document.documentElement;
  try {
    if (sessionStorage.getItem(KEY)) return () => {};
  } catch {}
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return () => {};
  let off = false;
  let last = performance.now();
  let timer = 0;
  const onStir = () => {
    last = performance.now();
  };
  STIRS.forEach((type) => window.addEventListener(type, onStir, { capture: true, passive: true }));
  const rested = () =>
    new Promise<void>((resolve) => {
      const look = () => {
        if (off || (performance.now() - last > 700 && !document.hidden)) resolve();
        else timer = window.setTimeout(look, 200);
      };
      look();
    });
  const end = () => STIRS.forEach((type) => window.removeEventListener(type, onStir, true));
  const cancel = whenQuiet(() => {
    // the scenery starts at the same moment: let it have its first second
    timer = window.setTimeout(() => {
      void rested()
        .then(() => {
          judge();
          if (!off && !root.hasAttribute("data-lite")) return prime(rested, () => off);
        })
        .catch(() => {})
        .then(end);
    }, 1600);
  });
  return () => {
    off = true;
    cancel();
    window.clearTimeout(timer);
    end();
  };
}
