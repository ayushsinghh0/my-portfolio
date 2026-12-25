import { type StageConfig, viewport, makeBirds, BIRDS_GLSL, CLOUD_GLSL, type FrameContext, type Grade } from "@/lib/stage-engine";

/*
  The AyushGPT page in light mode: a mountain pavilion at sunset, above a sea of cloud. On the left a dark
  cliff of broken rock carries a double-roofed pavilion; a stone stair with red railings runs down the
  face. Soft pastel clouds glow peach where the low sun reaches them, and cumulus heaps rise from the
  horizon. The backdrop is one full-screen shader; over it, as real geometry, thousands of maple leaves
  and grass blades move in the breeze, and a pointer stroke sends a gust flowing through them. The pointer
  also stirs the sea of cloud and curls the clouds above; scrolling lets the sun go down and the lanterns
  come on. Nothing shifts or zooms with the pointer. Everything is drawn here, by code.
*/

// ---------------------------------------------------------------- the maples, shared by backdrop and leaves

const SUN = [0.46, 0.47];

type TreeDef = { at: [number, number]; size: [number, number]; seed: number; leaves: number; leaf: number; near: boolean };

// 0: a bough reaching in over the top-left corner, in front of everything; 1: under the terrace;
// 2: at the cliff's edge over the sea of cloud; 3: by the foot of the stair; 4: beside the top of the stair
const TREES: TreeDef[] = [
  { at: [-0.8, 0.935], size: [0.26, 0.12], seed: 7, leaves: 2600, leaf: 0.0072, near: true },
  { at: [-0.74, 0.365], size: [0.13, 0.092], seed: 13, leaves: 2200, leaf: 0.0037, near: false },
  { at: [0.2, 0.16], size: [0.1, 0.08], seed: 17, leaves: 1700, leaf: 0.0038, near: false },
  { at: [-0.6, 0.105], size: [0.15, 0.1], seed: 23, leaves: 2600, leaf: 0.0042, near: false },
  { at: [-0.27, 0.375], size: [0.08, 0.066], seed: 11, leaves: 1300, leaf: 0.0033, near: false },
];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// how far above its centre a spray of the near bough meets its branch, in spray radii
const BOUGH_TOP = 0.75;

// each crown is six overlapping clusters of leaves (offset x, y and radius, in crown units); the spare
// fourth slots carry the limb: where it leaves the rock and where it forks
function treeShapes() {
  const tree = new Float32Array(TREES.length * 4);
  const clus = new Float32Array(TREES.length * 6 * 4);
  TREES.forEach((t, ti) => {
    const r = rng(t.seed * 977 + 3);
    tree.set([t.at[0], t.at[1], t.size[0], t.size[1]], ti * 4);
    for (let i = 0; i < 6; i++) {
      let ox: number, oy: number, rad: number;
      if (t.near) {
        // hanging below a branch that comes in from the corner and droops toward its tip
        const u = i / 5;
        ox = -1.05 + u * 1.5 + (r() - 0.5) * 0.12;
        rad = (0.3 + 0.12 * r()) * (1 - 0.3 * u);
        oy = 0.5 - 0.35 * u - 0.45 * u * u - rad * BOUGH_TOP;
      } else {
        // a wide, layered crown spreading from the rock, its sides drooping
        ox = (r() - 0.5) * 1.9;
        oy = (r() - 0.5) * 1.0 - Math.abs(ox) * 0.25 + 0.22;
        rad = 0.22 + 0.22 * r();
      }
      clus.set([ox, oy, rad, 0], (ti * 6 + i) * 4);
    }
    // the trunk leans out of a crack in the rock and is mostly hidden by the crown
    const lean = r() < 0.5 ? -1 : 1;
    const root = t.near ? [-2.0, 1.0] : [lean * (0.3 + 0.2 * r()), -0.95];
    const fork = t.near ? [-1.15, 0.6] : [lean * 0.08, -0.25];
    clus[(ti * 6) * 4 + 3] = root[0];
    clus[(ti * 6 + 1) * 4 + 3] = root[1];
    clus[(ti * 6 + 2) * 4 + 3] = fork[0];
    clus[(ti * 6 + 3) * 4 + 3] = fork[1];
  });
  return { tree, clus };
}

const SHAPES = treeShapes();

// the near bough's branch in its crown units, through where it leaves the corner, its fork and the tops
// of its sprays (the backdrop draws the same line): the leaves hang below it
function boughLine(ti: number) {
  const c = SHAPES.clus;
  const k = (i: number) => (ti * 6 + i) * 4;
  const pts = [
    [c[k(0) + 3], c[k(1) + 3]],
    [c[k(2) + 3], c[k(3) + 3]],
    ...[2, 4, 5].map((i) => [c[k(i)], c[k(i) + 1] + c[k(i) + 2] * BOUGH_TOP]),
  ];
  return (px: number) => {
    if (px <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      if (px <= pts[i][0]) {
        const f = (px - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]);
        return pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f;
      }
    }
    const last = pts[pts.length - 1];
    return last[1] - (px - last[0]) * 1.2;
  };
}

function crownAt(ti: number, px: number, py: number) {
  let d = 0;
  for (let i = 0; i < 6; i++) {
    const o = (ti * 6 + i) * 4;
    const dx = (px - SHAPES.clus[o]) * 0.85;
    const dy = (py - SHAPES.clus[o + 1]) * 1.15;
    const rr = SHAPES.clus[o + 2];
    d += Math.exp(-(dx * dx + dy * dy) / (rr * rr));
  }
  return d - 0.5;
}

// ---------------------------------------------------------------- the backdrop

