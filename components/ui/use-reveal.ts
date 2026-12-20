"use client";

import { type RefObject, useEffect } from "react";

/*
  Words and rows that rise softly into place the first time they scroll in. Mark them .jt-reveal; this arms
  the section (data-reveal) only once it is running, so without the script, or before it, nothing is hidden.
  The stylesheet does the motion, and drops it where reduced motion is asked for.
*/
export function useReveal(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = ref.current;
    if (!root || typeof IntersectionObserver !== "function") return;
    const items = Array.from(root.querySelectorAll<HTMLElement>(".jt-reveal"));
    root.dataset.reveal = "";
    const watch = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("is-in");
          watch.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    items.forEach((item) => watch.observe(item));
    return () => watch.disconnect();
  }, [ref]);
}
