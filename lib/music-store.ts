/*
  The site's music: whether it is wanted (remembered between visits, on unless turned off), whether it is
  playing, and which page's theme it should be playing. The sound itself lives in ./ambient-music, which is
  only fetched once someone first clicks, taps or presses a key, so a visit that never plays a note never
  loads it.
*/

export type MusicTheme = "home" | "about" | "projects" | "experience" | "contact" | "chat";

export type MusicState = { on: boolean; playing: boolean; theme: MusicTheme };

const KEY = "ar-music";
const SERVER: MusicState = { on: true, playing: false, theme: "home" };
let state: MusicState = SERVER;
const listeners = new Set<() => void>();

export const music = {
  get: () => state,
  server: () => SERVER,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  set(next: Partial<MusicState>) {
    state = { ...state, ...next };
    listeners.forEach((l) => l());
  },
};

export function readPreference() {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function themeFor(path: string): MusicTheme {
  if (path.startsWith("/projects")) return "projects";
  if (path.startsWith("/about") || path.startsWith("/account")) return "about";
  if (path.startsWith("/experience")) return "experience";
  if (path.startsWith("/contact")) return "contact";
  if (path.startsWith("/chat")) return "chat";
  return "home";
}

let engine: Promise<typeof import("./ambient-music")> | null = null;
export const loadEngine = () => (engine ??= import("./ambient-music"));

// The audio context is made and woken inside the gesture itself (Safari allows sound only then); the
// instruments arrive a moment later and play through it.
let audio: AudioContext | null = null;
function unlock() {
  if (!audio) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    audio = new Ctx({ latencyHint: "playback" });
  }
  void audio.resume();
  return audio;
}

/** Make the audio context (silent, and waiting for a gesture to be allowed to sound) and fetch the instruments
 *  before the first click, so that click only has to wake it. Making one waits on the browser's audio service,
 *  a third of a second on a first visit, which done inside the click froze the page for that long. */
export function prepareAudio() {
  if (!state.on || audio) return;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  try {
    audio = new Ctx({ latencyHint: "playback" });
  } catch {
    audio = null;
  }
  const ac = audio;
  void loadEngine().then((m) => ac && m.ready(ac));
}

/** whether the sound is open already, so starting costs nothing */
export const audioReady = () => !!audio;

/** start the music if it is wanted; call it from (or, but for Apple's browsers, after) a user gesture */
export function startIfWanted() {
  if (!state.on || state.playing) return;
  const ac = unlock();
  if (ac) void loadEngine().then((m) => m.play(state.theme, ac));
}

export function toggleMusic() {
  const on = !state.on;
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {}
  music.set({ on });
  if (on) {
    const ac = unlock();
    if (ac) void loadEngine().then((m) => m.play(state.theme, ac));
  } else if (engine) void engine.then((m) => m.stop());
}

export function setTheme(theme: MusicTheme) {
  if (theme === state.theme) return;
  music.set({ theme });
  if (engine) void engine.then((m) => m.change(theme));
}
