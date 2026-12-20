"use client";

import { type CSSProperties, useEffect, useLayoutEffect, useRef } from "react";
import { projects } from "@/data/portfolio";
import { PageTitle } from "@/components/page-title";
import { ProjectCard } from "./project-card";
import "./projects.css";

// the projects, then the "new project" card
const cards = [...projects, null];
const count = cards.length;
// the list is written three times: the middle run is the real one, the runs either side only exist so the
// phone carousel can go round for ever (they are hidden on a laptop)
const runs = [0, 1, 2];
const phone = "(max-width: 767.98px)";

/** Puts the scroller back in its middle run; the cards it lands on are the same ones, so nothing is seen. */
function recentre(rail: HTMLElement) {
  const slots = rail.querySelectorAll<HTMLElement>(".pj-slot");
  if (slots.length < count * 3) return;
  const step = slots[1].offsetLeft - slots[0].offsetLeft;
  if (step <= 0) return;
  const middle = rail.scrollLeft + rail.clientWidth / 2;
  const at = Math.round((middle - slots[0].offsetLeft - slots[0].offsetWidth / 2) / step);
  if (at < count) rail.scrollTo({ left: rail.scrollLeft + count * step, behavior: "instant" });
  else if (at >= count * 2) rail.scrollTo({ left: rail.scrollLeft - count * step, behavior: "instant" });
}

export function ProjectsSection() {
  const railRef = useRef<HTMLDivElement | null>(null);
  const dotsRef = useRef<HTMLDivElement | null>(null);

  // start on the first real card (browsers that know scroll-initial-target are already there)
  useLayoutEffect(() => {
    const rail = railRef.current;
    if (!rail || !window.matchMedia(phone).matches) return;
    const first = rail.querySelector<HTMLElement>("[data-first]");
    if (first) {
      rail.scrollTo({ left: first.offsetLeft - (rail.clientWidth - first.offsetWidth) / 2, behavior: "instant" });
    }
  }, []);

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const query = window.matchMedia(phone);
    let stop: (() => void) | undefined;

    const start = () => {
      const slots = Array.from(rail.querySelectorAll<HTMLElement>(".pj-slot"));
      const dots = Array.from(dotsRef.current?.children ?? []);
      let timer = 0;

      // which card is in the middle: marked on the elements themselves, nothing re-renders
      const watcher = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const here = entry.target as HTMLElement;
            for (const slot of slots) slot.toggleAttribute("data-active", slot === here);
            dots.forEach((dot, i) => dot.toggleAttribute("data-on", String(i) === here.dataset.i));
          }
        },
        { root: rail, rootMargin: "0px -49% 0px -49%" },
      );
      slots.forEach((slot) => watcher.observe(slot));
      rail.setAttribute("data-ready", "");

      const settle = () => recentre(rail);
      const onScroll = () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(settle, 140);
      };
      const hasScrollEnd = "onscrollend" in window;
      if (hasScrollEnd) rail.addEventListener("scrollend", settle);
      else rail.addEventListener("scroll", onScroll, { passive: true });
      // a new swipe always begins from the middle run, however fast the last ones were
      rail.addEventListener("touchstart", settle, { passive: true });

      // a tap on a card at the side brings it to the middle instead of opening it
      const onClick = (event: MouseEvent) => {
        const slot = (event.target as HTMLElement).closest<HTMLElement>(".pj-slot");
        if (!slot || slot.hasAttribute("data-active")) return;
        event.preventDefault();
        rail.scrollTo({ left: slot.offsetLeft - (rail.clientWidth - slot.offsetWidth) / 2, behavior: "smooth" });
      };
      rail.addEventListener("click", onClick, true);

      return () => {
        window.clearTimeout(timer);
        watcher.disconnect();
        rail.removeAttribute("data-ready");
        slots.forEach((slot) => slot.removeAttribute("data-active"));
        rail.removeEventListener("scrollend", settle);
        rail.removeEventListener("scroll", onScroll);
        rail.removeEventListener("touchstart", settle);
        rail.removeEventListener("click", onClick, true);
      };
    };

    const sync = () => {
      stop?.();
      stop = query.matches ? start() : undefined;
    };
    sync();
    query.addEventListener("change", sync);
    return () => {
      query.removeEventListener("change", sync);
      stop?.();
    };
  }, []);

  return (
    <section id="projects" className="pj relative pt-4 md:pt-6">
      <PageTitle subtitle="Software Engineer" />

      <p className="pj-kicker rise" style={{ "--rise": "10px", "--rise-delay": "0.2s" } as CSSProperties}>
        <span>Selected work</span>
        <span className="pj-kicker-hand">things I&apos;ve built</span>
      </p>

      <div ref={railRef} className="pj-rail">
        <ol className="pj-list">
          {runs.map((run) =>
            cards.map((project, index) => {
              const clone = run !== 1;
              return (
                <li
                  key={`${run}-${index}`}
                  className={`pj-slot rise${clone ? " pj-clone" : ""}`}
                  data-i={index}
                  data-first={!clone && index === 0 ? "" : undefined}
                  aria-hidden={clone || undefined}
                  style={{ "--i": index, "--rise": "22px", "--rise-time": "0.7s", "--rise-delay": `${0.06 + index * 0.07}s` } as CSSProperties}
                >
                  <div className="pj-depth">
                    <ProjectCard project={project ?? undefined} index={index} clone={clone} />
                  </div>
                </li>
              );
            }),
          )}
        </ol>
      </div>

      <div className="pj-dots" aria-hidden ref={dotsRef}>
        {cards.map((_, index) => (
          <span key={index} data-on={index === 0 ? "" : undefined} />
        ))}
      </div>
    </section>
  );
}
