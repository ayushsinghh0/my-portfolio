"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { loadEngine, music, prepareAudio, readPreference, setTheme, startIfWanted, themeFor, toggleMusic } from "@/lib/music-store";
import { whenQuiet } from "@/lib/when-quiet";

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

export function AmbientMusic() {
  const pathname = usePathname();

  useEffect(() => {
    music.set({ on: readPreference() });
  }, []);

  useEffect(() => {
    setTheme(themeFor(pathname));
  }, [pathname]);
  // The sound is made ready ahead of the first click. Opening it holds the page up for a third of a second, longer
  // on a slow phone, so on a first visit it is done where nobody can see it: behind the loading screen once that
  // gets as far as the scenery, or, on a phone or a computer too busy to get there, while the screen slides away.
  // That movement does not run on the page's thread, and nothing beneath can be touched yet.
  useEffect(() => {
    if (!document.documentElement.hasAttribute("data-loading")) return whenQuiet(prepareAudio);
    const events = window.matchMedia("(pointer: coarse)").matches ? ["warm-done"] : ["warm-scenes", "warm-done"];
    let frame = 0;
    const open = () => {
      events.forEach((e) => window.removeEventListener(e, open));
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(prepareAudio);
      });
    };
    events.forEach((e) => window.addEventListener(e, open));
    return () => {
      events.forEach((e) => window.removeEventListener(e, open));
      cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    const remove = () => GESTURES.forEach((type) => window.removeEventListener(type, first, true));
    function first(event: Event) {
      remove();
      // the button starts or stops the music itself
      if ((event.target as Element | null)?.closest?.(".music-toggle")) return;
      startIfWanted();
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
