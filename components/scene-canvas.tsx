"use client";

import { type RefObject, useEffect, useRef } from "react";

/**
 * Full-screen backdrop.
 * Dark theme: near-black sky with a few stars, under a canvas of fine branches.
 * Light theme: a mountain sunset drawn entirely here, frame by frame, from
 * arithmetic. No photo and no video file: the ranges stand still while cloud
 * streams over them, mist pours through the valleys and birds cross the sky.
 *
 * The scene keeps its slow drift even when the system asks for reduced motion:
 * it is ambient, never flashes, and the page would otherwise look broken on the
 * many Windows machines that ship with animation effects switched off.
 */

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

const COMMON = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uMouse;
uniform float uScroll;

float hash(vec2 p){
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p){
  float a = 0.5, v = 0.0;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v;
}
`;

const NEBULA = `${COMMON}
uniform vec3 uShoot;

float streak(vec2 uv, vec2 head, vec2 dir, float len, float width){
  vec2 rel = uv - head;
  float along = dot(rel, -dir);
  float perp = abs(rel.x * dir.y - rel.y * dir.x);
  float tail = step(0.0, along) * smoothstep(len, 0.0, along) * smoothstep(width, 0.0, perp);
  return tail + exp(-dot(rel, rel) * 14000.0) * 1.4;
}

void main(){
  float asp = uRes.x / uRes.y;
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;

  // hard black; the branches drawn above this carry the scene
  vec3 col = vec3(0.016, 0.016, 0.018);

  // a handful of faint, slowly breathing stars far behind the branches
  float unit = uRes.y / 820.0;
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float cell = (22.0 + fi * 19.0) * unit;
    vec2 g = gl_FragCoord.xy / cell;
    vec2 id = floor(g);
    float h = hash(id + fi * 31.0);
    if (h > 0.972) {
      vec2 q = fract(g) - 0.5 - (vec2(hash(id + 1.3), hash(id + 7.7)) - 0.5) * 0.6;
      float r = (0.5 + 0.6 * hash(id + 4.1)) * unit / cell;
      float tw = 0.45 + 0.55 * sin(uTime * (0.4 + h * 1.6) + h * 80.0);
      col += smoothstep(r, r * 0.2, length(q)) * tw * 0.22;
    }
  }

  // shooting stars: two on their own slow clocks, one wherever you click
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    float period = 9.0 + fk * 7.0;
    float tt = uTime / period + fk * 0.43 + 0.08;
    float id = floor(tt);
    float life = fract(tt) * period / 1.1;
    if (life < 1.0) {
      vec2 start = vec2((hash(vec2(id, fk + 1.0)) - 0.25) * asp * 0.9, 0.12 + 0.34 * hash(vec2(id, fk + 4.0)));
      vec2 dir = normalize(vec2(-1.0, -0.38 - 0.3 * hash(vec2(id, fk + 8.0))));
      col += vec3(0.86, 0.93, 1.0) * streak(uv, start + dir * life * 0.95, dir, 0.2, 0.0022) * sin(life * 3.1416);
    }
  }
  float sl = (uTime - uShoot.z) / 0.9;
  if (sl > 0.0 && sl < 1.0) {
    vec2 start = (uShoot.xy - 0.5) * vec2(asp, 1.0);
    vec2 dir = normalize(vec2(-0.86, -0.5));
    col += vec3(0.8, 0.95, 1.0) * streak(uv, start + dir * sl * 0.8, dir, 0.24, 0.0026) * sin(sl * 3.1416);
  }

  // thin smoke drifting slowly through the dark, low down, warmed a little from below by the embers
  vec2 sq = vec2(uv.x * 1.4 + uTime * 0.01, uv.y * 2.6 - uTime * 0.016);
  float sm = fbm(sq + (fbm(sq * 0.6 + vec2(uTime * 0.008, 3.0)) - 0.5) * 1.4);
  float low = smoothstep(0.15, -0.5, uv.y);
  col += mix(vec3(0.03, 0.03, 0.034), vec3(0.06, 0.034, 0.02), low) * smoothstep(0.48, 0.82, sm) * (0.25 + 0.75 * low);

  col *= 1.0 - 0.3 * dot(uv, uv);
  col += (hash(gl_FragCoord.xy + uTime) - 0.5) * 0.006;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}
