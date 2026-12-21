"use client";

import { useEffect } from "react";
import type { SceneReady } from "@/lib/stage-host";

/*
  What the loading screen is for. On a first visit a browser has to prepare its drawing for every kind of thing
  a page shows (a gradient, a blur, a masked logo, a glow under a card), and the screen freezes for a moment each
  time it meets a new one: that is why a page can feel slow for its first minutes and fine afterwards. So
  behind the loading screen (components/loader.tsx, counted by the head script in app/layout.tsx) the page is
  shown to the browser piece by piece, its scenery is started, both themes and every hover state are drawn once,
  and the other theme's scenery is built and set waiting. Once the count reaches a hundred all of that is done
  and the page simply works. A step that is still going when the time is up is undone and left: the screen never
  stays longer than its few seconds.
*/

type Warm = {
  goal: number;
  done: boolean;
  scenes: boolean;
  at: (goal: number, soft: number, label?: string) => void;
  finish: () => void;
};

// the steps stop starting a little before the screen's limit (app/layout.tsx), so the last of them has drawn
// before it lifts
const STOP_BY = 3000;

const frame = () => new Promise<number>((r) => requestAnimationFrame(r));

/** a few frames in a row drawn on time: the browser has caught up with what it was just shown */
function settle(warm: Warm, longest = 1000) {
  return new Promise<void>((resolve) => {
    const began = performance.now();
    let last = 0;
    let even = 0;
    let seen = 0;
    const tick = (now: number) => {
      seen++;
      if (last) even = now - last < 40 ? even + 1 : 0;
      last = now;
      if ((seen > 2 && even >= 3) || now - began > longest || warm.done) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

/** which scenery has drawn its first frames: the one on show, and the one kept ready for the other theme */
const drawn = { shown: false, standby: false };
const onSceneReady = (e: Event) => {
  if ((e as SceneReady).detail?.standby) drawn.standby = true;
  else drawn.shown = true;
};

function sceneDrawn(standby: boolean, longest: number) {
  return new Promise<void>((resolve) => {
    if (standby ? drawn.standby : drawn.shown) return resolve();
    const done = () => {
      window.removeEventListener("scene-ready", onReady);
      window.clearTimeout(timer);
      resolve();
    };
    const onReady = (e: Event) => {
      if (!!(e as SceneReady).detail?.standby === standby) done();
    };
    const timer = window.setTimeout(done, longest);
    window.addEventListener("scene-ready", onReady);
  });
}

/** every :hover rule of the page's stylesheets again, with a class in place of :hover: an element given the
 *  class (and its ancestors, as a pointer hovers them all) looks hovered */
const HOVER = "warm-hover";

function hoverSheet() {
  const out: string[] = [];
  const walk = (rules: CSSRuleList, wrap: (css: string) => string) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSStyleRule) {
        if (rule.selectorText.includes(":hover")) out.push(wrap(`${rule.selectorText.replace(/:hover/g, "." + HOVER)}{${rule.style.cssText}}`));
      } else if (rule instanceof CSSMediaRule) {
        const media = rule.conditionText;
        walk(rule.cssRules, (css) => wrap(`@media ${media}{${css}}`));
      } else if (rule instanceof CSSSupportsRule) {
        const cond = rule.conditionText;
        walk(rule.cssRules, (css) => wrap(`@supports ${cond}{${css}}`));
      } else if ("cssRules" in rule && (rule as CSSGroupingRule).cssRules) {
        // a cascade layer: its rules are written out unlayered, which only makes them win
        walk((rule as CSSGroupingRule).cssRules, wrap);
      }
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      walk(sheet.cssRules, (css) => css);
    } catch {}
  }
  const style = document.createElement("style");
  style.textContent = out.join("\n");
  return style;
}

/** pointer events the page's own scripts answer (the fire along the branches, the light following a card).
 *  Never a pointerup: the music waits for the reader's first real one to start (components/ambient-music.tsx). */
function pointer(type: "pointermove" | "pointerdown", target: Element, x: number, y: number) {
  try {
    target.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerType: "mouse", isPrimary: true, bubbles: true }));
  } catch {}
}

/** what is on screen of a selector's matches */
function onScreen(selector: string) {
  return Array.from(document.querySelectorAll<HTMLElement>(selector)).filter((el) => {
    const box = el.getBoundingClientRect();
    return box.width > 8 && box.height > 8 && box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth;
  });
}

/** a pointer arriving on a card (or leaving it), for the scripts that tilt and light the cards */
function enter(card: HTMLElement, on: boolean) {
  const box = card.getBoundingClientRect();
  const x = box.left + box.width * 0.7;
  const y = box.top + box.height * 0.35;
  try {
    card.dispatchEvent(new PointerEvent(on ? "pointerenter" : "pointerleave", { clientX: x, clientY: y, pointerType: "mouse", isPrimary: true }));
  } catch {}
  if (on) pointer("pointermove", card, x, y);
}

