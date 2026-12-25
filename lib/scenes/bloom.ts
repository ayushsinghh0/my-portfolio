/*
  Home, in light mode: a meadow in the wind under brushed clouds and far mountains. A great flower stands on each
  side of the page, clear of the cards, with more of its kind going back into the field. The reader picks which
  flower (components/flower-picker.tsx): the ones standing close, a new light sweeps over the grass from the
  right-hand one, and the next ones open.

  The pointer parts the grass, shakes pollen loose, and brings the near grass into focus when it looks down there.

  All of it is geometry worked out from numbers (bloom-shaders.ts, bloom-flowers.ts); there are no pictures in it.
  It is drawn nearest first with a depth buffer, so what is hidden is never painted, into a buffer that also keeps
  how far out of focus each point is; the last passes soften the near ones and smooth the edges of the rest (drawing
  every blade with several samples to a point, as is usual, cost three times all the rest together).

  Space: metres, y up, the eye a metre above the ground looking down -z.
*/

import type { FrameContext, Linked, StageConfig } from "@/lib/stage-engine";
import { flowerOf, type Flower } from "@/lib/scenes/bloom-flowers";
import { LIGHT_KEYS, LIGHTS, SPECIES, type Species } from "@/lib/scenes/bloom-lights";
import * as S from "@/lib/scenes/bloom-shaders";

const { TRAIL } = S;
const TAN = Math.tan((20 * Math.PI) / 180);
const DUST = 64;
const POLLEN = 56;

type GL = WebGL2RenderingContext;
type Uniforms = Record<string, WebGLUniformLocation>;
type Mesh = { v: Float32Array<ArrayBuffer>; e?: Uint16Array<ArrayBuffer> };
type Shape = { vao: WebGLVertexArrayObject; n: number; count: number };
type Target = { fb: WebGLFramebuffer; tex: WebGLTexture; depth?: WebGLRenderbuffer; w: number; h: number };
type Planted = { petals: Shape; far: Shape; hairs: Shape | null; seeds: Shape; paint: Float32Array; loose: Float32Array; wing: Float32Array };
/** one great flower: where it stands, and which it is, and is becoming */
type Head = { x: number; y: number; d: number; size: number; kind: Species; next: Species | null; open: number; wait: number };

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const near = (from: number, to: number, rate: number, dt: number) => to + (from - to) * Math.exp(-rate * dt);
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const paintOf = (list: readonly string[]) => new Float32Array(list.flatMap(rgb));
const lightOf = (kind: Species) => paintOf(LIGHT_KEYS.map((k) => LIGHTS[kind][k]));

function chance(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** four kinds of cloudy noise that repeat without a seam: broad, middling, fine, finest */
function* noise(size: number): Generator<unknown, Uint8Array<ArrayBuffer>, unknown> {
  const out = new Uint8Array(size * size * 4);
  const rnd = chance(9);
  const kinds = [[4, 4], [8, 4], [24, 3], [64, 2]];
  for (let ch = 0; ch < 4; ch++) {
    const [cells, octaves] = kinds[ch];
    const sum = new Float32Array(size * size);
    let amp = 1, total = 0;
    for (let o = 0; o < octaves; o++) {
      const n = cells << o;
      const grid = new Float32Array(n * n).map(() => rnd());
      const f = n / size;
      for (let y = 0; y < size; y++) {
        const gy = y * f, y0 = Math.floor(gy), ty = gy - y0, sy = ty * ty * (3 - 2 * ty);
        const r0 = (y0 % n) * n, r1 = ((y0 + 1) % n) * n;
        for (let x = 0; x < size; x++) {
          const gx = x * f, x0 = Math.floor(gx), tx = gx - x0, sx = tx * tx * (3 - 2 * tx);
          const a = x0 % n, b = (x0 + 1) % n;
          const top = grid[r0 + a] + (grid[r0 + b] - grid[r0 + a]) * sx;
          const low = grid[r1 + a] + (grid[r1 + b] - grid[r1 + a]) * sx;
          sum[y * size + x] += amp * (top + (low - top) * sy);
        }
      }
      total += amp;
      amp *= 0.55;
      yield;
    }
    for (let i = 0; i < sum.length; i++) out[i * 4 + ch] = clamp(0.5 + (sum[i] / total - 0.5) * 1.5) * 255;
  }
  return out;
}

/** how high the four ranges stand along the horizon, farthest first (0.6 of the page is full) */
function ridges(n: number) {
  const rnd = chance(41);
  const bumps = (count: number, from: number, to: number) => Array.from({ length: count }, (_, k) => ({ f: from * (to / from) ** (k / (count - 1)), p: rnd() * 6.28, a: 0.6 ** k }));
  const wave = (b: { f: number; p: number; a: number }[], x: number) => b.reduce((s, w) => s + w.a * Math.sin(x * w.f + w.p), 0);
  const crag = bumps(5, 26, 300), low = bumps(4, 5, 30), roll = bumps(3, 4, 12);
  // the far range as a line of peaks: across the page, up it
  const peaks = [[-0.6, 0.16], [-0.35, 0.3], [-0.2, 0.2], [0.02, 0.33], [0.1, 0.24], [0.17, 0.3], [0.24, 0.17], [0.33, 0.26], [0.4, 0.14], [0.52, 0.1], [0.6, 0.12], [0.655, 0.17], [0.7, 0.33], [0.735, 0.4], [0.76, 0.39], [0.795, 0.455], [0.818, 0.385], [0.85, 0.375], [0.885, 0.385], [0.925, 0.45], [0.95, 0.36], [1.0, 0.29], [1.08, 0.34], [1.2, 0.2], [1.5, 0.3]];
  const out = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.25) * 2;
    let k = 0;
    while (k < peaks.length - 2 && peaks[k + 1][0] < x) k++;
    const [x0, h0] = peaks[k], [x1, h1] = peaks[k + 1];
    const t = clamp((x - x0) / (x1 - x0));
    const far = h0 + (h1 - h0) * (t * 0.55 + 0.45 * t * t * (3 - 2 * t)) + wave(crag, x) * 0.007;
    const second = 0.13 + 0.075 * Math.exp(-(((x - 0.04) / 0.12) ** 2)) + 0.07 * Math.exp(-(((x - 0.87) / 0.16) ** 2)) + wave(low, x) * 0.012;
    const third = 0.085 + wave(roll, x) * 0.012 + 0.03 * smooth(0.55, 0.95, x);
    const last = 0.052 + wave(roll, x * 1.7 + 2) * 0.007;
    [far, second, third, last].forEach((h, c) => (out[i * 4 + c] = clamp(h / 0.6) * 255));
  }
  return out;
}

