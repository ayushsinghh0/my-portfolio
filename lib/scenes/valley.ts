import { type StageConfig, viewport, makeBirds, BIRDS_GLSL, TRAIL, type FrameContext, type Grade, type Linked } from "@/lib/stage-engine";

/*
  The Projects pages in light mode: a valley at sunset. Soft clouds glow peach and rose over the mountains,
  a three-roofed temple stands among trees at the edge of a meadow, a pond holds the sky and a small stream
  winds through the grass to meet it. Swans drift on the water.

  Almost none of it moves, so almost none of it is drawn more than once. The mountains, trees, temple and
  ground are painted one time into a texture the size of the canvas (again only when the canvas changes
  size), the clouds into another that is slid along as they drift (and painted again about twice a minute),
  and the shape of the water into a third. Each is painted by its own small shader, one part a frame. What
  runs every frame is a light shader that lays those pictures together and adds what does move: the water's
  ripples, glints and the rings the pointer leaves, the swans, the birds, the sun's glow. The page shows a
  still picture of the scene until every part is made.

  Over the backdrop stands a real meadow: thousands of instanced grass blades in perspective, lined up with
  the painted horizon, swaying in rolling gusts and parting where the pointer passes. Scrolling carries the
  evening on to a half-dark dusk, when the temple's windows warm and fireflies come out over the field:
  they drift away from the pointer and swirl round it, and a press sends a ring of them scattering.
  Everything is drawn here, by code. The view never moves with the pointer.
*/

// ---------------------------------------------------------------- the lie of the land, shared by every shader

const PLACE = /* glsl */ `
const float FIELD = 0.4;          // where the field meets the foot of the mountains: the horizon
const vec2 SUN = vec2(0.3, 0.47);
const float POND = 0.375;         // the far shore of the pond
float sq(float x){ return x * x; }
// the stream, on the ground: where its middle runs at a depth z, and half its width there. It comes in
// from the near left, bends twice, and opens into the pond (the grass layer keeps the same two lines)
float streamX(float z){
  float m = 1.0 - smoothstep(4.5, 7.5, z);
  return -1.625 + 0.07 * z + 0.2 * m * sin(z * 1.5 + 3.8) + 0.06 * m * sin(z * 3.7 + 2.0) + 0.014 * sin(z * 7.3 + 1.1);
}
float streamW(float z){
  float cap = 1.0 - smoothstep(7.6, 8.8, z);
  return (0.11 + 0.025 * sin(z * 2.3 + 1.0) + 0.012 * sin(z * 9.1 + 0.3) + 0.1 * smoothstep(5.5, 7.5, z)) * cap - 0.06 * (1.0 - cap);
}
`;

// ---------------------------------------------------------------- painted once: the shaders that bake

const BAKE_VS = `#version 300 es
layout(location = 0) in vec2 p;
void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

const BAKE_HEAD = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uRes;                // the size of the texture being painted
uniform vec4 uMap;                // the scene at its corner (x, y), and how much of the scene it spans
uniform sampler2D uNoise;
out vec4 outColor;
const mat2 ROT = mat2(0.8, 0.6, -0.6, 0.8);
${PLACE}
#define PX (uMap.w / uRes.y)
vec4 cell(vec2 c){ return textureLod(uNoise, (c + 0.5) / 256.0, 0.0); }
float nz(vec2 p){
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return textureLod(uNoise, (i + f + 0.5) / 256.0, 0.0).r;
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
float smax(float a, float b, float k){ float h = clamp(0.5 + 0.5 * (a - b) / k, 0.0, 1.0); return mix(b, a, h) + k * h * (1.0 - h); }
// a over b, neither premultiplied
vec4 over(vec4 a, vec4 b){ float A = a.a + b.a * (1.0 - a.a); return vec4((a.rgb * a.a + b.rgb * b.a * (1.0 - a.a)) / max(A, 1e-4), A); }
vec2 sceneCoord(){ return uMap.xy + gl_FragCoord.xy / uRes * uMap.zw; }
// a breath of grain, so eight bits never band
float dither(){ return (cell(floor(gl_FragCoord.xy)).a - 0.5) / 200.0; }
`;

/* The clouds, as light and cover rather than colour (the frame shader colours them, so the evening can
   turn them). Soft heaps with feathered, ragged edges: a flat hazy base, a brighter crown, wisps where the
   cover thins. They drift as a whole; uDrift says how far they have come. */
const CLOUD_FS = /* glsl */ `${BAKE_HEAD}
uniform float uDrift;
uniform vec2 uWrap;               // where a heap leaving one side comes back on the other: left edge, period

// a heap of cloud: a flat base and a rounded top; .y says how high in the heap a point lies
vec2 heap(vec2 p, vec2 c, vec2 r){
  c.x = mod(c.x - uDrift - uWrap.x, uWrap.y) + uWrap.x;
  vec2 q = (p - c) / r;
  float qy = q.y;
  q.y *= q.y < 0.0 ? 2.4 : 1.0;
  return vec2(exp(-dot(q, q)), qy);
}
// where the clouds stand: tall heaps left and right, a chain across the top, clear sky between and over the sun
vec2 cloudCover(vec2 p){
  vec2 c = vec2(0.0), h;
  h = heap(p, vec2(-0.34, 0.84), vec2(0.21, 0.14)); c += 1.05 * h.x * vec2(1.0, h.y);
  h = heap(p, vec2(-0.6, 0.8), vec2(0.17, 0.08)); c += 0.85 * h.x * vec2(1.0, h.y);
  h = heap(p, vec2(0.13, 0.92), vec2(0.17, 0.075)); c += 0.9 * h.x * vec2(1.0, h.y);
  h = heap(p, vec2(0.72, 0.85), vec2(0.21, 0.14)); c += 1.05 * h.x * vec2(1.0, h.y);
  h = heap(p, vec2(0.98, 0.76), vec2(0.17, 0.08)); c += 0.85 * h.x * vec2(1.0, h.y);
  h = heap(p, vec2(0.45, 0.98), vec2(0.15, 0.06)); c += 0.7 * h.x * vec2(1.0, h.y);
  h = heap(p, vec2(0.42, 0.8), vec2(0.13, 0.075)); c += 0.95 * h.x * vec2(1.0, h.y);
  h = heap(p, vec2(-1.02, 0.9), vec2(0.2, 0.09)); c += 0.9 * h.x * vec2(1.0, h.y);
  // towers on the big heaps, off to one side, so neither is a plain mound
  h = heap(p, vec2(-0.26, 0.93), vec2(0.09, 0.075)); c += 0.6 * h.x * vec2(1.0, h.y + 0.6);
  h = heap(p, vec2(-0.47, 0.89), vec2(0.07, 0.05)); c += 0.45 * h.x * vec2(1.0, h.y + 0.4);
  h = heap(p, vec2(0.8, 0.95), vec2(0.09, 0.07)); c += 0.6 * h.x * vec2(1.0, h.y + 0.6);
  return vec2(c.x, c.y / max(c.x, 1e-4));
}
// the clouds' own space, gently warped (any stronger and the noise folds into streaks)
vec2 cloudWarp(vec2 s){
  vec2 P = vec2((s.x + uDrift) * 3.4, s.y * 3.74);
  return P + (vec2(nz(P * 0.5 + vec2(3.0, 0.0)), nz(P * 0.5 + vec2(9.0, 4.0))) - 0.5) * 0.7;
}
// soft billows: the rounded heaps of a cumulus with gentle creases between them (a smoothed |noise|, so
// the creases never turn into hard cracks), at every size down to wisps
float billow(vec2 p){
  float a = 0.5, v = 0.0;
  for (int i = 0; i < 5; i++) {
    float n = nz(p) * 2.0 - 1.0;
    v += a * sqrt(n * n + 0.012);
    p = ROT * p * 2.03 + 1.7;
    a *= 0.5;
  }
  return v;
}
// how much cloud at a point; up says how high in its heap, and form how proud of the creases round it
float dens(vec2 s, out float up, out float form){
  vec2 cq = cloudCover(s);
  up = smoothstep(-0.35, 0.45, cq.y);
  float m = smoothstep(0.04, 0.3, cq.x);
  vec2 W = cloudWarp(s);
  // large billows build the crown, small ones roughen it; the base stays level and plainer
  float big = billow(W * 1.1 + 3.0), small = billow(W * 3.1 + 11.0), wisp = fbm3(W * 9.0 + 5.0);
  form = smoothstep(0.3, 0.62, big) * 0.6 + smoothstep(0.3, 0.62, small) * 0.4;
  return cq.x - 0.5 + ((fbm5(W) - 0.5) * 0.7 + (big - 0.47) * 0.95 * (0.35 + 0.65 * up)
       + (small - 0.47) * 0.34 * (0.3 + 0.7 * up) + (wisp - 0.5) * 0.1) * m;
}
void main(){
  vec2 s = sceneCoord();
  // long thin bands low in the sky, which the evening lights from beneath
  float b = fbm3(vec2((s.x + uDrift) * 2.2, s.y * 26.0));
  float band = smoothstep(0.46, 0.82, b) * smoothstep(0.44, 0.54, s.y) * fall(0.6, 0.78, s.y);
  float up, up2, form, form2;
  float D = dens(s, up, form);
  if (D <= 0.0) { outColor = vec4(0.0, 0.0, band, 1.0); return; }
  // the edge: feathered wide under the base and wherever the air is unsettled, closer on the crown
  float feather = mix(0.15, 0.045, up) * (0.45 + 1.1 * fbm3(cloudWarp(s) * 0.8 + 31.0));
  float a = smoothstep(0.0, feather, D);
  // lit where the cloud thins toward the light (from above, and from the sun's side), shaded where more
  // cloud lies that way
  vec2 L = normalize(vec2((SUN.x - s.x) * 0.8, 1.0));
  float lit = smoothstep(-0.14, 0.14, D - dens(s + L * 0.03, up2, form2));
  float od = 0.0, t = 0.0, stp = 0.02;
  for (int i = 0; i < 4; i++) {
    t += stp;
    od += max(cloudCover(s + L * t).x - 0.35, 0.0) * stp;
    stp *= 1.6;
  }
  float T = exp(-od * 14.0);
  float light = clamp(0.1 + lit * 0.46 + T * 0.3 + fall(0.0, 0.25, D) * 0.12, 0.0, 1.0) * (0.72 + 0.28 * up);
  // the creases between billows lie a little in shade, most on the crown where the forms are plainest
  light *= 0.78 + 0.3 * mix(0.75, form, 0.35 + 0.65 * up);
  outColor = vec4(light * a, a, band, 1.0);
}`;

/* One mountain at a time, back to front, each laid over the last: little fine relief, a lot of air. Each
   has a program of its own, holding only its own shape, so all five compile quickly and side by side. */
