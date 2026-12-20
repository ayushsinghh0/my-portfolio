/*
  Home, in light mode: a field of frosted grass under falling snow. Tall white plume grasses stand out of
  it, a pale range lies far off in the haze, and two translucent white flowers stand in the field, one on
  each side of the page, each with a scatter of tiny blossoms and sparks of light about its foot.

  The pointer never moves the eye. It does three gentler things: it blows the grass, the flowers and the
  snow about; its height slides the focus between the near grass and the far field, so whatever is out of
  focus melts into soft shapes; and its travel across the screen drifts the light between ice blue, pearl
  and a faint lavender dawn.

  The backdrop shader is kept short on purpose (sky, range, snowfield: a few noise lookups and no loops of
  its own), so it is ready almost at once. The richness is in the geometry drawn over it: every blade, stem,
  leaf, petal, plume and flower centre is an instance of one small mesh, bent and lit in one program. The
  eye never moves, so everything is sorted once, far to near, and drawn with soft edges and no depth buffer;
  that is also what lets each instance be blurred by its own distance from the plane of focus.

  Space: x to the right, y up, d ahead of the eye (all in metres); the eye is at (0, CAM_Y, 0) and looks
  level, with the horizon lifted to HOR of the screen's height.
*/

import { viewport, type FrameContext, type Grade, type Linked, type StageConfig } from "@/lib/stage-engine";

// ---------------------------------------------------------------- the lens, shared by every shader and the planting

const CAM_Y = 0.55;
const TAN = Math.tan((21 * Math.PI) / 180);
const HOR = 0.43;
const TRAIL = 6;
const BANDS = 14;
const NEAR = 0.6;
const FAR = 30;

const LENS_GLSL = /* glsl */ `
const float HOR = ${HOR.toFixed(4)};
const float TANV = ${TAN.toFixed(5)};
const float CAMY = ${CAM_Y.toFixed(4)};
`;

// ---------------------------------------------------------------- the backdrop: sky, range, snowfield

const FRAG = /* glsl */ `
${LENS_GLSL}
uniform float uSoft;              // 0 with the far field in focus .. 1 with the focus up close
// a skyline: sharp where the noise folds, so it has peaks and saddles
float crest(float x, float f, float s){
  float a = nz(vec2(x * f, s));
  float b = nz(vec2(x * f * 2.6 + 3.1, s + 5.0));
  float c = nz(vec2(x * f * 6.7 + 1.7, s + 9.0));
  return (1.0 - abs(2.0 * a - 1.0)) * 0.6 + (1.0 - abs(2.0 * b - 1.0)) * 0.27 + c * 0.13;
}
void main(){
  vec2 s = sceneCoord();
  float up = clamp((s.y - HOR) / (1.0 - HOR), 0.0, 1.0);
  vec3 haze = mix(vec3(0.845, 0.895, 0.955), vec3(0.94, 0.87, 0.86), uWarm * 0.4);

  // a winter sky: deep and cold overhead, pearly toward the horizon, a veiled sun high on the left
  vec3 col = mix(haze, vec3(0.7, 0.8, 0.93), smoothstep(0.0, 0.45, up));
  col = mix(col, vec3(0.52, 0.66, 0.875), smoothstep(0.3, 1.0, up));
  vec2 sp = s - vec2(-0.5, 0.92);
  float glow = exp(-dot(sp, sp) * 2.0);
  col += vec3(0.3, 0.27, 0.2) * glow;
  // high thin cloud: broad soft forms, lit from the sun's side, no outlines
  vec2 cp = vec2(s.x * 0.85 + uTime * 0.005, s.y * 2.3) + 3.0;
  float c1 = fbm4(cp);
  float c2 = fbm3(cp * 0.5 + 9.0);
  float cover = smoothstep(0.4, 0.82, c1 * 0.6 + c2 * 0.5) * smoothstep(0.02, 0.3, up);
  vec3 cloud = mix(vec3(0.74, 0.8, 0.915), vec3(0.975, 0.98, 1.0), clamp(0.35 + (c1 - 0.5) * 1.6 + glow * 0.7, 0.0, 1.0));
  col = mix(col, cloud, cover * 0.62);
  col += vec3(1.0, 0.7, 0.52) * uWarm * 0.1 * exp(-up * 5.0);

  // the far range, almost lost in the air
  float t2 = HOR + 0.05 + 0.21 * crest(s.x + 4.0, 0.8, 31.0);
  float blur = 0.0025 + 0.012 * uSoft;
  float in2 = smoothstep(t2 + blur, t2 - blur, s.y);
  float lift2 = clamp((s.y - HOR) / (t2 - HOR), 0.0, 1.0);
  vec3 far = mix(haze, vec3(0.7, 0.785, 0.915), 0.25 + 0.5 * lift2);
  col = mix(col, far, in2 * 0.85);

  // the near range: taller toward the sides, so the middle of the page stays open
  float env = 0.42 + 0.58 * smoothstep(0.08, 0.8, abs(s.x + 0.06));
  float e = 0.07;
  float m0 = crest(s.x, 1.2, 3.0);
  float m1 = crest(s.x + e, 1.2, 3.0);
  float top = HOR + 0.035 + env * 0.36 * m0;
  if (s.y < top + blur) {
    float dep = top - s.y;
    float slope = (m1 - m0) / e;
    // ribs running down from the crest: each has a lit flank and a shaded one
    vec2 rp = vec2(s.x * 6.5 + dep * 2.5, dep * 7.0 - s.x * 1.5);
    float r0 = fbm3(rp);
    float r1 = fbm3(rp + vec2(0.16, 0.05));
    float lit = 0.5 + clamp(slope * 0.35, -0.4, 0.4) * exp(-dep * 7.0) + (r0 - r1) * 3.2 * (1.0 - 0.6 * uSoft);
    vec3 snow = mix(vec3(0.6, 0.685, 0.86), vec3(0.985, 0.985, 0.995), smoothstep(0.32, 0.7, lit));
    // a little dark rock on the steep shaded ribs
    float rock = smoothstep(0.56, 0.3, lit) * smoothstep(0.5, 0.72, nz(rp * 2.3 + 4.0)) * smoothstep(0.015, 0.07, dep);
    snow = mix(snow, vec3(0.4, 0.46, 0.6), rock * 0.4 * (1.0 - 0.7 * uSoft));
    float lift = clamp((s.y - HOR) / (top - HOR), 0.0, 1.0);
    snow = mix(snow, haze, 0.72 - 0.4 * lift * lift);
    col = mix(col, snow, smoothstep(top + blur, top - blur, s.y));
  }

  // low snow rises in the middle distance, left and right
  float rise = HOR + 0.006 + 0.05 * nz(vec2(s.x * 1.3 + 2.0, 20.0)) * smoothstep(0.1, 0.7, abs(s.x - 0.1));
  float inr = smoothstep(rise + blur, rise - blur, s.y);
  float rl = clamp((s.y - HOR) / max(rise - HOR, 0.002), 0.0, 1.0);
  vec3 rc = mix(vec3(0.75, 0.82, 0.93), vec3(0.95, 0.965, 0.99), rl * rl);
  col = mix(col, mix(rc, haze, 0.45), inr);

  // the snowfield, in ground coordinates so nothing stretches
  if (s.y < HOR) {
    float d = 0.5 * CAMY / ((HOR - s.y) * TANV);
    vec2 g = vec2(s.x * 2.0 * TANV * d, d);
    float n0 = fbm3(g * 0.42);
    float n1 = fbm3(g * 0.42 + vec2(-0.2, 0.14));
    float n2 = nz(g * 2.3 + 5.0);
    float n3 = nz(g * 2.3 + 5.0 + vec2(-0.12, 0.08));
    float lit = 0.56 + ((n0 - n1) * 3.4 + (n2 - n3) * 0.55) * fall(6.0, 30.0, d);
    vec3 snow = mix(vec3(0.6, 0.69, 0.875), vec3(0.975, 0.98, 0.995), smoothstep(0.25, 0.85, lit));
    // the shade down among the grass roots, fading where the far grass is too fine to draw
    snow = mix(snow, vec3(0.6, 0.675, 0.84), 0.5 * fall(1.0, 22.0, d));
    // a fine crust up close
    snow *= 1.0 + (nz(g * 34.0) - 0.5) * 0.07 * fall(1.5, 6.0, d);
    float air = 1.0 - exp(-d / 16.0);
    snow = mix(snow, haze, clamp(air, 0.0, 0.94));
    col = mix(col, snow, smoothstep(HOR, HOR - 0.004, s.y));
  }
  // mist lying along the foot of the range
  col = mix(col, haze, 0.55 * exp(-pow((s.y - HOR - 0.005) / 0.03, 2.0)));
  gl_FragColor = vec4(finish(col), 1.0);
}
`;

// ---------------------------------------------------------------- the plants: one program for every part

