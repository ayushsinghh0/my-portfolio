import { type StageConfig, viewport, makeBirds, BIRDS_GLSL, TRAIL, type FrameContext, type Grade } from "@/lib/stage-engine";

/*
  The Projects pages in light mode: a valley at sunset. Soft pastel clouds glow peach and rose over the
  mountains, lit from beneath by a sun sinking into a gap in the far range, and a three-roofed temple
  stands among trees at the edge of a meadow. A pond in the meadow holds the sky.

  Two layers. The backdrop is one full-screen shader: sky, clouds, mountains, trees, temple, the pond and
  the ground. Over it stands a real meadow: thousands of instanced grass blades in perspective, lined up
  with the painted horizon, swaying in rolling gusts and parting where the pointer passes, the low sun
  burning through their tips. The pond rings where the pointer crosses it. Scrolling carries the evening
  on: deeper orange, then dusk, when the temple's windows warm and fireflies come out over the field.
  Everything is drawn here, by code.
*/

// ---------------------------------------------------------------- the backdrop

const FRAG = /* glsl */ `
${BIRDS_GLSL}

const float FIELD = 0.4;          // where the field meets the foot of the mountains: the horizon
const vec2 SUN = vec2(0.3, 0.47);
const float POND = 0.375;         // the far shore of the pond

float sq(float x){ return x * x; }
float smax(float a, float b, float k){ float h = clamp(0.5 + 0.5 * (a - b) / k, 0.0, 1.0); return mix(b, a, h) + k * h * (1.0 - h); }
// a over b, neither premultiplied
vec4 over(vec4 a, vec4 b){ float A = a.a + b.a * (1.0 - a.a); return vec4((a.rgb * a.a + b.rgb * b.a * (1.0 - a.a)) / max(A, 1e-4), A); }

// ---------------------------------------------------------------- sky and clouds

vec3 skyBase(vec2 s){
  float sd = length((s - SUN) * vec2(0.8, 1.25));
  float h = clamp((s.y - FIELD) / (1.0 - FIELD), 0.0, 1.0);
  // gold at the horizon, through a pale warm band, to a clean blue overhead; warmer all round the sun
  vec3 c = mix(vec3(1.0, 0.86, 0.64), vec3(0.98, 0.85, 0.74), smoothstep(0.0, 0.25, h));
  c = mix(c, vec3(0.7, 0.8, 0.92), smoothstep(0.12, 0.55, h));
  c = mix(c, vec3(0.4, 0.6, 0.88), smoothstep(0.45, 1.05, h));
  c = mix(c, vec3(1.0, 0.9, 0.7), exp(-sd * 2.2) * 0.55);
  c = mix(c, vec3(1.0, 0.95, 0.8), exp(-sd * 5.0) * 0.7);
  return c + vec3(1.0, 0.88, 0.62) * exp(-sd * 15.0) * 0.5;
}

// a few soft, broken shafts of light fanning up from behind the far range
float shafts(vec2 s){
  vec2 d = s - SUN;
  float ang = atan(d.x, d.y);
  float r = length(d);
  float sh = smoothstep(0.5, 0.85, nz(vec2(ang * 2.6 + 4.0, 1.5)));
  sh *= smoothstep(0.3, 0.75, fbm3(vec2(ang * 8.0 + 2.0, r * 4.0 - uTime * 0.03)));
  return sh * exp(-r * 2.2) * smoothstep(0.0, 0.1, d.y);
}

// a heap of cloud: a flat base and a rounded top; .y says how high in the heap a point lies
vec2 heap(vec2 p, vec2 c, vec2 r){
  vec2 q = (p - c) / r;
  float qy = q.y;
  q.y *= q.y < 0.0 ? 2.4 : 1.0;
  return vec2(exp(-dot(q, q)), qy);
}
// where the cumulus stand: towering heaps left and right, a chain across the top, clear sky between and
// over the sun; every heap full-bodied, so none thins to a sliver. Returns the cover, and how high in its
// heap the point lies
vec2 cloudCover(vec2 p){
  vec2 c = vec2(0.0), h;
  h = heap(p, vec2(-0.34, 0.84), vec2(0.2, 0.15)); c += 1.05 * h.x * vec2(1.0, h.y);
  h = heap(p, vec2(-0.6, 0.8), vec2(0.16, 0.08)); c += 0.85 * h.x * vec2(1.0, h.y);
  h = heap(p, vec2(0.13, 0.92), vec2(0.16, 0.08)); c += 0.9 * h.x * vec2(1.0, h.y);
  h = heap(p, vec2(0.72, 0.85), vec2(0.2, 0.15)); c += 1.05 * h.x * vec2(1.0, h.y);
  h = heap(p, vec2(0.98, 0.76), vec2(0.16, 0.08)); c += 0.85 * h.x * vec2(1.0, h.y);
  h = heap(p, vec2(0.45, 0.98), vec2(0.14, 0.06)); c += 0.7 * h.x * vec2(1.0, h.y);
  h = heap(p, vec2(0.42, 0.8), vec2(0.12, 0.08)); c += 0.95 * h.x * vec2(1.0, h.y);
  return vec2(c.x, c.y / max(c.x, 1e-4));
}
// the clouds' own space, drifting slowly, gently warped (any stronger and the noise folds into streaks)
vec2 cloudWarp(vec2 s){
  vec2 P = vec2(s.x * 3.4 + uTime * 0.012, s.y * 3.74);
  return P + (vec2(nz(P * 0.5 + vec2(3.0, uTime * 0.004)), nz(P * 0.5 + vec2(9.0, 4.0))) - 0.5) * 0.7;
}
// the cauliflower of a cumulus: rounded domes, one per cell of a jittered grid, each its own size,
// blended by a soft maximum so neighbouring domes meet in gentle valleys rather than hard creases.
// Returns the height and its slope
vec3 domes(vec2 p){
  vec2 ip = floor(p), f = p - ip, g = vec2(0.0);
  float sw = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 o = vec2(float(i), float(j));
      vec4 t = texture2D(uNoise, (ip + o + 0.5) / 256.0);
      vec2 d = f - o - 0.15 - 0.7 * t.rg;
      float rr = 0.55 + 0.35 * t.b;
      float h = sqrt(max(rr * rr - dot(d, d), 0.0));
      float w = exp((h - 0.9) / 0.06);
      sw += w;
      g -= d / max(h, 0.12) * w * smoothstep(0.0, 0.12, h);
    }
  }
  sw = max(sw, 1e-6);
  return vec3(0.06 * log(sw) + 0.9, g / sw);
}
// the smooth body of the cloud: the heaps, roughened a little
float cloudBody(vec2 s){
  float c = cloudCover(s).x;
  return c - 0.5 + (fbm3(cloudWarp(s)) - 0.5) * 0.55 * smoothstep(0.04, 0.3, c);
}

// cumulus in the evening light. Each heap's upper part is built of domes at two sizes: they give the
// sunlit top its distinct rounded billows (lit from above and from the sun's side, gently shaded where they
// meet) and the upper outline its cauliflower lumps, while the base stays flat, smooth and a little
// darker, where more cloud lies between it and the light (Beer's law over a short march). The edge fades
// over a few pixels whatever the density's slope. Toward evening the light turns orange and the shade violet.
vec3 cloudsOver(vec2 s, vec3 sky, float steps){
  vec2 cq = cloudCover(s);
  if (cq.x < 0.04) return sky;
  float up = smoothstep(-0.35, 0.45, cq.y);
  float m = smoothstep(0.04, 0.3, cq.x);
  vec2 W = cloudWarp(s);
  float S = cq.x - 0.5 + (fbm3(W) - 0.5) * 0.55 * m;
  vec3 b1 = domes(W * 2.2 + vec2(1.7, 5.3));
  vec3 b2 = domes(W * 5.0 + vec2(9.1, 2.2));
  float k2 = 0.3 * (0.4 + 0.6 * up);
  float amp = 0.6 * (0.25 + 0.75 * up) * m * smoothstep(0.2, 0.45, cq.x);
  // the small domes only stand on the body the large ones have built, so no stray puffs float free of it
  float big = S + (b1.x - 0.45) * 0.7 * amp;
  k2 *= smoothstep(-0.06, 0.02, big);
  float D = big + (b2.x - 0.45) * k2 * amp;
  if (D <= 0.0) return sky;
  float e = 0.004;
  vec2 g = (vec2(cloudBody(s + vec2(e, 0.0)), cloudBody(s + vec2(0.0, e))) - S) / e
         + (b1.yz * 2.2 * 0.7 + b2.yz * 5.0 * k2) * amp * vec2(3.4, 3.74);
  float gl = length(g);
  float a = smoothstep(0.0, 1.0, D / max(gl * 0.0085, 0.015));
  vec3 n = normalize(vec3(-g * (min(gl, 40.0) / max(gl, 1e-6)) * 0.035, 1.0));
  float lam = dot(n, normalize(vec3((SUN.x - s.x) * 0.5, 0.8, 0.5)));
  vec2 L = normalize(vec2((SUN.x - s.x) * 0.8, 1.0));
  float od = 0.0, t = 0.0, stp = 0.02;
  for (int i = 0; i < 4; i++) {
    if (float(i) >= steps) break;
    t += stp;
    od += max(cloudCover(s + L * t).x - 0.35, 0.0) * stp;
    stp *= 1.6;
  }
  od *= steps < 3.5 ? 2.2 : 1.0;
  float T = exp(-od * 14.0);
  float sd = length((s - SUN) * vec2(0.8, 1.25));
  float near = exp(-sd * 2.0);
  float ev = smoothstep(0.25, 0.6, uScroll);
  vec3 litC = mix(mix(vec3(1.0, 0.97, 0.93), vec3(1.0, 0.86, 0.72), near), vec3(1.0, 0.74, 0.52), ev * 0.7);
  vec3 shadC = mix(mix(vec3(0.6, 0.65, 0.79), vec3(0.76, 0.68, 0.74), near), vec3(0.6, 0.46, 0.6), ev * 0.6);
  float ao = 0.8 + 0.2 * smoothstep(0.05, 0.45, b1.x * 0.7 + b2.x * 0.3);
  float light = clamp(0.2 + smoothstep(-0.1, 0.9, lam) * 0.62 + T * 0.25, 0.0, 1.0) * (0.72 + 0.28 * up) * (1.0 + (ao - 1.0) * up);
  vec3 cc = mix(shadC, litC, light);
  cc = mix(cc, sky, smoothstep(0.74, 0.5, s.y) * 0.3);
  return mix(sky, cc, a);
}
// toward evening, long layered bands of cloud low in the sky, lit from beneath by the sinking sun
vec3 layered(vec2 s, vec3 sky){
  float ev = smoothstep(0.25, 0.6, uScroll);
  if (ev <= 0.0 || s.y > 0.78) return sky;
  float b = fbm3(vec2(s.x * 2.2 + uTime * 0.006, s.y * 26.0));
  float band = smoothstep(0.52, 0.72, b) * smoothstep(0.44, 0.52, s.y) * smoothstep(0.78, 0.62, s.y);
  float near = exp(-length((s - SUN) * vec2(0.7, 1.4)) * 2.5);
  vec3 c = mix(vec3(0.62, 0.44, 0.58), vec3(1.0, 0.66, 0.42), near * 0.8 + 0.2);
  return mix(sky, c, band * ev * 0.8);
}

// ---------------------------------------------------------------- mountains

// a summit at (x0, y0) with flanks falling at kl and kr, its top rounded over r
float peak(float x, float x0, float y0, float kl, float kr, float r){
  float dx = x - x0;
  return y0 - (dx < 0.0 ? kl : kr) * (sqrt(dx * dx + r * r) - r);
}
// a crest broken into rock teeth and notches
float crag(float x, float seed){
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * (1.0 - abs(nz(vec2(x, seed)) * 2.0 - 1.0));
    x = x * 2.17 + 3.1;
    a *= 0.47;
  }
  return v - 0.58;
}
// each mountain's broad shape, and its skyline with the crags on it
float leftBase(float x){ return smax(peak(x, -0.74, 0.97, 0.4, 1.05, 0.04), peak(x, -0.42, 0.765, 0.9, 0.85, 0.03), 0.03); }
float leftTop(float x){
  float b = leftBase(x);
  float sh = smoothstep(FIELD, FIELD + 0.2, b);
  return b + (crag(x * 10.0, 1.3) * 0.06 + (fbm3(vec2(x * 3.2, 4.0)) - 0.5) * 0.09) * sh;
}
float backBase(float x){ return peak(x, -0.33, 0.63, 0.5, 0.43, 0.07); }
float backTop(float x){ return backBase(x) + crag(x * 6.0, 4.0) * 0.028; }
float rightBase(float x){
  float b = smax(peak(x, 0.625, 0.715, 0.95, 0.72, 0.035), peak(x, 0.49, 0.575, 1.3, 1.2, 0.02), 0.025);
  b = smax(b, peak(x, 0.75, 0.655, 1.4, 0.9, 0.02), 0.02);
  return smax(b, peak(x, 0.88, 0.648, 1.1, 0.45, 0.05), 0.03);
}
float rightTop(float x){
  float b = rightBase(x);
  float sh = smoothstep(FIELD, FIELD + 0.15, b);
  return max(b, FIELD - 0.02) + (crag(x * 11.0, 7.0) * 0.055 + (fbm3(vec2(x * 4.0, 2.0)) - 0.5) * 0.07) * sh;
}
float farTop(float x){
  float g = (x - SUN.x) * 5.0;
  return FIELD + 0.028 + 0.04 * fbm3(vec2(x * 3.0, 9.0)) + crag(x * 14.0, 11.0) * 0.014 - 0.026 * exp(-g * g);
}
// a forested foothill range in front of the right mountain, mist pooled behind it
float hillBase(float x){
  float b = smax(peak(x, 0.6, 0.475, 0.9, 0.55, 0.05), peak(x, 0.92, 0.505, 0.6, 0.5, 0.06), 0.04);
  return smax(b, peak(x, 1.25, 0.49, 0.5, 0.5, 0.06), 0.04);
}
float hillTop(float x){
  float b = hillBase(x);
  return b + (crag(x * 16.0, 17.0) * 0.018 + (fbm3(vec2(x * 6.0, 8.0)) - 0.5) * 0.02) * smoothstep(FIELD, FIELD + 0.05, b);
}
float baseOf(float m, float x){
  if (m < 0.5) return leftBase(x);
  if (m < 1.5) return rightBase(x);
  if (m < 2.5) return backBase(x);
  return hillBase(x);
}

// the forms of a face, branching like a tree: main ridges run down from the skyline (straight under the
// summits, leaning out along the flanks), side spurs branch off each crest and angle down its flanks, every
// crest sharp and a little jagged, with faint rock breaks over all. Returns a height for lighting; the
// ridge profile in h, and how near the main crest in g (1 on it)
float spurB(vec2 s, float m, float seed, float F, float sl, out float h, out float g){
  float dd = max(baseOf(m, s.x) - s.y, 0.0);
  float xs = s.x + min(dd, 0.3) * sl * 0.35 + (nz(vec2(s.y * 7.0 + seed, seed + 2.0)) - 0.5) * 0.03 * smoothstep(0.0, 0.1, dd)
           + (nz(vec2(s.y * 45.0 + seed, seed + 4.0)) - 0.5) * 0.006;
  float n1 = nz(vec2(xs * F + seed, seed));
  g = 1.0 - abs(n1 * 2.0 - 1.0);
  float p = 1.0 - g;
  float v = dd * 24.0 - p * 1.6 + sign(n1 - 0.5) * 0.37;
  float g2 = 1.0 - abs(nz(vec2(v + seed * 1.7, xs * F * 0.9 + seed + 3.0)) * 2.0 - 1.0);
  float prom = 0.6 + 0.4 * nz(vec2(xs * F * 0.33 + seed + 9.0, seed + 1.0));
  h = g * 0.62 * prom + g2 * sin(clamp(p, 0.0, 1.0) * 3.14159) * 0.42 * smoothstep(0.02, 0.1, dd);
  // and finer ridges again, stretched down the fall line, that fork and rejoin as eroded slopes do
  vec2 r = vec2(xs * F * 4.0, dd * F * 1.4);
  float r1 = 1.0 - abs(nz(r + vec2(seed * 3.0, seed)) * 2.0 - 1.0);
  float r2 = 1.0 - abs(nz(vec2(r.x * 2.1 + 5.0 + r.y * 0.5, r.y * 2.1 + seed)) * 2.0 - 1.0);
  h += (r1 * 0.08 + r2 * 0.045) * smoothstep(0.01, 0.06, dd);
  return h * smoothstep(0.0, 0.05, dd) + fbm3(vec2(s.x * 26.0 + seed, s.y * 38.0)) * 0.05;
}
// the face's normal: the whole mountain turned toward its side, tilted by its ridges
vec3 faceNormal(vec2 s, float m, float seed, float F, float A, out float h, out float g){
  float sl = clamp((baseOf(m, s.x + 0.1) - baseOf(m, s.x - 0.1)) / 0.2, -1.4, 1.4);
  float e = 0.003, h1, g1;
  float B = spurB(s, m, seed, F, sl, h, g);
  float Bx = spurB(s + vec2(e, 0.0), m, seed, F, sl, h1, g1);
  float By = spurB(s + vec2(0.0, e), m, seed, F, sl, h1, g1);
  return normalize(vec3(-sl * 0.55 - (Bx - B) / e * A, 0.35 - (By - B) / e * A, 1.0));
}
// a forested face: canopy in sun and in shade (the shade lifted by light from the sky, so the forms still
// read inside it), a speckle of crowns that catches the light on the sunlit faces, grey rock on the crests
vec3 forestFace(vec2 s, vec3 n, float h, float g, vec3 L, float fc, float spk, vec3 litF, vec3 shadeF, vec3 litR, vec3 shadeR, float rockAmt, out float dif){
  L = normalize(L);
  dif = dot(n, L);
  float sky = max(dot(n, normalize(vec3(-L.x * 0.6, 0.6, 0.55))), 0.0);
  float lit = smoothstep(-0.05, 0.35, dif);
  // the canopy, sampled on a turned grid so no texel rows show: a mottle of crowns, each a little brighter
  // on its sunward top where the face is lit, darker in the gaps between
  vec2 P = ROT * (s * vec2(fc, fc * 1.25));
  float c1 = nz(P);
  float hi = clamp((c1 - nz(P - vec2(sign(L.x) * 0.4, 0.3))) * 1.6, -1.0, 1.0);
  float fine = nz(vec2(P.x * 2.1 + P.y * 0.9 + 7.0, P.y * 2.1 - P.x * 0.9));
  float tex = 1.0 - spk * 0.4 + spk * (c1 * 0.35 + fine * 0.2 + max(hi, 0.0) * 0.35 * lit + min(hi, 0.0) * 0.2);
  vec3 warm = mix(litF, vec3(0.74, 0.64, 0.32), smoothstep(0.45, 0.85, dif) * 0.6);
  vec3 c = mix(shadeF * (0.6 + 0.9 * sky), warm, lit) * tex;
  float rm = smoothstep(0.9, 0.99, g) * rockAmt * smoothstep(0.35, 0.65, nz(s * vec2(60.0, 25.0)));
  c = mix(c, mix(shadeR * (0.6 + 0.7 * sky), litR, lit), rm);
  return c * (0.66 + 0.34 * smoothstep(0.0, 0.25, h));
}
// the evening air the mountains stand back in: warm low down, pale blue higher
vec3 haze(float y){ return mix(vec3(1.0, 0.82, 0.68), vec3(0.72, 0.78, 0.9), smoothstep(0.42, 0.85, y)); }

vec3 farRange(vec2 s, float top){
  float g = exp(-abs(s.x - SUN.x) * 4.0);
  vec3 c = mix(vec3(0.74, 0.66, 0.76), vec3(1.0, 0.84, 0.66), smoothstep(top - 0.05, top, s.y) * 0.3 + g * 0.55);
  float m = fall(0.0, 0.1, s.y - FIELD) * (0.55 + 0.45 * fbm3(vec2(s.x * 3.0 - uTime * 0.01, s.y * 18.0)));
  return mix(c, vec3(1.0, 0.82, 0.66), m * 0.45);
}

// the right range, well back in the air: forested slopes and rock, the faces turned toward the sun beyond
// its left flank lit rose, the rest in soft violet shade, haze over all of it and mist pooled at its foot
vec3 rightRange(vec2 s, float top){
  float h, g, dif;
  vec3 n = faceNormal(s, 1.0, 3.0, 8.0, 0.03, h, g);
  vec3 c = forestFace(s, n, h, g, vec3(-0.95, 0.25, -0.1), 360.0, 0.45, vec3(0.86, 0.66, 0.56), vec3(0.26, 0.26, 0.4), vec3(1.0, 0.78, 0.68), vec3(0.32, 0.3, 0.44), 0.6, dif);
  c += vec3(1.0, 0.75, 0.55) * fall(0.0, 0.005, top - s.y) * smoothstep(0.1, 0.6, dif) * 0.35;
  c = mix(c, haze(s.y), 0.4 + 0.15 * smoothstep(0.6, 0.42, s.y));
  c = mix(c, vec3(0.98, 0.88, 0.84), smoothstep(0.53, 0.43, s.y) * (0.5 + 0.3 * fbm3(vec2(s.x * 5.0 - uTime * 0.01, s.y * 14.0))));
  return mix(c, vec3(1.0, 0.82, 0.66), fall(0.0, 0.1, s.y - FIELD) * 0.5);
}

// the forested foothills in front of it, nearer and greener, their feet in the evening haze
vec3 hillRange(vec2 s, float top){
  float h, g, dif;
  vec3 n = faceNormal(s, 3.0, 41.0, 13.0, 0.03, h, g);
  vec3 c = forestFace(s, n, h, g, vec3(-0.95, 0.25, -0.1), 300.0, 0.5, vec3(0.5, 0.52, 0.26), vec3(0.12, 0.16, 0.2), vec3(0.8, 0.66, 0.56), vec3(0.25, 0.25, 0.32), 0.25, dif);
  c += vec3(1.0, 0.75, 0.5) * fall(0.0, 0.004, top - s.y) * smoothstep(0.1, 0.6, dif) * 0.35;
  c = mix(c, haze(s.y), 0.3);
  return mix(c, vec3(1.0, 0.84, 0.7), fall(0.0, 0.06, s.y - FIELD) * 0.55);
}

// the long ridge behind the temple, running down into the sun: soft and far
vec3 backRange(vec2 s, float top){
  float h, g;
  vec3 n = faceNormal(s, 2.0, 11.0, 11.0, 0.025, h, g);
  float dif = dot(n, normalize(vec3(0.95, 0.25, -0.1)));
  vec3 c = mix(vec3(0.42, 0.4, 0.54), vec3(0.98, 0.78, 0.66), smoothstep(0.0, 0.55, dif));
  c = mix(c, haze(s.y), 0.5);
  return mix(c, vec3(1.0, 0.82, 0.66), fall(0.0, 0.1, s.y - FIELD) * 0.5);
}

// the near mountain on the left, one massive forested object: ridges branching down it, lit gold-green
// along their sunward faces with deep blue-green shade in the gullies, grey rock on the high crests and a
// little snow at the summit, scree at its foot, a band of mist lying across it and the evening air over all
vec3 leftRange(vec2 s, float top){
  float h, g, dif;
  vec3 n = faceNormal(s, 0.0, 21.0, 7.0, 0.08, h, g);
  vec3 c = forestFace(s, n, h, g, vec3(0.95, 0.25, -0.5), 150.0, 0.7, vec3(0.42, 0.48, 0.2), vec3(0.1, 0.16, 0.19), vec3(0.82, 0.7, 0.58), vec3(0.2, 0.21, 0.28), 0.35 + 0.65 * smoothstep(0.62, 0.85, s.y), dif);
  float snow = smoothstep(0.85, 0.94, s.y) * smoothstep(0.5, 0.8, h) * smoothstep(0.45, 0.7, nz(s * vec2(70.0, 30.0)));
  c = mix(c, mix(vec3(0.7, 0.72, 0.84), vec3(1.0, 0.94, 0.9), smoothstep(0.0, 0.5, dif)), snow * 0.85);
  c = mix(c, vec3(0.6, 0.55, 0.5), smoothstep(0.3, 0.05, h) * fall(0.0, 0.09, s.y - FIELD - 0.01) * 0.35);
  c += vec3(1.0, 0.75, 0.5) * fall(0.0, 0.005, top - s.y) * smoothstep(0.1, 0.6, dif) * 0.3;
  float band = exp(-sq((s.y - 0.57 - 0.04 * nz(vec2(s.x * 3.0, 2.0))) / 0.04));
  band *= smoothstep(0.35, 0.7, fbm3(vec2(s.x * 4.0 - uTime * 0.008, s.y * 9.0)));
  c = mix(c, vec3(0.88, 0.86, 0.9), band * 0.45);
  c = mix(c, haze(s.y), 0.14 + 0.18 * smoothstep(0.72, 0.42, s.y));
  return mix(c, vec3(1.0, 0.82, 0.66), fall(0.0, 0.12, s.y - FIELD) * 0.45);
}

// ---------------------------------------------------------------- what stands on the field: trees and the temple

// a row of trees: crowns of different sizes merged into masses, dark in their own shade, leaf clusters
// breaking the edge, a warm rim on the side toward the sun; far rows go pale and blue in the air
vec4 grove(vec2 s, float x0, float x1, float base, float height, float cw, float seed, float haze){
  if (s.x < x0 - 2.0 * cw || s.x > x1 + 2.0 * cw || s.y < base - 0.022 || s.y > base + height * 1.5 + cw * 1.2) return vec4(0.0);
  float ci = floor(s.x / cw);
  float wsum = 0.0;
  vec2 nrm = vec2(0.0);
  for (int i = -2; i <= 2; i++) {
    float id = ci + float(i);
    vec4 r = cell(vec2(id, seed));
    float x = (id + 0.15 + 0.7 * r.x) * cw;
    float inRow = smoothstep(x0 - 0.01, x0 + 0.06, x) * smoothstep(x1 + 0.01, x1 - 0.06, x);
    // the distant rows break into separate clumps and hedges: whole crowns are left out between them
    if (inRow <= 0.01 || (seed > 40.0 && nz(vec2(x * 6.0, seed)) < 0.52)) continue;
    float rad = cw * (0.5 + 1.2 * r.y * r.y + 0.25 * r.w) * (0.7 + 0.3 * inRow);
    float hgt = height * (0.3 + 0.6 * fbm3(vec2(x * 5.0, seed)) + 0.8 * r.z * r.z * r.z) * inRow;
    float cy = base + max(hgt - rad, rad * 0.25);
    vec2 q = vec2(s.x - x, s.y - clamp(s.y, base - 0.02, cy)) / vec2(rad * 1.08, rad);
    float e = exp(9.0 * (1.0 - length(q)));
    wsum += e; nrm += q * e;
    vec2 q2 = (s - vec2(x + (r.w - 0.5) * rad * 0.9, cy + rad * 0.5)) / (rad * 0.62);
    float e2 = exp(9.0 * (1.0 - length(q2)));
    wsum += e2; nrm += q2 * e2;
  }
  if (wsum < 0.06) return vec4(0.0);
  float F = log(wsum) / 9.0;
  nrm /= wsum;
  vec2 lp = s / cw;
  float leaf = fbm3(lp * 3.6 + seed);
  float Fe = F + (leaf - 0.5) * 0.5 + (nz(lp * 10.0 + seed * 2.0) - 0.5) * 0.14;
  float a = smoothstep(0.0, 1.6 / (uRes.y * cw), Fe);

  float sgn = s.x < SUN.x ? 1.0 : -1.0;
  vec3 N = normalize(vec3(nrm, sqrt(max(0.0, 1.0 - dot(nrm, nrm))) + 0.25));
  float diff = dot(N, normalize(vec3(0.8 * sgn, 0.5, -0.1)));
  float lump = leaf - fbm3((s - vec2(sgn, 0.7) * cw * 0.09) / cw * 3.6 + seed);
  float tone = smoothstep(-0.3, 0.8, diff) * 0.55 + lump * 2.2 + (leaf - 0.5) * 0.4;
  vec3 c = mix(vec3(0.025, 0.05, 0.045), vec3(0.08, 0.15, 0.08), smoothstep(0.0, 0.35, tone));
  c = mix(c, vec3(0.3, 0.36, 0.13), smoothstep(0.35, 0.8, tone));
  float rim = smoothstep(0.25, 0.85, dot(nrm, vec2(sgn, 0.35))) * (1.0 - smoothstep(0.0, 0.35, Fe));
  c = mix(c, vec3(1.0, 0.74, 0.4), clamp(rim * (0.5 + 0.8 * leaf), 0.0, 1.0) * 0.85);
  c *= 0.6 + 0.4 * smoothstep(base - 0.005, base + height * 0.7, s.y);
  c = mix(c, vec3(0.8, 0.66, 0.74), haze);

  // grass stands in front of their feet, and the field lies in their shade
  float blade = nz(vec2(s.x * 260.0, seed)) * 0.6 + nz(vec2(s.x * 110.0, seed + 3.0)) * 0.4;
  float foot = smoothstep(base - 0.003, base + 0.002 + 0.006 * blade, s.y);
  a *= foot;
  float sh = (1.0 - foot) * smoothstep(-0.2, 0.2, F) * fall(0.0, 0.014, base - s.y) * 0.5;
  return over(vec4(c, a), vec4(vec3(0.03, 0.035, 0.03), sh));
}

// a storey: red walls between dark columns, warm light in the openings, the eave's shadow along the top,
// the sunward corner catching the light
vec4 storey(vec2 p, float y0, float y1, float hw, float glow, float aa, float rail){
  float ax = abs(p.x);
  if (p.y < y0 || p.y > y1 || ax > hw + aa) return vec4(0.0);
  float u = (p.y - y0) / (y1 - y0);
  float xn = p.x / hw;
  float bx = fract((xn * 0.5 + 0.5) * 5.0);
  float colm = smoothstep(0.12, 0.03, bx) + smoothstep(0.88, 0.97, bx);
  vec3 c = mix(vec3(0.2, 0.065, 0.05), vec3(0.44, 0.15, 0.08), smoothstep(-0.7, 0.9, xn));
  float win = smoothstep(0.2, 0.25, bx) * smoothstep(0.8, 0.75, bx) * smoothstep(0.16, 0.22, u) * smoothstep(0.84, 0.78, u);
  c = mix(c, vec3(1.0, 0.72, 0.36) * glow * (0.7 + 0.3 * smoothstep(0.2, 0.8, u)), win * 0.9);
  c = mix(c, vec3(0.11, 0.04, 0.03), colm);
  if (rail > 0.5 && u < 0.26) {
    c = vec3(0.15, 0.055, 0.04) * (0.6 + 0.4 * smoothstep(0.32, 0.46, abs(fract(p.x * 160.0) - 0.5)));
    c = mix(c, vec3(0.5, 0.22, 0.12), smoothstep(0.17, 0.21, u) * smoothstep(0.27, 0.23, u));
  }
  c *= 0.5 + 0.5 * smoothstep(1.0, 0.5, u);
  c += vec3(1.0, 0.6, 0.3) * smoothstep(0.82, 1.0, xn) * 0.3 * (1.0 - win);
  return vec4(c, smoothstep(hw + aa, hw - aa, ax));
}
// a roof with upturned eaves: tile rows running down the slope, a dark fascia, and a thin rim of sun
// along the ridge of the wing toward it
vec4 roof(vec2 p, float y0, float w, float h, float aa){
  float ax = abs(p.x);
  if (ax > w + aa) return vec4(0.0);
  float t = min(ax / w, 1.0);
  float bot = y0 + h * 0.7 * pow(t, 4.0);
  float topY = max(y0 + h * pow(1.0 - t, 1.6), bot + h * 0.16 * (1.0 - t * 0.5));
  float ins = min(min(p.y - bot, topY - p.y), w - ax);
  if (ins < -aa) return vec4(0.0);
  float u = clamp((p.y - bot) / max(topY - bot, 1e-4), 0.0, 1.0);
  float xn = p.x / w;
  vec3 c = mix(vec3(0.05, 0.045, 0.07), vec3(0.16, 0.13, 0.17), u);
  c *= 0.82 + 0.18 * smoothstep(0.12, 0.32, abs(fract(p.x * 240.0 / (0.6 + 0.4 * t)) - 0.5));
  c += vec3(0.9, 0.52, 0.28) * smoothstep(0.0, 0.9, xn) * 0.28 * (0.4 + 0.6 * u);
  c = mix(c, vec3(0.04, 0.03, 0.05) + vec3(0.5, 0.25, 0.12) * smoothstep(0.2, 1.0, xn), fall(0.0, 0.0035, p.y - bot));
  c += vec3(1.0, 0.7, 0.38) * fall(0.0, 0.0025, topY - p.y) * smoothstep(0.05, 0.7, xn) * 0.8;
  return vec4(c, smoothstep(-aa, aa, ins));
}
// two stone tiers and a flight of steps up the middle
vec4 podium(vec2 p, float aa){
  vec4 o = vec4(0.0);
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float y0 = fi * 0.008;
    float hw = 0.096 - fi * 0.017;
    float ins = min(min(p.y - y0, y0 + 0.008 - p.y), hw - abs(p.x));
    if (ins < -aa) continue;
    float u = (p.y - y0) / 0.008;
    float xn = p.x / hw;
    vec3 c = mix(vec3(0.28, 0.22, 0.23), vec3(0.6, 0.45, 0.38), smoothstep(-0.8, 1.0, xn)) * (0.8 + 0.2 * u);
    c = mix(c, vec3(0.8, 0.62, 0.52), smoothstep(0.72, 0.9, u));
    c *= 0.88 + 0.12 * smoothstep(0.0, 0.06, abs(fract(p.x * 85.0 + fi * 0.5) - 0.5));
    c += vec3(1.0, 0.6, 0.3) * smoothstep(0.9, 1.0, xn) * 0.35;
    o = over(vec4(c, smoothstep(-aa, aa, ins)), o);
  }
  float sx = abs(p.x);
  if (sx < 0.018 + aa && p.y > -aa && p.y < 0.016) {
    vec3 c = mix(vec3(0.3, 0.23, 0.23), vec3(0.74, 0.58, 0.5), smoothstep(0.55, 0.8, fract(p.y / 0.004)));
    c += vec3(1.0, 0.6, 0.3) * smoothstep(0.85, 1.0, p.x / 0.018) * 0.3;
    o = over(vec4(c, smoothstep(0.018 + aa, 0.018 - aa, sx)), o);
  }
  return o;
}

vec4 temple(vec2 s){
  vec2 p = (s - vec2(-0.09, FIELD - 0.012)) / 1.22;
  if (abs(p.x) > 0.14 || p.y < -0.014 || p.y > 0.2) return vec4(0.0);
  float aa = 1.0 / (uRes.y * 1.22);
  float glow = 0.75 + 0.9 * smoothstep(0.45, 1.0, uScroll);
  vec4 o = vec4(0.0);
  // its shadow on the grass, thrown forward and away from the low sun
  if (p.y < 0.002) o = vec4(0.03, 0.03, 0.04, exp(-sq((p.x + 0.025) / 0.12)) * fall(0.0, 0.012, -p.y) * 0.6);
  o = over(podium(p, aa), o);
  o = over(storey(p, 0.016, 0.05, 0.062, glow, aa, 0.0), o);
  o = over(roof(p, 0.046, 0.11, 0.028, aa), o);
  o = over(storey(p, 0.068, 0.094, 0.046, glow, aa, 1.0), o);
  o = over(roof(p, 0.09, 0.084, 0.024, aa), o);
  o = over(storey(p, 0.11, 0.128, 0.032, glow, aa, 1.0), o);
  o = over(roof(p, 0.125, 0.064, 0.04, aa), o);
  // the spire: a mast of rings and a jewel
  float mast = smoothstep(0.0024 + aa, 0.0024 - aa, abs(p.x)) * step(0.15, p.y) * step(p.y, 0.192);
  float rings = smoothstep(0.0055 + aa, 0.0055 - aa, abs(p.x)) * step(0.158, p.y) * step(p.y, 0.178) * smoothstep(0.35, 0.5, fract(p.y / 0.004));
  float jewel = smoothstep(0.0045 + aa, 0.0045 - aa, length(vec2(p.x, (p.y - 0.195) * 0.8)));
  vec3 spc = vec3(0.22, 0.15, 0.13) + vec3(1.0, 0.65, 0.35) * smoothstep(0.0, 0.005, p.x) * 0.4;
  o = over(vec4(spc, max(max(mast, rings), jewel)), o);
  // it stands a little way off: a breath of the evening air over it
  o.rgb = mix(o.rgb, vec3(0.95, 0.7, 0.64), 0.1);
  return o;
}

// far to near: a pale row of trees off to the right, a row beside the temple, the temple, the near row on
// the left, then clumps and hedges scattered across the far field on either side (one grove call in a loop
// keeps the compiled shader small)
vec3 standing(vec2 s, vec3 c){
  vec2 sN = s + uLook * vec2(0.014, 0.004);
  if (sN.y > 0.66 || sN.y < FIELD - 0.04) return c;
  for (int i = 0; i < 5; i++) {
    vec4 P = i == 0 ? vec4(0.4, 1.3, FIELD - 0.004, 0.028) : (i == 1 ? vec4(-0.02, 0.24, FIELD - 0.008, 0.05) : (i == 2 ? vec4(-1.5, -0.165, FIELD - 0.012, 0.085)
           : (i == 3 ? vec4(0.5, 1.5, FIELD - 0.016, 0.016) : vec4(-1.5, -0.24, FIELD - 0.021, 0.018))));
    vec3 Q = i == 0 ? vec3(0.016, 7.0, 0.5) : (i == 1 ? vec3(0.022, 13.0, 0.18) : (i == 2 ? vec3(0.028, 29.0, 0.06)
           : (i == 3 ? vec3(0.013, 41.0, 0.2) : vec3(0.014, 53.0, 0.05))));
    if (i == 2) {
      vec4 tp = temple(sN);
      c = mix(c, tp.rgb, tp.a);
    }
    vec4 g = grove(sN, P.x, P.y, P.z, P.w, Q.x, Q.y, Q.z);
    c = mix(c, g.rgb, g.a);
  }
  return c;
}

vec3 background(vec2 s, float full){
  vec2 sF = s + uLook * vec2(0.003, 0.001);
  vec2 sM = s + uLook * vec2(0.007, 0.002);
  vec2 sL = s + uLook * vec2(0.011, 0.003);
  float aa = 1.2 / uRes.y;
  float lt = sL.x < 0.1 ? leftTop(sL.x) : 0.0;
  float bt = (sM.y < 0.68 && sM.x < 0.35) ? backTop(sM.x) : 0.0;
  float rt = sM.x > 0.25 ? rightTop(sM.x) : 0.0;
  float ft = sM.y < FIELD + 0.09 ? farTop(sM.x) : 0.0;
  float ht = (sM.x > 0.4 && sM.y < 0.56) ? hillTop(sM.x) : 0.0;
  float wL = smoothstep(lt + aa, lt - aa, sL.y);
  float wH = (1.0 - wL) * smoothstep(ht + aa, ht - aa, sM.y);
  float wB = (1.0 - wL - wH) * smoothstep(bt + aa, bt - aa, sM.y);
  float wR = (1.0 - wL - wH - wB) * smoothstep(rt + aa, rt - aa, sM.y);
  float wF = (1.0 - wL - wH - wB - wR) * smoothstep(ft + aa * 2.0, ft - aa * 2.0, sM.y);
  float wS = 1.0 - wL - wH - wB - wR - wF;
  vec3 c = vec3(0.0);
  float used = 0.0;
  if (wS > 0.002) {
    vec3 sk = skyBase(sF);
    sk = layered(sF, sk);
    sk = cloudsOver(sF, sk, full > 0.5 ? 4.0 : 2.0);
    sk += vec3(1.0, 0.82, 0.58) * shafts(sF) * 0.07;
    sk = drawBirds(sF, sk, vec3(0.3, 0.18, 0.22), 0.8);
    c += sk * wS; used += wS;
  }
  if (wF > 0.002) { c += farRange(sM, ft) * wF; used += wF; }
  if (wR > 0.002) { c += rightRange(sM, rt) * wR; used += wR; }
  if (wB > 0.002) { c += backRange(sM, bt) * wB; used += wB; }
  if (wH > 0.002) { c += hillRange(sM, ht) * wH; used += wH; }
  if (wL > 0.002) { c += leftRange(sL, lt) * wL; used += wL; }
  return c / max(used, 1e-3);
}

// ---------------------------------------------------------------- the ground and the pond

// the pond's sides: a smooth line, plus bays and spits that shrink with distance (the grass layer
// rebuilds these exactly, so nothing grows in the water)
float sideL(float y){ return -0.06 - (POND - y) * 0.8; }
float sideR(float y){ return 0.4 + (POND - y) * 0.32; }
vec2 pondWobble(float y){
  float sc = FIELD - y;
  float g = 1.0 / max(sc, 0.02);
  return vec2((fbm3(vec2(g * 0.45, 1.0)) - 0.5) * 1.1 + (nz(vec2(g * 2.2, 3.0)) - 0.5) * 0.4,
              (fbm3(vec2(g * 0.4, 5.0)) - 0.5) * 1.1 + (nz(vec2(g * 2.0, 8.0)) - 0.5) * 0.4) * sc;
}
float shoreFar(float x){ return POND + (fbm3(vec2(x * 7.0, 2.0)) - 0.5) * 0.012 + 0.003 * sin(x * 13.0); }

// the ground under the grass: the shaded depths between the blades, dark in front; far off, where the
// blades are too small to see, the meadow becomes a warm sheet of light, brightest toward the sun
vec3 groundUnder(vec2 s){
  float d = FIELD - s.y;
  float dd = max(d, 0.03);
  float sunX = exp(-abs(s.x - SUN.x) * 1.8);
  float pt = fbm3(vec2(s.x / dd * 0.8, 0.5 / dd));
  float st = nz(vec2(s.x * 260.0, s.y * 5.5 / dd));
  vec3 c = mix(vec3(0.05, 0.06, 0.022), vec3(0.34, 0.29, 0.1), smoothstep(0.3, 0.02, d));
  c *= (0.75 + 0.45 * pt) * (0.85 + 0.3 * st);
  vec3 sheet = mix(vec3(0.72, 0.56, 0.26), vec3(1.0, 0.8, 0.46), sunX);
  c = mix(c, sheet, smoothstep(0.035, 0.004, d));
  c = mix(c, vec3(1.0, 0.78, 0.56), fall(0.0, 0.03, d) * 0.5);
  return c + vec3(1.0, 0.7, 0.36) * exp(-abs(s.x - SUN.x) * 2.4) * fall(0.0, 0.3, d) * 0.12;
}

// where in the scene above the pond a point of the water sees, bent by ripples and the pointer's rings
vec2 pondView(vec2 s, out float crest){
  vec2 off = vec2(0.0);
  crest = 0.0;
  for (int i = 0; i < ${TRAIL}; i++) {
    vec4 tr = uTrail[i];
    if (tr.w <= 0.0) continue;
    vec2 d = (s - tr.xy) * vec2(1.0, 1.0 / (0.25 + 1.6 * max(POND - tr.y, 0.0)));
    float r = length(d);
    float R = 0.004 + tr.z * 0.1;
    float env = exp(-sq((r - R) / (0.014 + tr.z * 0.02))) * exp(-tr.z * 1.2) * tr.w;
    float wave = sin((r - R) * 160.0) * env;
    off += d / (r + 1e-4) * wave * 0.007;
    crest += wave;
  }
  float dd = max(POND - s.y, 0.0);
  float z = 1.0 / (dd + 0.04);
  float calm = smoothstep(0.0, 0.06, dd);   // far off the water lies glassy
  float w1 = fbm3(vec2(s.x * z * 0.8 + uTime * 0.02, z * 2.6 - uTime * 0.22));
  float w2 = nz(vec2(s.x * z * 2.5 - uTime * 0.05, z * 9.0 - uTime * 0.6));
  float rip = (w1 - 0.5) + (w2 - 0.5) * 0.35 * calm;
  return vec2(s.x + off.x + rip * 0.004 * calm, 2.0 * (POND + 0.012) - s.y + rip * (0.003 + dd * 0.045) * calm + off.y);
}
// the water: what it reflects, its own darkness, the sun's glitter, the rings' crests
vec3 pond(vec2 s, vec3 c, float far, float crest){
  float dd = max(POND - s.y, 0.0);
  float z = 1.0 / (dd + 0.04);
  float calm = smoothstep(0.0, 0.06, dd);
  c *= vec3(0.84, 0.78, 0.8);
  // wind-roughened bands lose the picture into a soft sheen of sky
  float band = smoothstep(0.55, 0.8, fbm3(vec2(s.x * z * 0.18 - uTime * 0.015, z * 0.45 + 2.0)));
  c = mix(c, vec3(0.98, 0.74, 0.64), band * 0.25 * calm);
  // the water's own darkness shows through nearer, where we look down into it
  c = mix(c, vec3(0.14, 0.12, 0.18), smoothstep(0.04, 0.38, dd) * 0.36);
  // the far bank's reflection
  c *= 1.0 - 0.3 * fall(0.0, 0.004, far - s.y);
  // glitter on the sun's path
  vec2 gg = vec2(s.x * z * 5.0, z * 3.5 - uTime * 0.35);
  float gl = smoothstep(0.8, 0.97, nz(gg)) * smoothstep(0.5, 0.9, nz(gg * 1.7 + 4.0));
  c += vec3(1.0, 0.88, 0.64) * gl * exp(-abs(s.x - SUN.x) / (0.03 + dd * 0.35)) * 0.6 * smoothstep(0.015, 0.06, dd);
  c += vec3(1.0, 0.9, 0.7) * max(crest, 0.0) * 0.14;
  return c - vec3(0.06) * max(-crest, 0.0);
}

void main(){
  vec2 s = sceneCoord();
  bool sky = s.y >= FIELD;
  // below the horizon: is this the pond, and if so, where in the scene above does it look?
  vec2 sp = s + uLook * vec2(0.02, 0.0);
  float far = POND, pm = 0.0, crest = 0.0, L = 0.0, R = 0.0;
  vec2 q = s;
  if (!sky) {
    far = shoreFar(sp.x);
    vec2 wob = pondWobble(sp.y);
    L = sideL(sp.y) + wob.x;
    R = sideR(sp.y) + wob.y;
    float soft = 1.5 / uRes.y;
    pm = sp.y > far + soft ? 0.0 : smoothstep(L - soft, L + soft, sp.x) * smoothstep(R + soft, R - soft, sp.x) * smoothstep(far + soft, far - soft, sp.y);
    if (pm > 0.0) q = pondView(s, crest);
  }
  // one pass over everything that stands above the field, seen directly or in the water
  vec3 col = (sky || pm > 0.0) ? background(q, sky ? 1.0 : 0.0) : groundUnder(s);
  col = standing(q, col);
  if (!sky) {
    if (pm > 0.0) col = mix(groundUnder(s), pond(s, col, far, crest), pm);
    // a dark wet margin where the water meets the bank
    vec2 ed = vec2(max(L - sp.x, sp.x - R), (sp.y - far) * 3.0);
    float edge = max(ed.x, ed.y) < 0.0 ? -max(ed.x, ed.y) : length(max(ed, 0.0));
    col *= 1.0 - 0.25 * fall(0.0, 0.006 + (FIELD - s.y) * 0.03, edge);
  }
  col += vec3(1.0, 0.55, 0.3) * uWarm * 0.08 * exp(-length(s - SUN) * 2.5);
  col = finish(col);
  gl_FragColor = vec4(col, 1.0);
}
`;

