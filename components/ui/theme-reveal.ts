import { flushSync } from "react-dom";

type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void) => unknown;
};

/** Switches theme with a circular reveal that opens from the control that was pressed. */
export function switchThemeFrom(element: Element | null, apply: () => void) {
  const doc = document as ViewTransitionDocument;
  if (!doc.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    apply();
    return;
  }
  const rect = element?.getBoundingClientRect();
  const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
  const y = rect ? rect.bottom - Math.min(rect.height / 2, 16) : 0;
  document.documentElement.style.setProperty("--reveal-x", `${x}px`);
  document.documentElement.style.setProperty("--reveal-y", `${y}px`);
  doc.startViewTransition(() => flushSync(apply));
}