const FRAG = /* glsl */ `
${BIRDS_GLSL}
${CLOUD_GLSL}

uniform vec4 uTree[5];             // each crown: centre x, y, half size x, y
uniform vec4 uClus[30];            // six clusters to a crown: offset x, y, radius; the limb in the fourth slots
uniform float uGeo;                // 1 when the leaves are drawn as geometry over the backdrop

const vec2 SUN = vec2(0.46, 0.47);
const float SEA = 0.36;            // the top of the sea of cloud
const float HOR = 0.43;            // eye level: the cloud deck and the sea of cloud vanish toward it
const float ST_TOP = 0.466;        // where the stair leaves the terrace
const float PAV = -0.6;            // the pavilion's centre line

uniform vec2 uZoom;                // narrow screens see more of the scene: scene units per screen height, bottom edge

float pxl(){ return uZoom.x / uRes.y; }
// where the pointer is in the scene as this screen frames it
vec2 pointerAt(){ return vec2((uPointer.x - uView) * uZoom.x + uView, uPointer.y * uZoom.x + uZoom.y); }
float sq(float x){ return x * x; }
// arithmetic randomness for use inside loops (no texture reads there, so the shader compiles quickly)
vec4 hash4(vec2 p){
  vec4 q = vec4(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)), dot(p, vec2(419.2, 371.9)), dot(p, vec2(97.3, 241.1)));
  return fract(sin(q) * 43758.5453);
}

// ---------------------------------------------------------------- sky

vec3 sky(vec2 s){
  float h = clamp((s.y - SEA) / (1.0 - SEA), 0.0, 1.0);
  float sd = length((s - SUN) * vec2(0.75, 1.2));
  vec3 c = mix(vec3(1.0, 0.76, 0.52), vec3(0.97, 0.62, 0.6), smoothstep(0.04, 0.4, h));
  c = mix(c, vec3(0.66, 0.57, 0.78), smoothstep(0.34, 0.8, h));
  c = mix(c, vec3(0.45, 0.48, 0.74), smoothstep(0.66, 1.0, h));
  c = mix(c, vec3(0.35, 0.38, 0.64), smoothstep(0.75, 1.0, h) * smoothstep(-0.9, 0.2, 0.4 - s.x));
  c = mix(c, vec3(1.0, 0.88, 0.66), exp(-sd * 5.0) * 0.85);
  c += vec3(1.0, 0.6, 0.36) * exp(-sd * 1.7) * 0.08;
  float disc = length(s - SUN);
  c = mix(c, vec3(1.0, 0.97, 0.88), fall(0.026, 0.03, disc));
  c += vec3(1.0, 0.76, 0.48) * exp(-disc * 22.0) * 0.4;
  return c;
}

// ---------------------------------------------------------------- the clouds

float smax(float a, float b, float k){ float h = max(k - abs(a - b), 0.0) / k; return max(a, b) + h * h * k * 0.25; }

// a small cumulus far off near the horizon, built of rounded heads on a soft flat base: k is its centre x,
// base height, half width and height. Measured in its own heights; positive inside
float cuD(vec2 p, vec4 k, float seed){
  vec2 d = (p - k.xy) / k.w;
  float w = k.z / k.w;
  if (abs(d.x) > w + 1.6 || d.y > 2.6 || d.y < -0.8) return -2.0;
  d.y += (nz(vec2(d.x * 1.3 + seed * 5.1, seed)) - 0.5) * 0.3;
  float e = 0.7 * (1.0 - length(vec2(d.x / (w * 0.85), (d.y - 0.1) / 0.9)));
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float t = (fi + 0.5) / 3.0 - 1.0 + (fract(fi * 0.7548 + seed * 0.31) - 0.5) * 0.2;
    float r = (0.5 + 0.5 * fract(fi * 0.5698 + seed * 0.47)) * (1.0 - 0.4 * t * t);
    e = smax(e, r - length(d - vec2(t * w * 0.8, r * 0.3)), 0.35);
  }
  return e - max(-d.y, 0.0) * 2.2;
}

// distant heaps standing low on the far horizon, softened by the air between
vec3 heaps(vec2 s, vec3 c){
  if (s.y < SEA || s.y > 0.56) return c;
  vec4 K = vec4(0.06, 0.452, 0.1, 0.028);
  float sd = 6.0;
  float e = cuD(s, K, sd);
  vec4 k = vec4(0.3, 0.458, 0.05, 0.02);
  float d = cuD(s, k, 3.0);
  if (d > e) { e = d; K = k; sd = 3.0; }
  if (e < -0.3) return c;
  vec2 lp = (s - K.xy) / K.w;
  float b = billow(lp * 1.4 + vec2(sd * 7.31, sd * 3.17) + vec2(uTime * 0.01, 0.0));
  float D = e + (b - 0.42) * 0.75;
  float a = smoothstep(0.0, 0.3, D);
  if (a <= 0.0) return c;
  float near = exp(-length((s - SUN) * vec2(0.7, 1.0)) * 2.6);
  float lit = clamp(0.35 + (b - 0.42) * 2.5 + 0.15 * lp.y, 0.0, 1.0);
  vec3 cc = mix(vec3(0.74, 0.62, 0.74), mix(vec3(1.0, 0.8, 0.7), vec3(1.0, 0.86, 0.66), near), lit);
  cc = mix(cc, c, 0.4);
  return mix(c, cc, a);
}

// the towering cumulus beside the low sun, built of rounded heads as a painter builds one: a broad base
// sinking behind the far ranges, a tower of heads climbing and leaning a little, a crown spreading at the
// top. Each head is a ball; the one nearest the eye shows, so every head has its own lit side and shaded
// underside, with soft shadow where it sits in front of another. Lower heads are nearer the eye
float bil3(vec2 p){
  float a = 0.5, v = 0.0;
  for (int i = 0; i < 3; i++) { float n = nz(p) * 2.0 - 1.0; v += a * sqrt(n * n + 0.012); p = ROT * p * 2.03 + 1.7; a *= 0.5; }
  return v / 0.875;
}
// the heads blend where they meet, so the creases between them are soft: a running weighted mean of
// the surfaces, the nearest weighing most (acc: the surface's slope x and y, its head's depth, the weight)
void head(vec2 q, vec3 h, float zo, inout vec4 acc, inout float m, inout float e){
  vec2 d = q - h.xy;
  float l = length(d);
  e = smax(e, h.z - l, 0.03);
  if (l < h.z) {
    float z = sqrt(h.z * h.z - l * l) + zo;
    if (z > m) { acc *= exp((m - z) * 90.0); m = z; }
    acc += vec4(d / h.z, zo, 1.0) * exp((z - m) * 90.0);
  }
}
void shadowOf(vec2 q, vec3 h, float zo, float zv, inout float sh){
  // a head nearer the eye shades the heads behind it, a little down and away from the sun
  if (zo <= zv + 0.005) return;
  float l = length(q - h.xy - vec2(0.012, -0.016)) - h.z;
  sh = max(sh, fall(-0.004, h.z * 0.45, l));
}
#define HEADS H(0.578, 0.438, 0.040, 0.120); H(0.625, 0.452, 0.060, 0.125); H(0.715, 0.447, 0.066, 0.130); H(0.805, 0.443, 0.060, 0.122); H(0.885, 0.440, 0.050, 0.118); H(0.598, 0.508, 0.042, 0.085); H(0.668, 0.532, 0.064, 0.090); H(0.758, 0.538, 0.060, 0.088); H(0.838, 0.508, 0.046, 0.082); H(0.645, 0.598, 0.048, 0.055); H(0.712, 0.622, 0.060, 0.060); H(0.790, 0.600, 0.050, 0.052); H(0.668, 0.682, 0.046, 0.032); H(0.745, 0.705, 0.055, 0.035); H(0.642, 0.768, 0.038, 0.008); H(0.702, 0.795, 0.050, 0.012); H(0.775, 0.785, 0.042, 0.010); H(0.738, 0.848, 0.036, 0.000)

// lit as a sunset lights a great cloud seen near the sun: the sun low on the left and beyond it, so each
// head is rimmed with gold on its sun side and lavender in its own shade, paler and bluer on top where
// the open sky lights it. Its edges fade softly into the air, most of all at its base. A quick pointer
// stroke curls it, and it settles again
vec3 tower(vec2 s, vec3 c){
  if (s.x < 0.43 || s.x > 0.95 || s.y > 0.92 || s.y < 0.37) return c;
  vec2 ptr = pointerAt();
  vec2 away = s - ptr;
  vec2 q = s + vec2(-away.y, away.x) * uPointer.w * 0.6 * exp(-dot(away, away) * 40.0);
  vec2 bp = q * 14.0 + vec2(3.7, 9.1) + vec2(uTime * 0.005, 0.0);
  float b = bil3(bp);
  // the billows break the heads' outlines into smaller heads
  q += (vec2(bil3(bp + vec2(5.2, 1.3)), bil3(bp + vec2(1.7, 7.9))) - 0.42) * 0.012;
  vec4 acc = vec4(0.0);
  float m = -1.0;
  float e = -1.0;
#define H(x, y, r, zo) head(q, vec3(x - 0.03, y, r * 1.3), zo, acc, m, e)
  HEADS;
#undef H
  float soft = 0.008 + 0.03 * fall(0.42, 0.52, q.y);
  float a = smoothstep(-soft * 0.3, soft, e + (b - 0.42) * 0.012);
  if (a <= 0.0 || acc.w <= 0.0) return c;
  vec3 best = acc.xyz / acc.w;
  float sh = 0.0;
#define H(x, y, r, zo) shadowOf(q, vec3(x - 0.03, y, r * 1.3), zo, best.z, sh)
  HEADS;
#undef H
  // the head's surface, roughened by its smaller billows
  vec2 sl = best.xy * 0.8;
  vec3 n = vec3(sl, sqrt(max(1.0 - dot(sl, sl), 0.0)));
  float bx = bil3(bp + vec2(0.06, 0.0)), by = bil3(bp + vec2(0.0, 0.06));
  n = normalize(n + vec3(b - bx, b - by, 0.0) * 1.8);
  vec3 L = normalize(vec3(-0.9, 0.3, -0.1));
  float dif = clamp((dot(n, L) + 0.35) / 1.35, 0.0, 1.0);
  // the parts nearer the sun take more of it; deep inside the mass little light gets through
  float reach = 0.4 + 0.6 * exp(-max(q.x - 0.53, 0.0) * 4.0);
  float near = exp(-length((q - SUN) * vec2(0.7, 1.0)) * 2.4);
  float top = smoothstep(0.45, 0.85, q.y);
  vec3 shade = mix(vec3(0.7, 0.56, 0.7), vec3(0.76, 0.7, 0.9), top);
  shade *= 0.82 + 0.3 * max(n.y, 0.0);
  shade *= 1.0 - 0.22 * sh;
  vec3 lit = mix(vec3(1.0, 0.78, 0.66), vec3(1.0, 0.85, 0.6), smoothstep(0.15, 0.7, near));
  vec3 cc = mix(shade, lit, dif * reach * (1.0 - 0.6 * sh));
  // the high heads still hold the last of the sun after the low ones have lost it: rose and gold on top
  cc = mix(cc, vec3(1.0, 0.78, 0.7), smoothstep(0.55, 0.88, q.y) * smoothstep(0.1, 0.8, dif) * 0.5 * (1.0 - sh));
  // the silver lining where a head turns away from us on the sun side
  float rim = pow(1.0 - n.z, 3.0) * max(-n.x, 0.0) * reach;
  cc += vec3(1.0, 0.82, 0.6) * rim * 0.45;
  // the air between: the base melts into the haze over the far ranges
  cc = mix(cc, c, fall(0.4, 0.5, q.y) * 0.45 + fall(0.0, 0.5, a) * 0.2);
  return mix(c, cc, a);
}
// a veil of high cirrus swept across the upper sky, catching pink light, thinning to nothing
vec3 wisps(vec2 s, vec3 c){
  if (s.y < 0.56) return c;
  vec2 r = mat2(0.94, -0.34, 0.34, 0.94) * s;
  float env = exp(-sq((r.y - 0.66) * 7.0)) + 0.8 * exp(-sq((r.y - 0.95) * 6.0)) + 0.6 * exp(-sq((r.y - 1.32) * 4.0));
  env *= smoothstep(0.56, 0.7, s.y) * (1.0 - 0.55 * exp(-s.x * s.x * 5.0) * exp(-sq((s.y - 0.7) * 6.0)));
  if (env < 0.02) return c;
  float w = fbm3(vec2(r.x * 1.4 + uTime * 0.003, r.y * 2.2) + 4.0);
  float n = fbm4(vec2(r.x * 2.4 + w * 1.4, r.y * 15.0 + w * 3.5));
  float a = smoothstep(0.5, 0.78, n) * env * 0.55 + smoothstep(0.35, 0.75, w) * env * 0.1;
  if (a <= 0.001) return c;
  float near = exp(-length((s - SUN) * vec2(0.6, 1.0)) * 2.0);
  vec3 cc = mix(vec3(0.84, 0.76, 0.92), vec3(1.0, 0.8, 0.76), fall(0.6, 0.95, s.y));
  cc = mix(cc, vec3(1.0, 0.86, 0.68), near * 0.6);
  return mix(c, cc, min(a, 0.7));
}

// a soft veil of haze lying along the horizon, linking the far heaps to the great cloud, and thin bars of
// cloud low over the sea, burning gold and pink as the sun goes behind them
vec3 streaks(vec2 s, vec3 c){
  if (s.y < 0.43 || s.y > 0.66 || s.x < -0.2) return c;
  float vn = fbm3(vec2(s.x * 3.2 - uTime * 0.003, s.y * 16.0) + 11.0);
  float veil = exp(-sq((s.y - 0.49 - 0.02 * vn) * 20.0)) * smoothstep(-0.15, 0.3, s.x) * smoothstep(0.35, 0.7, vn);
  float vnear = exp(-length((s - SUN) * vec2(0.5, 1.2)) * 2.6);
  c = mix(c, mix(vec3(0.86, 0.72, 0.82), vec3(1.0, 0.84, 0.66), vnear), veil * 0.4);
  if (s.y < 0.48) return c;
  float band = exp(-sq((s.y - 0.565) * 22.0)) * smoothstep(-0.05, 0.4, s.x);
  float n = fbm3(vec2(s.x * 2.6 + uTime * 0.004, s.y * 34.0));
  float a = smoothstep(0.52, 0.72, n + band * 0.22) * band;
  if (a <= 0.0) return c;
  float near = exp(-length((s - SUN) * vec2(0.6, 1.4)) * 3.0);
  vec3 cc = mix(vec3(0.82, 0.62, 0.74), vec3(1.0, 0.8, 0.62), near);
  cc = mix(cc, vec3(1.0, 0.93, 0.78), near * smoothstep(0.6, 0.8, n) * 0.6);
  return mix(c, cc, a * 0.75);
}

// ---------------------------------------------------------------- far ranges and the sea of cloud

float rangeTop(float x, float base, float amp, float seed){
  return base + amp * fbm3(vec2(x * 3.0 + seed, seed)) + amp * 0.3 * (nz(vec2(x * 16.0, seed)) - 0.5);
}

vec3 ranges(vec2 s, vec3 c){
  float t1 = rangeTop(s.x, SEA + 0.02, 0.09, 3.0);
  if (s.y < t1) {
    float sl = rangeTop(s.x + 0.02, SEA + 0.02, 0.09, 3.0) - rangeTop(s.x - 0.02, SEA + 0.02, 0.09, 3.0);
    float face = smoothstep(-0.01, 0.03, sl * clamp((s.x - SUN.x) * 12.0, -1.0, 1.0));
    vec3 m = mix(vec3(0.5, 0.43, 0.62), vec3(0.9, 0.62, 0.6), face * 0.5);
    c = mix(m, vec3(1.0, 0.76, 0.62), 0.35 + fall(0.0, 0.06, s.y - SEA) * 0.3);
    c += vec3(1.0, 0.72, 0.48) * fall(0.0, 0.003, t1 - s.y) * exp(-abs(s.x - SUN.x) * 3.0) * 0.5;
  }
  float t2 = rangeTop(s.x, SEA - 0.01, 0.06, 9.0);
  if (s.y < t2) c = mix(vec3(0.4, 0.35, 0.56), vec3(1.0, 0.74, 0.62), 0.3 + fall(0.0, 0.05, s.y - SEA + 0.02) * 0.3);
  return c;
}

// the sea of cloud below, a field of rounded heaps seen in perspective
vec2 seaUV(vec2 s){
  float pz = 0.32 / (HOR + 0.05 - min(s.y, SEA + 0.05));
  return vec2(s.x * pz + uTime * 0.01, pz);
}
float heap(vec2 p){
  float a = 0.5, v = 0.0;
  for (int i = 0; i < 3; i++) { float n = nz(p) * 2.0 - 1.0; v += a * sqrt(n * n + 0.04); p = ROT * p * 2.1 + 1.7; a *= 0.5; }
  return v / 0.875;
}
float seaH(vec2 uv){ return heap(uv * vec2(1.6, 1.2)) * 0.75 + nz(uv * 0.45 + 4.0) * 0.35; }
// the low sun rakes across the tops; the heaps between cast soft shadow and the hollows go blue.
// A pointer stroke stirs it, and it settles again.
vec3 sea(vec2 s, vec3 c){
  if (s.y > SEA + 0.07) return c;
  vec2 away = s - pointerAt();
  float pk = uPointer.w * exp(-dot(away, away) * 30.0);
  vec2 q = s + vec2(-away.y, away.x) * pk * 0.9 + away * pk * 0.06;
  vec2 uv = seaUV(q);
  float h = seaH(uv);
  float D = (SEA + 0.012 - q.y) * 8.0 + (h - 0.55) * 0.4;
  if (D < 0.0) return c;
  float a = smoothstep(0.0, 0.14, D);
  vec2 L = normalize(vec2((SUN.x - q.x) * 0.5, 1.0));
  float h1 = seaH(uv + L * 0.04);
  float occ = max(h1 - h - 0.012, 0.0);
  for (int i = 1; i <= 3; i++) {
    float d = 0.04 + float(i) * 0.09;
    occ += max(seaH(uv + L * d) - h - d * 0.3, 0.0);
  }
  float T = exp(-occ * 3.5);
  float face = clamp((h - h1) * 7.0 + 0.55, 0.0, 1.0);
  float lit = T * face;
  float dist = smoothstep(0.0, SEA, q.y);
  float path = exp(-abs(q.x - SUN.x) * (3.2 - 1.6 * dist)) * (0.25 + 0.75 * dist);
  vec3 shade = mix(vec3(0.44, 0.41, 0.64), vec3(0.72, 0.58, 0.7), dist);
  shade = mix(shade, vec3(0.86, 0.64, 0.64), path * 0.3);
  vec3 litC = mix(vec3(1.0, 0.76, 0.72), vec3(1.0, 0.89, 0.7), path);
  vec3 cc = mix(shade, litC, lit * (0.6 + 0.4 * dist));
  cc = mix(cc * vec3(0.82, 0.85, 0.96), cc, smoothstep(0.2, 0.65, h));
  cc += vec3(1.0, 0.7, 0.42) * path * 0.12;
  cc = mix(cc, vec3(1.0, 0.8, 0.66), smoothstep(0.24, SEA + 0.02, q.y) * 0.4);
  return mix(c, cc, a);
}

// ---------------------------------------------------------------- the cliff

// the cliff's edge: a shoulder under the terrace, then a broken fall of ledges and short drops
// (the grass on it is placed from a copy of this in the script, so keep the two the same)
float cliffTop(float x){
  float k = max(0.0, x + 0.38);
  float t = max(k * 7.0 + (fbm3(vec2(x * 2.2, 1.7)) - 0.5) * 2.6 * smoothstep(0.0, 0.12, k), 0.0);
  float ti = floor(t), tf = fract(t);
  float y = 0.446 - (ti + smoothstep(0.5, 0.74, tf) * 0.85 + tf * 0.15) * 0.0714;
  y += (fbm3(vec2(x * 9.0, 2.0)) - 0.5) * 0.03 - abs(fbm3(vec2(x * 21.0, 3.0)) - 0.5) * 0.035;
  y += (nz(vec2(x * 52.0, 5.0)) - 0.5) * 0.006;
  return y - max(0.0, -0.92 - x) * 2.0;
}

// the vertical joints that split the face into great buttresses: how far across from the nearest joint
// (0 on it, 0.5 midway between two, in buttress widths) and how open that joint is
vec2 joint(vec2 g){
  float cx = g.x * 4.2 + (nz(vec2(g.y * 2.6, 1.0)) - 0.5) * 0.9 + (nz(vec2(g.y * 11.0, 2.0)) - 0.5) * 0.12 + (nz(vec2(g.y * 45.0, 3.0)) - 0.5) * 0.05;
  float b = floor(cx + 0.5);
  float has = step(0.35, fract(sin(b * 91.7) * 4375.85)) * smoothstep(0.3, 0.55, nz(vec2(b * 7.1, g.y * 2.0)));
  return vec2(abs(cx - b), has);
}
// the rock's relief: every buttress rounded between its joints, the open joints cut deep, and weathering
// over it all
float rockH(vec2 g){
  vec2 j = joint(g);
  float prof = 1.0 - (0.35 + 0.65 * j.y) * sq(1.0 - 2.0 * j.x);
  float mass = nz(g * vec2(1.6, 0.9) + 4.0);
  // weathering: slabs, fractures and pitting over the faces
  float fr = 1.0 - abs(nz(g * vec2(14.0, 6.0) + 5.0) * 2.0 - 1.0);
  return prof * 0.5 + mass * 0.6 + nz(g * vec2(9.0, 3.5) + 7.0) * 0.16 + fr * 0.05 + nz(g * vec2(28.0, 11.0) + 3.0) * 0.05 + nz(g * vec2(70.0, 30.0)) * 0.014;
}

// weathered cliff rock. We look toward the sun, so most of the face is in its own shade, cool violet-blue
// with the sky it reflects; the shoulders of the buttresses turned toward the sun catch the sunset raking
// across them. Deep joints with soft shadow inside, moss in warm olive on ledges and in hollows, rust
// lichen on the faces, and the broken edge burning where it meets the light
vec3 cliff(vec2 s, vec3 c){
  if (s.x > 0.62 || s.y > 0.5) return c;
  float ct = cliffTop(s.x);
  if (s.y > ct + 0.004) return c;
  float P = pxl();
  float slope = (cliffTop(s.x + 0.004) - ct) / 0.004;
  float inv = inversesqrt(1.0 + slope * slope);
  float dE = (ct - s.y) * inv;
  float toSun = clamp(dot(vec2(-slope, 1.0) * inv, normalize(vec2(1.0, 0.25))), 0.0, 1.0);
  float near = 1.0 - 0.35 * clamp(s.y / 0.45, 0.0, 1.0);
  vec2 g = vec2(s.x, s.y / near);
  float e = 0.003;
  float h0 = rockH(g), hx = rockH(g + vec2(e, 0.0)), hy = rockH(g + vec2(0.0, e));
  vec3 n = normalize(vec3(-(hx - h0) / e * 0.085, -(hy - h0) / e * 0.085, 1.0));
  vec2 j = joint(g);
  float dj = j.x / 4.2;
  float cw = P / near;
  float crack = fall(0.0, 1.2 * cw, dj) * j.y;
  float prof = 1.0 - (0.35 + 0.65 * j.y) * sq(1.0 - 2.0 * j.x);
  // soft shadow down in the joints and hollows
  float ao = (0.6 + 0.4 * smoothstep(0.2, 0.9, prof)) * (1.0 - 0.3 * fall(0.0, 7.0 * cw, dj) * j.y) * (1.0 - crack * 0.85);
  // what the rock is: grey with a little warmth, moss where it gathers, rust lichen on the faces
  float tone = nz(g * vec2(5.0, 7.0) + 7.0);
  vec3 alb = vec3(0.48, 0.44, 0.46) * (0.94 + 0.12 * tone);
  // weathering streaks where water runs down the faces, and a fine grain
  alb *= 0.86 + 0.2 * nz(g * vec2(55.0, 5.0) + 13.0) + 0.08 * nz(g * vec2(160.0, 120.0));
  float moss = smoothstep(0.64, 0.78, fbm3(g * vec2(13.0, 17.0) + 2.0) + 0.4 * max(n.y, 0.0) - 0.25 * max(n.x, 0.0) + 0.15 * fall(0.0, 4.0 * cw, dj) * j.y + 0.18 * fall(0.0, 0.05, dE));
  alb = mix(alb, vec3(0.38, 0.4, 0.17), moss * 0.85);
  float lich = smoothstep(0.68, 0.8, fbm3(g * vec2(18.0, 24.0) + 11.0)) * (1.0 - moss);
  alb = mix(alb, vec3(0.62, 0.33, 0.14), lich * 0.55);
  // light: the cool sky in the shade, sunset raking across the faces turned toward it, a little rosy
  // light thrown up from the sea of cloud below
  float reach = mix(0.55, 1.0, smoothstep(-0.8, -0.3, s.x));
  float sun = smoothstep(0.05, 0.55, dot(n, normalize(vec3(0.85, 0.4, 0.08))));
  vec3 light = vec3(0.52, 0.56, 1.05) * (0.38 + 0.32 * max(n.y, 0.0) + 0.1 * n.z) * ao;
  light += vec3(1.45, 0.78, 0.44) * sun * reach * ao;
  light += vec3(0.42, 0.3, 0.36) * max(-n.y, 0.0) * 0.5 * ao;
  vec3 col = alb * light;
  col *= mix(0.8, 1.0, smoothstep(-0.85, -0.3, s.x));
  col += vec3(1.0, 0.62, 0.36) * fall(0.0, 0.0032, dE) * toSun * toSun * 0.85;
  col = mix(col, vec3(0.54, 0.46, 0.66), fall(-0.05, 0.15, s.y) * 0.3 * smoothstep(-0.4, 0.35, s.x));
  return mix(c, col, smoothstep(-0.8, 0.8, dE / P));
}

// ---------------------------------------------------------------- the stair

// steps counted from the top; the nearer ones look taller
float stepN(float y){ return 24.0 * log(1.0 + 3.0 * max((ST_TOP - y) / ST_TOP, 0.0)) / 1.3863; }
float stepY(float n){ return ST_TOP - ST_TOP * (exp(n * 0.05776) - 1.0) / 3.0; }
float railH(float y){ return 0.024 + (ST_TOP - y) * 0.062; }

// a railing standing on the edge x = a + (ST_TOP - y) * b: a lacquered top rail and kerb, a post at
// every fourth step, slim balusters between
vec4 railing(vec2 s, float a, float b, float lit){
  float y0 = ST_TOP - (s.x - a) / b;
  if (y0 > ST_TOP + 0.002 || y0 < -0.8) return vec4(0.0);
  float rh = railH(y0);
  float hy = s.y - y0;
  if (hy < -0.004 || hy > rh * 1.3) return vec4(0.0);
  float P = pxl();
  float u = clamp((ST_TOP - y0) / ST_TOP, 0.0, 3.0);
  float nn = stepN(y0);
  float pw = 0.003 + 0.0055 * u;
  float k = floor(nn / 4.0 + 0.5) * 4.0;
  float yk = stepY(k);
  float dx = s.x - (a + (ST_TOP - yk) * b);
  float rk = railH(yk);
  float top = smoothstep(rh * 0.8 - P, rh * 0.8 + P, hy) * fall(rh - P, rh + P, hy);
  float kerb = fall(rh * 0.13 - P, rh * 0.13 + P, hy) * smoothstep(-0.004, -0.004 + P, hy);
  float post = fall(pw - P, pw + P, abs(dx)) * fall(rk * 1.18 - P, rk * 1.18 + P, s.y - yk) * smoothstep(-0.004, -0.003, s.y - yk);
  float j = floor(nn + 0.5);
  float dj = s.x - (a + (ST_TOP - stepY(j)) * b);
  float bal = fall(pw * 0.32, pw * 0.32 + P, abs(dj)) * step(rh * 0.12, hy) * step(hy, rh * 0.82);
  float cov = max(max(top, kerb), max(post, bal));
  if (cov <= 0.0) return vec4(0.0);
  vec3 col = mix(vec3(0.22, 0.04, 0.05), vec3(0.55, 0.11, 0.09), lit);
  float side = clamp(dx / pw, -1.0, 1.0);
  vec3 pc = mix(vec3(0.16, 0.03, 0.05), mix(vec3(0.5, 0.1, 0.08), vec3(0.85, 0.3, 0.16), lit), smoothstep(-0.7, 0.9, side));
  col = mix(col, pc, post);
  col += vec3(1.0, 0.55, 0.32) * fall(0.0, rh * 0.09, rh - hy) * top * (0.35 + 0.4 * lit);
  float cap = post * smoothstep(rk * 1.1, rk * 1.18, s.y - yk);
  col = mix(col, vec3(0.1, 0.04, 0.06), cap * 0.7);
  return vec4(col, cov);
}

// stone steps that open out as they come nearer: treads lit by the sky, risers in shade, every nose
// catching the low sun; a dressed side wall under the near edge, the far railing's shadow on the treads
vec3 stair(vec2 s, vec3 c){
  if (s.y > ST_TOP + 0.06 || s.x < -0.56 || s.x > 0.45) return c;
  float P = pxl();
  float xL = -0.512 + (ST_TOP - s.y) * 0.49;
  float xR = -0.428 + (ST_TOP - s.y) * 0.75;
  float yL = ST_TOP - (s.x + 0.512) / 0.49;
  float uL = clamp((ST_TOP - yL) / ST_TOP, 0.0, 3.0);
  float sw = 0.014 + 0.034 * uL;
  if (yL < ST_TOP && s.y < yL && s.y > yL - sw - P) {
    float dv = (yL - s.y) / sw;
    vec3 w = vec3(0.12, 0.095, 0.17) * (0.8 + 0.2 * smoothstep(0.0, 0.3, dv));
    w *= 1.0 - 0.4 * fall(0.0, 0.1, fract(dv * 2.0 + 0.5));
    w *= 1.0 - 0.35 * fall(0.0, 0.06, fract(s.x * 45.0 + floor(dv * 2.0 + 0.5) * 0.5));
    w = mix(w, vec3(0.4, 0.33, 0.45), fall(0.0, 0.14, dv) * 0.75);
    c = mix(c, w, smoothstep(0.0, 2.0 * P, s.y - (yL - sw)));
  }
  if (s.x > xL - P && s.x < xR + P && s.y < ST_TOP && s.y > -0.8) {
    float u = clamp((ST_TOP - s.y) / ST_TOP, 0.0, 3.0);
    float n = stepN(s.y);
    float dn = 51.94 / (1.0 + 3.0 * u) / ST_TOP * P;
    float f = fract(n);
    float tr = mix(0.42, 0.66, min(u, 1.0));
    float ac = clamp((s.x - xL) / (xR - xL), 0.0, 1.0);
    vec4 rs = cell(vec2(floor(n), 41.0));
    float isR = smoothstep(tr - dn, tr + dn, f);
    vec3 tread = vec3(0.38, 0.33, 0.46) * (0.74 + 0.26 * smoothstep(0.0, tr, f)) * (0.9 + 0.14 * rs.z);
    vec3 riser = mix(vec3(0.14, 0.1, 0.18), vec3(0.3, 0.17, 0.21), ac) * (1.0 - 0.35 * smoothstep(tr, 1.0, f));
    vec3 st = mix(tread, riser, isR);
    float nw = max(dn * 1.5, 0.07);
    float nose = smoothstep(tr - nw * 1.6, tr - nw * 0.2, f) * (1.0 - isR);
    st = mix(st, vec3(0.98, 0.66, 0.48), nose * (0.3 + 0.45 * ac));
    float sl = fract(ac * (2.0 + floor(rs.x * 2.0)) + rs.y);
    st *= 1.0 - 0.35 * fall(0.0, 0.025, sl);
    st *= 1.0 - 0.35 * fall(0.0, railH(s.y) * 0.85, xR - s.x);
    c = mix(c, st, smoothstep(xL - P, xL + P, s.x) * fall(xR - P, xR + P, s.x));
  }
  vec4 r = railing(s, -0.428, 0.75, 0.25);
  c = mix(c, r.rgb, r.a);
  r = railing(s, -0.512, 0.49, 0.8);
  c = mix(c, r.rgb, r.a);
  return c;
}

// ---------------------------------------------------------------- the pavilion

// one tier of the roof: concave tiled slopes, eaves sweeping up at the corners, a dark soffit beneath
vec3 roofTier(vec2 s, vec3 c, float hw, float ey, float lift, float top, float ridge, float sd, float lamp){
  float rx = (s.x - PAV) / hw;
  float ax = abs(rx);
  if (ax > 1.0 || s.y < ey - sd - 0.004 || s.y > top + 0.004) return c;
  float P = pxl();
  float eave = ey + lift * ax * ax * ax * ax - 0.003 * (1.0 - ax * ax);
  float k = clamp((ax - ridge) / (1.0 - ridge), 0.0, 1.0);
  float rt = eave + 0.009 + (top - eave - 0.009) * (1.0 - k) * (1.0 - k);
  float sunSide = smoothstep(-0.2, 0.9, rx);
  float so = eave - sd * (1.0 - 0.7 * ax * ax);
  if (s.y < eave && s.y > so - P) {
    vec3 sc = vec3(0.085, 0.045, 0.075);
    sc += vec3(0.22, 0.08, 0.06) * smoothstep(0.3, 0.45, abs(fract(s.x * 130.0) - 0.5)) * smoothstep(so, eave, s.y) * 0.8;
    sc += vec3(1.0, 0.48, 0.2) * lamp * 0.16 * (1.0 - ax);
    c = mix(c, sc, smoothstep(so - P, so + P, s.y));
  }
  if (s.y >= eave - P && s.y < rt + P) {
    float v = clamp((s.y - eave) / max(rt - eave, 0.004), 0.0, 1.0);
    float tf = fract((s.x - PAV) * 150.0 * (1.0 - 0.25 * v));
    float crest = smoothstep(0.08, 0.5, tf) * fall(0.62, 0.94, tf);
    float course = fract(pow(v, 0.8) * 15.0);
    vec3 rf = mix(vec3(0.13, 0.12, 0.21), vec3(0.22, 0.19, 0.3), v);
    rf *= (0.7 + 0.42 * crest) * (1.0 - 0.22 * fall(0.0, 0.14, course));
    rf *= 0.78 + 0.22 * sunSide;
    rf += vec3(1.0, 0.52, 0.3) * sunSide * 0.14 * (0.4 + 0.6 * crest);
    rf += vec3(1.0, 0.6, 0.36) * fall(0.0, 0.0055, rt - s.y) * (0.12 + 0.6 * sunSide);
    float fas = fall(0.0065, 0.0065 + P, s.y - eave);
    vec3 fc = vec3(0.09, 0.045, 0.065) + vec3(1.0, 0.5, 0.3) * fall(0.0, 0.0022, abs(s.y - eave - 0.0058)) * (0.15 + 0.45 * sunSide);
    rf = mix(rf, fc, fas);
    c = mix(c, rf, smoothstep(eave - P, eave + P, s.y) * fall(rt - P, rt + P, s.y));
  }
  return c;
}

// a round silk lantern: dark lacquered caps, ribbed body glowing from within, a bloom on the air that
// grows as the light fails
vec3 lantern(vec2 s, vec3 c, vec2 at, float lamp){
  vec2 d = s - at;
  if (abs(d.x) > 0.09 || abs(d.y) > 0.09) return c;
  float P = pxl();
  float g = 0.3 + 0.7 * lamp;
  float r = length(d * vec2(1.0, 0.85));
  c += vec3(1.0, 0.52, 0.22) * (exp(-r * 55.0) * 0.3 + exp(-r * 16.0) * 0.1) * g;
  c = mix(c, vec3(0.08, 0.04, 0.05), fall(0.0006, 0.0006 + P, abs(d.x)) * step(0.0135, d.y) * step(d.y, 0.026));
  vec2 e = d / vec2(0.0118, 0.0142);
  float body = length(e);
  if (body < 1.1) {
    float gore = e.x / sqrt(max(1.0 - e.y * e.y, 0.05));
    vec3 lc = mix(vec3(0.62, 0.12, 0.06), vec3(1.0, 0.6, 0.3), (1.0 - min(body * body, 1.0)) * (0.4 + 0.6 * g));
    lc = mix(lc, vec3(1.0, 0.86, 0.6), sq(max(1.0 - body, 0.0)) * g);
    lc *= 1.0 - 0.3 * fall(0.0, 0.12, abs(abs(gore) - 0.5));
    lc *= 0.55 + 0.45 * g;
    c = mix(c, lc, fall(1.0 - 1.5 * P / 0.0118, 1.0, body));
  }
  float capT = fall(0.0042, 0.0042 + P, abs(d.x)) * step(0.0118, d.y) * step(d.y, 0.0158);
  float capB = fall(0.0036, 0.0036 + P, abs(d.x)) * step(-0.0155, d.y) * step(d.y, -0.0118);
  c = mix(c, vec3(0.16, 0.09, 0.05), max(capT, capB));
  c = mix(c, vec3(0.6, 0.1, 0.06), fall(0.0007, 0.0007 + P, abs(d.x)) * step(-0.03, d.y) * step(d.y, -0.0155));
  return c;
}

vec3 pavilion(vec2 s, vec3 c, float lamp){
  if (s.x < -1.0 || s.x > -0.27 || s.y < 0.39 || s.y > 0.9) return c;
  float P = pxl();
  float dx = s.x - PAV;
  // under the roof: shade, two far posts and the far railing seen through the open sides
  if (abs(dx) < 0.21 && s.y > 0.468 && s.y < 0.64) {
    c = mix(c, c * vec3(0.5, 0.42, 0.6), smoothstep(0.52, 0.63, s.y) * 0.75);
    float bp = min(abs(s.x - (PAV - 0.148)), abs(s.x - (PAV + 0.118)));
    c = mix(c, vec3(0.17, 0.05, 0.08), fall(0.0055, 0.0055 + P, bp) * 0.9);
    float hb = s.y - 0.484;
    if (hb > 0.0 && hb < 0.018) {
      float fr = max(step(0.014, hb), step(abs(fract(s.x * 110.0) - 0.5), 0.12));
      c = mix(c, vec3(0.2, 0.05, 0.07), fr * 0.85);
    }
  }
  // the terrace: dressed stone, its lip catching the light, dark where it sits on the rock; the stair
  // cuts down through its front
  if (s.x > -0.875 && s.x < -0.35) {
    c *= 1.0 - 0.5 * smoothstep(0.392, 0.424, s.y) * step(s.y, 0.424);
    bool onStair = s.x > -0.512 + (ST_TOP - s.y) * 0.49 && s.x < -0.428 + (ST_TOP - s.y) * 0.75;
    if (s.y > 0.424 && s.y < 0.47 && !onStair) {
      float v = (s.y - 0.424) / 0.046;
      vec3 pc = mix(vec3(0.11, 0.085, 0.15), vec3(0.22, 0.17, 0.25), v);
      float row = floor(v * 2.0);
      pc *= 1.0 - 0.4 * fall(0.0, 0.04, fract(s.x * 21.0 + row * 0.5 + 0.3));
      pc *= 1.0 - 0.35 * fall(0.0, 0.06, fract(v * 2.0));
      pc = mix(pc, vec3(0.46, 0.37, 0.44), smoothstep(0.86, 0.94, v));
      pc += vec3(1.0, 0.5, 0.3) * smoothstep(-0.372, -0.352, s.x) * 0.3;
      pc *= 0.85 + 0.15 * smoothstep(-0.87, -0.5, s.x);
      c = pc;
    }
  }
  // the balustrade round the terrace, open where the stair goes down
  if (s.x > -0.87 && s.x < -0.355 && s.y > 0.468 && s.y < 0.5) {
    float hy = s.y - 0.468;
    float gap = step(-0.515, s.x) * step(s.x, -0.425);
    float pf = abs(fract((s.x + 0.87) / 0.0644) - 0.5) * 0.0644;
    float post = fall(0.0034, 0.0034 + P, pf);
    float top = step(0.025, hy);
    float kerb = step(hy, 0.004);
    float bal = fall(0.0011, 0.0011 + P, abs(fract(s.x * 140.0) - 0.5) / 140.0) * step(hy, 0.025);
    float cov = max(max(top, kerb), max(post, bal)) * (1.0 - gap);
    vec3 bc = mix(vec3(0.3, 0.06, 0.07), vec3(0.55, 0.12, 0.09), post);
    bc += vec3(1.0, 0.55, 0.32) * top * smoothstep(0.028, 0.032, hy) * 0.4;
    c = mix(c, bc, cov);
  }
  // the pillars: round, red, lit along the side that faces the sun, on stone bases
  for (int i = 0; i < 4; i++) {
    float cx = PAV - 0.2 + float(i) * 0.13333;
    float t = (s.x - cx) / 0.0088;
    if (abs(t) < 1.0 && s.y > 0.468 && s.y < 0.638) {
      vec3 pc = mix(vec3(0.18, 0.03, 0.05), vec3(0.58, 0.12, 0.09), smoothstep(-1.0, 0.8, t));
      pc += vec3(1.0, 0.5, 0.28) * smoothstep(0.5, 0.95, t) * 0.4;
      pc *= 0.7 + 0.3 * smoothstep(0.47, 0.53, s.y);
      pc += vec3(1.0, 0.45, 0.2) * lamp * 0.25 * exp(-abs(s.y - 0.59) * 30.0);
      c = mix(c, pc, fall(0.85, 1.0, abs(t)));
    }
    if (abs(s.x - cx) < 0.014 && s.y > 0.468 && s.y < 0.48) c = mix(vec3(0.2, 0.15, 0.23), vec3(0.44, 0.35, 0.41), smoothstep(0.468, 0.48, s.y));
  }
  // the beam under the eaves with its painted band, and the brackets above it
  if (abs(dx) < 0.215 && s.y > 0.612 && s.y < 0.635) {
    float v = (s.y - 0.612) / 0.023;
    vec3 bc = mix(vec3(0.2, 0.04, 0.05), vec3(0.46, 0.1, 0.08), v);
    bc = mix(bc, vec3(0.09, 0.19, 0.22) * (0.8 + 0.3 * v), step(0.3, v) * step(v, 0.66) * 0.75);
    bc += vec3(0.95, 0.68, 0.3) * (fall(0.0, 0.06, abs(v - 0.3)) + fall(0.0, 0.06, abs(v - 0.66))) * 0.25;
    bc += vec3(1.0, 0.5, 0.3) * smoothstep(0.1, 0.215, dx) * 0.12;
    c = bc;
  }
  if (abs(dx) < 0.212 && s.y > 0.635 && s.y < 0.648) {
    float bf = abs(fract(s.x * 55.0) - 0.5);
    c = mix(vec3(0.07, 0.035, 0.06), vec3(0.34, 0.1, 0.08), fall(0.18, 0.3, bf) * smoothstep(0.635, 0.648, s.y));
  }
  for (int i = 0; i < 3; i++) c = lantern(s, c, vec2(PAV - 0.13333 + float(i) * 0.13333, 0.586), lamp);
  // the lower roof, the drum between, the upper roof
  c = roofTier(s, c, 0.31, 0.658, 0.05, 0.75, 0.3, 0.012, lamp);
  if (abs(dx) < 0.094 && s.y > 0.735 && s.y < 0.768) {
    vec3 dc = vec3(0.12, 0.06, 0.09);
    float post = clamp(fall(0.004, 0.004 + P, abs(abs(dx) - 0.088)) + fall(0.003, 0.003 + P, abs(abs(dx) - 0.03)), 0.0, 1.0);
    dc = mix(dc, vec3(0.45, 0.1, 0.08) + vec3(0.6, 0.3, 0.15) * smoothstep(0.0, 0.09, dx) * 0.3, post);
    float lat = step(0.38, abs(fract(s.x * 160.0) - 0.5)) * step(0.742, s.y) * step(s.y, 0.762);
    dc = mix(dc, vec3(0.25, 0.08, 0.07), lat * 0.6 * (1.0 - post));
    c = dc;
  }
  c = roofTier(s, c, 0.19, 0.765, 0.038, 0.84, 0.06, 0.011, lamp);
  if (abs(dx) < 0.014 && s.y > 0.836 && s.y < 0.846) c = mix(vec3(0.08, 0.05, 0.1), vec3(0.6, 0.35, 0.3), smoothstep(0.84, 0.846, s.y) * 0.6);
  float fy = s.y - 0.846;
  if (fy > 0.0 && fy < 0.04) {
    float rad = 0.0022 + 0.004 * exp(-sq((fy - 0.012) / 0.006)) + 0.003 * exp(-sq((fy - 0.026) / 0.004));
    float fin = fall(rad, rad + P, abs(dx)) * fall(0.036, 0.04, fy);
    c = mix(c, mix(vec3(0.1, 0.06, 0.1), vec3(1.0, 0.6, 0.35), smoothstep(-rad * 0.2, rad, dx) * 0.6), fin);
  }
  return c;
}

// ---------------------------------------------------------------- the maples, as the backdrop paints them

float blob(vec2 p, vec4 k){ vec2 d = (p - k.xy) * vec2(0.85, 1.15); return exp(-dot(d, d) / (k.z * k.z)); }
#define CROWN6(p) (blob(p, k0) + blob(p, k1) + blob(p, k2) + blob(p, k3) + blob(p, k4) + blob(p, k5) - 0.5)
float clumps(vec2 p){
  float a = 0.6, v = 0.0;
  for (int i = 0; i < 2; i++) { float n = nz(p) * 2.0 - 1.0; v += a * sqrt(n * n + 0.015); p = ROT * p * 2.2 + 3.1; a *= 0.5; }
  return v / 0.9;
}
// one tapering limb from a to b, in scene units: how far outside it the point is, and how far round
// toward the sun (-1 the shaded side, 1 the lit side)
vec2 limb(vec2 s, vec2 a, vec2 b, float w0, float w1){
  vec2 pa = s - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  vec2 d = pa - ba * h;
  float w = mix(w0, w1, h);
  return vec2(length(d) - w, clamp(dot(d, vec2(0.95, 0.31)) / max(w, 1e-5), -1.0, 1.0));
}
vec2 nearer(vec2 a, vec2 b){ return a.x < b.x ? a : b; }

// the trunk leaving a crack in the rock and the branches spreading into the crown (the near bough: one
// branch reaching in from the corner with the leaves hanging below it), the crown's shadow on the rock and
// its shaded depths. The leaves themselves are real geometry drawn over this; without WebGL2 they are
// painted here instead
vec3 maple(vec2 s, vec3 c, vec4 tr, vec4 k0, vec4 k1, vec4 k2, vec4 k3, vec4 k4, vec4 k5, float shadow){
  vec2 p = (s - tr.xy) / tr.zw;
  if (abs(p.x) > 2.5 || p.y > 1.3 || p.y < -1.2) return c;
  float P = pxl();
  if (shadow > 0.0) {
    vec2 ps = p + vec2(0.45, 0.15);
    c *= 1.0 - 0.55 * smoothstep(-0.35, 0.3, CROWN6(ps)) * shadow * fall(-0.2, 0.5, p.y);
  }
  vec2 R = tr.xy + vec2(k0.w, k1.w) * tr.zw;
  vec2 F = tr.xy + vec2(k2.w, k3.w) * tr.zw;
  float W = tr.w;
  vec2 L;
  if (shadow > 0.0) {
    // where the trunk goes into the rock it sits in its own dark crack
    c *= 1.0 - 0.55 * exp(-dot(s - R, s - R) / sq(W * 0.22));
    L = limb(s, R, F, W * 0.1, W * 0.07);
    L = nearer(L, limb(s, F, tr.xy + mix(vec2(k2.w, k3.w), k0.xy, 0.85) * tr.zw, W * 0.05, W * 0.018));
    L = nearer(L, limb(s, F, tr.xy + mix(vec2(k2.w, k3.w), k1.xy, 0.85) * tr.zw, W * 0.045, W * 0.016));
    L = nearer(L, limb(s, F, tr.xy + mix(vec2(k2.w, k3.w), k3.xy, 0.85) * tr.zw, W * 0.045, W * 0.016));
    L = nearer(L, limb(s, F, tr.xy + mix(vec2(k2.w, k3.w), k5.xy, 0.85) * tr.zw, W * 0.04, W * 0.014));
  } else {
    // the bough: one branch from the corner, running along the tops of its sprays and drooping to the tip
    vec2 b2 = tr.xy + (k2.xy + vec2(0.0, k2.z * ${BOUGH_TOP.toFixed(3)})) * tr.zw;
    vec2 b3 = tr.xy + (k4.xy + vec2(0.0, k4.z * ${BOUGH_TOP.toFixed(3)})) * tr.zw;
    vec2 b4 = tr.xy + (k5.xy + vec2(0.0, k5.z * ${BOUGH_TOP.toFixed(3)})) * tr.zw;
    L = limb(s, R, F, W * 0.16, W * 0.12);
    L = nearer(L, limb(s, F, b2, W * 0.12, W * 0.08));
    L = nearer(L, limb(s, b2, b3, W * 0.08, W * 0.05));
    L = nearer(L, limb(s, b3, b4, W * 0.05, W * 0.02));
    L = nearer(L, limb(s, b2, tr.xy + k3.xy * tr.zw, W * 0.035, W * 0.012));
    L = nearer(L, limb(s, F, tr.xy + k1.xy * tr.zw, W * 0.04, W * 0.014));
  }
  if (L.x < P) {
    vec3 bark = vec3(0.07, 0.045, 0.06) * (0.85 + 0.3 * nz(s * vec2(300.0, 90.0)));
    bark += vec3(0.95, 0.5, 0.28) * smoothstep(0.15, 0.95, L.y) * 0.32;
    bark = mix(bark, vec3(0.16, 0.13, 0.24), fall(-0.9, -0.2, L.y) * 0.4);
    c = mix(c, bark, fall(-P, P, L.x));
  }
  float env = CROWN6(p);
  if (env < -0.45) return c;
  vec2 cq = s * 38.0 + k0.xy * 7.0;
  float cl = clumps(cq);
  if (uGeo > 0.5) {
    // only the shaded depths: the leaves over it carry the light
    // (the bough has none: against the sky its sprays hang open, and its branch shows between them)
    if (shadow <= 0.0) return c;
    float inner = smoothstep(0.0, 0.3, env + (cl - 0.5) * 0.6 - 0.18);
    vec3 m = mix(vec3(0.2, 0.03, 0.045), vec3(0.08, 0.012, 0.03), smoothstep(0.1, 0.9, env));
    return mix(c, m, inner * 0.9);
  }
  float lf = nz(ROT * s * 165.0 + k1.xy * 9.0);
  float D = env + (cl - 0.5) * 0.75 + (lf - 0.5) * 0.55 * fall(0.0, 0.5, abs(env));
  float a = smoothstep(0.0, 0.07, D);
  if (a <= 0.0) return c;
  vec2 dir = normalize(SUN - s);
  vec2 pf = p + dir * tr.w * 0.5 / tr.zw;
  float T = exp(-max(CROWN6(pf), 0.0) * 2.0);
  float face = clamp((cl - clumps(cq + dir * 0.25)) * 5.0 + 0.45, 0.0, 1.0);
  float tone = T * (0.3 + 0.7 * face) * (0.55 + 0.45 * smoothstep(0.25, 0.6, cl)) + (lf - 0.5) * 0.12;
  vec3 m = mix(vec3(0.12, 0.015, 0.045), vec3(0.48, 0.05, 0.06), smoothstep(0.02, 0.3, tone));
  m = mix(m, vec3(1.0, 0.38, 0.14), smoothstep(0.34, 0.8, tone));
  return mix(c, m, a);
}

// the lanterns' own light, added after the time-of-day grade so it holds as the dusk comes down: the silk
// lit from within and a warm bloom on the air
vec3 lampLight(vec2 s, float lamp){
  if (lamp <= 0.001 || s.x < -0.92 || s.x > -0.28 || s.y < 0.44 || s.y > 0.74) return vec3(0.0);
  vec3 g = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    vec2 d = s - vec2(PAV - 0.13333 + float(i) * 0.13333, 0.586);
    float r = length(d * vec2(1.0, 0.85));
    g += vec3(1.0, 0.55, 0.25) * (exp(-r * 60.0) * 0.45 + exp(-r * 14.0) * 0.1);
    g += vec3(1.0, 0.74, 0.44) * 0.5 * fall(0.55, 1.0, length(d / vec2(0.0118, 0.0142)));
  }
  return g * lamp;
}

void main(){
  vec2 s = sceneCoord();
  s = vec2((s.x - uView) * uZoom.x + uView, s.y * uZoom.x + uZoom.y);
  float lamp = smoothstep(0.4, 1.0, uScroll);
  //@start
  vec3 c = sky(s);
  c = wisps(s, c);
  c = streaks(s, c);
  c = heaps(s, c);
  c = tower(s, c);
  c = ranges(s, c);
  c = sea(s, c);
  //@cut
  c = cliff(s, c);
  c = stair(s, c);
  //@cut
  c = pavilion(s, c, lamp);
  // a loop, not four lines: the compiler writes the whole tree out again for every line that names it
  for (int i = 1; i < 5; i++) {
    c = maple(s, c, uTree[i], uClus[i * 6], uClus[i * 6 + 1], uClus[i * 6 + 2], uClus[i * 6 + 3], uClus[i * 6 + 4], uClus[i * 6 + 5], 1.0);
  }
  c = maple(s, c, uTree[0], uClus[0], uClus[1], uClus[2], uClus[3], uClus[4], uClus[5], 0.0);
  //@live
  c = drawBirds(s, c, vec3(0.22, 0.14, 0.24), 0.75);
  c += vec3(1.0, 0.6, 0.3) * uWarm * 0.1 * exp(-length(s - SUN) * 2.2);
  gl_FragColor = vec4(finish(c) + lampLight(s, lamp), 1.0);
}
`;

