/*
  The site's music, every note made here by the Web Audio API: no recordings are loaded. Each page has its own
  quiet theme, in the mood of its scene:

    home        snow over a flower meadow: a music box over a soft winter pad, wind
    about       a green meadow under a blue sky: a fingerpicked guitar over a warm pad
    projects    a temple in a valley at sunset: a koto in the old in-scale over a low drone, a far bell
    experience  a red tree above a misty valley: an electric piano, slow and warm, with a soft bass
    contact     a road into the sunset: lo-fi chords, a round bass, a few plucked notes
    chat        a pavilion above the clouds: a zither's plucks and tremolos over an airy pad

  The themes are written as rules, not loops: chords change every few bars and the melody is chosen note by
  note from the theme's scale, so it never repeats exactly. Moving to another page crossfades to its theme.
  Everything runs on the audio thread; the page only schedules a few notes ahead every quarter second.
*/

import { music, type MusicTheme } from "./music-store";

type Rig = {
  ac: BaseAudioContext;
  master: GainNode;
  send: GainNode;
  buses: Record<MusicTheme, GainNode>;
  wind: GainNode;
};

type Voice = { ac: BaseAudioContext; bus: GainNode; send: GainNode; dark: number };

type Theme = {
  /** eighth notes run at twice this a minute */
  bpm: number;
  wind: number;
  /** how many bars each chord lasts */
  bars: number;
  chords: number[][];
  /** the notes a melody may use (midi numbers) */
  scale: number[];
  /** plays one eighth-note step: s counts steps from the start of the theme, at time t */
  step: (v: Voice, s: number, t: number, chord: number[], th: Theme, len: number) => void;
};

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
const chance = (p: number) => Math.random() < p;

// ------------------------------------------------------------------ instruments

/** a music-box or bell tone: one sine bent by another at a ratio of 3.5, the bending dying away fast */
function bell(v: Voice, f: number, t: number, gain: number, decay = 2.6, wet = 0.5) {
  const { ac } = v;
  const car = ac.createOscillator();
  const mod = ac.createOscillator();
  const depth = ac.createGain();
  const amp = ac.createGain();
  car.frequency.value = f;
  mod.frequency.value = f * 3.5;
  depth.gain.setValueAtTime(f * 1.4, t);
  depth.gain.exponentialRampToValueAtTime(f * 0.04, t + decay * 0.5);
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(gain, t + 0.005);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  mod.connect(depth).connect(car.frequency);
  car.connect(amp);
  out(v, amp, wet);
  car.start(t);
  mod.start(t);
  car.stop(t + decay + 0.05);
  mod.stop(t + decay + 0.05);
}

/** a plucked string: a bright triangle that darkens as it dies, sliding into pitch for a koto or zither */
function pluck(v: Voice, f: number, t: number, gain: number, o: { bend?: number; decay?: number; bright?: number; wet?: number } = {}) {
  const { ac } = v;
  const decay = o.decay ?? 1.4;
  const osc = ac.createOscillator();
  const hi = ac.createOscillator();
  const hiGain = ac.createGain();
  const filter = ac.createBiquadFilter();
  const amp = ac.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(f * (1 + (o.bend ?? 0)), t);
  if (o.bend) osc.frequency.exponentialRampToValueAtTime(f, t + 0.09);
  hi.frequency.value = f * 2;
  hiGain.gain.value = 0.28;
  filter.type = "lowpass";
  filter.Q.value = 0.7;
  filter.frequency.setValueAtTime((o.bright ?? 3200) * v.dark, t);
  filter.frequency.exponentialRampToValueAtTime(420, t + decay * 0.6);
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(gain, t + 0.004);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  osc.connect(filter);
  hi.connect(hiGain).connect(filter);
  filter.connect(amp);
  out(v, amp, o.wet ?? 0.35);
  osc.start(t);
  hi.start(t);
  osc.stop(t + decay + 0.05);
  hi.stop(t + decay + 0.05);
}

