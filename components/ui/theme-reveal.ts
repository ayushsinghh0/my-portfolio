import { flushSync } from "react-dom";
import { holdQuiet } from "@/lib/when-quiet";

type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void) => { finished?: Promise<unknown> } | undefined;
};

/** Changes the theme with every transition held still, so the page changes colour as one. (next-themes can do this
 *  itself, but it also does so as the page starts, which styles the whole page twice more for nothing.) The rule
 *  comes in the same breath as the change, so the page is styled once for both; taking it away styles the page
 *  again, so a phone does that when it has nothing else to do. */
function atOnce(apply: () => void) {
  const hold = document.createElement("style");
  hold.textContent = "*,*::before,*::after{-webkit-transition:none!important;transition:none!important}";
  document.head.appendChild(hold);
  flushSync(apply);
  void getComputedStyle(document.body).color;
  const release = () => hold.remove();
  if (window.matchMedia("(pointer: coarse)").matches && typeof window.requestIdleCallback === "function") {
    window.setTimeout(() => window.requestIdleCallback(release, { timeout: 900 }), 350);
  } else window.setTimeout(release, 1);
}

/** Switches theme with a circular reveal that opens from the control that was pressed; at once on a modest machine, which
 *  would show the reveal, two whole pages at a time, as a stutter. */
export function switchThemeFrom(element: Element | null, apply: () => void) {
  const doc = document as ViewTransitionDocument;
  if (!doc.startViewTransition || document.documentElement.hasAttribute("data-lite") || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    atOnce(apply);
    return;
  }
  const rect = element?.getBoundingClientRect();
  const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
  const y = rect ? rect.bottom - Math.min(rect.height / 2, 16) : 0;
  document.documentElement.style.setProperty("--reveal-x", `${x}px`);
  document.documentElement.style.setProperty("--reveal-y", `${y}px`);
  // the other theme's scenery is not begun until the circle has opened: building it would make that stutter
  const go = holdQuiet(2000);
  const turn = doc.startViewTransition(() => atOnce(apply));
  if (turn?.finished) turn.finished.then(go, go);
  else go();
}