const rangeFS = (which: number) => /* glsl */ `${BAKE_HEAD}
#define M ${which}
uniform vec3 uFace;               // its ridges: seed, how many, how strongly they turn the light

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
  return b + (crag(x * 10.0, 1.3) * 0.05 + (fbm3(vec2(x * 3.2, 4.0)) - 0.5) * 0.09) * sh;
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
  return max(b, FIELD - 0.02) + (crag(x * 11.0, 7.0) * 0.05 + (fbm3(vec2(x * 4.0, 2.0)) - 0.5) * 0.07) * sh;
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
float baseOf(float x){
#if M == 0
  return leftBase(x);
#elif M == 1
  return rightBase(x);
#elif M == 2
  return backBase(x);
#else
  return hillBase(x);
#endif
}

// the noise again, blended here in full precision: the graphics card blends a texture in 256 steps, too
// coarse for the slopes taken from it below (they would show as fine contour lines across the faces)
float nzp(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  ivec2 a = ivec2(i) & 255, b = (a + 1) & 255;
  float v00 = texelFetch(uNoise, a, 0).r, v10 = texelFetch(uNoise, ivec2(b.x, a.y), 0).r;
  float v01 = texelFetch(uNoise, ivec2(a.x, b.y), 0).r, v11 = texelFetch(uNoise, b, 0).r;
  return mix(mix(v00, v10, f.x), mix(v01, v11, f.x), f.y);
}
// the forms of a face, branching like a tree: main ridges run down from the skyline, side spurs branch
// off each crest and angle down its flanks. Returns a height for lighting; the ridge profile in h, and
// how near the main crest in g (1 on it)
float spurB(vec2 s, float dd, float seed, float F, float sl, out float h, out float g){
  float xs = s.x + min(dd, 0.3) * sl * 0.35 + (nzp(vec2(s.y * 7.0 + seed, seed + 2.0)) - 0.5) * 0.03 * smoothstep(0.0, 0.1, dd);
  float n1 = nzp(vec2(xs * F + seed, seed));
  g = 1.0 - abs(n1 * 2.0 - 1.0);
  float p = 1.0 - g;
  float v = dd * 24.0 - p * 1.6 + sign(n1 - 0.5) * 0.37;
  float g2 = 1.0 - abs(nzp(vec2(v + seed * 1.7, xs * F * 0.9 + seed + 3.0)) * 2.0 - 1.0);
  float prom = 0.6 + 0.4 * nzp(vec2(xs * F * 0.33 + seed + 9.0, seed + 1.0));
  h = g * 0.62 * prom + g2 * sin(clamp(p, 0.0, 1.0) * 3.14159) * 0.3 * smoothstep(0.02, 0.1, dd);
  // a little finer ground, stretched down the fall line
  vec2 r = vec2(xs * F * 4.0, dd * F * 1.4);
  h += (1.0 - abs(nzp(r + vec2(seed * 3.0, seed)) * 2.0 - 1.0)) * 0.03 * smoothstep(0.01, 0.06, dd);
  return h * smoothstep(0.0, 0.05, dd);
}
// the face's normal: the whole mountain turned toward its side, tilted by its ridges
vec3 faceNormal(vec2 s, float seed, float F, float A, out float h, out float g){
  float sl = clamp((baseOf(s.x + 0.1) - baseOf(s.x - 0.1)) / 0.2, -1.4, 1.4);
  float e = 0.004, h1, g1;
  // how far below the mountain's broad shape: worked out once, and stepped along its slope for the neighbours
  float dd = baseOf(s.x) - s.y;
  float B = spurB(s, max(dd, 0.0), seed, F, sl, h, g);
  float Bx = spurB(s + vec2(e, 0.0), max(dd + sl * e, 0.0), seed, F, sl, h1, g1);
  float By = spurB(s + vec2(0.0, e), max(dd - e, 0.0), seed, F, sl, h1, g1);
  return normalize(vec3(-sl * 0.55 - (Bx - B) / e * A, 0.35 - (By - B) / e * A, 1.0));
}
// a forested face: canopy in sun and in shade (the shade lifted by light from the sky, so the forms still
// read inside it), a soft mottle of crowns, grey rock on the crests
vec3 forestFace(vec2 s, vec3 n, float h, float g, vec3 L, float fc, float spk, vec3 litF, vec3 shadeF, vec3 litR, vec3 shadeR, float rockAmt, out float dif){
  L = normalize(L);
  dif = dot(n, L);
  float sky = max(dot(n, normalize(vec3(-L.x * 0.6, 0.6, 0.55))), 0.0);
  float lit = smoothstep(-0.05, 0.35, dif);
  vec2 P = ROT * (s * vec2(fc, fc * 1.25));
  float c1 = nz(P);
  float hi = clamp((c1 - nz(P - vec2(sign(L.x) * 0.4, 0.3))) * 1.6, -1.0, 1.0);
  float tex = 1.0 - spk * 0.3 + spk * (c1 * 0.4 + max(hi, 0.0) * 0.3 * lit + min(hi, 0.0) * 0.2);
  vec3 warm = mix(litF, vec3(0.74, 0.64, 0.32), smoothstep(0.45, 0.85, dif) * 0.6);
  vec3 c = mix(shadeF * (0.6 + 0.9 * sky), warm, lit) * tex;
  float rm = smoothstep(0.9, 0.99, g) * rockAmt * smoothstep(0.35, 0.65, nz(s * vec2(60.0, 25.0)));
  c = mix(c, mix(shadeR * (0.6 + 0.7 * sky), litR, lit), rm);
  return c * (0.7 + 0.3 * smoothstep(0.0, 0.25, h));
}
// the evening air the mountains stand back in: warm low down, pale blue higher
vec3 haze(float y){ return mix(vec3(1.0, 0.82, 0.68), vec3(0.72, 0.78, 0.9), smoothstep(0.42, 0.85, y)); }
// mist lying in the valleys and across the faces
float mist(vec2 s, float fx, float fy){ return 0.5 + 0.5 * fbm3(vec2(s.x * fx, s.y * fy)); }

vec3 farRange(vec2 s, float top){
  float g = exp(-abs(s.x - SUN.x) * 4.0);
  vec3 c = mix(vec3(0.76, 0.69, 0.79), vec3(1.0, 0.84, 0.66), smoothstep(top - 0.05, top, s.y) * 0.3 + g * 0.55);
  return mix(c, vec3(1.0, 0.82, 0.66), fall(0.0, 0.1, s.y - FIELD) * mist(s, 3.0, 18.0) * 0.5);
}
// the right range, well back in the air: the faces turned toward the sun lit rose, the rest in soft
// violet shade, haze over all of it and mist pooled at its foot
vec3 rightRange(vec2 s, float top, vec3 n, float h, float g){
  float dif;
  vec3 c = forestFace(s, n, h, g, vec3(-0.95, 0.25, -0.1), 300.0, 0.14, vec3(0.86, 0.66, 0.56), vec3(0.3, 0.3, 0.44), vec3(1.0, 0.78, 0.68), vec3(0.36, 0.34, 0.48), 0.5, dif);
  c += vec3(1.0, 0.75, 0.55) * fall(0.0, 0.005, top - s.y) * smoothstep(0.1, 0.6, dif) * 0.3;
  c = mix(c, haze(s.y), 0.52 + 0.16 * smoothstep(0.6, 0.42, s.y));
  c = mix(c, vec3(0.98, 0.88, 0.84), smoothstep(0.55, 0.43, s.y) * (0.5 + 0.3 * fbm3(vec2(s.x * 5.0, s.y * 14.0))));
  return mix(c, vec3(1.0, 0.82, 0.66), fall(0.0, 0.1, s.y - FIELD) * 0.5);
}
// the forested foothills in front of it, nearer and greener, their feet in the evening haze
vec3 hillRange(vec2 s, float top, vec3 n, float h, float g){
  float dif;
  vec3 c = forestFace(s, n, h, g, vec3(-0.95, 0.25, -0.1), 260.0, 0.25, vec3(0.5, 0.52, 0.28), vec3(0.14, 0.18, 0.23), vec3(0.8, 0.66, 0.56), vec3(0.25, 0.25, 0.32), 0.2, dif);
  c += vec3(1.0, 0.75, 0.5) * fall(0.0, 0.004, top - s.y) * smoothstep(0.1, 0.6, dif) * 0.3;
  c = mix(c, haze(s.y), 0.4);
  return mix(c, vec3(1.0, 0.84, 0.7), fall(0.0, 0.07, s.y - FIELD) * 0.6);
}
// the long ridge behind the temple, running down into the sun: soft and far
vec3 backRange(vec2 s, float top, vec3 n){
  float dif = dot(n, normalize(vec3(0.95, 0.25, -0.1)));
  vec3 c = mix(vec3(0.46, 0.44, 0.58), vec3(0.98, 0.78, 0.66), smoothstep(0.0, 0.55, dif));
  c = mix(c, haze(s.y), 0.6);
  return mix(c, vec3(1.0, 0.82, 0.66), fall(0.0, 0.1, s.y - FIELD) * 0.55);
}
// the near mountain on the left, one massive forested form: broad ridges lit gold-green along their
// sunward faces with blue-green shade in the gullies, grey rock high up and a little snow at the summit,
// a band of mist lying across it and the evening air over all
vec3 leftRange(vec2 s, float top, vec3 n, float h, float g){
  float dif;
  vec3 c = forestFace(s, n, h, g, vec3(0.95, 0.25, -0.5), 130.0, 0.4, vec3(0.44, 0.49, 0.22), vec3(0.12, 0.18, 0.22), vec3(0.82, 0.7, 0.58), vec3(0.22, 0.23, 0.3), 0.3 + 0.6 * smoothstep(0.62, 0.85, s.y), dif);
  float snow = smoothstep(0.85, 0.94, s.y) * smoothstep(0.5, 0.8, h) * smoothstep(0.45, 0.7, nz(s * vec2(70.0, 30.0)));
  c = mix(c, mix(vec3(0.7, 0.72, 0.84), vec3(1.0, 0.94, 0.9), smoothstep(0.0, 0.5, dif)), snow * 0.8);
  c = mix(c, vec3(0.6, 0.55, 0.5), smoothstep(0.3, 0.05, h) * fall(0.0, 0.09, s.y - FIELD - 0.01) * 0.3);
  c += vec3(1.0, 0.75, 0.5) * fall(0.0, 0.005, top - s.y) * smoothstep(0.1, 0.6, dif) * 0.25;
  float band = exp(-sq((s.y - 0.57 - 0.04 * nz(vec2(s.x * 3.0, 2.0))) / 0.05));
  band *= smoothstep(0.3, 0.7, fbm3(vec2(s.x * 4.0, s.y * 9.0)));
  c = mix(c, vec3(0.9, 0.87, 0.9), band * 0.5);
  c = mix(c, haze(s.y), 0.26 + 0.24 * smoothstep(0.75, 0.42, s.y));
  return mix(c, vec3(1.0, 0.82, 0.66), fall(0.0, 0.13, s.y - FIELD) * 0.5);
}

void main(){
  vec2 s = sceneCoord();
  float aa = 1.2 * PX;
  float top = 0.0;
#if M == 0
  if (s.x < 0.1) top = leftTop(s.x);
#elif M == 1
  if (s.x > 0.25) top = rightTop(s.x);
#elif M == 2
  if (s.y < 0.68 && s.x < 0.35) top = backTop(s.x);
#elif M == 3
  if (s.x > 0.4 && s.y < 0.56) top = hillTop(s.x);
#else
  if (s.y < FIELD + 0.09) top = farTop(s.x);
#endif
  float a = smoothstep(top + aa, top - aa, s.y);
  if (a <= 0.0 || s.y < FIELD - 0.01) { outColor = vec4(0.0); return; }
#if M == 4
  vec3 c = farRange(s, top);
#else
  float h, g;
  vec3 n = faceNormal(s, uFace.x, uFace.y, uFace.z, h, g);
#if M == 0
  vec3 c = leftRange(s, top, n, h, g);
#elif M == 1
  vec3 c = rightRange(s, top, n, h, g);
#elif M == 2
  vec3 c = backRange(s, top, n);
#else
  vec3 c = hillRange(s, top, n, h, g);
#endif
#endif
  outColor = vec4((c + dither()) * a, a);
}`;