const PLANT_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aVert;   // across (-1..1), along (0..1)
layout(location = 1) in vec4 aA;      // root x, root d, stem height, where on the stem this part sits
layout(location = 2) in vec4 aB;      // the stem's own lean (x, d), how easily it bends, seed
layout(location = 3) in vec4 aC;      // angle round the head, length, half width, opening angle
layout(location = 4) in vec4 aD;      // curl along the part, cupping, kind, species
layout(location = 5) in vec4 aE;      // which way the head faces, how far it tips that way, tint, nod
uniform float uTime;
uniform float uView;
uniform float uAsp;
uniform float uGust;
uniform float uFocus;                 // one over the distance in focus
uniform vec2 uRes;
uniform sampler2D uNoise;
uniform vec4 uTrailP[${TRAIL}];       // the pointer's strokes on the screen: x, y, radius, age
uniform vec4 uTrailV[${TRAIL}];       // their direction (x, y) and strength
uniform vec4 uTrailBox;
out vec2 vUV;
out vec3 vN;
out vec3 vP;
out vec4 vK;
out vec3 vFade;
${LENS_GLSL}
const vec2 WIND = vec2(0.94, 0.34);

float vnz(vec2 p){
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return texture(uNoise, (i + f + 0.5) / 256.0).r;
}
// the wind over the field: broad gusts rolling across it, and a small tremble of each plant's own
vec2 breeze(vec2 p, float seed){
  float g = vnz(p * 0.5 - WIND * uTime * 0.3);
  float g2 = vnz(p * 1.7 + 7.3 - WIND * uTime * 0.65);
  float roll = 0.5 + 0.5 * sin(dot(p, WIND) * 1.5 - uTime * 1.2 + g * 4.0);
  float s = 0.02 + 0.3 * g * g + 0.07 * g2 + 0.12 * roll * g + uGust * 0.22 * g;
  float fl = sin(uTime * (2.3 + fract(seed * 7.0) * 1.7) + seed * 40.0) * 0.028;
  return WIND * s + vec2(-WIND.y, WIND.x) * fl;
}
// the pointer's wind: a plant whose stem a stroke crossed leans along the stroke and away from it, then
// springs back. z is how hard it is being shaken, for the petals.
vec3 pushed(float qx, float yb, float yt){
  vec3 acc = vec3(0.0);
  if (qx < uTrailBox.x || qx > uTrailBox.z || yt < uTrailBox.y || yb > uTrailBox.w) return acc;
  for (int i = 0; i < ${TRAIL}; i++) {
    vec4 a = uTrailP[i];
    vec4 v = uTrailV[i];
    if (v.z <= 0.001) continue;
    vec2 dd = vec2(qx - a.x, clamp(a.y, yb, yt) - a.y);
    float f = exp(-dot(dd, dd) / (a.z * a.z));
    float env = exp(-a.w * 1.5) * (1.0 + 0.55 * sin(a.w * 7.5));
    float away = dd.x / (abs(dd.x) + 0.02);
    acc.xy += (vec2(v.x, -v.y * 0.7) * 0.85 + vec2(away * (0.22 + 0.3 * length(v.xy)), 0.12)) * (f * env * v.z);
    acc.z += f * exp(-a.w * 1.2) * v.z;
  }
  return acc;
}
// a stem bent by b: where it is at t, and which way it runs there
void stemAt(float t, vec2 root, float h, vec2 b, out vec3 P, out vec3 T){
  float c = 0.25 * t + 0.75 * t * t;
  float dc = 0.25 + 1.5 * t;
  float bb = dot(b, b);
  P = vec3(root.x + b.x * h * c, h * t * (1.0 - 0.3 * bb * t), root.y + b.y * h * c);
  T = normalize(vec3(b.x * dc, 1.0 - 0.6 * bb * t, b.y * dc));
}
void main(){
  float u = aVert.x;
  float t = aVert.y;
  float kind = aD.z;
  float seed = aB.w;
  vec2 root = aA.xy;
  float h = aA.z;
  float qx = root.x / (2.0 * TANV * root.y);
  float yb = HOR - 0.5 * CAMY / (root.y * TANV);
  float yt = HOR + 0.5 * (h - CAMY) / (root.y * TANV);
  vec3 ps = pushed(qx, yb, yt);
  vec2 b = aB.xy + (breeze(root, seed) + ps.xy) * aB.z;
  float bl = length(b);
  if (bl > 1.3) b *= 1.3 / bl;
  vec3 cam = vec3(0.0, CAMY, 0.0);
  // out of focus: this plant's blur, as a radius in pixels and in metres where it stands
  float mpp = 2.0 * TANV * root.y / uRes.y;
  float coc = min(uRes.y * 0.0105 * abs(1.0 / max(root.y, 0.45) - uFocus), 0.011 * uRes.y);
  float bw = coc * mpp;
  vec3 p;
  vec3 n;
  float fade = 1.0;
  float soft;
  float grow = 1.0;
  if (kind < 1.5 || kind > 4.5) {
    // a blade of grass, a stem or a plume: a ribbon along the bent stem, turned toward the eye
    vec3 P;
    vec3 T;
    stemAt(kind > 4.5 ? mix(aA.w, 1.0, t) : t, root, h, b, P, T);
    vec2 toCam = normalize(-root);
    vec2 side = vec2(-toCam.y, toCam.x);
    float yaw = seed * 6.2832;
    vec2 across = kind < 0.5 ? normalize(mix(vec2(cos(yaw), sin(yaw)), side, 0.7)) : side;
    float w0 = aC.z * (kind < 0.5 ? pow(max(1.0 - t, 0.0), 0.75) : kind < 1.5 ? mix(1.0, 0.62, t) : 1.0);
    float wmin = 0.75 * mpp;
    float w = max(w0, wmin);
    fade = min(1.0, w0 / wmin);
    if (kind > 4.5) {
      float wg = w * 1.06 + bw;
      grow = wg / w;
      soft = bw / w;
      w = wg;
    } else {
      float wg = w + bw;
      fade *= w / wg;
      soft = bw / wg;
      w = wg;
    }
    p = P + vec3(across.x, 0.0, across.y) * (w * u);
    n = normalize(normalize(cam - P) * sqrt(max(1.0 - u * u, 0.0)) + vec3(side.x, 0.0, side.y) * (u * 0.9) + vec3(0.0, 0.25, 0.0));
  } else {
    // a part that grows from a point on the stem, set in a frame that follows the stem as it bends
    vec3 P0;
    vec3 T;
    stemAt(aA.w, root, h, b, P0, T);
    vec3 F = vec3(cos(aE.x), 0.0, sin(aE.x));
    vec3 A = normalize(T + F * aE.y - vec3(0.0, aE.w, 0.0));
    vec3 U = normalize(cross(A, vec3(-F.z, 0.0, F.x)));
    vec3 V = cross(A, U);
    if (kind > 3.5) {
      // the flower's centre: a small disc facing out of the bloom
      float rg = aC.y * 1.08 + bw;
      grow = rg / aC.y;
      soft = bw / aC.y;
      p = P0 + A * aC.z + (U * u + V * (2.0 * t - 1.0)) * rg;
      n = A;
    } else {
      float phi = aC.x;
      vec3 R = cos(phi) * U + sin(phi) * V;
      vec3 S = cross(A, R);
      float petal = kind < 2.5 ? 1.0 : 0.45;
      float wig = sin(uTime * (1.7 + fract(seed * 5.0)) + seed * 31.0 + phi * 2.0);
      float th0 = aC.w + (wig * 0.03 * (1.0 + 3.0 * uGust) + ps.z * (0.3 + 0.3 * wig) + length(b - aB.xy) * 0.22) * petal;
      float k = aD.x;
      float th = th0 + k * t;
      vec2 c = aC.y * vec2(cos(th0) - cos(th), sin(th) - sin(th0)) / k;
      vec3 nn = -cos(th) * R + sin(th) * A;
      float w = aC.z;
      float wg = w * 1.08 + bw;
      grow = wg / w;
      soft = bw / w;
      float us = u * grow;
      float ruf = aD.w > 0.5 && aD.w < 1.5 && kind < 2.5 ? 0.12 : 0.03;
      float wv = us * 3.6 + t * 7.0 + seed * 20.0 + phi;
      float wave = sin(wv) * ruf * t * t;
      p = P0 + R * c.x + A * c.y + S * (us * w) + nn * (w * (aD.y * us * us + wave));
      n = normalize(nn - S * (2.0 * aD.y * us + 3.6 * ruf * t * t * cos(wv)));
    }
  }
  vUV = vec2(u, t);
  vN = n;
  vP = p;
  vK = vec4(kind, aD.w, aE.z, seed);
  vFade = vec3(fade, soft, grow);
  gl_Position = vec4((p.x / (2.0 * TANV) - uView * p.z) * 2.0 / uAsp, (2.0 * HOR - 1.0) * p.z + (p.y - CAMY) / TANV, p.z - 0.2, p.z);
}`;

const PLANT_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUV;
in vec3 vN;
in vec3 vP;
in vec4 vK;
in vec3 vFade;
uniform sampler2D uNoise;
uniform vec3 uMul;
uniform vec3 uAdd;
uniform vec3 uHaze;
uniform vec2 uRes;
uniform float uDusk;
out vec4 outColor;
${LENS_GLSL}
const vec3 SUN = vec3(-0.497, 0.616, 0.611);
vec2 sn(vec2 p){
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return texture(uNoise, (i + f + 0.5) / 256.0).rg;
}
void main(){
  float u = vUV.x;
  float t = vUV.y;
  float kind = vK.x;
  float pal = vK.y;
  float tint = vK.z;
  float seed = vK.w;
  float ribbon = step(kind, 1.5);
  float au = abs(u) * mix(vFade.z, 1.0, ribbon);
  float e;            // how far inside the outline this point is
  vec3 c;
  float thin = 0.0;   // how much light comes through from behind
  float ao = 1.0;
  float body = 1.0;   // how solid: petals let what is behind them show
  vec3 N = normalize(vN);
  vec3 view = normalize(vec3(0.0, CAMY, 0.0) - vP);
  float back = 0.0;
  if (dot(N, view) < 0.0) { N = -N; back = 1.0; }

  if (kind < 0.5) {
    // frosted grass: steel blue down in the roots, silver in the blade, rimed white at the tip
    e = 1.0 - au;
    c = mix(vec3(0.25, 0.32, 0.5), vec3(0.6, 0.69, 0.85), smoothstep(0.0, 0.55, t));
    c = mix(c, vec3(0.74, 0.72, 0.85) * (0.72 + 0.4 * t), step(0.5, pal) * 0.7);
    c = mix(c, vec3(0.96, 0.98, 1.0), smoothstep(0.35, 1.0, t) * (0.6 + 0.4 * tint));
    c *= 0.86 + 0.26 * fract(seed * 13.7);
    ao = 0.55 + 0.45 * smoothstep(0.0, 0.4, t);
    thin = 0.35;
  } else if (kind < 1.5) {
    e = 1.0 - au;
    if (pal < 1.5) {
      c = mix(vec3(0.16, 0.25, 0.22), vec3(0.36, 0.47, 0.4), smoothstep(0.1, 1.0, t));
    } else {
      // the pale straw a plume stands on
      c = mix(vec3(0.46, 0.5, 0.62), vec3(0.8, 0.83, 0.9), smoothstep(0.0, 0.8, t));
    }
    ao = 0.6 + 0.4 * smoothstep(0.0, 0.3, t);
  } else if (kind < 2.5) {
    thin = 1.0;
    float pr;
    if (pal < 0.5) {
      // a tiny blossom: white, ice blue or a faint lavender
      pr = 1.36 * pow(t, 0.5) * sqrt(max(1.0 - pow(t, 3.4), 0.0));
      c = mix(vec3(0.985, 0.99, 1.0), vec3(0.7, 0.84, 1.0), smoothstep(0.45, 0.62, tint));
      c = mix(c, vec3(0.85, 0.8, 0.99), smoothstep(0.8, 0.9, tint));
      c *= 0.82 + 0.18 * smoothstep(0.0, 0.5, t);
      ao = 0.8 + 0.2 * t;
    } else if (pal < 1.5) {
      // the flower: broad crumpled petals of white silk, cool in their depths, with a breath of lavender
      // at the claw and the light coming through them
      pr = 1.16 * pow(t, 0.4) * sqrt(max(1.0 - pow(t, 7.0), 0.0)) * (1.0 + 0.05 * sin(t * 23.0 + seed * 50.0) * t);
      c = mix(vec3(0.8, 0.8, 0.95), vec3(0.975, 0.985, 1.0), smoothstep(0.0, 0.6, t));
      c = mix(c, vec3(0.86, 0.93, 1.0), tint * 0.35);
      c = mix(c, vec3(0.86, 0.85, 0.97), back * 0.35 * (1.0 - 0.5 * t));
      ao = 0.56 + 0.44 * smoothstep(0.0, 0.62, t);
      body = 0.8 + 0.14 * smoothstep(0.35, 0.0, t);
    } else if (pal < 4.5) {
      // a stamen: a pale thread with a grain of gold at its end
      float an = (t - 0.86) / 0.14;
      pr = t < 0.72 ? 0.34 : sqrt(max(1.0 - an * an, 0.0));
      c = mix(vec3(0.93, 0.92, 0.8), vec3(1.0, 0.76, 0.24), smoothstep(0.66, 0.76, t));
      thin = 0.3;
    } else {
      // a bud, still shut in its green
      pr = 1.5 * pow(t, 0.6) * sqrt(max(1.0 - pow(t, 2.4), 0.0));
      c = mix(vec3(0.2, 0.33, 0.25), vec3(0.5, 0.63, 0.52), t);
      c = mix(c, vec3(0.93, 0.96, 0.98), smoothstep(0.75, 1.0, t) * 0.7);
      thin = 0.3;
    }
    e = pr - au;
    // veins fanning from the claw
    float vv = au / (pr + 0.2);
    c *= 1.0 - 0.06 * pow(abs(sin(vv * 8.0 + seed * 9.0)), 6.0) * (1.0 - 0.5 * t) * step(pal, 1.5);
  } else if (kind < 3.5) {
    thin = 0.45;
    // a slender toothed leaf, dark against the snow, rimed at its edge
    float pr = 1.5 * pow(t, 0.55) * pow(max(1.0 - t, 0.0), 0.6) * (0.8 + 0.2 * abs(sin(t * 13.0 + seed * 6.0)));
    c = mix(vec3(0.11, 0.22, 0.19), vec3(0.3, 0.44, 0.38), t);
    e = pr - au;
    c += 0.07 * smoothstep(0.12, 0.0, au);
    float rime = smoothstep(0.3, 0.0, e) * 0.55 + smoothstep(0.6, 0.85, texture(uNoise, vUV * vec2(0.09, 0.3) + seed).g) * 0.3;
    c = mix(c, vec3(0.86, 0.92, 0.96), clamp(rime, 0.0, 0.8) * (0.4 + 0.6 * t));
    ao = 0.62 + 0.38 * smoothstep(0.0, 0.4, t);
  } else if (kind < 4.5) {
    vec2 q = vec2(u, 2.0 * t - 1.0) * vFade.z;
    float r = length(q);
    float ang = atan(q.y, q.x);
    float dots = sin(ang * 13.0 + seed * 20.0) * sin(r * 15.0 + seed * 9.0);
    e = 0.9 + 0.1 * sin(ang * 13.0 + seed * 20.0) - r;
    // a pale green heart in a ring of gold
    c = mix(vec3(0.8, 0.58, 0.2), vec3(1.0, 0.86, 0.42), smoothstep(-0.3, 0.6, dots));
    c = mix(vec3(0.66, 0.78, 0.5), c, max(smoothstep(0.25, 0.45, r), step(pal, 0.5)));
    c *= 1.0 - 0.2 * r;
    N = normalize(N + view * 0.8);
  } else {
    // a plume: a feather of fine white hairs along the stalk, thick at the spine and frayed at the edge
    float pr = pow(sin(3.1416 * pow(t, 0.62)), 0.7) * (0.92 - 0.25 * t);
    float hair = sn(vec2((t * 2.2 - au * 0.55) * 26.0 + seed * 90.0, au * 1.6 + seed * 50.0)).r;
    float hair2 = sn(vec2((t * 2.2 - au * 0.55) * 70.0 + seed * 30.0, au * 3.0 + 9.0)).g;
    e = pr * (0.5 + 0.55 * hair + 0.2 * hair2) - au;
    c = mix(vec3(0.86, 0.89, 0.97), vec3(1.0, 1.0, 1.0), smoothstep(0.0, 0.7, au / (pr + 0.05)) * 0.6 + 0.4 * hair2) * 1.08;
    thin = 1.0;
    body = 0.9;
    N = normalize(N + view * 0.6);
  }

  float fw = fwidth(e) + 1e-4;
  float sf = vFade.y;
  float alpha = mix(smoothstep(-0.5 * sf, 0.5 * sf + fw, e), smoothstep(0.0, max(fw, sf), e), ribbon) * vFade.x * body;
  // a petal or leaf seen edge-on thins away, so its curled rim is never a hard step
  float facing = abs(dot(normalize(vN), view));
  alpha *= mix(smoothstep(0.0, 0.2, facing), 1.0, max(ribbon, step(3.5, kind)));
  if (alpha < 0.004) discard;

  // cold soft light: the sun veiled high on the left and a little behind, blue from the sky, white thrown
  // up from the snow
  float diff = max(dot(N, SUN), 0.0);
  float through = max(dot(-N, SUN), 0.0) * thin;
  vec3 amb = mix(vec3(0.8, 0.85, 0.95), vec3(0.72, 0.81, 0.98), N.y * 0.5 + 0.5) * 0.84;
  vec3 light = amb * ao + vec3(1.0, 0.975, 0.93) * (diff * 0.5 + through * 0.5) * (0.55 + 0.45 * ao);
  // thin edges let more light through
  light += vec3(0.1, 0.11, 0.12) * thin * smoothstep(0.3, 0.0, e);
  vec3 col = c * light;
  // at dusk everything cools and dims, but the two flowers keep their own pale glow
  float bloom = step(1.5, kind) * step(kind, 2.5) * step(0.5, pal) * step(pal, 1.5);
  col = mix(col, col * vec3(0.9, 0.9, 1.08) + vec3(0.03, 0.01, 0.04), uDusk * 0.6 * (1.0 - bloom));
  col += vec3(0.1, 0.1, 0.09) * bloom * uDusk;
  // the air between
  float air = 1.0 - exp(-vP.z / 15.0);
  col = mix(col, uHaze, clamp(air, 0.0, 0.92));
  col = col * uMul + uAdd;
  vec2 uv = gl_FragCoord.xy / uRes;
  col *= 1.0 - 0.15 * pow(clamp(length((uv - 0.5) * vec2(1.0, 0.85)) * 1.3, 0.0, 1.0), 2.4);
  col += (texture(uNoise, (floor(gl_FragCoord.xy) + 0.5) / 256.0).a - 0.5) * 0.022;
  outColor = vec4(col * alpha, alpha);
}`;

