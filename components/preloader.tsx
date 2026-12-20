"use client";

import { useEffect, useRef } from "react";

/*
  The loading counter, shown once a visit. A script in the page head marks <html data-preload> before
  anything paints, so this panel covers the page from the first frame and never flashes on later pages.
  The count follows what is really loading (fonts, the page, the first frames of the scene behind it),
  but never runs faster than an even climb, then the panel lifts away like a curtain.
*/

const KEY = "ar-loaded";
const DIGITS = Array.from({ length: 10 }, (_, i) => i);

export function Preloader() {
  const rootRef = useRef<HTMLDivElement>(null);
  const wheelRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const lineRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const html = document.documentElement;
    const root = rootRef.current;
    if (!root || !html.hasAttribute("data-preload")) return;

    let target = 22;
    let count = 0;
    let raf = 0;
    let last = performance.now();
    let finished = false;
    const timers: number[] = [];
    const raise = (to: number) => {
      target = Math.max(target, to);
    };

    let loaded = document.readyState === "complete";
    let sceneReady = false;
    const settle = () => {
      if (loaded && sceneReady) raise(100);
    };
    const onLoad = () => {
      loaded = true;
      raise(82);
      // the About meadow and the dark sky do not announce themselves; give them a moment
      timers.push(window.setTimeout(() => {
        sceneReady = true;
        settle();
      }, 650));
      settle();
    };
    const onStage = () => {
      sceneReady = true;
      raise(92);
      settle();
    };
    if (loaded) onLoad();
    else window.addEventListener("load", onLoad, { once: true });
    window.addEventListener("stage-ready", onStage);
    document.fonts?.ready.then(() => raise(56));
    timers.push(window.setTimeout(() => raise(100), 5000));

    const show = (value: number) => {
      const n = Math.round(value);
      const digits = [Math.floor(n / 100), Math.floor(n / 10) % 10, n % 10];
      digits.forEach((d, i) => {
        const wheel = wheelRefs.current[i];
        if (wheel) wheel.style.translate = `0 ${-d * 1.16}em`;
      });
      if (lineRef.current) lineRef.current.style.scale = `${value / 100} 1`;
    };

    const leave = () => {
      root.setAttribute("data-leave", "");
      timers.push(window.setTimeout(() => {
        html.removeAttribute("data-preload");
        try {
          sessionStorage.setItem(KEY, "1");
        } catch {}
      }, 1050));
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      // an even climb of at most 62 a second, slowing as it nears what has really loaded
      const gap = target - count;
      count += Math.min(gap, Math.max(gap * dt * 3.2, 0), dt * 62);
      if (target >= 100 && 100 - count < 0.6) count = 100;
      show(count);
      if (count >= 100 && !finished) {
        finished = true;
        timers.push(window.setTimeout(leave, 320));
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      timers.forEach((t) => window.clearTimeout(t));
      window.removeEventListener("load", onLoad);
      window.removeEventListener("stage-ready", onStage);
    };
  }, []);

  return (
    <div ref={rootRef} className="preloader" aria-hidden="true">
      <div className="preloader-top">
        <svg className="preloader-mark" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4.2 23 10.4 8.6 16.6 23" />
          <path d="M6.9 17.6h7" />
          <path d="M20 23V9h3.4a4 4 0 0 1 0 8H20" />
          <path d="m23.6 17 4 6" />
        </svg>
        <span className="preloader-note">Portfolio · 2026</span>
      </div>
      <div className="preloader-foot">
        <div>
          <div className="preloader-name">Ayush Raj</div>
          <div className="preloader-note">Painting the scenery</div>
        </div>
        <div className="preloader-count">
          {[0, 1, 2].map((i) => (
            <span key={i} className="preloader-wheel">
              <span
                ref={(el) => {
                  wheelRefs.current[i] = el;
                }}
              >
                {DIGITS.map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </span>
            </span>
          ))}
          <span className="preloader-pct">%</span>
        </div>
      </div>
      <span ref={lineRef} className="preloader-line" />
    </div>
  );
}