/* The pond's and the stream's shape, shared by the ground and the water's map (the grass layer rebuilds
   the same shapes, so nothing grows in the water). */
const WATER_GLSL = /* glsl */ `
float sideL(float y){ return -0.06 - (POND - y) * 0.8; }
float sideR(float y){ return 0.4 + (POND - y) * 0.32; }
// bays and spits along the pond's sides, shrinking with distance
vec2 pondWobble(float y){
  float sc = FIELD - y;
  float g = 1.0 / max(sc, 0.02);
  return vec2((fbm3(vec2(g * 0.45, 1.0)) - 0.5) * 1.1 + (nz(vec2(g * 2.2, 3.0)) - 0.5) * 0.4,
              (fbm3(vec2(g * 0.4, 5.0)) - 0.5) * 1.1 + (nz(vec2(g * 2.0, 8.0)) - 0.5) * 0.4) * sc;
}
float shoreFar(float x){ return POND + (fbm3(vec2(x * 7.0, 2.0)) - 0.5) * 0.012 + 0.003 * sin(x * 13.0); }
`;

/* The ground under the grass, the stream's soft banks and the wet margins (uMode 0); or the water's map:
   how much water, how much of it is the stream, how near its edge (uMode 1). */
const GROUND_FS = /* glsl */ `${BAKE_HEAD}
${WATER_GLSL}
uniform float uMode;
// the shaded depths between the blades, dark in front; far off, where the blades are too small to see,
// the meadow becomes a warm sheet of light, brightest toward the sun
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
void main(){
  vec2 s = sceneCoord();
  float soft = 1.5 * PX;
  float a = smoothstep(FIELD + 0.6 * PX, FIELD - 0.6 * PX, s.y);
  if (a <= 0.0) { outColor = vec4(0.0); return; }
  float far = shoreFar(s.x);
  vec2 wob = pondWobble(s.y);
  float L = sideL(s.y) + wob.x, R = sideR(s.y) + wob.y;
  float pm = s.y > far + soft ? 0.0 : smoothstep(L - soft, L + soft, s.x) * smoothstep(R + soft, R - soft, s.x) * smoothstep(far + soft, far - soft, s.y);
  // how far outside the pond (> 0), or inside it (< 0), on the screen
  vec2 ed = vec2(max(L - s.x, s.x - R), (s.y - far) * 3.0);
  float pd = max(ed.x, ed.y) < 0.0 ? max(ed.x, ed.y) : length(max(ed, 0.0));
  // and the stream: on the ground, so its width closes with distance as the meadow does
  float z = 1.0 / max(FIELD - s.y, 1e-3);
  float sw = abs(s.x * z - streamX(z)) - streamW(z);
  float sd = sw / z;
  float sm = smoothstep(soft, -soft, sd);
  float edge = min(pd, sd);
  float margin = 0.006 + (FIELD - s.y) * 0.03;
  if (uMode > 0.5) {
    outColor = vec4(max(pm, sm), sm * (1.0 - pm), fall(0.0, margin, -edge), 0.0);
    return;
  }
  vec3 c = groundUnder(s);
  // the stream's banks: the grass thins to damp earth and a few stones, darker and wet at the water
  float bank = fall(0.0, 0.2, sw) * fall(7.0, 8.4, z);
  float grit = nz(vec2(s.x * z * 26.0, z * 26.0));
  vec3 earth = mix(vec3(0.15, 0.115, 0.065), vec3(0.3, 0.24, 0.13), smoothstep(0.3, 0.7, nz(vec2(s.x * z * 5.0, z * 5.0))));
  earth = mix(earth, vec3(0.46, 0.42, 0.36), smoothstep(0.78, 0.9, grit) * fall(0.0, 0.1, sw));
  c = mix(c, earth, bank * bank * 0.85);
  c *= 1.0 - 0.3 * fall(0.0, margin, edge);
  outColor = vec4((c + dither()) * a, a);
}`;

/* One row of trees: crowns of different sizes merged into masses, dark in their own shade, leaf clusters
   breaking the edge, a warm rim on the side toward the sun; far rows go pale and blue in the air. */
const GROVE_FS = /* glsl */ `${BAKE_HEAD}
uniform vec4 uRow;                // from x, to x, the ground it stands on, its height
uniform vec3 uKind;               // crown width, seed, how much air lies over it
void main(){
  vec2 s = sceneCoord();
  float x0 = uRow.x, x1 = uRow.y, base = uRow.z, height = uRow.w, cw = uKind.x, seed = uKind.y;
  outColor = vec4(0.0);
  if (s.x < x0 - 2.0 * cw || s.x > x1 + 2.0 * cw || s.y < base - 0.022 || s.y > base + height * 1.5 + cw * 1.2) return;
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
  if (wsum < 0.06) return;
  float F = log(wsum) / 9.0;
  nrm /= wsum;
  vec2 lp = s / cw;
  float leaf = fbm3(lp * 3.6 + seed);
  float Fe = F + (leaf - 0.5) * 0.5 + (nz(lp * 10.0 + seed * 2.0) - 0.5) * 0.14;
  float a = smoothstep(0.0, 1.6 * PX / cw, Fe);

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
  c = mix(c, vec3(0.8, 0.66, 0.74), uKind.z);

  // grass stands in front of their feet, and the field lies in their shade
  float blade = nz(vec2(s.x * 260.0, seed)) * 0.6 + nz(vec2(s.x * 110.0, seed + 3.0)) * 0.4;
  float foot = smoothstep(base - 0.003, base + 0.002 + 0.006 * blade, s.y);
  a *= foot;
  float sh = (1.0 - foot) * smoothstep(-0.2, 0.2, F) * fall(0.0, 0.014, base - s.y) * 0.5;
  vec4 o = over(vec4(c, a), vec4(vec3(0.03, 0.035, 0.03), sh));
  outColor = vec4((o.rgb + dither()) * o.a, o.a);
}`;

/* The temple (uMode 0), or only the light in its windows (uMode 1), which the frame shader turns up as
   the evening comes on. */
const TEMPLE_FS = /* glsl */ `${BAKE_HEAD}
uniform float uMode;
// a storey: red walls between dark columns, warm light in the openings, the eave's shadow along the top,
// the sunward corner catching the light
vec4 storey(vec2 p, float y0, float y1, float hw, float aa, float rail){
  float ax = abs(p.x);
  if (p.y < y0 || p.y > y1 || ax > hw + aa) return vec4(0.0);
  float u = (p.y - y0) / (y1 - y0);
  float xn = p.x / hw;
  float bx = fract((xn * 0.5 + 0.5) * 5.0);
  float colm = smoothstep(0.12, 0.03, bx) + smoothstep(0.88, 0.97, bx);
  vec3 c = mix(vec3(0.2, 0.065, 0.05), vec3(0.44, 0.15, 0.08), smoothstep(-0.7, 0.9, xn));
  float win = smoothstep(0.2, 0.25, bx) * smoothstep(0.8, 0.75, bx) * smoothstep(0.16, 0.22, u) * smoothstep(0.84, 0.78, u);
  float lamp = (0.7 + 0.3 * smoothstep(0.2, 0.8, u)) * win * 0.9;
  c = mix(c, vec3(1.0, 0.72, 0.36) * 0.75 * (0.7 + 0.3 * smoothstep(0.2, 0.8, u)), win * 0.9);
  c = mix(c, vec3(0.11, 0.04, 0.03), colm);
  lamp *= 1.0 - clamp(colm, 0.0, 1.0);
  if (rail > 0.5 && u < 0.26) {
    c = vec3(0.15, 0.055, 0.04) * (0.6 + 0.4 * smoothstep(0.32, 0.46, abs(fract(p.x * 160.0) - 0.5)));
    c = mix(c, vec3(0.5, 0.22, 0.12), smoothstep(0.17, 0.21, u) * smoothstep(0.27, 0.23, u));
    lamp = 0.0;
  }
  float eave = 0.5 + 0.5 * smoothstep(1.0, 0.5, u);
  c *= eave;
  c += vec3(1.0, 0.6, 0.3) * smoothstep(0.82, 1.0, xn) * 0.3 * (1.0 - win);
  if (uMode > 0.5) c = vec3(lamp * eave);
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
  if (uMode > 0.5) c = vec3(0.0);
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
  if (uMode > 0.5) o.rgb = vec3(0.0);
  return o;
}
void main(){
  vec2 s = sceneCoord();
  vec2 p = (s - vec2(-0.09, FIELD - 0.012)) / 1.22;
  outColor = vec4(0.0);
  if (abs(p.x) > 0.14 || p.y < -0.014 || p.y > 0.2) return;
  float aa = PX / 1.22;
  vec4 o = vec4(0.0);
  // its shadow on the grass, thrown forward and away from the low sun
  if (p.y < 0.002) o = vec4(vec3(uMode > 0.5 ? 0.0 : 0.03), exp(-sq((p.x + 0.025) / 0.12)) * fall(0.0, 0.012, -p.y) * 0.6);
  o = over(podium(p, aa), o);
  o = over(storey(p, 0.016, 0.05, 0.062, aa, 0.0), o);
  o = over(roof(p, 0.046, 0.11, 0.028, aa), o);
  o = over(storey(p, 0.068, 0.094, 0.046, aa, 1.0), o);
  o = over(roof(p, 0.09, 0.084, 0.024, aa), o);
  o = over(storey(p, 0.11, 0.128, 0.032, aa, 1.0), o);
  o = over(roof(p, 0.125, 0.064, 0.04, aa), o);
  // the spire: a mast of rings and a jewel
  float mast = smoothstep(0.0024 + aa, 0.0024 - aa, abs(p.x)) * step(0.15, p.y) * step(p.y, 0.192);
  float rings = smoothstep(0.0055 + aa, 0.0055 - aa, abs(p.x)) * step(0.158, p.y) * step(p.y, 0.178) * smoothstep(0.35, 0.5, fract(p.y / 0.004));
  float jewel = smoothstep(0.0045 + aa, 0.0045 - aa, length(vec2(p.x, (p.y - 0.195) * 0.8)));
  vec3 spc = vec3(0.22, 0.15, 0.13) + vec3(1.0, 0.65, 0.35) * smoothstep(0.0, 0.005, p.x) * 0.4;
  o = over(vec4(uMode > 0.5 ? vec3(0.0) : spc, max(max(mast, rings), jewel)), o);
  if (uMode > 0.5) { outColor = vec4(0.0, 0.0, 0.0, o.r * o.a * 0.9); return; }
  // it stands a little way off: a breath of the evening air over it
  o.rgb = mix(o.rgb, vec3(0.95, 0.7, 0.64), 0.1);
  outColor = vec4(o.rgb * o.a, o.a);
}`;

