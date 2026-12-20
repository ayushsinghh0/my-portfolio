"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";
import { Starfield } from "@/components/starfield";
import { useMounted } from "@/components/ui/use-mounted";
import { startStage, makeBirds, BIRDS_GLSL, CLOUD_GLSL, type Grade } from "@/lib/stage-engine";

/*
  The Experience page in light mode: a high green hill on a clear day. A tree in red leaf leans over the
  valley, where a river winds down between wooded hills toward a flat-topped mountain, and great white
  clouds climb the blue. Red petals blow off the tree; the pointer's movement is a wind that carries them
  and combs through the grass; the clouds curl where it passes. Scrolling moves the day on: the clear
  blue of noon, a golden afternoon, then a rose dusk. Everything is drawn here, by code.
*/

export function HillBackdrop() {
  const mounted = useMounted();
  const { resolvedTheme } = useTheme();
  if (mounted && resolvedTheme === "light") return <HillStage />;
  return <Starfield />;
}

const PETALS = 30;

const FRAG = /* glsl */ `
${BIRDS_GLSL}
${CLOUD_GLSL}
uniform vec4 uPetal[${PETALS}];   // x, y, turn, size
uniform float uPetalA[${PETALS}];

const float HORIZON = 0.46;
const vec3 SUNDIR = vec3(-0.55, 0.62, 0.56);

float ridged(vec2 q){
  float a = 0.5, v = 0.0, w = 1.0;
  for (int i = 0; i < 4; i++) {
    float n = 1.0 - abs(nz(q) * 2.0 - 1.0);
    n *= n;
    v += a * n * w;
    w = clamp(n * 1.6, 0.0, 1.0);
    q = ROT * q * 2.1;
    a *= 0.5;
  }
  return v;
}

// the lumpy mass of something made of clumps: returns the clump's local position (xy), how deep inside (z) and 1 if found (w)
vec4 clumps(vec2 q, float CS, float seed, float fray, float envAt0, out vec2 centre){
  vec2 gi = floor(q / CS);
  float bestP = -1e9;
  vec4 best = vec4(0.0);
  centre = vec2(0.0);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 cc0 = gi + vec2(float(i), float(j));
      vec4 r = cell(cc0 + vec2(seed, 17.0));
      vec2 cc = (cc0 + 0.5 + (r.xy - 0.5) * 0.55) * CS;
      float rad = CS * (0.72 + 0.5 * r.z);
      vec2 n2 = (q - cc) / rad;
      float inside = 1.0 - length(n2) + fray;
      if (inside <= 0.0) continue;
      float pri = -cc.y + r.x * 0.03;
      if (pri > bestP) { bestP = pri; best = vec4(n2, inside, r.w); centre = cc; }
    }
  }
  return best;
}

// ---------------------------------------------------------------- sky and clouds

vec3 sky(vec2 s){
  float h = clamp((s.y - HORIZON) / (1.0 - HORIZON), 0.0, 1.0);
  vec3 c = mix(vec3(0.78, 0.9, 0.97), vec3(0.36, 0.62, 0.9), smoothstep(0.0, 0.55, h));
  c = mix(c, vec3(0.25, 0.52, 0.82), smoothstep(0.5, 1.0, h));
  c += vec3(0.12, 0.1, 0.06) * exp(-length(s - vec2(-1.0, 1.1)) * 1.6);
  return c;
}

// the outline of the cloud banks, drifting slowly to the right
float cloudEnv(vec2 p){
  float f = -1.0;
  f = max(f, 1.0 - length((p - vec2(-0.62, 0.84)) / vec2(0.36, 0.13)));
  f = max(f, 1.0 - length((p - vec2(-0.5, 0.96)) / vec2(0.22, 0.12)));
  f = max(f, 1.0 - length((p - vec2(-0.82, 0.74)) / vec2(0.2, 0.09)));
  f = max(f, 1.0 - length((p - vec2(-0.25, 0.82)) / vec2(0.12, 0.07)));
  f = max(f, 1.0 - length((p - vec2(0.56, 0.66)) / vec2(0.26, 0.09)));
  f = max(f, 1.0 - length((p - vec2(0.72, 0.74)) / vec2(0.18, 0.1)));
  f = max(f, 1.0 - length((p - vec2(0.88, 0.62)) / vec2(0.16, 0.07)));
  f = max(f, 1.0 - length((p - vec2(0.3, 0.58)) / vec2(0.1, 0.04)));
  return f;
}

// a cloud's density: its outline, broken into soft heaps
float cloudD(vec2 q){
  vec2 w = vec2(mod(q.x + 1.2, 2.6) - 1.2, q.y);
  return cloudEnv(w) * 0.75 + (fbm3(q * 3.5) - 0.5) * 0.3 + (billow(q * vec2(8.0, 10.0)) - 0.42) * 0.42;
}
// great white heaps in full sun: bright crowns, cool grey in their own shadow, soft edges. They curl
// where the pointer passes.
vec3 clouds(vec2 s, vec3 c){
  vec2 away = s - uPointer.xy;
  vec2 q = s + vec2(-away.y, away.x) * uPointer.z * 0.8 * exp(-dot(away, away) * 40.0);
  q.x -= uTime * 0.004;
  float D = cloudD(q);
  if (D < -0.02) return c;
  vec2 toSun = normalize(SUNDIR.xy) * 0.01;
  float lit = clamp((D - cloudD(q + toSun)) * 11.0 + 0.5, 0.0, 1.0);
  float thick = smoothstep(0.05, 0.6, D);
  float tone = lit * 0.62 + (1.0 - thick) * 0.22 + (q.y - 0.72) * 0.7;
  vec3 cc = mix(vec3(0.58, 0.65, 0.79), vec3(0.83, 0.87, 0.95), smoothstep(0.05, 0.45, tone));
  cc = mix(cc, vec3(1.0, 0.995, 0.98), smoothstep(0.45, 0.85, tone));
  return mix(c, cc, smoothstep(0.0, 0.09, D));
}

// ---------------------------------------------------------------- the distance

float farRidge(float x, float base, float amp, float seed){
  return base + amp * (fbm3(vec2(x * 3.0 + seed, seed)) - 0.3) + amp * 0.4 * (nz(vec2(x * 14.0, seed)) - 0.5);
}

float mesaTop(float x){
  float plateau = 0.675 + (nz(vec2(x * 30.0, 2.0)) - 0.5) * 0.008;
  float l = smoothstep(0.09, 0.15, x), r = smoothstep(0.47, 0.41, x);
  float slope = mix(0.47, plateau, l * r);
  slope = max(slope, mix(0.47, plateau - 0.06, smoothstep(0.02, 0.12, x) * smoothstep(0.58, 0.46, x)));
  return slope + (fbm3(vec2(x * 9.0, 5.0)) - 0.5) * 0.02;
}

vec3 distance(vec2 s, vec3 c){
  vec2 sF = s + uLook * vec2(0.004, 0.001);
  vec3 haze = vec3(0.74, 0.86, 0.95);
  float r1 = farRidge(sF.x, 0.5, 0.06, 1.0);
  if (sF.y < r1) c = mix(c, mix(vec3(0.56, 0.7, 0.86), haze, 0.45), 0.9);
  float mt = mesaTop(sF.x);
  if (sF.y < mt) {
    vec2 q = vec2(sF.x * 60.0, sF.y * 9.0);
    float cols = ridged(q);
    float face = smoothstep(0.36, 0.2, sF.x + (cols - 0.5) * 0.05);
    float lit = mix(0.35, 0.95, face) * (0.75 + 0.35 * cols);
    lit *= 1.0 - 0.25 * smoothstep(0.0, 0.03, mt - sF.y - 0.02) * (1.0 - face);
    vec3 m = mix(vec3(0.3, 0.38, 0.52), vec3(0.62, 0.62, 0.6), smoothstep(0.3, 0.9, lit));
    m = mix(m, vec3(0.46, 0.5, 0.42), smoothstep(0.55, 0.8, cols) * 0.4);
    m = mix(m, vec3(0.48, 0.62, 0.4), smoothstep(0.08, 0.0, mt - sF.y) * 0.5 * step(0.4, cols));
    c = mix(m, haze, 0.4 + fall(0.0, 0.12, sF.y - 0.47) * 0.35);
  }
  float r2 = farRidge(sF.x, 0.47, 0.035, 7.0);
  if (sF.y < r2) c = mix(c, mix(vec3(0.46, 0.62, 0.72), haze, 0.4), 0.92);
  c = mix(c, haze, fall(0.0, 0.05, sF.y - HORIZON) * smoothstep(-0.02, 0.06, HORIZON + 0.03 - sF.y + 0.03) * 0.3);
  return c;
}

// ---------------------------------------------------------------- the valley

float riverX(float y){ return 0.15 + 0.035 * sin(y * 22.0 + 1.0) + 0.02 * sin(y * 51.0) + (HORIZON - y) * 0.12; }

float forest(vec2 p, float size){
  vec2 g = p / size;
  vec2 gi = floor(g);
  float best = 9.0, lit = 0.5;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 id = gi + vec2(float(i), float(j));
      vec4 r = cell(id + 200.0);
      vec2 o = g - id - 0.5 - (r.xy - 0.5) * 0.7;
      float d = length(o) / (0.55 + 0.3 * r.z);
      if (d < best) { best = d; lit = 0.5 + dot(o, vec2(-0.6, 0.7)) * 0.9 - d * 0.35 + (r.w - 0.5) * 0.3; }
    }
  }
  return clamp(lit, 0.0, 1.0) * smoothstep(1.05, 0.7, best) + 0.08 * (1.0 - smoothstep(1.05, 0.7, best));
}

vec3 valley(vec2 s, vec3 c){
  vec2 sM = s + uLook * vec2(0.009, 0.002);
  float t1 = HORIZON + 0.005 + 0.02 * (fbm3(vec2(sM.x * 4.0, 3.0)) - 0.5);
  float t2 = 0.405 + 0.035 * sin(sM.x * 5.0 + 1.0) + 0.02 * (fbm3(vec2(sM.x * 6.0, 8.0)) - 0.5);
  float t3 = 0.33 + 0.05 * sin(sM.x * 3.5 + 2.4) + 0.025 * (fbm3(vec2(sM.x * 7.0, 13.0)) - 0.5);
  float trees = fbm3(sM * vec2(150.0, 190.0)) * 0.6 + fbm3(sM * vec2(50.0, 70.0)) * 0.4;
  if (sM.y < t1) c = mix(vec3(0.5, 0.66, 0.6), vec3(0.62, 0.76, 0.78), 0.5 + 0.2 * trees);
  if (sM.y < t2) {
    vec3 v = mix(vec3(0.25, 0.48, 0.3), vec3(0.5, 0.72, 0.38), smoothstep(t2 - 0.06, t2, sM.y) * 0.5 + fbm3(vec2(sM.x, sM.y * 1.8) * 160.0) * 0.5);
    v *= 1.0 - 0.3 * smoothstep(0.0, 0.05, t2 - sM.y) * smoothstep(0.12, 0.04, t2 - sM.y);
    v = mix(v, vec3(0.62, 0.8, 0.42), fall(0.0, 0.006, t2 - sM.y) * 0.5);
    c = mix(v, vec3(0.72, 0.84, 0.9), 0.38);
  }
  // the river, catching the sky, with a fall where it drops between the hills
  float rx = riverX(sM.y);
  float rw = 0.0015 + (HORIZON - sM.y) * 0.045;
  float river = smoothstep(rw, rw * 0.6, abs(sM.x - rx)) * step(sM.y, HORIZON + 0.002) * step(0.14, sM.y);
  float mistBand = fall(0.0, 0.05, abs(sM.y - t2 + 0.01));
  if (sM.y < t3) {
    vec3 v = mix(vec3(0.16, 0.38, 0.16), vec3(0.45, 0.7, 0.28), smoothstep(t3 - 0.1, t3, sM.y) * 0.5 + trees * 0.5);
    // a canopy whose crowns grow larger toward us and sink into blue air with distance
    float k = 1.0 / (HORIZON + 0.03 - sM.y);
    float crowns = fbm3(vec2(sM.x, sM.y * 1.8) * k * 16.0) * 0.65 + nz(vec2(sM.x, sM.y * 1.8) * k * 48.0) * 0.35;
    v *= 0.7 + 0.45 * crowns;
    v = mix(v, vec3(0.6, 0.74, 0.8), smoothstep(0.18, 0.36, sM.y) * 0.35);
    v *= 1.0 - 0.28 * smoothstep(0.0, 0.06, t3 - sM.y) * smoothstep(0.16, 0.05, t3 - sM.y);
    v = mix(v, vec3(0.6, 0.82, 0.36), fall(0.0, 0.008, t3 - sM.y) * 0.5);
    c = mix(v, vec3(0.7, 0.82, 0.88), 0.16);
  }
  vec3 water = mix(vec3(0.58, 0.72, 0.82), vec3(0.92, 0.96, 1.0), smoothstep(0.65, 0.92, nz(vec2(sM.x * 200.0, sM.y * 40.0 + uTime * 0.8))) * 0.5);
  c *= 1.0 - 0.3 * smoothstep(rw * 2.6, rw, abs(sM.x - rx)) * step(sM.y, HORIZON) * step(0.14, sM.y);
  float fallZone = smoothstep(0.24, 0.255, sM.y) * smoothstep(0.29, 0.275, sM.y);
  water = mix(water, vec3(0.98), fallZone * smoothstep(0.4, 0.8, nz(vec2(sM.x * 300.0, sM.y * 30.0 - uTime * 3.0))));
  c = mix(c, water, river);
  c = mix(c, vec3(0.86, 0.92, 0.96), mistBand * 0.35 * (0.6 + 0.4 * fbm3(vec2(sM.x * 4.0 - uTime * 0.01, sM.y * 30.0))));
  return c;
}

// ---------------------------------------------------------------- the hill, the grass and the red tree

float hillTop(float x){
  float t = smoothstep(0.34, -0.98, x);
  return 0.1 + 0.44 * pow(t, 0.8) + (fbm3(vec2(x * 5.0, 2.0)) - 0.5) * 0.025;
}
// the green bank in the lower right
float bankTop(float x){
  return 0.2 * smoothstep(0.38, 0.95, x) + 0.04 * smoothstep(0.3, 0.6, x) + (fbm3(vec2(x * 6.0, 4.0)) - 0.5) * 0.03;
}

vec3 grass(vec2 s, float top, vec3 c, float seed){
  float d = top - s.y;
  if (d < -0.03) return c;
  vec2 away = (s - uPointer.xy) * vec2(1.0, 1.6);
  float wind = exp(-dot(away, away) * 60.0) * uPointer.w * uPointer.z;
  float wave = sin(s.x * 9.0 - uTime * 1.3 + s.y * 4.0 + fbm3(s * 3.0) * 3.0) * 0.5 + 0.5;
  // blades standing up along the crest, swaying, bending away from the pointer
  float cw = 0.0045;
  float id = floor(s.x / cw);
  float blade = 0.0;
  for (int j = -1; j <= 1; j++) {
    float at = id + float(j);
    vec4 r = cell(vec2(at, seed));
    float x0 = (at + r.x) * cw;
    float h = 0.012 + 0.022 * r.y;
    float tp = top + (fbm3(vec2(x0 * 5.0, 2.0)) - 0.5) * 0.0;
    float u = (s.y - (top - 0.01)) / h;
    if (u < 0.0 || u > 1.0) continue;
    float bend = (r.z - 0.5) * 0.008 + sin(uTime * 1.6 + at * 0.9) * 0.002 + wind * 0.012 * sign(x0 - uPointer.x);
    float xx = s.x - x0 - bend * u * u;
    blade = max(blade, smoothstep(0.0012 * (1.0 - u) + 0.0003, 0.0002, abs(xx)));
  }
  if (d < 0.0 && blade <= 0.0) return c;
  float depth = clamp(d / 0.4, 0.0, 1.0);
  float tex = nz(vec2(s.x * 420.0, s.y * 110.0)) * 0.55 + nz(vec2(s.x * 160.0, s.y * 40.0)) * 0.45;
  vec3 g = mix(vec3(0.47, 0.7, 0.3), vec3(0.22, 0.44, 0.17), smoothstep(0.02, 0.35, d) * 0.6 + (1.0 - tex) * 0.4);
  g *= 0.85 + 0.25 * wave + wind * 0.25;
  g = mix(g, g * vec3(1.08, 0.94, 0.7), smoothstep(0.45, 0.7, fbm3(s * 3.0 + 9.0)) * 0.5);
  g = mix(g, vec3(0.75, 0.92, 0.42), smoothstep(0.7, 0.95, tex) * 0.35 * (1.0 - depth));
  // red and pink flowers scattered through it
  vec2 fg = s * vec2(120.0, 160.0);
  vec4 fr = cell(floor(fg) + seed);
  float drift = smoothstep(0.5, 0.72, fbm3(s * 5.0 + seed));
  float flower = step(0.97 - 0.2 * drift, fr.w) * smoothstep(0.32, 0.18, length(fract(fg) - 0.5 - (fr.xy - 0.5) * 0.4));
  g = mix(g, mix(vec3(0.95, 0.24, 0.32), vec3(1.0, 0.62, 0.72), fr.z), flower * step(0.008, d));
  vec3 bladeC = mix(vec3(0.34, 0.6, 0.18), vec3(0.62, 0.86, 0.34), cell(vec2(id, seed)).z);
  if (d < 0.0) return mix(c, bladeC, blade);
  return mix(g, bladeC, blade * 0.5);
}

float crownEnv(vec2 s){
  float f = -1.0;
  f = max(f, 1.0 - length((s - vec2(-0.56, 0.62)) / vec2(0.14, 0.085)));
  f = max(f, 1.0 - length((s - vec2(-0.42, 0.72)) / vec2(0.18, 0.1)));
  f = max(f, 1.0 - length((s - vec2(-0.26, 0.65)) / vec2(0.14, 0.09)));
  f = max(f, 1.0 - length((s - vec2(-0.4, 0.58)) / vec2(0.21, 0.07)));
  f = max(f, 1.0 - length((s - vec2(-0.34, 0.79)) / vec2(0.1, 0.05)));
  f = min(f, length((s - vec2(-0.42, 0.47)) / vec2(0.1, 0.08)) - 0.8);
  return f;
}

float wood(vec2 s){
  float d = 1.0;
  vec2 r;
  r = seg(s, vec2(-0.425, 0.39), vec2(-0.41, 0.45));  d = min(d, r.x - mix(0.016, 0.012, r.y));
  r = seg(s, vec2(-0.41, 0.45), vec2(-0.418, 0.5));   d = min(d, r.x - mix(0.012, 0.01, r.y));
  r = seg(s, vec2(-0.418, 0.5), vec2(-0.43, 0.54));   d = min(d, r.x - mix(0.01, 0.008, r.y));
  r = seg(s, vec2(-0.43, 0.54), vec2(-0.53, 0.6));    d = min(d, r.x - mix(0.006, 0.0025, r.y));
  r = seg(s, vec2(-0.43, 0.54), vec2(-0.33, 0.6));    d = min(d, r.x - mix(0.006, 0.0025, r.y));
  r = seg(s, vec2(-0.425, 0.55), vec2(-0.41, 0.68));  d = min(d, r.x - mix(0.005, 0.002, r.y));
  r = seg(s, vec2(-0.425, 0.4), vec2(-0.45, 0.385));  d = min(d, r.x - mix(0.007, 0.002, r.y));
  r = seg(s, vec2(-0.42, 0.4), vec2(-0.395, 0.386));  d = min(d, r.x - mix(0.006, 0.002, r.y));
  return d;
}

vec3 redLeaves(vec2 q, vec4 lump, vec2 cen, float glob){
  float zz = sqrt(max(0.0, 1.0 - dot(lump.xy, lump.xy)));
  float diff = clamp(dot(normalize(vec3(lump.xy * 0.85, zz + 0.25)), normalize(SUNDIR)), 0.0, 1.0);
  float dab = nz(ROT * q * 430.0) * 0.6 + nz(q * 760.0 + 3.0) * 0.4;
  float b0 = fbm3(q * 58.0 + 11.0);
  float clus = clamp(0.5 + (fbm3(q * 58.0 + 11.0 + vec2(-0.006, 0.0062)) - b0) * -9.0, 0.0, 1.0) * smoothstep(0.3, 0.6, b0);
  float tone = glob * 0.45 + diff * (0.25 + 0.3 * glob) + (clus - 0.25) * 0.4 + (dab - 0.5) * 0.3;
  vec3 c = mix(vec3(0.3, 0.02, 0.06), vec3(0.66, 0.06, 0.12), smoothstep(0.0, 0.3, tone));
  c = mix(c, vec3(0.92, 0.22, 0.26), smoothstep(0.28, 0.6, tone));
  c = mix(c, vec3(1.0, 0.58, 0.55), smoothstep(0.62, 0.95, tone));
  return c;
}

vec3 tree(vec2 s, vec3 c){
  vec2 sT = s + uLook * vec2(0.016, 0.004);
  float w = wood(sT);
  if (w < 0.003) {
    float rim = wood(sT + vec2(0.005, -0.002));
    vec3 bark = mix(vec3(0.16, 0.1, 0.08), vec3(0.46, 0.34, 0.24), smoothstep(-0.003, 0.003, rim) * 0.7 + nz(sT * vec2(40.0, 300.0)) * 0.3);
    c = mix(c, bark, smoothstep(0.0025, 0.0, w));
  }
  float near = exp(-length(sT - uPointer.xy) * 8.0) * uPointer.z;
  vec2 q = sT + vec2(sin(uTime * 0.9 + sT.y * 11.0), cos(uTime * 0.8 + sT.x * 9.0)) * (0.0015 + 0.012 * uPointer.w * near);
  float env = crownEnv(q);
  if (env < -0.45) return c;
  float sub = fbm3(q * 26.0 + 5.0);
  float dab = nz(ROT * q * 430.0);
  vec2 cen;
  vec4 lump = clumps(q, 0.06, 31.0, (sub - 0.5) * 0.3 + (dab - 0.5) * 0.2, env, cen);
  float keep = step(-0.08 + lump.w * 0.16, crownEnv(cen));
  float hollow = smoothstep(0.14, 0.36, env) * smoothstep(0.35, 0.6, sub);
  c = mix(c, vec3(0.26, 0.03, 0.06), hollow);
  if (lump.z > 0.0 && keep > 0.0) {
    float glob = clamp(0.5 + (cen.y - 0.62) * 2.0 - (cen.x + 0.42) * 0.6, 0.0, 1.0);
    c = mix(c, redLeaves(q, lump, cen, glob), smoothstep(0.0, 0.035, lump.z));
  }
  return c;
}

// a red bush on the slope
vec3 bush(vec2 s, vec3 c, vec2 at, vec2 size, float seed){
  vec2 p = (s - at) / size;
  float env = 1.0 - length(p * vec2(1.0, 1.4) - vec2(0.0, 0.3));
  if (env < -0.4 || p.y < -0.1) return c;
  float dab = nz(ROT * s * 430.0);
  vec2 cen;
  vec4 lump = clumps(s, size.x * 0.32, seed, (dab - 0.5) * 0.35, env, cen);
  vec2 pc = (cen - at) / size;
  if (lump.z <= 0.0 || 1.0 - length(pc * vec2(1.0, 1.4) - vec2(0.0, 0.3)) < 0.0 || pc.y < 0.05) return c;
  float glob = clamp(0.4 + pc.y * 0.6 - pc.x * 0.3, 0.0, 1.0);
  return mix(c, redLeaves(s, lump, cen, glob), smoothstep(0.0, 0.04, lump.z));
}

// small dark trees on the bank in the lower right
vec3 copse(vec2 s, vec3 c){
  if (s.x < 0.42) return c;
  float bt = bankTop(s.x);
  float tp = bt + 0.05 * smoothstep(0.5, 0.9, s.x) * (0.4 + 0.8 * fbm3(vec2(s.x * 9.0, 7.0)));
  if (s.y > tp + 0.02 || s.y < bt - 0.03) return c;
  float dab = nz(ROT * s * 400.0);
  vec2 cen;
  vec4 lump = clumps(s, 0.022, 51.0, (dab - 0.5) * 0.4, 0.0, cen);
  float ctp = bankTop(cen.x) + 0.05 * smoothstep(0.5, 0.9, cen.x) * (0.4 + 0.8 * fbm3(vec2(cen.x * 9.0, 7.0)));
  if (lump.z <= 0.0 || cen.y > ctp || cen.y < bankTop(cen.x) - 0.01 || cen.x < 0.45) return c;
  float zz = sqrt(max(0.0, 1.0 - dot(lump.xy, lump.xy)));
  float diff = clamp(dot(normalize(vec3(lump.xy * 0.8, zz + 0.2)), normalize(SUNDIR)), 0.0, 1.0);
  vec3 g = mix(vec3(0.06, 0.2, 0.1), vec3(0.3, 0.55, 0.2), smoothstep(0.2, 0.9, diff + (dab - 0.5) * 0.4));
  return mix(c, g, smoothstep(0.0, 0.04, lump.z));
}

vec4 petals(vec2 s){
  vec4 acc = vec4(0.0);
  for (int i = 0; i < ${PETALS}; i++) {
    vec4 pt = uPetal[i];
    float a0 = uPetalA[i];
    if (a0 <= 0.0) continue;
    vec2 d = s - pt.xy;
    if (dot(d, d) > pt.w * pt.w * 4.0) continue;
    float cs = cos(pt.z), sn = sin(pt.z);
    vec2 q = vec2(cs * d.x - sn * d.y, sn * d.x + cs * d.y);
    float e = length(q / vec2(pt.w, pt.w * 0.55));
    float a = smoothstep(1.0, 0.7, e) * a0;
    vec3 pc = mix(vec3(1.0, 0.45, 0.5), vec3(0.78, 0.08, 0.16), smoothstep(0.1, 1.0, e) * 0.8 + q.x / pt.w * 0.2);
    acc.rgb = mix(acc.rgb, pc, a);
    acc.a = max(acc.a, a);
  }
  return acc;
}

void main(){
  vec2 s = sceneCoord();
  vec3 c = sky(s);
  c = clouds(s, c);
  c = drawBirds(s, c, vec3(0.2, 0.26, 0.36), 0.7);
  c = distance(s, c);
  c = valley(s, c);
  vec2 sB = s + uLook * vec2(0.02, 0.005);
  c = copse(sB, c);
  c = grass(sB, bankTop(sB.x), c, 5.0);
  vec2 sH = s + uLook * vec2(0.016, 0.004);
  c = bush(sH, c, vec2(-0.03, 0.19), vec2(0.1, 0.075), 71.0);
  c = grass(sH, hillTop(sH.x), c, 2.0);
  c = bush(sH, c, vec2(-0.8, 0.505), vec2(0.1, 0.07), 83.0);
  c = tree(s, c);
  vec4 pt = petals(s);
  c = mix(c, pt.rgb, pt.a);
  c += vec3(1.0, 0.7, 0.4) * uWarm * 0.1 * exp(-length(s - vec2(-0.9, 1.0)) * 1.6);
  gl_FragColor = vec4(finish(c), 1.0);
}
`;

