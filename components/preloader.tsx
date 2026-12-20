"use client";

import { useEffect, useRef } from "react";
import { BrandMark, MARK_DRAWN } from "@/components/brand-mark";

/*
  The loading counter, shown once a visit. A script in the page head marks <html data-preload> before
  anything paints, so this panel covers the page from the first frame and never flashes on later pages.
  The count follows what is really loading (the fonts, then the page), but never runs faster than an even
  climb, and it waits for the mark to be brushed in (under two seconds), then the panel lifts away like a curtain. The scenery is not waited for: it is built once the page
  is quiet and fades in by itself, so the words are never held back for the picture.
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
    const born = performance.now();
    let last = born;
    let finished = false;
    const timers: number[] = [];
    const raise = (to: number) => {
      target = Math.max(target, to);
    };

    const onLoad = () => {
      raise(86);
      timers.push(window.setTimeout(() => raise(100), 120));
    };
    if (document.readyState === "complete") onLoad();
    else window.addEventListener("load", onLoad, { once: true });
    document.fonts?.ready.then(() => raise(60));
    timers.push(window.setTimeout(() => raise(100), 2400));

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
      // an even climb of at most 110 a second, slowing as it nears what has really loaded
      const gap = target - count;
      count += Math.min(gap, Math.max(gap * dt * 4, 0), dt * 110);
      if (target >= 100 && 100 - count < 0.6) count = 100;
      show(count);
      if (count >= 100 && !finished) {
        finished = true;
        // the mark finishes its last stroke and its seal before the curtain goes up
        timers.push(window.setTimeout(leave, Math.max(200, MARK_DRAWN * 1000 + 160 - (now - born))));
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      timers.forEach((t) => window.clearTimeout(t));
      window.removeEventListener("load", onLoad);
    };
  }, []);

  return (
    <div ref={rootRef} className="preloader" aria-hidden="true">
      <div className="preloader-top">
        <span className="preloader-note">Portfolio · 2026</span>
        <span className="preloader-note">Noida, India</span>
      </div>
      <div className="preloader-center">
        <BrandMark className="preloader-mark" draw />
        <span className="preloader-meaning">
          <b>永</b> ei, eternal
        </span>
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
