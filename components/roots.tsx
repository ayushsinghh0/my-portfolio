"use client";

import { useEffect, useRef, useState } from "react";
import { isOpening, report, whenOpened } from "@/lib/opening";
import { whenQuiet } from "@/lib/when-quiet";
import type { FromRoots, RootsHandle, RootsState, ToRoots } from "@/lib/roots";

/**
 * The page's side of the dark theme's roots (lib/roots.ts). They are grown and drawn in a worker, so the words and
 * cards never wait for them; this passes on what the worker cannot see: the pointer, the card it rests on, the
 * window's size and the theme.
 */
export function Roots() {
  const baseRef = useRef<HTMLCanvasElement>(null);
  const glowRef = useRef<HTMLCanvasElement>(null);
  // a canvas handed to a worker cannot be taken back: if the worker cannot draw, fresh ones are drawn on here
  const [useWorker, setUseWorker] = useState(true);

  useEffect(() => {
    const base = baseRef.current;
    const glow = glowRef.current;
    if (!base || !glow) return;
    const root = document.documentElement;
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const cores = navigator.hardwareConcurrency || 4;
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
    let disposed = false;
    let worker: Worker | null = null;
    let handle: RootsHandle | null = null;
    const cleanups: (() => void)[] = [];

    let cardEl: Element | null = null;
    const page = () => ({ dark: root.classList.contains("dark"), lite: coarse || root.hasAttribute("data-lite"), hidden: document.hidden });
    // On a touch screen the address bar slides away as the page scrolls, and the window's height changes each
    // time: there the roots are laid out for the canvas's own height (as tall as the screen gets, 100lvh) and grow
    // again only when the width changes.
    const place = () => {
      const lamp = document.querySelector(".bulb-toggle")?.getBoundingClientRect();
      return {
        w: window.innerWidth,
        h: coarse ? Math.max(base.clientHeight, window.innerHeight) : window.innerHeight,
        dpr: Math.min(window.devicePixelRatio || 1, coarse && (memory < 6 || cores < 6) ? 1.5 : 2),
        lamp: lamp?.width ? { x: lamp.left + lamp.width / 2, y: lamp.top + lamp.height / 2, r: Math.max(lamp.width, lamp.height) / 2 + 14 } : { x: -1e4, y: -1e4, r: 0 },
      };
    };
    const send = (m: Exclude<ToRoots, { type: "init" }>) => {
      if (worker) worker.postMessage(m);
      else if (m.type === "state") handle?.update(m.state);
      else if (m.type === "move") handle?.move(m.x, m.y);
      else if (m.type === "down") handle?.down(m.x, m.y);
      else handle?.scroll();
    };

    const start = () => {
      if (disposed) return;
      const state: RootsState = { ...page(), ...place(), coarse, power: cores <= 2 || memory <= 2 ? 0.6 : cores <= 4 || memory <= 4 ? 0.8 : 1, card: false, opening: isOpening() };
      const grown = (share: number) => report("roots", share);
      if (useWorker && typeof Worker === "function" && typeof base.transferControlToOffscreen === "function") {
        try {
          worker = new Worker(new URL("../lib/roots.worker.ts", import.meta.url));
          worker.onmessage = (e: MessageEvent<FromRoots>) => (e.data.type === "grown" ? grown(e.data.share) : setUseWorker(false));
          worker.onerror = () => setUseWorker(false);
          const first = base.transferControlToOffscreen();
          const second = glow.transferControlToOffscreen();
          worker.postMessage({ type: "init", base: first, glow: second, state } satisfies ToRoots, [first, second]);
        } catch {
          worker?.terminate();
          worker = null;
          setUseWorker(false);
          return;
        }
      } else {
        import("@/lib/roots").then(({ runRoots }) => {
          if (disposed) return;
          handle = runRoots(base, glow, { ...state, ...page() }, grown);
          // a browser that cannot draw them goes without
          if (!handle) grown(1);
        }).catch(() => grown(1));
      }

      // the pointer is passed on at most once a frame
      let at: { x: number; y: number } | null = null;
      let tick = 0;
      const flush = () => {
        tick = 0;
        if (at) send({ type: "move", x: at.x, y: at.y });
        at = null;
      };
      const onMove = (e: PointerEvent) => {
        if (!root.classList.contains("dark")) return;
        at = { x: e.clientX, y: e.clientY };
        if (!tick) tick = requestAnimationFrame(flush);
        // a finger does not hover: after a tap the browser leaves the card "hovered", and it would burn on for good
        if (coarse) return;
        const over = e.target instanceof Element ? e.target.closest(".tile") : null;
        if (over === cardEl) return;
        cardEl = over;
        send({ type: "state", state: { card: !!over } });
      };
      const onLeave = () => {
        if (!cardEl) return;
        cardEl = null;
        send({ type: "state", state: { card: false } });
      };
      const catchFire = (e: PointerEvent) => {
        if (root.classList.contains("dark")) send({ type: "down", x: e.clientX, y: e.clientY });
      };
      // a finger that comes down may be about to scroll, and a fire at that moment only makes the page heavier under
      // it: a touch lights its fire when it turns out to have been a tap
      let touched: { x: number; y: number } | null = null;
      const onDown = (e: PointerEvent) => {
        if (e.pointerType === "mouse") catchFire(e);
        else touched = { x: e.clientX, y: e.clientY };
      };
      const onUp = (e: PointerEvent) => {
        if (touched && Math.hypot(e.clientX - touched.x, e.clientY - touched.y) < 12) catchFire(e);
        touched = null;
      };
      const onCancel = () => {
        touched = null;
      };
      let scrolled = 0;
      const onScroll = () => {
        // a modest phone has enough to do with the page itself
        if (!coarse || !root.classList.contains("dark") || root.hasAttribute("data-lite") || performance.now() - scrolled < 300) return;
        scrolled = performance.now();
        send({ type: "scroll" });
      };
      const onPage = () => send({ type: "state", state: page() });
      const onResize = () => send({ type: "state", state: { ...page(), ...place() } });
      const watch = new MutationObserver(onPage);
      watch.observe(root, { attributes: true, attributeFilter: ["class", "data-lite"] });
      window.addEventListener("pointermove", onMove, { passive: true });
      window.addEventListener("pointerdown", onDown, { passive: true });
      window.addEventListener("pointerup", onUp, { passive: true });
      window.addEventListener("pointercancel", onCancel, { passive: true });
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("resize", onResize);
      root.addEventListener("pointerleave", onLeave);
      document.addEventListener("visibilitychange", onPage);
      if (state.opening) cleanups.push(whenOpened(() => send({ type: "state", state: { opening: false } })));
      cleanups.push(() => {
        cancelAnimationFrame(tick);
        watch.disconnect();
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerdown", onDown);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        window.removeEventListener("scroll", onScroll);
        window.removeEventListener("resize", onResize);
        root.removeEventListener("pointerleave", onLeave);
        document.removeEventListener("visibilitychange", onPage);
      });
    };

    let timer = 0;
    if (isOpening() && root.classList.contains("dark")) timer = window.setTimeout(start, 60);
    const cancel = timer ? () => window.clearTimeout(timer) : whenQuiet(start, { light: true });
    return () => {
      disposed = true;
      cancel();
      cleanups.forEach((c) => c());
      worker?.terminate();
      handle?.dispose();
    };
  }, [useWorker]);

  const key = useWorker ? "worker" : "page";
  return (
    <>
      <canvas key={key} ref={baseRef} className="scene-branches" aria-hidden="true" />
      <canvas key={key + "-fire"} ref={glowRef} className="scene-branches scene-branches-glow" aria-hidden="true" />
    </>
  );
}