// ---------------------------------------------------------------- every frame: lay the pictures together

// the sky's own colour and the bare meadow: all the engine's backdrop draws, and what shows in the first
// moment, before any picture has been painted
const SKY_GLSL = /* glsl */ `
float dusk(){ return smoothstep(0.5, 1.0, uScroll); }
vec3 skyBase(vec2 s){
  float sd = length((s - SUN) * vec2(0.8, 1.25));
  float h = clamp((s.y - FIELD) / (1.0 - FIELD), 0.0, 1.0);
  // gold at the horizon, through a pale warm band, to a clean blue overhead; warmer all round the sun
  vec3 c = mix(vec3(1.0, 0.86, 0.64), vec3(0.98, 0.85, 0.74), smoothstep(0.0, 0.25, h));
  c = mix(c, vec3(0.7, 0.8, 0.92), smoothstep(0.12, 0.55, h));
  c = mix(c, vec3(0.4, 0.6, 0.88), smoothstep(0.45, 1.05, h));
  // at dusk the sun has gone: an ember band along the horizon, rose above it, deep blue overhead
  float dk = dusk();
  vec3 d = mix(vec3(1.0, 0.66, 0.4), vec3(0.94, 0.62, 0.56), smoothstep(0.0, 0.24, h));
  d = mix(d, vec3(0.52, 0.5, 0.7), smoothstep(0.12, 0.62, h));
  d = mix(d, vec3(0.25, 0.31, 0.56), smoothstep(0.5, 1.1, h));
  c = mix(c, d, dk * 0.85);
  float g = 1.0 - 0.45 * dk;
  c = mix(c, vec3(1.0, 0.9, 0.7), exp(-sd * 2.2) * 0.55 * g);
  c = mix(c, vec3(1.0, 0.95, 0.8), exp(-sd * 5.0) * 0.7 * g);
  return c + vec3(1.0, 0.88, 0.62) * exp(-sd * 15.0) * 0.5 * g;
}
// the meadow before its picture has been painted: the same light, without the detail
vec3 groundPlain(vec2 s){
  float d = FIELD - s.y;
  vec3 c = mix(vec3(0.05, 0.06, 0.022), vec3(0.34, 0.29, 0.1), smoothstep(0.3, 0.02, d));
  c = mix(c, mix(vec3(0.72, 0.56, 0.26), vec3(1.0, 0.8, 0.46), exp(-abs(s.x - SUN.x) * 1.8)), smoothstep(0.035, 0.004, d));
  return mix(c, vec3(1.0, 0.78, 0.56), (1.0 - smoothstep(0.0, 0.03, d)) * 0.5);
}
`;

/* The engine's backdrop: a few lines, so it compiles at once and the scene is on the screen without
   waiting for anything. It draws the sky and the bare meadow until the full picture below is ready to be
   laid over it, and nothing after that. */
const UNDER = /* glsl */ `
${PLACE}
uniform float uCovered;           // 1 once the scene's own shader draws the whole picture over this one
${SKY_GLSL}
void main(){
  if (uCovered > 0.5) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec2 s = sceneCoord();
  vec3 col = s.y < FIELD ? groundPlain(s) : skyBase(s);
  col += vec3(1.0, 0.55, 0.3) * uWarm * 0.08 * exp(-length(s - SUN) * 2.5);
  gl_FragColor = vec4(finish(col), 1.0);
}
`;

// what the engine gives its own backdrop, given again to the scene's shaders (which are WebGL2, so every
// texture is read at a fixed level and none of the reads slows the compiler down)
const FRAME_HEAD = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform sampler2D uNoise;
uniform float uView;
uniform vec3 uMul;
uniform vec3 uAdd;
uniform float uWarm;
uniform float uScroll;
out vec4 outColor;
const mat2 ROT = mat2(0.8, 0.6, -0.6, 0.8);
${PLACE}
vec4 cell(vec2 c){ return textureLod(uNoise, (c + 0.5) / 256.0, 0.0); }
float nz(vec2 p){
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return textureLod(uNoise, (i + f + 0.5) / 256.0, 0.0).r;
}
float fbm3(vec2 p){
  float a = 0.5, v = 0.0;
  for (int i = 0; i < 3; i++) { v += a * nz(p); p = ROT * p * 2.03; a *= 0.5; }
  return v / 0.875;
}
float fall(float a, float b, float x){ return 1.0 - smoothstep(a, b, x); }
vec2 seg(vec2 p, vec2 a, vec2 b){
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return vec2(length(pa - ba * h), h);
}
// the time of day and the soft lens, as the engine's own backdrop has them
vec3 graded(vec3 col){
  col = col * uMul + uAdd;
  vec2 uv = gl_FragCoord.xy / uRes;
  return col * (1.0 - 0.15 * pow(clamp(length((uv - 0.5) * vec2(1.0, 0.85)) * 1.3, 0.0, 1.0), 2.4));
}
`;

/* The whole picture, every frame: three texture reads for what was painted once, and the few things that
   move. */
const FRAME_FS = /* glsl */ `${FRAME_HEAD}
${BIRDS_GLSL}
uniform vec4 uTrail[${TRAIL}];    // the rings the pointer leaves on water: x, y, age in seconds, strength
uniform sampler2D uLand;          // mountains, trees, temple, ground: painted once
uniform sampler2D uData;          // water, how much of it stream, how near its edge; the temple's window light
uniform sampler2D uCloud;         // the clouds' light and cover, and the evening's bands
uniform vec4 uBake;               // 1 once the land is painted; the clouds; how far the clouds have drifted since painted; 1 once the water is known
uniform vec2 uCloudMap;           // the cloud picture's left edge in the scene, and its width
${SKY_GLSL}
vec2 sceneCoord(){ return vec2((gl_FragCoord.x - 0.5 * uRes.x) / uRes.y + uView, gl_FragCoord.y / uRes.y); }
// a few soft, broken shafts of light fanning up from behind the far range
float shafts(vec2 s){
  vec2 d = s - SUN;
  float ang = atan(d.x, d.y);
  float r = length(d);
  float sh = smoothstep(0.5, 0.85, nz(vec2(ang * 2.6 + 4.0, 1.5)));
  sh *= smoothstep(0.3, 0.75, fbm3(vec2(ang * 8.0 + 2.0, r * 4.0 - uTime * 0.03)));
  return sh * exp(-r * 2.2) * smoothstep(0.0, 0.1, d.y);
}
vec2 landUV(vec2 q){ return vec2((q.x - uView) * uRes.y / uRes.x + 0.5, q.y); }

// everything that stands above the field, seen directly or in the water: sky, clouds, birds, and the
// painted land over them
vec3 sceneAt(vec2 q){
  vec3 sk = skyBase(q);
  float ev = smoothstep(0.25, 0.6, uScroll), dk = dusk();
  float near = exp(-length((q - SUN) * vec2(0.8, 1.25)) * 2.0);
  vec4 cd = textureLod(uCloud, vec2((q.x + uBake.z - uCloudMap.x) / uCloudMap.y, (q.y - 0.4) / 0.6), 0.0) * uBake.y;
  // toward evening, long bands low in the sky, lit from beneath
  sk = mix(sk, mix(vec3(0.62, 0.44, 0.58), vec3(1.0, 0.66, 0.42), near * 0.8 + 0.2), cd.b * ev * 0.5);
  // the clouds: white in the day's last light, then orange with violet shade, then ember-lit slate
  vec3 litC = mix(mix(vec3(1.0, 0.97, 0.93), vec3(1.0, 0.86, 0.72), near), vec3(1.0, 0.74, 0.52), ev * 0.7);
  vec3 shadC = mix(mix(vec3(0.62, 0.67, 0.8), vec3(0.78, 0.7, 0.75), near), vec3(0.6, 0.46, 0.6), ev * 0.6);
  litC = mix(litC, vec3(1.0, 0.66, 0.54), dk * 0.55);
  shadC = mix(shadC, vec3(0.47, 0.41, 0.62), dk * 0.7);
  float k = 1.0 - smoothstep(0.74, 0.5, q.y) * 0.3;
  sk = sk * (1.0 - cd.g * k) + (shadC * (cd.g - cd.r) + litC * cd.r) * k;
  sk += vec3(1.0, 0.82, 0.58) * shafts(q) * 0.07 * (1.0 - 0.6 * dk);
  sk = drawBirds(q, sk, vec3(0.3, 0.18, 0.22), 0.8);
  vec2 uv = landUV(q);
  vec4 land = textureLod(uLand, uv, 0.0);
  // the temple's windows warm as the light goes
  land.rgb += vec3(1.0, 0.72, 0.36) * textureLod(uData, uv, 0.0).a * uBake.w * 0.95 * smoothstep(0.45, 1.0, uScroll);
  land *= uBake.x;
  return sk * (1.0 - land.a) + land.rgb;
}