// ---------------------------------------------------------------- falling snow, and what a click shakes loose

const FLAKE_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aVert;
layout(location = 1) in vec4 aP;      // x, y on the screen (scene units), radius, alpha
layout(location = 2) in vec4 aM;      // turn, squash, softness (0 a crisp flake .. 1 a blur near the lens), petal
uniform float uView;
uniform float uAsp;
out vec2 vQ;
out vec3 vM;
void main(){
  float c = cos(aM.x);
  float s = sin(aM.x);
  vec2 q = vec2(aVert.x, aVert.y * aM.y);
  vec2 p = aP.xy + vec2(q.x * c - q.y * s, q.x * s + q.y * c) * aP.z;
  vQ = aVert;
  vM = vec3(aP.w, aM.z, aM.w);
  gl_Position = vec4((p.x - uView) * 2.0 / uAsp, p.y * 2.0 - 1.0, 0.0, 1.0);
}`;

const FLAKE_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vQ;
in vec3 vM;
uniform vec3 uMul;
uniform vec3 uAdd;
out vec4 outColor;
void main(){
  float r = length(vQ);
  if (r > 1.0) discard;
  // a crisp flake has a bright core; one near the lens is a flat soft disc
  float core = exp(-r * r * 3.2) * (1.0 - r * r);
  float disc = smoothstep(1.0, 0.45, r);
  float a = mix(core, disc, vM.y) * vM.x;
  vec3 c = mix(vec3(1.0, 1.0, 1.0), vec3(0.9, 0.94, 1.0), vM.y);
  // a loose petal: white with a cool fold
  c = mix(c, mix(vec3(0.8, 0.86, 0.98), vec3(1.0), smoothstep(-0.6, 0.5, vQ.y)), vM.z);
  a = mix(a, smoothstep(1.0, 0.8, r) * vM.x, vM.z);
  c = c * uMul + uAdd;
  outColor = vec4(c * a, a);
}`;

