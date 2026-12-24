"use client";

import { useEffect } from "react";

/*
  A card a finger taps on a phone answers on :active, and :active ends the moment the finger lifts: a quick
  tap shows almost nothing. This holds the pressed look for at least HOLD ms by putting a class on the card,
  and stops a long press on a card from opening the browser's link menu (new tab, incognito…). One listener
  on the document, only for touch and pen; a mouse never reaches it.
*/
const CARDS = ".home-grid .tile, .about-grid .tile";
const HOLD = 400;

export function TouchHold() {
  useEffect(() => {
    let card: HTMLElement | null = null;
    let since = 0;
    let timer = 0;
    // the finger turned out to be scrolling: nothing was pressed
    const drop = () => {
      window.clearTimeout(timer);
      card?.classList.remove("is-held");
      card = null;
    };
    const release = () => {
      if (!card) return;
      const el = card;
      card = null;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => el.classList.remove("is-held"), Math.max(0, HOLD - (performance.now() - since)));
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse") return;
      const hit = (e.target as Element | null)?.closest<HTMLElement>(CARDS);
      if (!hit) return;
      window.clearTimeout(timer);
      if (card && card !== hit) card.classList.remove("is-held");
      card = hit;
      since = performance.now();
      hit.classList.add("is-held");
    };
    const onMenu = (e: Event) => {
      if ((e.target as Element | null)?.closest(CARDS)) e.preventDefault();
    };
    document.addEventListener("pointerdown", onDown, { passive: true });
    document.addEventListener("pointerup", release, { passive: true });
    document.addEventListener("pointercancel", drop, { passive: true });
    document.addEventListener("contextmenu", onMenu);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("pointerup", release);
      document.removeEventListener("pointercancel", drop);
      document.removeEventListener("contextmenu", onMenu);
    };
  }, []);
  return null;
}