void main(){
  vec2 s = sceneCoord();
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 q = s;
  float crest = 0.0, pm = 0.0;
  vec4 dat = vec4(0.0);
  bool low = s.y < FIELD;
  // the water's moving surface
  float dd = max(POND - s.y, 0.0);
  float z = 1.0 / (dd + 0.04);
  float calm = smoothstep(0.0, 0.06, dd);   // far off the water lies glassy
  float f1 = 0.0;
  if (low) {
    dat = textureLod(uData, uv, 0.0) * uBake.w;
    pm = dat.r * uBake.x;
  }
  if (pm > 0.0) {
    // where in the scene above a point of the water looks, bent by ripples and the pointer's rings
    vec2 off = vec2(0.0);
    for (int i = 0; i < ${TRAIL}; i++) {
      vec4 tr = uTrail[i];
      if (tr.w <= 0.0) break;
      vec2 d = (s - tr.xy) * vec2(1.0, 1.0 / (0.25 + 1.6 * max(POND - tr.y, 0.0)));
      float r = length(d);
      float R = 0.004 + tr.z * 0.1;
      float env = exp(-sq((r - R) / (0.014 + tr.z * 0.02))) * exp(-tr.z * 1.2) * tr.w;
      float wave = sin((r - R) * 160.0) * env;
      off += d / (r + 1e-4) * wave * 0.007;
      crest += wave;
    }
    float w1 = fbm3(vec2(s.x * z * 0.8 + uTime * 0.02, z * 2.6 - uTime * 0.22));
    float w2 = nz(vec2(s.x * z * 2.5 - uTime * 0.05, z * 9.0 - uTime * 0.6));
    // the stream runs: its ripples follow its bed toward the pond
    float zw = 1.0 / max(FIELD - s.y, 0.02);
    f1 = nz(vec2((s.x * zw - streamX(zw)) * 6.0, zw * 2.4 + uTime * 0.55));
    float rip = (w1 - 0.5) + (w2 - 0.5) * 0.35 * calm + (f1 - 0.5) * 0.9 * dat.g;
    q = vec2(s.x + off.x + rip * 0.004 * calm, 2.0 * (POND + 0.012) - s.y + rip * (0.003 + dd * 0.045) * calm + off.y);
  }
  vec3 col = sceneAt(q);
  if (low) {
    vec3 ground = mix(groundPlain(s), textureLod(uLand, uv, 0.0).rgb, uBake.x);
    if (pm > 0.0) {
      float brook = dat.g;
      // the water: what it reflects, its own darkness, the sun's glitter, the rings' crests
      vec3 w = col * vec3(0.84, 0.78, 0.8);
      // wind-roughened bands lose the picture into a soft sheen of sky
      float sheen = fbm3(vec2(s.x * z * 0.18 - uTime * 0.015, z * 0.45 + 2.0));
      w = mix(w, vec3(0.98, 0.74, 0.64), smoothstep(0.55, 0.8, sheen) * 0.25 * calm);
      // the stream is shallow and broken, so it holds the open sky more than the mountain over it
      w = mix(w, skyBase(vec2(-0.5, 0.72)) * vec3(0.8, 0.76, 0.8), brook * 0.6);
      // the water's own darkness shows through nearer, where we look down into it
      w = mix(w, vec3(0.14, 0.12, 0.18), smoothstep(0.04, 0.38, dd) * 0.36 * (1.0 - 0.75 * brook));
      // glitter on the sun's path, and small glints riding the stream's current
      vec2 gg = vec2(s.x * z * 5.0, z * 3.5 - uTime * 0.35);
      float glit = smoothstep(0.8, 0.97, nz(gg)) * smoothstep(0.5, 0.9, nz(gg * 1.7 + 4.0));
      w += vec3(1.0, 0.88, 0.64) * glit * exp(-abs(s.x - SUN.x) / (0.03 + dd * 0.35)) * 0.6 * smoothstep(0.015, 0.06, dd);
      float zw = 1.0 / max(FIELD - s.y, 0.02);
      float f2 = nz(vec2((s.x * zw - streamX(zw)) * 15.6 + 3.0, zw * 5.0 + uTime * 1.65));
      w += vec3(1.0, 0.93, 0.8) * smoothstep(0.66, 0.9, f1) * smoothstep(0.3, 0.75, f2) * brook * 0.5 * (1.0 - 0.5 * dusk());
      w += vec3(1.0, 0.9, 0.7) * max(crest, 0.0) * 0.14;
      w -= vec3(0.06) * max(-crest, 0.0);
      // a dark wet margin, and the bed showing, where the water meets the bank
      w = mix(w, vec3(0.16, 0.13, 0.08), dat.b * brook * 0.45);
      w *= 1.0 - 0.28 * dat.b;
      ground = mix(ground, w, pm);
    }
    col = ground;
  }
  col += vec3(1.0, 0.55, 0.3) * uWarm * 0.08 * exp(-length(s - SUN) * 2.5);
  col = graded(col) + (cell(floor(gl_FragCoord.xy)).a - 0.5) * 0.022;
  outColor = vec4(col, 1.0);
}`;

// ---------------------------------------------------------------- swans

const SWANS = 5;

/* A swan and the water round it, one small card each: a low white body with the wings folded high
   behind, the neck's S, a small head and an orange bill; cool shade beneath and the sun's warmth on the
   side toward it; a broken reflection under it and a faint wake behind. */
const SWAN_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aSwan;    // x, y at the waterline, which way it faces (-1..1, 0 end on), its length
layout(location = 2) in vec2 aMore;    // how fast it swims, its own clock
uniform vec2 uCam;                     // aspect, view
out vec2 vP;
flat out vec4 vSwan;
flat out vec2 vMore;
void main(){
  vP = aCorner * vec2(3.4, 0.8);
  vSwan = aSwan;
  vMore = aMore;
  vec2 q = aSwan.xy + vP * aSwan.w;
  gl_Position = vec4((q.x - uCam.y) * 2.0 / uCam.x, q.y * 2.0 - 1.0, 0.0, 1.0);
}`;
const SWAN_FS = /* glsl */ `${FRAME_HEAD}
uniform sampler2D uData;
uniform float uShow;
in vec2 vP;
flat in vec4 vSwan;
flat in vec2 vMore;
float ell(vec2 p, vec2 r){ return (length(p / r) - 1.0) * min(r.x, r.y); }
void main(){
  vec2 p = vP;
  float water = textureLod(uData, gl_FragCoord.xy / uRes, 0.0).r;
  float side = abs(vSwan.z);
  float way = vSwan.z < 0.0 ? -1.0 : 1.0;
  p.x *= way;
  float k = mix(0.56, 1.0, side);
  float aa = 1.1 / (uRes.y * vSwan.w);
  // the wake: two soft lines of light opening behind, a darker lane between
  vec4 o = vec4(0.0);
  float back = -p.x - 0.25 * k;
  if (back > 0.0 && p.y < 0.06) {
    float wy = (p.y + 0.012) / (0.018 + 0.05 * back);
    float fade = smoothstep(0.0, 0.3, back) * fall(1.2, 3.0, back) * side * min(vMore.x, 1.5) * water;
    float rip = 0.6 + 0.4 * sin(back * 34.0 - uTime * 3.0 + vMore.y);
    o = vec4(vec3(1.0, 0.95, 0.88) * uMul * exp(-sq((abs(wy) - 1.0) * 2.4)) * fade * rip * 0.17, 0.1 * exp(-wy * wy * 1.5) * fade);
  }
  // below the waterline is the reflection: the same bird upside down, broken by the ripples
  float under = step(p.y, 0.0);
  vec2 r = vec2(p.x + under * sin(p.y * 52.0 - uTime * 2.2 + vMore.y) * 0.022 * smoothstep(0.0, -0.25, p.y), abs(p.y) * (1.0 + 0.12 * under));
  float body = ell(r - vec2(-0.03 * k, 0.07), vec2(0.44 * k, 0.16));
  float wing = ell(r - vec2(-0.16 * k, 0.17), vec2(0.3 * k, 0.12));
  float tail = seg(r, vec2(-0.3 * k, 0.17), vec2(-0.52 * k, 0.25)).x - 0.035;
  vec2 n0 = vec2(0.3 * side, 0.1), n1 = vec2(0.45 * side, 0.27), n2 = vec2(0.4 * side, 0.44), n3 = vec2(0.45 * side, 0.55);
  float neck = min(seg(r, n0, n1).x - 0.052, min(seg(r, n1, n2).x - 0.04, seg(r, n2, n3).x - 0.035));
  vec2 hd = n3 + vec2(0.04 * side, 0.012);
  float head = ell(r - hd, vec2(0.04 + 0.03 * side, 0.042));
  vec2 bl = seg(r, hd + vec2(0.05 * side, -0.006), hd + vec2(0.17 * side, -0.05));
  float bill = bl.x - 0.022 * (1.0 - 0.6 * bl.y);
  float all = min(min(min(body, wing), tail), min(min(neck, head), bill));
  // white, never flat: shade under the body and behind the wing, warm where the low sun reaches
  float sunward = (SUN.x - vSwan.x) * way > 0.0 ? 1.0 : -1.0;
  float lit = 0.4 + 0.6 * smoothstep(0.0, 0.3, r.y);
  lit *= 1.0 - 0.22 * smoothstep(0.03, -0.015, wing) * smoothstep(0.12, 0.05, r.y);
  vec3 col = mix(vec3(0.56, 0.58, 0.74), vec3(0.99, 0.965, 0.92), lit);
  col = mix(col, vec3(1.0, 0.88, 0.7), smoothstep(-0.3, 0.5, r.x * sunward / k) * 0.32);
  col = mix(col, vec3(0.92, 0.46, 0.14), smoothstep(aa, -aa, bill) * smoothstep(0.1, 0.3, side));
  col = mix(col, vec3(0.08, 0.07, 0.08), smoothstep(0.03, 0.012, length(r - hd - vec2(0.055 * side, 0.004))) * side);
  float al = smoothstep(aa, -aa, all);
  // the reflection: dimmer, bluer, fading with depth, and only on water
  al *= mix(1.0, 0.7 * water * smoothstep(-0.75, -0.02, p.y), under);
  col = mix(col, col * vec3(0.8, 0.76, 0.82), under);
  // and the dark line where the body meets the water
  col = mix(col, vec3(0.3, 0.28, 0.36), under * smoothstep(-0.07, 0.0, p.y) * 0.55);
  col = graded(col);
  // the bird over its wake, the whole fading in with the land
  outColor = vec4(col * al + o.rgb * (1.0 - al), al + o.a * (1.0 - al)) * uShow;
}`;

