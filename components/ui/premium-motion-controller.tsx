"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePath } from "@/components/use-path";
import { useHydratedReducedMotion } from "@/components/ui/use-hydrated-reduced-motion";

type PremiumElement = {
  el: HTMLElement;
  hovered: boolean;
  pressed: boolean;
  /** the pointer is close enough to move it; one that is not has nothing written on it at all */
  near: boolean;
  variant: "button" | "card";
  magnetic: number;
  zoom: number;
  maxTilt: number;
  proximityRadius: number;
  transformEnabled: boolean;
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function parseNumberish(value: string | undefined, fallback: number) {
  if (!value) return fallback;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/*
  The pull and tilt of a button or card towards the pointer. It is for a mouse only: on a touch screen a tap
  leaves an element "hovered" until the next tap somewhere else, so there the controller does nothing at all
  (no listeners, no layers, no work) and a plain pressed state in the stylesheet answers the finger instead.
  It no longer adds glow, shimmer, running-border or spark layers: only the element itself moves.
*/
const MOUSE = "(hover: hover) and (pointer: fine)";
const watchMouse = (changed: () => void) => {
  const query = window.matchMedia(MOUSE);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};
const hasMouse = () => window.matchMedia(MOUSE).matches;
const noMouse = () => false;
// a finger or a pen never drives this, even on a laptop whose screen can be touched
const fromMouse = (event: PointerEvent) => event.pointerType === "mouse";

export function PremiumMotionController() {
  const pathname = usePath();
  const reduceMotion = useHydratedReducedMotion();
  // follows the device: a laptop that gains or loses its mouse is picked up without a reload
  const mouse = useSyncExternalStore(watchMouse, hasMouse, noMouse);

  useEffect(() => {
    if (reduceMotion || !mouse) {
      return;
    }

    const elements = Array.from(document.querySelectorAll<HTMLElement>("[data-premium]"));
    if (!elements.length) {
      return;
    }

    const records: PremiumElement[] = elements.map((el) => {
      const variant = (el.dataset.premiumVariant as "button" | "card") ?? "button";
      const defaults =
        variant === "card"
          ? { magnetic: 0.075, zoom: 0.034, maxTilt: 2.9, proximityRadius: 1.35 }
          : { magnetic: 0.115, zoom: 0.048, maxTilt: 4.8, proximityRadius: 1.78 };

      const transformEnabled = el.dataset.premiumTransform !== "off";
      el.classList.add("premium-interactive", variant === "card" ? "premium-card" : "premium-button");
      if (!transformEnabled) {
        el.classList.add("premium-static");
      }

      return {
        el,
        hovered: false,
        pressed: false,
        near: false,
        variant,
        magnetic: parseNumberish(el.dataset.premiumStrength, defaults.magnetic),
        zoom: parseNumberish(el.dataset.premiumZoom, defaults.zoom),
        maxTilt: parseNumberish(el.dataset.premiumTilt, defaults.maxTilt),
        proximityRadius: parseNumberish(el.dataset.premiumRadius, defaults.proximityRadius),
        transformEnabled,
      };
    });

    let pointerX = -10_000;
    let pointerY = -10_000;
    let rafId = 0;

    const hasActiveElements = () => records.some((item) => item.hovered || item.pressed);

    const requestUpdate = (force = false) => {
      if (!force && !hasActiveElements()) {
        return;
      }
      if (rafId) return;
      rafId = window.requestAnimationFrame(updateAll);
    };

    const updateAll = () => {
      rafId = 0;

      // where they all are, before anything is written: asking between two writes lays the page out again each time
      const rects = records.map((item) => item.el.getBoundingClientRect());
      records.forEach((item, i) => {
        const rect = rects[i];
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        const dx = pointerX - centerX;
        const dy = pointerY - centerY;

        const radius = Math.max(rect.width, rect.height) * item.proximityRadius;
        const distance = Math.hypot(dx, dy);
        const proximity = clamp(1 - distance / radius, 0, 1);
        const activeProximity = item.hovered ? Math.max(proximity, 0.14) : proximity;
        const near = activeProximity > 0 || item.pressed;
        if (!near && !item.near) return;
        if (near !== item.near) {
          item.near = near;
          item.el.toggleAttribute("data-near", near);
        }

        const nx = clamp(dx / (rect.width / 2), -1, 1);
        const ny = clamp(dy / (rect.height / 2), -1, 1);
        const transformProximity = item.transformEnabled ? activeProximity : activeProximity * 0.28;
        const tx = nx * rect.width * item.magnetic * transformProximity;
        const ty = ny * rect.height * item.magnetic * transformProximity;
        const rx = -ny * item.maxTilt * transformProximity;
        const ry = nx * item.maxTilt * transformProximity;

        const pressFactor = item.pressed ? 1 : 0;
        const scale =
          1 + activeProximity * item.zoom + (item.hovered ? 0.008 : 0) - pressFactor * (item.transformEnabled ? 0.022 : 0.012);
        const shadowX = -nx * (item.variant === "card" ? 16 : 12) * activeProximity;
        const shadowY = 12 + ny * 11 * activeProximity - pressFactor * 4;
        const shadowBlur = 20 + activeProximity * 22 - pressFactor * 8;
        const shadowAlpha = 0.2 + activeProximity * 0.22;
        const textX = -tx * 0.18;
        const textY = -ty * 0.18;
        const warpX = nx * 0.7 * activeProximity;
        const warpY = ny * 0.7 * activeProximity;

        item.el.style.setProperty("--pm-prox", activeProximity.toFixed(4));
        item.el.style.setProperty("--pm-press", pressFactor.toFixed(2));
        item.el.style.setProperty("--pm-tx", `${tx.toFixed(3)}px`);
        item.el.style.setProperty("--pm-ty", `${ty.toFixed(3)}px`);
        item.el.style.setProperty("--pm-rx", `${rx.toFixed(3)}deg`);
        item.el.style.setProperty("--pm-ry", `${ry.toFixed(3)}deg`);
        item.el.style.setProperty("--pm-scale", scale.toFixed(4));
        item.el.style.setProperty("--pm-shadow-x", `${shadowX.toFixed(3)}px`);
        item.el.style.setProperty("--pm-shadow-y", `${shadowY.toFixed(3)}px`);
        item.el.style.setProperty("--pm-shadow-blur", `${shadowBlur.toFixed(3)}px`);
        item.el.style.setProperty("--pm-shadow-alpha", shadowAlpha.toFixed(4));
        item.el.style.setProperty("--pm-text-x", `${textX.toFixed(3)}px`);
        item.el.style.setProperty("--pm-text-y", `${textY.toFixed(3)}px`);
        item.el.style.setProperty("--pm-warp-x", `${warpX.toFixed(3)}deg`);
        item.el.style.setProperty("--pm-warp-y", `${warpY.toFixed(3)}deg`);
      });
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!fromMouse(event)) return;
      pointerX = event.clientX;
      pointerY = event.clientY;
      requestUpdate();
    };

    const onPointerLeaveWindow = () => {
      pointerX = -10_000;
      pointerY = -10_000;
      requestUpdate(true);
    };

    const cleanups: Array<() => void> = [];

    for (const item of records) {
      const onEnter = (event: PointerEvent) => {
        if (!fromMouse(event)) return;
        item.hovered = true;
        requestUpdate(true);
      };
      const onLeave = () => {
        item.hovered = false;
        item.pressed = false;
        requestUpdate(true);
      };
      const onDown = (event: PointerEvent) => {
        if (!fromMouse(event)) return;
        item.pressed = true;
        requestUpdate(true);
      };
      const onUp = () => {
        item.pressed = false;
        requestUpdate(true);
      };

      item.el.addEventListener("pointerenter", onEnter, { passive: true });
      item.el.addEventListener("pointerleave", onLeave, { passive: true });
      item.el.addEventListener("pointerdown", onDown, { passive: true });
      item.el.addEventListener("pointerup", onUp, { passive: true });
      item.el.addEventListener("pointercancel", onUp, { passive: true });
      item.el.addEventListener("pointermove", onPointerMove, { passive: true });

      cleanups.push(() => {
        item.el.removeEventListener("pointerenter", onEnter);
        item.el.removeEventListener("pointerleave", onLeave);
        item.el.removeEventListener("pointerdown", onDown);
        item.el.removeEventListener("pointerup", onUp);
        item.el.removeEventListener("pointercancel", onUp);
        item.el.removeEventListener("pointermove", onPointerMove);
      });
    }

    const onScroll = () => {
      if (!hasActiveElements()) {
        return;
      }

      requestUpdate(true);
    };

    const onResize = () => {
      requestUpdate(true);
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeaveWindow, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    requestUpdate(true);

    return () => {
      cleanups.forEach((cleanup) => cleanup());
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeaveWindow);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
      // leave nothing behind: no class and no number that could tilt an element once the mouse is gone
      for (const item of records) {
        item.el.classList.remove("premium-interactive", "premium-card", "premium-button", "premium-static");
        item.el.removeAttribute("data-near");
        for (const name of Array.from(item.el.style)) {
          if (name.startsWith("--pm-")) item.el.style.removeProperty(name);
        }
      }
    };
  }, [pathname, reduceMotion, mouse]);

  return null;
}
