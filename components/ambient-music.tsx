"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { audioReady, loadEngine, music, prepareAudio, readPreference, setTheme, startIfWanted, themeFor, toggleMusic } from "@/lib/music-store";

/*
  The music follows the page: each page has its own theme and moving between pages crossfades. It is on
  unless someone turned it off before, and it begins with their first click, tap or key press (browsers
  allow sound only after one). The button shows four small bars that move while it plays.
*/

export function useMusic() {
  return useSyncExternalStore(music.subscribe, music.get, music.server);
}

/*
  The sound switch. On: the bars stand up (and move once the music is really playing). Off: they sink to dots
  and a line is drawn through them. Its name stays the same and aria-pressed carries the state, so a screen
  reader says "Background music, pressed" or "not pressed"; a mouse gets a short label beside it.
*/
export function MusicToggle({ className = "", tip = false }: { className?: string; tip?: boolean }) {
  const { on, playing } = useMusic();
  return (
    <button
      type="button"
      className={`music-toggle ${className}`}
      data-playing={playing && on ? "" : undefined}
      aria-pressed={on}
      aria-label="Background music"
      onClick={toggleMusic}
    >
      <span className="music-bars" aria-hidden>
        <i />
        <i />
        <i />
        <i />
      </span>
      {tip ? (
        <span className="ctl-tip" aria-hidden>
          {on ? "Sound on" : "Sound off"}
        </span>
      ) : null}
    </button>
  );
}

const GESTURES = ["pointerup", "keydown", "touchend"] as const;
const STIRS = ["pointermove", "pointerdown", "wheel", "scroll", "keydown", "touchmove"] as const;

/** once the reader's hand has rested for a moment */
function whenRested(run: () => void) {
  let last = performance.now();
  const onStir = () => {
    last = performance.now();
  };
  STIRS.forEach((type) => window.addEventListener(type, onStir, { capture: true, passive: true }));
  const timer = window.setInterval(() => {
    if (performance.now() - last < 1200) return;
    window.clearInterval(timer);
    STIRS.forEach((type) => window.removeEventListener(type, onStir, true));
    run();
  }, 300);
}

export function AmbientMusic() {
  const pathname = usePathname();

  useEffect(() => {
    music.set({ on: readPreference() });
  }, []);

  useEffect(() => {
    setTheme(themeFor(pathname));
  }, [pathname]);
  // The sound is made ready ahead of the first click. Opening it holds the page up for a third of a second, longer
  // on a slow machine, so it is done while nobody is there to see it: once nothing has been touched for a few seconds.
  useEffect(() => {
    const root = document.documentElement;
    const onCalm = () => {
      if (!root.hasAttribute("data-calm") || root.hasAttribute("data-lite")) return;
      window.removeEventListener("calm", onCalm);
      prepareAudio();
    };
    window.addEventListener("calm", onCalm);
    return () => window.removeEventListener("calm", onCalm);
  }, []);

  useEffect(() => {
    const remove = () => GESTURES.forEach((type) => window.removeEventListener(type, first, true));
    function first(event: Event) {
      remove();
      // the button starts or stops the music itself
      if ((event.target as Element | null)?.closest?.(".music-toggle")) return;
      // Opened within the click it would hold up what was clicked, so if it is not open yet it waits for the hand to
      // rest. Apple's browsers allow sound only within the tap itself.
      if (audioReady() || /apple/i.test(navigator.vendor)) startIfWanted();
      else whenRested(startIfWanted);
    }
    GESTURES.forEach((type) => window.addEventListener(type, first, { capture: true, passive: true }));
    if (process.env.NODE_ENV !== "production") (window as unknown as { __music?: unknown }).__music = loadEngine;
    return remove;
  }, []);

  return (
    <div className="music-dock">
      <MusicToggle tip />
    </div>
  );
}