export function Warmup() {
  useEffect(() => {
    const warm = (window as unknown as { __warm?: Warm }).__warm;
    const root = document.documentElement;
    if (!warm || warm.done || !root.hasAttribute("data-loading")) return;
    window.addEventListener("scene-ready", onSceneReady);

    // whatever a step changed, put back; run when the steps end or the screen lifts, whichever comes first
    const undo: (() => void)[] = [];
    const restore = () => {
      while (undo.length) undo.pop()?.();
    };
    window.addEventListener("warm-done", restore, { once: true });
    let cancelled = false;
    const time = () => !cancelled && !warm.done && performance.now() < STOP_BY;

    const run = async () => {
      // the scenery starts building at once, in its workers: by the time the page has been drawn it is ready
      warm.scenes = true;
      window.dispatchEvent(new Event("warm-scenes"));

      // 1. the fonts, so the words are only ever drawn once, in their own letters
      warm.at(8, 20, "Setting the type");
      await Promise.race([document.fonts?.ready, new Promise((r) => setTimeout(r, 1200))]);
      if (!time()) return;

      // 2. the scenery's colour wash and the page's frame: dock, bars, the lamp
      warm.at(20, 34, "Drawing the page");
      root.setAttribute("data-warm", "frame");
      await settle(warm);
      if (!time()) return;

      // 3. the page itself
      warm.at(34, 50, "Drawing the page");
      root.setAttribute("data-warm", "frame page");
      await settle(warm, 1400);
      if (!time()) return;

      // 4. every hover state at once, in both themes: the glows, the cards that pop out, the dock's labels, the
      // cards tilting under the pointer, the fire in the branches behind them (the dark scenery answers clicks)
      warm.at(50, 64, "Lighting the cards");
      const sheet = hoverSheet();
      document.head.appendChild(sheet);
      undo.push(() => sheet.remove());
      const all = Array.from(document.body.querySelectorAll<HTMLElement>("*"));
      const hoverAll = (on: boolean) => all.forEach((el) => el.classList.toggle(HOVER, on));
      hoverAll(true);
      undo.push(() => hoverAll(false));
      const cards = onScreen("main .tile, main [data-premium], .dock a").slice(0, 8);
      for (const card of cards) enter(card, true);
      undo.push(() => cards.forEach((card) => enter(card, false)));
      if (root.classList.contains("dark")) pointer("pointerdown", document.body, 24, innerHeight * 0.4);
      undo.push(() => pointer("pointermove", document.body, -9999, -9999));
      const flip = () => {
        const toDark = !root.classList.contains("dark");
        root.classList.toggle("dark", toDark);
        root.classList.toggle("light", !toDark);
        root.style.colorScheme = toDark ? "dark" : "light";
        const bulb = document.querySelector<HTMLElement>(".bulb-toggle");
        if (bulb) bulb.dataset.on = String(!toDark);
      };
      await settle(warm);
      if (!time()) return;
      warm.at(64, 74, "Lighting the other theme");
      flip();
      undo.push(flip);
      await settle(warm);
      if (!time()) return;
      // the other theme plain, then this one plain again
      hoverAll(false);
      cards.forEach((card) => enter(card, false));
      await settle(warm);
      if (!time()) return;
      undo.pop()?.();
      await settle(warm);
      if (!time()) return;

      // 5. anything still moving in with a blur, stepped through it: under the first drawing it jumped straight
      // to the end, and each strength of blur is drawn its own way
      warm.at(74, 84, "Smoothing the motion");
      const blurs = document.getAnimations().filter((a) => {
        const effect = a.effect as KeyframeEffect | null;
        try {
          return !!effect?.target && effect.getKeyframes().some((k) => k.filter && k.filter !== "none");
        } catch {
          return false;
        }
      });
      for (const at of blurs.length ? [0, 0.05, 0.1, 0.2, 0.35, 0.6] : []) {
        for (const a of blurs) {
          const length = Number((a.effect as KeyframeEffect).getComputedTiming().duration) || 600;
          a.pause();
          a.currentTime = length * at + Number((a.effect as KeyframeEffect).getTiming().delay || 0);
        }
        await settle(warm, 400);
        if (!time()) break;
      }
      blurs.forEach((a) => {
        try {
          a.finish();
        } catch {
          a.play();
        }
      });
      if (!time()) return;

      // 6. a few cards hovered one by one, as a pointer does: then only a patch of the page changes, which the
      // browser draws differently again
      warm.at(84, 92, "Lighting the cards");
      for (const card of cards.slice(0, 4)) {
        const path: HTMLElement[] = [];
        for (let el: HTMLElement | null = card; el && el !== document.body; el = el.parentElement) path.push(el);
        path.forEach((el) => el.classList.add(HOVER));
        enter(card, true);
        await settle(warm, 500);
        path.forEach((el) => el.classList.remove(HOVER));
        enter(card, false);
        if (!time()) return;
      }
      await settle(warm, 500);
      if (!time()) return;

      // 7. the scenery: the one on show, then the other theme's, kept waiting (components/scene-backdrop.tsx),
      // with what time is left
      warm.at(92, 97, "Painting the scenery");
      if (!root.hasAttribute("data-still")) {
        await sceneDrawn(false, Math.max(0, STOP_BY - performance.now()));
        if (!time()) return;
        const both = !root.hasAttribute("data-lite") && !window.matchMedia("(pointer: coarse)").matches;
        if (both && document.querySelector(".starfield[data-only-dark], .stage, .meadow-stage")) {
          await sceneDrawn(true, Math.max(0, STOP_BY - performance.now()));
          if (!time()) return;
        }
      }

      // 8. the circle the theme opens through, run once on nothing (it is not seen: nothing changes)
      const doc = document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } };
      if (doc.startViewTransition && !window.matchMedia("(prefers-reduced-motion: reduce)").matches && performance.now() < STOP_BY - 300) {
        warm.at(97, 99, "Almost there");
        root.setAttribute("data-warm-vt", "");
        undo.push(() => root.removeAttribute("data-warm-vt"));
        try {
          await Promise.race([doc.startViewTransition(() => {}).finished, new Promise((r) => setTimeout(r, 500))]);
        } catch {}
        root.removeAttribute("data-warm-vt");
        await frame();
      }
    };

    run()
      .catch(() => {})
      .finally(() => {
        restore();
        if (!cancelled) warm.finish();
      });
    return () => {
      cancelled = true;
      restore();
      window.removeEventListener("warm-done", restore);
      window.removeEventListener("scene-ready", onSceneReady);
    };
  }, []);

  return null;
}
