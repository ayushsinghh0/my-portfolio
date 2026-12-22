"use client";

import { useEffect, useRef, useState } from "react";
import { Roots } from "@/components/roots";
import { whenQuiet } from "@/lib/when-quiet";
import { sceneReady } from "@/lib/stage-host";
import type { FromSky, SkyHandle, SkyState, ToSky } from "@/lib/sky";

/**
 * Full-screen backdrop.
 * Dark theme: near-black sky with a few stars, under a network of living roots
 * (components/roots.tsx).
 * Light theme: a mountain sunset drawn entirely here, frame by frame, from
 * arithmetic. No photo and no video file: the ranges stand still while cloud
 * streams over them, mist pours through the valleys and birds cross the sky.
 *
 * The scene keeps its slow drift even when the system asks for reduced motion:
 * it is ambient, never flashes, and the page would otherwise look broken on the
 * many Windows machines that ship with animation effects switched off.
 */

/**
 * onlyDark: this sky is only ever shown in the dark theme (the page has a light scene of its own), so it is
 * built dark whatever is on show. standby: it is kept ready for the dark theme while the light one is on show,
 * so it draws its first frame and then waits.
 */
export function SceneCanvas({ onlyDark = false, standby = false }: { onlyDark?: boolean; standby?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // a canvas handed to a worker cannot be taken back: if the worker cannot draw, a fresh canvas is drawn on here
  const [useWorker, setUseWorker] = useState(true);
  const standbyRef = useRef(standby);
  const syncRef = useRef<(() => void) | null>(null);
  const onlyDarkRef = useRef(onlyDark);
  onlyDarkRef.current = onlyDark;

  useEffect(() => {
    standbyRef.current = standby;
    syncRef.current?.();
  }, [standby]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const root = document.documentElement;
    let disposed = false;
    let worker: Worker | null = null;
    let handle: SkyHandle | null = null;
    const cleanups: (() => void)[] = [];

    const card: SkyState["card"] = { on: false, x: 0, y: 0, hw: 0, hh: 0, tint: [1, 1, 1] };
    const touch = window.matchMedia("(pointer: coarse)").matches;
    const read = (): SkyState => ({
      winW: window.innerWidth,
      // as tall as a phone's screen gets, whatever its address bar is doing (see components/roots.tsx)
      winH: touch ? Math.max(canvas.clientHeight, window.innerHeight) : window.innerHeight,
      dpr: window.devicePixelRatio || 1,
      dark: onlyDarkRef.current || root.classList.contains("dark"),
      hidden: document.hidden,
      scrollY: window.scrollY,
      card: { ...card, tint: [...card.tint] },
      calm: root.hasAttribute("data-calm"),
      lite: root.hasAttribute("data-lite"),
      still: root.hasAttribute("data-still"),
      standby: standbyRef.current,
      warming: root.hasAttribute("data-loading"),
    });
    const send = (m: ToSky) => {
      if (worker) worker.postMessage(m);
      else if (!handle || m.type === "init") return;
      else if (m.type === "state") handle.update(m.state);
      else if (m.type === "move") handle.move(m.x, m.y);
      else if (m.type === "down") handle.down(m.x, m.y);
      else handle.gone();
    };
    const shown = () => {
      if (disposed) return;
      canvas.dataset.ready = "true";
      sceneReady(standbyRef.current);
    };
    const hide = () => {
      canvas.style.display = "none";
      sceneReady(standbyRef.current);
    };

    // The sky is decoration: it is set up only once the page has loaded and gone quiet, and it is drawn in a
    // worker, so the words and cards never wait for it. (On a light page with its own scene this canvas is
    // gone before then.)
    const start = () => {
      if (disposed) return;
      if (useWorker && typeof Worker === "function" && typeof canvas.transferControlToOffscreen === "function") {
        try {
          worker = new Worker(new URL("../lib/sky.worker.ts", import.meta.url));
          const off = canvas.transferControlToOffscreen();
          worker.onmessage = (e: MessageEvent<FromSky>) => {
            if (e.data.type === "ready") shown();
            else if (e.data.why === "context") setUseWorker(false);
            else hide();
          };
          worker.onerror = () => setUseWorker(false);
          worker.postMessage({ type: "init", canvas: off, state: read() } satisfies ToSky, [off]);
        } catch {
          worker?.terminate();
          worker = null;
          setUseWorker(false);
          return;
        }
      } else {
        import("@/lib/sky").then(({ runSky }) => {
          if (!disposed) handle = runSky(canvas, read(), { ready: shown, fail: hide });
        });
      }

      // the card under the pointer, so the light theme's mist can thin around it and take its colour
      let cardEl: Element | null = null;
      const readCard = (target: EventTarget | null) => {
        if (root.classList.contains("dark")) return;
        const el = target instanceof Element ? target.closest(".tile") : null;
        if (el && el !== cardEl) {
          const hex = getComputedStyle(el).getPropertyValue("--tint").trim().replace("#", "");
          if (hex.length === 6) [0, 2, 4].forEach((at, i) => (card.tint[i] = parseInt(hex.slice(at, at + 2), 16) / 255));
        }
        cardEl = el;
        card.on = !!el;
        if (el) {
          const box = el.getBoundingClientRect();
          const unit = Math.max(window.innerHeight, 1);
          card.x = (box.left + box.width / 2) / unit;
          card.y = 1 - (box.top + box.height / 2) / unit;
          card.hw = box.width / 2 / unit;
          card.hh = box.height / 2 / unit;
        }
      };

      // the pointer and the page's state are passed on at most once a frame
      let moveTo: { x: number; y: number } | null = null;
      let stateDue = false;
      let tick = 0;
      const flush = () => {
        tick = 0;
        if (moveTo) send({ type: "move", x: moveTo.x, y: moveTo.y });
        moveTo = null;
        if (stateDue) send({ type: "state", state: read() });
        stateDue = false;
      };
      const queue = () => {
        if (!tick) tick = requestAnimationFrame(flush);
      };
      // a finger working a row that scrolls sideways (the project cards) is not touching the roots
      const onRow = (t: EventTarget | null) => t instanceof Element && !!t.closest(".pj-rail, [data-own-touch]");
      const onPointer = (e: PointerEvent) => {
        if (e.pointerType !== "mouse" && onRow(e.target)) return;
        moveTo = { x: e.clientX, y: e.clientY };
        const was = card.on;
        readCard(e.target);
        if (card.on || was) stateDue = true;
        queue();
      };
      const onDown = (e: PointerEvent) => send({ type: "down", x: e.clientX, y: e.clientY });
      const onTouch = (e: TouchEvent) => {
        if (!e.touches[0] || onRow(e.target)) return;
        moveTo = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        queue();
      };
      const onGone = () => {
        card.on = false;
        cardEl = null;
        send({ type: "gone" });
        onState();
      };
      const onUp = (e: PointerEvent) => e.pointerType !== "mouse" && onGone();
      const onState = () => {
        stateDue = true;
        queue();
      };
      const onScroll = () => {
        if (cardEl) readCard(cardEl);
        onState();
      };
      // a hidden tab runs no frames, so this one is sent at once
      const onVisibility = () => send({ type: "state", state: { hidden: document.hidden } });
      const onCalm = () => send({ type: "state", state: { calm: root.hasAttribute("data-calm") } });
      syncRef.current = onState;
      const themeObserver = new MutationObserver(onState);
      themeObserver.observe(root, { attributes: true, attributeFilter: ["class"] });

      window.addEventListener("pointermove", onPointer, { passive: true });
      window.addEventListener("pointerdown", onDown, { passive: true });
      window.addEventListener("touchmove", onTouch, { passive: true });
      window.addEventListener("pointerup", onUp, { passive: true });
      window.addEventListener("blur", onGone);
      root.addEventListener("pointerleave", onGone);
      window.addEventListener("resize", onState);
      window.addEventListener("scroll", onScroll, { passive: true });
      document.addEventListener("visibilitychange", onVisibility);
      window.addEventListener("calm", onCalm);
      window.addEventListener("warm-done", onState);
      cleanups.push(() => {
        cancelAnimationFrame(tick);
        syncRef.current = null;
        window.removeEventListener("calm", onCalm);
        window.removeEventListener("warm-done", onState);
        themeObserver.disconnect();
        window.removeEventListener("pointermove", onPointer);
        window.removeEventListener("pointerdown", onDown);
        window.removeEventListener("touchmove", onTouch);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("blur", onGone);
        root.removeEventListener("pointerleave", onGone);
        window.removeEventListener("resize", onState);
        window.removeEventListener("scroll", onScroll);
        document.removeEventListener("visibilitychange", onVisibility);
      });
    };

    const cancel = whenQuiet(start, { modest: root.hasAttribute("data-still") });
    return () => {
      disposed = true;
      cancel();
      cleanups.forEach((c) => c());
      worker?.terminate();
      handle?.dispose();
    };
  }, [useWorker]);

  return (
    <>
      <canvas key={useWorker ? "worker" : "page"} ref={canvasRef} className="scene-canvas" aria-hidden="true" />
      <Roots />
    </>
  );
}