const blade = (segs: number): Mesh => {
  const v: number[] = [];
  for (let i = 0; i <= segs; i++) v.push(i / segs, -1, i / segs, 1);
  return { v: new Float32Array(v) };
};
const sheet = (nu: number, nv: number, v0: number, v1: number): Mesh => {
  const v: number[] = [], e: number[] = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) v.push(i / nu, v0 + ((v1 - v0) * j) / nv);
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = i * (nv + 1) + j, b = a + nv + 1;
    e.push(a, b, a + 1, a + 1, b, b + 1);
  }
  return { v: new Float32Array(v), e: new Uint16Array(e) };
};

/** a turn, as nine numbers for the shader: round its own stem, lean to the viewer, then with the wind */
function held(lean: number, tilt: number, spin: number) {
  const ca = Math.cos(lean), sa = Math.sin(lean), cb = Math.cos(tilt), sb = Math.sin(tilt), cs = Math.cos(spin), ss = Math.sin(spin);
  const mul = (m: number[][], n: number[][]) => m.map((r) => [0, 1, 2].map((c) => r[0] * n[0][c] + r[1] * n[1][c] + r[2] * n[2][c]));
  const m = mul([[cb, -sb, 0], [sb, cb, 0], [0, 0, 1]], mul([[1, 0, 0], [0, ca, -sa], [0, sa, ca]], [[cs, 0, ss], [0, 1, 0], [-ss, 0, cs]]));
  return [m[0][0], m[1][0], m[2][0], m[0][1], m[1][1], m[2][1], m[0][2], m[1][2], m[2][2]];
}

