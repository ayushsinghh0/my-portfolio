"use client";

import { type HTMLAttributes, useEffect, useLayoutEffect, useRef, useState } from "react";
import { isOpening } from "@/lib/opening";

/*
  The few movements the site needs from script, on the browser's own animation engine: they run off the page's
  thread, and there is no animation library for a phone to fetch and start before it can answer a finger.
*/

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

type Move = { frames: Keyframe[]; ms: number; ease?: string };

/** An element that moves in when it opens and out before it goes. ahead: the width of window (a media query) at which it
 *  is made and laid out beforehand, out of sight and out of reach, so a slow phone need not do that under the finger. */
export function Presence({ open, enter, leave, ahead, ...props }: { open: boolean; enter: Move; leave: Move; ahead?: string } & HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [here, setHere] = useState(open);
  const [made, setMade] = useState(false);
  if (open && !here) setHere(true);
  useEffect(() => {
    if (!ahead || !window.matchMedia(ahead).matches) return;
    // behind the opening nobody waits for it; on a page in use it takes its turn
    const timer = window.setTimeout(() => setMade(true), isOpening() ? 0 : 1500);
    return () => window.clearTimeout(timer);
  }, [ahead]);
  // read when the element opens or closes; a new object on each render is not a new movement
  const moves = useRef({ enter, leave });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !here) return;
    const move = open ? moves.current.enter : moves.current.leave;
    const run = el.animate(move.frames, { duration: move.ms, easing: move.ease ?? EASE, fill: open ? "none" : "forwards" });
    if (!open) run.finished.then(() => setHere(false), () => {});
    return () => run.cancel();
  }, [open, here]);
  return here || made ? <div ref={ref} {...props} style={here ? undefined : { visibility: "hidden" }} /> : null;
}

const left = new Map<string, { box: DOMRectReadOnly; at: number }>();

/** A mark that slides from where it last was: the pill under the page you are on, or under the pointer. */
export function SlidingMark({ id, className }: { id: string; className: string }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Where it sits is asked of the browser's next layout, never as it goes: in the middle of a page change that
    // question has the whole page styled and laid out once for nothing.
    let box: DOMRectReadOnly | null = null;
    const watch = new IntersectionObserver((seen) => {
      box = seen[seen.length - 1].boundingClientRect;
    });
    watch.observe(el);
    const look = () => {
      watch.unobserve(el);
      watch.observe(el);
    };
    window.addEventListener("resize", look);
    const from = left.get(id);
    left.delete(id);
    // only from a mark that has just gone: one that left long ago is not the same movement
    if (from && performance.now() - from.at < 120) {
      const a = from.box;
      const b = el.getBoundingClientRect();
      if (a.width && b.width) {
        const x = a.left + a.width / 2 - (b.left + b.width / 2);
        const y = a.top + a.height / 2 - (b.top + b.height / 2);
        el.animate([{ transform: `translate(${x}px, ${y}px) scale(${a.width / b.width}, ${a.height / b.height})` }, { transform: "none" }], {
          duration: 290,
          easing: "cubic-bezier(0.25, 0.2, 0.15, 1)",
        });
      }
    }
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", look);
      if (box) left.set(id, { box, at: performance.now() });
    };
  }, [id]);
  return <span ref={ref} className={className} aria-hidden />;
}

// how much of the words is uncovered; a little beyond their box, for the tails of letters and a halo behind them
const WHOLE = "inset(-0.5em)";
const GONE_UP = "inset(-0.5em -0.5em 100% -0.5em)";
const NOT_YET = "inset(100% -0.5em -0.5em -0.5em)";
// leaving gathers speed, so the line does not stand empty before the next words come
const LEAVE = "cubic-bezier(0.5, 0, 0.8, 0.4)";

/** Words that give way to other words: the old ones rise out, then the new ones rise in. They are covered and
 *  uncovered, never faded, so what can be seen of them can also be read. */
export function SwapText({ text, rise, ms, className }: { text: string; rise: number; ms: number; className?: string }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [shown, setShown] = useState(text);
  const first = useRef(true);

  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    ref.current?.animate([{ clipPath: NOT_YET, transform: `translateY(${rise}px)` }, { clipPath: WHOLE, transform: "none" }], { duration: ms, easing: EASE });
  }, [shown, rise, ms]);

  useEffect(() => {
    const el = ref.current;
    if (!el || text === shown) return;
    const run = el.animate([{ clipPath: WHOLE, transform: "none" }, { clipPath: GONE_UP, transform: `translateY(${-rise}px)` }], { duration: ms * 0.7, easing: LEAVE, fill: "forwards" });
    run.finished.then(() => setShown(text), () => {});
    return () => run.cancel();
  }, [text, shown, rise, ms]);

  return (
    <span ref={ref} className={className}>
      {shown}
    </span>
  );
}