// sunset, a deeper orange evening, dusk
const GRADES: Grade[] = [
  { mul: [1, 1, 1], add: [0, 0, 0], warm: 0 },
  { mul: [1.04, 0.88, 0.78], add: [0.02, 0.0, -0.01], warm: 1 },
  { mul: [0.5, 0.47, 0.72], add: [0.02, 0.01, 0.06], warm: 0.3 },
];

const POND_LINE = 0.37;

// ---------------------------------------------------------------- the meadow: real blades of grass

/*
  The camera stands one unit above the ground looking level, so a root at depth z appears 1/z below the
  painted horizon (FIELD), and x / z across. Blade roots are stored by where they appear on the screen
  (in the pond's own frame) and their depth, so the grass and the painted pond always agree.
*/
const GT = 8; // strokes of pointer wind remembered
const G_NEAR = 2.0;
const G_FAR = 34;

const GRASS_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aVert;    // t along the blade, side -1..1
layout(location = 1) in vec4 aBlade;   // root x on the screen, depth, height, half width
layout(location = 2) in vec4 aLook;    // lean direction, stiffness, shade, patch tone (-1 green .. 1 straw; 2 a rush)
uniform vec4 uCam;                     // aspect, view, eye drift x, time
uniform float uPx;                     // one canvas pixel, in scene units
uniform sampler2D uNoise;
uniform vec4 uTrailP[${GT}];           // x, depth, radius, age (on the ground)
uniform vec4 uTrailV[${GT}];           // direction x speed (x, depth), strength, -
out float vT;
out float vShade;
out float vKind;
out float vDepth;
out float vSx;
out float vSide;
out float vWpx;
out float vCover;