/** an electric piano: a sine with a little of its octave, a soft strike and a long fade */
function keys(v: Voice, f: number, t: number, dur: number, gain: number) {
  const { ac } = v;
  const a = ac.createOscillator();
  const b = ac.createOscillator();
  const bGain = ac.createGain();
  const amp = ac.createGain();
  a.frequency.value = f;
  b.frequency.value = f * 2;
  bGain.gain.setValueAtTime(0.22, t);
  bGain.gain.exponentialRampToValueAtTime(0.02, t + 0.5);
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  amp.gain.exponentialRampToValueAtTime(gain * 0.35, t + 0.9);
  amp.gain.linearRampToValueAtTime(0, t + dur + 0.6);
  a.connect(amp);
  b.connect(bGain).connect(amp);
  out(v, amp, 0.4);
  a.start(t);
  b.start(t);
  a.stop(t + dur + 0.7);
  b.stop(t + dur + 0.7);
}

/** a pad: two slightly detuned saws per note through a soft low-pass, swelling in and out slowly */
function pad(v: Voice, notes: number[], t: number, dur: number, gain: number, cutoff = 760) {
  const { ac } = v;
  const filter = ac.createBiquadFilter();
  const amp = ac.createGain();
  filter.type = "lowpass";
  filter.Q.value = 0.4;
  filter.frequency.value = cutoff * v.dark;
  const level = gain / Math.max(1, notes.length);
  amp.gain.setValueAtTime(0, t);
  amp.gain.linearRampToValueAtTime(level, t + 2.6);
  amp.gain.setValueAtTime(level, t + dur);
  amp.gain.linearRampToValueAtTime(0, t + dur + 3);
  for (const n of notes) {
    for (const cents of [-6, 6]) {
      const osc = ac.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = hz(n);
      osc.detune.value = cents;
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + dur + 3.1);
    }
  }
  filter.connect(amp);
  out(v, amp, 0.6);
}

