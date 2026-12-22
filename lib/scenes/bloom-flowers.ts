import type { Species } from "@/lib/scenes/bloom-lights";

/*
  The five flowers, as numbers. A flower is rings of petals; the shader bends each petal along its length and
  across its width, ruffles its edge and opens it from the bud, so nothing here is a finished shape.
*/

export type Flower = {
  /** 16 numbers a petal: see PETAL_VS */
  petals: Float32Array<ArrayBuffer>;
  /** 8 numbers a seed: place, size, colour, shine */
  seeds: Float32Array<ArrayBuffer>;
  /** throat, middle, edge, streak, filament, leaf dark, leaf light */
  colours: string[];
  streak: [number, number];
  /** how far the head leans to the viewer, and how big it is drawn so that all five look of a size */
  lean: number;
  scale: number;
  /** falling petals and butterfly wings */
  loose: [string, string];
  wing: [string, string];
};

const TAU = Math.PI * 2;

function chance(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Ring = {
  n: number;
  rise: number; curl: number; late: number;
  long: number; wide: number;
  r: number; y: number;
  cup: number; ruffle: number; waves: number;
  depth: number; belly: number; tip: number;
  turn?: number; loose?: number;
};

function build(seed: number, rings: Ring[]) {
  const rnd = chance(seed);
  const out: number[] = [];
  for (const ring of rings) {
    const loose = ring.loose ?? 1;
    for (let i = 0; i < ring.n; i++) {
      const j = () => (rnd() - 0.5) * 2 * loose;
      out.push(
        ((i + (ring.turn ?? 0)) / ring.n) * TAU + j() * 0.1, ring.rise + j() * 0.09, ring.curl + j() * 0.12, ring.late + j() * 0.16,
        ring.long * (1 + j() * 0.07), ring.wide * (1 + j() * 0.08), ring.r, ring.y,
        ring.cup, ring.ruffle * (1 + j() * 0.4), ring.waves + j() * 0.8, rnd(),
        ring.depth, ring.belly, ring.tip, 0,
      );
    }
  }
  return out;
}

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

/** two leaves and a shoot, the same on every stem */
const LEAVES = build(5, [
  { n: 1, rise: 0.42, curl: 0.1, late: -1.0, long: 0.42, wide: 0.075, r: 0.02, y: 0, cup: 0.9, ruffle: 0.004, waves: 3, depth: 3, belly: 0.85, tip: 0.95 },
  { n: 1, rise: 0.62, curl: -0.4, late: -0.7, long: 0.44, wide: 0.07, r: 0.02, y: 0, cup: 0.9, ruffle: 0.004, waves: 3, depth: 3, belly: 0.85, tip: 0.95 },
  { n: 1, rise: 0.8, curl: -0.2, late: -0.5, long: 0.16, wide: 0.03, r: 0.02, y: 0, cup: 0.9, ruffle: 0.002, waves: 3, depth: 3, belly: 0.9, tip: 0.9 },
]);
[[0.25, 0.8], [Math.PI - 0.3, 0.62], [0.6, 0.93]].forEach(([angle, place], i) => {
  LEAVES[i * 16] = angle;
  LEAVES[i * 16 + 15] = place;
});

/** a crown of filaments, each with its anther */
function crown(seed: number, n: number, reach: number, high: number, at: number, colour: string, size: number) {
  const rnd = chance(seed);
  const tip = hex(colour);
  const petals: number[] = [];
  const seeds: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = rnd() * TAU;
    const k = 0.35 + 0.65 * Math.sqrt(rnd());
    const x = reach * k;
    const y = high * (1.12 - 0.4 * k * k) * (0.86 + 0.28 * rnd());
    const l = Math.hypot(x * 0.75, y);
    petals.push(a, Math.atan2(y, x * 0.75), 0, 0, l, 0.0055, x * 0.25, at, 0, 0, 0, rnd(), 2, 0.5, 0.25, 0);
    const s = 0.8 + 0.35 * rnd();
    seeds.push(Math.cos(a) * x, at + y, Math.sin(a) * x, size * s, tip[0] * s, tip[1] * s, tip[2] * s, 0.2);
  }
  return { petals, seeds };
}