// ---------------------------------------------------------------- leaves and grass, as real geometry

const GUST = /* glsl */ `
uniform vec4 uGustP[8];   // x, y, radius, age
uniform vec4 uGustV[8];   // direction x speed (x, y), strength, -
// the pointer's wind: each recent stroke pushes along itself and out from its path, spreading as it goes,
// and dies away with a little springy wobble
vec2 gust(vec2 p) {
  vec2 acc = vec2(0.0);
  for (int i = 0; i < 8; i++) {
    vec4 a = uGustP[i];
    vec4 v = uGustV[i];
    if (v.z <= 0.001) continue;
    vec2 d = p - a.xy;
    float r = a.z * (1.0 + a.w * 1.5);
    float f = exp(-dot(d, d) / (r * r));
    float env = exp(-a.w * 1.5) * (1.0 + 0.55 * sin(a.w * 7.0));
    acc += (v.xy + d / (length(d) + 0.02) * 0.3 * length(v.xy)) * (f * env * v.z);
  }
  return acc;
}
`;

const PLACE = /* glsl */ `
uniform vec2 uRes;
uniform float uView;
uniform float uTime;
uniform sampler2D uNoise;
uniform vec2 uZoom;      // scene units per screen height, the scene height at the bottom edge
// a narrow screen sees more of the scene, so its leaves and blades grow a little to stay legible
float grow() { return 1.0 + (uZoom.x - 1.0) * 0.45; }
vec4 toClip(vec2 p) {
  vec2 q = vec2((p.x - uView) / uZoom.x, (p.y - uZoom.y) / uZoom.x);
  return vec4(q.x * 2.0 * uRes.y / uRes.x, q.y * 2.0 - 1.0, 0.0, 1.0);
}
`;

