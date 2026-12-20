"use client";

import { useEffect, useRef } from "react";

/**
 * Lets the sections of the page around it rise in as they are scrolled to. Everything is visible without
 * it: only what is still below the screen when it starts is held back, and shown as it comes into view.
 */
export function Reveal() {
  const ref = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const root = ref.current?.parentElement;
    if (!root) return;
    const watcher = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.setAttribute("data-reveal", "in");
          watcher.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -10% 0px" },
    );
    const below = window.innerHeight * 0.92;
    const held: HTMLElement[] = [];
    root.querySelectorAll<HTMLElement>("[data-reveal]").forEach((item) => {
      if (item.getBoundingClientRect().top < below) return;
      item.setAttribute("data-reveal", "wait");
      watcher.observe(item);
      held.push(item);
    });
    return () => {
      watcher.disconnect();
      held.forEach((item) => item.setAttribute("data-reveal", ""));
    };
  }, []);

  return <span ref={ref} hidden />;
}