/** a round bass or drone note */
function bass(v: Voice, f: number, t: number, dur: number, gain: number) {
  const { ac } = v;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.frequency.value = f;
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(gain, t + 0.03);
  amp.gain.exponentialRampToValueAtTime(gain * 0.5, t + dur * 0.5);
  amp.gain.linearRampToValueAtTime(0, t + dur);
  osc.connect(amp);
  out(v, amp, 0.15);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

function out(v: Voice, node: AudioNode, wet: number) {
  node.connect(v.bus);
  if (wet > 0) {
    const g = v.ac.createGain();
    g.gain.value = wet;
    node.connect(g).connect(v.send);
  }
}

// ------------------------------------------------------------------ the themes

const THEMES: Record<MusicTheme, Theme> = {
  home: {
    bpm: 66,
    wind: 0.05,
    bars: 2,
    chords: [
      [50, 57, 64, 66],
      [47, 54, 61, 64],
      [43, 50, 61, 66],
      [45, 52, 59, 64],
    ],
    scale: [74, 76, 78, 81, 83, 86, 88, 90],
    step(v, s, t, chord, th, len) {
      const inBar = s % 8;
      if (s % (8 * th.bars) === 0) pad(v, chord, t, th.bars * 8 * len, 0.16, 680);
      if (chance(inBar % 2 === 0 ? 0.42 : 0.18)) bell(v, hz(pick(th.scale)), t, 0.05, 2.8, 0.55);
      if (inBar === 0 && chance(0.5)) bell(v, hz(chord[2] + 24), t + len * 0.5, 0.035, 3.2, 0.6);
      // now and then a high glint, like light catching a falling flake
      if (chance(0.04)) bell(v, hz(pick([93, 95, 98])), t + len * Math.random(), 0.018, 1.6, 0.8);
    },
  },
  about: {
    bpm: 76,
    wind: 0.035,
    bars: 2,
    chords: [
      [43, 50, 57, 59],
      [40, 47, 55, 62],
      [36, 48, 55, 59],
      [38, 50, 57, 59],
    ],
    scale: [67, 69, 71, 74, 76, 79],
    step(v, s, t, chord, th, len) {
      const inBar = s % 8;
      if (s % (8 * th.bars) === 0) {
        pad(v, chord, t, th.bars * 8 * len, 0.09, 900);
        bass(v, hz(chord[0]), t, len * 6, 0.07);
      }
      // a fingerpicked pattern over the chord, an octave up
      const pattern = [0, -1, 2, 1, 3, -1, 2, 1];
      const k = pattern[inBar];
      if (k >= 0) pluck(v, hz(chord[k % chord.length] + 12), t, inBar === 0 ? 0.075 : 0.055, { decay: 1.6, bright: 2600 });
      if (inBar === 4 && chance(0.35)) pluck(v, hz(pick(th.scale) + 12), t + len * 0.5, 0.04, { decay: 2.2, bright: 3800, wet: 0.5 });
    },
  },
  projects: {
    bpm: 60,
    wind: 0.045,
    bars: 4,
    chords: [
      [38, 45, 50],
      [38, 45, 50],
      [36, 43, 50],
      [38, 45, 50],
    ],
    // the in-scale on D: D E-flat G A B-flat
    scale: [62, 63, 67, 69, 70, 74, 75, 79],
    step(v, s, t, chord, th, len) {
      if (s % (8 * th.bars) === 0) {
        pad(v, chord, t, th.bars * 8 * len, 0.13, 420);
        // a far temple bell at the start of each phrase
        bell(v, hz(38), t, 0.06, 6, 0.7);
      }
      if (chance(s % 2 === 0 ? 0.34 : 0.12)) {
        const n = hz(pick(th.scale));
        pluck(v, n, t, 0.07, { bend: chance(0.4) ? 0.045 : 0, decay: 2.2, bright: 2400, wet: 0.45 });
        // sometimes the note is struck again, quickly and softer, as a koto player does
        if (chance(0.15)) pluck(v, n, t + len * 0.25, 0.035, { decay: 1.6, bright: 2000 });
      }
    },
  },
  experience: {
    bpm: 64,
    wind: 0.03,
    bars: 2,
    chords: [
      [51, 55, 58, 62],
      [48, 55, 58, 62],
      [44, 48, 51, 55],
      [46, 53, 55, 60],
    ],
    scale: [70, 72, 75, 77, 79, 82],
    step(v, s, t, chord, th, len) {
      const inBar = s % 8;
      if (s % (8 * th.bars) === 0) {
        chord.forEach((n, i) => keys(v, hz(n), t + i * 0.025, th.bars * 8 * len * 0.6, 0.055));
        bass(v, hz(chord[0] - 12), t, len * 7, 0.08);
        pad(v, chord.map((n) => n - 12), t, th.bars * 8 * len, 0.05, 520);
      } else if (inBar === 0 || inBar === 5) {
        keys(v, hz(chord[1 + (s % 3)]), t, len * 3, 0.04);
      }
      if ((inBar === 2 || inBar === 6) && chance(0.4)) keys(v, hz(pick(th.scale)), t, len * 2, 0.045);
    },
  },
  contact: {
    bpm: 72,
    wind: 0.025,
    bars: 2,
    chords: [
      [53, 57, 60, 64],
      [52, 55, 59, 62],
      [50, 53, 57, 64],
      [48, 52, 55, 59],
    ],
    scale: [72, 74, 76, 79, 81, 84],
    step(v, s, t, chord, th, len) {
      const inBar = s % 8;
      if (s % (8 * th.bars) === 0) pad(v, chord, t, th.bars * 8 * len, 0.08, 620);
      // a lazy, swung bass on the root
      if (inBar === 0 || inBar === 5) bass(v, hz(chord[0] - 12), t + (inBar === 5 ? len * 0.15 : 0), len * 2.4, 0.11);
      if (inBar === 0 || inBar === 3) chord.forEach((n) => keys(v, hz(n), t + (inBar === 3 ? len * 0.15 : 0), len * 2.5, 0.022));
      if (inBar === 6 && chance(0.45)) pluck(v, hz(pick(th.scale)), t, 0.045, { decay: 1.8, bright: 1800, wet: 0.5 });
    },
  },
  chat: {
    bpm: 58,
    wind: 0.04,
    bars: 2,
    chords: [
      [45, 52, 55, 59],
      [41, 53, 57, 64],
      [43, 50, 55, 64],
      [40, 47, 55, 62],
    ],
    scale: [69, 72, 74, 76, 79, 81, 84],
    step(v, s, t, chord, th, len) {
      if (s % (8 * th.bars) === 0) pad(v, chord, t, th.bars * 8 * len, 0.12, 820);
      if (chance(s % 2 === 0 ? 0.3 : 0.1)) {
        const n = hz(pick(th.scale));
        if (chance(0.18)) {
          // a tremolo: the same string struck quickly four times, fading
          for (let i = 0; i < 4; i++) pluck(v, n, t + i * len * 0.16, 0.05 * (1 - i * 0.18), { decay: 1.1, bright: 3400, wet: 0.45 });
        } else {
          pluck(v, n, t, 0.065, { bend: chance(0.35) ? 0.03 : 0, decay: 2.4, bright: 3600, wet: 0.5 });
        }
      }
      if (chance(0.03)) bell(v, hz(pick([93, 96, 100])), t, 0.016, 2.2, 0.85);
    },
  },
};

// ------------------------------------------------------------------ the mixer

/** Half a million random numbers, written a few milliseconds' worth at a time: in one go they held a slow phone up
 *  for a quarter of a second, at the reader's very first touch. */
async function fill(d: Float32Array, next: (i: number) => number) {
  let since = performance.now();
  for (let i = 0; i < d.length; i++) {
    d[i] = next(i);
    if ((i & 1023) === 1023 && performance.now() - since > 5) {
      await new Promise((r) => setTimeout(r));
      since = performance.now();
    }
  }
}

type Sounds = { room: AudioBuffer; noise: AudioBuffer };

/** the echo of the room, and the noise the wind is made of */
async function makeSounds(ac: BaseAudioContext, seconds = 3.4): Promise<Sounds> {
  const len = Math.floor(ac.sampleRate * seconds);
  const room = ac.createBuffer(2, len, ac.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    let lp = 0;
    await fill(room.getChannelData(ch), (i) => {
      lp += (Math.random() * 2 - 1 - lp) * 0.32;
      return lp * (1 - i / len) ** 3.4;
    });
  }
  const noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  await fill(noise.getChannelData(0), () => Math.random() * 2 - 1);
  return { room, noise };
}

function buildRig(ac: BaseAudioContext, { room, noise }: Sounds): Rig {
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.ratio.value = 3;
  comp.attack.value = 0.02;
  comp.release.value = 0.3;
  const master = ac.createGain();
  master.gain.value = 0;
  master.connect(comp).connect(ac.destination);

  const conv = ac.createConvolver();
  conv.buffer = room;
  const wet = ac.createGain();
  wet.gain.value = 0.5;
  const send = ac.createGain();
  send.connect(conv).connect(wet).connect(master);

  const buses = {} as Record<MusicTheme, GainNode>;
  (Object.keys(THEMES) as MusicTheme[]).forEach((k) => {
    const g = ac.createGain();
    g.gain.value = 0;
    g.connect(master);
    buses[k] = g;
  });

  // wind: noise through a band-pass whose centre wanders slowly
  const src = ac.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const band = ac.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = 520;
  band.Q.value = 0.6;
  const lfo = ac.createOscillator();
  const lfoDepth = ac.createGain();
  lfo.frequency.value = 0.07;
  lfoDepth.gain.value = 260;
  lfo.connect(lfoDepth).connect(band.frequency);
  const wind = ac.createGain();
  wind.gain.value = 0;
  src.connect(band).connect(wind).connect(master);
  src.start();
  lfo.start();

  return { ac, master, send, buses, wind };
}

/** schedule a theme's steps from step s0 at time t0 until `until`; returns the next step and its time */
function schedule(rig: Rig, theme: MusicTheme, s0: number, t0: number, until: number, dark: number) {
  const th = THEMES[theme];
  const len = 60 / th.bpm / 2;
  const v: Voice = { ac: rig.ac, bus: rig.buses[theme], send: rig.send, dark };
  let s = s0;
  let t = t0;
  while (t < until) {
    const chord = th.chords[Math.floor(s / (8 * th.bars)) % th.chords.length];
    th.step(v, s, t, chord, th, len);
    s++;
    t += len;
  }
  return { s, t };
}

// ------------------------------------------------------------------ playing live

const LEVEL = 0.62;
let rig: Rig | null = null;
let current: MusicTheme | null = null;
let stepAt = 0;
let nextTime = 0;
let timer = 0;
let stopping = 0;

const darkness = () => (document.documentElement.classList.contains("dark") ? 0.7 : 1);

function pump() {
  if (!rig || !current || rig.ac.state !== "running") return;
  const now = rig.ac.currentTime;
  if (nextTime < now) nextTime = now + 0.05;
  const r = schedule(rig, current, stepAt, nextTime, now + 0.8, darkness());
  stepAt = r.s;
  nextTime = r.t;
}

function fadeTo(theme: MusicTheme) {
  if (!rig) return;
  const now = rig.ac.currentTime;
  (Object.keys(rig.buses) as MusicTheme[]).forEach((k) => {
    const g = rig!.buses[k].gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(k === theme ? 1 : 0, now + (k === theme ? 3 : 2.4));
  });
  rig.wind.gain.setTargetAtTime(THEMES[theme].wind, now, 1.5);
  current = theme;
  stepAt = 0;
  nextTime = now + 0.12;
}

const onVisibility = () => {
  if (!rig) return;
  const ac = rig.ac as AudioContext;
  if (document.hidden) void ac.suspend();
  else if (music.get().on && music.get().playing) void ac.resume();
};

let building: Promise<void> | null = null;

/** Build the instruments, silent, ahead of the first note. Handing the room's echo over takes a moment by itself,
 *  so it waits for a pause in what the page is doing, a second or so at most. */
export function ready(ac: AudioContext) {
  return (building ??= makeSounds(ac)
    .then((sounds) => new Promise<Sounds>((go) => {
      const done = () => go(sounds);
      if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(done, { timeout: 1200 });
      else window.setTimeout(done, 60);
    }))
    .then((sounds) => {
      rig = buildRig(ac, sounds);
      document.addEventListener("visibilitychange", onVisibility);
    }));
}

export async function play(theme: MusicTheme, given: AudioContext) {
  window.clearTimeout(stopping);
  if (!rig) {
    await ready(given);
    // turned off again, or on another page, by the time the instruments were ready
    if (!rig || !music.get().on) return;
    theme = music.get().theme;
  }
  const ac = (rig as Rig).ac as AudioContext;
  void ac.resume().then(() => {
    if (!rig) return;
    const now = ac.currentTime;
    rig.master.gain.cancelScheduledValues(now);
    rig.master.gain.setValueAtTime(rig.master.gain.value, now);
    rig.master.gain.linearRampToValueAtTime(LEVEL, now + 2.5);
    if (current !== theme) fadeTo(theme);
    window.clearInterval(timer);
    timer = window.setInterval(pump, 250);
    pump();
    music.set({ playing: true });
  });
}

export function change(theme: MusicTheme) {
  if (rig && music.get().playing && theme !== current) fadeTo(theme);
}

export function stop() {
  music.set({ playing: false });
  if (!rig) return;
  const ac = rig.ac as AudioContext;
  const now = ac.currentTime;
  rig.master.gain.cancelScheduledValues(now);
  rig.master.gain.setValueAtTime(rig.master.gain.value, now);
  rig.master.gain.linearRampToValueAtTime(0, now + 1.2);
  window.clearTimeout(stopping);
  stopping = window.setTimeout(() => {
    window.clearInterval(timer);
    void ac.suspend();
  }, 1300);
}

/** while developing: render a theme offline and measure how loud it is, to keep the themes level */
export async function measure(theme: MusicTheme, seconds = 24) {
  const ac = new OfflineAudioContext(2, 44100 * seconds, 44100);
  const r = buildRig(ac, await makeSounds(ac));
  r.master.gain.value = LEVEL;
  r.buses[theme].gain.value = 1;
  r.wind.gain.value = THEMES[theme].wind;
  schedule(r, theme, 0, 0.05, seconds - 3, 1);
  const buf = await ac.startRendering();
  let peak = 0;
  let sum = 0;
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) {
    const x = Math.abs(d[i]);
    if (x > peak) peak = x;
    sum += x * x;
  }
  return { theme, peak: +peak.toFixed(3), rmsDb: +(10 * Math.log10(sum / d.length)).toFixed(1), buffer: buf };
}