// ---------------------------------------------------------------- bright cold day, low warm sun, lavender dusk

const GRADES: Grade[] = [
  { mul: [1, 1, 1], add: [0, 0, 0], warm: 0 },
  { mul: [1.05, 0.985, 0.9], add: [0.022, 0.008, -0.012], warm: 1 },
  { mul: [0.7, 0.69, 0.8], add: [0.045, 0.04, 0.062], warm: 0.45 },
];

// ---------------------------------------------------------------- planting

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const sstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const bandOf = (d: number) => Math.min(BANDS - 1, Math.max(0, Math.floor((Math.log(Math.max(d, NEAR) / NEAR) / Math.log(FAR / NEAR)) * BANDS)));

const STRIDE = 20;
// kinds, as the shader reads them
const BLADE = 0;
const STEM = 1;
const PETAL = 2;
const LEAF = 3;
const CENTRE = 4;
const PLUME = 5;
// what a petal is cut for
const TINY = 0;
const BLOOM = 1;
const STAMEN = 4;
const BUD = 5;

/** one of the two flowers, as the screen sees it: where its foot and its head are, and how far off it stands */
type Hero = { sx: number; foot: number; top: number; d: number };

type Field = {
  blades: Float32Array;
  parts: Float32Array;
  /** per band, far to near: first blade, blades, first part, parts */
  bands: Int32Array;
  heroes: Hero[];
  plumes: number;
  blossoms: number;
};