const FINISH = /* glsl */ `
uniform vec2 uRes;
uniform vec3 uMul;
uniform vec3 uAdd;
vec3 graded(vec3 c) {
  c = c * uMul + uAdd;
  vec2 uv = gl_FragCoord.xy / uRes;
  return c * (1.0 - 0.15 * pow(clamp(length((uv - 0.5) * vec2(1.0, 0.85)) * 1.3, 0.0, 1.0), 2.4));
}
`;

const LEAF_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aLeaf;    // x, y, size, angle
layout(location = 2) in vec4 aLook;    // sunlight, depth in the crown, hue (its whole part the open sky above, in 15ths), phase
layout(location = 3) in vec4 aTree;    // a crown leaf: its limb's start x, y, kind 0 (1 near bough), reach;
                                       // a falling leaf: drift, fall, kind 2, period
${PLACE}
${GUST}
out vec2 vUv;
out vec3 vLook;
out float vTurn;
out float vKind;
out float vAlpha;
out float vTop;
void main() {
  float ph = aLook.w;
  vec2 base = aLeaf.xy;
  float ang = aLeaf.w;
  float alpha = 1.0;
  float reach = 1.0;
  if (aTree.z > 1.5) {
    // a leaf let go: it drifts down and away on the breeze, tumbling, and then starts again
    float life = fract(uTime / aTree.w + ph);
    base += vec2(-aTree.x * life + sin(life * 9.0 + ph * 20.0) * 0.012, -aTree.y * life);
    ang += life * 14.0 * (fract(ph * 13.0) - 0.5);
    alpha = smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.75, 1.0, life));
  } else {
    reach = clamp(length(base - aTree.xy) / aTree.w, 0.15, 1.3);
  }
  // the breeze: broad soft gusts rolling in from the sun's side, and every leaf's own tremble
  float g = texture(uNoise, (base * vec2(3.0, 2.0) + vec2(uTime * 0.35, 0.0)) / 256.0).r;
  float roll = 0.5 + 0.5 * sin(base.x * 7.0 + uTime * 1.2 + g * 3.0);
  vec2 sway = vec2(-1.0, 0.2) * (0.0008 + 0.0035 * g * roll) * reach;
  vec2 push = gust(base) * 0.016 * (0.35 + 0.65 * reach);
  push *= min(1.0, 0.018 / max(length(push), 1e-5));   // overlapping strokes never throw a leaf far
  float storm = clamp(length(push) * 90.0, 0.0, 1.0);
  float flut = sin(uTime * (2.4 + fract(ph * 7.0) * 2.6) + ph * 40.0);
  ang += flut * (0.12 + 0.18 * g + 0.7 * storm);
  float turn = 0.5 + 0.5 * sin(uTime * (1.3 + storm * 5.0) + ph * 25.0);
  vec2 p = base + sway + push + vec2(0.0, flut * 0.0005 * reach);
  vec2 q = aCorner * aLeaf.z * grow() * vec2(0.55 + 0.45 * abs(cos(turn * 1.4 + storm)), 1.0);
  float c = cos(ang), s = sin(ang);
  p += vec2(c * q.x - s * q.y, s * q.x + c * q.y);
  gl_Position = toClip(p);
  vUv = aCorner;
  vLook = vec3(aLook.xy, fract(aLook.z));
  vTurn = turn * (0.35 + 0.65 * storm);
  vKind = aTree.z;
  vAlpha = alpha;
  vTop = floor(aLook.z) / 15.0;
}`;

const LEAF_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
in vec3 vLook;
in float vTurn;
in float vKind;
in float vAlpha;
in float vTop;
${FINISH}
out vec4 outColor;
void main() {
  // a maple leaf: five pointed lobes and a short stalk
  vec2 q = vUv + vec2(0.0, 0.12);
  float r = length(q);
  float a = atan(q.x, q.y);
  float lobes = pow(abs(cos(a * 2.5)), 1.6);
  float rad = (0.4 + 0.46 * lobes) * (0.55 + 0.45 * (1.0 - smoothstep(2.2, 3.1, abs(a))));
  float d = max(rad - r, min(min(0.06 - abs(vUv.x), -0.28 - vUv.y), vUv.y + 0.72));
  float cov = clamp(d / max(fwidth(d), 1e-4) + 0.5, 0.0, 1.0) * vAlpha;
  if (cov < 0.01) discard;
  float hue = vLook.z;
  vec3 base = mix(vec3(0.5, 0.03, 0.06), vec3(0.82, 0.13, 0.07), smoothstep(0.0, 0.75, hue));
  base = mix(base, vec3(0.95, 0.4, 0.1), smoothstep(0.86, 0.95, hue));
  base = mix(base, vec3(0.95, 0.72, 0.16), smoothstep(0.955, 0.985, hue));   // a few turning yellow
  float sun = vLook.x * (0.45 + 0.55 * fract(hue * 17.0));
  float deep = vLook.y;
  // in shade a deep crimson taking the violet sky; where the sun reaches it burns, thin leaves glowing through
  vec3 col = base * vec3(0.2, 0.13, 0.24) * (1.0 - 0.6 * deep) + vec3(0.035, 0.012, 0.035);
  float burn = smoothstep(0.25, 0.95, sun);
  col += mix(base, vec3(1.0, 0.46, 0.13), 0.5 * burn) * (sun * 0.35 + burn * 0.6);
  col += vec3(1.0, 0.5, 0.16) * burn * burn * (1.0 - deep) * 0.22;
  // the top of the crown takes the open sky, a rosy violet
  col += base * vec3(0.55, 0.34, 0.62) * vTop * (1.0 - 0.7 * deep);
  // the bough overhead is near and against the light: deeper, with more glow coming through
  if (vKind > 0.5 && vKind < 1.5) col = col * 0.92 + base * vec3(0.5, 0.16, 0.06) * sun * 0.35;
  // the paler back shows as it turns in the wind; the midrib
  col *= 1.0 + 0.3 * vTurn;
  col *= 1.0 - 0.2 * exp(-abs(vUv.x) * 28.0) * step(-0.28, vUv.y) * step(vUv.y, 0.75);
  outColor = vec4(graded(col) * cov, cov);
}`;

