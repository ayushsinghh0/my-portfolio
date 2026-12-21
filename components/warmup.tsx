"use client";

import { useEffect } from "react";
import { pageOf, stillOf } from "@/components/page-name";
import type { SceneReady } from "@/lib/stage-host";
import { lowerTier } from "@/lib/tier";

/*
  What the loading screen is for. On a first visit a browser has to prepare its drawing for every kind of thing
  a page shows (a gradient, a blur, a masked logo, a glow under a card), and the screen freezes for a moment each
  time it meets a new one: that is why a page can feel slow for its first minutes and fine afterwards. So
  behind the loading screen (components/loader.tsx, counted by the head script in app/layout.tsx) the page is
  shown to the browser piece by piece, its scenery is started, both themes and every hover state are drawn once,
  and the other theme's scenery is built and set waiting. Once the count reaches a hundred all of that is done
  and the page simply works. A step that is still going when the time is up is undone and left: the screen never
  stays longer than its few seconds.

  A touch screen needs none of that: it has no hovers, and its browser prepares its drawing far quicker. There the
  steps are only the ones a reader would notice: the letters have come, the page has been drawn and answers, the
  picture behind it is ready. How long the page held the phone up meanwhile says how fast the phone really is.
*/

type Warm = {
  goal: number;
  done: boolean;
  scenes: boolean;
  /** a phone or tablet */
  touch: boolean;
  /** how late a phone's timers have run behind the screen, in ms: how far it is from keeping up */
  lost: number;
  at: (goal: number, soft: number, label?: string) => void;
  finish: () => void;
};

// the steps stop starting a little before the screen's limit (app/layout.tsx), so the last of them has drawn
// before it lifts; the ones that make switching theme instant may start a little later than the rest
const STOP_BY = 3000;
const THEMES_BY = 3300;
// the page is back in its own theme by then, whatever the other theme's step has reached, so it is drawn once
// more before the screen lifts (at 3.75 s at the latest) rather than changing colour as the screen goes
const BACK_BY = 3450;

// how far behind a phone may run behind the screen before it is taken for a modest one, and for a slow one. (A
// good phone scores under 250, one four times slower about 700, six times about 1300, ten times over 2300.)
const MODEST = 450;
const SLOW = 1700;

