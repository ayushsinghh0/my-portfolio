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
  if (path.startsWith("/about")) return "about";
  if (path.startsWith("/experience")) return "experience";
  if (path.startsWith("/contact")) return "contact";
  if (path.startsWith("/chat")) return "chat";
  return "home";
}

let engine: Promise<typeof import("./ambient-music")> | null = null;
export const loadEngine = () => (engine ??= import("./ambient-music"));

/*
  Opening the sound. An AudioContext that finds the computer's sound asleep holds the whole page still until it has
  woken, half a second to a second and a quarter on Windows, and there is no way to ask it to do that on the side. A
  plain audio player does wake it on the side. So the first click plays a moment of silence, and the context is made
  once that is heard: by then it takes a few hundredths of a second. The music comes in a second later for it.
  Apple's browsers allow sound only within the tap itself, so there the context is made at once.
*/
let audio: AudioContext | null = null;
let opening: Promise<AudioContext | null> | null = null;
const inTap = () => /apple/i.test(navigator.vendor);

/** a second of silence, over and over; resolves with a way to end it once it is being heard, or cannot be */
function silence() {
  return new Promise<() => void>((resolve) => {
    const rate = 8000;
    const wav = new Uint8Array(44 + rate).fill(128);
    const head = new DataView(wav.buffer);
    // "RIFF", size, "WAVE", "fmt ", 16, one plain channel, rate, bytes a second, 8 bits, "data", size
    [0x52494646, 0x57415645, 0x666d7420, 0x64617461].forEach((word, at) => head.setUint32([0, 8, 12, 36][at], word));
    [36 + rate, 16, 0x10001, rate, rate, 0x80001, rate].forEach((value, at) => head.setUint32([4, 16, 20, 24, 28, 32, 40][at], value, true));
    const url = URL.createObjectURL(new Blob([wav], { type: "audio/wav" }));
    const player = new Audio(url);
    player.loop = true;
    const began = performance.now();
    const end = () => {
      player.pause();
      player.removeAttribute("src");
      player.load();
      URL.revokeObjectURL(url);
    };
    const listen = () => {
      if (player.currentTime > 0.1 || player.error || performance.now() - began > 4000) resolve(end);
      else window.setTimeout(listen, 60);
    };
    player.play().then(listen, () => resolve(end));
  });
}

function make() {
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return (audio = Ctx ? new Ctx({ latencyHint: "playback" }) : null);
}

function open(): Promise<AudioContext | null> {
  if (audio) return Promise.resolve(audio);
  return (opening ??= silence().then((end) => {
    const ac = audio ?? make();
    if (ac) void ac.resume().then(end, end);
    else end();
    return ac;
  }));
}

function begin() {
  if (inTap() && !audio) make();
  // woken within the click, where the browser asks for that
  void audio?.resume();
  void Promise.all([open(), loadEngine()]).then(([ac, engine]) => {
    if (ac && state.on && !state.playing) void engine.play(state.theme, ac);
  });
}

/** start the music if it is wanted; call it from a user gesture */
export function startIfWanted() {
  if (state.on && !state.playing) begin();
}

export function toggleMusic() {
  const on = !state.on;
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {}
  music.set({ on });
  if (on) begin();
  else if (engine) void engine.then((m) => m.stop());
}

export function setTheme(theme: MusicTheme) {
  if (theme === state.theme) return;
  music.set({ theme });
  if (engine) void engine.then((m) => m.change(theme));
}