/** Everything that grows, for a screen of this shape. A generator, so it can be built in slices. */
function* plant(aspect: number, dens: number, winW: number, winH: number): Generator<unknown, Field, unknown> {
  const rand = rng(90210);
  const edge = aspect / 2;
  // 1 where the window is wide enough to leave free space beside the page's column of cards, 0 where the
  // cards fill the width (a phone, a narrow window)
  const wide = sstep(1040, 1320, winW);
  // the middle of that free space, measured in from the screen's edge (the column is about 820 px wide,
  // and a dock of buttons stands in the outer 70 px)
  const inset = Math.min(0.4, Math.max(0.15, ((winW - 823) / 4 + 35) / Math.max(1, winH)));
  const span = Math.min(1.25, Math.max(0.42, aspect / 1.6));

  // ---- where the two flowers stand: in the free space on each side of the page; in the lower corners on a phone
  const heroes: Hero[] = [];
  for (const sgn of [-1, 1]) {
    const sx = sgn * (edge - (0.07 + (inset - 0.07) * wide)) + (sgn < 0 ? 0.0 : -0.012 * wide);
    // on a phone the cards fill the width, so the flowers are small and low, their heads in the strip of
    // field under the last card
    const foot = -0.06 + 0.25 * wide + (sgn > 0 ? 0.025 * wide : 0);
    const top = 0.112 + 0.518 * wide + (sgn > 0 ? -0.035 * wide : 0.006 * (1 - wide));
    heroes.push({ sx, foot, top, d: (0.5 * CAM_Y) / ((HOR - foot) * TAN) });
  }

  // ---- the grass: fine blades, spread evenly over the screen from the lens to the far field
  const want = Math.round(44000 * dens * span);
  const bl: number[] = [];
  const bd: number[] = [];
  for (let i = 0; i < want; i++) {
    if (i % 400 === 399) yield;
    const d = 1 / (1 / 0.8 + (1 / 22 - 1 / 0.8) * Math.pow(rand(), 0.9));
    const sx = (rand() * 2 - 1) * (edge + 0.12);
    const x = sx * 2 * TAN * d;
    const r = rand();
    const r2 = rand();
    const r3 = rand();
    const r4 = rand();
    const r5 = rand();
    // thinner right under the lens, where a blade out of focus covers a great deal of the screen
    if (d < 1.3 && r5 < 0.45) continue;
    const tuft = 0.75 + 0.25 * Math.sin(x * 3.1 + 1.7 * Math.sin(d * 2.3)) * Math.sin(d * 2.7 + 1.3 * Math.sin(x * 2.1 + 1.0));
    let h = (0.1 + 0.24 * r * r) * tuft;
    if (r2 < 0.06) h = 0.3 + 0.2 * r;
    // a flower that stands low (on a phone) keeps a little clearing in front of it
    for (const hr of heroes) {
      const hh = CAM_Y + (hr.top - HOR) * 2 * TAN * hr.d;
      if (d < hr.d + 0.2 && Math.abs(sx - hr.sx) < 0.13) h = Math.min(h, hh * (0.22 + 0.2 * r));
    }
    const yaw = r3 * Math.PI * 2;
    const lean = 0.08 + 0.42 * r4;
    bl.push(x, d, h, 0, Math.cos(yaw) * lean, Math.sin(yaw) * lean, 0.55 + 0.6 * r2, rand(), 0, 0, 0.003 + 0.003 * r3 + h * 0.006, 0, 0, 0, BLADE, r4 < 0.28 ? 1 : 0, 0, 0, rand(), 0);
    bd.push(d);
  }

  // ---- everything cut from the patch: stems, plumes, leaves, petals, centres
  const pt: number[] = [];
  const pk: number[] = [];
  const pb: number[] = [];
  const camDist = (x: number, y: number, d: number) => Math.hypot(x, y - CAM_Y, d);
  const part = (key: number, band: number, row: number[]) => {
    for (let i = 0; i < STRIDE; i++) pt.push(row[i]);
    pk.push(key);
    pb.push(band);
  };

  // plume grasses: tall ones beside the page, short ones through the middle where the cards sit, and none
  // standing in front of a flower (they lean downwind, so the clear space reaches further upwind)
  const nPlumes = Math.round(84 * Math.sqrt(dens) * Math.max(0.6, span));
  let plumes = 0;
  for (let i = 0; i < nPlumes; i++) {
    yield;
    const d = 1 / (1 / 2.3 + (1 / 11 - 1 / 2.3) * Math.pow(rand(), 0.8));
    const sx = (rand() * 2 - 1) * (edge + 0.05);
    const beside = wide * sstep(0.5, 0.62, Math.abs(sx) / Math.max(edge, 0.2));
    const top = 0.25 + 0.07 * rand() + 0.03 * wide + beside * (0.1 + 0.24 * rand()) + 0.05 * sstep(6, 2.5, d);
    const la = (rand() - 0.5) * 1.6 + 0.35;
    const lm = 0.22 + 0.3 * rand();
    const seed = rand();
    const wd = 0.042 + 0.024 * rand();
    const lr = rand();
    const sr = rand();
    if (heroes.some((hr) => d < hr.d + 0.5 && sx > hr.sx - 0.06 - 0.16 * wide && sx < hr.sx + 0.05 + 0.05 * wide)) continue;
    const h = Math.max(0.3, CAM_Y + (Math.max(top, HOR - 0.5 * CAM_Y / (d * TAN) + 0.09) - HOR) * 2 * TAN * d);
    const long = Math.min(h * 0.6, 0.2 + 0.14 * lr);
    const x = sx * 2 * TAN * d;
    const band = bandOf(d);
    const B4 = [Math.cos(la) * lm, Math.sin(la) * lm, 0.6 + 0.3 * sr, seed];
    part(d + 0.02, band, [x, d, h, 0, ...B4, 0, 0, 0.0035, 0, 0, 0, STEM, 2, 0, 0, 0, 0]);
    part(d, band, [x, d, h, 1 - long / h, ...B4, 0, 0, wd, 0, 0, 0, PLUME, 0, 0, 0, sr, 0]);
    plumes++;
  }

  type Bloom = { tiny: boolean; x: number; d: number; h: number; len: number };
  const flower = (f: Bloom) => {
    const { tiny, x, d, h, len } = f;
    const seed = rand();
    const band = bandOf(d);
    const tintV = rand();
    // the two flowers look out at the reader, turned a little toward the page between them
    const fa = Math.atan2(-d, -x) + (tiny ? (rand() - 0.5) * 2.4 : (x < 0 ? -0.4 : 0.4) + (rand() - 0.5) * 0.2);
    // each of the two flowers arches a little away from the page, and looks back toward it
    const la = tiny ? rand() * Math.PI * 2 : (x < 0 ? Math.PI : 0) + (rand() - 0.5) * 1.0;
    const lm = tiny ? 0.05 + 0.3 * rand() : 0.1 + 0.06 * rand();
    const lx = Math.cos(la) * lm;
    const lz = Math.sin(la) * lm;
    const stiff = tiny ? 0.5 + 0.3 * rand() : 0.36;
    const tilt = tiny ? 0.4 + 0.8 * rand() : 1.05 + 0.15 * rand();
    const nod = tiny ? -0.1 + 0.3 * rand() : 0.12;
    const A4 = (at: number) => [x, d, h, at];
    const B4 = [lx, lz, stiff, seed];

    // the plant at rest, as the shader will stand it, to know what is in front of what
    const bb = lx * lx + lz * lz;
    const at = (t: number) => {
      const c = 0.25 * t + 0.75 * t * t;
      const dc = 0.25 + 1.5 * t;
      const T = [lx * dc, 1 - 0.6 * bb * t, lz * dc];
      const tl = Math.hypot(T[0], T[1], T[2]);
      return { P: [x + lx * h * c, h * t * (1 - 0.3 * bb * t), d + lz * h * c], T: [T[0] / tl, T[1] / tl, T[2] / tl] };
    };
    const frame = (t: number, face: number, tl: number, nd: number) => {
      const s = at(t);
      const F = [Math.cos(face), 0, Math.sin(face)];
      let A = [s.T[0] + F[0] * tl, s.T[1] - nd, s.T[2] + F[2] * tl];
      const al = Math.hypot(A[0], A[1], A[2]);
      A = [A[0] / al, A[1] / al, A[2] / al];
      const G = [-F[2], 0, F[0]];
      let U = [A[1] * G[2] - A[2] * G[1], A[2] * G[0] - A[0] * G[2], A[0] * G[1] - A[1] * G[0]];
      const ul = Math.hypot(U[0], U[1], U[2]);
      U = [U[0] / ul, U[1] / ul, U[2] / ul];
      const V = [A[1] * U[2] - A[2] * U[1], A[2] * U[0] - A[0] * U[2], A[0] * U[1] - A[1] * U[0]];
      return { P: s.P, A, U, V };
    };
    // a petal or leaf: where its middle is, for the order
    const grown = (fr: ReturnType<typeof frame>, phi: number, l: number, th0: number, k: number) => {
      const th = th0 + k * 0.55;
      const cr = (l * (Math.cos(th0) - Math.cos(th))) / k;
      const ca = (l * (Math.sin(th) - Math.sin(th0))) / k;
      const c = Math.cos(phi);
      const s = Math.sin(phi);
      return camDist(
        fr.P[0] + (c * fr.U[0] + s * fr.V[0]) * cr + fr.A[0] * ca,
        fr.P[1] + (c * fr.U[1] + s * fr.V[1]) * cr + fr.A[1] * ca,
        fr.P[2] + (c * fr.U[2] + s * fr.V[2]) * cr + fr.A[2] * ca,
      );
    };

    const head = frame(1, fa, tilt, nod);
    const headKey = camDist(head.P[0], head.P[1], head.P[2]);
    part(headKey + len * 1.2, band, [...A4(0), ...B4, 0, 0, len * (tiny ? 0.07 : 0.042), 0, 0, 0, STEM, 0, fa, tilt, tintV, nod]);
    const petal = (phi: number, l: number, w: number, th0: number, k: number, cup: number, cut: number) => {
      part(grown(head, phi, l, th0, k), band, [...A4(1), ...B4, phi, l, w, th0, k, cup, PETAL, cut, fa, tilt, cut === BLOOM ? rand() : tintV, nod]);
    };
    const p0 = rand() * 6.283;
    const fwd = len * 0.9;
    const centreKey = camDist(head.P[0] + head.A[0] * fwd, head.P[1] + head.A[1] * fwd, head.P[2] + head.A[2] * fwd);

    if (tiny) {
      const n = d > 8 ? 4 : 5;
      const open = 0.95 + 0.4 * rand();
      for (let i = 0; i < n; i++) petal(p0 + (i / n) * 6.283, len * (0.9 + 0.2 * rand()), len * 0.36, open, 0.3 + 0.3 * rand(), 0.3, TINY);
      part(centreKey, band, [x, d, h, 1, ...B4, 0, len * 0.22, len * 0.06, 0, 0, 0, CENTRE, TINY, fa, tilt, tintV, nod]);
      return;
    }

    // two slender leaves on the stem, and a bud on the far side of it
    const leaf = (t: number, face: number, l: number, w: number, th0: number, k: number) => {
      const fr = frame(t, face, 0, 0);
      part(grown(fr, 0, l, th0, k), band, [...A4(t), ...B4, 0, l, w, th0, k, 0.4, LEAF, 1, face, 0, rand(), 0]);
    };
    const out = Math.atan2(-d, -x);
    leaf(0.42 + 0.06 * rand(), out + 1.2, len * 1.25, len * 0.2, 0.95, 0.7);
    leaf(0.58 + 0.06 * rand(), out - 1.5, len * 1.05, len * 0.17, 0.8, 0.9);
    {
      const t = 0.82;
      const face = out - 1.35;
      const fr = frame(t, face, 1.5, -0.3);
      for (let i = 0; i < 3; i++) {
        const phi = (i / 3) * 6.283 + 0.4;
        part(grown(fr, phi, len * 0.42, 0.12, -0.3) - 0.001 * i, band, [...A4(t), ...B4, phi, len * 0.42, len * 0.1, 0.12, -0.3, 0.9, PETAL, BUD, face, 1.5, rand(), -0.3]);
      }
    }
    // the bloom: three rows of broad petals, the outer ones thrown wide, the inner ones still cupped
    const rows: [number, number, number, number, number, number][] = [
      [7, 1.0, 0.5, 1.08, 0.55, 0.34],
      [6, 0.88, 0.5, 0.72, 0.52, 0.44],
      [5, 0.7, 0.46, 0.5, 0.42, 0.36],
    ];
    rows.forEach(([n, l, w, open, curl, cup], row) => {
      for (let i = 0; i < n; i++) {
        petal(p0 + row * 0.5 + (i / n) * 6.283 + (rand() - 0.5) * 0.22, len * l * (0.93 + 0.14 * rand()), len * w * (0.94 + 0.12 * rand()), open + (rand() - 0.5) * 0.16, curl + (rand() - 0.5) * 0.18, cup + 0.1 * rand(), BLOOM);
      }
    });
    for (let i = 0; i < 18; i++) {
      const phi = (i / 18) * 6.283 + rand() * 0.3;
      const th0 = 0.2 + 0.5 * rand();
      part(grown(head, phi, len * 0.3, th0, 0.25) - len * 0.25, band, [...A4(1), ...B4, phi, len * (0.24 + 0.1 * rand()), len * 0.022, th0, 0.25, 0, PETAL, STAMEN, fa, tilt, rand(), nod]);
    }
    part(centreKey + len * 0.6, band, [x, d, h, 1, ...B4, 0, len * 0.11, len * 0.05, 0, 0, 0, CENTRE, BLOOM, fa, tilt, tintV, nod]);
  };

  // ---- the two flowers, each with tiny blossoms gathered about its foot
  let blossoms = 0;
  // a head about a tenth of the window's width beside the page; smaller in a phone's corner
  const lenS = 0.046 + (Math.min(0.1, 0.054 * aspect) - 0.046) * wide;
  for (const hr of heroes) {
    yield;
    const { sx, top, d } = hr;
    const sgn = Math.sign(sx);
    const h = CAM_Y + (top - HOR) * 2 * TAN * d;
    const x = sx * 2 * TAN * d;
    flower({ tiny: false, x, d, h, len: lenS * 2 * TAN * d * (sgn > 0 ? 0.94 : 1) });
    const n = Math.round(70 * (0.5 + 0.5 * dens));
    for (let i = 0; i < n; i++) {
      if (i % 6 === 5) yield;
      const a = rand() * 6.283;
      const r = Math.sqrt(-2 * Math.log(1 - rand() * 0.98)) * 0.42;
      const dd = Math.max(Math.min(1.3, d - 0.15), d + Math.sin(a) * r * 1.3 - 0.15);
      flower({ tiny: true, x: x + Math.cos(a) * r * (0.8 + 0.4 * wide), d: dd, h: Math.min(0.14 + 0.24 * rand(), h * 0.6), len: (0.02 + 0.016 * rand()) * (0.7 + 0.3 * wide) });
      blossoms++;
    }
  }
  // and a thin scatter of them over the rest of the field
  const loose = Math.round(170 * dens * span);
  for (let i = 0; i < loose; i++) {
    if (i % 6 === 5) yield;
    const d = 1 / (1 / 1.4 + (1 / 14 - 1 / 1.4) * Math.pow(rand(), 0.8));
    const sx = (rand() * 2 - 1) * (edge + 0.08);
    flower({ tiny: true, x: sx * 2 * TAN * d, d, h: 0.16 + 0.22 * rand(), len: 0.018 + 0.016 * rand() });
    blossoms++;
  }
  yield;

  // ---- far to near, by band; grass first in each band, then the parts
  const bOrder = Array.from({ length: bd.length }, (_, i) => i).sort((a, b) => bd[b] - bd[a]);
  yield;
  const pOrder = Array.from({ length: pk.length }, (_, i) => i).sort((a, b) => pb[b] - pb[a] || pk[b] - pk[a]);
  yield;
  const blades = new Float32Array(bOrder.length * STRIDE);
  const parts = new Float32Array(pOrder.length * STRIDE);
  const bands = new Int32Array(BANDS * 4);
  let cur = BANDS;
  for (let i = 0; i < bOrder.length; i++) {
    if (i % 2000 === 1999) yield;
    const o = bOrder[i] * STRIDE;
    for (let k = 0; k < STRIDE; k++) blades[i * STRIDE + k] = bl[o + k];
    const b = bandOf(bd[bOrder[i]]);
    while (cur > b) {
      cur--;
      bands[(BANDS - 1 - cur) * 4] = i;
    }
    bands[(BANDS - 1 - b) * 4 + 1]++;
  }
  while (cur > 0) {
    cur--;
    bands[(BANDS - 1 - cur) * 4] = bOrder.length;
  }
  cur = BANDS;
  for (let i = 0; i < pOrder.length; i++) {
    if (i % 2000 === 1999) yield;
    const o = pOrder[i] * STRIDE;
    for (let k = 0; k < STRIDE; k++) parts[i * STRIDE + k] = pt[o + k];
    const b = pb[pOrder[i]];
    while (cur > b) {
      cur--;
      bands[(BANDS - 1 - cur) * 4 + 2] = i;
    }
    bands[(BANDS - 1 - b) * 4 + 3]++;
  }
  while (cur > 0) {
    cur--;
    bands[(BANDS - 1 - cur) * 4 + 2] = pOrder.length;
  }
  return { blades, parts, bands, heroes, plumes, blossoms };
}