function judge(warm: Warm) {
  if (warm.lost > SLOW) lowerTier("low");
  else if (warm.lost > MODEST) lowerTier("mid");
}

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
    // so slow that the screen lifted before this code arrived: there is nothing left to prepare, only to spare it
    if (warm?.done) judge(warm);
    if (!warm || warm.done || !root.hasAttribute("data-loading")) return;
    window.addEventListener("scene-ready", onSceneReady);

    // whatever a step changed, put back; run when the steps end or the screen lifts, whichever comes first
    const undo: (() => void)[] = [];
    const restore = () => {
      while (undo.length) undo.pop()?.();
    };
    window.addEventListener("warm-done", restore, { once: true });
    // a hover that is taken away animates back (a card settling, the others coming back into focus); at the
    // end of the steps that would still be moving as the screen lifts, so it is ended at once. Never the
    // screen's own curtain.
    const loader = document.getElementById("loader");
    const settleTransitions = () => {
      for (const a of document.getAnimations()) {
        const target = (a.effect as KeyframeEffect | null)?.target;
        if (typeof CSSTransition !== "undefined" && a instanceof CSSTransition && target instanceof Element && !loader?.contains(target)) a.cancel();
      }
    };
    let cancelled = false;
    const time = (by = STOP_BY) => !cancelled && !warm.done && performance.now() < by;

    // a phone or tablet: see the note at the top
    const runTouch = async () => {
      warm.scenes = true;
      window.dispatchEvent(new Event("warm-scenes"));
      warm.at(45, 75, "Setting the type");
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      await Promise.race([document.fonts?.ready, wait(1200)]);
      warm.at(75, 96, "Drawing the page");
      const picture = root.classList.contains("dark") ? "" : stillOf(pageOf(window.location.pathname));
      if (picture) {
        const still = new Image();
        still.src = picture;
        await Promise.race([still.decode().catch(() => {}), wait(900)]);
      }
      await settle(warm, 700);
      judge(warm);
    };

    const run = async () => {
      // the scenery starts building at once, in its workers: by the time the page has been drawn it is ready
      warm.scenes = true;
      window.dispatchEvent(new Event("warm-scenes"));

      // the other theme, by its class alone (the screen keeps its own colours, data-tone); put back however the
      // steps end
      let other = false;
      const toOther = (on: boolean) => {
        if (on === other) return;
        other = on;
        const dark = !root.classList.contains("dark");
        root.classList.toggle("dark", dark);
        root.classList.toggle("light", !dark);
        root.style.colorScheme = dark ? "dark" : "light";
        const bulb = document.querySelector<HTMLElement>(".bulb-toggle");
        if (bulb) bulb.dataset.on = String(!dark);
      };
      // back at once: every colour on the page would otherwise fade across for half a second, the whole page
      // drawn again on every frame of it
      const back = () => {
        toOther(false);
        settleTransitions();
      };
      undo.push(back);
      // and, when the other theme's step is cut short, drawn in its own colours again before the steps end
      const home = async () => {
        back();
        await settle(warm, 400);
      };
      // the lamp's circle opening out over the page (components/ui/theme-reveal.ts), where it runs
      const circle = typeof document.startViewTransition === "function" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      // every hover rule of the page, on a class (see hoverSheet); some elements wear it at a time
      const sheet = hoverSheet();
      document.head.appendChild(sheet);
      undo.push(() => sheet.remove());
      const hovered = new Set<HTMLElement>();
      const hover = (els: Iterable<HTMLElement>, on: boolean) => {
        for (const el of els) {
          el.classList.toggle(HOVER, on);
          if (on) hovered.add(el);
          else hovered.delete(el);
        }
      };
      undo.push(() => {
        hover(Array.from(hovered), false);
        settleTransitions();
      });
      // what a pointer resting on an element hovers: it, what is inside it and what it sits in
      const under = (el: HTMLElement | null) => {
        const out: HTMLElement[] = [];
        if (!el) return out;
        out.push(el, ...Array.from(el.querySelectorAll<HTMLElement>("*")));
        for (let up = el.parentElement; up && up !== document.documentElement; up = up.parentElement) out.push(up);
        return out;
      };
      const lamp = under(document.querySelector<HTMLElement>(".bulb-toggle"));
      // cards under the pointer while the others step back (they fade and blur): the Projects card, whose small
      // cards fan out of it, and the map, a panel of the other kind
      const proj = document.querySelector<HTMLElement>(".focus-group .hg-proj");
      const card = [proj, document.querySelector<HTMLElement>(".focus-group .hg-map")].flatMap(under);
      const tilt = proj?.querySelector<HTMLElement>("[data-premium]") ?? proj;
      const lean = (on: boolean) => {
        if (tilt) enter(tilt, on);
      };
      undo.push(() => lean(false));
      // the fire the pointer lights along the branches of the dark scenery, and the pointer gone again
      const fire = () => {
        if (root.classList.contains("dark")) pointer("pointermove", document.body, innerWidth * 0.1, innerHeight * 0.25);
      };
      const away = () => pointer("pointermove", document.body, -9999, -9999);
      undo.push(away);

      // 1. the page's frame (the scenery's colour wash, dock, bars, the lamp) while the fonts arrive, so the
      // words are only ever drawn in their own letters
      warm.at(8, 22, "Setting the type");
      root.setAttribute("data-warm", "frame");
      await Promise.race([document.fonts?.ready, new Promise((r) => setTimeout(r, 1000))]);
      await settle(warm);
      if (!time(THEMES_BY)) return;

      // 2. the page itself, with the pointer on the lamp (and lighting the branches on its way there) and on the
      // cards: the first card a reader touches is in this theme, and its hover then draws nothing new
      warm.at(22, 42, "Drawing the page");
      root.setAttribute("data-warm", "frame page");
      hover(lamp, true);
      fire();
      hover(card, true);
      lean(true);
      await settle(warm, 1400);
      if (!time(THEMES_BY)) return;

      // 3. the page in the other theme, as it looks the moment the lamp is pulled (the pointer still on it) and
      // once the pointer has left it, then back through the lamp's circle. Before the other hovers: only a
      // handful of things differ between the themes, and a switch that stalls is the first thing a reader
      // notices
      warm.at(42, 56, "Lighting the other theme");
      toOther(true);
      hover(card, false);
      lean(false);
      settleTransitions();
      fire();
      const left = () => Math.max(150, BACK_BY - performance.now());
      await settle(warm, left());
      if (!time(BACK_BY)) return home();
      hover(lamp, false);
      away();
      settleTransitions();
      await settle(warm, Math.min(500, left()));
      if (!time(BACK_BY)) return home();
      // the circle only if it has time to finish well before the screen lifts
      if (circle && time(THEMES_BY)) {
        root.setAttribute("data-warm-vt", "");
        try {
          await Promise.race([document.startViewTransition(() => toOther(false)).finished, new Promise((r) => setTimeout(r, 700))]);
        } catch {}
        root.removeAttribute("data-warm-vt");
      }
      back();
      await settle(warm);
      if (!time()) return;

      // 4. back in this theme, every hover state at once: the glows, the cards that pop out, the dock's labels,
      // the cards tilting under the pointer, the fire in the branches behind them (the dark scenery answers
      // clicks)
      warm.at(56, 70, "Lighting the cards");
      const all = Array.from(document.body.querySelectorAll<HTMLElement>("*"));
      hover(all, true);
      const cards = onScreen("main .tile, main [data-premium], .dock a").slice(0, 8);
      for (const card of cards) enter(card, true);
      undo.push(() => cards.forEach((card) => enter(card, false)));
      if (root.classList.contains("dark")) pointer("pointerdown", document.body, 24, innerHeight * 0.4);
      undo.push(() => pointer("pointermove", document.body, -9999, -9999));
      await settle(warm);
      hover(all, false);
      cards.forEach((card) => enter(card, false));
      settleTransitions();
      if (!time()) return;

      // 5. anything still moving in with a blur, stepped through it the same way
      warm.at(84, 90, "Smoothing the motion");
      const blurs = document.getAnimations().filter((a) => {
        const effect = a.effect as KeyframeEffect | null;
        try {
          return !(typeof CSSTransition !== "undefined" && a instanceof CSSTransition) && !!effect?.target && effect.getKeyframes().some((k) => k.filter && k.filter !== "none");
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

      // 6. the same hovers in the other theme, for the first time the cards are touched after switching
      warm.at(90, 95, "Lighting the other theme");
      toOther(true);
      hover(all, true);
      await settle(warm);
      hover(all, false);
      settleTransitions();
      toOther(false);
      if (!time()) return;

      // 7. the scenery: the one on show, then the other theme's, kept waiting (components/scene-backdrop.tsx),
      // with what time is left
      warm.at(95, 99, "Painting the scenery");
      if (!root.hasAttribute("data-still")) {
        await sceneDrawn(false, Math.max(0, STOP_BY - performance.now()));
        if (!time()) return;
        const both = !root.hasAttribute("data-lite") && !window.matchMedia("(pointer: coarse)").matches;
        if (both && document.querySelector(".starfield[data-only-dark], .stage, .meadow-stage")) {
          await sceneDrawn(true, Math.max(0, STOP_BY - performance.now()));
        }
      }
    };

    (warm.touch ? runTouch() : run())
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
