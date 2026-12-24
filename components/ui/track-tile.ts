import type { PointerEvent } from "react";

/* The wash of colour in a card follows the mouse (--mx, --my). The card is measured once, as the mouse comes onto it,
   and from then on only the mouse's place on the page is needed: asking a browser where a card is, for every move of a
   mouse, can make it lay out the page again each time. */
let on: HTMLElement | null = null;
let left = 0;
let top = 0;
let at = 0;

export function trackTile(event: PointerEvent<HTMLElement>) {
  // a mouse only; a finger scrolling past must not leave it parked in a card
  if (event.pointerType !== "mouse") return;
  const tile = (event.target as HTMLElement).closest<HTMLElement>(".tile");
  if (!tile) return;
  // (a card come back to after a while may have moved)
  if (tile !== on || event.timeStamp - at > 400) {
    const box = tile.getBoundingClientRect();
    on = tile;
    left = event.pageX - event.clientX + box.left;
    top = event.pageY - event.clientY + box.top;
  }
  at = event.timeStamp;
  tile.style.setProperty("--mx", `${event.pageX - left}px`);
  tile.style.setProperty("--my", `${event.pageY - top}px`);
}