`;

const SKYLINE = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform sampler2D uNoise;
uniform vec4 uCard;       // hovered card: centre xy and half size xy, in screen heights
uniform vec4 uCardTint;   // its colour, and how far the hover has eased in
uniform vec2 uSun;        // x as a share of half the view's width, y from the bottom
uniform float uHaze;
uniform vec3 uFlight;     // each flock's own clock: it runs ahead while that flock is frightened
uniform float uMist;      // the mist's own clock: it runs ahead while the pointer rests in the mist
uniform vec3 uScare[3];   // for each flock: where the pointer touched it (screen heights), and how frightened it still is
uniform vec3 uWind;       // the pointer in scene units (x, y) and how hard its movement is blowing
uniform vec2 uLook;       // where the eye has drifted with the pointer, -1 to 1: nearer layers shift further

const mat2 ROT = mat2(0.8, 0.6, -0.6, 0.8);

// four random numbers for a whole-number position
vec4 cell(vec2 c){ return texture2D(uNoise, (c + 0.5) / 256.0); }

// smooth noise read from a small texture: one lookup instead of a page of arithmetic
float nz(vec2 p){
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return texture2D(uNoise, (i + f + 0.5) / 256.0).r;
}
float fbm3(vec2 p){
  float a = 0.5, v = 0.0;
  for (int i = 0; i < 3; i++) { v += a * nz(p); p = ROT * p * 2.03; a *= 0.5; }
  return v / 0.875;
}
float fbm5(vec2 p){
  float a = 0.5, v = 0.0;
  for (int i = 0; i < 5; i++) { v += a * nz(p); p = ROT * p * 2.03; a *= 0.5; }
  return v / 0.96875;
}
float fall(float a, float b, float x){ return 1.0 - smoothstep(a, b, x); }

// A broken deck of cloud spread overhead, seen from beneath and running away over the far side of
// the range: wide near the top of the view, narrowing and softening toward the horizon. The sun, down
// on the horizon, lights it from below. The undersides and the edges that face the sun burn gold and
// rose, the thick hearts keep the evening violet, and the thin parts let the light through.
// rgb is its colour, a how much of it is here.
vec4 deck(vec2 pc, vec2 sun, float sunD, float t, float look){
  float up = pc.y - 0.47;
  if (up <= 0.0) return vec4(0.0);
  float z = 1.0 / (up + 0.05);
  vec2 q = vec2(pc.x * z * 0.75 + look * 0.25, z * 1.35);
  // it drifts slowly in over the range toward us
  q += vec2(t * 0.006, t * 0.02);
  q += (vec2(fbm3(q * 0.3 + 1.7), fbm3(q * 0.3 + 8.3)) - 0.5) * 1.6;
  float n = fbm5(q * 0.85);
  // where the deck breaks open onto the sky above it
  float cover = nz(vec2(pc.x * z * 0.12 + 3.0, z * 0.2 + t * 0.003));
  float thr = 0.5 - 0.15 * smoothstep(0.25, 0.7, cover);
  float soft = 0.022 + 0.008 * z;
  float dens = smoothstep(thr - soft, thr + soft + 0.03, n);
  if (dens <= 0.0) return vec4(0.0);
  float core = smoothstep(thr, thr + 0.17, n);
  // a look across the deck toward the sun: where the cloud thins that way, its edge faces the sun
  vec2 toward = normalize(vec2((sun.x - pc.x) * 0.5, 1.0));
  float edge = clamp((n - fbm5(q * 0.85 + toward * 0.1)) * 8.0 + 0.5, 0.0, 1.0);
  // light from below: strongest near the sun, and warmer and redder toward it
  float nearSun = exp(-sunD * 1.4);
  vec3 under = mix(vec3(0.86, 0.5, 0.66), vec3(0.98, 0.56, 0.5), smoothstep(0.1, 0.7, nearSun));
  under = mix(under, vec3(1.0, 0.8, 0.55), smoothstep(0.45, 1.0, nearSun));
  vec3 heart = mix(vec3(0.34, 0.3, 0.52), vec3(0.52, 0.34, 0.5), nearSun);
  float lit = clamp((1.0 - core) * 0.55 + edge * 0.7 * (0.45 + 0.55 * nearSun) + nearSun * 0.25 - 0.08, 0.0, 1.0);
  vec3 cc = mix(heart, under, lit);
  cc += vec3(1.0, 0.75, 0.5) * (1.0 - core) * nearSun * 0.25;
  // far off, the deck sinks into the haze over the range; right by the sun, the light burns through it
  float far = smoothstep(4.0, 14.0, z);
  return vec4(cc, dens * (1.0 - far * 0.85) * mix(0.25, 1.0, smoothstep(0.04, 0.24, sunD)));
}

// the skyline of a mountain range: creased where peaks meet the sky, finer rock in the detail
float crest(float x, float row, int octaves){
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) {
    if (i >= octaves) break;
    float n = nz(vec2(x, row + float(i) * 7.0));
    n = 1.0 - abs(2.0 * n - 1.0);
    v += a * n * (i < 2 ? n : 1.0);
    x = x * 2.07 + 13.1;
    a *= 0.48;
  }
  return v / 0.937;
}

// the far range: one great peak at the left of the view, and a saddle where the sun goes down
float farRange(float x, float W, vec2 sun, int octaves){
  float h = 0.43 + 0.2 * crest(x * 2.3 + 3.0, 11.0, octaves);
  float dx = x + 0.8 * W;
  float hero = max(0.0, 1.0 - abs(dx) / (dx < 0.0 ? 0.44 : 0.34));
  h += pow(hero, 1.25) * (0.24 + 0.1 * crest(x * 5.0 + 60.0, 29.0, octaves));
  return mix(h, sun.y - 0.014, exp(-pow((x - sun.x) * 4.0, 2.0)) * 0.84);
}
float midRange(float x, int octaves){ return 0.33 + 0.23 * crest(x * 2.9 + 20.0, 37.0, octaves); }
float nearRange(float x, int octaves){ return 0.22 + 0.19 * crest(x * 3.5 + 40.0, 53.0, octaves); }

// where on a mountainside to read the slope of the skyline above: the edges between
// sunlit and shadowed faces wander as they come down from the peaks
float under(float x, float below, float seed){
  return x + below * 0.55 + (nz(vec2(below * 24.0 + seed, 61.0)) - 0.5) * 0.05;
}
// how squarely a face looks at the sun, which sets on the right: 1 lit, 0 in shadow
float facing(float left, float right, float x, float below, float seed){
  float lit = fall(-0.22, 0.22, (right - left) / 0.03);
  return clamp(lit + (fbm3(vec2(x * 11.0 + seed, below * 11.0)) - 0.5) * 0.3, 0.0, 1.0);
}

// rock made of ridges cracked into finer ridges, each finer one strongest along the coarser crests
float ridged(vec2 q){
  float v = 0.0, a = 0.5, w = 1.0;
  for (int i = 0; i < 4; i++) {
    float n = 1.0 - abs(2.0 * nz(q) - 1.0);
    n *= n;
    v += a * n * w;
    w = clamp(n * 1.7, 0.0, 1.0);
    q = ROT * q * 2.1 + 3.7;
    a *= 0.5;
  }
  return v / 0.94;
}

// A mountainside as rock in relief, lit by the low sun on the right. f: x along the range and y up
// the view; below: how far under the crest; slope: of the crest above, so spurs and gullies fall away
// to either side of a peak. Returns x the sunlight on the rock, y how much it faces up (snow and trees hold there), z its
// height in the relief (the gullies are low and hold shadow).
vec3 rockface(vec2 f, float below, float slope, float seed, float scale){
  vec2 q = vec2((f.x + below * clamp(slope, -1.0, 1.0) * 0.25) * 12.0, (1.0 - f.y) * 4.2) * scale + seed;
  q += (vec2(nz(q * 0.27 + 3.1), nz(q * 0.27 + 17.7)) - 0.5) * 0.35;
  float h = ridged(q);
  float hx = ridged(q + vec2(0.04, 0.0));
  float hy = ridged(q + vec2(0.0, 0.04));
  vec2 g = vec2(hx - h, hy - h) / 0.04;
  vec3 n = normalize(vec3(-g.x * 0.62, g.y * 0.24, 1.0));
  return vec3(clamp(dot(n, vec3(0.82, 0.42, 0.38)), 0.0, 1.0), n.y, h);
}

// how much of the way from p to the sun runs through open air rather than behind the far range:
// where light breaks through the gaps between the peaks, it lies in shafts across the valley haze
float breaks(vec2 p, vec2 sun, float W, float jit){
  vec2 dir = p - sun;
  float len = length(dir);
  dir /= len + 1e-4;
  float open = 0.0;
  for (int i = 0; i < 8; i++) {
    vec2 at = sun + dir * min(len, 0.012 + 0.026 * (float(i) + jit));
    open += smoothstep(-0.006, 0.006, at.y - farRange(at.x, W, sun, 4));
  }
  return open / 8.0;
}

// mist lying thick in a valley and pouring along it: x how thick, y how brightly its billows catch the sun
vec2 sea(vec2 pc, float top, float speed, float seed){
  vec2 q = vec2(pc.x * 1.7 - uMist * speed, pc.y * 4.5 + seed);
  float m = fbm3(q);
  float lip = top + (m - 0.5) * 0.2;
  float thick = fall(lip - 0.12, lip, pc.y) * (0.72 + 0.28 * smoothstep(0.25, 0.62, m));
  float light = clamp((m - fbm3(q + vec2(0.3, 0.4))) * 4.0 + 0.5, 0.0, 1.0);
  return vec2(thick, light);
}

// firs standing on the slope below, in three rows, no two alike. Their branches droop in ragged
// tiers. Each sways to its own slow rhythm and leans away from a pointer moving close by.
// x: how much fir is here, y: the edge the low sun catches, z: how far back its row stands, 0 to 1
vec3 pines(vec2 p, float ground, float px, vec2 wind){
  vec3 res = vec3(0.0);
  for (int k = 0; k < 3; k++) {
    int L = 2 - k;                  // the back row first, the front row over it
    float fl = float(L);
    float n = L == 0 ? 34.0 : (L == 1 ? 57.0 : 92.0);
    float size = L == 0 ? 1.0 : (L == 1 ? 0.7 : 0.48);
    float foot = ground + fl * 0.012;
    float cx = p.x * n + fl * 0.37;
    float id = floor(cx);
    // the front row is nearest the lens and a touch out of focus
    float soft = px * (L == 0 ? 1.8 : 1.0);
    for (int j = -1; j <= 1; j++) {
      float at = id + float(j);
      vec4 r = cell(vec2(at, 101.0 + fl * 9.0));
      float tall = (0.028 + 0.06 * r.x * r.x) * size;
      float below = foot + tall - p.y;
      if (below < 0.0) continue;
      float x0 = (at + 0.5 + (r.y - 0.5) * 0.7 - fl * 0.37) / n;
      float up = clamp(1.0 - below / tall, 0.0, 1.0);
      float away = x0 - wind.x;
      float sway = sin(uTime * (0.5 + 0.35 * r.z) + at * 1.7) * 0.0022 * size
                 + sign(away) * uWind.z * 0.016 * size * exp(-abs(away) * 8.0) * exp(-abs(foot + tall * 0.5 - wind.y) * 5.0);
      float sdx = p.x - x0 - sway * up * up;
      float dx = abs(sdx);
      float rings = 5.0 + 4.0 * r.z;
      float shelfAt = fract(below / tall * rings);
      float tier = floor(below / tall * rings);
      float tiers = (0.6 + 0.4 * shelfAt) * (0.86 + 0.28 * cell(vec2(at * 7.0 + tier, 37.0 + fl)).r);
      float rag = 0.76 + 0.4 * nz(vec2(at * 5.3 + fl * 13.0, below / tall * 34.0));
      float halfW = below * (0.19 + 0.1 * r.w) * tiers * rag + 0.001;
      float inside = smoothstep(0.0, soft, halfW - dx);
      if (inside > 0.0) {
        float rim = smoothstep(px * 4.5, 0.0, halfW - dx) * step(0.0, sdx);
        float shelf = smoothstep(0.78, 1.0, shelfAt) * step(0.0, sdx + halfW * 0.3);
        res.y = mix(res.y, max(rim, shelf * 0.45) * (0.35 + 0.65 * up), inside);
        res.z = mix(res.z, fl * 0.5, inside);
        res.x = max(res.x, inside);
      }
    }
  }
  return res;
}

// a frightened bird veers away from where the pointer touched its flock
vec2 flee(vec2 pos, vec3 scare){
  vec2 away = pos - scare.xy;
  float d = length(away);
  return pos + away / (d + 0.05) * scare.z * 0.085 * exp(-d * 4.0);
}

// a bird far off: a small body and two curved wings that beat
float bird(vec2 q, float flap){
  float ax = abs(q.x);
  float wing = ax * flap - ax * ax * 0.85;
  float wings = fall(0.05, 0.14, abs(q.y - wing)) * fall(0.8, 1.0, ax);
  float body = fall(0.11, 0.22, length(q * vec2(1.0, 1.9)));
  return max(wings, body);
}

void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float asp = uRes.x / uRes.y;
  float k = clamp(1.1 / asp, 1.0, 1.7);         // a tall phone looks at a wider stretch of the range
  float W = 0.5 * asp * k;                      // half the width of the view
  vec2 ps = vec2(uv.x * asp, uv.y);             // the screen, in screen heights
  vec2 p = vec2((uv.x - 0.5) * asp * k, uv.y);  // the scene
  float t = uTime;
  float px = 1.5 / uRes.y;
  vec2 sun = vec2(uSun.x * W, uSun.y);
  float sunD = length(p - sun);
  float glow = exp(-sunD * 1.7);

  // Cloud and mist thin a little around a hovered card and take its colour. Nothing else
  // answers the pointer: the scenery holds still.
  vec2 cq = abs(ps - uCard.xy) - uCard.zw;
  float cardD = max(length(max(cq, 0.0)) + min(max(cq.x, cq.y), 0.0), 0.0);
  float clear = uCardTint.a * exp(-cardD * 9.0) * 0.3;
  vec2 pc = p;

  // ---- sky: gold where the sun goes down, ember red above it, rose, and a little evening blue at the top
  float s = clamp((p.y - 0.38) / 0.62, 0.0, 1.0);
  vec3 col = mix(vec3(1.0, 0.66, 0.38), vec3(0.98, 0.43, 0.36), smoothstep(0.0, 0.3, s));
  col = mix(col, vec3(0.78, 0.4, 0.56), smoothstep(0.2, 0.62, s));
  col = mix(col, vec3(0.42, 0.42, 0.74), smoothstep(0.52, 0.95, s));
  col = mix(col, vec3(0.5, 0.42, 0.7), smoothstep(0.5, 2.0, sunD) * 0.35);
  col += vec3(1.0, 0.46, 0.16) * exp(-sunD * 2.0) * 0.5;
  col += vec3(1.0, 0.82, 0.5) * exp(-sunD * 7.5) * 0.6;
  // soft shafts of light turning slowly around the sun
  vec2 sdir = (p - sun) / (sunD + 1e-4);
  float shafts = nz(sdir * 2.4 + vec2(t * 0.015, 3.0)) * 0.6 + nz(sdir * 5.2 + vec2(9.0, -t * 0.02)) * 0.4;
  col += vec3(1.0, 0.62, 0.32) * smoothstep(0.46, 0.88, shafts) * exp(-sunD * 1.5) * smoothstep(0.06, 0.3, sunD) * 0.26;

  // ---- cirrus: thin streaks of ice cloud very high up, combed out by the wind and lit from beneath
  float up = pc.y - 0.38;
  if (up > 0.0) {
    float d = 1.0 / (up + 0.07);
    vec2 q = vec2(pc.x * d * 0.75, d * 1.2) + vec2(t * 0.015, t * 0.055);
    q += (fbm3(q * 0.5 + 7.0) - 0.5) * 1.1;
    q.x *= 0.36;
    float n = fbm5(q);
    float dens = smoothstep(0.5, 0.76, n) * fall(4.0, 10.0, d) * (1.0 - clear) * (1.0 - 0.8 * exp(-sunD * 7.0));
    vec3 cc = mix(vec3(1.0, 0.6, 0.56), vec3(1.0, 0.82, 0.56), glow);
    cc = mix(cc, vec3(0.97, 0.74, 0.84), smoothstep(0.15, 0.6, up) * 0.7);
    col = mix(col, cc, dens * 0.55);
  }
  float breathe = 1.0 + 0.03 * sin(t * 0.45);
  float ang = atan(p.y - sun.y, p.x - sun.x);
  float shimmer = (nz(vec2(ang * 6.0, t * 0.6)) - 0.5) * 0.0025 + (nz(vec2(p.y * 160.0, t * 1.3)) - 0.5) * 0.0018;
  float discD = length((p - sun) * vec2(1.0, 1.06)) + shimmer;
  col = mix(col, vec3(1.0, 0.93, 0.8), fall(0.03 * breathe, 0.062 * breathe, discD) * 0.8);
  col = mix(col, vec3(1.0, 0.99, 0.94), fall(0.035, 0.039, discD));
  col += vec3(1.0, 0.8, 0.5) * exp(-sunD * 14.0) * 0.38;
  col += vec3(1.0, 0.9, 0.7) * exp(-sunD * 30.0) * 0.3;
  // a faint ring of light some way out from the sun, and a low flare lying along the horizon
  col += vec3(1.0, 0.72, 0.46) * exp(-pow((sunD - 0.19) * 10.0, 2.0)) * 0.06;
  col += vec3(1.0, 0.7, 0.42) * exp(-abs(p.y - sun.y) * 75.0) * exp(-abs(p.x - sun.x) * 1.5) * 0.2;

  // ---- the cloud deck overhead, lit from beneath by the sun going down
  vec4 clouds = deck(pc, sun, sunD, t, uLook.x);
  col = mix(col, clouds.rgb, clouds.a * (1.0 - clear));

  // ---- birds: a flock in a loose V, a smaller flock coming the other way, and one gliding alone.
  // Each keeps its own time, which runs ahead for a while after the pointer touches one of its birds.
  float fl = uFlight.x;
  float passA = fl / 19.0 + 0.2;
  float runA = fract(passA);
  vec2 leadA = vec2(runA * (asp + 0.5) - 0.25, 0.74 + 0.1 * cell(vec2(floor(passA), 3.0)).g + runA * 0.04);
  for (int b = 0; b < 7; b++) {
    float fb = float(b);
    float side = mod(fb, 2.0) * 2.0 - 1.0;
    float rank = floor((fb + 1.0) * 0.5);
    vec2 pos = flee(leadA + vec2(-rank * 0.05 + sin(fl * 0.5 + fb) * 0.006, side * rank * 0.028 + cos(fl * 0.6 + fb * 2.0) * 0.006), uScare[0]);
    float flap = 0.25 + 0.75 * sin(fl * 7.0 + fb * 1.9);
    col = mix(col, vec3(0.17, 0.09, 0.16), bird((ps - pos) / (0.021 + 0.004 * cell(vec2(fb, 5.0)).b), flap) * 0.92);
  }
  fl = uFlight.y;
  float passB = fl / 27.0 + 0.65;
  float runB = fract(passB);
  vec2 leadB = vec2(asp + 0.25 - runB * (asp + 0.5), 0.72 + 0.09 * cell(vec2(floor(passB), 9.0)).g);
  for (int b = 0; b < 5; b++) {
    float fb = float(b);
    vec2 pos = flee(leadB + vec2(fb * 0.034 + sin(fl * 0.4 + fb) * 0.004, sin(fb * 2.3) * 0.022 + sin(fl * 0.45 + fb) * 0.005), uScare[1]);
    float flap = 0.25 + 0.75 * sin(fl * 8.0 + fb * 2.6);
    col = mix(col, vec3(0.26, 0.15, 0.22), bird((ps - pos) / 0.013, flap) * 0.82);
  }
  fl = uFlight.z;
  float runC = fract(fl / 33.0 + 0.4);
  vec2 solo = flee(vec2(runC * (asp + 0.5) - 0.25, 0.84 + sin(runC * 9.0) * 0.04), uScare[2]);
  col = mix(col, vec3(0.15, 0.08, 0.15), bird((ps - solo) / 0.03, 0.55 + 0.45 * sin(fl * 2.2)) * 0.92);

  // ---- the land, from the slope underfoot back to the far range. Each layer shifts a little as
  // the eye drifts with the pointer, the nearest the most, so the valley opens in depth.
  vec2 pR = p + uLook * vec2(0.006, 0.002);
  vec2 pM = p + uLook * vec2(0.012, 0.003);
  vec2 pN = p + uLook * vec2(0.02, 0.005);
  vec2 pG = p + uLook * vec2(0.034, 0.008);
  float edge = abs(pG.x) / W;
  float covF = 0.0, covN = 0.0, covM = 0.0, covR = 0.0;
  float ground = 0.0, hN = 0.0, hM = 0.0, hR = 0.0;
  vec3 fir = vec3(0.0);
  if (pG.y < 0.44) {
    ground = 0.06 + 0.1 * nz(vec2(pG.x * 1.3 + 40.0, 91.0)) + 0.17 * smoothstep(0.4, 1.0, edge) * (0.75 + 0.25 * nz(vec2(pG.x * 3.0, 77.0)));
    fir = pines(pG, ground, px, uWind.xy + uLook * vec2(0.034, 0.008));
    covF = max(smoothstep(0.0, px, ground - pG.y), fir.x);
  }
  if (pN.y < 0.43 && covF < 1.0) {
    hN = nearRange(pN.x, 5);
    covN = smoothstep(0.0, px, hN - pN.y);
  }
  float nearer = max(covF, covN);
  if (pM.y < 0.58 && nearer < 1.0) {
    hM = midRange(pM.x, 5);
    covM = smoothstep(0.0, px, hM - pM.y);
  }
  nearer = max(nearer, covM);
  if (pR.y < 0.97 && nearer < 1.0) {
    hR = farRange(pR.x, W, sun, 5);
    covR = smoothstep(0.0, px, hR - pR.y);
  }

  if (covR > 0.0) {
    float below = hR - pR.y;
    float xs = under(pR.x, below, 7.0);
    float left = farRange(xs - 0.015, W, sun, 3);
    float right = farRange(xs + 0.015, W, sun, 3);
    float lit = facing(left, right, pR.x, below, 3.0);
    vec3 rf = rockface(pR, below, (right - left) / 0.03, 3.0, 1.0);
    float sunOn = smoothstep(0.12, 0.78, lit * 0.5 + (rf.x - 0.3) * 1.3);
    vec3 rock = mix(vec3(0.5, 0.36, 0.62), vec3(0.99, 0.66, 0.55), sunOn);
    // gullies hold shadow, and fine grit gives the stone a grain
    float grain = nz(vec2(pR.x * 230.0, pR.y * 170.0));
    rock *= 0.66 + 0.42 * smoothstep(0.05, 0.75, rf.z) + (grain - 0.5) * 0.1;
    rock += vec3(1.0, 0.62, 0.42) * smoothstep(0.55, 0.9, rf.z) * sunOn * 0.08;
    // snow on the heights: rose where the last light reaches it, blue in the shade. It fills the
    // gullies and lies on the ledges, and the ribs of rock between stand out of it
    float grit = nz(vec2(pR.x * 21.0, pR.y * 17.0));
    float streak = nz(vec2(pR.x * 70.0, pR.y * 9.0)) * 0.7 + nz(vec2(pR.x * 260.0, pR.y * 120.0)) * 0.3;
    float snow = smoothstep(0.585, 0.63, pR.y + (grit - 0.5) * 0.07) * (0.6 + 0.4 * lit);
    snow *= max(smoothstep(0.62, 0.5, rf.z + (streak - 0.5) * 0.42), smoothstep(0.4, 0.75, rf.y) * 0.55);
    rock = mix(rock, mix(vec3(0.66, 0.58, 0.86), vec3(1.0, 0.87, 0.78), sunOn), snow);
    // lower down, the range sinks into the haze of the valley
    rock = mix(rock, vec3(0.93, 0.68, 0.68), smoothstep(0.03, 0.32, below) * 0.55);
    rock += vec3(1.0, 0.55, 0.25) * exp(-sunD * 3.0) * 0.3;
    // the sun lights the very edge of the ridge
    rock += vec3(1.0, 0.74, 0.46) * fall(0.0, 0.011, below) * (0.3 + 0.7 * lit) * 0.34;
    col = mix(col, rock, covR);
  }
  if (nearer < 1.0 && p.y < 0.6) {
    vec2 m = sea(p + uLook * vec2(0.009, 0.0025), 0.5, 0.13, 3.0);
    vec3 mc = mix(vec3(0.9, 0.68, 0.76), mix(vec3(1.0, 0.82, 0.8), vec3(1.0, 0.88, 0.68), glow), m.y);
    col = mix(col, mc, m.x * 0.94 * (1.0 - clear));
  }
  nearer = max(covF, covN);
  if (covM > 0.0 && nearer < 1.0) {
    float below = hM - pM.y;
    float xs = under(pM.x, below, 17.0);
    float left = midRange(xs - 0.015, 2);
    float right = midRange(xs + 0.015, 2);
    float lit = facing(left, right, pM.x, below, 23.0);
    vec3 rf = rockface(pM, below, (right - left) / 0.03, 23.0, 1.35);
    float sunOn = smoothstep(0.1, 0.8, lit * 0.5 + (rf.x - 0.3) * 1.15);
    vec3 rock = mix(vec3(0.4, 0.26, 0.5), vec3(0.88, 0.5, 0.48), sunOn * 0.62);
    rock *= 0.72 + 0.36 * smoothstep(0.05, 0.75, rf.z);
    // firs, a little darker than the rock they stand on, thick on the gentler ground and toward the foot of the slope
    float crowns = nz(vec2(pM.x * 330.0, pM.y * 250.0 + below * 40.0));
    float wood = max(smoothstep(0.52, 0.74, crowns) * smoothstep(0.02, 0.1, below), smoothstep(-0.05, 0.3, rf.y) * smoothstep(0.04, 0.14, below) * 0.75);
    rock = mix(rock, rock * vec3(0.56, 0.54, 0.66) * (0.85 + 0.3 * crowns), wood * 0.6);
    rock += vec3(1.0, 0.66, 0.44) * smoothstep(0.72, 0.92, nz(vec2(pM.x * 300.0, pM.y * 230.0))) * sunOn * wood * 0.14;
    rock = mix(rock, vec3(0.76, 0.5, 0.62), smoothstep(0.03, 0.28, below) * 0.5);
    rock += vec3(1.0, 0.5, 0.25) * exp(-sunD * 3.4) * 0.22;
    rock += vec3(1.0, 0.66, 0.4) * fall(0.0, 0.009, below) * lit * 0.2;
    col = mix(col, rock, covM);
  }
  if (nearer < 1.0 && p.y < 0.5) {
    vec2 m = sea(p + uLook * vec2(0.016, 0.004), 0.41, 0.18, 11.0);
    vec3 mc = mix(vec3(0.78, 0.56, 0.72), mix(vec3(0.98, 0.76, 0.78), vec3(1.0, 0.82, 0.66), glow), m.y);
    col = mix(col, mc, m.x * 0.9 * (1.0 - clear));
  }
  if (covN > 0.0 && covF < 1.0) {
    float below = hN - pN.y;
    float xs = under(pN.x, below, 31.0);
    float left = nearRange(xs - 0.015, 2);
    float right = nearRange(xs + 0.015, 2);
    float lit = facing(left, right, pN.x, below, 41.0);
    vec3 rf = rockface(pN, below, (right - left) / 0.03, 41.0, 1.7);
    float sunOn = smoothstep(0.1, 0.8, lit * 0.45 + (rf.x - 0.3) * 1.05);
    vec3 rock = mix(vec3(0.27, 0.17, 0.38), vec3(0.68, 0.36, 0.42), sunOn * 0.45);
    rock *= 0.74 + 0.34 * smoothstep(0.05, 0.75, rf.z);
    float crowns = nz(vec2(pN.x * 250.0, pN.y * 190.0 + below * 34.0));
    float wood = max(smoothstep(0.5, 0.72, crowns) * smoothstep(0.015, 0.08, below), smoothstep(-0.05, 0.3, rf.y) * smoothstep(0.03, 0.12, below) * 0.8);
    rock = mix(rock, rock * vec3(0.55, 0.54, 0.68) * (0.85 + 0.3 * crowns), wood * 0.62);
    rock += vec3(1.0, 0.62, 0.42) * smoothstep(0.72, 0.92, nz(vec2(pN.x * 260.0, pN.y * 200.0))) * sunOn * wood * 0.12;
    rock += vec3(1.0, 0.64, 0.42) * fall(0.0, 0.008, below) * lit * 0.18;
    rock = mix(rock, vec3(0.52, 0.34, 0.52), smoothstep(0.03, 0.26, below) * 0.5);
    col = mix(col, rock, covN);
  }
  if (covF < 1.0 && p.y < 0.4) {
    vec2 m = sea(p + uLook * vec2(0.027, 0.007), 0.31, 0.25, 19.0);
    vec3 mc = mix(vec3(0.6, 0.43, 0.63), vec3(0.9, 0.66, 0.74), m.y);
    col = mix(col, mc, m.x * 0.84 * (1.0 - clear));
  }
  // the sun's glare lies over everything but the trees in front
  col += vec3(1.0, 0.45, 0.18) * exp(-sunD * 3.2) * 0.22;
  float falling = smoothstep(0.5, 0.86, shafts) * exp(-sunD * 1.4) * smoothstep(0.1, 0.4, sunD) * smoothstep(0.62, 0.3, p.y);
  col += vec3(1.0, 0.68, 0.36) * falling * 0.17;
  // light breaking between the peaks lies in long shafts across the valley air; the haze in them
  // drifts, so they brighten and fade a little as it passes
  if (p.y < sun.y + 0.02 && sunD < 1.6) {
    vec2 sunR = sun + uLook * vec2(0.006, 0.002);
    float open = breaks(pR, sunR, W, 0.5 + (cell(floor(gl_FragCoord.xy)).b - 0.5) * 0.3);
    // the beams themselves: broad and narrow, slowly changing as the haze in them drifts
    float beams = smoothstep(0.42, 0.8, nz(vec2(ang * 16.0 + t * 0.012, 2.0))) * 0.75
                + smoothstep(0.5, 0.86, nz(vec2(ang * 43.0 - t * 0.02, 5.0))) * 0.5;
    float shaft = smoothstep(0.04, 0.42, open) * (0.2 + beams) * exp(-sunD * 1.2) * smoothstep(sun.y + 0.03, sun.y - 0.05, p.y);
    col += vec3(1.0, 0.72, 0.45) * shaft * (1.0 - covF * 0.75) * 0.5;
  }
  if (covF > 0.0) {
    vec3 wood = mix(vec3(0.21, 0.12, 0.27), vec3(0.11, 0.07, 0.17), smoothstep(-0.05, 0.25, ground - pG.y));
    // the rows further back stand in the haze of the valley
    wood = mix(wood, vec3(0.5, 0.36, 0.56), fir.z * 0.42);
    // needles in clumps
    float needles = nz(vec2(pG.x * 420.0, pG.y * 300.0)) * 0.6 + nz(vec2(pG.x * 900.0, pG.y * 650.0)) * 0.4;
    wood *= 0.8 + 0.4 * needles;
    // the edges and shelves that face the low sun catch its light
    wood += vec3(1.0, 0.6, 0.4) * fir.y * (0.35 + 0.65 * exp(-sunD * 1.1)) * 0.42;
    wood += vec3(0.5, 0.2, 0.1) * exp(-sunD * 3.0) * 0.2;
    col = mix(col, wood, covF);
    // mist lying among the trees, thickest around the feet of the rows further back
    vec2 fq = vec2(pG.x * 2.6 - uMist * 0.3, (pG.y - ground) * 14.0);
    float fm = fbm3(fq + vec2(0.0, 3.0));
    float among = smoothstep(0.42, 0.75, fm) * fall(0.0, 0.07, abs(pG.y - ground - 0.035 - (fm - 0.5) * 0.03)) * fir.z;
    col = mix(col, mix(vec3(0.62, 0.46, 0.64), vec3(0.95, 0.7, 0.72), exp(-sunD * 1.2)), among * 0.5 * covF * (1.0 - clear));
  }

  // ---- streamers of mist drifting through the mountain air, never up into the open sky
  if (pc.y > 0.1 && pc.y < 0.56) {
    vec2 wq = vec2(pM.x * 0.9 - uMist * 0.2, pM.y * 3.4 - t * 0.004);
    float wn = fbm5(wq + (fbm3(wq * 0.55 + 5.0) - 0.5) * 1.6);
    float wisp = smoothstep(0.5, 0.82, wn) * (1.0 - clear) * smoothstep(0.1, 0.26, pc.y) * fall(0.42, 0.56, pc.y);
    col = mix(col, mix(vec3(1.0, 0.86, 0.84), vec3(1.0, 0.9, 0.72), glow), wisp * 0.62);
  }

  // ---- a hovered card colours the mist that curls around it
  if (uCardTint.a > 0.001) {
    float curl = 0.45 + 0.55 * fbm3(vec2(ps.x * 5.0 - t * 0.32, ps.y * 5.0 + t * 0.1));
    col = mix(col, mix(uCardTint.rgb, vec3(1.0), 0.2), uCardTint.a * exp(-cardD * 12.0) * curl * 0.55);
  }

  // ---- the lens: faint ghosts of the sun strung along the line through the middle of the view,
  // and the corners a shade darker, as a camera sees it
  vec2 sunS = vec2(0.5 + sun.x / (2.0 * W), sun.y);
  vec2 axis = vec2(0.5) - sunS;
  for (int g = 0; g < 3; g++) {
    float fg = float(g);
    float at = g == 0 ? 0.55 : (g == 1 ? 1.25 : 1.7);
    float rad = g == 0 ? 0.05 : (g == 1 ? 0.085 : 0.03);
    vec2 gc = sunS + axis * at;
    float gd = length((uv - gc) * vec2(asp, 1.0));
    float ring = fall(rad * 0.7, rad, gd) * (0.6 + 0.4 * smoothstep(0.0, rad, gd));
    col += mix(vec3(1.0, 0.62, 0.4), vec3(0.75, 0.6, 1.0), fg * 0.5) * ring * 0.045;
  }
  col *= 1.0 - 0.13 * pow(clamp(length((uv - 0.5) * vec2(1.0, 0.9)) * 1.35, 0.0, 1.0), 2.6);

  // the very top of the sky pales a little, so the name stays easy to read
  col = mix(col, vec3(1.0, 0.95, 0.93), uHaze * smoothstep(0.6, 1.0, uv.y));

  // a little grain, so flat colour never bands
  col += (cell(floor(gl_FragCoord.xy)).a - 0.5) * 0.022;
  gl_FragColor = vec4(col, 1.0);
}
`;

