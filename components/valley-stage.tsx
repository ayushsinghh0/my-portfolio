"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";
import { Starfield } from "@/components/starfield";
import { useMounted } from "@/components/ui/use-mounted";
import { startStage, makeBirds, BIRDS_GLSL, CLOUD_GLSL, TRAIL, type Grade } from "@/lib/stage-engine";

/*
  The Projects pages in light mode: a valley at sunset. Great clouds burn orange and rose over the
  mountains, the sun sinks into a gap in the far range, and a three-roofed temple stands among dark trees
  at the edge of a golden field. A pond in the field holds the sky. Wind rolls through the grass and
  the pointer presses a path through it; the pond rings where it passes; the clouds curl around it.
  Scrolling carries the evening on: deeper orange, then dusk, when the temple's windows warm and
  fireflies come out over the field. Everything is drawn here, by code.
*/

export function ValleyBackdrop() {
  const mounted = useMounted();
  const { resolvedTheme } = useTheme();
  if (mounted && resolvedTheme === "light") return <ValleyStage />;
  return <Starfield />;
}

const FRAG = /* glsl */ `
${BIRDS_GLSL}
${CLOUD_GLSL}

const float FIELD = 0.4;          // where the field meets the foot of the mountains
const vec2 SUN = vec2(0.3, 0.47);
const float POND = 0.375;         // the far shore of the pond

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

// ---------------------------------------------------------------- sky and clouds

vec3 skyBase(vec2 s){
  float sd = length((s - SUN) * vec2(0.8, 1.25));
  float h = clamp((s.y - FIELD) / (1.0 - FIELD), 0.0, 1.0);
  vec3 c = mix(vec3(1.0, 0.8, 0.5), vec3(0.97, 0.55, 0.42), smoothstep(0.0, 0.38, h));
  c = mix(c, vec3(0.3, 0.33, 0.6), smoothstep(0.35, 1.0, h) * (0.45 + 0.55 * smoothstep(-0.3, 0.8, s.x)));
  c = mix(c, vec3(1.0, 0.93, 0.66), exp(-sd * 4.2) * 0.9);
  c += vec3(1.0, 0.86, 0.55) * exp(-sd * 15.0) * 0.55;
  // long rays fanning out from behind the far range
  float ang = atan(s.y - SUN.y, s.x - SUN.x);
  float ray = nz(vec2(ang * 5.0, uTime * 0.03)) * 0.6 + nz(vec2(ang * 2.5 + 3.0, uTime * 0.02)) * 0.4;
  c += vec3(1.0, 0.8, 0.55) * smoothstep(0.45, 0.9, ray) * exp(-sd * 2.6) * 0.06 * smoothstep(SUN.y - 0.03, SUN.y + 0.04, s.y);
  return c;
}

// where the great evening clouds lie: two heavy banks high on either side, a clear gold gap over the sun,
// a few smaller heaps and long streaks lower down
float cloudEnv(vec2 p){
  float f = -1.0;
  f = max(f, 1.0 - length((p - vec2(-0.58, 0.9)) / vec2(0.55, 0.14)));
  f = max(f, 1.0 - length((p - vec2(-0.12, 1.02)) / vec2(0.36, 0.08)));
  f = max(f, 1.0 - length((p - vec2(0.66, 0.9)) / vec2(0.46, 0.13)));
  f = max(f, 1.0 - length((p - vec2(0.9, 0.74)) / vec2(0.24, 0.06)));
  f = max(f, 1.0 - length((p - vec2(-0.82, 0.72)) / vec2(0.22, 0.05)));
  return f;
}
float cloudD(vec2 q){
  vec2 w = vec2(mod(q.x + 1.3, 2.8) - 1.3, q.y);
  float bank = cloudEnv(w) * 0.8 + (fbm3(q * 3.0) - 0.5) * 0.35 + (billow(q * vec2(9.0, 12.0)) - 0.42) * 0.34;
  float streak = (fbm3(vec2(q.x * 1.8 + 7.0, q.y * 26.0)) - 0.6) * 3.0 + (billow(q * vec2(5.0, 40.0)) - 0.42) * 0.3;
  streak *= smoothstep(0.52, 0.56, q.y) * fall(0.58, 0.66, q.y) * smoothstep(0.05, 0.3, abs(q.x - SUN.x));
  return max(bank, streak);
}

// great evening clouds, backlit by the low sun: violet in their own shadow, rose and gold where they face
// it, their thin edges burning near the sun. They curl around the pointer.
vec4 clouds(vec2 s){
  vec2 away = s - uPointer.xy;
  vec2 q = s + vec2(-away.y, away.x) * uPointer.z * 0.8 * exp(-dot(away, away) * 40.0);
  q.x -= uTime * 0.004;
  float D = cloudD(q);
  if (D < -0.02) return vec4(0.0);
  vec2 toSun = normalize(SUN - q) * 0.01;
  float lit = clamp((D - cloudD(q + toSun)) * 12.0 + 0.5, 0.0, 1.0);
  float thick = smoothstep(0.0, 0.55, D);
  float near = exp(-length((q - SUN) * vec2(0.8, 1.25)) * 2.2);
  float rim = 1.0 - smoothstep(0.0, 0.16, D);
  vec3 shade = mix(vec3(0.5, 0.32, 0.46), vec3(0.32, 0.25, 0.44), smoothstep(0.55, 0.95, q.y));
  vec3 litC = mix(vec3(0.97, 0.5, 0.42), vec3(1.0, 0.78, 0.48), near);
  vec3 cc = mix(shade, litC, clamp(lit * (0.5 + 0.5 * near) + (1.0 - thick) * 0.18, 0.0, 1.0));
  cc = mix(cc, vec3(1.0, 0.9, 0.62), clamp(rim * lit * (0.35 + 0.8 * near), 0.0, 1.0));
  float a = smoothstep(0.0, 0.09, D);
  return vec4(cc, a * smoothstep(FIELD + 0.04, FIELD + 0.14, s.y));
}

// ---------------------------------------------------------------- mountains

float leftTop(float x){
  float t = 0.47 + max(0.0, -0.1 - x) * 0.62;
  t += 0.022 * sin(x * 9.0 + 1.0) * smoothstep(-0.1, -0.5, x);
  return t + (fbm3(vec2(x * 7.0, 1.3)) - 0.5) * 0.05 + (nz(vec2(x * 40.0, 2.0)) - 0.5) * 0.008;
}
float backTop(float x){
  return 0.455 + max(0.0, 0.1 - x) * 0.4 + (fbm3(vec2(x * 5.0, 4.0)) - 0.5) * 0.05;
}
float rightTop(float x){
  float pk = 0.745 - abs(x - 0.64) * (x < 0.64 ? 1.02 : 0.62);
  return max(pk, FIELD - 0.02) + (fbm3(vec2(x * 6.0, 7.0)) - 0.5) * 0.05 + (nz(vec2(x * 36.0, 3.0)) - 0.5) * 0.008;
}
float farTop(float x){
  return FIELD + 0.03 + 0.045 * fbm3(vec2(x * 4.0, 9.0)) - 0.03 * exp(-pow((x - SUN.x) * 6.0, 2.0));
}

float ridged2(vec2 q){
  float n = 1.0 - abs(nz(q) * 2.0 - 1.0);
  float m = 1.0 - abs(nz(ROT * q * 2.1 + 5.0) * 2.0 - 1.0);
  return n * n * 0.7 + n * m * m * 0.3;
}
float relief(vec2 s, vec2 down, float seed, float scale){
  vec2 ac = vec2(dot(s, vec2(-down.y, down.x)), dot(s, down));
  vec2 q = vec2(ac.x * 6.0, ac.y * 2.0) * scale + seed;
  q.x += (fbm3(q * vec2(0.35, 1.1)) - 0.5) * 1.4;
  return ridged2(q) * 0.66 + ridged(vec2(ac.x * 18.0, ac.y * 5.0) * scale + seed * 1.7) * 0.34;
}
vec3 mountain(vec2 s, float top, vec3 L, float seed, float scale, vec3 dark, vec3 lit, vec3 grass){
  float below = top - s.y;
  float e = 0.004;
  // downhill: away from the peak on either face
  vec2 down = normalize(vec2(L.x > 0.0 ? 0.85 : (s.x < 0.64 ? -0.75 : 0.8), -0.6));
  float h = relief(s, down, seed, scale);
  float hx = relief(s + vec2(e, 0.0), down, seed, scale);
  float hy = relief(s + vec2(0.0, e), down, seed, scale);
  vec3 n = normalize(vec3(-(hx - h) / e * 0.011, -(hy - h) / e * 0.006, 1.0));
  float l = clamp(dot(n, L) * 1.35, 0.0, 1.0);
  vec3 c = mix(dark, lit, smoothstep(0.2, 0.8, l));
  c = mix(c, grass, smoothstep(0.5, 0.85, l) * smoothstep(0.3, 0.6, h) * 0.55);
  c *= 0.9 + 0.16 * h;
  c += vec3(1.0, 0.7, 0.38) * fall(0.0, 0.008, below) * smoothstep(0.3, 0.75, l) * 0.6;
  return c;
}

// ---------------------------------------------------------------- what stands on the field: trees and the temple

vec4 grove(vec2 s, float x0, float x1, float base, float height, float CS, float seed){
  if (s.x < x0 - 0.05 || s.x > x1 + 0.05 || s.y < base - 0.015) return vec4(0.0);
  float leaf = nz(ROT * s * 400.0) * 0.6 + nz(s * 760.0) * 0.4;
  vec2 gi = floor(s / CS);
  float bestP = -1e9;
  vec2 bn = vec2(0.0);
  float bin = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 cc0 = gi + vec2(float(i), float(j));
      vec4 r = cell(cc0 + vec2(seed, 41.0));
      vec2 cc = (cc0 + 0.5 + (r.xy - 0.5) * 0.6) * CS;
      if (cc.x < x0 || cc.x > x1) continue;
      float tp = base + height * (0.45 + 0.7 * fbm3(vec2(cc.x * 6.0, seed))) * smoothstep(x0, x0 + 0.06, cc.x) * smoothstep(x1, x1 - 0.06, cc.x);
      if (cc.y > tp - CS * 0.3 + r.w * CS * 0.5 || cc.y < base) continue;
      vec2 n2 = (s - cc) / (CS * (0.7 + 0.5 * r.z));
      n2 += (vec2(fbm3(s * 70.0 + r.zw * 5.0), fbm3(s * 70.0 + 3.0)) - 0.5) * 0.55;
      float inside = 1.0 - length(n2) + (leaf - 0.5) * 0.45;
      if (inside <= 0.0) continue;
      float pri = -cc.y + r.x * 0.01;
      if (pri > bestP) { bestP = pri; bn = n2; bin = inside; }
    }
  }
  if (bestP < -1e8) return vec4(0.0);
  float zz = sqrt(max(0.0, 1.0 - dot(bn, bn)));
  float side = s.x < SUN.x ? 1.0 : -1.0;
  float diff = clamp(dot(normalize(vec3(bn * 0.8, zz + 0.2)), normalize(vec3(0.75 * side, 0.45, 0.5))), 0.0, 1.0);
  float facing = dot(normalize(bn + 1e-4), normalize(vec2(side, 0.35)));
  float rim = smoothstep(0.35, 0.95, facing) * smoothstep(0.45, 0.95, 1.0 - zz);
  float tone = diff * 0.55 + (leaf - 0.5) * 0.4;
  vec3 c = mix(vec3(0.03, 0.06, 0.06), vec3(0.09, 0.16, 0.1), smoothstep(0.05, 0.45, tone));
  c = mix(c, vec3(0.36, 0.38, 0.14), smoothstep(0.5, 0.85, tone));
  c = mix(c, vec3(1.0, 0.74, 0.36), rim * (0.55 + 0.45 * leaf));
  return vec4(c, smoothstep(0.0, 0.04, bin));
}

// a storey: red walls between dark columns, warm light in the openings
vec4 storey(vec2 p, float y0, float y1, float hw, float glow){
  if (p.y < y0 || p.y > y1 || abs(p.x) > hw) return vec4(0.0);
  float u = (p.y - y0) / (y1 - y0);
  float bx = fract((p.x / hw * 0.5 + 0.5) * 5.0);
  float col = smoothstep(0.1, 0.0, bx) + smoothstep(0.9, 1.0, bx);
  vec3 c = mix(vec3(0.2, 0.06, 0.05), vec3(0.5, 0.17, 0.09), smoothstep(-0.6, 0.8, p.x / hw));
  float win = step(0.22, bx) * step(bx, 0.78) * step(0.2, u) * step(u, 0.85);
  c = mix(c, vec3(1.0, 0.74, 0.36) * glow, win * 0.92);
  c = mix(c, vec3(0.14, 0.05, 0.04), col);
  c *= 0.72 + 0.28 * u;
  return vec4(c, 1.0);
}
// a roof with upturned eaves; the tiles catch the light on the side facing the sun
vec4 roof(vec2 p, float y0, float w, float h){
  float ax = abs(p.x);
  if (ax > w) return vec4(0.0);
  float t = ax / w;
  float bot = y0 + h * 0.7 * pow(t, 4.0);
  float topY = max(y0 + h * pow(1.0 - t, 1.6), bot + h * 0.16 * (1.0 - t * 0.5));
  if (p.y < bot || p.y > topY) return vec4(0.0);
  float u = (p.y - bot) / max(topY - bot, 1e-4);
  vec3 c = mix(vec3(0.06, 0.05, 0.08), vec3(0.18, 0.14, 0.18), u);
  c += vec3(0.85, 0.5, 0.26) * smoothstep(-0.1, 0.8, p.x / w) * 0.32 * (0.5 + 0.5 * u);
  c *= 0.86 + 0.14 * smoothstep(0.3, 0.5, abs(fract(p.x * 300.0) - 0.5));
  c = mix(c, vec3(0.04, 0.03, 0.05), fall(0.0, 0.003, p.y - bot));
  return vec4(c, smoothstep(0.0, 0.0012, min(p.y - bot, topY - p.y)));
}

vec4 temple(vec2 s){
  vec2 p = (s - vec2(-0.09, FIELD - 0.012)) / 1.22;
  if (abs(p.x) > 0.12 || p.y < 0.0 || p.y > 0.2) return vec4(0.0);
  float glow = 0.75 + 0.9 * smoothstep(0.45, 1.0, uScroll);
  vec4 o = vec4(0.0);
  vec4 t;
  if (p.y < 0.015 && abs(p.x) < 0.085) {
    vec3 st = mix(vec3(0.34, 0.26, 0.26), vec3(0.78, 0.56, 0.42), smoothstep(-0.5, 0.9, p.x / 0.085));
    st *= 0.8 + 0.2 * step(0.5, fract(p.y * 220.0));
    o = vec4(st, 1.0);
  }
  t = storey(p, 0.015, 0.05, 0.06, glow);   o = mix(o, t, t.a);
  t = roof(p, 0.046, 0.108, 0.028);           o = mix(o, t, t.a);
  t = storey(p, 0.068, 0.094, 0.045, glow);  o = mix(o, t, t.a);
  t = roof(p, 0.09, 0.082, 0.024);            o = mix(o, t, t.a);
  t = storey(p, 0.11, 0.128, 0.031, glow);   o = mix(o, t, t.a);
  t = roof(p, 0.125, 0.062, 0.04);            o = mix(o, t, t.a);
  // the finial
  float fin = step(abs(p.x), 0.0022) * step(0.155, p.y) * step(p.y, 0.19);
  fin = max(fin, step(length(vec2(p.x, (p.y - 0.165) * 2.5)), 0.006));
  o = mix(o, vec4(0.3, 0.2, 0.18, 1.0), fin);
  return o;
}

vec3 standing(vec2 s, vec3 c){
  vec2 sN = s + uLook * vec2(0.014, 0.004);
  vec4 g = grove(sN, 0.4, 1.3, FIELD - 0.004, 0.028, 0.016, 7.0);
  c = mix(c, mix(g.rgb, vec3(0.92, 0.66, 0.6), 0.5), g.a);
  g = grove(sN, -0.02, 0.24, FIELD - 0.008, 0.05, 0.022, 13.0);
  c = mix(c, g.rgb, g.a);
  vec4 tp = temple(sN);
  c = mix(c, tp.rgb, tp.a);
  g = grove(sN, -1.5, -0.165, FIELD - 0.012, 0.085, 0.028, 29.0);
  c = mix(c, g.rgb, g.a);
  return c;
}

vec3 background(vec2 s){
  vec2 sF = s + uLook * vec2(0.003, 0.001);
  vec2 sM = s + uLook * vec2(0.007, 0.002);
  vec2 sL = s + uLook * vec2(0.011, 0.003);
  vec3 c = skyBase(sF);
  vec4 cl = clouds(sF);
  c = mix(c, cl.rgb, cl.a);
  c = drawBirds(sF, c, vec3(0.24, 0.12, 0.16), 0.8);
  float ft = farTop(sM.x);
  if (sM.y < ft) c = mix(c, mix(vec3(0.66, 0.42, 0.52), vec3(1.0, 0.74, 0.54), smoothstep(ft - 0.06, ft, sM.y) * 0.3 + exp(-abs(sM.x - SUN.x) * 4.0) * 0.5), 0.88);
  float rt = rightTop(sM.x);
  if (sM.y < rt) {
    vec3 m = mountain(sM, rt, normalize(vec3(-0.85, 0.32, 0.28)), 3.0, 1.0, vec3(0.24, 0.18, 0.34), vec3(0.78, 0.5, 0.48), vec3(0.62, 0.5, 0.36));
    // the face turned to the sun holds a warm wash; the rest sinks into blue air
    m = mix(m, vec3(0.92, 0.58, 0.5), smoothstep(0.66, 0.5, sM.x) * 0.22);
    m = mix(m, vec3(0.62, 0.5, 0.66), 0.26);
    c = mix(m, vec3(1.0, 0.72, 0.58), fall(0.0, 0.12, sM.y - FIELD) * 0.7);
  }
  float bt = backTop(sM.x);
  if (sM.y < bt) {
    vec3 m = mountain(sM, bt, normalize(vec3(0.85, 0.35, 0.3)), 11.0, 1.2, vec3(0.3, 0.25, 0.36), vec3(0.85, 0.56, 0.46), vec3(0.7, 0.6, 0.36));
    c = mix(m, vec3(1.0, 0.72, 0.56), 0.42 + fall(0.0, 0.08, sM.y - FIELD) * 0.3);
  }
  // golden haze lying in the valley
  float haze = fall(0.0, 0.1, sM.y - FIELD) * (0.6 + 0.4 * fbm3(vec2(sM.x * 3.0 - uTime * 0.01, sM.y * 20.0)));
  c = mix(c, vec3(1.0, 0.74, 0.54), haze * 0.45);
  float lt = leftTop(sL.x);
  if (sL.y < lt) {
    vec3 m = mountain(sL, lt, normalize(vec3(0.85, 0.36, 0.26)), 21.0, 1.0, vec3(0.08, 0.1, 0.17), vec3(0.32, 0.34, 0.3), vec3(0.3, 0.36, 0.2));
    m = mix(m, vec3(0.46, 0.38, 0.5), 0.14 + 0.2 * smoothstep(0.75, 0.45, sL.y));
    c = mix(m, vec3(1.0, 0.72, 0.56), fall(0.0, 0.12, sL.y - FIELD) * 0.5);
  }
  return c;
}

// ---------------------------------------------------------------- the field and the pond

vec3 fieldCol(vec2 s){
  float d = FIELD - s.y;
  float z = 1.0 / (d + 0.025);
  vec2 g = vec2(s.x * z, z);
  float wave = sin(g.x * 1.4 + g.y * 0.6 - uTime * 1.1 + fbm3(g * 0.25) * 4.0) * 0.5 + 0.5;
  vec2 away = (s - uPointer.xy) * vec2(1.0, 2.4);
  float press = exp(-dot(away, away) * 70.0) * uPointer.w * uPointer.z;
  float row = g.y * 4.0 + (nz(vec2(g.x * 4.0, g.y * 0.5)) - 0.5) * 1.2;
  float tips = smoothstep(0.5, 0.95, fract(row)) * (0.5 + 0.5 * nz(vec2(g.x * 46.0, floor(row) * 1.7)));
  float clump = fbm3(g * 1.6);
  vec3 c = mix(vec3(1.0, 0.8, 0.48), vec3(0.84, 0.58, 0.22), smoothstep(0.0, 0.09, d));
  c = mix(c, vec3(0.2, 0.16, 0.06), smoothstep(0.07, 0.42, d));
  c *= 0.74 + 0.36 * clump;
  float glare = exp(-abs(s.x - SUN.x) * 2.4) * fall(0.0, 0.32, d);
  c = mix(c, vec3(1.0, 0.82, 0.5), tips * (0.18 + 0.5 * glare) * smoothstep(0.0, 0.025, d) * smoothstep(0.3, 0.08, d));
  c *= 1.0 - 0.25 * smoothstep(0.12, 0.35, d) * (1.0 - nz(vec2(g.x * 140.0, g.y * 1.2)));
  c += vec3(1.0, 0.7, 0.36) * glare * 0.2;
  c *= 0.92 + 0.12 * wave + press * 0.3;
  return mix(c, vec3(1.0, 0.78, 0.56), fall(0.0, 0.03, d) * 0.5);
}

// the pond's outline: a far shore that wanders, banks that bulge and bay
float shoreFar(float x){ return POND + (fbm3(vec2(x * 7.0, 2.0)) - 0.5) * 0.014 + 0.004 * sin(x * 13.0); }
float pondMask(vec2 s){
  float far = shoreFar(s.x);
  if (s.y > far + 0.004) return 0.0;
  float d = POND - s.y;
  float L = -0.06 - d * 0.8 + (fbm3(vec2(s.y * 9.0, 1.0)) - 0.5) * 0.16 + (fbm3(vec2(s.y * 40.0, 3.0)) - 0.5) * 0.05;
  float R = 0.4 + d * 0.32 + (fbm3(vec2(s.y * 8.0, 5.0)) - 0.5) * 0.18 + (fbm3(vec2(s.y * 38.0, 8.0)) - 0.5) * 0.05;
  float soft = 0.006 + max(d, 0.0) * 0.02;
  return smoothstep(L, L + soft, s.x) * smoothstep(R, R - soft, s.x) * smoothstep(far + 0.0015, far - 0.0015, s.y);
}

vec3 pond(vec2 s){
  vec2 off = vec2(0.0);
  float crest = 0.0;
  for (int i = 0; i < ${TRAIL}; i++) {
    vec4 tr = uTrail[i];
    if (tr.w <= 0.0) continue;
    vec2 d = (s - tr.xy) * vec2(1.0, 1.0 / (0.25 + 1.6 * max(POND - tr.y, 0.0)));
    float r = length(d);
    float R = 0.004 + tr.z * 0.1;
    float env = exp(-pow((r - R) / (0.014 + tr.z * 0.02), 2.0)) * exp(-tr.z * 1.2) * tr.w;
    float wave = sin((r - R) * 160.0) * env;
    off += d / (r + 1e-4) * wave * 0.007;
    crest += wave;
  }
  float z = 1.0 / (POND - s.y + 0.04);
  float w1 = fbm3(vec2(s.x * 8.0 + uTime * 0.02, z * 2.4 - uTime * 0.2));
  vec2 r = vec2(s.x + off.x, 2.0 * (POND + 0.012) - s.y + (w1 - 0.5) * 0.006 + off.y);
  vec3 c = standing(r, background(r)) * vec3(0.86, 0.78, 0.78);
  c = mix(c, vec3(0.16, 0.12, 0.2), smoothstep(0.05, 0.4, POND - s.y) * 0.32);
  c += vec3(1.0, 0.85, 0.6) * smoothstep(0.8, 0.97, nz(vec2(s.x * 30.0, z * 7.0 + uTime * 0.4))) * exp(-abs(s.x - SUN.x) * 4.0) * 0.14;
  c = mix(c, c * 0.9 + vec3(0.06, 0.04, 0.05), smoothstep(0.6, 0.9, nz(vec2(s.x * 3.0, z * 16.0 - uTime * 0.3))) * 0.5);
  c += vec3(1.0, 0.9, 0.7) * max(crest, 0.0) * 0.14;
  return c - vec3(0.06) * max(-crest, 0.0);
}

// tall grass in front, swaying, bending away from the pointer
vec4 reeds(vec2 s, float cw, float hMax, float seed){
  float id = floor(s.x / cw);
  vec4 acc = vec4(0.0);
  for (int j = -1; j <= 1; j++) {
    float at = id + float(j);
    vec4 r = cell(vec2(at, seed));
    float x0 = (at + r.x) * cw;
    float edge = smoothstep(0.12, 0.7, abs(x0 - 0.04));
    float h = hMax * (0.3 + 0.7 * r.y) * (0.35 + 0.65 * edge);
    float u = s.y / h;
    if (u < 0.0 || u > 1.0) continue;
    float near = exp(-length(vec2(x0, h * 0.6) - uPointer.xy) * 10.0) * uPointer.z;
    float bend = (r.z - 0.5) * 0.03 + sin(uTime * 1.3 + at * 0.7) * 0.006 + uPointer.w * near * 0.05 * sign(x0 - uPointer.x);
    float xx = s.x - x0 - bend * u * u;
    float w = cw * 0.2 * (1.0 - u) + 0.0006;
    float a = smoothstep(w, w * 0.35, abs(xx));
    vec3 c = mix(vec3(0.04, 0.05, 0.03), vec3(0.22, 0.2, 0.07), u);
    c += vec3(1.0, 0.72, 0.32) * smoothstep(0.55, 1.0, u) * 0.35 * step(0.0, xx);
    acc.rgb = mix(acc.rgb, c, a);
    acc.a = max(acc.a, a);
  }
  return acc;
}

// fireflies over the field once dusk has come
vec3 fireflies(vec2 s, vec3 c){
  float amt = smoothstep(0.6, 0.95, uScroll);
  if (amt <= 0.0 || s.y > 0.5) return c;
  vec2 g = s / 0.07;
  vec2 gi = floor(g);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 id = gi + vec2(float(i), float(j));
      vec4 r = cell(id + 120.0);
      if (r.w > 0.35) continue;
      vec2 p = (id + 0.5 + vec2(sin(uTime * (0.3 + r.x * 0.4) + r.y * 6.0), cos(uTime * (0.25 + r.z * 0.3) + r.x * 6.0)) * 0.35) * 0.07;
      float blink = smoothstep(0.2, 0.9, sin(uTime * (0.8 + r.z) + r.y * 20.0) * 0.5 + 0.5);
      c += vec3(1.0, 0.86, 0.45) * exp(-length(s - p) * 900.0) * blink * amt * 1.4;
    }
  }
  return c;
}

void main(){
  vec2 s = sceneCoord();
  vec3 col;
  if (s.y >= FIELD) col = standing(s, background(s));
  else {
    col = fieldCol(s);
    float pm = pondMask(s + uLook * vec2(0.02, 0.0));
    if (pm > 0.0) col = mix(col, pond(s), pm);
    // a dark wet line where the water meets the bank
    col *= 1.0 - 0.18 * smoothstep(0.0, 0.5, pm) * smoothstep(1.0, 0.6, pm);
    col = standing(s, col);
  }
  vec4 rd = reeds(s, 0.007, 0.11, 3.0);
  col = mix(col, rd.rgb, rd.a);
  rd = reeds(s, 0.011, 0.19, 9.0);
  col = mix(col, rd.rgb * 0.8, rd.a);
  col += vec3(1.0, 0.55, 0.3) * uWarm * 0.08 * exp(-length(s - SUN) * 2.5);
  col = finish(col);
  gl_FragColor = vec4(fireflies(s, col), 1.0);
}
`;

// sunset, a deeper orange evening, dusk
const GRADES: Grade[] = [
  { mul: [1, 1, 1], add: [0, 0, 0], warm: 0 },
  { mul: [1.04, 0.88, 0.78], add: [0.02, 0.0, -0.01], warm: 1 },
  { mul: [0.5, 0.47, 0.72], add: [0.02, 0.01, 0.06], warm: 0.3 },
];

export function ValleyStage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const stepBirds = makeBirds(0.72, 0.9, 0.008);
    return startStage(canvas, {
      name: "valley",
      frag: FRAG,
      grades: GRADES,
      waterLine: POND_LINE,
      viewShift: (asp) => -0.12 * Math.min(1, Math.max(0, (1.5 - asp) / 1.0)),
      onFrame: (ctx) => stepBirds(ctx),
    });
  }, []);

  return (
    <div className="stage pointer-events-none fixed inset-0 z-0" aria-hidden="true" data-stage="valley">
      <canvas ref={canvasRef} className="stage-canvas" />
      <div className="stage-veil" />
    </div>
  );
}

const POND_LINE = 0.37;