// noon, golden afternoon, rose dusk
const GRADES: Grade[] = [
  { mul: [1, 1, 1], add: [0, 0, 0], warm: 0 },
  { mul: [1.08, 0.96, 0.78], add: [0.03, 0.012, -0.02], warm: 1 },
  { mul: [0.66, 0.56, 0.76], add: [0.06, 0.02, 0.07], warm: 0.45 },
];

type Petal = { x: number; y: number; vx: number; vy: number; rot: number; vr: number; size: number; age: number; life: number };

export function HillStage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rand = Math.random;
    const stepBirds = makeBirds(0.62, 0.86, 0.008);
    const petals: Petal[] = [];
    const spawn = (x?: number, y?: number): Petal => ({
      x: x ?? -0.6 + rand() * 0.4, y: y ?? 0.55 + rand() * 0.25,
      vx: 0.02 + rand() * 0.03, vy: -0.01 - rand() * 0.015, rot: rand() * 6.28, vr: (rand() - 0.5) * 3,
      size: 0.005 + rand() * 0.004, age: 0, life: 14 + rand() * 10,
    });
    for (let i = 0; i < 18; i++) {
      const p = spawn(-1 + rand() * 2, 0.1 + rand() * 0.8);
      p.age = rand() * 8;
      petals.push(p);
    }
    const data = new Float32Array(PETALS * 4);
    const alpha = new Float32Array(PETALS);
    let next = 0.5;
    const gust = { x: 0, y: 0 };

    return startStage(canvas, {
      name: "hill",
      frag: FRAG,
      grades: GRADES,
      viewShift: (asp) => -0.2 * Math.min(1, Math.max(0, (1.5 - asp) / 1.0)),
      onMove: (ctx) => {
        const p = ctx.pointer;
        gust.x = p.x;
        gust.y = p.y;
      },
      onDown: (x, y) => {
        for (let i = 0; i < 6 && petals.length < PETALS; i++) {
          const p = spawn(x + (rand() - 0.5) * 0.05, y + (rand() - 0.5) * 0.05);
          p.vx = (rand() - 0.5) * 0.2;
          p.vy = (rand() - 0.3) * 0.15;
          petals.push(p);
        }
      },
      onFrame: (ctx) => {
        const { dt, time, pointer } = ctx;
        stepBirds(ctx);
        next -= dt;
        if (next <= 0 && petals.length < PETALS) {
          petals.push(spawn());
          next = 0.6 + rand() * 0.9;
        }
        for (const p of petals) {
          p.age += dt;
          // the breeze, its gusts, and the pointer's own wind when it moves close by
          let wx = 0.035 + Math.sin(time * 0.4 + p.y * 3) * 0.015;
          let wy = Math.sin(time * 1.3 + p.rot * 2) * 0.01 - 0.006;
          if (pointer.here) {
            const dx = p.x - gust.x;
            const dy = p.y - gust.y;
            const d = Math.hypot(dx, dy);
            if (d < 0.14) {
              const f = (1 - d / 0.14) * pointer.push * 0.5;
              wx += (dx / (d + 1e-3)) * f;
              wy += (dy / (d + 1e-3)) * f;
            }
          }
          p.vx += (wx - p.vx) * Math.min(1, dt * 1.6);
          p.vy += (wy - p.vy) * Math.min(1, dt * 1.6);
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.rot += (p.vr + p.vx * 6) * dt;
        }
        for (let i = petals.length - 1; i >= 0; i--) {
          const p = petals[i];
          if (p.age > p.life || p.x > 1.6 || p.y < -0.05) petals.splice(i, 1);
        }
        data.fill(0);
        alpha.fill(0);
        petals.slice(0, PETALS).forEach((p, i) => {
          data.set([p.x, p.y, p.rot, p.size], i * 4);
          alpha[i] = Math.max(0, Math.min(1, p.age / 1.2) * Math.min(1, (p.life - p.age) / 3));
        });
        ctx.gl.uniform4fv(ctx.u("uPetal"), data);
        ctx.gl.uniform1fv(ctx.u("uPetalA"), alpha);
      },
    });
  }, []);

  return (
    <div className="stage pointer-events-none fixed inset-0 z-0" aria-hidden="true" data-stage="hill">
      <canvas ref={canvasRef} className="stage-canvas" />
      <div className="stage-veil" />
    </div>
  );
}