/**
 * Dark theme: fine twigs grow in from the edges, thick at the sides of the
 * screen and faint behind the content, each ending in a dense tuft like the
 * hair of a root, then sit still. Touch one with the pointer and fire runs
 * along it from that spot, in small flickering strips that throw off embers,
 * out to the tips and back toward the stem, once.
 */
function useBranches(baseRef: RefObject<HTMLCanvasElement | null>, glowRef: RefObject<HTMLCanvasElement | null>) {
  useEffect(() => {
    const base = baseRef.current;
    const glow = glowRef.current;
    const bctx = base?.getContext("2d");
    const gctx = glow?.getContext("2d");
    if (!base || !glow || !bctx || !gctx) return;

    type Tree = { n: number; pending: number; tries: number; tuft: number; inner: boolean; replant: () => void };
    type Spark = { heads: number[]; up: number; from: number; gone: number; reach: number };
    type Ember = { x: number; y: number; vx: number; vy: number; life: number; span: number };

    const root = document.documentElement;
    const CELL = 80;
    const MAX = 56000;
    const TREE_MAX = 3000;
    const R15 = Math.PI / 12;
    // hair-thin lines: the stems a little firmer than the tufts they end in
    const STEM = { width: 0.62, edge: "rgba(255, 255, 255, 0.2)", middle: "rgba(255, 255, 255, 0.085)" };
    const TUFT = { width: 0.45, edge: "rgba(255, 255, 255, 0.17)", middle: "rgba(255, 255, 255, 0.07)" };
    // the bushes behind the cards: all but invisible until fire runs through them
    const INNER = "rgba(255, 255, 255, 0.045)";

    let w = 0;
    let h = 0;
    let cols = 1;
    let count = 0;
    // the twigs at the edges keep the budget they always had; the bushes behind the cards get their own
    let innerCount = 0;
    const EDGE_MAX = 40000;
    const INNER_MAX = 16000;
    // every twig, and how the twigs join up: that is what lets fire follow the wood
    const segs = new Float32Array(MAX * 4);
    const parent = new Int32Array(MAX);
    const kidA = new Int32Array(MAX);
    const kidB = new Int32Array(MAX);
    const depth = new Int32Array(MAX);
    const heat = new Float32Array(MAX);
    const lit = new Uint8Array(MAX);
    let hot: number[] = [];
    let sparks: Spark[] = [];
    let embers: Ember[] = [];
    let buckets = new Map<number, number[]>();
    let steps: Array<() => void> = [];
    let raf = 0;
    let lastGrow = 0;
    let lastFrame = 0;
    let grownFor = "";
    let stepDebt = 0;
    let growDebt = 0;
    let drawn = false;
    let ink = "";
    let pen = 0;
    // the theme switch hangs here: nothing grows over it
    const lamp = { x: -1e4, y: -1e4, r: 0 };

    const nearLamp = (x: number, y: number) => {
      const dx = x - lamp.x;
      return (y < lamp.y ? Math.abs(dx) : Math.hypot(dx, y - lamp.y)) < lamp.r;
    };
    // the middle of the page, where the content sits: twigs thin out and fade here
    const inMiddle = (x: number, y: number) => {
      const dx = (x - w * 0.5) / (w * 0.37);
      const dy = (y - h * 0.56) / (h * 0.43);
      return dx * dx + dy * dy < 1;
    };

    const step = (x: number, y: number, rad: number, tree: Tree, from: number) => {
      tree.pending -= 1;
      const age = from < 0 ? 0 : depth[from] + 1;
      // far enough from its stem, a twig breaks into a tuft: shorter, finer and much busier
      const tuft = age > tree.tuft;
      const len = Math.random() * (tuft ? 3.6 : 6);
      const nx = x + len * Math.cos(rad);
      const ny = y + len * Math.sin(rad);
      if (count < MAX && (tree.inner ? innerCount < INNER_MAX : count - innerCount < EDGE_MAX) && !nearLamp(nx, ny)) {
        tree.n += 1;
        if (tree.inner) innerCount += 1;
        const mx = (x + nx) / 2;
        const my = (y + ny) / 2;
        const middle = inMiddle(mx, my);
        const kind = tuft ? TUFT : STEM;
        const want = tree.inner ? INNER : middle ? kind.middle : kind.edge;
        if (want !== ink) {
          ink = want;
          bctx.strokeStyle = want;
        }
        if (kind.width !== pen) {
          pen = kind.width;
          bctx.lineWidth = pen;
        }
        bctx.beginPath();
        bctx.moveTo(x, y);
        bctx.lineTo(nx, ny);
        bctx.stroke();
        const id = count++;
        segs[id * 4] = x;
        segs[id * 4 + 1] = y;
        segs[id * 4 + 2] = nx;
        segs[id * 4 + 3] = ny;
        parent[id] = from;
        kidA[id] = -1;
        kidB[id] = -1;
        depth[id] = age;
        if (from >= 0) {
          if (kidA[from] < 0) kidA[from] = id;
          else kidB[from] = id;
        }
        if (mx >= 0 && my >= 0 && mx < w && my < h) {
          const key = Math.floor(my / CELL) * cols + Math.floor(mx / CELL);
          let bucket = buckets.get(key);
          if (!bucket) buckets.set(key, (bucket = []));
          bucket.push(id);
        }
        if (nx > -100 && nx < w + 100 && ny > -100 && ny < h + 100) {
          // young trees branch freely; a tuft branches hard for a short way and then gives out;
          // behind the content, and once a tree is large, growth thins
          const rate =
            tree.inner ? (tree.n > 1000 ? 0.1 : 0.6)
            : tree.n <= 30 ? 0.8
            : tree.n > TREE_MAX ? 0.3
            : age > tree.tuft + 18 ? 0.2
            : tuft ? 0.56
            : middle ? 0.45
            : 0.515;
          const spread = tuft ? R15 * 1.5 : R15;
          for (const side of [1, -1]) {
            if (Math.random() >= rate) continue;
            const next = rad + side * Math.random() * spread;
            tree.pending += 1;
            steps.push(() => step(nx, ny, next, tree, id));
          }
        }
      }
      // a tree that withers young is planted again, so its corner is never left bare
      if (tree.pending === 0 && tree.n < 260 && tree.tries < 7 && count < MAX) {
        tree.tries += 1;
        tree.replant();
      }
    };

    const plant = (sx: () => number, sy: () => number, dir: () => number, inner = false) => {
      const tree: Tree = { n: 0, pending: 0, tries: 0, tuft: 0, inner, replant: () => {} };
      tree.replant = () => {
        tree.n = 0;
        tree.tuft = 46 + Math.random() * 34;
        tree.pending += 1;
        steps.push(() => step(sx(), sy(), dir(), tree, -1));
      };
      tree.replant();
    };

    const advance = () => {
      const prev = steps;
      steps = [];
      for (const fn of prev) {
        if (Math.random() < 0.5) steps.push(fn);
        else fn();
      }
    };

    const start = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      cols = Math.ceil(w / CELL) + 1;
      for (const canvas of [base, glow]) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      gctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      bctx.clearRect(0, 0, w, h);
      ink = "";
      pen = 0;
      count = 0;
      innerCount = 0;
      hot = [];
      sparks = [];
      embers = [];
      heat.fill(0);
      lit.fill(0);
      buckets = new Map();
      steps = [];

      const lampBox = document.querySelector(".bulb-toggle")?.getBoundingClientRect();
      if (lampBox && lampBox.width > 0) {
        lamp.x = lampBox.left + lampBox.width / 2;
        lamp.y = lampBox.top + lampBox.height / 2;
        lamp.r = Math.max(lampBox.width, lampBox.height) / 2 + 95;
      } else {
        lamp.x = -1e4;
        lamp.y = -1e4;
        lamp.r = 0;
      }

      const at = (v: number) => () => v;
      const between = (a: number, b: number) => () => a + Math.random() * (b - a);
      const turn = between(0, Math.PI * 2);
      const down = between(Math.PI / 2 - 0.35, Math.PI / 2 + 0.35);
      const up = between(-Math.PI / 2 - 0.35, -Math.PI / 2 + 0.35);
      const right = between(-0.35, 0.35);
      const left = between(Math.PI - 0.35, Math.PI + 0.35);
      if (w >= 640) {
        // thick down the left side and the right, nothing near the lamp, little behind the cards
        plant(at(-5), between(h * 0.06, h * 0.22), right);
        plant(at(-5), between(h * 0.28, h * 0.44), right);
        plant(at(-5), between(h * 0.5, h * 0.66), right);
        plant(at(-5), between(h * 0.72, h * 0.94), right);
        plant(between(w * 0.02, w * 0.1), at(-5), down);
        plant(between(w * 0.12, w * 0.2), at(-5), down);
        plant(between(w * 0.02, w * 0.12), at(h + 5), up);
        plant(between(w * 0.14, w * 0.26), at(h + 5), up);
        plant(at(w + 5), between(h * 0.36, h * 0.54), left);
        plant(at(w + 5), between(h * 0.6, h * 0.78), left);
        plant(at(w + 5), between(h * 0.82, h * 0.96), left);
        plant(between(w * 0.88, w * 0.98), at(h + 5), up);
        plant(between(w * 0.74, w * 0.86), at(h + 5), up);
        plant(between(w * 0.24, w * 0.38), at(-5), down);
        plant(between(w * 0.56, w * 0.7), at(-5), down);
        plant(between(w * 0.4, w * 0.6), at(h + 5), up);
        plant(between(w * 0.22, w * 0.3), at(h * 0.2), turn);
        // behind the cards, a loose grid of faint bushes for the fire to run along when one is hovered
        for (let i = 0; i < 6; i++) {
          for (let j = 0; j < 3; j++) {
            plant(between(w * (0.2 + i * 0.1), w * (0.28 + i * 0.1)), between(h * (0.3 + j * 0.2), h * (0.42 + j * 0.2)), turn, true);
          }
        }
      } else {
        plant(between(w * 0.05, w * 0.5), at(-5), down);
        plant(at(-5), between(h * 0.3, h * 0.7), right);
        plant(at(w + 5), between(h * 0.45, h * 0.85), left);
        plant(between(w * 0.1, w * 0.9), at(h + 5), up);
        plant(between(w * 0.1, w * 0.9), at(h + 5), up);
      }
      grownFor = w + "x" + h;
    };

    const nearest = (x: number, y: number, reach: number) => {
      let best = -1;
      let bestD = reach * reach;
      const c0 = Math.max(0, Math.floor((x - reach) / CELL));
      const c1 = Math.min(cols - 1, Math.floor((x + reach) / CELL));
      const r0 = Math.max(0, Math.floor((y - reach) / CELL));
      const r1 = Math.floor((y + reach) / CELL);
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const bucket = buckets.get(r * cols + c);
          if (!bucket) continue;
          for (const id of bucket) {
            const i = id * 4;
            const dx = (segs[i] + segs[i + 2]) / 2 - x;
            const dy = (segs[i + 1] + segs[i + 3]) / 2 - y;
            const d = dx * dx + dy * dy;
            if (d < bestD) {
              bestD = d;
              best = id;
            }
          }
        }
      }
      return best;
    };

    const ignite = (id: number, v: number) => {
      if (v > heat[id]) heat[id] = v;
      if (!lit[id]) {
        lit[id] = 1;
        hot.push(id);
      }
    };

    /** The burning front throws off an ember now and then: a tiny streak that jitters, rises and dies. */
    const shed = (id: number) => {
      if (embers.length > 150 || Math.random() > 0.17) return;
      const i = id * 4;
      const dx = segs[i + 2] - segs[i];
      const dy = segs[i + 3] - segs[i + 1];
      const len = Math.hypot(dx, dy) || 1;
      const side = Math.random() < 0.5 ? 1 : -1;
      const speed = 40 + Math.random() * 120;
      const span = 0.22 + Math.random() * 0.45;
      embers.push({
        x: segs[i + 2],
        y: segs[i + 3],
        vx: ((-dy / len) * side * 0.85 + (dx / len) * 0.4) * speed,
        vy: ((dx / len) * side * 0.85 + (dy / len) * 0.4) * speed - 25,
        life: span,
        span,
      });
    };

    /** Start a fire at the twig nearest this point, if the pointer is actually touching one. */
    const strike = (x: number, y: number, touch: number, reach: number) => {
      const id = nearest(x, y, touch);
      if (id < 0) return false;
      sparks.push({ heads: [id], up: parent[id], from: id, gone: 0, reach });
      if (sparks.length > 20) sparks.shift();
      return true;
    };

    let hovered: Element | null = null;
    let hoverAmt = 0;
    let lastBlaze = 0;
    let hoverBox = { left: 0, top: 0, right: 0, bottom: 0 };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!root.classList.contains("dark")) return;
      let dt = Math.min((now - lastFrame) / 1000, 0.05);
      lastFrame = now;
      // while developing, the fire can be slowed right down so a single frame of it can be studied
      if (process.env.NODE_ENV !== "production") dt *= (window as unknown as { __sceneSlow?: number }).__sceneSlow ?? 1;
      if (grownFor !== window.innerWidth + "x" + window.innerHeight && now - lastGrow > 400) {
        lastGrow = now;
        start();
      }
      // growth keeps the same pace whatever the screen's refresh rate
      if (steps.length) {
        growDebt += dt / 0.011;
        let turns = Math.min(Math.floor(growDebt), 6);
        growDebt -= Math.floor(growDebt);
        if (process.env.NODE_ENV !== "production" && (window as unknown as { __sceneFast?: boolean }).__sceneFast) turns = 5000;
        for (; turns > 0 && steps.length; turns--) advance();
      }

      const card = document.querySelector(".tile:hover");
      if (card !== hovered) {
        hovered = card;
        lastBlaze = 0;
      }
      if (hovered) hoverBox = hovered.getBoundingClientRect();
      hoverAmt += ((hovered ? 1 : 0) - hoverAmt) * Math.min(1, dt * 7);
      // while a card is hovered, fire keeps catching in the twigs behind it
      if (hovered && now - lastBlaze > 450) {
        lastBlaze = now;
        const bw = hoverBox.right - hoverBox.left;
        const bh = hoverBox.bottom - hoverBox.top;
        for (let k = 0; k < 4; k++) {
          strike(hoverBox.left + (0.08 + 0.84 * Math.random()) * bw, hoverBox.top + (0.1 + 0.8 * Math.random()) * bh, 90, 190);
        }
      }

      if (!sparks.length && !hot.length && !embers.length && hoverAmt < 0.01) {
        if (drawn) gctx.clearRect(0, 0, w, h);
        drawn = false;
        return;
      }
      drawn = true;
      gctx.clearRect(0, 0, w, h);
      gctx.lineCap = "round";

      // each fire moves on a few twigs, out toward the tips and back toward the root
      stepDebt += dt * 105;
      let run = Math.min(Math.floor(stepDebt), 14);
      stepDebt -= Math.floor(stepDebt);
      for (; run > 0; run--) {
        for (const s of sparks) {
          const v = 1 - s.gone / s.reach;
          if (v <= 0.05) {
            s.heads = [];
            s.up = -1;
            continue;
          }
          const next: number[] = [];
          for (const id of s.heads) {
            ignite(id, v);
            if (v > 0.25) shed(id);
            if (kidA[id] >= 0) next.push(kidA[id]);
            if (kidB[id] >= 0) next.push(kidB[id]);
          }
          if (s.up >= 0) {
            ignite(s.up, v * 0.85);
            // now and then it spills into a side branch on the way
            const other = kidA[s.up] === s.from ? kidB[s.up] : kidA[s.up];
            if (other >= 0 && Math.random() < 0.3) next.push(other);
            s.from = s.up;
            s.up = parent[s.up];
          }
          if (next.length > 9) next.length = 9;
          s.heads = next;
          s.gone += 1;
        }
      }
      sparks = sparks.filter((s) => s.heads.length > 0 || s.up >= 0);

      gctx.globalCompositeOperation = "lighter";

      // White-hot where the fire is now, then yellow, orange and red behind it. Behind the
      // front only some strips show at any moment, and which ones changes many times a
      // second: that is what makes it dance instead of glow.
      if (hot.length) {
        const cool = Math.pow(0.5, dt / 0.28);
        const beat = Math.floor(now / 70);
        const tiers = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
        const keep: number[] = [];
        for (const id of hot) {
          const v = heat[id];
          const dance = (Math.imul((depth[id] >> 1) * 31 + (id >> 3) + beat * 7919, 0x9e3779b1) >>> 24) / 255;
          if (v > 0.78 || dance > 0.45) {
            const tier = tiers[v > 0.62 ? 0 : v > 0.36 ? 1 : v > 0.18 ? 2 : 3];
            const i = id * 4;
            tier.moveTo(segs[i], segs[i + 1]);
            tier.lineTo(segs[i + 2], segs[i + 3]);
          }
          const left = v * cool;
          if (left < 0.06) {
            heat[id] = 0;
            lit[id] = 0;
          } else {
            heat[id] = left;
            keep.push(id);
          }
        }
        hot = keep;
        gctx.lineWidth = 5;
        gctx.strokeStyle = "rgba(255, 84, 8, 0.11)";
        gctx.stroke(tiers[0]);
        gctx.stroke(tiers[1]);
        gctx.lineWidth = 1;
        gctx.strokeStyle = "rgba(226, 44, 4, 0.7)";
        gctx.stroke(tiers[3]);
        gctx.lineWidth = 1.15;
        gctx.strokeStyle = "rgba(255, 110, 0, 0.88)";
        gctx.stroke(tiers[2]);
        gctx.lineWidth = 1.35;
        gctx.strokeStyle = "rgba(255, 196, 26, 0.97)";
        gctx.stroke(tiers[1]);
        gctx.lineWidth = 1.6;
        gctx.strokeStyle = "rgba(255, 248, 208, 1)";
        gctx.stroke(tiers[0]);
      }

      // embers: yellow when they leave the wood, orange, then red as they die
      if (embers.length) {
        const paths = [new Path2D(), new Path2D(), new Path2D()];
        for (const e of embers) {
          e.life -= dt;
          e.vx += (Math.random() - 0.5) * 1000 * dt;
          e.vy += (Math.random() - 0.5) * 1000 * dt - 70 * dt;
          e.vx *= 1 - 2.4 * dt;
          e.vy *= 1 - 2.4 * dt;
          e.x += e.vx * dt;
          e.y += e.vy * dt;
          const k = e.life / e.span;
          const path = paths[k > 0.6 ? 0 : k > 0.3 ? 1 : 2];
          path.moveTo(e.x, e.y);
          path.lineTo(e.x - e.vx * 0.03, e.y - e.vy * 0.03);
        }
        embers = embers.filter((e) => e.life > 0);
        gctx.lineWidth = 1.3;
        gctx.strokeStyle = "rgba(255, 232, 150, 0.95)";
        gctx.stroke(paths[0]);
        gctx.lineWidth = 1.15;
        gctx.strokeStyle = "rgba(255, 128, 10, 0.85)";
        gctx.stroke(paths[1]);
        gctx.lineWidth = 1;
        gctx.strokeStyle = "rgba(226, 40, 4, 0.6)";
        gctx.stroke(paths[2]);
      }
      gctx.globalCompositeOperation = "source-over";
    };

    let lastX = -1e4;
    let lastY = -1e4;
    let lastStrike = 0;
    const onMove = (e: PointerEvent) => {
      if (!root.classList.contains("dark")) return;
      const now = performance.now();
      const moved = Math.hypot(e.clientX - lastX, e.clientY - lastY);
      if (moved < 12 || now - lastStrike < 60) return;
      // look along the path the pointer just took, so a fast sweep still touches what it crossed
      const hops = moved > 400 ? 1 : Math.min(6, Math.ceil(moved / 28));
      let fired = 0;
      for (let k = 1; k <= hops && fired < 2; k++) {
        const f = k / hops;
        if (strike(lastX + (e.clientX - lastX) * f, lastY + (e.clientY - lastY) * f, 15, 240)) fired++;
      }
      lastX = e.clientX;
      lastY = e.clientY;
      if (fired) lastStrike = now;
    };
    // a click or tap reaches further and sends the fire further
    const onDown = (e: PointerEvent) => {
      if (!root.classList.contains("dark")) return;
      lastX = e.clientX;
      lastY = e.clientY;
      if (strike(e.clientX, e.clientY, 70, 420)) lastStrike = performance.now();
    };
    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) raf = requestAnimationFrame(frame);
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    if (process.env.NODE_ENV !== "production") (window as unknown as { __twigs?: () => number[] }).__twigs = () => [count, innerCount];
    document.addEventListener("visibilitychange", onVisibility);
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [baseRef, glowRef]);
}

