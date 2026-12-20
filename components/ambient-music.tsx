"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { loadEngine, music, readPreference, setTheme, startIfWanted, themeFor, toggleMusic } from "@/lib/music-store";

/*
  The music follows the page: each page has its own theme and moving between pages crossfades. It is on
  unless someone turned it off before, and it begins with their first click, tap or key press (browsers
  allow sound only after one). The button shows four small bars that move while it plays.
*/

export function useMusic() {
  return useSyncExternalStore(music.subscribe, music.get, music.server);
}

export function MusicToggle({ className = "" }: { className?: string }) {
  const { on, playing } = useMusic();
  return (
    <button
      type="button"
      className={`music-toggle ${className}`}
      data-playing={playing && on ? "" : undefined}
      aria-pressed={on}
      aria-label={on ? "Turn the music off" : "Turn the music on"}
      title={on ? "Music on" : "Music off"}
      onClick={toggleMusic}
    >
      <span className="music-bars" aria-hidden>
        <i />
        <i />
        <i />
        <i />
      </span>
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
      <MusicToggle />
    </div>
  );
}