float gnz(vec2 p){
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return texture(uNoise, (i + f + 0.5) / 256.0).r;
}
const vec2 WIND = vec2(-0.93, -0.36);
// the field's own breeze: broad gusts rolling across it from the right, and a small tremble per blade
vec2 sway(vec2 p, float stiff){
  float t = uCam.w;
  float g = gnz(p * vec2(0.45, 0.3) - WIND * t * 0.55);
  float g2 = gnz(p * 1.7 + 7.0 - WIND * t * 1.5);
  float roll = 0.5 + 0.5 * sin(dot(p, WIND) * 1.2 - t * 1.4 + g * 3.0);
  float s = 0.05 + 0.3 * g * g + 0.08 * g2 + 0.14 * roll * g;
  float flutter = sin(t * (2.6 + stiff * 1.4) + p.x * 13.0 + p.y * 7.0) * 0.035;
  return (WIND * s + vec2(-WIND.y, WIND.x) * flutter) * stiff;
}
// the pointer's wind: each stroke pushes the blades along it and out from it, dying away with a springy wobble
vec2 pushed(vec2 p, float stiff){
  vec2 acc = vec2(0.0);
  for (int i = 0; i < ${GT}; i++) {
    vec4 a = uTrailP[i];
    vec4 v = uTrailV[i];
    if (v.z <= 0.001) continue;
    vec2 d = p - a.xy;
    float f = exp(-dot(d, d) / (a.z * a.z));
    float env = exp(-a.w * 1.45) * (1.0 + 0.5 * sin(a.w * 7.5));
    vec2 away = d / (length(d) + 0.03);
    acc += (v.xy * 0.95 + away * (0.3 + 0.35 * length(v.xy))) * (f * env * v.z);
  }
  return acc * stiff;
}
void main(){
  float t = aVert.x;
  float depth = aBlade.y;
  vec2 root = vec2(aBlade.x * depth, depth);
  float yaw = aLook.x;
  vec2 b = vec2(cos(yaw), sin(yaw)) * (0.05 + 0.16 * fract(aLook.z * 7.31)) + sway(root, aLook.y) + pushed(root, aLook.y);
  float bl = length(b);
  if (bl > 1.3) { b *= 1.3 / bl; bl = 1.3; }
  float h = aBlade.z;
  vec2 off = b * h * (0.3 * t + 0.7 * t * t);
  float y = h * t * (1.0 - 0.36 * bl * bl * t);
  float z = depth + off.y;
  // never thinner than a pixel and a half: a blade drawn wider than it is grows fainter instead
  float taper = pow(1.0 - t, 0.85);
  float wMin = uPx * 0.75 * z;
  float w = max(aBlade.w, wMin) * taper;
  vCover = min(1.0, aBlade.w / wMin);
  float x = root.x + off.x + w * aVert.y;
  float sx = x / z - uCam.z * 0.02;
  float sy = 0.4 + (y - 1.0) / z;
  vT = t;
  vShade = aLook.z;
  vKind = aLook.w;
  vDepth = z;
  vSx = sx;
  vSide = aVert.y;
  vWpx = 2.0 * w / z / uPx;
  gl_Position = vec4((sx - uCam.y) * 2.0 / uCam.x * z, (sy * 2.0 - 1.0) * z, 0.0, z);
}`;

const GRASS_FS = /* glsl */ `#version 300 es
precision highp float;
in float vT;
in float vShade;
in float vKind;
in float vDepth;
in float vSx;
in float vSide;
in float vWpx;
in float vCover;
uniform vec3 uMul;
uniform vec3 uAdd;
uniform vec2 uRes;
out vec4 outColor;
// the painted ground far off, which the farthest blades melt into
vec3 sheet(float sx, float d){
  float sunX = exp(-abs(sx - 0.3) * 1.8);
  vec3 c = mix(vec3(0.05, 0.06, 0.022), vec3(0.34, 0.29, 0.1), smoothstep(0.3, 0.02, d));
  c = mix(c, mix(vec3(0.72, 0.56, 0.26), vec3(1.0, 0.8, 0.46), sunX), smoothstep(0.035, 0.004, d));
  c = mix(c, vec3(1.0, 0.78, 0.56), (1.0 - smoothstep(0.0, 0.03, d)) * 0.5);
  return c + vec3(1.0, 0.7, 0.36) * exp(-abs(sx - 0.3) * 2.4) * (1.0 - smoothstep(0.0, 0.3, d)) * 0.12;
}
void main(){
  float t = vT;
  float h1 = fract(vShade * 3.17), h2 = fract(vShade * 13.7), h3 = fract(vShade * 5.31);
  vec3 c = mix(vec3(0.03, 0.04, 0.018), mix(vec3(0.15, 0.21, 0.06), vec3(0.28, 0.27, 0.09), h3), smoothstep(0.0, 0.55, t));
  c = mix(c, mix(vec3(0.46, 0.5, 0.17), vec3(0.74, 0.62, 0.28), h3), smoothstep(0.4, 1.0, t) * 0.85);
  // the field's patches: dry straw in some, lusher green clumps in others, and a share of dry strands everywhere
  float rush = step(1.5, vKind);
  float tone = vKind * (1.0 - rush);
  c = mix(c, mix(vec3(0.2, 0.15, 0.06), vec3(0.7, 0.56, 0.26), smoothstep(0.1, 0.9, t)), smoothstep(0.15, 0.7, tone) * 0.85);
  c = mix(c, mix(vec3(0.03, 0.06, 0.02), vec3(0.3, 0.44, 0.12), smoothstep(0.1, 0.9, t)), smoothstep(-0.15, -0.7, tone) * 0.6);
  c = mix(c, vec3(0.44, 0.35, 0.15) * (0.7 + 0.5 * t), step(0.8, h1) * 0.6);
  // rushes at the water's edge: darker, greener
  c = mix(c, mix(vec3(0.03, 0.06, 0.03), vec3(0.22, 0.32, 0.11), t), rush * 0.8);
  c *= 0.82 + 0.3 * h2;
  // the low sun beyond the field shines through the tips
  float sunX = exp(-abs(vSx - 0.3) * 1.3);
  float back = sunX * (0.35 + 0.65 * smoothstep(3.0, 22.0, vDepth));
  c = mix(c, vec3(1.0, 0.8, 0.42), (0.15 + 0.85 * back) * smoothstep(0.35, 1.0, t) * 0.75);
  // the edge of each blade turned toward the sun catches it
  float sgn = vSx < 0.3 ? 1.0 : -1.0;
  c += vec3(0.55, 0.36, 0.12) * smoothstep(0.2, 0.9, vSide * sgn) * smoothstep(0.3, 1.0, t) * (0.08 + 0.35 * back);
  // near grass lies in shade, and the blades shade each other low down
  c *= mix(0.5, 1.0, smoothstep(2.0, 10.0, vDepth));
  c *= 0.42 + 0.58 * smoothstep(0.0, 0.45, t);
  // far off, the blades melt into the glowing ground and air
  c = mix(c, sheet(vSx, 1.0 / vDepth), smoothstep(9.0, 33.0, vDepth) * 0.8);
  // the time of day and the soft lens, as the backdrop has them
  c = c * uMul + uAdd;
  vec2 uv = gl_FragCoord.xy / uRes;
  c *= 1.0 - 0.15 * pow(clamp(length((uv - 0.5) * vec2(1.0, 0.85)) * 1.3, 0.0, 1.0), 2.4);
  // soft edges, so thin blades shimmer rather than stair-step
  float a = clamp((1.0 - abs(vSide)) * vWpx * 0.5 + 0.5, 0.0, 1.0) * vCover;
  outColor = vec4(c * a, a);
}`;

// fireflies over the field once dusk has come, drawn after the grass so they float in front of it
const FIREFLIES = 48;
const FIRE_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
uniform vec4 uCam;                     // aspect, view, eye drift x, time
out vec2 vQ;
out float vGlow;
float hash(float n){ return fract(sin(n * 12.9898 + 4.1) * 43758.5453); }
void main(){
  float i = float(gl_InstanceID);
  float h1 = hash(i), h2 = hash(i + 17.0), h3 = hash(i + 31.0), h4 = hash(i + 47.0), h5 = hash(i + 59.0);
  float t = uCam.w;
  vec2 p = vec2(uCam.y + (h1 - 0.5) * (uCam.x + 0.2), 0.04 + h2 * 0.38);
  p += vec2(sin(t * (0.3 + h3 * 0.4) + h4 * 6.0), cos(t * (0.25 + h5 * 0.3) + h1 * 6.0)) * 0.025;
  p.x -= uCam.z * 0.02;
  vGlow = smoothstep(0.2, 0.9, sin(t * (0.8 + h5) + h2 * 20.0) * 0.5 + 0.5);
  vQ = aCorner * 0.006;
  vec2 q = p + vQ;
  gl_Position = vec4((q.x - uCam.y) * 2.0 / uCam.x, q.y * 2.0 - 1.0, 0.0, 1.0);
}`;
const FIRE_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vQ;
in float vGlow;
uniform float uAmt;
out vec4 outColor;
void main(){
  float r = length(vQ);
  vec3 c = vec3(1.0, 0.86, 0.45) * (exp(-r * 900.0) * 1.4 + exp(-r * 320.0) * 0.22) * vGlow * uAmt;
  outColor = vec4(c, 0.0);
}`;

// the engine's noise, rebuilt here so the grass knows exactly where the painted pond lies (built in
// slices, inside the scene's own building)
let grain: Uint8Array | null = null;
function* makeGrain() {
  if (grain) return;
  const g = new Uint8Array(256 * 256 * 4);
  let seed = 7031;
  for (let i = 0; i < g.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    g[i] = seed >>> 24;
    if ((i & 16383) === 16383) yield;
  }
  grain = g;
}
function texel(x: number, y: number) {
  return grain![((y & 255) * 256 + (x & 255)) * 4] / 255;
}
function nz(px: number, py: number) {
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  let fx = px - ix;
  let fy = py - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = texel(ix, iy);
  const b = texel(ix + 1, iy);
  const c = texel(ix, iy + 1);
  const d = texel(ix + 1, iy + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
function fbm3(px: number, py: number) {
  let a = 0.5;
  let v = 0;
  for (let i = 0; i < 3; i++) {
    v += a * nz(px, py);
    const x = 0.8 * px - 0.6 * py;
    const y = 0.6 * px + 0.8 * py;
    px = x * 2.03;
    py = y * 2.03;
    a *= 0.5;
  }
  return v / 0.875;
}
/** how far into the painted pond a point of the screen lies: > 0 in the water, < 0 on the bank */
function pondDepth(sx: number, sy: number) {
  const FIELD = 0.4;
  const POND = 0.375;
  const sc = FIELD - sy;
  const g = 1 / Math.max(sc, 0.02);
  const L = -0.06 - (POND - sy) * 0.8 + ((fbm3(g * 0.45, 1) - 0.5) * 1.1 + (nz(g * 2.2, 3) - 0.5) * 0.4) * sc;
  const R = 0.4 + (POND - sy) * 0.32 + ((fbm3(g * 0.4, 5) - 0.5) * 1.1 + (nz(g * 2, 8) - 0.5) * 0.4) * sc;
  const far = POND + (fbm3(sx * 7, 2) - 0.5) * 0.012 + 0.003 * Math.sin(sx * 13);
  const ex = Math.max(L - sx, sx - R);
  const ey = (sy - far) * 3;
  return ex < 0 && ey < 0 ? -Math.max(ex, ey) : -Math.hypot(Math.max(ex, 0), Math.max(ey, 0));
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** the meadow's blades either side of the pond, far to near so they can be drawn in order with soft edges.
    Built in slices (it yields every few hundred blades); `wide` widens the blades where there are fewer */
function* grassData(x0: number, x1: number, count: number, wide: number): Generator<unknown, Float32Array, unknown> {
  yield* makeGrain();
  count = Math.min(count, 32767);
  const rand = rng(31);
  const raw = new Float32Array(count * 8);
  // far to near: sorted on the depth's draw (quantised finely) with the blade's index below it
  const keys = new Float64Array(count);
  let n = 0;
  let tries = 0;
  while (n < count && tries < count * 4) {
    tries++;
    if (tries % 300 === 0) yield;
    const u = rand();
    const z = G_NEAR * Math.pow(G_FAR / G_NEAR, u);
    const sx = x0 + (x1 - x0) * rand();
    const sy = 0.4 - 1 / z;
    const wet = pondDepth(sx, sy);
    if (wet > -0.0015) continue;
    // rushes crowd the bank, taller and darker than the meadow grass
    const bank = Math.exp(wet / (0.006 + 0.06 * (0.4 - sy)));
    const rush = rand() < bank * 0.75;
    const X = sx * z;
    const patch = 0.75 + 0.5 * (0.5 + 0.25 * Math.sin(X * 0.9 + z * 0.4) + 0.25 * Math.sin(X * 0.37 - z * 0.83 + 1.7));
    let h = rush ? 0.36 + 0.3 * rand() : (0.2 + 0.36 * Math.pow(rand(), 1.5)) * patch;
    h = Math.min(h, 0.2 * z);
    const w = (rush ? 0.0035 + 0.0025 * rand() : 0.004 + 0.004 * rand()) * wide;
    const yaw = rand() * Math.PI * 2;
    const stiff = rush ? 0.6 + 0.3 * rand() : 0.8 + 0.45 * rand();
    const shade = rand();
    // patches of the field: dry straw in some, greener clumps in others (-1 green .. 1 straw; 2 marks a rush)
    const tone = rush ? 2 : Math.max(-1, Math.min(1, (fbm3(X * 0.32 + 11, z * 0.32) - 0.5) * 5.5));
    const o = n * 8;
    raw[o] = sx;
    raw[o + 1] = z;
    raw[o + 2] = h;
    raw[o + 3] = w;
    raw[o + 4] = yaw;
    raw[o + 5] = stiff;
    raw[o + 6] = shade;
    raw[o + 7] = tone;
    keys[n] = Math.floor((1 - u) * 131072) * 32768 + n;
    n++;
  }
  yield;
  const order = keys.subarray(0, n).sort();
  yield;
  const data = new Float32Array(n * 8);
  for (let i = 0; i < n; i++) {
    const j = (order[i] % 32768) * 8;
    for (let k = 0; k < 8; k++) data[i * 8 + k] = raw[j + k];
    if (i % 2000 === 1999) yield;
  }
  return data;
}

type Grass = { draw: (ctx: FrameContext) => void };

/** the meadow and the fireflies, built in slices: the blades are worked out while the programs compile */
function* makeGrass(ctx: FrameContext): Generator<unknown, Grass | null, unknown> {
  const gl = ctx.gl2!;
  const dev = process.env.NODE_ENV !== "production";
  const grassP = ctx.link(GRASS_VS, GRASS_FS, { aVert: 0, aBlade: 1, aLook: 2 });
  const fireP = ctx.link(FIRE_VS, FIRE_FS, { aCorner: 0 });

  // how many blades: fewer on phones and modest machines (ctx.density), each a little wider to keep the
  // field full; enough to cover the screen's width with a margin
  const wide = Math.min(1.6, 1 / Math.sqrt(ctx.density));
  const rangeFor = (aspect: number, view: number) => [view - aspect / 2 - 0.15, view + aspect / 2 + 0.15];
  const countFor = (x0: number, x1: number) =>
    Math.round((viewport.width < 760 ? 5000 : 12000) * Math.min(1.25, Math.max(0.6, (x1 - x0) / 2.08)) * ctx.density);
  let built = rangeFor(ctx.width / Math.max(1, ctx.height), ctx.view);
  const first = yield* grassData(built[0], built[1], countFor(built[0], built[1]), wide);

  yield* grassP.wait();
  if (!grassP.ok()) {
    if (dev) console.warn("[valley grass]", grassP.log());
    return null;
  }
  const prog = grassP.program;
  yield* fireP.wait();
  const fireOk = fireP.ok();
  if (!fireOk && dev) console.warn("[valley fireflies]", fireP.log());
  const fire = fireOk ? fireP.program : null;
  const fireCam = fire && gl.getUniformLocation(fire, "uCam");
  const fireAmt = fire && gl.getUniformLocation(fire, "uAmt");
  const fireVao = gl.createVertexArray()!;
  gl.bindVertexArray(fireVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  const loc = (n: string) => gl.getUniformLocation(prog, n);
  const U = {
    cam: loc("uCam"), px: loc("uPx"), noise: loc("uNoise"), trailP: loc("uTrailP"), trailV: loc("uTrailV"),
    mul: loc("uMul"), add: loc("uAdd"), res: loc("uRes"),
  };
  yield;

  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  // one blade: a strip of two strands narrowing to the tip
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 0, 1, 0.25, -1, 0.25, 1, 0.5, -1, 0.5, 1, 0.75, -1, 0.75, 1, 1, 0]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const inst = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, inst);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0);
  gl.vertexAttribDivisor(1, 1);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);
  gl.vertexAttribDivisor(2, 1);
  gl.bindVertexArray(null);
  yield;

  let count = 0;
  const upload = (data: Float32Array) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    count = data.length / 8;
  };
  upload(first);
  // a resize that needs more blades rebuilds them in slices too, the old field showing meanwhile
  let pending: Generator<unknown, Float32Array, unknown> | null = null;
  let pendingRange = built;
  const rebuild = (aspect: number, view: number) => {
    if (!pending) {
      if (view - aspect / 2 >= built[0] - 0.01 && view + aspect / 2 <= built[1] + 0.01) return;
      pendingRange = rangeFor(aspect, view);
      pending = grassData(pendingRange[0], pendingRange[1], countFor(pendingRange[0], pendingRange[1]), wide);
    }
    const end = performance.now() + 4;
    for (;;) {
      const r = pending.next();
      if (r.done) {
        upload(r.value);
        built = pendingRange;
        pending = null;
        return;
      }
      if (performance.now() > end) return;
    }
  };

  // the pointer's wind on the ground: slot 0 is the resting pointer, the rest are recent strokes
  const trailP = new Float32Array(GT * 4);
  const trailV = new Float32Array(GT * 4);
  let next = 1;
  let rest = 0;
  const last = { x: 0, z: 0, t: 0, ok: false };
  const put = (a: Float32Array, i: number, x: number, y: number, z: number, w: number) => {
    a[i * 4] = x;
    a[i * 4 + 1] = y;
    a[i * 4 + 2] = z;
    a[i * 4 + 3] = w;
  };

  const draw = (ctx: FrameContext) => {
    const aspect = ctx.width / Math.max(1, ctx.height);
    rebuild(aspect, ctx.view);
    if (count === 0) return;

    for (let i = 1; i < GT; i++) {
      trailP[i * 4 + 3] += ctx.dt;
      if (trailP[i * 4 + 3] > 3.2) trailV[i * 4 + 2] = 0;
    }
    const p = ctx.pointer;
    const over = p.here && p.y < 0.392;
    // the resting pointer parts the grass a little, easing in and out so nothing snaps
    rest += ((over ? 0.28 : 0) - rest) * Math.min(1, ctx.dt * 3);
    if (over) {
      const z = 1 / (0.4 - p.y);
      const x = (p.x + ctx.look.x * 0.02) * z;
      const r = 0.09 * z + 0.06;
      const now = performance.now() / 1000;
      const moved = Math.hypot(x - last.x, z - last.z);
      if (!last.ok || moved > r * 0.32 || now - last.t > 0.07) {
        if (last.ok && moved > 1e-4 && p.push > 0.04) {
          const k = Math.min(1.4, p.push * 1.8);
          put(trailP, next, x, z, r * 1.15, 0);
          put(trailV, next, ((x - last.x) / moved) * k, ((z - last.z) / moved) * k, 1, 0);
          next = next >= GT - 1 ? 1 : next + 1;
        }
        last.x = x;
        last.z = z;
        last.t = now;
        last.ok = true;
      }
      put(trailP, 0, x, z, r * 0.8, 0);
    } else {
      last.ok = false;
    }
    trailV[2] = rest;

    gl.useProgram(prog);
    gl.bindVertexArray(vao);
    gl.uniform4f(U.cam, aspect, ctx.view, ctx.look.x, ctx.time);
    gl.uniform1f(U.px, 1 / Math.max(1, ctx.height));
    gl.uniform1i(U.noise, 0);
    gl.uniform4fv(U.trailP, trailP);
    gl.uniform4fv(U.trailV, trailV);
    gl.uniform3fv(U.mul, ctx.grade.mul);
    gl.uniform3fv(U.add, ctx.grade.add);
    gl.uniform2f(U.res, ctx.width, ctx.height);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 9, count);
    // dusk: fireflies, added light over everything
    const amt = Math.min(1, Math.max(0, (ctx.scroll - 0.6) / 0.35));
    if (fire && amt > 0) {
      gl.useProgram(fire);
      gl.bindVertexArray(fireVao);
      gl.uniform4f(fireCam, aspect, ctx.view, ctx.look.x, ctx.time);
      gl.uniform1f(fireAmt, amt * amt * (3 - 2 * amt));
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, FIREFLIES);
    }
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  };
  return { draw };
}

/** the scene's recipe, for the engine */
export function valleyStage(): StageConfig {
  const stepBirds = makeBirds(0.72, 0.9, 0.008, 6);
  let grass: Grass | null = null;
  return {
    name: "valley",
    frag: FRAG,
    grades: GRADES,
    waterLine: POND_LINE,
    parallax: 0.12,
    maxScale: 1.2,
    viewShift: (asp) => -0.12 * Math.min(1, Math.max(0, (1.5 - asp) / 1.0)),
    onInit: function* (ctx) {
      if (ctx.gl2) grass = yield* makeGrass(ctx);
    },
    onFrame: (ctx) => stepBirds(ctx),
    onDraw: (ctx) => grass?.draw(ctx),
  };
}
