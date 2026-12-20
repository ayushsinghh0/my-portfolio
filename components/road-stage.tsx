"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";
import { Starfield } from "@/components/starfield";
import { useMounted } from "@/components/ui/use-mounted";
import { startStage, makeBirds, BIRDS_GLSL, CLOUD_GLSL, type Grade } from "@/lib/stage-engine";

/*
  The Contact page in light mode: a country road at sunset. It runs straight into the distance between
  fields of orange and red wildflowers, past a power line and a row of poles, toward pink mountains with
  the sun sinking just above them and small gold clouds overhead. Wind turbines turn on the plain. The
  pointer is a breeze through the flowers and quickens the turbines; the clouds curl where it passes.
  Scrolling lets the sun go down: deeper gold, then a violet dusk with the first stars.
  Everything is drawn here, by code.
*/

export function RoadBackdrop() {
  const mounted = useMounted();
  const { resolvedTheme } = useTheme();
  if (mounted && resolvedTheme === "light") return <RoadStage />;
  return <Starfield />;
}

const FRAG = /* glsl */ `
${BIRDS_GLSL}
${CLOUD_GLSL}
uniform float uSpin;               // how far the turbines have turned

const float HORIZON = 0.36;
const vec2 SUN = vec2(-0.17, 0.555);
const float VPX = -0.02;           // where the road meets the horizon

vec4 clumps(vec2 q, float CS, float seed, float fray, out vec2 centre){
  vec2 gi = floor(q / CS);
  float bestP = -1e9;
  vec4 best = vec4(0.0);
  centre = vec2(0.0);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 cc0 = gi + vec2(float(i), float(j));
      vec4 r = cell(cc0 + vec2(seed, 17.0));
      vec2 cc = (cc0 + 0.5 + (r.xy - 0.5) * 0.55) * CS;
      vec2 n2 = (q - cc) / (CS * (0.72 + 0.5 * r.z));
      float inside = 1.0 - length(n2) + fray;
      if (inside <= 0.0) continue;
      float pri = -cc.y + r.x * 0.03;
      if (pri > bestP) { bestP = pri; best = vec4(n2, inside, r.w); centre = cc; }
    }
  }
  return best;
}

// ---------------------------------------------------------------- sky

vec3 sky(vec2 s){
  float h = clamp((s.y - HORIZON) / (1.0 - HORIZON), 0.0, 1.0);
  float sd = length((s - SUN) * vec2(0.75, 1.1));
  vec3 c = mix(vec3(1.0, 0.8, 0.52), vec3(0.98, 0.62, 0.45), smoothstep(0.1, 0.6, h));
  c = mix(c, vec3(0.5, 0.64, 0.7), smoothstep(0.45, 1.0, h) * smoothstep(-0.2, 0.9, s.x) * 0.85);
  c = mix(c, vec3(1.0, 0.94, 0.72), exp(-sd * 5.0) * 0.8);
  // the sun itself, a little flattened by the thick air low down
  float disc = length((s - SUN) * vec2(1.0, 1.08));
  c = mix(c, vec3(1.0, 0.98, 0.88), smoothstep(0.024, 0.021, disc));
  c += vec3(1.0, 0.85, 0.55) * exp(-disc * 30.0) * 0.5;
  // the first stars, once dusk has come
  float night = smoothstep(0.65, 1.0, uScroll);
  if (night > 0.0) {
    vec2 g = s * 140.0;
    vec4 r = cell(floor(g) + 300.0);
    float star = step(0.985, r.w) * smoothstep(0.25, 0.0, length(fract(g) - 0.5 - (r.xy - 0.5) * 0.6));
    c += vec3(1.0, 0.95, 0.9) * star * night * smoothstep(0.55, 0.85, s.y) * (0.6 + 0.4 * sin(uTime * 2.0 + r.z * 30.0)) * 1.4;
  }
  return c;
}

// long broken clouds overhead, drawn out by the wind
float cloudEnv(vec2 p){
  float f = -1.0;
  f = max(f, 1.0 - length((p - vec2(0.12, 0.86)) / vec2(0.3, 0.04)));
  f = max(f, 1.0 - length((p - vec2(0.52, 0.94)) / vec2(0.36, 0.045)));
  f = max(f, 1.0 - length((p - vec2(0.64, 0.76)) / vec2(0.28, 0.034)));
  f = max(f, 1.0 - length((p - vec2(-0.32, 0.95)) / vec2(0.3, 0.04)));
  f = max(f, 1.0 - length((p - vec2(0.95, 0.85)) / vec2(0.26, 0.04)));
  f = max(f, 1.0 - length((p - vec2(0.32, 0.69)) / vec2(0.2, 0.024)));
  f = max(f, 1.0 - length((p - vec2(-0.62, 0.8)) / vec2(0.18, 0.024)));
  return f;
}
float cloudD(vec2 q){
  vec2 w = vec2(mod(q.x + 1.2, 2.6) - 1.2, q.y);
  return cloudEnv(w) * 0.45 + (fbm3(q * vec2(2.2, 8.0)) - 0.5) * 0.6 + (billow(q * vec2(6.0, 18.0)) - 0.42) * 0.42 - 0.03;
}

// lit from below by the low sun: gold undersides, rose-grey tops, edges burning near the sun
vec3 clouds(vec2 s, vec3 c){
  vec2 away = s - uPointer.xy;
  vec2 q = s + vec2(-away.y, away.x) * uPointer.z * 0.7 * exp(-dot(away, away) * 60.0);
  q.x -= uTime * 0.003;
  float D = cloudD(q);
  if (D < -0.02) return c;
  vec2 toSun = normalize(SUN - q) * 0.008;
  float lit = clamp((D - cloudD(q + toSun)) * 12.0 + 0.45, 0.0, 1.0);
  float near = exp(-length(q - SUN) * 2.4);
  float rim = 1.0 - smoothstep(0.0, 0.14, D);
  vec3 cc = mix(vec3(0.74, 0.5, 0.56), vec3(1.0, 0.8, 0.52), lit);
  cc = mix(cc, vec3(1.0, 0.94, 0.74), clamp(rim * lit * (0.3 + 0.9 * near), 0.0, 1.0));
  return mix(c, cc, smoothstep(0.0, 0.1, D) * 0.94);
}

// ---------------------------------------------------------------- mountains, plain, turbines, power line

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

float farShape(float x){
  float pk = 0.6 - abs(x - 0.32) * 0.5;
  pk = max(pk, 0.59 - abs(x - 0.58) * 0.6);
  pk = max(pk, 0.5 - abs(x + 0.5) * 0.35);
  return max(pk, HORIZON + 0.06);
}
float farRange(float x){
  return farShape(x) + (fbm3(vec2(x * 7.0, 1.0)) - 0.5) * 0.04 + (nz(vec2(x * 40.0, 3.0)) - 0.5) * 0.008;
}
float nearRange(float x){
  return HORIZON + 0.025 + 0.035 * fbm3(vec2(x * 3.0, 5.0)) + 0.02 * exp(-pow((x - 0.7) * 4.0, 2.0)) - 0.015 * exp(-pow((x - SUN.x) * 5.0, 2.0)) + (nz(vec2(x * 60.0, 2.0)) - 0.5) * 0.004;
}

vec3 range(vec2 s, float top, float slope, float seed, vec3 dark, vec3 lit, float haze){
  float e = 0.004;
  vec2 q = vec2(s.x * 10.0, s.y * 8.0) + seed;
  float h = ridged(q), hx = ridged(q + vec2(e * 10.0, 0.0)), hy = ridged(q + vec2(0.0, e * 8.0));
  vec3 n = normalize(vec3(-(hx - h) * 0.55, -(hy - h) * 0.4, 1.0));
  // a slope rising away from the sun faces it
  float face = s.x > SUN.x ? smoothstep(-0.3, 0.7, slope) : smoothstep(0.3, -0.7, slope);
  vec3 L = normalize(vec3(s.x > SUN.x ? -0.8 : 0.8, 0.4, 0.45));
  float l = clamp(dot(n, L), 0.0, 1.0);
  vec3 c = mix(dark, lit, clamp(face * 0.7 + (l - 0.5) * 0.5, 0.0, 1.0));
  c *= 0.92 + 0.14 * h;
  c += vec3(1.0, 0.75, 0.55) * fall(0.0, 0.004, top - s.y) * face * 0.4;
  return mix(c, vec3(1.0, 0.77, 0.62), haze * (0.35 + 0.65 * fall(0.0, 0.12, s.y - HORIZON)));
}

// a wind turbine: a slender tower, a nacelle, three turning blades
float turbine(vec2 s, vec2 base, float h, float phase){
  float d = 1.0;
  vec2 hub = base + vec2(0.0, h);
  vec2 r = seg(s, base, hub);
  d = min(d, r.x - mix(0.0016, 0.0008, r.y) * h * 6.0);
  for (int i = 0; i < 3; i++) {
    float a = phase + float(i) * 2.0944;
    vec2 tip = hub + vec2(sin(a), cos(a)) * h * 0.55;
    vec2 b = seg(s, hub, tip);
    d = min(d, b.x - mix(0.0012, 0.0003, b.y) * h * 6.0);
  }
  d = min(d, length(s - hub) - h * 0.03);
  return d;
}

vec3 plain(vec2 s, vec3 c){
  // the far edge of the plain, with hedges and round trees
  float edge = HORIZON + 0.004 + (fbm3(vec2(s.x * 30.0, 2.0)) - 0.5) * 0.006;
  if (s.y < edge) {
    float d = HORIZON - s.y;
    c = mix(vec3(1.0, 0.68, 0.42), vec3(0.85, 0.48, 0.3), smoothstep(0.0, 0.03, d));
    c *= 0.85 + 0.3 * fbm3(vec2(s.x * 60.0, s.y * 300.0));
  }
  // trees standing on the plain
  float tb = HORIZON + 0.012 * smoothstep(0.0, 1.0, fbm3(vec2(s.x * 8.0, 9.0)) * 2.0 - 0.6);
  vec2 cen;
  vec4 lump = clumps(s, 0.012, 61.0, (nz(s * 400.0) - 0.5) * 0.4, cen);
  float tp = HORIZON - 0.004 + 0.03 * smoothstep(0.55, 0.75, fbm3(vec2(cen.x * 7.0, 9.0))) * step(0.15, abs(cen.x - VPX));
  if (lump.z > 0.0 && cen.y < tp && cen.y > HORIZON - 0.01) {
    float zz = sqrt(max(0.0, 1.0 - dot(lump.xy, lump.xy)));
    float lit = clamp(dot(normalize(vec3(lump.xy, zz)), normalize(vec3(SUN.x < cen.x ? -0.7 : 0.7, 0.4, 0.3))), 0.0, 1.0);
    vec3 tc = mix(vec3(0.24, 0.16, 0.2), vec3(0.62, 0.42, 0.28), lit);
    c = mix(c, mix(tc, vec3(1.0, 0.72, 0.52), 0.25), smoothstep(0.0, 0.05, lump.z));
  }
  // turbines on the plain, turning
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    vec2 base = vec2(0.14 + fi * 0.09 + fi * fi * 0.012, HORIZON + 0.002);
    float h = 0.05 - fi * 0.006;
    float d = turbine(s, base, h, uSpin * (1.0 + fi * 0.13) + fi * 1.7);
    c = mix(c, vec3(0.94, 0.8, 0.74), smoothstep(0.0012, 0.0, d) * 0.85);
  }
  return c;
}

// the pylon on the left and the poles along the road, with their wires sagging between them
vec3 powerline(vec2 s, vec3 c){
  vec3 ink = vec3(0.24, 0.14, 0.16);
  float d = 1.0;
  // the pylon: a tapering lattice
  vec2 pb = vec2(-0.5, HORIZON - 0.01);
  float ph = 0.31;
  float u = (s.y - pb.y) / ph;
  if (u > 0.0 && u < 1.0) {
    float hw = mix(0.024, 0.004, pow(u, 0.7));
    float leg = abs(abs(s.x - pb.x) - hw);
    d = min(d, leg - 0.0012);
    float cross = abs(fract(u * 9.0) - 0.5) * 2.0;
    float brace = abs(abs(s.x - pb.x) - hw * cross);
    if (abs(s.x - pb.x) < hw) d = min(d, brace - 0.0007);
    for (int k = 0; k < 2; k++) {
      float ay = pb.y + ph * (0.78 + float(k) * 0.12);
      float aw = 0.05 - float(k) * 0.012;
      if (abs(s.y - ay) < 0.0015 && abs(s.x - pb.x) < aw) d = min(d, 0.0);
    }
  }
  // poles receding along the right of the road
  for (int i = 0; i < 6; i++) {
    float k = float(i);
    float z = 1.0 + k * 0.9;
    float px = VPX + 0.33 / z + 0.02;
    float py = HORIZON - 0.12 / z;
    float h = 0.26 / z;
    vec2 r = seg(s, vec2(px, py), vec2(px, py + h));
    d = min(d, r.x - 0.003 / z);
    if (abs(s.y - (py + h * 0.92)) < 0.0018 / z + 0.0004 && abs(s.x - px) < 0.035 / z) d = min(d, 0.0);
  }
  c = mix(c, ink, smoothstep(0.0012, 0.0, d));
  // wires: from the top left corner to the pylon, and on along the poles
  for (int w = 0; w < 3; w++) {
    float fw = float(w);
    float ax = -0.5 - 0.05 + fw * 0.05;
    float ay = HORIZON - 0.01 + 0.31 * 0.9;
    float t = clamp((s.x - (-1.0)) / (ax + 1.0), 0.0, 1.0);
    float yy = mix(1.06 - fw * 0.03, ay, t) - 0.06 * sin(3.1416 * t);
    if (s.x < ax) c = mix(c, ink, smoothstep(0.0011, 0.0, abs(s.y - yy)) * 0.9);
    float t2 = clamp((s.x - ax) / (VPX + 0.36 - ax), 0.0, 1.0);
    float yy2 = mix(ay, HORIZON + 0.11, t2) - 0.035 * sin(3.1416 * t2);
    if (s.x > ax && s.x < VPX + 0.36) c = mix(c, ink, smoothstep(0.0009, 0.0, abs(s.y - yy2)) * 0.8);
  }
  return c;
}

// ---------------------------------------------------------------- the road and the flowers

float roadHalf(float y){ return 0.004 + (HORIZON - y) * 0.68; }

vec3 ground(vec2 s){
  float d = HORIZON - s.y;
  float z = 1.0 / (d + 0.012);
  float rx = s.x - VPX;
  float hw = roadHalf(s.y);
  vec2 g = vec2(rx * z, z);
  float wave = sin(g.x * 1.2 - uTime * 1.3 + g.y * 0.5 + fbm3(g * 0.2) * 3.0) * 0.5 + 0.5;
  vec2 away = (s - uPointer.xy) * vec2(1.0, 1.8);
  float push = exp(-dot(away, away) * 50.0) * uPointer.w * uPointer.z;
  // the road: packed earth, two wheel ruts, a strip of grass down its middle, puddles holding the sky
  float onRoad = smoothstep(hw + 0.003, hw - 0.003, abs(rx));
  vec3 dirt = mix(vec3(0.92, 0.66, 0.5), vec3(0.62, 0.42, 0.36), smoothstep(0.0, 0.3, d));
  dirt *= 0.85 + 0.25 * fbm3(g * vec2(6.0, 3.0));
  dirt = mix(dirt, vec3(1.0, 0.8, 0.58), fall(0.0, 0.1, d) * 0.4);
  float lane = abs(rx) / hw;
  dirt = mix(dirt, dirt * 0.72, smoothstep(0.12, 0.0, abs(lane - 0.55)) * 0.6);
  float mid = smoothstep(0.16, 0.08, lane);
  dirt = mix(dirt, vec3(0.36, 0.3, 0.2) * (0.75 + 0.45 * nz(g * vec2(60.0, 3.0))), mid * 0.85);
  float puddle = smoothstep(0.62, 0.66, fbm3(g * vec2(3.0, 0.35) + 4.0)) * smoothstep(0.75, 0.3, lane) * step(0.02, d);
  vec3 skyR = mix(vec3(1.0, 0.84, 0.62), vec3(0.62, 0.7, 0.75), smoothstep(0.0, 0.3, d));
  dirt = mix(dirt, skyR * 0.9, puddle * 0.45 * smoothstep(0.25, 0.05, d));
  // the fields: masses of wildflowers, lit from behind; blue-violet shade close by, gold toward the horizon
  vec3 grass = mix(vec3(1.0, 0.7, 0.44), vec3(0.46, 0.3, 0.32), smoothstep(0.0, 0.1, d));
  grass = mix(grass, vec3(0.2, 0.22, 0.14), smoothstep(0.08, 0.34, d));
  float mass = fbm3(g * 0.55 + 3.0);
  float fine = mix(0.5, nz(g * 7.0) * 0.6 + nz(g * 19.0) * 0.4, smoothstep(0.015, 0.09, d));
  float bloom = smoothstep(0.42, 0.62, mass + (fine - 0.5) * 0.5);
  vec3 petal = mix(vec3(1.0, 0.62, 0.3), vec3(0.95, 0.38, 0.16), smoothstep(0.0, 0.2, d));
  petal = mix(petal, vec3(0.5, 0.16, 0.16), smoothstep(0.15, 0.38, d) * 0.75);
  petal = mix(petal, vec3(0.9, 0.22, 0.24), smoothstep(0.62, 0.8, nz(g * 2.2)) * 0.5);
  float back = exp(-abs(s.x - SUN.x) * 2.0) * fall(0.0, 0.25, d);
  petal += vec3(1.0, 0.7, 0.35) * back * 0.3 * fine;
  vec3 fl = mix(grass * (0.8 + 0.3 * fine), petal * (0.78 + 0.3 * fine), bloom);
  // the far edge of each drift catches the light from behind
  fl += vec3(1.0, 0.72, 0.4) * smoothstep(0.3, 0.6, bloom) * smoothstep(0.95, 0.65, bloom) * (0.04 + 0.3 * back);
  // single blossoms, growing larger toward us, thickest inside the drifts
  float size = 0.003 + d * 0.022;
  vec2 fg = s / size + vec2(0.0, push * 0.5);
  vec4 fr = cell(floor(fg) + 400.0);
  float pd = length(fract(fg) - 0.5 - (fr.xy - 0.5) * 0.5);
  float rad = 0.22 + 0.18 * fr.z;
  float take = step(fr.w, 0.15 + 0.6 * bloom) * smoothstep(0.012, 0.05, d);
  vec3 hue = fr.z < 0.5 ? vec3(1.0, 0.5, 0.18) : (fr.z < 0.78 ? vec3(0.94, 0.28, 0.18) : vec3(1.0, 0.72, 0.36));
  hue = mix(hue, hue * 0.55, smoothstep(0.15, 0.38, d) * 0.6);
  fl = mix(fl, hue * (0.85 + 0.3 * smoothstep(0.1, -0.2, (fract(fg) - 0.5).x)), take * smoothstep(rad, rad * 0.55, pd));
  fl *= 0.92 + wave * 0.1 + push * 0.3;
  vec3 field = mix(grass, fl, smoothstep(0.005, 0.03, d));
  return mix(field, dirt, onRoad);
}

// tall flowers and grass in front, bending away from the pointer
vec4 stems(vec2 s, float cw, float hMax, float seed){
  float id = floor(s.x / cw);
  vec4 acc = vec4(0.0);
  for (int j = -1; j <= 1; j++) {
    float at = id + float(j);
    vec4 r = cell(vec2(at, seed));
    float x0 = (at + r.x) * cw;
    float off = abs(x0 - VPX);
    float h = hMax * (0.4 + 0.6 * r.y) * smoothstep(0.18, 0.4, off);
    float u = s.y / max(h, 1e-3);
    if (u < 0.0 || u > 1.12) continue;
    float near = exp(-length(vec2(x0, h * 0.7) - uPointer.xy) * 9.0) * uPointer.z;
    float bend = (r.z - 0.5) * 0.04 + sin(uTime * 1.4 + at * 0.8) * 0.007 + uPointer.w * near * 0.06 * sign(x0 - uPointer.x);
    float xx = s.x - x0 - bend * u * u;
    float stem = smoothstep(0.0016, 0.0005, abs(xx)) * step(u, 1.0);
    vec2 head = vec2(xx, s.y - h);
    float hr = 0.007 + 0.006 * r.w;
    float bloom = r.w > 0.62 ? smoothstep(hr, hr * 0.55, length(head * vec2(1.0, 1.6 + r.z))) : 0.0;
    vec3 sc = mix(vec3(0.1, 0.12, 0.12), vec3(0.34, 0.3, 0.2), u);
    vec3 hc = r.z < 0.5 ? vec3(1.0, 0.45, 0.15) : (r.z < 0.8 ? vec3(0.9, 0.18, 0.16) : vec3(1.0, 0.6, 0.62));
    hc *= 0.8 + 0.3 * smoothstep(0.0, -hr, head.x);
    acc.rgb = mix(acc.rgb, sc, stem);
    acc.a = max(acc.a, stem);
    acc.rgb = mix(acc.rgb, hc, bloom);
    acc.a = max(acc.a, bloom);
  }
  return acc;
}

void main(){
  vec2 s = sceneCoord();
  vec2 sF = s + uLook * vec2(0.003, 0.001);
  vec2 sM = s + uLook * vec2(0.008, 0.002);
  vec3 c = sky(sF);
  c = clouds(sF, c);
  c = drawBirds(sF, c, vec3(0.3, 0.16, 0.18), 0.75);
  float fr = farRange(sM.x);
  if (sM.y < fr) c = range(sM, fr, (farShape(sM.x + 0.03 + (farShape(sM.x) - sM.y) * 1.2) - farShape(sM.x - 0.03 - (farShape(sM.x) - sM.y) * 1.2)) / (0.06 + (farShape(sM.x) - sM.y) * 2.4) + (fbm3(vec2(sM.x * 7.0 + 0.2, 1.0)) - fbm3(vec2(sM.x * 7.0 - 0.2, 1.0))) * 0.5 + (fbm3(sM * vec2(14.0, 6.0)) - 0.5) * 0.5, 2.0, vec3(0.5, 0.46, 0.64), vec3(1.0, 0.7, 0.64), 0.42);
  float nr = nearRange(sM.x);
  if (sM.y < nr) {
    vec3 m = range(sM, nr, (fbm3(vec2(sM.x * 3.0 + 0.09, 5.0)) - fbm3(vec2(sM.x * 3.0 - 0.09, 5.0))) * 0.6, 9.0, vec3(0.3, 0.25, 0.42), vec3(0.74, 0.46, 0.5), 0.3);
    // wooded foothills: crowns of trees in the shade
    m *= 0.82 + 0.3 * fbm3(sM * vec2(220.0, 260.0));
    c = m;
  }
  c = mix(c, vec3(1.0, 0.78, 0.6), fall(0.0, 0.05, sM.y - HORIZON) * 0.35);
  vec2 sN = s + uLook * vec2(0.012, 0.003);
  c = plain(sN, c);
  if (s.y < HORIZON) c = ground(s + uLook * vec2(0.016, 0.0));
  c = mix(c, vec3(1.0, 0.8, 0.62), fall(0.0, 0.022, abs(s.y - HORIZON)) * 0.4);
  c = powerline(sN, c);
  vec4 st = stems(s, 0.009, 0.14, 3.0);
  c = mix(c, st.rgb, st.a);
  st = stems(s, 0.014, 0.22, 7.0);
  c = mix(c, st.rgb * 0.85, st.a);
  c += vec3(1.0, 0.6, 0.3) * uWarm * 0.1 * exp(-length(s - SUN) * 2.2);
  gl_FragColor = vec4(finish(c), 1.0);
}
`;