const GRASS_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aVert;    // t along the blade, side
layout(location = 1) in vec4 aBlade;   // root x, y, height, width
layout(location = 2) in vec4 aLook;    // lean, stiffness, shade, phase
${PLACE}
${GUST}
out float vT;
out float vSide;
out float vShade;
out float vGlow;
void main() {
  float t = aVert.x;
  vec2 base = aBlade.xy;
  float h = aBlade.z * grow();
  float g = texture(uNoise, (base * vec2(4.0, 2.0) + vec2(uTime * 0.5, 0.0)) / 256.0).r;
  float roll = 0.5 + 0.5 * sin(base.x * 9.0 + uTime * 1.4 + g * 3.0);
  float bend = aLook.x - (0.06 + 0.32 * g * roll) * aLook.y + sin(uTime * (2.3 + aLook.w * 2.0) + aLook.w * 30.0) * 0.05;
  bend += gust(base).x * 1.6 * aLook.y;
  bend = clamp(bend, -1.3, 1.3);
  vec2 p = base + vec2(bend * h * (0.3 * t + 0.7 * t * t), h * t * (1.0 - 0.32 * bend * bend * t));
  vec2 dir = normalize(vec2(bend * h * (0.3 + 1.4 * t), h * (1.0 - 0.64 * bend * bend * t)) + vec2(0.0, 1e-5));
  // (never thinner than a dot of the picture, or it would break up into specks)
  float w = max(max(aBlade.w * grow(), 0.75 * uZoom.x / uRes.y) * pow(1.0 - t, 0.8), 0.55 * uZoom.x / uRes.y);
  p += vec2(dir.y, -dir.x) * w * aVert.y;
  gl_Position = toClip(p);
  vT = t;
  vSide = aVert.y;
  vShade = aLook.z;
  vGlow = exp(-abs(base.x - 0.46) * 1.6);
}`;

const GRASS_FS = /* glsl */ `#version 300 es
precision highp float;
in float vT;
in float vSide;
in float vShade;
in float vGlow;
${FINISH}
out vec4 outColor;
void main() {
  float t = vT;
  // dark at the root in the rock, dry gold or olive up the blade, the tips lit through by the low sun
  vec3 mid = mix(vec3(0.3, 0.2, 0.1), vec3(0.19, 0.19, 0.09), step(0.62, vShade));
  vec3 tip = mix(vec3(1.0, 0.72, 0.4), vec3(0.95, 0.56, 0.34), fract(vShade * 7.0));
  vec3 c = mix(vec3(0.05, 0.04, 0.07), mid, smoothstep(0.05, 0.6, t));
  c = mix(c, tip, smoothstep(0.45, 1.0, t) * (0.3 + 0.7 * vGlow));
  c *= 0.75 + 0.5 * fract(vShade * 13.0);
  float cov = 1.0 - smoothstep(1.0 - fwidth(vSide) * 1.5, 1.0, abs(vSide));
  outColor = vec4(graded(c) * cov, cov);
}`;

type Noise = { cliffTop: (x: number) => number; nz: (px: number, py: number) => number };

// the backdrop's noise, made again here so the grass can find the cliff's edge exactly (built a slice at a
// time, so it never holds up the page)
function* backdropNoise(): Generator<undefined, Noise, unknown> {
  const grain = new Uint8Array(256 * 256);
  let seed = 7031;
  for (let i = 0; i < 256 * 256 * 4; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    if ((i & 3) === 0) grain[i >> 2] = seed >>> 24;
    if ((i & 32767) === 32767) yield;
  }
  const tex = (x: number, y: number) => grain[(y & 255) * 256 + (x & 255)] / 255;
  const nz = (px: number, py: number) => {
    const ix = Math.floor(px);
    const iy = Math.floor(py);
    let fx = px - ix;
    let fy = py - iy;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const a = tex(ix, iy);
    const b = tex(ix + 1, iy);
    const c = tex(ix, iy + 1);
    const d = tex(ix + 1, iy + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  const fbm3 = (px: number, py: number) => {
    let a = 0.5;
    let v = 0;
    for (let i = 0; i < 3; i++) {
      v += a * nz(px, py);
      const x = (0.8 * px - 0.6 * py) * 2.03;
      const y = (0.6 * px + 0.8 * py) * 2.03;
      px = x;
      py = y;
      a *= 0.5;
    }
    return v / 0.875;
  };
  // the same as cliffTop() in the backdrop
  const cliffTop = (x: number) => {
    const k = Math.max(0, x + 0.38);
    const t = Math.max(k * 7 + (fbm3(x * 2.2, 1.7) - 0.5) * 2.6 * smooth(0, 0.12, k), 0);
    const ti = Math.floor(t);
    const tf = t - ti;
    let y = 0.446 - (ti + smooth(0.5, 0.74, tf) * 0.85 + tf * 0.15) * 0.0714;
    y += (fbm3(x * 9, 2) - 0.5) * 0.03 - Math.abs(fbm3(x * 21, 3) - 0.5) * 0.035;
    y += (nz(x * 52, 5) - 0.5) * 0.006;
    return y - Math.max(0, -0.92 - x) * 2;
  };
  return { cliffTop, nz };
}
let noiseCopy: Noise | null = null;
function* sharedNoise(): Generator<undefined, Noise, unknown> {
  if (!noiseCopy) noiseCopy = yield* backdropNoise();
  return noiseCopy;
}

// one of the scene's own programs once the engine has linked it, each uniform looked up once
function wrap(gl: WebGL2RenderingContext, prog: WebGLProgram) {
  const cache = new Map<string, WebGLUniformLocation | null>();
  const u = (name: string) => {
    if (!cache.has(name)) cache.set(name, gl.getUniformLocation(prog, name));
    return cache.get(name) ?? null;
  };
  return { prog, u };
}

type Program = ReturnType<typeof wrap>;

// one mesh, many copies: the shape in attribute 0, each copy's data in the next `vec4s` attributes
function instanced(gl: WebGL2RenderingContext, shape: Float32Array, data: Float32Array, vec4s: number) {
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, shape, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  for (let i = 0; i < vec4s; i++) {
    gl.enableVertexAttribArray(i + 1);
    gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, vec4s * 16, i * 16);
    gl.vertexAttribDivisor(i + 1, 1);
  }
  gl.bindVertexArray(null);
  return { vao, verts: shape.length / 2, count: data.length / (vec4s * 4) };
}

// every leaf of every crown: clustered where the crown is, lit by how much crown lies between it and the
// sun, the deep ones first so the outer leaves lie over them; then a few leaves drifting down. A modest
// machine gets fewer leaves, each a little larger, so the crowns stay as full
function* makeLeaves(small: boolean, density: number): Generator<undefined, Float32Array, unknown> {
  const { nz } = yield* sharedNoise();
  const grow = Math.min(1.5, 1 / Math.sqrt(density));
  const out: number[] = [];
  const order = [1, 2, 3, 4, 0];
  for (const ti of order) {
    const t = TREES[ti];
    const r = rng(t.seed * 31 + 5);
    const want = Math.round(t.leaves * (small ? 0.45 : 1) * density);
    const anchor = [t.at[0] + SHAPES.clus[(ti * 6 + 2) * 4 + 3] * t.size[0], t.at[1] + SHAPES.clus[(ti * 6 + 3) * 4 + 3] * t.size[1]];
    const reach = Math.max(t.size[0], t.size[1]) * 1.6;
    const list: number[][] = [];
    const so = t.seed * 5.3;
    const line = t.near ? boughLine(ti) : null;
    for (let tries = 0; list.length < want && tries < want * 60; tries++) {
      if ((tries & 255) === 255) yield;
      const px = (r() * 2 - 1) * 1.5;
      const py = (r() * 2 - 1) * 1.05;
      // under the bough the sprays hang from the branch at uneven depths, so it shows between them
      if (line && (py > line(px) - 0.04 - 0.3 * nz(px * 2.6 + so, 7.5) || py < line(px) - 0.85)) continue;
      const e = crownAt(ti, px, py);
      // leaves gather in clumps and sprays with sky between them, not in one even dome
      const clump = 0.65 * nz(px * 2.4 + so, py * 3.4 + so) + 0.35 * nz(px * 5.5 + so + 40, py * 7.5 + so);
      const ee = e + (clump - 0.5) * (t.near ? 1.7 : 1.2);
      if (r() > smooth(-0.12, 0.14, ee) * (1 - 0.6 * smooth(0.5, 1.3, e))) continue;
      const x = t.at[0] + px * t.size[0];
      const y = t.at[1] + py * t.size[1];
      let dx = SUN[0] - x;
      let dy = SUN[1] - y;
      const l = Math.hypot(dx, dy) || 1;
      dx /= l;
      dy /= l;
      let sum = 0;
      for (let i = 1; i <= 6; i++) {
        sum += Math.max(crownAt(ti, px + ((dx * t.size[1] * 0.28) / t.size[0]) * i, py + dy * 0.28 * i), 0);
      }
      const sun = Math.exp(-sum * 1.5);
      // how open the leaf is to the sky above it, packed into the whole part of its hue
      let up = 0;
      for (let i = 1; i <= 4; i++) up += Math.max(crownAt(ti, px, py + 0.22 * i), 0);
      const sky = Math.exp(-up * 1.3);
      // deeper in the crown and lower down, the leaves sit in more shade
      const depth = Math.min(1, Math.max(0, ((e + 0.3) / 1.4 + (1 - smooth(-0.9, 0.4, py)) * 0.35) * (t.near ? 0.6 : 1)));
      const size = t.leaf * (0.75 + 0.5 * r()) * grow;
      const angle = Math.PI + (r() - 0.5) * 3.2;
      list.push([x, y, size, angle, sun, depth, r() + Math.floor(sky * 15.99), r(), anchor[0], anchor[1], t.near ? 1 : 0, reach, depth + r() * 0.3]);
    }
    list.sort((a, b) => b[12] - a[12]);
    yield;
    for (const leaf of list) out.push(...leaf.slice(0, 12));
    yield;
  }
  // leaves let go by the crowns on the cliff, drifting down toward the sea of cloud
  const r = rng(404);
  const falling = Math.max(4, Math.round((small ? 6 : 12) * density));
  for (let i = 0; i < falling; i++) {
    const ti = 1 + (i % 4);
    const t = TREES[ti];
    const x = t.at[0] + (r() - 0.5) * t.size[0] * 2;
    const y = t.at[1] + (r() - 0.2) * t.size[1];
    out.push(x, y, t.leaf * (1.2 + 0.4 * r()) * grow, r() * 6.28, 0.45 + 0.4 * r(), 0.1, r(), r(), 0.08 + r() * 0.16, Math.min(y + 0.04, 0.14 + r() * 0.22), 2, 10 + r() * 8);
  }
  return new Float32Array(out);
}

// grass in tufts along the broken edge of the cliff, on ledges just below it, at the foot of the terrace and
// in the joints of the face. A modest machine gets fewer blades to a tuft, each a little wider
function* makeGrass(small: boolean, density: number): Generator<undefined, Float32Array, unknown> {
  const { cliffTop, nz } = yield* sharedNoise();
  const r = rng(2026);
  const out: number[] = [];
  const wide = Math.min(1.5, 1 / Math.sqrt(density));
  const tuft = (x0: number, yAt: (x: number) => number, n: number, spread: number, scale: number) => {
    n = Math.max(2, Math.round(n * density));
    for (let i = 0; i < n; i++) {
      const x = x0 + (r() - 0.5) * spread;
      const lean = (r() - 0.5) * 0.9 + (x - x0) / spread * 0.6;
      out.push(x, yAt(x), (0.008 + Math.pow(r(), 1.4) * 0.02) * scale, (0.0008 + r() * 0.0008) * scale * wide, lean, 0.7 + r() * 0.5, r(), r());
    }
  };
  let k = 0;
  const keep = small ? 0.5 : 1;
  // along the edge, thicker and taller nearer the eye (the edge comes down toward us on the right)
  for (let x = -0.33; x < 0.58; x += 0.004 + r() * 0.014) {
    if ((++k & 7) === 0) yield;
    if (r() > keep || cliffTop(x) < -0.02) continue;
    const near = 1 + Math.min(0.9, Math.max(0, x + 0.35)) * 0.7;
    const dip = 0.002 + r() * 0.005;
    tuft(x, (xx) => cliffTop(xx) - dip, 6 + Math.floor(r() * 14), 0.012 * near, near);
  }
  // on ledges in the face below the edge
  for (let i = 0; i < 26 * keep; i++) {
    if ((++k & 7) === 0) yield;
    const x = -0.22 + r() * 0.66;
    const dip = 0.02 + r() * 0.08;
    const near = 0.85 + Math.min(0.9, Math.max(0, x + 0.35)) * 0.6;
    if (cliffTop(x) - dip < 0.01) continue;
    tuft(x, (xx) => cliffTop(xx) - dip, 4 + Math.floor(r() * 7), 0.01, near * 0.8);
  }
  // at the foot of the terrace
  for (let x = -0.86; x < -0.53; x += 0.012 + r() * 0.025) {
    if (r() > keep) continue;
    const y = 0.421 - r() * 0.004;
    tuft(x, () => y, 4 + Math.floor(r() * 8), 0.012, 0.65);
  }
  // small tufts rooted in the open joints of the face (found as the backdrop finds them), clear of the stair
  for (let i = 0; i < 150 * keep; i++) {
    if ((++k & 15) === 0) yield;
    const x0 = -0.88 + r() * 1.36;
    const top = Math.min(cliffTop(x0), 0.41) - 0.035;
    const y = -0.45 + r() * (top + 0.45);
    const gy = y / (1 - 0.35 * Math.min(1, Math.max(0, y / 0.45)));
    const warp = (nz(gy * 2.6, 1) - 0.5) * 0.9 + (nz(gy * 11, 2) - 0.5) * 0.12 + (nz(gy * 45, 3) - 0.5) * 0.05;
    const b = Math.round(x0 * 4.2 + warp);
    const h = Math.sin(b * 91.7) * 4375.85;
    if (h - Math.floor(h) < 0.35 || smooth(0.3, 0.55, nz(b * 7.1, gy * 2)) < 0.5) continue;
    const x = (b - warp) / 4.2;
    if (x > 0.5 || y > Math.min(cliffTop(x), 0.41) - 0.035) continue;
    const xL = -0.512 + (0.466 - y) * 0.49 - (0.02 + 0.04 * Math.max(0, (0.466 - y) / 0.466));
    const xR = -0.428 + (0.466 - y) * 0.75 + 0.012;
    if (x > xL && x < xR) continue;
    tuft(x, () => y, 3 + Math.floor(r() * 5), 0.008, 0.5 + 0.25 * Math.max(0, 0.3 - y));
  }
  return new Float32Array(out);
}

type Geometry = {
  leafP: Program;
  grassP: Program;
  leaves: ReturnType<typeof instanced>;
  grass: ReturnType<typeof instanced>;
};

// how a screen of this shape frames the scene. A narrow screen steps back from it (each screen height
// shows more than one scene unit) so the sea of cloud and the sun still show beside the pavilion
type Frame = { zoom: number; view: number; bottom: number };
function frameFor(asp: number, out: Frame = { zoom: 1, view: 0, bottom: 0 }): Frame {
  const t = Math.min(1, Math.max(0, (1.2 - asp) / 0.74));
  out.zoom = 1 + 1.5 * t;
  out.view = t * (0.52 - 0.5 * asp * out.zoom);
  out.bottom = -0.6 * t;
  return out;
}

// the pointer's gusts: a short trail of its recent strokes, each ageing where it was left
function makeGusts() {
  const P = new Float32Array(8 * 4);
  const V = new Float32Array(8 * 4);
  let next = 0;
  let ex = 0;
  let ey = 0;
  let lx = 0;
  let ly = 0;
  let vx = 0;
  let vy = 0;
  let was = false;
  const step = (ctx: FrameContext, f: Frame) => {
    const dt = Math.max(ctx.dt, 1e-3);
    for (let i = 0; i < 8; i++) {
      P[i * 4 + 3] += dt;
      if (P[i * 4 + 3] > 3) V[i * 4 + 2] = 0;
    }
    if (!ctx.pointer.here) {
      was = false;
      return;
    }
    // the pointer in the scene as this screen frames it
    const px = (ctx.pointer.x - ctx.view) * f.zoom + ctx.view;
    const py = ctx.pointer.y * f.zoom + f.bottom;
    if (was) {
      vx += ((px - lx) / dt - vx) * 0.5;
      vy += ((py - ly) / dt - vy) * 0.5;
    } else {
      ex = px;
      ey = py;
      vx = 0;
      vy = 0;
    }
    lx = px;
    ly = py;
    was = true;
    const moved = Math.hypot(px - ex, py - ey);
    const speed = Math.hypot(vx, vy);
    if (moved > 0.05 && speed > 0.08) {
      const k = Math.min(1.4, speed / 1.2);
      const o = next * 4;
      P[o] = px;
      P[o + 1] = py;
      P[o + 2] = 0.075;
      P[o + 3] = 0;
      V[o] = (vx / speed) * k;
      V[o + 1] = (vy / speed) * k;
      V[o + 2] = 1;
      next = (next + 1) % 8;
      ex = px;
      ey = py;
    }
  };
  return { P, V, step };
}

// sunset, deeper ember, dusk with the lanterns lit
const GRADES: Grade[] = [
  { mul: [1, 1, 1], add: [0, 0, 0], warm: 0 },
  { mul: [1.04, 0.9, 0.8], add: [0.02, 0.0, -0.01], warm: 1 },
  { mul: [0.55, 0.5, 0.75], add: [0.02, 0.01, 0.06], warm: 0.3 },
];

/** the scene's recipe, for the engine */
export function peakStage(): StageConfig {
  const stepBirds = makeBirds(0.6, 0.86, 0.008, 10);
  const gusts = makeGusts();
  let geo: Geometry | null = null;
  const frame: Frame = { zoom: 1, view: 0, bottom: 0 };

  const shared = (gl: WebGL2RenderingContext, prog: Program, ctx: FrameContext) => {
    gl.useProgram(prog.prog);
    gl.uniform2f(prog.u("uRes"), ctx.width, ctx.height);
    gl.uniform1f(prog.u("uView"), ctx.view);
    gl.uniform1f(prog.u("uTime"), ctx.time);
    gl.uniform1i(prog.u("uNoise"), 0);
    gl.uniform3fv(prog.u("uMul"), ctx.grade.mul);
    gl.uniform3fv(prog.u("uAdd"), ctx.grade.add);
    gl.uniform4fv(prog.u("uGustP"), gusts.P);
    gl.uniform4fv(prog.u("uGustV"), gusts.V);
    gl.uniform2f(prog.u("uZoom"), frame.zoom, frame.bottom);
  };

  return {
    name: "peak",
    depth: false,
    frag: FRAG,
    grades: GRADES,
    parallax: 0,
    // a narrow screen steps back so the sea of cloud and the sun show beside the pavilion
    viewShift: (asp) => frameFor(asp).view,
    // built a few milliseconds a frame: the programs compile on the GPU while the leaves and blades are laid
    // out, and nothing waits on either
    onInit: function* (ctx) {
      const gl = ctx.gl2;
      if (!gl) return;
      try {
        const small = viewport.width < 760;
        const leafL = ctx.link(LEAF_VS, LEAF_FS);
        const grassL = ctx.link(GRASS_VS, GRASS_FS);
        yield "frame";
        const leafData = yield* makeLeaves(small, ctx.density);
        yield "frame";
        const grassData = yield* makeGrass(small, ctx.density);
        yield "frame";
        yield* leafL.wait();
        yield* grassL.wait();
        if (!leafL.ok() || !grassL.ok()) {
          console.warn("[peak]", leafL.ok() ? grassL.log() : leafL.log());
          return;
        }
        const quad = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
        const blade = new Float32Array([0, -1, 0, 1, 0.25, -1, 0.25, 1, 0.5, -1, 0.5, 1, 0.75, -1, 0.75, 1, 1, -1, 1, 1]);
        const leaves = instanced(gl, quad, leafData, 3);
        yield "frame";
        const grass = instanced(gl, blade, grassData, 2);
        geo = { leafP: wrap(gl, leafL.program), grassP: wrap(gl, grassL.program), leaves, grass };
      } catch (error) {
        if (process.env.NODE_ENV !== "production") console.warn("[peak]", error);
        geo = null;
      }
    },
    onFrame: (ctx) => {
      stepBirds(ctx);
      frameFor(ctx.width / Math.max(1, ctx.height), frame);
      const gl = ctx.gl;
      ctx.each((u) => {
        gl.uniform2f(u("uZoom"), frame.zoom, frame.bottom);
        gl.uniform4fv(u("uTree"), SHAPES.tree);
        gl.uniform4fv(u("uClus"), SHAPES.clus);
        gl.uniform1f(u("uGeo"), geo ? 1 : 0);
      });
    },
    onDraw: (ctx) => {
      const gl = ctx.gl2;
      if (!gl || !geo) return;
      gusts.step(ctx, frame);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.disable(gl.DEPTH_TEST);
      shared(gl, geo.grassP, ctx);
      gl.bindVertexArray(geo.grass.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, geo.grass.verts, geo.grass.count);
      shared(gl, geo.leafP, ctx);
      gl.bindVertexArray(geo.leaves.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, geo.leaves.verts, geo.leaves.count);
      gl.bindVertexArray(null);
    },
  };
}