// sunset, a deeper orange evening, then a half-dark dusk: dim and blue, never black
const GRADES: Grade[] = [
  { mul: [1, 1, 1], add: [0, 0, 0], warm: 0 },
  { mul: [1.02, 0.86, 0.78], add: [0.02, 0.0, 0.0], warm: 1 },
  { mul: [0.68, 0.61, 0.72], add: [0.03, 0.025, 0.06], warm: 0.4 },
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
uniform vec4 uCam;                     // aspect, view, how far the field has grown in, time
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
  float h = aBlade.z * (0.6 + 0.4 * uCam.z);
  vec2 off = b * h * (0.3 * t + 0.7 * t * t);
  float y = h * t * (1.0 - 0.36 * bl * bl * t);
  float z = depth + off.y;
  // never thinner than a pixel and a half: a blade drawn wider than it is grows fainter instead
  float taper = pow(1.0 - t, 0.85);
  float wMin = uPx * 0.75 * z;
  float w = max(aBlade.w, wMin) * taper;
  vCover = min(1.0, aBlade.w / wMin);
  float x = root.x + off.x + w * aVert.y;
  float sx = x / z;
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


// ---------------------------------------------------------------- fireflies

/* Each is a point of yellow-green light with a soft halo. The far ones are sparks along the foot of the
   trees; the nearest are large, dim and out of focus. Where they are and how bright is worked out on the
   processor (a few hundred points), so they can wander, pulse, and answer the pointer. */
const FIRE_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aFly;     // x, y in the scene, radius, brightness
uniform vec3 uCam;                     // aspect, view, one pixel in scene units
out vec2 vQ;
out float vGlow;
out float vSoft;
void main(){
  float rad = max(aFly.z, uCam.z * 7.0);
  vQ = aCorner;
  vGlow = aFly.w;
  vSoft = smoothstep(0.015, 0.04, aFly.z);
  vec2 q = aFly.xy + aCorner * rad;
  gl_Position = vec4((q.x - uCam.y) * 2.0 / uCam.x, q.y * 2.0 - 1.0, 0.0, 1.0);
}`;
const FIRE_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vQ;
in float vGlow;
in float vSoft;
uniform float uAmt;
out vec4 outColor;
void main(){
  float r = length(vQ);
  float edge = 1.0 - smoothstep(0.55, 1.0, r);
  // a small hot heart and a wide faint breath of light; out of focus, a soft disc
  float core = exp(-r * r * mix(110.0, 9.0, vSoft)) * mix(1.25, 0.3, vSoft);
  float halo = exp(-r * mix(5.0, 3.2, vSoft)) * mix(0.36, 0.11, vSoft);
  vec3 c = (vec3(1.0, 0.96, 0.58) * core + vec3(0.72, 0.92, 0.24) * halo) * vGlow * uAmt * edge;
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
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** how far from the stream's water a point of the ground lies, across the stream: < 0 in the water (the
    same two lines as streamX and streamW in the shaders) */
function streamBank(x: number, z: number) {
  const m = 1 - smooth(4.5, 7.5, z);
  const mid = -1.625 + 0.07 * z + 0.2 * m * Math.sin(z * 1.5 + 3.8) + 0.06 * m * Math.sin(z * 3.7 + 2.0) + 0.014 * Math.sin(z * 7.3 + 1.1);
  const cap = 1 - smooth(7.6, 8.8, z);
  const half = (0.11 + 0.025 * Math.sin(z * 2.3 + 1.0) + 0.012 * Math.sin(z * 9.1 + 0.3) + 0.1 * smooth(5.5, 7.5, z)) * cap - 0.06 * (1 - cap);
  return Math.abs(x - mid) - half;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** the meadow's blades either side of the water, far to near so they can be drawn in order with soft edges.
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
    // nothing grows in the stream, and along its banks the grass thins and stays short
    const brook = z < 9.5 ? streamBank(sx * z, z) : 1;
    if (brook < 0.02 || rand() < 0.62 * (1 - smooth(0.02, 0.2, brook))) continue;
    const low = 0.3 + 0.7 * smooth(0.02, 0.36, brook);
    // rushes crowd the pond's bank, taller and darker than the meadow grass
    const bank = Math.exp(wet / (0.006 + 0.06 * (0.4 - sy)));
    const rush = brook > 0.45 && rand() < bank * 0.75;
    const X = sx * z;
    const patch = 0.75 + 0.5 * (0.5 + 0.25 * Math.sin(X * 0.9 + z * 0.4) + 0.25 * Math.sin(X * 0.37 - z * 0.83 + 1.7));
    let h = rush ? 0.36 + 0.3 * rand() : (0.2 + 0.36 * Math.pow(rand(), 1.5)) * patch * low;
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

// ---------------------------------------------------------------- the meadow, drawn

type Meadow = { draw: (ctx: FrameContext) => void };

/** the meadow's program and blades. The blades are worked out a slice at a time while the program compiles;
    `step` is called every frame until it returns the finished meadow */
function makeMeadow(ctx: FrameContext, gl: WebGL2RenderingContext) {
  const dev = process.env.NODE_ENV !== "production";
  const grassP = ctx.link(GRASS_VS, GRASS_FS, { aVert: 0, aBlade: 1, aLook: 2 });

  // how many blades: fewer on phones and modest machines (ctx.density), each a little wider to keep the
  // field full; enough to cover the screen's width with a margin
  const wide = Math.min(1.6, 1 / Math.sqrt(ctx.density));
  const rangeFor = (aspect: number, view: number) => [view - aspect / 2 - 0.15, view + aspect / 2 + 0.15];
  const countFor = (x0: number, x1: number) =>
    Math.round((viewport.width < 760 ? 5000 : 12000) * Math.min(1.25, Math.max(0.6, (x1 - x0) / 2.08)) * ctx.density);
  let built = rangeFor(ctx.width / Math.max(1, ctx.height), ctx.view);
  let pending: Generator<unknown, Float32Array, unknown> | null = grassData(built[0], built[1], countFor(built[0], built[1]), wide);
  let pendingRange = built;
  let first: Float32Array | null = null;

  function finish(): Meadow | null {
    if (!grassP.ok()) {
      if (dev) console.warn("[valley grass]", grassP.log());
      return null;
    }
    const prog = grassP.program;
    const loc = (n: string) => gl.getUniformLocation(prog, n);
    const U = {
      cam: loc("uCam"), px: loc("uPx"), noise: loc("uNoise"), trailP: loc("uTrailP"), trailV: loc("uTrailV"),
      mul: loc("uMul"), add: loc("uAdd"), res: loc("uRes"),
    };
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

    let count = 0;
    const upload = (data: Float32Array) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, inst);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      count = data.length / 8;
    };
    upload(first!);
    first = null;
    // a resize that needs more blades rebuilds them in slices too, the old field showing meanwhile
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
        const x = p.x * z;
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
      gl.uniform4f(U.cam, aspect, ctx.view, 1, ctx.time);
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
      gl.disable(gl.BLEND);
      gl.bindVertexArray(null);
    };
    return { draw };
  }

  /** a few milliseconds of work; the meadow once it is ready, null if it cannot be made, undefined until then */
  return function step(): Meadow | null | undefined {
    if (!first && pending) {
      const end = performance.now() + 5;
      for (;;) {
        const r = pending.next();
        if (r.done) {
          first = r.value;
          pending = null;
          break;
        }
        if (performance.now() > end) return undefined;
      }
    }
    if (!first || !grassP.ready()) return undefined;
    return finish();
  };
}

// ---------------------------------------------------------------- fireflies, moved

type Fly = { x: number; y: number; vx: number; vy: number; z: number; head: number; speed: number; phase: number; rate: number; key: number; stir: number; life: number };

const BURST = 14; // fireflies in the ring a press sends out
const SPARE = BURST * 2;

function makeFireflies(ctx: FrameContext, gl: WebGL2RenderingContext) {
  const dev = process.env.NODE_ENV !== "production";
  const fireP = ctx.link(FIRE_VS, FIRE_FS, { aCorner: 0, aFly: 1 });
  const rand = Math.random;
  const steady = Math.round((viewport.width < 760 ? 190 : 340) * Math.min(1, ctx.density + 0.15));
  const total = steady + SPARE;
  const data = new Float32Array(total * 4);
  const flies: Fly[] = [];
  // the band of air a firefly at depth z keeps to: from just over the grass to a little above eye level
  const floor = (z: number) => 0.4 - 0.93 / z;
  const roof = (z: number) => Math.min(0.66, 0.4 + 0.22 / z);
  const span = () => {
    const asp = ctx.width / Math.max(1, ctx.height);
    return [ctx.view - asp / 2 - 0.08, asp + 0.16];
  };
  {
    const [x0, w] = span();
    for (let i = 0; i < steady; i++) {
      // most are far, small and many; a few drift close to the eye, large and soft
      const z = i % 14 === 0 ? 1.15 + rand() * 0.9 : 2.2 * Math.pow(12, Math.pow(rand(), 0.85));
      flies.push({
        x: x0 + rand() * w, y: floor(z) + rand() * (roof(z) - floor(z)), vx: 0, vy: 0, z, head: rand() * 6.283, speed: 0.1 + rand() * 0.2,
        phase: rand() * 6.283, rate: 0.7 + rand() * 1.3, key: rand() * 100, stir: 0, life: -1,
      });
    }
    for (let i = 0; i < SPARE; i++) flies.push({ x: 0, y: 0, vx: 0, vy: 0, z: 3.4, head: 0, speed: 0.12, phase: 0, rate: 1.4, key: rand() * 100, stir: 0, life: 0 });
  }
  let spare = 0;
  let vao: WebGLVertexArrayObject | null = null;
  let buf: WebGLBuffer | null = null;
  let U: { cam: WebGLUniformLocation | null; amt: WebGLUniformLocation | null } | null = null;
  let failed = false;
  let amt = 0;

  const ready = () => {
    if (vao || failed) return !failed;
    if (!fireP.ready()) return false;
    if (!fireP.ok()) {
      if (dev) console.warn("[valley fireflies]", fireP.log());
      failed = true;
      return false;
    }
    U = { cam: gl.getUniformLocation(fireP.program, "uCam"), amt: gl.getUniformLocation(fireP.program, "uAmt") };
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.bindVertexArray(null);
    return true;
  };

  /** a press: the fireflies near it scatter, and a small ring of them bursts outward from the spot */
  const down = (x: number, y: number) => {
    if (amt <= 0.02) return;
    const R = 0.26;
    for (const f of flies) {
      if (f.life === 0) continue;
      const dx = f.x - x;
      const dy = f.y - y;
      const r = Math.hypot(dx, dy);
      if (r > R) continue;
      const k = (1 - r / R) * (0.35 + 0.4 * rand()) * Math.min(1.4, 0.5 + 2.4 / f.z);
      f.vx += (dx / (r + 0.004)) * k;
      f.vy += (dy / (r + 0.004)) * k;
      f.stir = 1;
    }
    const turn = rand() * 6.283;
    for (let i = 0; i < BURST; i++) {
      const f = flies[steady + spare];
      spare = (spare + 1) % SPARE;
      const a = turn + ((i + rand() * 0.5) / BURST) * 6.283;
      const v = 0.3 + rand() * 0.14;
      f.x = x + Math.cos(a) * 0.012;
      f.y = y + Math.sin(a) * 0.012;
      f.vx = Math.cos(a) * v;
      f.vy = Math.sin(a) * v;
      f.z = 2.6 + rand() * 2.4;
      f.head = a;
      f.phase = rand() * 6.283;
      f.stir = 1;
      f.life = 3.4 + rand() * 1.6;
    }
  };

  const draw = (ctx: FrameContext) => {
    const want = smooth(0.4, 0.86, ctx.scroll);
    amt = want;
    if (want <= 0 || !ready()) return;
    const { dt, time, pointer: p } = ctx;
    const [x0, w] = span();
    const ease = Math.min(1, dt * 1.5);
    for (let i = 0; i < total; i++) {
      const f = flies[i];
      const o = i * 4;
      if (f.life === 0) {
        data[o + 3] = 0;
        continue;
      }
      const inv = 1 / f.z;
      // a slow, wandering course, with a little rise and fall of its own
      f.head += (rand() - 0.5) * dt * 2.6 + Math.sin(time * 0.31 * f.rate + f.key) * dt * 0.5;
      const sp = f.speed * inv;
      const tx = Math.cos(f.head) * sp;
      let ty = Math.sin(f.head) * sp * 0.5 + Math.sin(time * 1.1 * f.rate + f.key * 3) * 0.02 * inv;
      const lo = floor(f.z);
      const hi = roof(f.z);
      if (f.life < 0) {
        if (f.y < lo) ty += (lo - f.y) * 1.5;
        else if (f.y > hi) ty -= (f.y - hi) * 1.5;
      }
      let ax = 0;
      let ay = 0;
      if (p.here) {
        // the pointer: they give way before it, and are drawn round it as they go
        const dx = f.x - p.x;
        const dy = f.y - p.y;
        const r = Math.hypot(dx, dy);
        const R = 0.2;
        if (r < R) {
          const k = (1 - r / R) ** 2 * Math.min(1.3, 0.4 + 2.2 * inv) * (0.6 + 0.8 * p.push);
          const turn = f.key > 50 ? 1 : -1;
          ax = ((dx / (r + 0.01)) * 0.55 - (dy / (r + 0.01)) * 0.5 * turn) * k;
          ay = ((dy / (r + 0.01)) * 0.55 + (dx / (r + 0.01)) * 0.5 * turn) * k;
          f.stir = Math.max(f.stir, k * 0.5);
        }
      }
      f.vx += (tx - f.vx) * ease + ax * dt;
      f.vy += (ty - f.vy) * ease + ay * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (f.life < 0) {
        if (f.x < x0) f.x += w;
        else if (f.x > x0 + w) f.x -= w;
      }
      // its light: a slow swell and fade to its own rhythm, never quite regular; brighter when disturbed
      f.phase += dt * f.rate;
      f.stir *= Math.exp(-dt * 1.3);
      const beat = 0.5 + 0.5 * Math.sin(f.phase + 0.7 * Math.sin(f.phase * 0.37 + f.key));
      let glow = 0.05 + 0.95 * smooth(0.25, 0.95, beat) + f.stir * 0.7;
      glow *= 0.5 + 0.5 * Math.min(1, 5 * inv);
      if (f.life > 0) {
        f.life = Math.max(0, f.life - dt);
        glow *= Math.min(1, f.life / 1.6);
      }
      data[o] = f.x;
      data[o + 1] = f.y;
      data[o + 2] = Math.min(0.05, 0.0085 + 0.038 * inv);
      data[o + 3] = glow;
    }
    gl.useProgram(fireP.program);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    const asp = ctx.width / Math.max(1, ctx.height);
    gl.uniform3f(U!.cam, asp, ctx.view, 1 / Math.max(1, ctx.height));
    gl.uniform1f(U!.amt, want);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, total);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  };
  return { draw, down, count: steady, settled: () => failed || fireP.ready() };
}

// ---------------------------------------------------------------- swans, moved

type Swan = { x: number; z: number; head: number; pace: number; rush: number; f1: number; p1: number; f2: number; p2: number };

/** swans on the pond, each on the ground plane (x across, z away): drifting very slowly to its own clock,
    keeping to the open water in view, and turning gently away when the pointer comes close */
function makeSwans() {
  const rand = Math.random;
  const data = new Float32Array(SWANS * 6);
  const swans: Swan[] = [];
  const Z0 = 9.5;
  const Z1 = 25;
  const LEN = 0.6;
  /** move them on a frame; returns how many, and fills `data` with x, y, facing, length, speed, clock for each */
  const step = (ctx: FrameContext) => {
    const asp = ctx.width / Math.max(1, ctx.height);
    // the open water at a depth: inside the pond's sides, and inside the screen
    const lo = (z: number) => Math.max(-0.8 - 0.04 * z + 0.8, (ctx.view - asp / 2 + 0.06) * z);
    const hi = (z: number) => Math.min(0.392 * z + 0.32 - 1.0, (ctx.view + asp / 2 - 0.06) * z);
    // a narrow screen shows little of the pond: three swans there, five where there is room
    const count = hi(15) - lo(15) < 3.5 ? 3 : SWANS;
    if (!swans.length) {
      for (let i = 0; i < SWANS; i++) {
        const z = Z0 + ((((i * 2) % SWANS) + 0.2 + rand() * 0.6) / SWANS) * (Z1 - Z0);
        const n = i < count ? count : SWANS;
        swans.push({
          x: lo(z) + ((i % n) + 0.25 + rand() * 0.5) / n * (hi(z) - lo(z)), z, head: (rand() < 0.5 ? 0 : Math.PI) + (rand() - 0.5) * 0.7,
          pace: 0.045 + rand() * 0.04, rush: 0, f1: 0.05 + rand() * 0.07, p1: rand() * 6.283, f2: 0.08 + rand() * 0.1, p2: rand() * 6.283,
        });
      }
    }
    const { dt, time, pointer: p } = ctx;
    for (let i = 0; i < count; i++) {
      const s = swans[i];
      const size = LEN / s.z;
      const sx = s.x / s.z;
      const sy = 0.4 - 1 / s.z;
      // its own idle wandering, with a lean toward swimming across the view rather than at it
      let turn = Math.sin(time * s.f1 + s.p1) * 0.06 - Math.sin(2 * s.head) * 0.04;
      let tx = 0;
      let tz = 0;
      let firm = 0;
      let rush = 0;
      const l = lo(s.z) + 0.3;
      const h = hi(s.z) - 0.3;
      if (s.x < l || s.x > h || s.z < Z0 || s.z > Z1) {
        tx = (l + h) / 2 - s.x;
        tz = ((Z0 + Z1) / 2 - s.z) * 0.6;
        firm = 0.28;
      }
      if (p.here) {
        const dx = sx - p.x;
        const dy = sy + size * 0.25 - p.y;
        const d = Math.hypot(dx, dy * 1.4);
        const R = 0.11 + size;
        if (d < R) {
          rush = 1 - d / R;
          tx = dx * s.z;
          tz = dy * s.z * 3;
          firm = 0.25 + 0.55 * rush;
        }
      }
      if (firm > 0) {
        let diff = Math.atan2(tz, tx) - s.head;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        turn = Math.max(-firm, Math.min(firm, diff * 1.2));
      }
      s.head += turn * dt;
      s.rush += (rush - s.rush) * Math.min(1, dt * 1.1);
      const v = s.pace * (0.6 + 0.4 * Math.sin(time * s.f2 + s.p2)) * (1 + 1.5 * s.rush);
      s.x += Math.cos(s.head) * v * dt;
      s.z += Math.sin(s.head) * v * dt;
      data.set([sx, sy + Math.sin(time * 0.7 + s.p2) * size * 0.006, Math.cos(s.head), size, v / 0.07, s.p1], i * 6);
    }
    return count;
  };
  return { step, data };
}

// ---------------------------------------------------------------- the scene, put together

type Target = { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number };
type Scene = { covering: () => boolean; whole: () => boolean; draw: (ctx: FrameContext) => void; down: (x: number, y: number) => void };

// the mountains, back to front: which, then its ridges (seed, how many, how strongly they turn the light)
const RANGES: [number, number, number, number][] = [
  [4, 0, 0, 0],
  [1, 3, 8, 0.022],
  [2, 11, 11, 0.02],
  [3, 41, 13, 0.022],
  [0, 21, 7, 0.05],
];
// the rows of trees, far to near: from x, to x, ground, height; crown width, seed, air. The temple stands
// between the second and the third
const GROVES: [number, number, number, number, number, number, number][] = [
  [0.4, 1.3, 0.396, 0.028, 0.016, 7, 0.5],
  [-0.02, 0.24, 0.392, 0.05, 0.022, 13, 0.18],
  [-1.5, -0.165, 0.388, 0.085, 0.028, 29, 0.06],
  [0.5, 1.5, 0.384, 0.016, 0.013, 41, 0.2],
  [-1.5, -0.24, 0.379, 0.018, 0.014, 53, 0.05],
];
const DRIFT = 0.0035; // how fast the clouds cross, in screen heights a second
const SLACK = 0.1; // how much further than the screen the cloud picture reaches, for them to drift into

function makeScene(ctx: FrameContext, stepBirds: (ctx: FrameContext) => void): Scene | null {
  const gl = ctx.gl2;
  if (!gl) return null;
  const dev = process.env.NODE_ENV !== "production";

  // every program is asked for here; the engine has them built side by side or in turn (lib/gl-queue.ts)
  const ranges = RANGES.map((r) => ctx.link(BAKE_VS, rangeFS(r[0]), { p: 0 }));
  const P = {
    ground: ctx.link(BAKE_VS, GROUND_FS, { p: 0 }),
    grove: ctx.link(BAKE_VS, GROVE_FS, { p: 0 }),
    temple: ctx.link(BAKE_VS, TEMPLE_FS, { p: 0 }),
    cloud: ctx.link(BAKE_VS, CLOUD_FS, { p: 0 }),
  };
  const frameP = ctx.link(BAKE_VS, FRAME_FS, { p: 0 });
  const swanP = ctx.link(SWAN_VS, SWAN_FS, { aCorner: 0, aSwan: 1, aMore: 2 });
  const stepMeadow = makeMeadow(ctx, gl);
  const fire = makeFireflies(ctx, gl);
  const swans = makeSwans();
  let meadow: Meadow | null | undefined;

  const tri = gl.createVertexArray()!;
  gl.bindVertexArray(tri);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  // the pictures: unit 0 is the engine's noise, so these keep to their own
  const sized = (t: Target, w: number, h: number) => {
    if (t.w === w && t.h === h) return;
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.activeTexture(gl.TEXTURE0);
    t.w = w;
    t.h = h;
  };
  const target = (): Target => {
    const t: Target = { tex: gl.createTexture()!, fbo: gl.createFramebuffer()!, w: 0, h: 0 };
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    sized(t, 2, 2);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return t;
  };
  const land = target();
  const data = target();
  const cloud = target();

  const locs = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  const at = (l: Linked, name: string) => {
    let m = locs.get(l.program);
    if (!m) locs.set(l.program, (m = new Map()));
    if (!m.has(name)) m.set(name, gl.getUniformLocation(l.program, name));
    return m.get(name)!;
  };
  // make a program current to paint a picture w by h that shows the scene from (x, y) over (sx, sy)
  const begin = (l: Linked, w: number, h: number, x: number, y: number, sx: number, sy: number) => {
    gl.useProgram(l.program);
    gl.uniform2f(at(l, "uRes"), w, h);
    gl.uniform4f(at(l, "uMap"), x, y, sx, sy);
    gl.uniform1i(at(l, "uNoise"), 0);
  };
  const paint = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
  const onto = (t: Target, wipe = true) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.viewport(0, 0, t.w, t.h);
    gl.colorMask(true, true, true, true);
    gl.bindVertexArray(tri);
    if (!wipe) return;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  };
  // back to drawing on the canvas
  const done = (ctx: FrameContext) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, ctx.width, ctx.height);
    gl.colorMask(true, true, true, true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  };

  const baked = { w: 0, h: 0, view: 0 };
  /** the land, once: mountains back to front, the ground, then trees and the temple; and the water's map.
      It stops after each part, so the first painting can be spread over as many frames */
  const paintLand = function* (ctx: FrameContext): Generator<void, void, unknown> {
    const w = ctx.width;
    const h = ctx.height;
    const asp = w / Math.max(1, h);
    const x = ctx.view - asp / 2;
    sized(land, w, h);
    sized(data, w, h);
    onto(land);
    const next = (l: Linked) => {
      onto(land, false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      begin(l, w, h, x, 0, asp, 1);
    };
    for (const [i, [, seed, n, turn]] of RANGES.entries()) {
      next(ranges[i]);
      gl.uniform3f(at(ranges[i], "uFace"), seed, n, turn);
      paint();
      yield;
    }
    next(P.ground);
    gl.uniform1f(at(P.ground, "uMode"), 0);
    paint();
    yield;
    for (const [i, g] of GROVES.entries()) {
      if (i === 2) {
        next(P.temple);
        gl.uniform1f(at(P.temple, "uMode"), 0);
        paint();
        yield;
      }
      next(P.grove);
      gl.uniform4f(at(P.grove, "uRow"), g[0], g[1], g[2], g[3]);
      gl.uniform3f(at(P.grove, "uKind"), g[4], g[5], g[6]);
      paint();
      yield;
    }
    onto(data);
    gl.disable(gl.BLEND);
    gl.colorMask(true, true, true, false);
    begin(P.ground, w, h, x, 0, asp, 1);
    gl.uniform1f(at(P.ground, "uMode"), 1);
    paint();
    gl.colorMask(false, false, false, true);
    begin(P.temple, w, h, x, 0, asp, 1);
    gl.uniform1f(at(P.temple, "uMode"), 1);
    paint();
    baked.w = w;
    baked.h = h;
    baked.view = ctx.view;
  };
  /** all of it now, for a new size */
  const bakeLand = (ctx: FrameContext) => {
    const work = paintLand(ctx);
    while (!work.next().done);
  };
  const sky = { x: 0, span: 1, since: 0, w: 0, h: 0, view: 0 };
  /** the clouds as they stand now, with room on the right for them to drift in from */
  const bakeCloud = (ctx: FrameContext) => {
    const asp = ctx.width / Math.max(1, ctx.height);
    const span = asp + SLACK + 0.02;
    const w = Math.max(2, Math.round((ctx.width * span) / asp));
    const h = Math.max(2, Math.round(ctx.height * 0.6));
    sky.x = ctx.view - asp / 2 - 0.01;
    sky.span = span;
    sky.since = ctx.time;
    sky.w = ctx.width;
    sky.h = ctx.height;
    sky.view = ctx.view;
    sized(cloud, w, h);
    onto(cloud);
    gl.disable(gl.BLEND);
    begin(P.cloud, w, h, sky.x, 0.4, span, 0.6);
    const period = Math.max(2.7, asp + 1.0);
    gl.uniform1f(at(P.cloud, "uDrift"), ctx.time * DRIFT);
    gl.uniform2f(at(P.cloud, "uWrap"), ctx.view - period / 2, period);
    paint();
  };

  let landOn = false;
  let cloudOn = false;
  let painting: Generator<void, void, unknown> | null = null;
  let broken = false;
  let cloudBad = false;
  const fine = (name: string, l: Linked) => {
    if (l.ok()) return true;
    if (dev) console.warn(`[valley ${name}]`, l.log());
    broken = true;
    return false;
  };

  // the swans' cards
  const swanVao = gl.createVertexArray()!;
  gl.bindVertexArray(swanVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const swanBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, swanBuf);
  gl.bufferData(gl.ARRAY_BUFFER, swans.data, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 24, 0);
  gl.vertexAttribDivisor(1, 1);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 24, 16);
  gl.vertexAttribDivisor(2, 1);
  gl.bindVertexArray(null);

  // the engine's birds, flown for the frame shader instead of the engine's own backdrop
  const birdCtx = Object.create(ctx) as FrameContext;
  birdCtx.each = (set) => set((name) => at(frameP, name));
  const trail = new Float32Array(TRAIL * 4);
  // what the engine gives its backdrop every frame, given to one of the scene's programs
  const common = (l: Linked, ctx: FrameContext) => {
    gl.uniform2f(at(l, "uRes"), ctx.width, ctx.height);
    gl.uniform1f(at(l, "uTime"), ctx.time);
    gl.uniform1f(at(l, "uView"), ctx.view);
    gl.uniform3fv(at(l, "uMul"), ctx.grade.mul);
    gl.uniform3fv(at(l, "uAdd"), ctx.grade.add);
    gl.uniform1f(at(l, "uWarm"), ctx.grade.warm);
    gl.uniform1f(at(l, "uScroll"), ctx.scroll);
    gl.uniform1i(at(l, "uNoise"), 0);
  };
  // 0 while a program compiles, 1 once it can be used, -1 if it cannot
  const settle = (name: string, l: Linked, was: number) => {
    if (was !== 0 || !l.ready()) return was;
    if (l.ok()) return 1;
    if (dev) console.warn(`[valley ${name}]`, l.log());
    return -1;
  };
  let frameOn = 0;
  let swansOn = 0;

  /** the whole backdrop, laid together from the painted pictures, and the swans on it */
  const backdrop = (ctx: FrameContext) => {
    // a new size: paint the pictures again before this frame is drawn, so it never shows a stretched one
    const resized = ctx.width !== baked.w || ctx.height !== baked.h || Math.abs(ctx.view - baked.view) > 1e-4;
    const moved = ctx.width !== sky.w || ctx.height !== sky.h || Math.abs(ctx.view - sky.view) > 1e-4;
    let shift = (ctx.time - sky.since) * DRIFT;
    const stale = shift < 0 || shift > SLACK;
    if ((landOn && resized) || (cloudOn && (moved || stale))) {
      if (landOn && resized) bakeLand(ctx);
      if (cloudOn && (moved || stale)) {
        bakeCloud(ctx);
        shift = 0;
      }
      done(ctx);
    }
    const lf = landOn ? 1 : 0;

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, land.tex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, data.tex);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, cloud.tex);
    gl.activeTexture(gl.TEXTURE0);
    gl.useProgram(frameP.program);
    common(frameP, ctx);
    gl.uniform1i(at(frameP, "uLand"), 1);
    gl.uniform1i(at(frameP, "uData"), 2);
    gl.uniform1i(at(frameP, "uCloud"), 3);
    gl.uniform4f(at(frameP, "uBake"), lf, cloudOn ? 1 : 0, shift, lf);
    gl.uniform2f(at(frameP, "uCloudMap"), sky.x, sky.span);
    trail.fill(0);
    ctx.rings.forEach((r, i) => {
      if (i < TRAIL) trail.set([r.x, r.y, ctx.time - r.born, r.strength], i * 4);
    });
    gl.uniform4fv(at(frameP, "uTrail"), trail);
    stepBirds(birdCtx);
    gl.bindVertexArray(tri);
    paint();

    const count = swans.step(ctx);
    if (swansOn > 0 && lf > 0) {
      gl.useProgram(swanP.program);
      common(swanP, ctx);
      gl.uniform1i(at(swanP, "uData"), 2);
      gl.uniform2f(at(swanP, "uCam"), ctx.width / Math.max(1, ctx.height), ctx.view);
      gl.uniform1f(at(swanP, "uShow"), lf);
      gl.bindVertexArray(swanVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, swanBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, swans.data);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);
  };

  // everything is made: until then the page keeps the scene's still picture in front (see whole in the engine)
  const whole = () =>
    (landOn || broken) && (cloudOn || cloudBad) && frameOn !== 0 && swansOn !== 0 && meadow !== undefined && fire.settled();

  /** one more piece of the scene, if its shaders are ready: at most one picture a frame */
  const build = (ctx: FrameContext) => {
    if (painting) {
      if (painting.next().done) {
        painting = null;
        landOn = true;
      }
      done(ctx);
    } else if (!broken && !landOn && ranges.every((r) => r.ready()) && P.ground.ready() && P.grove.ready() && P.temple.ready()) {
      if (ranges.every((r) => fine("mountains", r)) && fine("ground", P.ground) && fine("trees", P.grove) && fine("temple", P.temple)) {
        painting = paintLand(ctx);
      }
    } else if (!cloudOn && !cloudBad && P.cloud.ready()) {
      if (P.cloud.ok()) {
        bakeCloud(ctx);
        done(ctx);
        cloudOn = true;
      } else {
        if (dev) console.warn("[valley clouds]", P.cloud.log());
        cloudBad = true;
      }
    }
    frameOn = settle("frame", frameP, frameOn);
    swansOn = settle("swans", swanP, swansOn);
    if (meadow === undefined) meadow = stepMeadow();
  };

  const draw = (ctx: FrameContext) => {
    if (!whole()) {
      build(ctx);
      if (!whole()) return;
    }
    if (frameOn > 0) backdrop(ctx);
    meadow?.draw(ctx);
    fire.draw(ctx);
  };

  return { covering: () => frameOn > 0, whole, draw, down: fire.down };
}

/** the scene's recipe, for the engine */
export function valleyStage(): StageConfig {
  const stepBirds = makeBirds(0.72, 0.9, 0.008, 11);
  let scene: Scene | null = null;
  return {
    name: "valley",
    frag: UNDER,
    grades: GRADES,
    waterLine: POND_LINE,
    parallax: 0,
    maxScale: 1.2,
    viewShift: (asp) => -0.12 * Math.min(1, Math.max(0, (1.5 - asp) / 1.0)),
    // nothing waits here: the pieces are made a frame at a time, behind the scene's still picture
    onInit: (ctx) => {
      scene = makeScene(ctx, stepBirds);
    },
    onFrame: (ctx) => ctx.each((u) => ctx.gl.uniform1f(u("uCovered"), scene?.covering() ? 1 : 0)),
    whole: () => !scene || scene.whole(),
    onDraw: (ctx) => scene?.draw(ctx),
    onDown: (x, y) => scene?.down(x, y),
  };
}