// sunset, deeper gold, violet dusk
const GRADES: Grade[] = [
  { mul: [1, 1, 1], add: [0, 0, 0], warm: 0 },
  { mul: [1.05, 0.9, 0.78], add: [0.02, 0.0, -0.01], warm: 1 },
  { mul: [0.52, 0.48, 0.74], add: [0.03, 0.01, 0.07], warm: 0.2 },
];

export function RoadStage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const stepBirds = makeBirds(0.64, 0.82, 0.008);
    let spin = 0;
    let speed = 0.35;
    return startStage(canvas, {
      name: "road",
      frag: FRAG,
      grades: GRADES,
      viewShift: (asp) => -0.05 * Math.min(1, Math.max(0, (1.5 - asp) / 1.0)),
      onFrame: (ctx) => {
        stepBirds(ctx);
        speed += (0.35 + ctx.pointer.push * 2.2 - speed) * Math.min(1, ctx.dt * 1.2);
        spin += speed * ctx.dt;
        ctx.gl.uniform1f(ctx.u("uSpin"), spin);
      },
    });
  }, []);

  return (
    <div className="stage pointer-events-none fixed inset-0 z-0" aria-hidden="true" data-stage="road">
      <canvas ref={canvasRef} className="stage-canvas" />
      <div className="stage-veil" />
    </div>
  );
}