/** a dome of seeds set the way a daisy sets them */
function dome(n: number, r: number, high: number, at: number, dark: string, pale: string, size: number) {
  const a = hex(dark), b = hex(pale);
  const seeds: number[] = [];
  for (let i = 0; i < n; i++) {
    const k = Math.sqrt((i + 0.5) / n);
    const t = i * 2.399963;
    const m = i % 9 === 0 ? 0.55 : 0.06 + 0.16 * (i % 3);
    seeds.push(Math.cos(t) * r * k, at + high * (1 - k * k * 0.95), Math.sin(t) * r * k, size * (0.75 + 0.4 * k), ...a.map((v, c) => v + (b[c] - v) * m), 0.32);
  }
  return seeds;
}

const f32 = (...parts: number[][]) => new Float32Array(parts.flat());

function make(species: Species): Flower {
  if (species === "peony") {
    const c = crown(11, 84, 0.2, 0.17, 0.05, "#e9a11f", 0.0125);
    return {
      petals: f32(
        build(3, [
          { n: 7, rise: 0.24, curl: 0.1, late: -0.95, long: 0.96, wide: 0.5, r: 0.05, y: 0.0, cup: 0.4, ruffle: 0.075, waves: 5.5, depth: 0, belly: 1.7, tip: 0.46, turn: 0.35 },
          { n: 6, rise: 0.52, curl: 0.45, late: -0.95, long: 0.84, wide: 0.5, r: 0.05, y: 0.02, cup: 0.75, ruffle: 0.06, waves: 5, depth: 0.3, belly: 1.7, tip: 0.46, turn: 0.1 },
          { n: 5, rise: 0.82, curl: 0.7, late: -0.75, long: 0.7, wide: 0.46, r: 0.06, y: 0.03, cup: 1.0, ruffle: 0.045, waves: 4.6, depth: 0.65, belly: 1.65, tip: 0.46, turn: 0.55 },
          { n: 4, rise: 1.02, curl: 0.8, late: -0.6, long: 0.55, wide: 0.38, r: 0.07, y: 0.04, cup: 1.15, ruffle: 0.035, waves: 4.2, depth: 1, belly: 1.6, tip: 0.48, turn: 0.2 },
        ]),
        c.petals, LEAVES,
      ),
      seeds: f32(c.seeds),
      colours: ["#e8683f", "#ec5f9a", "#fdd3e2", "#cf3a80", "#5a4a55", "#2c2f14", "#69702f"],
      streak: [0.22, 9],
      lean: 0.36, scale: 0.88,
      loose: ["#e8459a", "#fbc3dc"], wing: ["#f0409a", "#7d1448"],
    };
  }
  if (species === "lotus") {
    const c = crown(17, 70, 0.17, 0.15, 0.05, "#f2b61a", 0.012);
    return {
      petals: f32(
        build(7, [
          { n: 8, rise: 0.08, curl: 0.5, late: -0.1, long: 0.95, wide: 0.23, r: 0.06, y: -0.02, cup: 1.0, ruffle: 0.02, waves: 4, depth: 0, belly: 1.05, tip: 0.72 },
          { n: 8, rise: 0.4, curl: 0.65, late: -0.15, long: 0.9, wide: 0.25, r: 0.06, y: 0, cup: 1.05, ruffle: 0.02, waves: 4, depth: 0.25, belly: 1.08, tip: 0.7, turn: 0.5 },
          { n: 7, rise: 0.72, curl: 0.65, late: -0.2, long: 0.8, wide: 0.24, r: 0.06, y: 0.02, cup: 1.1, ruffle: 0.015, waves: 4, depth: 0.5, belly: 1.1, tip: 0.7, turn: 0.2 },
          { n: 6, rise: 0.98, curl: 0.6, late: -0.2, long: 0.68, wide: 0.21, r: 0.05, y: 0.03, cup: 1.15, ruffle: 0.015, waves: 4, depth: 0.75, belly: 1.1, tip: 0.7, turn: 0.6 },
          { n: 5, rise: 1.2, curl: 0.4, late: 0, long: 0.55, wide: 0.17, r: 0.04, y: 0.04, cup: 1.2, ruffle: 0.01, waves: 4, depth: 1, belly: 1.1, tip: 0.7 },
        ]),
        c.petals, LEAVES,
      ),
      seeds: f32(c.seeds),
      colours: ["#f8d414", "#f2814a", "#fbd3b8", "#dd4f24", "#a86a1c", "#2a3010", "#6b7a2c"],
      streak: [0.5, 15],
      lean: 0.3, scale: 0.92,
      loose: ["#ee8a4a", "#fbd9b8"], wing: ["#f08a2a", "#6e3208"],
    };
  }
  if (species === "daisy") {
    return {
      petals: f32(
        build(13, [
          { n: 19, rise: 0.02, curl: 0.35, late: -0.95, long: 0.88, wide: 0.125, r: 0.13, y: -0.02, cup: -0.5, ruffle: 0.012, waves: 3, depth: 0, belly: 1.45, tip: 0.55 },
          { n: 18, rise: 0.16, curl: 0.3, late: -0.8, long: 0.8, wide: 0.12, r: 0.12, y: 0.0, cup: -0.4, ruffle: 0.012, waves: 3, depth: 0.4, belly: 1.4, tip: 0.55, turn: 0.5 },
          { n: 16, rise: 0.36, curl: 0.2, late: -0.7, long: 0.62, wide: 0.1, r: 0.12, y: 0.01, cup: 0.3, ruffle: 0.01, waves: 3, depth: 0.8, belly: 1.35, tip: 0.58, turn: 0.25 },
        ]),
        LEAVES,
      ),
      seeds: f32(dome(330, 0.185, 0.085, 0.045, "#1c1220", "#c9a4b8", 0.0125)),
      colours: ["#8a2fc4", "#9560e0", "#efe0fb", "#6d33bf", "#3a2444", "#10321c", "#2f6a3a"],
      streak: [0.5, 12],
      lean: 0.48, scale: 0.94,
      loose: ["#9a62d8", "#e6d2f6"], wing: ["#a55be0", "#3a1670"],
    };
  }
  if (species === "anemone") {
    const c = crown(23, 120, 0.24, 0.13, 0.05, "#2a1630", 0.0125);
    return {
      petals: f32(
        build(19, [
          { n: 7, rise: 0.2, curl: 0.2, late: -0.75, long: 0.88, wide: 0.44, r: 0.06, y: 0, cup: 0.45, ruffle: 0.06, waves: 7.5, depth: 0, belly: 1.5, tip: 0.5 },
          { n: 6, rise: 0.42, curl: 0.35, late: -0.75, long: 0.76, wide: 0.4, r: 0.06, y: 0.02, cup: 0.65, ruffle: 0.05, waves: 7, depth: 0.55, belly: 1.5, tip: 0.5, turn: 0.5 },
        ]),
        c.petals, LEAVES,
      ),
      seeds: f32(dome(110, 0.09, 0.07, 0.05, "#120b16", "#3d2743", 0.0135), c.seeds),
      colours: ["#ffeadd", "#e23140", "#ff9d86", "#b3142c", "#3a2142", "#1a2c0a", "#56802a"],
      streak: [0.4, 12],
      lean: 0.38, scale: 0.9,
      loose: ["#ea4450", "#ffb7a4"], wing: ["#ffab3d", "#6a2a08"],
    };
  }
  return {
    petals: f32(
      build(29, [
        { n: 3, rise: 0.14, curl: 2.9, late: -1.35, long: 1.0, wide: 0.46, r: 0.03, y: -0.02, cup: 1.15, ruffle: 0.026, waves: 3.4, depth: 0, belly: 1.15, tip: 0.5, loose: 0.5 },
        { n: 3, rise: 0.24, curl: 2.8, late: -1.2, long: 0.98, wide: 0.45, r: 0.03, y: 0, cup: 1.2, ruffle: 0.024, waves: 3.4, depth: 0.6, belly: 1.15, tip: 0.5, turn: 0.5, loose: 0.5 },
      ]),
      LEAVES,
    ),
    seeds: f32(dome(20, 0.05, 0.05, 0.05, "#4a4a10", "#d8c860", 0.014)),
    colours: ["#c8c42c", "#f78f26", "#ffe08c", "#e04a1a", "#8a8a2a", "#26300e", "#5f7a2c"],
    streak: [0.85, 8],
    lean: 0.1, scale: 0.98,
    loose: ["#f78a2c", "#ffe29a"], wing: ["#f7a51e", "#7a3a06"],
  };
}

const made = new Map<Species, Flower>();
export function flowerOf(species: Species) {
  let f = made.get(species);
  if (!f) made.set(species, (f = make(species)));
  return f;
}