export function bloomStage(): StageConfig {
  let gl: GL;
  let ready = false;
  const progs: Record<string, { p: WebGLProgram; u: Uniforms }> = {};
  const meshes: Record<string, Mesh> = {};
  const shapes: Record<string, Shape> = {};
  const targets: Record<string, Target> = {};
  const kinds = new Map<Species, Planted>();
  let noiseTex: WebGLTexture, ridgeTex: WebGLTexture;
  let dustBuf: WebGLBuffer;
  const dust = new Float32Array((DUST + POLLEN) * 5);

  // the window, and the field planted for it
  let w = 0, h = 0, grain = 1, crisp = 0, aspect = 1, tan = TAN, plantedFor = "", modest = false;
  let heads: Head[] = [];

  // the light it comes from and goes to
  let pick = 0;
  let from = lightOf(SPECIES[0]);
  let to = from;
  let mix = 1;
  let loose = 0.16;
  let gustAt = 6;

  // the pointer in the field
  let live = 0, focus = 3.1, rest = 3.1, movedAt = -9, dropN = 1, pollenN = 0;
  let lastDrop = [0, 0], lastPollen = [9, 9];
  const drops = Array.from({ length: TRAIL }, () => ({ x: 0, z: 0, r: 1, vx: 0, vz: 0, at: -9, s: 0 }));
  const trail = new Float32Array(TRAIL * 4), trailV = new Float32Array(TRAIL * 2);
  const pollen = Array.from({ length: POLLEN }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, at: -9, s: 0 }));

  // the eye
  let cam = [0, 1, 0], right = [1, 0, 0], up = [0, 1, 0], fwd = [0, 0, -1], sx = 0, sy = 0, time = 0;
  const vp = new Float32Array(16);

  // ---------------------------------------------------------------- making things

  const texture = (tw: number, th: number, data: ArrayBufferView | null, wrap: number, mips: boolean, format: number = gl.RGBA8) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(tw, th))) + 1 : 1, format, tw, th);
    if (data) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, tw, th, gl.RGBA, gl.UNSIGNED_BYTE, data);
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return t;
  };

  /** a shape, drawn once for every row of `data`; `sizes` are the attributes a row holds */
  const instanced = (mesh: string, data: Float32Array<ArrayBuffer>, sizes: number[], start = 0, count?: number, share?: WebGLBuffer): Shape => {
    const { v, e } = meshes[mesh];
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    if (e) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, e, gl.STATIC_DRAW);
    }
    const row = sizes.reduce((a, b) => a + b, 0);
    if (row) {
      gl.bindBuffer(gl.ARRAY_BUFFER, share ?? gl.createBuffer());
      if (!share) gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      let at = start * row * 4;
      sizes.forEach((size, i) => {
        gl.enableVertexAttribArray(i + 1);
        gl.vertexAttribPointer(i + 1, size, gl.FLOAT, false, row * 4, at);
        gl.vertexAttribDivisor(i + 1, 1);
        at += size * 4;
      });
    }
    gl.bindVertexArray(null);
    return { vao, n: e ? e.length : v.length / 2, count: count ?? (row ? data.length / row : 1) };
  };

  const planted = (kind: Species): Planted => {
    let k = kinds.get(kind);
    if (!k) {
      const f: Flower = flowerOf(kind);
      const seeds = gl.createVertexArray();
      gl.bindVertexArray(seeds);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, f.seeds, gl.STATIC_DRAW);
      [0, 1].forEach((i) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16);
      });
      gl.bindVertexArray(null);
      // the stamens (marked 2, see PETAL_VS) are hair thin, and drawn on a shape of their own
      const rows = Array.from({ length: f.petals.length / 16 }, (_, i) => f.petals.subarray(i * 16, i * 16 + 16));
      const some = (hair: boolean) => new Float32Array(rows.filter((r) => (r[12] === 2) === hair).flatMap((r) => [...r]));
      const petals = some(false), hairs = some(true);
      const four = [4, 4, 4, 4];
      k = {
        petals: instanced("petal", petals, four), far: instanced("petalFar", petals, four), hairs: hairs.length ? instanced("hair", hairs, four) : null, seeds: { vao: seeds, n: f.seeds.length / 8, count: 1 },
        paint: paintOf(f.colours), loose: paintOf(f.loose), wing: paintOf(f.wing),
      };
      kinds.set(kind, k);
    }
    return k;
  };

  /** where the great flowers stand: in the clear on either side of the cards, wherever those end in this window */
  const stand = (viewW: number, density: number) => {
    const kind = SPECIES[pick];
    // across and up the window (-1 to 1), how far off, how wide the head is (of the window's height)
    let spots: [number, number, number, number][];
    if (aspect > 1) {
      const half = viewW / 2;
      // the cards end 473 px from the middle; beyond them are the picker on one side and the dock on the other
      const clear = (edge: number) => Math.min(0.97, (473 + clamp((half - edge - 473) / 2, 26, 170)) / half);
      const x = clear(128), left = clear(72);
      spots = [
        [x, -0.02, 3.4, 0.26], [-left, 0.1, 3.4, 0.31],
        [-x + 0.13, -0.13, 6.2, 0.15], [x + 0.05, 0.27, 5.6, 0.15], [-x - 0.2, -0.08, 5.6, 0.16], [x - 0.12, -0.12, 7.0, 0.13],
      ];
    } else {
      // two tall ones by the edges at the top, clear of the words; one low, in the open below the last card
      spots = [[1.03, 0.44, 2.9, 0.2], [-1.02, 0.62, 2.7, 0.19], [-0.5, -0.76, 1.02, 0.15], [0.46, -0.27, 3.0, 0.15], [-0.5, -0.17, 3.6, 0.15], [-0.95, 0.08, 4.8, 0.11]];
    }
    if (density < 0.4) spots.length = 4;
    heads = spots.map(([a, b, d, wide]) => ({ x: a * tan * aspect * d, y: 1 + b * tan * d, d, size: wide * 2 * tan * d * 0.5, kind, next: null, open: 1, wait: 0 }));
    // upright, the near grass is most of what is seen, so less of it is out of focus
    rest = focus = aspect > 1 ? heads[0].d - 0.3 : 1.45;
  };

  /** the field for this shape of window, nearest first, so what is hidden is never painted */
  const plant = (density: number) => {
    const rnd = chance(5);
    const wideAt = (d: number) => tan * aspect * d * 1.16 + 0.75;
    const N = Math.round(40000 * density * clamp(0.62 + aspect * 0.2, 0.7, 1.15));
    const g = new Float32Array(N * 8);
    const clump = Array.from({ length: 6 }, () => [rnd() * 6.28, rnd() * 6.28, 0.7 + rnd() * 2.4, 0.7 + rnd() * 2.4]);
    let split1 = 0, split2 = 0;
    for (let i = 0; i < N; i++) {
      const r = (i + rnd()) / N;
      const d = 0.95 * 36 ** (r ** 0.92);
      if (d < 4.6) split1 = i;
      if (d < 11) split2 = i;
      const x = (rnd() * 2 - 1) * wideAt(d);
      const c = clump.reduce((s, [a, b, fx, fz]) => s + Math.sin(x * fx + a) * Math.sin(d * fz + b), 0) / 2.6;
      const tall = (0.5 + 0.09 * c + 0.2 * (rnd() - 0.42)) * (d < 1.7 ? 0.92 : 1) * (1 + 0.25 * smooth(8, 26, d));
      g.set([x, d, tall, 0.0042 + 0.0036 * rnd() + 0.0007 * d, rnd() * 6.28, (rnd() - 0.5) * 0.55 + 0.12 * c, clamp(0.5 + 0.35 * c + 0.5 * (rnd() - 0.5)), rnd()], i * 8);
    }
    for (const k of ["grassNear", "grassMid", "grassFar", "plume", "flora", "critter"]) if (shapes[k]) gl.deleteVertexArray(shapes[k].vao);
    const buf = gl.createBuffer();
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, g, gl.STATIC_DRAW);
    shapes.grassNear = instanced("bladeNear", g, [4, 4], 0, split1, buf);
    shapes.grassMid = instanced("bladeMid", g, [4, 4], split1, split2 - split1, buf);
    shapes.grassFar = instanced("bladeFar", g, [4, 4], split2, N - split2, buf);

    // plumes: a few loose groups, always slighter than the flowers and never before them
    const half = tan * aspect;
    const spots: [number, number, number][] = aspect > 1
      ? [[-0.95, 2.9, 0.94], [-0.88, 3.7, 1], [-0.6, 3.8, 0.9], [-0.56, 4.7, 1], [-0.97, 4.6, 1], [-0.42, 6.4, 1], [-0.12, 7.6, 1],
        [0.58, 4.2, 0.92], [0.62, 5.0, 1], [0.92, 3.8, 0.94], [0.97, 3.1, 0.96], [0.88, 5.6, 1], [0.24, 7.2, 1], [0.46, 7.8, 1]]
      : [[-0.95, 3.3, 1], [-0.7, 4.4, 1], [-0.92, 5.4, 1], [0.8, 3.7, 1], [0.95, 4.4, 1], [0.6, 6, 1], [-0.3, 7.5, 1], [0.3, 7.8, 1]];
    const hairs = Math.round(380 * clamp(density, 0.4, 1));
    const pl: number[] = [];
    spots.sort((a, b) => a[1] - b[1]).forEach(([sxAt, d, size]) => {
      const x = sxAt * half * d;
      const tall = (1.0 + 0.18 * rnd()) * size;
      const head = 0.25 + 0.05 * rnd();
      const lean = [0.12 + 0.3 * rnd(), (rnd() - 0.5) * 0.25, 0.026 + 0.01 * rnd(), rnd() * 6.28];
      pl.push(x, d, tall, head, -1, 0, 0, 0, ...lean);
      const n = Math.round(hairs * clamp(1.25 - d * 0.09, 0.4, 1));
      for (let i = 0; i < n; i++) pl.push(x, d, tall, head, ((i + rnd()) / n) ** 0.95, rnd() * 6.28, 0.008 + 0.018 * rnd(), rnd(), ...lean);
    });
    shapes.plume = instanced("bladeMid", new Float32Array(pl), [4, 4, 4]);

    // small flowers about the feet of the great ones and through the field, and tufts of seed in the grass
    const fl: number[][] = [];
    for (let i = 0; i < 440 * density; i++) {
      const by = heads[i % 5 < 2 ? 0 : 1];
      const free = i % 5 === 4;
      const d = free ? 1.9 + 6 * rnd() ** 1.15 : by.d + (rnd() - 0.62) * 2.2;
      const x = free ? (rnd() * 2 - 1) * wideAt(d) : by.x + (rnd() + rnd() + rnd() - 1.5) * 1.1;
      fl.push([x, d, 0.42 + 0.2 * rnd(), 0.012 + 0.015 * rnd(), 0, rnd(), rnd(), rnd()]);
    }
    for (let i = 0; i < 70 * density; i++) {
      const d = 2 + 6.5 * rnd() ** 1.3;
      fl.push([(rnd() * 2 - 1) * wideAt(d), d, 0.46 + 0.18 * rnd(), 0.034 + 0.03 * rnd(), 1, rnd() - 0.5, rnd() ** 2.4, rnd()]);
    }
    fl.sort((a, b) => b[1] - a[1]);
    shapes.flora = instanced("quad", new Float32Array(fl.flat()), [4, 4]);

    // butterflies and bees, going round the two great flowers
    const flits: number[] = [];
    for (let i = 0; i < 11; i++) {
      const by = heads[i % 2];
      const bee = i > 4;
      const round = [by.x + (rnd() - 0.5) * by.size * 1.6, by.y + (rnd() - 0.6) * by.size * 1.5, -by.d + 0.25 + rnd() * 0.4, by.size * (0.35 + rnd() * 0.45)];
      const phase = rnd() * 6.28;
      for (const side of bee ? [1] : [-1, 1]) flits.push(bee ? 1 : 0, side, (bee ? 0.055 : 0.105 + (i % 3) * 0.02) * by.size, phase, ...round);
    }
    shapes.critter = instanced("quad", new Float32Array(flits), [4, 4]);
  };

  const target = (name: string, tw: number, th: number, format: number = gl.RGBA8) => {
    const old = targets[name];
    if (old) {
      gl.deleteFramebuffer(old.fb);
      gl.deleteTexture(old.tex);
      if (old.depth) gl.deleteRenderbuffer(old.depth);
    }
    const t: Target = { fb: gl.createFramebuffer(), tex: texture(tw, th, null, gl.CLAMP_TO_EDGE, false, format), w: tw, h: th };
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    if (name === "scene") {
      t.depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, t.depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, tw, th);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, t.depth);
    }
    targets[name] = t;
  };

  const resize = (ctx: FrameContext) => {
    if (ctx.width === w && ctx.height === h) return;
    w = ctx.width;
    h = ctx.height;
    grain = ctx.grain;
    crisp = ctx.crisp;
    aspect = w / h;
    // a narrow window steps back, so as much of the field is seen across it
    tan = aspect > 1 ? TAN : Math.max(TAN, 0.29 / aspect);
    target("scene", w, h);
    target("small", Math.ceil(w / 4), Math.ceil(h / 4));
    target("soft", Math.ceil(w / 4), Math.ceil(h / 4));
    // planted again only when the window's shape has really changed, not when the picture is softened a step
    const shape = `${Math.round(aspect * 20)} ${Math.round(ctx.viewWidth / 60)}`;
    if (shape !== plantedFor) {
      plantedFor = shape;
      stand(ctx.viewWidth, ctx.density);
      plant(ctx.density);
    }
  };

  // ---------------------------------------------------------------- a moment passing

  const ray = (nx: number, ny: number) => {
    const x = nx * tan * aspect, y = ny * tan;
    const v = [0, 1, 2].map((i) => fwd[i] + right[i] * x + up[i] * y);
    const l = Math.hypot(...v);
    return v.map((c) => c / l);
  };

  const shake = (nx: number, ny: number, n: number, wide: number) => {
    const r = ray(nx, ny);
    for (let k = 0; k < n; k++) {
      const j = () => (Math.random() - 0.5) * wide;
      const reach = 2.6 / Math.max(0.3, -r[2]);
      pollenN = (pollenN + 1) % POLLEN;
      Object.assign(pollen[pollenN], { x: cam[0] + r[0] * reach + j(), y: cam[1] + r[1] * reach + j(), z: cam[2] + r[2] * reach, vx: 0.05 + j(), vy: -0.03 + j(), at: time, s: 0.007 + Math.random() * 0.008 });
    }
  };

  const choose = (n: number) => {
    pick = n;
    from = from.map((v, i) => v + (to[i] - v) * smooth(0, 1, mix));
    to = lightOf(SPECIES[n]);
    mix = 0;
    loose = 1;
    heads.forEach((head, i) => {
      head.next = SPECIES[n];
      head.wait = i * 0.11;
    });
  };

  const look = () => {
    cam = [sx * 0.18, 1 + sy * 0.07, sy * -0.1];
    const pitch = -0.012 - sy * 0.018, yaw = -Math.atan2(cam[0], 4) * 0.9;
    const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), syw = Math.sin(yaw);
    fwd = [syw * cp, sp, -cy * cp];
    right = [cy, 0, syw];
    up = [-syw * sp, cp, cy * sp];
    const n = 0.12, fr = 90, kx = 1 / (tan * aspect), ky = 1 / tan;
    const dot = (a: number[]) => -(a[0] * cam[0] + a[1] * cam[1] + a[2] * cam[2]);
    const a = (n + fr) / (n - fr), b = (2 * n * fr) / (n - fr);
    const zt = -dot(fwd);
    vp.set([
      right[0] * kx, up[0] * ky, -fwd[0] * a, fwd[0],
      right[1] * kx, up[1] * ky, -fwd[1] * a, fwd[1],
      right[2] * kx, up[2] * ky, -fwd[2] * a, fwd[2],
      dot(right) * kx, dot(up) * ky, zt * a + b, -zt,
    ]);
  };

  const step = (ctx: FrameContext) => {
    const { dt, pointer } = ctx;
    const t = (time = ctx.time);
    sx = ctx.look.x;
    sy = ctx.look.y;
    look();
    if (ctx.pick !== pick && SPECIES[ctx.pick]) choose(ctx.pick);
    mix = Math.min(1, mix + dt / 1.9);
    // every so often a stronger breath of wind takes some petals with it
    if (t > gustAt) {
      gustAt = t + 9 + 7 * Math.random();
      loose = Math.max(loose, 0.55);
    }
    loose = near(loose, 0.16, 0.3, dt);
    for (const head of heads) {
      if (head.wait > 0) head.wait -= dt;
      else if (head.next) {
        // close, change, open
        head.open = Math.max(0, head.open - dt / 0.5);
        if (head.open <= 0.02) {
          head.kind = head.next;
          head.next = null;
        }
      } else head.open = Math.min(1, head.open + dt / 1.6);
    }

    // where the pointer looks into the grass; it springs back once the pointer has been still a while
    const px = ((pointer.x - ctx.view) * 2) / aspect, py = pointer.y * 2 - 1;
    let ground: number[] | null = null;
    if (pointer.here && t - movedAt < 2.5) {
      const r = ray(px, py);
      if (r[1] < -0.02) {
        const k = (0.32 - cam[1]) / r[1];
        if (-(cam[2] + r[2] * k) < 13) ground = [cam[0] + r[0] * k, cam[2] + r[2] * k];
      }
    }
    live = near(live, ground ? 1 : 0, ground ? 7 : 2.5, dt);
    const head = drops[0];
    if (ground) {
      const [x, z] = ground;
      if (live < 0.1) {
        head.x = x;
        head.z = z;
      }
      const lim = (v: number) => clamp((v / Math.max(dt, 0.008)) * 0.22, -1.1, 1.1);
      head.vx = near(head.vx, lim(x - head.x), 6, dt);
      head.vz = near(head.vz, lim(z - head.z), 6, dt);
      head.x = near(head.x, x, 14, dt);
      head.z = near(head.z, z, 14, dt);
      head.r = 0.17 - z * 0.075;
      if (Math.hypot(x - lastDrop[0], z - lastDrop[1]) > head.r * 0.75) {
        lastDrop = [x, z];
        Object.assign(drops[dropN], { x: head.x, z: head.z, r: head.r * 1.15, vx: head.vx, vz: head.vz, at: t });
        dropN = (dropN % (TRAIL - 1)) + 1;
      }
    }
    head.s = live * 0.85;
    drops.forEach((d, i) => {
      const age = t - d.at;
      if (i) d.s = age > 3 ? 0 : 0.8 * Math.exp(-1.7 * age) * Math.cos(4.2 * age);
      trail.set([d.x, d.z, d.r, d.s], i * 4);
      trailV.set([d.vx, d.vz], i * 2);
    });
    // looking into the near grass brings it into focus
    const low = ground ? smooth(-0.28, -0.6, py) : 0;
    focus = near(focus, rest - (rest - 1) * low, 3, dt);

    // pollen shaken loose along the pointer's way
    if (pointer.here && Math.hypot((px - lastPollen[0]) * aspect, py - lastPollen[1]) > 0.075) {
      lastPollen = [px, py];
      shake(px, py, 3, 0.07);
    }
    for (let i = 0; i < DUST; i++) {
      const a = i * 2.39996;
      const deep = 2.2 + ((i * 0.618) % 1) * 4.2;
      dust.set([
        (((Math.sin(a * 7.3) * 0.5 + 0.5 + t * (0.006 + 0.004 * Math.sin(a))) % 1) * 2 - 1) * 0.9 * tan * aspect * deep,
        0.62 + 0.5 * ((i * 0.37) % 1) + 0.08 * Math.sin(t * 0.7 + a), -deep, 0.011 + 0.008 * ((i * 0.77) % 1),
        (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 1.1 + a * 3))) * 0.9,
      ], i * 5);
    }
    pollen.forEach((p, i) => {
      const age = t - p.at;
      const on = age < 1.5 ? 1 - age / 1.5 : 0;
      dust.set([p.x + p.vx * age, p.y + p.vy * age - 0.03 * age * age, p.z, p.s * (0.6 + 0.4 * on), Math.sqrt(on)], (DUST + i) * 5);
    });
  };

  // ---------------------------------------------------------------- the picture

  const program = (name: string) => {
    const { p, u } = progs[name];
    gl.useProgram(p);
    if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, vp);
    if (u.uCam) gl.uniform3fv(u.uCam, cam);
    if (u.uTime) gl.uniform1f(u.uTime, time);
    if (u.uPx) gl.uniform1f(u.uPx, (2 * tan) / h);
    if (u.uFocus) gl.uniform1f(u.uFocus, focus);
    if (u.uA) gl.uniform3fv(u.uA, from);
    if (u.uB) gl.uniform3fv(u.uB, to);
    if (u.uMix) gl.uniform1f(u.uMix, mix);
    if (u.uFrom) gl.uniform2f(u.uFrom, heads[0].x, -heads[0].d);
    if (u.uNoise) gl.uniform1i(u.uNoise, 0);
    if (u.uAirWide) gl.uniform1f(u.uAirWide, tan * aspect * 1.2);
    if (u.uAir) gl.uniform1i(u.uAir, 3);
    return u;
  };
  const strips = (name: string) => {
    const s = shapes[name];
    gl.bindVertexArray(s.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, s.n, s.count);
  };
  const sheets = (s: Shape) => {
    gl.bindVertexArray(s.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, s.n, gl.UNSIGNED_SHORT, 0, s.count);
  };

  const drawFlowers = () => {
    const t = time;
    const gust = 0.5 + 0.5 * Math.sin(t * 0.43) * Math.sin(t * 0.29 + 1);
    const all = heads.map((head, i) => {
      const f = flowerOf(head.kind), p = i * 1.7;
      // open, they breathe a little
      const open = (1 - (1 - head.open) ** 2.2) * (0.955 + 0.045 * Math.sin(t * 0.7 + p * 2.3));
      const swayX = (0.045 * Math.sin(t * 0.8 + p) + 0.014 * Math.sin(t * 2.1 + p * 3.1) + 0.06 * gust) * head.y + sx * 0.03;
      const at = [head.x + swayX, head.y + 0.01 * Math.sin(t * 1.3 + p), -head.d + 0.02 * Math.sin(t * 0.63 + p)];
      // each turns a little toward the page
      const turn = held(f.lean * open - sy * 0.1 + 0.05 * Math.sin(t * 0.9 + p), -swayX * 1.4 + Math.sign(head.x) * 0.1, p * 2.1 + 0.09 * Math.sin(t * 0.31 + p));
      return { head, k: planted(head.kind), open, at, turn, scale: head.size * f.scale * (0.28 + 0.72 * open), f };
    });
    const set = (u: Uniforms, a: (typeof all)[number], under = 0) => {
      gl.uniform3f(u.uHead, a.at[0], a.at[1] - under * a.head.size, a.at[2]);
      gl.uniform3f(u.uFoot, a.head.x - 0.05, 0, -a.head.d);
      gl.uniform3f(u.uStemC, a.head.x - 0.05 + (a.at[0] - a.head.x) * 0.1, a.at[1] * 0.52, -a.head.d);
      gl.uniform1f(u.uThick, 0.32 + a.head.size * 0.75);
      if (u.uTurn) gl.uniformMatrix3fv(u.uTurn, false, a.turn);
      if (u.uOpen) gl.uniform1f(u.uOpen, a.open);
      if (u.uScale) gl.uniform1f(u.uScale, a.scale);
      if (u.uF) gl.uniform3fv(u.uF, a.k.paint);
    };
    let u = program("petal");
    for (const a of all) {
      set(u, a);
      gl.uniform2fv(u.uStreak, a.f.streak);
      gl.uniform1f(u.uSoft, 0.85 * (1 - smooth(0.35, 0.95, a.open)));
      // only the two great ones are near enough to show every fold
      const great = a.head.d < 4;
      sheets(great ? a.k.petals : a.k.far);
      if (great && a.k.hairs) sheets(a.k.hairs);
    }
    u = program("seed");
    for (const a of all) {
      set(u, a);
      gl.bindVertexArray(a.k.seeds.vao);
      gl.drawArrays(gl.POINTS, 0, a.k.seeds.n);
    }
    u = program("stem");
    for (const a of all) {
      set(u, a, 0.05);
      sheets(shapes.stem);
    }
  };

  /** the near things softened: gathered at a quarter of the size, laid back over, and a breath of grain */
  const lens = () => {
    const { scene, small, soft } = targets;
    gl.bindVertexArray(shapes.screen.vao);
    gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]);
    const pass = (into: Target, picture: WebGLTexture) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, into.fb);
      gl.viewport(0, 0, into.w, into.h);
      gl.bindTexture(gl.TEXTURE_2D, picture);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    let u = program("shrink");
    gl.uniform1i(u.uTex, 1);
    gl.uniform2f(u.uStep, 1 / w, 1 / h);
    pass(small, scene.tex);
    u = program("lens");
    gl.uniform1i(u.uTex, 1);
    gl.uniform2f(u.uReach, 0.017 / aspect, 0.017);
    pass(soft, small.tex);
    u = program("finish");
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.uniform1i(u.uTex, 1);
    gl.uniform1i(u.uSoftTex, 2);
    gl.uniform2f(u.uSoftStep, 1 / soft.w, 1 / soft.h);
    gl.uniform2f(u.uStep, 1 / w, 1 / h);
    gl.uniform1f(u.uGrain, grain);
    gl.uniform1f(u.uCrisp, crisp);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, soft.tex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, scene.tex);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const draw = () => {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, noiseTex);
    // the air first: everything that stands in the field leans by it
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    let u = program("air");
    gl.uniform4fv(u.uTrail, trail);
    gl.uniform2fv(u.uTrailV, trailV);
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets.air.fb);
    gl.viewport(0, 0, targets.air.w, targets.air.h);
    gl.bindVertexArray(shapes.screen.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, targets.air.tex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets.scene.fb);
    gl.viewport(0, 0, w, h);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.clear(gl.DEPTH_BUFFER_BIT);

    program("plume");
    strips("plume");
    program("grass");
    strips("grassNear");
    drawFlowers();
    program("grass");
    strips("grassMid");
    strips("grassFar");
    const now = planted(heads[0].kind);
    u = program("loose");
    gl.uniform1f(u.uLoose, loose);
    gl.uniform3fv(u.uPetal, now.loose);
    sheets(shapes.loose);
    program("ground");
    strips("ground");
    u = program("sky");
    gl.uniform3fv(u.uRight, right);
    gl.uniform3fv(u.uUp, up);
    gl.uniform3fv(u.uFwd, fwd);
    gl.uniform2f(u.uTan, tan * aspect, tan);
    gl.uniform1f(u.uSpread, clamp(1.53 / (2 * tan * aspect), 1, 1.75));
    gl.bindTexture(gl.TEXTURE_2D, ridgeTex);
    gl.uniform1i(u.uRidge, 1);
    gl.bindVertexArray(shapes.screen.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // what is see-through at its edges, laid over; how soft the picture is there stays as it was
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    gl.depthMask(false);
    program("flora");
    strips("flora");
    u = program("critter");
    gl.uniform1f(u.uShow, smooth(0.3, 0.9, heads[0].open));
    gl.uniform3fv(u.uWing, now.wing);
    strips("critter");
    program("dust");
    gl.bindVertexArray(shapes.dust.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, dustBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, dust);
    gl.drawArrays(gl.POINTS, 0, shapes.dust.n);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(true);
    lens();
  };

  return {
    name: "bloom",
    // the scene paints every point itself
    covered: () => ready,
    depth: false,
    smooths: true,
    frag: `void main(){ gl_FragColor = vec4(1.0); }`,
    grades: [{ mul: [1, 1, 1], add: [0, 0, 0], warm: 0 }, { mul: [1, 1, 1], add: [0, 0, 0], warm: 0 }],
    maxScale: 1.5,
    parallax: 1,
    // without WebGL2 it is never whole, and the page keeps the still picture of it
    whole: () => ready,
    *onInit(ctx) {
      if (!ctx.gl2) return;
      gl = ctx.gl2;
      modest = ctx.density < 0.6;
      const list: [string, string, string][] = [
        ["grass", S.GRASS_VS, S.FLAT_FS], ["ground", S.GROUND_VS, S.GROUND_FS], ["sky", S.SKY_VS, S.SKY_FS],
        ["plume", S.PLUME_VS, S.FLAT_FS], ["petal", S.PETAL_VS, S.PETAL_FS], ["stem", S.STEM_VS, S.FLAT_FS], ["seed", S.SEED_VS, S.SEED_FS],
        ["flora", S.FLORA_VS, S.FLORA_FS], ["loose", S.LOOSE_VS, S.FLAT_FS], ["critter", S.CRITTER_VS, S.CRITTER_FS], ["dust", S.DUST_VS, S.DUST_FS],
        ["air", S.SKY_VS, S.AIR_FS], ["shrink", S.SKY_VS, S.SHRINK_FS], ["lens", S.SKY_VS, S.LENS_FS], ["finish", S.SKY_VS, S.FINISH_FS],
      ];
      const linked: [string, Linked][] = list.map(([name, vs, fs]) => [name, ctx.link(vs, fs)]);

      noiseTex = texture(256, 256, yield* noise(256), gl.REPEAT, true);
      ridgeTex = texture(1024, 1, ridges(1024), gl.CLAMP_TO_EDGE, false);
      Object.assign(meshes, {
        bladeNear: blade(5), bladeMid: blade(3), bladeFar: blade(2),
        quad: { v: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]) },
        floor: { v: new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]) },
        petal: modest ? sheet(10, 6, -1, 1) : sheet(15, 11, -1, 1), petalFar: sheet(7, 5, -1, 1), hair: sheet(3, 1, -1, 1),
        stem: sheet(16, 7, 0, Math.PI * 2),
        loose: sheet(6, 4, -1, 1),
      });
      const rnd = chance(77);
      const petals: number[] = [];
      for (let i = 0; i < 74; i++) petals.push((rnd() - 0.5) * 8, rnd(), 1.5 + 6 * rnd() ** 1.3, 0.05 + rnd() * 0.04, 0.7 + rnd() * 0.8, (rnd() < 0.5 ? -1 : 1) * (0.8 + rnd() * 1.5), rnd() * 6.28, i / 74);
      shapes.loose = instanced("loose", new Float32Array(petals), [4, 4]);
      shapes.ground = instanced("floor", new Float32Array(1), []);
      shapes.stem = instanced("stem", new Float32Array(1), []);
      shapes.screen = { vao: gl.createVertexArray(), n: 3, count: 1 };
      // half floats where the browser can draw into them, so the slowest sway has no steps in it
      const fine = gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float");
      target("air", 128, 160, fine ? gl.RGBA16F : gl.RGBA8);
      dustBuf = gl.createBuffer();
      shapes.dust = { vao: gl.createVertexArray(), n: DUST + POLLEN, count: 1 };
      gl.bindVertexArray(shapes.dust.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, dustBuf);
      gl.bufferData(gl.ARRAY_BUFFER, dust.byteLength, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 16);
      gl.bindVertexArray(null);
      yield;

      // opened on the flower the reader last chose, in its own light
      pick = SPECIES[ctx.pick] ? ctx.pick : 0;
      from = to = lightOf(SPECIES[pick]);
      resize(ctx);
      yield;
      // the other four are made now too, so choosing one never has to wait
      for (const kind of SPECIES) {
        planted(kind);
        yield;
      }

      for (const [name, l] of linked) {
        yield* l.wait();
        if (!l.ok()) {
          if (process.env.NODE_ENV !== "production") console.warn(`[bloom] ${name}`, l.log());
          return;
        }
        const u: Uniforms = {};
        const n = gl.getProgramParameter(l.program, gl.ACTIVE_UNIFORMS) as number;
        for (let i = 0; i < n; i++) {
          const info = gl.getActiveUniform(l.program, i)!;
          u[info.name.replace("[0]", "")] = gl.getUniformLocation(l.program, info.name)!;
        }
        progs[name] = { p: l.program, u };
      }
      ready = true;
    },
    onMove: () => {
      movedAt = time;
    },
    // a touch shakes petals and pollen loose
    onDown: (x, y, ctx) => {
      loose = Math.max(loose, 0.75);
      shake(((x - ctx.view) * 2) / aspect, y * 2 - 1, 14, 0.22);
    },
    onDraw: (ctx) => {
      if (!ready) return;
      resize(ctx);
      step(ctx);
      draw();
    },
  };
}