/** Where the sun sets in the light theme: x as a share of the way from the middle to the right edge, y up from the bottom. */
const SUN = { x: 0.8, y: 0.53 };

export function SceneCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const branchRef = useRef<HTMLCanvasElement>(null);
  const glowRef = useRef<HTMLCanvasElement>(null);

  useBranches(branchRef, glowRef);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
    if (!gl) return;

    const root = document.documentElement;

    const compile = (type: number, src: string) => {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      if (process.env.NODE_ENV !== "production" && !gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.warn(gl.getShaderInfoLog(shader));
      }
      return shader;
    };
    const vert = compile(gl.VERTEX_SHADER, VERT);
    const build = (frag: string) => {
      const program = gl.createProgram()!;
      gl.attachShader(program, vert);
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, frag));
      gl.bindAttribLocation(program, 0, "p");
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
      const at = (name: string) => gl.getUniformLocation(program, name);
      return {
        program,
        uRes: at("uRes"),
        uTime: at("uTime"),
        uMouse: at("uMouse"),
        uScroll: at("uScroll"),
        uShoot: at("uShoot"),
        uNoise: at("uNoise"),
        uCard: at("uCard"),
        uCardTint: at("uCardTint"),
        uSun: at("uSun"),
        uHaze: at("uHaze"),
        uFlight: at("uFlight"),
        uMist: at("uMist"),
        uScare: at("uScare"),
        uWind: at("uWind"),
        uLook: at("uLook"),
      };
    };
    const dark = build(NEBULA);
    const light = build(SKYLINE);
    if (!dark || !light) {
      // a graphics chip that cannot run the scene gets the page's plain background instead
      canvas.style.display = "none";
      return;
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // The scenery is built from noise. It is made here once, from a fixed seed, so the
    // mountains are the same on every visit and nothing is fetched from anywhere.
    const grain = new Uint8Array(256 * 256 * 4);
    let seed = 20261220;
    for (let i = 0; i < grain.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      grain[i] = seed >>> 24;
    }
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, grain);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    let time = 0;
    let isDark = root.classList.contains("dark");
    let quality = 1;
    const resize = () => {
      const w = Math.max(window.innerWidth, 1);
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      // the night sky is cheap; the mountains are drawn as sharp as the screen unless the machine struggles
      const scale = isDark ? Math.min(1, 1600 / w) : Math.min(dpr, 2560 / w) * quality;
      canvas.width = Math.max(2, Math.round(window.innerWidth * scale));
      canvas.height = Math.max(2, Math.round(window.innerHeight * scale));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    const mouse = { x: 0.5, y: 0.5 };
    const setTarget = (x: number, y: number) => {
      const unit = Math.max(window.innerHeight, 1);
      mouse.x = x / Math.max(window.innerWidth, 1);
      mouse.y = 1 - y / unit;
      pointer.x = x / unit;
      pointer.y = mouse.y;
      pointer.here = true;
      const now = performance.now();
      const asp = window.innerWidth / unit;
      const k = Math.min(1.7, Math.max(1, 1.1 / asp));
      wind.x = (mouse.x - 0.5) * asp * k;
      wind.y = mouse.y;
      if (wind.lastT) wind.push = Math.max(wind.push, Math.min(1, Math.abs(x - wind.lastX) / Math.max(1, now - wind.lastT) / 1.4));
      wind.lastX = x;
      wind.lastT = now;
    };
    // Three flocks cross the sky slowly, each to its own clock. A flock takes fright only when
    // the pointer actually touches one of its birds: it gathers speed, opens out around the
    // touch, then settles again. Nothing else in the scene answers the pointer.
    const flight = [0, 0, 0];
    const fright = [0, 0, 0];
    const alarm = [0, 0, 0];
    const scare = new Float32Array(9);
    const pointer = { x: 0, y: 0, here: false };
    // how hard the pointer's movement blows on the firs near it
    const wind = { x: 0, y: 0, push: 0, amt: 0, lastX: 0, lastT: 0 };
    // where the eye has drifted with the pointer: the nearer layers of the valley shift further
    const look = { x: 0, y: 0 };
    // The mist drifts along the valleys to its own clock. While the pointer rests in the mountain
    // air the clock runs ahead, so the mist streams past faster: it never parts, thins or swells.
    const mist = { clock: 0, rush: 0 };
    const driftMist = (step: number) => {
      const inMist = pointer.here && pointer.y > 0.04 && pointer.y < 0.6;
      mist.rush += ((inMist ? 1 : 0) - mist.rush) * (1 - Math.exp(-step * (inMist ? 2.6 : 1.1)));
      mist.clock += step * 0.5 * (1 + 3.4 * mist.rush);
    };
    const random = (x: number, y: number, channel: number) => grain[((y & 255) * 256 + (x & 255)) * 4 + channel] / 255;
    const part = (v: number) => v - Math.floor(v);
    const flyBirds = (step: number) => {
      const asp = window.innerWidth / Math.max(window.innerHeight, 1);
      // every bird where the shader draws it: x, y, and how near counts as a touch
      const passA = flight[0] / 19 + 0.2;
      const ax = part(passA) * (asp + 0.5) - 0.25;
      const ay = 0.74 + 0.1 * random(Math.floor(passA), 3, 1) + part(passA) * 0.04;
      const passB = flight[1] / 27 + 0.65;
      const bx = asp + 0.25 - part(passB) * (asp + 0.5);
      const by = 0.72 + 0.09 * random(Math.floor(passB), 9, 1);
      const runC = part(flight[2] / 33 + 0.4);
      const flocks = [
        Array.from({ length: 7 }, (_, b) => {
          const rank = Math.floor((b + 1) / 2);
          return [ax - rank * 0.05, ay + ((b % 2) * 2 - 1) * rank * 0.028, 0.04];
        }),
        Array.from({ length: 5 }, (_, b) => [bx + b * 0.034, by + Math.sin(b * 2.3) * 0.022, 0.03]),
        [[runC * (asp + 0.5) - 0.25, 0.84 + Math.sin(runC * 9) * 0.04, 0.05]],
      ];
      // while developing, the flocks can be read from outside so the touch can be tested
      if (process.env.NODE_ENV !== "production") (window as unknown as { __sceneBirds?: unknown }).__sceneBirds = { flocks, fright, mist, quality };
      flocks.forEach((birds, i) => {
        if (pointer.here && birds.some(([x, y, r]) => Math.hypot(pointer.x - x, pointer.y - y) < r)) {
          if (fright[i] < 0.2) {
            scare[i * 3] = pointer.x;
            scare[i * 3 + 1] = pointer.y;
          }
          alarm[i] = 1.2;
        }
        alarm[i] = Math.max(0, alarm[i] - step);
        const want = alarm[i] > 0 ? 1 : 0;
        fright[i] += (want - fright[i]) * (1 - Math.exp(-step * (want ? 3 : 1)));
        scare[i * 3 + 2] = fright[i];
        flight[i] += step * 0.75 * (1 + 2.2 * fright[i]);
      });
    };
    const onPointer = (e: PointerEvent) => setTarget(e.clientX, e.clientY);
    const shoot = { x: 0, y: 0, at: -100 };
    const onDown = (e: PointerEvent) => {
      shoot.x = e.clientX / window.innerWidth;
      shoot.y = 1 - e.clientY / window.innerHeight;
      shoot.at = time;
      setTarget(e.clientX, e.clientY);
    };
    const onTouch = (e: TouchEvent) => e.touches[0] && setTarget(e.touches[0].clientX, e.touches[0].clientY);
    const onGone = () => (pointer.here = false);
    const onUp = (e: PointerEvent) => e.pointerType !== "mouse" && onGone();

    // the hovered card, so the mist can thin around it and take its colour
    const cardBox = { x: 0, y: 0, hw: 0, hh: 0, amt: 0 };
    const cardTint = [1, 1, 1];
    let cardEl: Element | null = null;
    const readCard = (ease: number) => {
      const el = document.querySelector(".tile:hover");
      if (el && el !== cardEl) {
        const hex = getComputedStyle(el).getPropertyValue("--tint").trim().replace("#", "");
        if (hex.length === 6) [0, 2, 4].forEach((at, i) => (cardTint[i] = parseInt(hex.slice(at, at + 2), 16) / 255));
      }
      cardEl = el;
      if (el) {
        const box = el.getBoundingClientRect();
        const unit = Math.max(window.innerHeight, 1);
        cardBox.x = (box.left + box.width / 2) / unit;
        cardBox.y = 1 - (box.top + box.height / 2) / unit;
        cardBox.hw = box.width / 2 / unit;
        cardBox.hh = box.height / 2 / unit;
      }
      cardBox.amt += ((el ? 1 : 0) - cardBox.amt) * Math.min(1, ease * 2.2);
    };

    const themeObserver = new MutationObserver(() => {
      isDark = root.classList.contains("dark");
      frames = 0;
      cost = 0;
      resize();
    });
    themeObserver.observe(root, { attributes: true, attributeFilter: ["class"] });

    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let frames = 0;
    let cost = 0;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      acc += Math.min((now - last) / 1000, 0.1);
      last = now;
      if (acc < 1 / 32) return;
      time += acc;
      // while developing, a fixed moment can be asked for so a still frame can be inspected
      const fixed = process.env.NODE_ENV === "production" ? undefined : (window as unknown as { __sceneTime?: number }).__sceneTime;
      if (typeof fixed === "number") time = fixed;
      const ease = 1 - Math.exp(-acc * 2.3);
      if (!isDark) {
        flyBirds(acc);
        driftMist(acc);
      }
      if (typeof fixed === "number") {
        flight.fill(fixed);
        mist.clock = fixed;
      }
      acc = 0;

      const started = performance.now();
      const prog = isDark ? dark : light;
      gl.useProgram(prog.program);
      gl.uniform2f(prog.uRes, canvas.width, canvas.height);
      gl.uniform1f(prog.uTime, time);
      if (isDark) {
        gl.uniform2f(prog.uMouse, mouse.x, mouse.y);
        gl.uniform1f(prog.uScroll, window.scrollY / Math.max(window.innerHeight, 1));
        gl.uniform3f(prog.uShoot, shoot.x, shoot.y, shoot.at);
      } else {
        readCard(ease);
        gl.uniform1i(prog.uNoise, 0);
        gl.uniform4f(prog.uCard, cardBox.x, cardBox.y, cardBox.hw, cardBox.hh);
        gl.uniform4f(prog.uCardTint, cardTint[0], cardTint[1], cardTint[2], cardBox.amt);
        gl.uniform2f(prog.uSun, SUN.x, SUN.y);
        gl.uniform1f(prog.uHaze, 0.12);
        gl.uniform3f(prog.uFlight, flight[0], flight[1], flight[2]);
        gl.uniform1f(prog.uMist, mist.clock);
        gl.uniform3fv(prog.uScare, scare);
        wind.amt += (wind.push - wind.amt) * (1 - Math.exp(-ease * 4));
        wind.push *= Math.exp(-ease * 3);
        gl.uniform3f(prog.uWind, wind.x, wind.y, wind.amt);
        const lookTo = pointer.here ? [(mouse.x - 0.5) * 2, (mouse.y - 0.5) * 2] : [0, 0];
        look.x += (lookTo[0] - look.x) * ease * 0.7;
        look.y += (lookTo[1] - look.y) * ease * 0.7;
        gl.uniform2f(prog.uLook, look.x, look.y);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // A struggling machine gets a softer picture instead of a slow page: checked twice, a second apart.
      if (!isDark && frames < 80) {
        gl.finish();
        cost += performance.now() - started;
        frames++;
        if (frames % 40 === 0) {
          if (cost / 40 > 17 && quality > 0.45) {
            quality = quality > 0.8 ? 0.7 : 0.5;
            resize();
          }
          cost = 0;
        }
      }
    };

    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    };

    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("touchmove", onTouch, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    window.addEventListener("blur", onGone);
    root.addEventListener("pointerleave", onGone);
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVisibility);

    resize();
    raf = requestAnimationFrame(frame);
    canvas.dataset.ready = "true";

    return () => {
      cancelAnimationFrame(raf);
      themeObserver.disconnect();
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("touchmove", onTouch);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("blur", onGone);
      root.removeEventListener("pointerleave", onGone);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <>
      <canvas ref={canvasRef} className="scene-canvas" aria-hidden="true" />
      <canvas ref={branchRef} className="scene-branches" aria-hidden="true" />
      <canvas ref={glowRef} className="scene-branches scene-branches-glow" aria-hidden="true" />
    </>
  );
}
