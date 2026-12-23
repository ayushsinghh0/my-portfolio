"use client";

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { usePath } from "@/components/use-path";
import { useTheme } from "next-themes";
import { MusicToggle } from "@/components/ambient-music";
import { switchThemeFrom } from "@/components/ui/theme-reveal";

/*
  Scene view: the page steps aside and only the scenery behind it is left, full screen. It is one class on
  <html> ("scene-only") and the stylesheet does the rest, so no page re-renders and the scene, which listens
  to the window, keeps answering the pointer. The choice is kept for the visit (a line in the page head puts
  the class back before the first paint), so walking from scene to scene stays in the view. Escape leaves.
*/

const KEY = "ar-scene-view";
const CLASS = "scene-only";

const scenes = [
  { href: "/", label: "Home" },
  { href: "/about", label: "About" },
  { href: "/projects", label: "Projects" },
  { href: "/experience", label: "Experience" },
  { href: "/contact", label: "Contact" },
  { href: "/chat", label: "AyushGPT" },
];

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const isOn = () => document.documentElement.classList.contains(CLASS);
const never = () => false;

function leaveFullscreen() {
  try {
    screen.orientation?.unlock?.();
  } catch {}
  if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
}

export function setSceneView(on: boolean) {
  document.documentElement.classList.toggle(CLASS, on);
  try {
    if (on) sessionStorage.setItem(KEY, "1");
    else sessionStorage.removeItem(KEY);
  } catch {}
  if (!on) leaveFullscreen();
  listeners.forEach((listener) => listener());
}

export const useSceneView = () => useSyncExternalStore(subscribe, isOn, never);

/* true full screen, upright or sideways, whichever way the phone is held: the scenes are drawn for both, so
   nothing is locked. iPhone Safari has none, so there the button is simply not shown and the view fills the
   browser window instead. */
async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) {
      leaveFullscreen();
      return;
    }
    await document.documentElement.requestFullscreen({ navigationUI: "hide" });
  } catch {}
}

const watchFullscreen = (changed: () => void) => {
  document.addEventListener("fullscreenchange", changed);
  return () => document.removeEventListener("fullscreenchange", changed);
};
const isFullscreen = () => Boolean(document.fullscreenElement);
const canFullscreen = () => Boolean(document.fullscreenEnabled);

/** a small framed landscape: two hills and a sun */
export function SceneIcon() {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3" y="4.5" width="18" height="15" rx="3.2" />
      <path d="m3.6 16.4 4.6-4.9 3.6 3.7 2.5-2.4 5.9 5.4" />
      <circle cx="15.6" cy="9.2" r="1.35" />
    </svg>
  );
}

/** the switch that opens the view; it leaves with the rest of the page, the bar below takes over */
export function SceneViewToggle({ className = "", tip = false }: { className?: string; tip?: boolean }) {
  return (
    <button type="button" className={`view-toggle ${className}`} aria-label="Scene view: hide the page and show only the scenery" onClick={() => setSceneView(true)}>
      <SceneIcon />
      {tip ? (
        <span className="ctl-tip" aria-hidden>
          Just the view
        </span>
      ) : null}
    </button>
  );
}

function SceneViewBar() {
  const pathname = usePath();
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const at = Math.max(0, scenes.findIndex((scene) => (scene.href === "/" ? pathname === "/" : pathname.startsWith(scene.href))));
  const go = (step: number) => router.push(scenes[(at + step + scenes.length) % scenes.length].href);
  const fullscreen = useSyncExternalStore(watchFullscreen, isFullscreen, never);
  const offerFullscreen = useSyncExternalStore(subscribe, canFullscreen, never);
  const isDark = resolvedTheme === "dark";

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSceneView(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="view-bar" role="group" aria-label="Scene view">
      <div className="view-row">
        {/* a phone: one scene at a time, stepped through with the arrows */}
        <div className="view-step">
          <button type="button" className="view-btn" aria-label="Previous scene" onClick={() => go(-1)}>
            <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="m14.5 6-6 6 6 6" />
            </svg>
          </button>
          <span className="view-now" aria-live="polite">
            {scenes[at].label}
          </span>
          <button type="button" className="view-btn" aria-label="Next scene" onClick={() => go(1)}>
            <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="m9.5 6 6 6-6 6" />
            </svg>
          </button>
        </div>
        <nav className="view-scenes" aria-label="Scenes">
          {scenes.map((scene) => {
            const current = scene.href === "/" ? pathname === "/" : pathname.startsWith(scene.href);
            return (
              <Link key={scene.href} href={scene.href} prefetch={false} className="view-scene" aria-current={current ? "page" : undefined}>
                {scene.label}
              </Link>
            );
          })}
        </nav>
        <span className="view-rule" aria-hidden />
        <div className="view-actions">
          <MusicToggle className="view-btn" />
          <button
            type="button"
            className="view-btn"
            aria-label={isDark ? "Switch to the light scenes" : "Switch to the night scene"}
            onClick={(event) => switchThemeFrom(event.currentTarget, () => setTheme(isDark ? "light" : "dark"))}
          >
            <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              {isDark ? (
                <>
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
                </>
              ) : (
                <path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7Z" />
              )}
            </svg>
          </button>
          {offerFullscreen ? (
            <button type="button" className="view-btn" aria-pressed={fullscreen} aria-label="Full screen" onClick={toggleFullscreen}>
              <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                {fullscreen ? (
                  <path d="M9 4v3.5A1.5 1.5 0 0 1 7.5 9H4M15 4v3.5A1.5 1.5 0 0 0 16.5 9H20M9 20v-3.5A1.5 1.5 0 0 0 7.5 15H4M15 20v-3.5a1.5 1.5 0 0 1 1.5-1.5H20" />
                ) : (
                  <path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M20 9V5.5A1.5 1.5 0 0 0 18.5 4H15M4 15v3.5A1.5 1.5 0 0 0 5.5 20H9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15" />
                )}
              </svg>
            </button>
          ) : null}
          <button type="button" className="view-btn view-exit" aria-label="Leave scene view" onClick={() => setSceneView(false)}>
            <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden>
              <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
            </svg>
            <span>Back</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/** in the layout once: the laptop's switch (above the sound button) and, while the view is on, its bar */
export function SceneView() {
  const on = useSceneView();
  return (
    <>
      <div className="view-dock">
        <SceneViewToggle tip />
      </div>
      {on ? <SceneViewBar /> : null}
    </>
  );
}