// ---------------------------------------------------------------- building and drawing

type Snow = { frame: (ctx: FrameContext) => void; draw: (ctx: FrameContext) => void; press: (x: number, y: number) => void };

// a grass blade: a tapering ribbon; and the patch every other part is cut from
const RIBBON = new Float32Array([-1, 0, 1, 0, -1, 0.26, 1, 0.26, -1, 0.5, 1, 0.5, -1, 0.72, 1, 0.72, -1, 0.9, 1, 0.9, 0, 1]);
const PATCH = (() => {
  const us = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1];
  const ts = [0, 0.1, 0.21, 0.33, 0.45, 0.57, 0.68, 0.78, 0.87, 0.94, 1];
  const v: number[] = [];
  for (let c = 0; c < us.length - 1; c++) {
    if (c > 0) v.push(us[c], ts[0]);
    for (let r = 0; r < ts.length; r++) v.push(us[c], ts[r], us[c + 1], ts[r]);
    if (c < us.length - 2) v.push(us[c + 1], ts[ts.length - 1]);
  }
  return new Float32Array(v);
})();
const QUAD = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);

const FLAKES = 620;
const LOOSE = 96;
const SPARKS = 36; // about each flower's foot

function* makeSnow(gl: WebGL2RenderingContext, ctx: FrameContext): Generator<unknown, Snow | null, unknown> {
  const dev = process.env.NODE_ENV !== "production";
  const dens = Math.min(1, Math.max(0.3, ctx.density));
  const rand = rng(4471);

  const links: [string, Linked][] = [];
  const start = (name: string, vs: string, fs: string) => {
    const l = ctx.link(vs, fs);
    links.push([name, l]);
    const cache = new Map<string, WebGLUniformLocation | null>();
    return {
      prog: l.program,
      u: (n: string) => {
        if (!cache.has(n)) cache.set(n, gl.getUniformLocation(l.program, n));
        return cache.get(n) ?? null;
      },
    };
  };
  const plantP = start("plants", PLANT_VS, PLANT_FS);
  const flakeP = start("flakes", FLAKE_VS, FLAKE_FS);
  yield;

  // one mesh and one buffer of instances each for the grass and for the flowers' parts
  const mesh = (shape: Float32Array) => {
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, shape, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    for (let i = 0; i < 5; i++) {
      gl.enableVertexAttribArray(1 + i);
      gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, STRIDE * 4, i * 16);
      gl.vertexAttribDivisor(1 + i, 1);
    }
    gl.bindVertexArray(null);
    return { vao, buf, verts: shape.length / 2 };
  };
  const bladeMesh = mesh(RIBBON);
  const partMesh = mesh(PATCH);
  let field: Field | null = null;
  let builtFor = 0;
  let regrow: Generator<unknown, Field, unknown> | null = null;
  let regrowFor = 0;
  let builtW = 0;
  let settle = 0;
  const install = (f: Field, aspect: number) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, bladeMesh.buf);
    gl.bufferData(gl.ARRAY_BUFFER, f.blades, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, partMesh.buf);
    gl.bufferData(gl.ARRAY_BUFFER, f.parts, gl.STATIC_DRAW);
    field = f;
    builtFor = aspect;
  };
  const aspect0 = ctx.width / Math.max(1, ctx.height);
  builtW = ctx.viewWidth;
  install(yield* plant(aspect0, dens, ctx.viewWidth, ctx.viewHeight), aspect0);

  // ---- snow in the air: each flake lives on the screen at a depth of its own, far ones first
  const nFlakes = Math.round(FLAKES * (0.45 + 0.55 * dens));
  const fl = Array.from({ length: nFlakes }, () => {
    const d = 0.55 * Math.pow(45, Math.pow(rand(), 0.75));
    return { x: (rand() * 2 - 1) * 1.4, y: rand() * 1.2 - 0.1, d, vx: 0, vy: 0, r: 0.0055 + 0.006 * rand(), ph: rand() * 6.283, sp: 0.75 + 0.5 * rand() };
  }).sort((a, b) => b.d - a.d);
  const nFar = fl.findIndex((f) => f.d < 3);
  type Loose = { x: number; y: number; vx: number; vy: number; a: number; va: number; f: number; r: number; life: number; petal: number };
  const loose: Loose[] = [];
  const sparks = Array.from({ length: SPARKS * 2 }, (_, i) => ({ hero: i % 2, a: rand(), b: rand(), c: rand(), e: rand() }));
  const flakeData = new Float32Array((nFlakes + LOOSE + sparks.length) * 8);
  const flakeVao = gl.createVertexArray()!;
  gl.bindVertexArray(flakeVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, QUAD, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const flakeBuf = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, flakeBuf);
  gl.bufferData(gl.ARRAY_BUFFER, flakeData.byteLength, gl.DYNAMIC_DRAW);
  for (let i = 0; i < 2; i++) {
    gl.enableVertexAttribArray(1 + i);
    gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 32, i * 16);
    gl.vertexAttribDivisor(1 + i, 1);
  }
  gl.bindVertexArray(null);
  yield;

  // ---- the pointer's strokes
  const trailP = new Float32Array(TRAIL * 4);
  const trailV = new Float32Array(TRAIL * 4);
  const trailBox = new Float32Array(4);
  let slot = 1;
  const last = { x: 0, y: 0, t: 0, ok: false, dx: 0, dy: 0 };
  let gust = 0;
  // one over the distance in focus, and where the light sits between ice (0), pearl (0.5) and dawn (1)
  let focus = 1 / 3;
  let tone = 0.5;
  const emit = (x: number, y: number, r: number, vx: number, vy: number, strength: number) => {
    const o = slot * 4;
    trailP.set([x, y, r, 0], o);
    trailV.set([vx, vy, strength, 0], o);
    slot = slot + 1 >= TRAIL ? 1 : slot + 1;
  };

  const frame = (ctx: FrameContext) => {
    const dt = ctx.dt;
    for (let i = 1; i < TRAIL; i++) {
      trailP[i * 4 + 3] += dt;
      if (trailP[i * 4 + 3] > 3.4) trailV[i * 4 + 2] = 0;
    }
    const p = ctx.pointer;
    if (p.here) {
      const moved = last.ok ? Math.hypot(p.x - last.x, p.y - last.y) : 0;
      if (!last.ok || moved > 0.028 || ctx.time - last.t > 0.07) {
        if (last.ok && moved > 1e-4) {
          last.dx = (p.x - last.x) / moved;
          last.dy = (p.y - last.y) / moved;
          if (p.push > 0.04) {
            const k = Math.min(1.4, p.push * 1.9);
            emit(p.x, p.y, 0.1, last.dx * k, last.dy * k, 1);
          }
        }
        last.x = p.x;
        last.y = p.y;
        last.t = ctx.time;
        last.ok = true;
      }
      trailP.set([p.x, p.y, 0.075, 0], 0);
      trailV.set([0, 0, 0.3 * Math.min(1, p.push * 3), 0], 0);
    } else {
      trailV[2] = 0;
      last.ok = false;
    }
    trailBox.set([1e9, 1e9, -1e9, -1e9]);
    for (let i = 0; i < TRAIL; i++) {
      if (trailV[i * 4 + 2] <= 0.001) continue;
      const reach = trailP[i * 4 + 2] * 2.6;
      trailBox[0] = Math.min(trailBox[0], trailP[i * 4] - reach);
      trailBox[1] = Math.min(trailBox[1], trailP[i * 4 + 1] - reach);
      trailBox[2] = Math.max(trailBox[2], trailP[i * 4] + reach);
      trailBox[3] = Math.max(trailBox[3], trailP[i * 4 + 1] + reach);
    }
    gust += (Math.min(1, p.here ? p.push : 0) - gust) * (1 - Math.exp(-dt * 1.5));

    // the pointer's height slides the focus: low on the screen, the near grass; around the flowers' heads,
    // the flowers; high up, the far field and the range. With no pointer the flowers are in focus.
    const rest = field && field.heroes.length ? 1 / field.heroes[0].d : 1 / 3;
    let wantF = rest;
    let wantT = 0.5 + 0.4 * Math.sin(ctx.time * 0.06);
    if (p.here) {
      wantF = p.y < 0.42 ? 1 / 1.4 + (rest - 1 / 1.4) * sstep(0.02, 0.42, p.y) : rest + (1 / 18 - rest) * sstep(0.42, 0.9, p.y);
      const asp = ctx.width / Math.max(1, ctx.height);
      wantT = clamp01((p.x - ctx.view) / asp + 0.5);
    }
    focus += (wantF - focus) * (1 - Math.exp(-dt * 2.4));
    tone += (wantT - tone) * (1 - Math.exp(-dt * 0.9));
    // the light drifts with the pointer's travel: ice blue at the left, pearl in the middle, a faint lavender
    // dawn at the right. It rides on the time of day, so every pass takes it.
    const g = ctx.grade;
    const k0 = sstep(0.5, 0, tone);
    const k1 = sstep(0.5, 1, tone);
    g.mul[0] *= 1.012 - 0.075 * k0 + 0.03 * k1;
    g.mul[1] *= 1.0 - 0.012 * k0 - 0.028 * k1;
    g.mul[2] *= 0.985 + 0.06 * k0 + 0.015 * k1;
    g.add[0] += 0.01 * k1;
    g.add[2] += 0.01 * k0 + 0.006 * k1;
    g.warm += 0.5 * k1;
    ctx.gl.uniform1f(ctx.u("uSoft"), sstep(1 / 8, 1 / 1.6, focus));
  };

  // the flakes drift down on the wind, swirl where the pointer passes, and vanish as they reach the snow
  const moveFlakes = (ctx: FrameContext) => {
    const dt = ctx.dt;
    const t = ctx.time;
    const p = ctx.pointer;
    const half = ctx.width / Math.max(1, ctx.height) / 2 + 0.08;
    const px = 1 / Math.max(1, ctx.height);
    const blow = 0.1 + 0.07 * Math.sin(t * 0.23) + 0.05 * Math.sin(t * 0.61 + 1.3) + gust * 0.25;
    let n = 0;
    for (let i = 0; i < fl.length; i++) {
      const f = fl[i];
      const k = 1 / (2 * TAN * Math.pow(f.d, 0.85));
      const wantX = (blow + 0.05 * Math.sin(t * 0.9 * f.sp + f.ph)) * k;
      const wantY = -(0.2 + 0.05 * Math.sin(t * 0.7 + f.ph * 1.7)) * f.sp * k;
      f.vx += (wantX - f.vx) * Math.min(1, dt * 1.6);
      f.vy += (wantY - f.vy) * Math.min(1, dt * 1.6);
      if (p.here && p.push > 0.03) {
        const dx = f.x - p.x;
        const dy = f.y - p.y;
        const dd = Math.hypot(dx, dy);
        if (dd < 0.15) {
          const w = (1 - dd / 0.15) * p.push * dt * 9 * Math.min(1.5, 0.5 + k);
          f.vx += (dx / (dd + 0.01)) * w * 0.35 + last.dx * w + (-dy / (dd + 0.01)) * w * 0.3;
          f.vy += (dy / (dd + 0.01)) * w * 0.35 + last.dy * w + (dx / (dd + 0.01)) * w * 0.3;
        }
      }
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      const floor = HOR - (0.5 * CAM_Y) / (f.d * TAN);
      if (f.y < Math.max(-0.08, floor - 0.01) || f.y > 1.25) {
        f.y = f.y > 1.25 ? Math.max(-0.05, floor) + 0.1 : 1.06 + rand() * 0.1;
        f.x = ctx.view + (rand() * 2 - 1) * half;
        f.vx = wantX;
        f.vy = wantY;
      }
      if (f.x > ctx.view + half) f.x -= 2 * half;
      else if (f.x < ctx.view - half) f.x += 2 * half;
      // a flake out of focus is a big, soft, faint disc; in focus it is small and bright
      const r0 = f.r / (2 * TAN * f.d);
      const coc = Math.min(0.0105 * Math.abs(1 / Math.max(f.d, 0.45) - focus), 0.011) * 1.3;
      const near = clamp01(coc / (r0 + coc * 0.5 + 1e-5));
      let r = r0 + coc;
      let a = 0.92 * Math.max(0.16, (r0 * r0) / (r * r)) * (1 + 0.5 * near) * sstep(floor - 0.01, floor + 0.035, f.y);
      const rmin = 0.85 * px;
      if (r < rmin) {
        a *= (r / rmin) * (r / rmin) * 1.6;
        r = rmin;
      }
      const o = n * 8;
      flakeData[o] = f.x;
      flakeData[o + 1] = f.y;
      flakeData[o + 2] = r;
      flakeData[o + 3] = Math.min(1, a);
      flakeData[o + 4] = Math.atan2(f.vy, f.vx);
      flakeData[o + 5] = 0.85;
      flakeData[o + 6] = near;
      flakeData[o + 7] = 0;
      n++;
    }
    // sparks of light drifting up about each flower's foot, each winking in its own time
    const hs = field ? field.heroes : [];
    for (const s of sparks) {
      const hr = hs[s.hero];
      if (!hr) continue;
      const rise = (s.a + t * (0.012 + 0.02 * s.c)) % 1;
      const reach = hr.top - hr.foot;
      const x = hr.sx + (s.b - 0.5) * (0.07 + reach * 0.5) * (1.2 - 0.6 * rise) + 0.012 * Math.sin(t * 0.7 + s.e * 20);
      const y = hr.foot + 0.02 + rise * reach * 0.62;
      const wink = 0.5 + 0.5 * Math.sin(t * (1.2 + 2.2 * s.e) + s.a * 40);
      const r0 = (0.0042 + 0.004 * s.c) * (0.6 + 0.4 * Math.min(1, reach * 3));
      const coc = Math.min(0.0105 * Math.abs(1 / hr.d - focus), 0.011);
      const r = Math.max(r0 + coc, 1.1 * px);
      const o = n * 8;
      flakeData[o] = x;
      flakeData[o + 1] = y;
      flakeData[o + 2] = r;
      flakeData[o + 3] = Math.min(1, wink * wink * Math.sin(rise * Math.PI) * 1.2 * Math.max(0.2, (r0 * r0) / (r * r)));
      flakeData[o + 4] = 0;
      flakeData[o + 5] = 1;
      flakeData[o + 6] = clamp01(coc / (r0 + 1e-5)) * 0.8;
      flakeData[o + 7] = 0;
      n++;
    }
    // what a click shook loose: petals and clots of snow, tumbling down
    for (let i = loose.length - 1; i >= 0; i--) {
      const l = loose[i];
      l.life -= dt / 4.5;
      if (l.life <= 0 || l.y < -0.1) {
        loose.splice(i, 1);
        continue;
      }
      l.vx += (blow * 0.8 + Math.sin(t * 1.3 + l.f) * 0.12 - l.vx) * dt * 1.4;
      l.vy += (-0.16 - 0.05 * l.petal + Math.sin(t * 1.9 + l.a) * 0.06 - l.vy) * dt * 1.2;
      l.x += l.vx * dt;
      l.y += l.vy * dt;
      l.a += l.va * dt;
      l.f += dt * 4;
      const o = n * 8;
      flakeData[o] = l.x;
      flakeData[o + 1] = l.y;
      flakeData[o + 2] = l.r;
      flakeData[o + 3] = Math.min(1, l.life * 3) * (l.petal ? 0.95 : 0.9);
      flakeData[o + 4] = l.a;
      flakeData[o + 5] = l.petal ? 0.25 + 0.5 * Math.abs(Math.cos(l.f)) : 1;
      flakeData[o + 6] = 0;
      flakeData[o + 7] = l.petal;
      n++;
    }
    return n;
  };

  const press = (x: number, y: number) => {
    // a sharp puff that rocks every plant near it, and a small flurry
    emit(x, y, 0.17, 0, 0.35, 1.7);
    for (let i = 0; i < 26 && loose.length < LOOSE; i++) {
      const a = rand() * 6.283;
      const s = 0.08 + 0.3 * rand();
      const petal = i % 3 === 0 ? 0 : 1;
      loose.push({
        x: x + Math.cos(a) * 0.02, y: y + Math.sin(a) * 0.02, vx: Math.cos(a) * s, vy: Math.sin(a) * s + 0.12, a: rand() * 6.283, va: (rand() - 0.5) * 6,
        f: rand() * 6.283, r: petal ? 0.006 + 0.007 * rand() : 0.003 + 0.004 * rand(), life: 0.6 + 0.4 * rand(), petal,
      });
    }
  };

  const haze = new Float32Array(3);
  const range = (m: typeof bladeMesh, first: number, count: number) => {
    gl.bindVertexArray(m.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.buf);
    for (let i = 0; i < 5; i++) gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, STRIDE * 4, first * STRIDE * 4 + i * 16);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, m.verts, count);
  };
  const flakes = (ctx: FrameContext, first: number, count: number) => {
    if (count <= 0) return;
    gl.useProgram(flakeP.prog);
    gl.uniform1f(flakeP.u("uView"), ctx.view);
    gl.uniform1f(flakeP.u("uAsp"), ctx.width / Math.max(1, ctx.height));
    gl.uniform3fv(flakeP.u("uMul"), ctx.grade.mul);
    gl.uniform3fv(flakeP.u("uAdd"), ctx.grade.add);
    gl.bindVertexArray(flakeVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, flakeBuf);
    for (let i = 0; i < 2; i++) gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 32, first * 32 + i * 16);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
  };

  const draw = (ctx: FrameContext) => {
    const aspect = ctx.width / Math.max(1, ctx.height);
    // a window that changed shape: once it has settled, the meadow is replanted for it over a few frames
    const changed = Math.abs(aspect - builtFor) > 0.03 * builtFor || Math.abs(ctx.viewWidth - builtW) > 24;
    if (changed && (!regrow || Math.abs(aspect - regrowFor) > 0.03 * regrowFor)) {
      settle += ctx.dt;
      if (settle > 0.25) {
        regrow = plant(aspect, dens, ctx.viewWidth, ctx.viewHeight);
        regrowFor = aspect;
        builtW = ctx.viewWidth;
        settle = 0;
      }
    } else settle = 0;
    if (regrow) {
      const end = performance.now() + 4;
      while (regrow && performance.now() < end) {
        const r = regrow.next();
        if (r.done) {
          install(r.value, regrowFor);
          regrow = null;
        }
      }
    }
    const f = field;
    if (!f) return;
    const n = moveFlakes(ctx);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ARRAY_BUFFER, flakeBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, flakeData, 0, n * 8);
    flakes(ctx, 0, nFar);

    gl.useProgram(plantP.prog);
    const dusk = sstep(0.55, 1, ctx.scroll);
    const w = ctx.grade.warm * 0.4;
    haze[0] = 0.845 + (0.94 - 0.845) * w;
    haze[1] = 0.895 + (0.87 - 0.895) * w;
    haze[2] = 0.955 + (0.86 - 0.955) * w;
    gl.uniform1f(plantP.u("uTime"), ctx.time);
    gl.uniform1f(plantP.u("uView"), ctx.view);
    gl.uniform1f(plantP.u("uAsp"), aspect);
    gl.uniform1f(plantP.u("uGust"), gust);
    gl.uniform1f(plantP.u("uFocus"), focus);
    gl.uniform1f(plantP.u("uDusk"), dusk);
    gl.uniform2f(plantP.u("uRes"), ctx.width, ctx.height);
    gl.uniform1i(plantP.u("uNoise"), 0);
    gl.uniform3fv(plantP.u("uMul"), ctx.grade.mul);
    gl.uniform3fv(plantP.u("uAdd"), ctx.grade.add);
    gl.uniform3fv(plantP.u("uHaze"), haze);
    gl.uniform4fv(plantP.u("uTrailP"), trailP);
    gl.uniform4fv(plantP.u("uTrailV"), trailV);
    gl.uniform4fv(plantP.u("uTrailBox"), trailBox);
    for (let b = 0; b < BANDS; b++) {
      const o = b * 4;
      if (f.bands[o + 1] > 0) range(bladeMesh, f.bands[o], f.bands[o + 1]);
      if (f.bands[o + 3] > 0) range(partMesh, f.bands[o + 2], f.bands[o + 3]);
    }

    flakes(ctx, nFar, n - nFar);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  };

  for (const [name, l] of links) {
    yield* l.wait();
    if (!l.ok()) {
      console.warn(`[snow ${name}]`, l.log());
      return null;
    }
  }
  if (dev) {
    (globalThis as unknown as Record<string, unknown>).__snow = () => ({
      density: dens, blades: field ? field.blades.length / STRIDE : 0, parts: field ? field.parts.length / STRIDE : 0, plumes: field?.plumes ?? 0, blossoms: field?.blossoms ?? 0, flakes: nFlakes, loose: loose.length, window: [viewport.width, viewport.height],
    });
  }
  return { frame, draw, press };
}

// ---------------------------------------------------------------- the stage

/** the scene's recipe, for the engine */
export function snowStage(): StageConfig {
  let snow: Snow | null = null;
  return {
    name: "snow",
    frag: FRAG,
    grades: GRADES,
    // the view never moves with the pointer: it only stirs the plants and the snow
    parallax: 0,
    maxScale: 1.25,
    onInit: function* (ctx) {
      if (ctx.gl2) snow = yield* makeSnow(ctx.gl2, ctx);
    },
    onFrame: (ctx) => snow?.frame(ctx),
    onDraw: (ctx) => snow?.draw(ctx),
    onDown: (x, y) => snow?.press(x, y),
  };
}
