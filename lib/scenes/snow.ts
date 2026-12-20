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

import { STAGE_HEADER, viewport, type FrameContext, type Grade, type Linked, type StageConfig } from "@/lib/stage-engine";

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
uniform sampler2D uRange;         // the mountains, painted once (see RANGE_FS)
uniform vec4 uBox;                // the part of the scene that painting covers: x0, y0, x1, y1
uniform float uBaked;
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
  // the polar sun, low and high on the left behind thin cloud: a soft white disc, a wide warm glow, the faint
  // ring that ice in the air draws round it (the 22 degree halo) with its two sun dogs, and long soft rays
  // through the cloud. A warmer band lies along the horizon under it.
  float asp = uRes.x / uRes.y;
  vec2 sunP = vec2(-min(0.62, 0.36 * asp) + uView * 0.6, 0.9);
  vec2 sd = s - sunP;
  float sr = length(sd);
  float above = smoothstep(HOR - 0.01, HOR + 0.05, s.y);
  col += vec3(1.0, 0.84, 0.64) * 0.085 * exp(-sr * 3.4) * above;
  col += vec3(1.0, 0.94, 0.84) * 0.16 * exp(-sr * sr * 320.0) * above;
  col = mix(col, vec3(1.0, 0.985, 0.95), smoothstep(0.032, 0.02, sr) * (0.85 - 0.45 * cover) * above);
  float ang = atan(sd.y, sd.x);
  float ray = nz(vec2(ang * 9.0, 7.0)) * nz(vec2(ang * 23.0 + 3.0, 1.0 + uTime * 0.01));
  col += vec3(1.0, 0.93, 0.8) * 0.055 * ray * exp(-sr * 1.6) * above * (0.45 + 0.55 * cover);
  float halo = 0.47;
  float ring = exp(-pow((sr - halo) / 0.02, 2.0));
  vec3 spec = mix(vec3(1.0, 0.6, 0.46), vec3(0.62, 0.8, 1.0), smoothstep(halo - 0.025, halo + 0.03, sr));
  col += spec * ring * 0.045 * above * (0.6 + 0.4 * cover);
  vec2 dog = vec2(abs(sd.x) - halo - 0.01, sd.y);
  float dogs = exp(-dog.y * dog.y * 1800.0) * exp(-max(dog.x, 0.0) * 26.0 - max(-dog.x, 0.0) * 160.0);
  col += mix(vec3(1.0, 0.58, 0.42), vec3(0.9, 0.94, 1.0), smoothstep(-0.01, 0.06, dog.x)) * dogs * 0.16 * above;
  col += vec3(1.0, 0.82, 0.62) * 0.06 * exp(-up * 6.0) * smoothstep(0.9, -0.9, s.x - sunP.x * 0.5) * above;

  // the mountains: read from their painting, sharper or softer as the focus slides
  float blur = 0.0025 + 0.012 * uSoft;
  vec2 mu = (s - uBox.xy) / (uBox.zw - uBox.xy);
  // (read everywhere, so the texture's level is chosen steadily, and kept only inside the painting)
  vec4 m = texture2D(uRange, clamp(mu, 0.0, 1.0), 0.3 + 2.5 * uSoft * uSoft) * uBaked * step(0.0, mu.y) * smoothstep(1.0, 0.96, mu.y);
  m.rgb += (haze - vec3(0.845, 0.895, 0.955)) * m.a * 0.6;
  col = col * (1.0 - m.a) + m.rgb;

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

// ---------------------------------------------------------------- the mountains, painted once into a texture

/*
  A real piece of land, walked through by each pixel's line of sight: ridged ground whose folds run down from
  the peaks, lit by one sun from the left, in shade on the right, with the shadow each ridge throws on the
  next. Snow lies wherever the ground is not too steep; rock shows on the steep faces and the scoured
  ridges; a dark hem of trees and scree stands at the foot; and the air thickens with distance, so the far
  range is paler and flatter than the near one. The middle is kept low and hazy for the page that sits over
  it. This is far too much to work out every frame, so it is painted once, in strips, and the backdrop only
  reads it.
*/
// the painting covers the screen's width (so a phone's narrow view is as finely painted as a wide one) and
// this much of its height
const RANGE_Y = [HOR - 0.012, HOR + 0.5];

const RANGE_VS = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

const RANGE_FS = /* glsl */ `
${LENS_GLSL}
uniform vec4 uBox;
const vec3 SUNM = vec3(-0.78, 0.56, -0.28);
// folded ground: each finer fold is strongest along the crest of the one before, so ridges branch downhill
float folds(vec2 p, int n){
  float a = 0.5, v = 0.0, w = 1.0;
  for (int i = 0; i < 8; i++) {
    if (i >= n) break;
    float r = 1.0 - abs(2.0 * nz(p) - 1.0);
    r *= r;
    v += a * r * w;
    w = clamp(r * 1.7 + 0.15, 0.0, 1.0);
    p = ROT * p * 2.08 + 3.1;
    a *= 0.5;
  }
  return v;
}
// how open the middle is at this bearing, 0 straight ahead .. 1 out to the sides
float sideOf(vec2 p){ return smoothstep(0.04, 0.5, abs(p.x / p.y + 0.03)); }
float land(vec2 p, int n){
  float amp = 1.75 * smoothstep(3.0, 5.4, p.y) * smoothstep(21.0, 16.0, p.y) * mix(mix(0.14, 1.0, sideOf(p)), 0.95, smoothstep(7.0, 10.5, p.y));
  vec2 q = p * 0.4 + (vec2(nz(p * 0.31 + 11.0), nz(p * 0.31 + 23.0)) - 0.5) * 0.9;
  return amp * (0.34 * nz(p * 0.19 + 5.0) + 0.92 * folds(q, n));
}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 s = mix(uBox.xy, uBox.zw, uv);
  vec3 rd = normalize(vec3(s.x * 2.0 * TANV, (s.y - HOR) * 2.0 * TANV, 1.0));
  vec3 ro = vec3(0.0, 0.05, 0.0);
  float t = 3.0 / rd.z;
  float hit = 0.0;
  float prev = t;
  for (int i = 0; i < 150; i++) {
    vec3 q = ro + rd * t;
    if (q.z > 21.0) break;
    float gap = q.y - land(q.xz, 5);
    if (gap < 0.0) { hit = 1.0; break; }
    prev = t;
    t += max(0.008 * t, 0.34 * gap);
  }
  if (hit < 0.5) { gl_FragColor = vec4(0.0); return; }
  for (int i = 0; i < 6; i++) {
    float m = 0.5 * (prev + t);
    vec3 q = ro + rd * m;
    if (q.y < land(q.xz, 5)) t = m; else prev = m;
  }
  vec3 P = ro + rd * t;
  float hgt = land(P.xz, 8);
  float e = 0.0016 * t;
  vec3 n = normalize(vec3(land(P.xz - vec2(e, 0.0), 8) - land(P.xz + vec2(e, 0.0), 8), 2.0 * e, land(P.xz - vec2(0.0, e), 8) - land(P.xz + vec2(0.0, e), 8)));
  // the broad lie of the slope, for where snow holds and where trees stand
  float e2 = 0.02 * t;
  vec3 nb = normalize(vec3(land(P.xz - vec2(e2, 0.0), 4) - land(P.xz + vec2(e2, 0.0), 4), 2.0 * e2, land(P.xz - vec2(0.0, e2), 4) - land(P.xz + vec2(0.0, e2), 4)));
  // the shadow the ground between here and the sun throws
  float sh = 1.0;
  float st = 0.04;
  for (int i = 0; i < 22; i++) {
    vec3 q = P + SUNM * st;
    sh = min(sh, 9.0 * (q.y - land(q.xz, 4)) / st + 0.25);
    st += 0.05 + 0.12 * st;
  }
  sh = clamp(sh, 0.0, 1.0);
  float diff = max(dot(n, normalize(SUNM)), 0.0);
  // rock where it is steep, and along ridges the wind has scoured; snow keeps to the gullies and the gentler ground
  float grain = nz(P.xz * 7.0) * 0.6 + nz(P.xz * 19.0) * 0.4;
  float steep = 1.0 - smoothstep(0.42, 0.7, n.y + (grain - 0.5) * 0.3);
  float scour = smoothstep(0.62, 0.9, folds(P.xz * 0.4 + 2.0, 3)) * smoothstep(0.35, 0.75, grain) * 0.6;
  float rock = clamp(steep + scour, 0.0, 1.0) * smoothstep(0.1, 0.4, hgt);
  // beds in the rock, tilted a little, and joints down the face
  float bed = fract(hgt * 14.0 + P.x * 0.9 + nz(P.xz * 2.0) * 1.6);
  vec3 stone = mix(vec3(0.34, 0.38, 0.49), vec3(0.56, 0.57, 0.63), 0.35 + 0.4 * grain + 0.25 * smoothstep(0.1, 0.5, bed) * smoothstep(0.9, 0.5, bed));
  vec3 snow = vec3(0.97, 0.975, 0.99) * (0.96 + 0.06 * grain);
  vec3 alb = mix(snow, stone, rock * 0.8);
  // trees and scree gathering at the foot
  float low = smoothstep(0.42, 0.12, hgt + 0.16 * nz(P.xz * 1.7 + 3.0));
  float trees = low * smoothstep(0.42, 0.62, nz(P.xz * vec2(26.0, 17.0)) * 0.6 + nz(P.xz * 3.1) * 0.4) * smoothstep(0.55, 0.8, nb.y);
  alb = mix(alb, vec3(0.2, 0.27, 0.31), trees * 0.7);
  vec3 sky = mix(vec3(0.5, 0.6, 0.83), vec3(0.62, 0.72, 0.93), n.y);
  vec3 col = alb * (sky * (0.84 + 0.2 * n.y) + vec3(1.08, 1.02, 0.92) * diff * sh * 0.8);
  // a bright lip where a lit crest turns over
  col += vec3(0.1, 0.1, 0.09) * pow(diff, 6.0) * sh * (1.0 - rock);
  // the air: thicker with distance, lying deepest in the low ground, and a little more over the middle
  vec3 haze = vec3(0.845, 0.895, 0.955);
  float air = 1.0 - exp(-(t - 3.0) * 0.06);
  air = air + (1.0 - air) * (0.45 * exp(-hgt * 3.6) + 0.1 * (1.0 - sideOf(P.xz)));
  col = mix(col, haze, clamp(air, 0.0, 0.93));
  gl_FragColor = vec4(col, 1.0);
}
`;

// ---------------------------------------------------------------- the plants: one program for every part

// how a stem stands in the wind; the plants use it, and so do the butterflies that settle on them
const SWAY_GLSL = /* glsl */ `
const vec2 WIND = vec2(0.94, 0.34);

float vnz(vec2 p){
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return texture(uNoise, (i + f + 0.5) / 256.0).r;
}
// the wind over the field: broad gusts rolling across it, and a small tremble of each plant's own
vec2 breeze(vec2 p, float seed, float calm){
  float g = vnz(p * 0.5 - WIND * uTime * 0.3);
  float g2 = vnz(p * 1.7 + 7.3 - WIND * uTime * 0.65);
  float roll = 0.5 + 0.5 * sin(dot(p, WIND) * 1.5 - uTime * 1.2 + g * 4.0);
  float s = 0.02 + 0.3 * g * g + 0.07 * g2 + 0.12 * roll * g + uGust * 0.1 * g;
  float fl = sin(uTime * mix(2.3 + fract(seed * 7.0) * 1.7, 0.7 + 0.4 * fract(seed * 7.0), calm) + seed * 40.0) * 0.028 * (1.0 - 0.75 * calm);
  return WIND * s + vec2(-WIND.y, WIND.x) * fl;
}
// a stem bent by b: where it is at t, and which way it runs there
void stemAt(float t, vec2 root, float h, vec2 b, out vec3 P, out vec3 T){
  float c = 0.25 * t + 0.75 * t * t;
  float dc = 0.25 + 1.5 * t;
  float bb = dot(b, b);
  P = vec3(root.x + b.x * h * c, h * t * (1.0 - 0.3 * bb * t), root.y + b.y * h * c);
  T = normalize(vec3(b.x * dc, 1.0 - 0.6 * bb * t, b.y * dc));
}
`;

const PLANT_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aVert;   // across (-1..1), along (0..1)
layout(location = 1) in vec4 aA;      // root x, root d, stem height, where on the stem this part sits
layout(location = 2) in vec4 aB;      // the stem's own lean (x, d), how easily it bends, seed
layout(location = 3) in vec4 aC;      // angle round the head, length, half width, opening angle
layout(location = 4) in vec4 aD;      // curl along the part, cupping, kind, species
layout(location = 5) in vec4 aE;      // which way the head faces, how far it tips that way, tint, nod
layout(location = 6) in vec4 aF;      // a petal that can fall: its number (-1 for none), its flower, colour
uniform highp sampler2D uFall;        // when each petal was knocked loose (0: still on), in the scene's seconds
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
out float vHue;
${LENS_GLSL}
${SWAY_GLSL}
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
    float env = i == 0 ? 0.6 : (1.0 - exp(-a.w * 4.5)) * exp(-a.w * 0.85);
    float away = dd.x / (abs(dd.x) + 0.02);
    acc.xy += (vec2(v.x, -v.y * 0.7) * 0.42 + vec2(away * (0.09 + 0.1 * length(v.xy)), 0.04)) * (f * env * v.z);
    acc.z += f * env * v.z * 0.35;
  }
  return acc;
}
// turns a point and its normal about an axis through the origin
void turn(inout vec3 q, inout vec3 n, vec3 ax, float a){
  float c = cos(a);
  float s = sin(a);
  q = q * c + cross(ax, q) * s + ax * dot(ax, q) * (1.0 - c);
  n = n * c + cross(ax, n) * s + ax * dot(ax, n) * (1.0 - c);
}
float swerve(float t, float x, float h){ return sign(x) * 0.034 * h * sin(6.2832 * t) * (1.0 - 0.4 * t); }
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
  // (a flower's stem is the stiffest thing in the field, under 0.4: it trembles slowly, as a heavy head does)
  vec2 b = aB.xy + (breeze(root, seed, step(aB.z, 0.4)) + ps.xy) * aB.z;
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
    // the two flowers' stems wander a little on the way up, out and then back in
    if (kind > 0.5 && aD.w > 0.5 && aD.w < 1.5) P.x += swerve(t, root.x, h);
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
    // a part that grows from a point on the stem, set in a frame that follows the stem as it bends. (A petal
    // that has fallen keeps to where the flower stands at rest: the wind on the stem no longer moves it.)
    float t0 = aF.x >= 0.0 ? texelFetch(uFall, ivec2(int(mod(aF.x, 256.0)), int(aF.x / 256.0)), 0).r : 0.0;
    float age = t0 > 0.0 ? max(uTime - t0, 0.0) : -1.0;
    vec3 P0;
    vec3 T;
    stemAt(aA.w, root, h, age >= 0.0 && age < 120.0 ? aB.xy : b, P0, T);
    if (kind > 2.5 && kind < 3.5 || kind < 2.5 && aD.w > 4.5) P0.x += swerve(aA.w, root.x, h);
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
      // (a bloom's petals are heavy silk: they lift and settle slowly together, never shiver)
      float silk = step(0.5, aD.w) * step(aD.w, 1.5) * step(kind, 2.5);
      float wig = sin(uTime * mix(1.7 + fract(seed * 5.0), 0.5 + 0.25 * fract(seed * 5.0), silk) + seed * 31.0 + phi * mix(2.0, 0.4, silk));
      float th0 = aC.w + (wig * mix(0.025, 0.01, silk) * (1.0 + 1.2 * uGust) + ps.z * (0.22 + 0.16 * wig) + length(b - aB.xy) * 0.16) * petal;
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
      // knocked loose: the petal lets go with a little lift and swings down like a falling leaf, side to side
      // across a line of its own, rocking with each swing and turning slowly about itself (some tumble over and
      // over), drifting downwind. It comes to rest on the tops of the grass, pressed half flat, and lies there
      // where it can be seen. Two minutes on, a new one opens on the head in its place.
      if (age >= 0.0) {
        if (age >= 120.0) {
          float gb = smoothstep(120.0, 128.0, age);
          p = P0 + (p - P0) * gb;
          fade *= gb;
        } else {
          vec2 cm = aC.y * vec2(cos(th0) - cos(th0 + k * 0.5), sin(th0 + k * 0.5) - sin(th0)) / k;
          vec3 piv = P0 + R * cm.x + A * cm.y;
          float rest = 0.13 + 0.12 * fract(seed * 3.7);
          float vt = 0.42 + 0.18 * fract(seed * 5.3);
          float fallH = max(piv.y - rest, 0.0);
          float aL = fallH / vt + 0.4;
          float ae = min(age, aL);
          float drop = min(vt * (ae - (1.0 - exp(-ae * 2.5)) / 2.5), fallH);
          float landed = smoothstep(aL - 0.3, aL + 0.05, age);
          float ang0 = seed * 6.2832;
          vec3 dir = vec3(cos(ang0), 0.0, sin(ang0));
          float beat = 2.4 + 1.3 * fract(seed * 9.1);
          float sway = 1.0 - exp(-ae * 2.2);
          float ph = ae * beat + seed * 7.0;
          vec3 q = p - piv;
          vec3 nq = n;
          turn(q, nq, vec3(0.0, 1.0, 0.0), ae * (0.8 + 0.9 * fract(seed * 4.3)));
          turn(q, nq, normalize(cross(dir, vec3(0.0, 1.0, 0.0))), 0.75 * cos(ph) * sway);
          turn(q, nq, dir, step(0.55, fract(seed * 2.9)) * ae * (2.2 + 2.0 * fract(seed * 6.1)));
          q.y *= mix(1.0, 0.45, landed);
          vec3 drift = vec3(WIND.x, 0.0, WIND.y) * (0.13 * ae) + R * 0.08 * (1.0 - exp(-ae * 3.0)) + dir * (0.12 * sin(ph) * sway);
          float lift = 0.03 * exp(-ae * 4.0) * (1.0 - exp(-ae * 12.0));
          p = piv + q + drift + vec3(0.0, lift - drop, 0.0);
          n = normalize(mix(nq, vec3(0.0, 1.0, 0.0), landed * 0.45));
        }
      }
    }
  }
  vUV = vec2(u, t);
  vN = n;
  vP = p;
  vK = vec4(kind, aD.w, aE.z, seed);
  vFade = vec3(fade, soft, grow);
  vHue = aF.z;
  gl_Position = vec4((p.x / (2.0 * TANV) - uView * p.z) * 2.0 / uAsp, (2.0 * HOR - 1.0) * p.z + (p.y - CAMY) / TANV, p.z - 0.2, p.z);
}`;

const PLANT_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUV;
in vec3 vN;
in vec3 vP;
in vec4 vK;
in vec3 vFade;
in float vHue;
uniform sampler2D uNoise;
uniform vec3 uMul;
uniform vec3 uAdd;
uniform vec3 uHaze;
uniform vec2 uRes;
uniform float uDusk;
out vec4 outColor;
${LENS_GLSL}
const vec3 SUN = vec3(-0.497, 0.616, 0.611);
// the flowers' colours, each a heart, a body and a rim: apricot (the two big ones), violet, ice blue, gold,
// and a snow white blushed with lilac. Warm against the cold field, and cool ones to answer them.
void palette(float hue, out vec3 heart, out vec3 body, out vec3 rim){
  int i = int(hue + 0.5);
  if (i == 1) { heart = vec3(0.38, 0.24, 0.68); body = vec3(0.75, 0.66, 0.96); rim = vec3(0.985, 0.975, 1.0); }
  else if (i == 2) { heart = vec3(0.2, 0.38, 0.78); body = vec3(0.62, 0.78, 0.98); rim = vec3(0.97, 0.99, 1.0); }
  else if (i == 3) { heart = vec3(0.86, 0.5, 0.08); body = vec3(1.0, 0.82, 0.42); rim = vec3(1.0, 0.98, 0.88); }
  else if (i == 4) { heart = vec3(0.62, 0.52, 0.76); body = vec3(0.93, 0.9, 0.97); rim = vec3(1.0, 1.0, 1.0); }
  else { heart = vec3(0.88, 0.26, 0.1); body = vec3(1.0, 0.6, 0.34); rim = vec3(1.0, 0.92, 0.82); }
}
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
    // frosted grass: deep green down in the roots, sage in the blade, rimed white toward the tip (some blades
    // a colder blue-green)
    e = 1.0 - au;
    c = mix(vec3(0.1, 0.3, 0.19), vec3(0.42, 0.7, 0.44), smoothstep(0.0, 0.55, t));
    c = mix(c, vec3(0.42, 0.66, 0.62) * (0.72 + 0.4 * t), step(0.5, pal) * 0.6);
    c = mix(c, vec3(0.95, 0.98, 0.97), smoothstep(0.45, 1.0, t) * (0.45 + 0.45 * tint));
    c *= 0.86 + 0.26 * fract(seed * 13.7);
    ao = 0.55 + 0.45 * smoothstep(0.0, 0.4, t);
    thin = 0.5;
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
      // (tint: 0 for the outermost whorl .. 1 for the heart; the inner petals stand in the others' shade)
      pr = 1.16 * pow(t, 0.4) * sqrt(max(1.0 - pow(t, 7.0), 0.0)) * (1.0 + (0.05 * sin(t * 23.0 + seed * 50.0) + 0.025 * sin(t * 51.0 + seed * 90.0)) * t);
      vec3 hHeart;
      vec3 hBody;
      vec3 hRim;
      palette(vHue, hHeart, hBody, hRim);
      c = mix(hHeart, hBody, smoothstep(0.0, 0.42, t));
      c = mix(c, hRim, smoothstep(0.36, 0.95, t) * (1.0 - 0.72 * tint));
      c = mix(c, mix(c, hHeart, 0.55), tint * 0.6 * (1.0 - 0.3 * t));
      float rel = au / (pr + 0.15);
      float crum = sn(vec2(rel * 7.0 + seed * 37.0, t * 11.0 + seed * 13.0)).r;
      float streak = sn(vec2(rel * 46.0 + seed * 21.0, t * 2.5 + seed * 5.0)).g;
      c *= 0.92 + 0.12 * crum;
      c *= 1.0 - 0.07 * smoothstep(0.5, 0.85, streak) * (1.0 - 0.5 * t);
      c = mix(c, hBody * 0.92, back * 0.3 * (1.0 - 0.5 * t));
      // a bright silken rim
      c += vec3(0.05) * smoothstep(0.3, 0.0, pr - au) * smoothstep(0.3, 0.8, t);
      ao = 0.5 + 0.5 * smoothstep(0.0, 0.58 + 0.3 * tint, t);
      body = 0.86 + 0.1 * smoothstep(0.4, 0.0, t);
    } else if (pal < 4.5) {
      // a stamen: a thread, deep violet at its foot and paling up it, with a grain of gold at its end
      float an = (t - 0.86) / 0.14;
      pr = t < 0.72 ? 0.34 : sqrt(max(1.0 - an * an, 0.0));
      vec3 hHeart;
      vec3 hBody;
      vec3 hRim;
      palette(vHue, hHeart, hBody, hRim);
      c = mix(hHeart * 0.7, mix(hBody, hRim, 0.4), smoothstep(0.0, 0.7, t));
      c = mix(c, vec3(1.0, 0.78, 0.26), smoothstep(0.66, 0.76, t));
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
    c *= 1.0 - (pal > 0.5 ? 0.13 : 0.06) * pow(abs(sin(vv * (pal > 0.5 ? 14.0 : 8.0) + seed * 9.0)), 6.0) * (1.0 - 0.5 * t) * step(pal, 1.5);
  } else if (kind < 3.5) {
    thin = 0.45;
    float pr;
    if (pal < 1.5) {
      // a slender toothed leaf, dark against the snow, rimed at its edge
      pr = 1.5 * pow(t, 0.55) * pow(max(1.0 - t, 0.0), 0.6) * (0.8 + 0.2 * abs(sin(t * 13.0 + seed * 6.0)));
      c = mix(vec3(0.11, 0.22, 0.19), vec3(0.3, 0.44, 0.38), t);
      c += 0.07 * smoothstep(0.12, 0.0, au);
      c *= 0.9 + 0.18 * sn(vec2(au * 8.0 + seed * 23.0, t * 16.0)).r;
    } else {
      // a broad leaf of the bush: an oval blade drawn out to a tip, finely toothed, a pale midrib and veins
      // that sweep out from it toward the tip; each leaf a slightly different green, a sheen from the sky
      pr = 1.16 * pow(sin(3.1416 * pow(t, 0.7)), 0.8) * (0.95 + 0.05 * abs(sin(t * 44.0 + seed * 9.0)));
      float rel = au / max(pr, 0.05);
      c = mix(vec3(0.19, 0.31, 0.3), vec3(0.47, 0.6, 0.57), smoothstep(0.0, 0.85, t)) * (0.88 + 0.24 * tint);
      c = mix(c, vec3(0.58, 0.7, 0.66), smoothstep(0.05, 0.0, au) * (1.0 - 0.5 * t));
      float vein = abs(fract((t - rel * 0.3) * 8.0 + seed * 3.0) - 0.5);
      c = mix(c, c * 1.32 + 0.035, smoothstep(0.07, 0.0, vein) * smoothstep(0.06, 0.18, rel) * smoothstep(1.0, 0.55, rel) * 0.6);
      c += 0.06 * smoothstep(0.25, 0.95, rel) * (1.0 - t) * (1.0 - back);
      float mot = sn(vec2(rel * 6.0 + seed * 31.0, t * 9.0 + seed * 7.0)).r;
      float net = sn(vec2(rel * 34.0 + seed * 11.0, t * 48.0)).g;
      c *= (0.88 + 0.2 * mot) * (0.95 + 0.08 * net);
      c = mix(c, c * vec3(1.05, 0.95, 1.12), smoothstep(0.6, 0.9, mot) * 0.4);
      thin = 0.6;
    }
    e = pr - au;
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
    float grain = sn(vec2(ang * 9.0 + seed * 20.0, r * 18.0)).r;
    c = mix(vec3(0.76, 0.5, 0.16), vec3(1.0, 0.86, 0.4), smoothstep(-0.3, 0.6, dots) * (0.6 + 0.5 * grain));
    c = mix(vec3(0.6, 0.72, 0.42) * (0.85 + 0.3 * grain), c, max(smoothstep(0.25, 0.45, r), step(pal, 0.5)));
    {
      vec3 hHeart;
      vec3 hBody;
      vec3 hRim;
      palette(vHue, hHeart, hBody, hRim);
      c = mix(c, hHeart * 0.6, smoothstep(0.78, 0.96, r) * step(0.5, pal) * 0.7);
    }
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
layout(location = 2) in vec4 aM;      // turn, squash, softness (0 a crisp flake .. 1 a blur near the lens), seed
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
uniform float uTime;
out vec4 outColor;
void main(){
  float r = length(vQ);
  if (r > 1.0) discard;
  float seed = vM.z;
  // a crisp flake is a ragged little star of ice with a bright core; one near the lens is a soft disc, a
  // shade brighter at its rim, as a lens draws it
  float ang = atan(vQ.y, vQ.x);
  float rag = 0.8 + 0.12 * sin(ang * 6.0 + seed * 40.0) + 0.08 * sin(ang * 3.0 + seed * 17.0);
  float rr = r / mix(rag, 1.0, vM.y);
  float core = exp(-rr * rr * 3.4) * max(1.0 - rr * rr, 0.0);
  float disc = smoothstep(1.0, 0.5, r) * (0.82 + 0.3 * smoothstep(0.55, 0.92, r));
  float a = mix(core, disc, vM.y) * vM.x;
  // now and then a crisp one catches the sun and flashes, like the ice dust of a polar morning
  float flash = step(0.86, seed) * pow(max(0.0, sin(uTime * (1.3 + seed * 2.0) + seed * 70.0)), 24.0) * (1.0 - vM.y);
  a = min(1.0, a + flash * exp(-rr * rr * 2.0) * 0.8 * vM.x);
  vec3 c = mix(vec3(1.0, 0.99, 0.97), vec3(0.88, 0.93, 1.0), vM.y);
  c = c * uMul + uAdd;
  outColor = vec4(c * a, a);
}`;

// ---------------------------------------------------------------- butterflies: a few pale ones, drifting between the flowers

/*
  Each is four flat wings (two triangles apiece) hinged on the line of its body, drawn in one call. Where it
  is comes in a handful of numbers a frame; the beat of its wings, the bob of its body and the slow opening
  and closing while it rests are all worked out here from the time and a seed of its own. One that has
  settled rides the stem it sits on: the same wind bends both.
*/
const FLIES = 14;

const FLY_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec4 aVert;   // a wing's corner: out from the body (0, 1), along it (0, 1), side (-1, 1), hind wing (0, 1)
layout(location = 1) in vec4 aFly;    // size, seed, tint
uniform float uTime;
uniform float uView;
uniform float uAsp;
uniform float uGust;
uniform float uFocus;
uniform float uWing;                  // the length of a forewing, in metres
uniform vec2 uRes;
uniform sampler2D uNoise;
uniform vec4 uFlyA[${FLIES}];         // where it is (x, y, d), and how settled (0 in the air .. 1 at rest)
uniform vec4 uFlyB[${FLIES}];         // its heading, its pitch, how hard it is flying, the seed of the stem it is on
uniform vec4 uFlyC[${FLIES}];         // that stem: root x, root d, height, how easily it bends
uniform vec4 uFlyD[${FLIES}];         // the stem's own lean (x, d), and the perch above its top: up, toward the eye
out vec2 vUV;
out vec3 vN;
out vec3 vP;
out vec4 vK;
out float vFade;
${LENS_GLSL}
${SWAY_GLSL}
void main(){
  vec4 A = uFlyA[gl_InstanceID];
  vec4 B = uFlyB[gl_InstanceID];
  vec4 C = uFlyC[gl_InstanceID];
  vec4 D = uFlyD[gl_InstanceID];
  float L = uWing * aFly.x;
  float seed = aFly.y;
  float hind = aVert.w;
  float s = A.w * A.w * (3.0 - 2.0 * A.w);
  vec3 c = A.xyz;
  if (s > 0.0) {
    // at rest it is wherever the wind has carried the flower it sits on
    vec2 b = D.xy + breeze(C.xy, B.w, step(C.w, 0.4)) * C.w;
    float bl = length(b);
    if (bl > 1.3) b *= 1.3 / bl;
    vec3 P;
    vec3 T;
    stemAt(1.0, C.xy, C.z, b, P, T);
    c = mix(c, P + vec3(0.0, D.z, -D.w), s);
  }
  // the beat: never quite regular, with short glides on half-open wings; the hind wings follow a little late
  float ph = uTime * (20.0 + 6.0 * fract(seed * 7.3)) + seed * 40.0 + 2.2 * sin(uTime * 1.3 + seed * 17.0) + 1.4 * sin(uTime * 0.47 + seed * 5.0);
  float glide = smoothstep(0.72, 0.92, 0.5 + 0.5 * sin(uTime * 0.8 + seed * 31.0 + 2.0 * sin(uTime * 0.33 + seed * 3.0)));
  float lag = hind * 0.5;
  float th = mix(0.3 + 1.02 * sin(ph - lag), 0.5 + 0.06 * sin(uTime * 2.6 + seed * 11.0), glide);
  th = mix(0.55, th, B.z);
  // at rest the wings open and close slowly
  float rest = 0.78 + 0.56 * sin(uTime * (0.75 + 0.5 * fract(seed * 3.7)) + seed * 50.0 - lag * 0.5);
  th = mix(th, rest, s);
  c.y += L * 0.32 * sin(ph - 1.3) * (1.0 - glide) * B.z * (1.0 - s);

  float cy = cos(B.x);
  float sy = sin(B.x);
  float cp = cos(B.y);
  float sp = sin(B.y);
  vec3 f = vec3(cy * cp, sp, sy * cp);
  vec3 r0 = vec3(-sy, 0.0, cy);
  vec3 u0 = cross(r0, f);
  vec3 o = r0 * (aVert.z * cos(th)) + u0 * sin(th);
  // out of focus, as the plants are
  float mpp = 2.0 * TANV * c.z / uRes.y;
  float coc = min(uRes.y * 0.0105 * abs(1.0 / max(c.z, 0.45) - uFocus), 0.011 * uRes.y);
  float bw = coc * mpp;
  float mg = bw / L + 0.07;
  vec2 lo = hind < 0.5 ? vec2(0.0, -0.3) : vec2(0.0, -0.75);
  vec2 hi = hind < 0.5 ? vec2(1.0, 0.84) : vec2(0.8, 0.1);
  vec2 uv = mix(lo - mg, hi + mg, aVert.xy);
  vec3 p = c + f * (uv.y * L) + o * (uv.x * L);
  vUV = uv;
  vN = cross(f, o) * -aVert.z;
  vP = p;
  vK = vec4(hind, aFly.z, seed, bw / L);
  vFade = clamp(L / mpp / 2.5, 0.0, 1.0);
  gl_Position = vec4((p.x / (2.0 * TANV) - uView * p.z) * 2.0 / uAsp, (2.0 * HOR - 1.0) * p.z + (p.y - CAMY) / TANV, p.z - 0.2, p.z);
}`;

const FLY_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUV;
in vec3 vN;
in vec3 vP;
in vec4 vK;
in float vFade;
uniform sampler2D uNoise;
uniform vec3 uMul;
uniform vec3 uAdd;
uniform vec3 uHaze;
uniform vec2 uRes;
uniform float uDusk;
out vec4 outColor;
${LENS_GLSL}
const vec3 SUN = vec3(-0.497, 0.616, 0.611);
float softMin(float a, float b, float k){
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}
void main(){
  float hind = vK.x;
  float tint = vK.y;
  float sf = vK.w;
  // a wing's outline: a fan about its root, between a leading edge and a trailing one. The forewing's leading
  // edge is straight and its longest reach, so the tip is a soft point; the hind wing is a broad round lobe
  vec2 dq = vUV - (hind < 0.5 ? vec2(0.0, 0.1) : vec2(0.0, -0.04));
  float rho = length(dq);
  float phi = atan(dq.x, dq.y);
  vec2 fan = hind < 0.5 ? vec2(0.8, 2.02) : vec2(1.5, 3.05);
  float t = clamp((phi - fan.x) / (fan.y - fan.x), 0.0, 1.0);
  float reach = hind < 0.5 ? 0.98 * (mix(1.0, 0.56, t) + 0.07 * sin(3.1416 * t)) : 0.7 * (1.0 - 0.22 * (2.0 * t - 1.0) * (2.0 * t - 1.0)) * (1.0 + 0.025 * sin(t * 25.0));
  float corner = hind < 0.5 ? 0.13 : 0.3;
  float e = softMin(softMin(reach - rho, sin(clamp(phi - fan.x, -1.5, 1.5)) * rho, corner), sin(clamp(fan.y - phi, -1.5, 1.5)) * rho, corner);
  float fw = fwidth(e) + 1e-4;
  float wing = smoothstep(-0.5 * sf, 0.5 * sf + fw, e);
  // white, ice blue or a faint lavender; fine veins fanning from the root, a dusky rim, paler toward the body
  // five kinds: a morpho blue that shimmers as it turns, a lilac with an eye on each hind wing, an apricot
  // with inky veins, a lemon, and a snow white tipped with blue. Deeper at the root, an inky rim, white flecks
  vec3 base;
  vec3 deep;
  float kind5 = tint < 0.3 ? 0.0 : tint < 0.5 ? 1.0 : tint < 0.72 ? 2.0 : tint < 0.86 ? 3.0 : 4.0;
  if (kind5 < 0.5) { base = vec3(0.3, 0.62, 1.0); deep = vec3(0.1, 0.2, 0.6); }
  else if (kind5 < 1.5) { base = vec3(0.74, 0.56, 0.99); deep = vec3(0.34, 0.2, 0.62); }
  else if (kind5 < 2.5) { base = vec3(1.0, 0.62, 0.24); deep = vec3(0.7, 0.26, 0.06); }
  else if (kind5 < 3.5) { base = vec3(1.0, 0.88, 0.4); deep = vec3(0.78, 0.52, 0.1); }
  else { base = vec3(0.97, 0.98, 1.0); deep = vec3(0.7, 0.8, 0.96); }
  vec3 c = mix(deep, base, smoothstep(0.0, 0.6, rho));
  vec3 eye = normalize(vec3(0.0, CAMY, 0.0) - vP);
  float sheen = pow(1.0 - abs(dot(normalize(vN), eye)), 2.0);
  c += (kind5 < 0.5 ? vec3(0.12, 0.3, 0.32) : vec3(0.08)) * sheen;
  float vein = pow(abs(sin(t * 3.1416 * (hind < 0.5 ? 7.0 : 6.0))), 10.0) * smoothstep(0.1, 0.4, rho) / (1.0 + 6.0 * sf);
  float rim = smoothstep(kind5 > 3.5 ? 0.12 : 0.2, 0.0, e);
  vec3 ink = kind5 > 3.5 ? vec3(0.22, 0.32, 0.6) : vec3(0.1, 0.08, 0.16);
  c = mix(c, ink, clamp(vein * (kind5 > 1.5 && kind5 < 2.5 ? 0.6 : 0.3) + rim * 0.78, 0.0, 0.85));
  float fleck = hind < 0.5 ? smoothstep(0.07, 0.03, length(vUV - vec2(0.42, 0.62) * 0.98)) + smoothstep(0.05, 0.02, length(vUV - vec2(0.26, 0.74))) : 0.0;
  c = mix(c, vec3(0.99, 0.99, 1.0), clamp(fleck, 0.0, 1.0) * 0.9);
  // the lilac's eye
  float ocel = hind > 0.5 && kind5 > 0.5 && kind5 < 1.5 ? length(vUV - vec2(0.42, -0.42)) : 9.0;
  c = mix(c, vec3(0.12, 0.08, 0.2), smoothstep(0.1, 0.075, ocel));
  c = mix(c, vec3(1.0, 0.82, 0.4), smoothstep(0.055, 0.035, ocel));
  vec2 bq = vec2(vUV.x / 0.06, (vUV.y + 0.05) / 0.46);
  float body = smoothstep(1.0, 0.55 - sf, length(bq));
  c = mix(c, vec3(0.3, 0.33, 0.43), body);
  float alpha = max(wing * mix(0.72, 0.93, max(vein, rim)), body * 0.95) * vFade;
  if (alpha < 0.004) discard;

  // the same veiled sun as the plants: a wing glows nearly as much with the light behind it as in front
  vec3 N = normalize(vN);
  float sun = dot(N, SUN);
  vec3 amb = mix(vec3(0.8, 0.85, 0.95), vec3(0.72, 0.81, 0.98), abs(N.y) * 0.5 + 0.5) * 0.86;
  vec3 col = c * (amb + vec3(1.0, 0.975, 0.93) * (max(sun, 0.0) * 0.45 + max(-sun, 0.0) * 0.38 * (1.0 - body)));
  col = mix(col, col * vec3(0.9, 0.9, 1.08) + vec3(0.03, 0.01, 0.04), uDusk * 0.5);
  float air = 1.0 - exp(-vP.z / 15.0);
  col = mix(col, uHaze, clamp(air, 0.0, 0.92));
  col = col * uMul + uAdd;
  vec2 uv = gl_FragCoord.xy / uRes;
  col *= 1.0 - 0.15 * pow(clamp(length((uv - 0.5) * vec2(1.0, 0.85)) * 1.3, 0.0, 1.0), 2.4);
  col += (texture(uNoise, (floor(gl_FragCoord.xy) + 0.5) / 256.0).a - 0.5) * 0.022;
  outColor = vec4(col * alpha, alpha);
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
// a part carries four more numbers than a blade: its petal number (-1 for none), its flower, colour, spare
const PSTRIDE = 24;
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

/** one of the two flowers, as the screen sees it: where its foot and its head are (hx: where the head leans
    to), how far off it stands, and how much of the tall phone-and-tablet shape it has (0 on a desktop) */
type Hero = { sx: number; foot: number; top: number; d: number; hx: number; tall: number };

/** somewhere a butterfly can settle: the stem it is on, as the shader stands it, the point above that stem's
    top (up, and toward the eye), and where that is on the screen when the air is still */
type Perch = { x: number; d: number; h: number; lx: number; lz: number; stiff: number; seed: number; lift: number; fwd: number; hero: number; sx: number; sy: number; sd: number };

/** a flower whose petals a click can knock loose: its petals by whorl, outermost first, and its head on the screen */
type Pluck = { rows: number[][]; all: number; sx: number; sy: number; r: number; d: number; clicks: number };

type Field = {
  plucks: Pluck[];
  petals: number;
  blades: Float32Array;
  parts: Float32Array;
  /** per band, far to near: first blade, blades, first part, parts */
  bands: Int32Array;
  heroes: Hero[];
  perches: Perch[];
  /** the length of a petal of the two flowers, in metres: the measure the butterflies are sized by */
  bloom: number;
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
  // 1 on an upright phone or tablet. There the cards fill the width and would hide a flower in the field, but
  // the top of the page is open: the name, a line or two and a pill, with free margins either side. So the
  // flowers rise on tall slender stems from the lower corners and lean in, the left head beside the name and
  // the right one a little lower, beside the lines under it. The stems pass behind the cards.
  const tall = sstep(1024, 940, winW) * sstep(1.05, 0.85, aspect);
  const px = 1 / Math.max(1, winH);
  // under 768 px the page has a bar of links over the name and two lines of pitch; from there up the name
  // starts at the top, the pitch is one long line, and a lamp hangs at the right
  const bar = winW < 768;
  const mix = (a: number, b: number, k: number) => a + (b - a) * k;

  // ---- where the two flowers stand: in the free space on each side of the page; up beside the name on a phone
  const heroes: Hero[] = [];
  const shape: { len: number; stiff: number }[] = [];
  for (const sgn of [-1, 1]) {
    const sx0 = sgn * (edge - (0.07 + (inset - 0.07) * wide)) + (sgn < 0 ? 0.0 : -0.012 * wide);
    // between the two (a narrow window on a desktop) the flowers are small and low, their heads in the strip
    // of field under the last card
    const foot0 = -0.06 + 0.25 * wide + (sgn > 0 ? 0.025 * wide : 0);
    const top0 = 0.112 + 0.47 * wide + (sgn > 0 ? -0.03 * wide : 0.006 * (1 - wide));
    // the tall shape, in pixels as the page is laid out: how far in from the edge the head sits, how far down,
    // and how wide it is (about a sixth of a phone's width)
    const across = bar ? Math.min(130, Math.max(70, 0.25 * winW)) : sgn < 0 ? 116 : 104;
    const inPx = bar ? Math.min(0.17 * winW, Math.max(34, (winW - 210) / 4)) : sgn < 0 ? Math.min(104, (winW - 472) / 2 - 56) : 74;
    const downPx = bar ? (sgn < 0 ? 118 : 184) : sgn < 0 ? 96 : 160;
    const leanPx = Math.min(inPx - 5, 76);
    const foot = mix(foot0, sgn < 0 ? 0.02 : 0.05, tall);
    // (the middle of a head lies about a third of its width above the end of its stem)
    const top = mix(top0, 1 - (downPx + 0.33 * across) * px, tall);
    const sx = mix(sx0, sgn * (edge - (inPx - leanPx) * px) - 0.006, tall);
    heroes.push({ sx, foot, top, d: (0.5 * CAM_Y) / ((HOR - foot) * TAN), hx: sx - sgn * leanPx * px * tall, tall });
    // a head that size, and a stem stiff enough that the wind cannot carry it across the name
    shape.push({ len: (across * px) / 1.95, stiff: 0.085 * Math.min(2, Math.max(1, inPx / 46)) });
  }
  // and on a phone two smaller ones stand low in the corners, for the foot of the page, where the field is open
  if (tall > 0.5) {
    for (const sgn of [-1, 1]) {
      const foot = -0.05;
      const sx = sgn * (edge - (sgn < 0 ? 0.1 : 0.085));
      heroes.push({ sx, foot, top: sgn < 0 ? 0.13 : 0.185, d: (0.5 * CAM_Y) / ((HOR - foot) * TAN), hx: sx, tall: 0 });
      shape.push({ len: sgn < 0 ? 0.033 : 0.036, stiff: 0.36 });
    }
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
    let h = (0.075 + 0.18 * r * r) * tuft;
    if (r2 < 0.06) h = 0.225 + 0.15 * r;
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
  // the flower being built: its number among the ones that can lose petals (-1 if it cannot), and its colour
  let fid = -1;
  let hue = 0;
  const plucks: Pluck[] = [];
  let petals = 0;
  const part = (key: number, band: number, row: number[], id = -1) => {
    for (let i = 0; i < STRIDE; i++) pt.push(row[i]);
    pt.push(id, fid, hue, 0);
    pk.push(key);
    pb.push(band);
  };

  // plume grasses: tall ones beside the page, short ones through the middle where the cards sit, and none
  // standing in front of a flower (they lean downwind, so the clear space reaches further upwind)
  const nPlumes = Math.round(150 * Math.sqrt(dens) * Math.max(0.6, span));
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

  // bend: for a tall flower, the lean (x, d) and stiffness it takes instead of its own, and how much of them (k)
  // (lite: one of the field's flowers, built with fewer parts; pluck: its petals can be knocked loose; hue: its colour)
  type Bloom = { tiny: boolean; x: number; d: number; h: number; len: number; bush?: boolean; rows?: number; lite?: boolean; stamens?: number; pluck?: boolean; bed?: boolean; hue?: number; bend?: { x: number; z: number; stiff: number; k: number } };
  const flower = (f: Bloom) => {
    const { tiny, x, d, h, len } = f;
    hue = f.hue ?? 0;
    fid = f.pluck ? plucks.length : -1;
    const rec: Pluck | null = f.pluck ? { rows: [], all: 0, sx: 0, sy: 0, r: 0, d, clicks: 0 } : null;
    const lite = !!f.lite;
    const k = f.bend ? f.bend.k : 0;
    const seed = rand();
    const band = bandOf(d);
    const tintV = rand();
    // the two flowers look out at the reader, turned a little toward the page between them
    const fa = Math.atan2(-d, -x) + (tiny ? (rand() - 0.5) * 2.4 : f.bed ? (rand() - 0.5) * 1.5 : (x < 0 ? -0.4 : 0.4) + (rand() - 0.5) * 0.2);
    // each of the two flowers arches a little away from the page, and looks back toward it
    const la = tiny ? rand() * Math.PI * 2 : (x < 0 ? Math.PI : 0) + (rand() - 0.5) * 1.0;
    const lm = tiny ? 0.05 + 0.3 * rand() : 0.1 + 0.06 * rand();
    const lx = f.bend ? mix(Math.cos(la) * lm, f.bend.x, k) : Math.cos(la) * lm;
    const lz = f.bend ? mix(Math.sin(la) * lm, f.bend.z, k) : Math.sin(la) * lm;
    const stiff = tiny ? 0.5 + 0.3 * rand() : f.bend ? mix(0.36, f.bend.stiff, k) : 0.36;
    // (the two flowers turned three quarters to the reader, so the cup and its heart show)
    const tilt = tiny ? 0.4 + 0.8 * rand() : f.bed ? 0.5 + 0.5 * rand() : 0.74 + 0.12 * rand();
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
    part(headKey + len * 1.2, band, [...A4(0), ...B4, 0, 0, len * (tiny ? 0.07 : 0.042), 0, 0, 0, STEM, tiny ? 0 : 1, fa, tilt, tintV, nod]);
    const petal = (phi: number, l: number, w: number, th0: number, k: number, cup: number, cut: number, depth = tintV, id = -1) => {
      part(grown(head, phi, l, th0, k), band, [...A4(1), ...B4, phi, l, w, th0, k, cup, PETAL, cut, fa, tilt, depth, nod], id);
    };
    const p0 = rand() * 6.283;
    const fwd = len * 0.9;
    const centreKey = camDist(head.P[0] + head.A[0] * fwd, head.P[1] + head.A[1] * fwd, head.P[2] + head.A[2] * fwd);

    if (tiny) {
      fid = -1;
      const n = d > 8 ? 5 : 6;
      const open = 0.95 + 0.4 * rand();
      for (let i = 0; i < n; i++) petal(p0 + (i / n) * 6.283, len * (0.9 + 0.2 * rand()), len * 0.31, open, 0.3 + 0.3 * rand(), 0.3, TINY);
      part(centreKey, band, [x, d, h, 1, ...B4, 0, len * 0.22, len * 0.06, 0, 0, 0, CENTRE, TINY, fa, tilt, tintV, nod]);
      return { lx, lz, stiff, seed, A: head.A };
    }

    // slender leaves on the stem, broad ones in a bush about it, and a bud on the far side
    // (behind: how much further back to draw it than its middle says, so the bowl stays behind the bloom)
    const leaf = (t: number, face: number, l: number, w: number, th0: number, k: number, broad = false, behind = 0) => {
      const fr = frame(t, face, 0, 0);
      part(grown(fr, 0, l, th0, k) + behind, band, [...A4(t), ...B4, 0, l, w, th0, k, broad ? 0.22 : 0.4, LEAF, broad ? 2 : 1, face, 0, rand(), 0]);
    };
    const out = Math.atan2(-d, -x);
    leaf(0.42 + 0.06 * rand(), out + 1.2, len * 1.2, len * 0.18, 0.95, 0.7, lite);
    // (on a tall stem the upper leaves and the bud sit higher, in the part the cards leave in view)
    leaf(0.58 + 0.06 * rand() + 0.2 * k, out - 1.5, len * 1.0, len * 0.15, 0.8, 0.9, lite);
    if (!lite) {
      leaf(0.24, out - 1.1, len * 1.3, len * 0.18, 1.05, 0.6);
      leaf(0.33 + 0.04 * rand(), out + 2.6, len * 0.95, len * 0.14, 0.9, 0.8);
      leaf(0.68 + 0.05 * rand() + 0.15 * k, out + 0.4, len * 0.8, len * 0.12, 0.75, 1.0);
    }
    if (f.bush) {
      // the bowl: broad leaves fanned out under the head on every side, the far ones standing up behind it,
      // so the bloom sits in a cup of green
      // (none on the near side, where they would cross the face of the bloom)
      const nb = 11;
      const toEye = Math.atan2(-d, -x);
      for (let i = 0; i < nb; i++) {
        const face = toEye + Math.PI + ((i / (nb - 1)) * 2 - 1) * 2.15 + (rand() - 0.5) * 0.25;
        const back = Math.max(0, -Math.cos(face - toEye));
        leaf(0.86 + 0.05 * rand(), face, len * (1.5 + 0.5 * rand()), len * (0.44 + 0.1 * rand()), 1.4 - 0.65 * back + 0.15 * rand(), 0.45 + 0.35 * rand(), true, len * 3);
      }
      // and the stem leafy all the way up, so it reads as a branch of a bush rather than a bare thread
      const ns = 11;
      for (let i = 0; i < ns; i++) {
        const t = 0.2 + (0.68 * i) / (ns - 1) + 0.03 * rand();
        leaf(t, out + (i % 2 ? 1.9 : -1.9) + (rand() - 0.5) * 1.1, len * (0.9 + 0.4 * rand()) * (1.15 - 0.3 * t), len * (0.3 + 0.07 * rand()), 0.85 + 0.4 * rand(), 0.6 + 0.3 * rand(), true, t > 0.7 ? len * 2 : 0);
      }
      // a low rosette of leaves round its foot
      for (let i = 0; i < 8; i++) leaf(0.015 + 0.03 * rand(), p0 + (i / 8) * 6.283 + rand() * 0.4, len * (1.35 + 0.45 * rand()), len * (0.36 + 0.08 * rand()), 1.0 + 0.3 * rand(), 0.6, true);
    }
    if (!lite) {
      // the bud: five petals still furled to a point, in a cup of small green sepals
      const t = 0.82 + 0.07 * k;
      const face = out - 1.35;
      const fr = frame(t, face, 1.5, -0.3);
      for (let i = 0; i < 5; i++) {
        const phi = (i / 5) * 6.283 + 0.4;
        part(grown(fr, phi, len * 0.5, 0.1, -0.24) - 0.001 * i, band, [...A4(t), ...B4, phi, len * 0.5, len * 0.12, 0.1, -0.24, 0.9, PETAL, BUD, face, 1.5, rand(), -0.3]);
      }
      for (let i = 0; i < 4; i++) {
        const phi = (i / 4) * 6.283 + 1.1;
        part(grown(fr, phi, len * 0.24, 0.45, -0.5) - 0.002, band, [...A4(t), ...B4, phi, len * 0.24, len * 0.07, 0.45, -0.5, 0.6, LEAF, 1, face, 1.5, rand(), -0.3]);
      }
    }
    // sepals under the head, turned back along the stem
    const nsep = lite ? 3 : 5;
    for (let i = 0; i < nsep; i++) {
      const phi = p0 + (i / nsep) * 6.283;
      part(grown(head, phi, len * 0.36, 1.95, 0.5) + len * 0.4, band, [...A4(1), ...B4, phi, len * 0.36, len * 0.09, 1.95, 0.5, 0.5, LEAF, 1, fa, tilt, rand(), nod]);
    }
    // the bloom, whorl on whorl: the outermost petals broad and thrown right back, then wide open ones, then
    // smaller and more and more cupped, down to a few half-open at the heart
    const allRows: [number, number, number, number, number, number][] = [
      [16, 1.12, 0.42, 1.58, 0.5, 0.24],
      [15, 1.06, 0.43, 1.42, 0.5, 0.26],
      [14, 0.99, 0.44, 1.24, 0.48, 0.3],
      [12, 0.9, 0.43, 1.05, 0.46, 0.33],
      [11, 0.8, 0.41, 0.86, 0.43, 0.37],
      [10, 0.69, 0.39, 0.67, 0.4, 0.42],
      [8, 0.57, 0.35, 0.49, 0.36, 0.48],
      [6, 0.46, 0.31, 0.32, 0.31, 0.55],
      [4, 0.36, 0.26, 0.17, 0.27, 0.62],
    ];
    // (a smaller bloom beside a big one is younger: its outer whorls not yet thrown open)
    const rows = allRows.slice(allRows.length - (f.rows ?? allRows.length));
    const last = rows.length - 1;
    rows.forEach(([n, l, w, open, curl, cup], row) => {
      const ids: number[] = [];
      for (let i = 0; i < n; i++) {
        const id = rec ? petals++ : -1;
        if (rec) ids.push(id);
        petal(p0 + row * 0.45 + (i / n) * 6.283 + (rand() - 0.5) * 0.2, len * l * (0.93 + 0.14 * rand()), len * w * (0.94 + 0.12 * rand()), open + (rand() - 0.5) * 0.16, curl + (rand() - 0.5) * 0.18, cup + 0.1 * rand(), BLOOM, Math.min(1, row / Math.max(1, last) + 0.1 * rand()), id);
      }
      if (rec) {
        rec.rows.push(ids);
        rec.all += ids.length;
      }
    });
    if (rec) {
      // where the head is on the screen, and how far round it a click still lands on it
      const z = head.P[2] - head.A[2] * len * 0.3;
      rec.sx = (head.P[0] + head.A[0] * len * 0.3) / (2 * TAN * z);
      rec.sy = HOR + (head.P[1] + head.A[1] * len * 0.3 - CAM_Y) / (2 * TAN * z);
      rec.r = (len * 1.15) / (2 * TAN * z);
      rec.d = z;
      plucks.push(rec);
    }
    const ns = f.stamens ?? (lite ? 14 : 46);
    for (let i = 0; i < ns; i++) {
      const phi = (i / ns) * 6.283 + rand() * 0.3;
      const th0 = 0.15 + 0.6 * rand();
      part(grown(head, phi, len * 0.3, th0, 0.25) - len * 0.25, band, [...A4(1), ...B4, phi, len * (0.26 + 0.13 * rand()), len * (tiny ? 0.022 : 0.026), th0, 0.25, 0, PETAL, STAMEN, fa, tilt, rand(), nod]);
    }
    part(centreKey + len * 0.6, band, [x, d, h, 1, ...B4, 0, len * (tiny ? 0.11 : 0.135), len * 0.05, 0, 0, 0, CENTRE, BLOOM, fa, tilt, tintV, nod]);
    fid = -1;
    return { lx, lz, stiff, seed, A: head.A };
  };
  // where a butterfly would sit on the plant just made
  const perches: Perch[] = [];
  const perch = (made: ReturnType<typeof flower>, x: number, d: number, h: number, lift: number, fwd: number, hero: number) => {
    const bb = made.lx * made.lx + made.lz * made.lz;
    const pz = d + made.lz * h - fwd;
    const sx = (x + made.lx * h) / (2 * TAN * pz);
    const sy = HOR + (h * (1 - 0.3 * bb) + lift - CAM_Y) / (2 * TAN * pz);
    perches.push({ x, d, h, lx: made.lx, lz: made.lz, stiff: made.stiff, seed: made.seed, lift, fwd, hero, sx, sy, sd: pz });
    return sx;
  };

  // ---- the two flowers, each with tiny blossoms gathered about its foot
  let blossoms = 0;
  // a head about a tenth of the window's width beside the page; smaller in a phone's corner
  const lenS = 0.06 + (Math.min(0.17, 0.094 * aspect) - 0.06) * wide;
  let bloom = 0.1;
  // the first big flower, as the measure the garden behind is planted to
  let garden = { len: 0.1, d: 3, h: 0.9 };
  for (let hi = 0; hi < heroes.length; hi++) {
    yield;
    const hr = heroes[hi];
    const { sx, top, d } = hr;
    const sgn = Math.sign(sx);
    const h = CAM_Y + (top - HOR) * 2 * TAN * d;
    const x = sx * 2 * TAN * d;
    const len = (hi < 2 ? mix(lenS * (sgn > 0 ? 0.94 : 1), shape[hi].len, tall) : shape[hi].len) * 2 * TAN * d;
    // a tall stem arcs in toward the page from the corner, and nods a little toward the reader
    const bendX = ((hr.hx - sx) * 2 * TAN * d) / h;
    const made = flower({ tiny: false, x, d, h, len, bush: hi < 2, pluck: true, bend: { x: bendX, z: -0.035, stiff: shape[hi].stiff, k: hr.tall } });
    hr.hx = perch(made, x, d, h, len * (0.45 + 0.3 * made.A[1]), -len * 0.3 * made.A[2], hi);
    if (hi < 2) bloom = hi ? Math.min(bloom, len) : len;
    if (hi === 0) garden = { len, d, h };
    const n = Math.round((hi < 2 ? 48 : 28) * (0.5 + 0.5 * dens));
    for (let i = 0; i < n; i++) {
      if (i % 6 === 5) yield;
      const a = rand() * 6.283;
      const r = Math.sqrt(-2 * Math.log(1 - rand() * 0.98)) * 0.42;
      const dd = Math.max(Math.min(1.3, d - 0.15), d + Math.sin(a) * r * 1.3 - 0.15);
      const bx = x + Math.cos(a) * r * (0.8 + 0.4 * wide);
      const bh = Math.min(0.14 + 0.24 * rand(), h * 0.6);
      const bl = (0.016 + 0.013 * rand()) * (0.7 + 0.3 * wide);
      flower({ tiny: true, x: bx, d: dd, h: bh, len: bl });
      blossoms++;
    }
  }
  // ---- a garden behind the two, the way a bed of flowers looks from its edge: the same flower in rows going
  // back, each row smaller to the eye. Eight about seven tenths the size of the big two, then ten at half, then
  // a row at a tenth to a quarter, then the far rows, a twentieth to a fifth. Near rows are built in full; far
  // ones, a few pixels across, with fewer parts. Each can lose its petals, and the nearer ones are somewhere a
  // butterfly can land.
  const few = tall > 0.5;
  const gScale = Math.max(0.5, dens);
  const beds: { n: number; lo: number; hi: number; rows: number; lite: boolean; stamens: number }[] = [
    { n: few ? 4 : 8, lo: 0.66, hi: 0.74, rows: 8, lite: false, stamens: 22 },
    { n: few ? 6 : 10, lo: 0.46, hi: 0.54, rows: 7, lite: true, stamens: 14 },
    { n: few ? 9 : 16, lo: 0.1, hi: 0.25, rows: 6, lite: true, stamens: 12 },
    { n: few ? 11 : 20, lo: 0.05, hi: 0.2, rows: 5, lite: true, stamens: 8 },
  ];
  const hues = [0, 0, 0, 0, 0, 3, 3, 1, 1, 4, 2];
  const refH = Math.min(garden.h, 0.95);
  for (const bed of beds) {
    const n = Math.max(2, Math.round(bed.n * gScale));
    for (let i = 0; i < n; i++) {
      if (i % 2 === 1) yield;
      // how big it looks next to the big two, and so how far back it stands (the far rows end where the
      // grass does, and are made smaller there instead)
      // (no two in a row at quite the same depth, spacing or height: a bed, not a fence)
      const look = bed.lo + (bed.hi - bed.lo) * rand();
      const d = Math.min(20, (garden.d / look) * (0.84 + 0.32 * rand()));
      const phys = (look * d) / garden.d;
      const slot = (i + 0.5 + (rand() - 0.5) * 0.95) / n;
      const sx = (slot * 2 - 1) * (edge + 0.04);
      const len = garden.len * phys;
      const h = Math.max(0.26, refH * Math.min(1, phys) * (0.55 + 0.38 * rand()));
      const x = sx * 2 * TAN * d;
      const made = flower({ tiny: false, x, d, h, len, rows: bed.rows, lite: bed.lite, stamens: bed.stamens, pluck: true, bed: true, hue: hues[Math.floor(rand() * hues.length)] });
      if (d < 14 && perches.length < 64) perch(made, x, d, h, len * 0.45, -len * 0.25 * made.A[2], -2);
    }
  }
  yield;
  // and a thin scatter of blossoms over the rest of the field
  const loose = Math.round(110 * dens * span);
  for (let i = 0; i < loose; i++) {
    if (i % 6 === 5) yield;
    const d = 1 / (1 / 1.4 + (1 / 14 - 1 / 1.4) * Math.pow(rand(), 0.8));
    const sx = (rand() * 2 - 1) * (edge + 0.08);
    flower({ tiny: true, x: sx * 2 * TAN * d, d, h: 0.14 + 0.2 * rand(), len: 0.014 + 0.013 * rand() });
    blossoms++;
  }
  yield;

  // ---- far to near, by band; grass first in each band, then the parts
  const bOrder = Array.from({ length: bd.length }, (_, i) => i).sort((a, b) => bd[b] - bd[a]);
  yield;
  const pOrder = Array.from({ length: pk.length }, (_, i) => i).sort((a, b) => pb[b] - pb[a] || pk[b] - pk[a]);
  yield;
  const blades = new Float32Array(bOrder.length * STRIDE);
  const parts = new Float32Array(pOrder.length * PSTRIDE);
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
    const o = pOrder[i] * PSTRIDE;
    for (let k = 0; k < PSTRIDE; k++) parts[i * PSTRIDE + k] = pt[o + k];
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
  return { blades, parts, bands, heroes, perches, bloom, plumes, blossoms, plucks, petals };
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
// the same patch, coarser, for parts so far off that they are a few pixels across
const PATCH_LO = (() => {
  const us = [-1, -0.5, 0, 0.5, 1];
  const ts = [0, 0.14, 0.32, 0.52, 0.72, 0.88, 1];
  const v: number[] = [];
  for (let c = 0; c < us.length - 1; c++) {
    if (c > 0) v.push(us[c], ts[0]);
    for (let r = 0; r < ts.length; r++) v.push(us[c], ts[r], us[c + 1], ts[r]);
    if (c < us.length - 2) v.push(us[c + 1], ts[ts.length - 1]);
  }
  return new Float32Array(v);
})();
// bands from here back (about 7.5 m and beyond) use it
const LO_BAND = 9;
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
  const flyP = start("butterflies", FLY_VS, FLY_FS);
  yield;

  // one mesh and one buffer of instances each for the grass and for the flowers' parts
  const mesh = (shape: Float32Array, stride = STRIDE) => {
    const attrs = stride / 4;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, shape, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    for (let i = 0; i < attrs; i++) {
      gl.enableVertexAttribArray(1 + i);
      gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, stride * 4, i * 16);
      gl.vertexAttribDivisor(1 + i, 1);
    }
    gl.bindVertexArray(null);
    return { vao, buf, verts: shape.length / 2, stride, attrs };
  };
  const bladeMesh = mesh(RIBBON);
  const partMesh = mesh(PATCH, PSTRIDE);
  // (the coarse patch reads the same instances: its own vertex array, the fine one's buffer of parts)
  const partLo = { ...mesh(PATCH_LO, PSTRIDE), buf: partMesh.buf };
  // when each petal was knocked loose, one float a petal, read by the plants' program from texture unit 4
  const fallTex = gl.createTexture();
  let fallAt = new Float32Array(0);
  const fallW = 256;
  const makeFall = (n: number) => {
    fallAt = new Float32Array(Math.max(1, Math.ceil(n / fallW)) * fallW);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, fallTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, fallW, fallAt.length / fallW, 0, gl.RED, gl.FLOAT, fallAt);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
  };
  const setFall = (id: number, t: number) => {
    fallAt[id] = t;
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, fallTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, id % fallW, Math.floor(id / fallW), 1, 1, gl.RED, gl.FLOAT, fallAt, id);
    gl.activeTexture(gl.TEXTURE0);
  };
  void fallW;
  let field: Field | null = null;
  let hatch: (f: Field) => void = () => {};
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
    makeFall(f.petals);
    field = f;
    builtFor = aspect;
    hatch(f);
  };
  const aspect0 = ctx.width / Math.max(1, ctx.height);
  builtW = ctx.viewWidth;
  install(yield* plant(aspect0, dens, ctx.viewWidth, ctx.viewHeight), aspect0);

  // ---- snow in the air: each flake lives on the screen at a depth of its own, far ones first
  const nFlakes = Math.round(FLAKES * (0.45 + 0.55 * dens));
  const fl = Array.from({ length: nFlakes }, () => {
    const d = 0.55 * Math.pow(45, Math.pow(rand(), 0.75));
    // (most flakes small, a few big soft clumps; each turns as it falls, at its own pace)
    const clump = rand() < 0.07;
    return { x: (rand() * 2 - 1) * 1.4, y: rand() * 1.2 - 0.1, d, vx: 0, vy: 0, r: clump ? 0.009 + 0.005 * rand() : 0.0038 + 0.0068 * Math.pow(rand(), 1.6), ph: rand() * 6.283, sp: 0.75 + 0.5 * rand(), spin: (rand() - 0.5) * 3.2, seed: rand() };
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
  let hover = 0;
  // one over the distance in focus, and where the light sits between ice (0), pearl (0.5) and dawn (1)
  let focus = 1 / 3;
  let tone = 0.5;
  const emit = (x: number, y: number, r: number, vx: number, vy: number, strength: number) => {
    const o = slot * 4;
    trailP.set([x, y, r, 0], o);
    trailV.set([vx, vy, strength, 0], o);
    slot = slot + 1 >= TRAIL ? 1 : slot + 1;
  };

  let now = 0;
  const frame = (ctx: FrameContext) => {
    const dt = ctx.dt;
    now = ctx.time;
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
            const k = Math.min(0.9, p.push * 1.25);
            emit(p.x, p.y, 0.1, last.dx * k, last.dy * k, 1);
          }
        }
        last.x = p.x;
        last.y = p.y;
        last.t = ctx.time;
        last.ok = true;
      }
      trailP.set([p.x, p.y, 0.075, 0], 0);
      hover += (Math.min(1, p.push * 3) - hover) * (1 - Math.exp(-dt * 2.5));
      trailV.set([0, 0, 0.25 * hover, 0], 0);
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
      wantF = rest + ((p.y < 0.42 ? 1 / 1.4 + (rest - 1 / 1.4) * sstep(0.02, 0.42, p.y) : rest + (1 / 18 - rest) * sstep(0.42, 0.9, p.y)) - rest) * 0.3;
      const asp = ctx.width / Math.max(1, ctx.height);
      wantT = clamp01((p.x - ctx.view) / asp + 0.5);
    }
    focus += (wantF - focus) * (1 - Math.exp(-dt * 1.3));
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
    const blow = 0.1 + 0.07 * Math.sin(t * 0.23) + 0.05 * Math.sin(t * 0.61 + 1.3) + gust * 0.12;
    let n = 0;
    for (let i = 0; i < fl.length; i++) {
      const f = fl[i];
      const k = 1 / (2 * TAN * Math.pow(f.d, 0.85));
      // drifting on the wind, side to side as it sinks, a big clump a touch quicker
      const wantX = (blow + 0.05 * Math.sin(t * 0.9 * f.sp + f.ph) + 0.03 * Math.sin(t * 1.9 * f.sp + f.ph * 3.0)) * k;
      const wantY = -(0.18 + 0.05 * Math.sin(t * 0.7 + f.ph * 1.7) + f.r * 4.0) * f.sp * k;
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
      flakeData[o + 4] = f.ph + t * f.spin;
      flakeData[o + 5] = 0.7 + 0.3 * Math.abs(Math.sin(t * f.spin * 0.6 + f.ph));
      flakeData[o + 6] = near;
      flakeData[o + 7] = f.seed;
      n++;
    }
    // sparks of light drifting up about each flower's foot, each winking in its own time
    const hs = field ? field.heroes : [];
    for (const s of sparks) {
      const hr = hs[s.hero];
      if (!hr) continue;
      const rise = (s.a + t * (0.012 + 0.02 * s.c)) % 1;
      // (a tall flower keeps most of its sparks about its foot, as low as any other, and a few about its head)
      const reach = Math.min(hr.top - hr.foot, 0.5);
      const high = s.e < 0.36 * hr.tall;
      const x = high ? hr.hx + (s.b - 0.5) * 0.1 + 0.008 * Math.sin(t * 0.7 + s.e * 20) : hr.sx + (s.b - 0.5) * (0.07 + reach * 0.5) * (1.2 - 0.6 * rise) + 0.012 * Math.sin(t * 0.7 + s.e * 20);
      const y = high ? hr.top + (rise - 0.4) * 0.12 : hr.foot + 0.02 + rise * reach * 0.62;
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
      flakeData[o + 5] = 1;
      flakeData[o + 6] = 0;
      flakeData[o + 7] = 0.5;
      n++;
    }
    return n;
  };

  // a petal is free to fall if it never has, or if the one that grew back in its place has opened
  const free = (id: number) => fallAt[id] === 0 || now - fallAt[id] > 128;
  const press = (x: number, y: number) => {
    // the flower under the click, the nearest if heads overlap, loses a few petals: the outer whorls first,
    // so about thirty clicks leave only its heart of stamens and seed
    const f = field;
    let hit = -1;
    let best = 1e9;
    if (f) {
      for (let i = 0; i < f.plucks.length; i++) {
        const q = f.plucks[i];
        if (Math.hypot(x - q.sx, y - q.sy) < q.r * 1.1 && q.d < best) {
          best = q.d;
          hit = i;
        }
      }
    }
    if (f && hit >= 0) {
      const q = f.plucks[hit];
      let left = 0;
      for (const r of q.rows) for (const id of r) if (free(id)) left++;
      // (a head that has grown back whole starts counting again)
      if (left === q.all) q.clicks = 0;
      q.clicks++;
      // an even share of what is left each click, and on the eighth all the rest, outer whorls first, a
      // shower of them a few hundredths of a second apart
      const n = q.clicks >= 8 ? left : Math.ceil(left / (9 - q.clicks));
      for (let k = 0; k < n; k++) {
        const row = q.rows.find((r) => r.some(free));
        if (!row) break;
        const ids = row.filter(free);
        setFall(ids[Math.floor(rand() * ids.length)], now + 0.001 + k * Math.min(0.05, 0.6 / n));
      }
    }
    // a soft nod for what was touched, and a breath of powder snow shaken off it
    emit(x, y, 0.1, 0, 0.18, hit >= 0 ? 0.35 : 0.5);
    for (let i = 0; i < 7 && loose.length < LOOSE; i++) {
      const a = rand() * 6.283;
      const sp = 0.04 + 0.1 * rand();
      loose.push({
        x: x + Math.cos(a) * 0.012, y: y + Math.sin(a) * 0.012, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp + 0.05, a: rand() * 6.283, va: (rand() - 0.5) * 3,
        f: rand() * 6.283, r: 0.0025 + 0.003 * rand(), life: 0.5 + 0.4 * rand(), petal: 0,
      });
    }
  };

  // ---- the butterflies: up to ten on a desktop, four to six on a touch screen. Each drifts between places it
  // picks (a flower's head, a blossom, somewhere in the air near them), slowly and never straight, sits a few
  // seconds where it lands, and moves off gently if the pointer comes near.
  type Fly = {
    sx: number; sy: number; d: number; vx: number; vy: number; yaw: number; pit: number; go: number; settle: number;
    /** 0 in the air, 1 coming in to land, 2 at rest */
    mode: number; t: number; age: number; wx: number; wy: number; wd: number; perch: number; held: number; home: number; seed: number; speed: number; route: number[];
  };
  const nFly = dens >= 0.95 ? 14 : dens >= 0.7 ? 11 : dens >= 0.45 ? 8 : dens >= 0.4 ? 6 : 5;
  let flyOk = true;
  let wentDown = false;
  const flies: Fly[] = Array.from({ length: nFly }, (_, i) => ({
    sx: 0, sy: 0.6, d: 2, vx: 0, vy: 0, yaw: 0, pit: 0.2, go: 1, settle: 0, mode: 0, t: 0, age: 0, wx: 0, wy: 0.6, wd: 2, perch: -1, held: 0, home: i % 2, seed: rand(), speed: 0.046 + 0.022 * rand(), route: [],
  }));
  const flyA = new Float32Array(FLIES * 4);
  const flyB = new Float32Array(FLIES * 4);
  const flyC = new Float32Array(FLIES * 4);
  const flyD = new Float32Array(FLIES * 4);
  const flyVao = gl.createVertexArray()!;
  {
    const v: number[] = [];
    for (const hind of [1, 0]) for (const side of [-1, 1]) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 0], [1, 1], [0, 1]]) v.push(a, b, side, hind);
    const each = new Float32Array(FLIES * 4);
    flies.forEach((b, i) => each.set([0.55 + 1.1 * Math.pow(rand(), 1.4), b.seed, (i + 0.15 + 0.7 * rand()) / flies.length, 0], i * 4));
    gl.bindVertexArray(flyVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, each, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.bindVertexArray(null);
  }
  // the lowest a butterfly at this distance flies: just over the tips of the grass
  const low = (d: number) => HOR + (0.3 - CAM_Y) / (2 * TAN * d);
  const land = (b: Fly, f: Field, i: number) => {
    const p = f.perches[i];
    b.perch = i;
    b.mode = 1;
    b.wx = p.sx;
    b.wy = p.sy;
    b.wd = p.sd;
  };
  // where to next
  const choose = (b: Fly, f: Field) => {
    b.age = 0;
    b.mode = 0;
    b.perch = -1;
    if (b.route.length) {
      [b.wx, b.wy, b.wd] = b.route.splice(0, 3);
      return;
    }
    const hs = f.heroes;
    const edgeX = builtFor / 2 - 0.035;
    // on a phone they keep to the open top of the page, and go down to the low flowers when the reader does
    const down = wentDown && hs.length > 3;
    const tall = hs[0].tall > 0.5 && !down;
    if (rand() < 0.2) {
      const from = Math.sign(hs[b.home].sx);
      b.home = 1 - b.home;
      if (!tall && !down && hs[0].top > 0.4) {
        // over to the other flower by the open field under the cards, low over the grass
        const dl = Math.max(1.5, 0.62 * hs[b.home].d);
        b.route.push(from * edgeX * 0.5, low(dl) - 0.03 + 0.04 * rand(), dl, -from * edgeX * 0.5, low(dl) - 0.03 + 0.04 * rand(), dl);
        [b.wx, b.wy, b.wd] = b.route.splice(0, 3);
        return;
      }
    }
    const at = down ? b.home + 2 : b.home;
    const hr = hs[at];
    const taken = (i: number) => flies.some((o) => o !== b && o.perch === i);
    // every trip ends on a flower: one of the two big heads most often, else one of the field's, nearer and
    // same-side ones likelier. On a phone only those the page leaves in view.
    const topY = 1 - 300 / Math.max(1, viewport.height);
    let sum = 0;
    const wts = f.perches.map((p, i) => {
      if (taken(i)) return 0;
      if (tall && p.hero !== 0 && p.hero !== 1 && p.sy < topY) return 0;
      if (down && p.hero >= 0 && p.hero < 2) return 0;
      let w = p.hero >= 0 ? 5 : 1.6 / (0.6 + 0.3 * p.sd);
      if (p.sx * hs[b.home].sx > 0) w *= 1.8;
      sum += w;
      return w;
    });
    if (sum > 0 && rand() < 0.86) {
      let r = rand() * sum;
      for (let i = 0; i < wts.length; i++) {
        r -= wts[i];
        if (r <= 0 && wts[i] > 0) return land(b, f, i);
      }
    }
    b.wd = hr.d * (0.64 + 0.34 * rand());
    if (tall) {
      // on a phone, the open top of the page: mostly about the flowers' heads, now and then across between them
      b.wx = rand() < 0.7 ? hr.hx + (rand() - 0.5) * 0.2 : (rand() * 2 - 1) * edgeX;
      b.wy = 1 - (36 + rand() * 200) / Math.max(1, viewport.height);
    } else {
      const lo = low(b.wd);
      b.wx = hr.hx + (rand() - 0.5) * 0.36;
      b.wy = lo + rand() * (Math.max(lo + 0.15, hr.top + 0.14) - lo);
    }
    b.wx = Math.min(edgeX, Math.max(-edgeX, b.wx));
    b.wy = Math.min(0.96, b.wy);
  };
  hatch = (f: Field) => {
    if (!f.heroes.length) return;
    flies.forEach((b, i) => {
      const hr = f.heroes[b.home];
      b.route.length = 0;
      b.d = hr.d * (0.7 + 0.25 * rand());
      b.sx = hr.hx + (rand() - 0.5) * 0.16;
      b.sy = Math.max(low(b.d) + 0.03, hr.top - 0.02 - 0.16 * rand());
      b.vx = 0;
      b.vy = 0;
      b.settle = 0;
      b.go = 1;
      choose(b, f);
      // the first is found already at rest on the left flower
      const head = f.perches.findIndex((p) => p.hero === 0);
      if (i === 0 && head >= 0) {
        const p = f.perches[head];
        land(b, f, head);
        b.held = head;
        b.sx = p.sx;
        b.sy = p.sy;
        b.d = p.sd;
        b.mode = 2;
        b.settle = 1;
        b.go = 0;
        b.t = 6 + 4 * rand();
      }
    });
  };
  if (field) hatch(field);
  const stepFlies = (ctx: FrameContext, f: Field) => {
    const dt = ctx.dt;
    const t = ctx.time;
    const p = ctx.pointer;
    const nowDown = ctx.scroll > (wentDown ? 0.4 : 0.6);
    const moved = nowDown !== wentDown && f.heroes.length > 3;
    wentDown = nowDown;
    for (let i = 0; i < flies.length; i++) {
      const b = flies[i];
      if (moved) {
        b.route.length = 0;
        choose(b, f);
      }
      const near = p.here ? Math.hypot(b.sx - p.x, b.sy - p.y) : 9;
      let yawT = b.yaw;
      let pitT = 0.3;
      if (b.mode === 2) {
        const at = f.perches[b.perch];
        b.t -= dt;
        b.settle = Math.min(1, b.settle + dt * 1.3);
        b.go = Math.max(0, b.go - dt * 2);
        if (at) {
          const k = 1 - Math.exp(-dt * 5);
          b.sx += (at.sx - b.sx) * k;
          b.sy += (at.sy - b.sy) * k;
          b.d += (at.sd - b.d) * k;
        }
        b.vx = 0;
        b.vy = 0;
        yawT = Math.PI / 2 + (b.seed > 0.5 ? 1 : -1) * (0.55 + 0.5 * ((b.seed * 7) % 1));
        // it leaves when its time is up, when the pointer comes close, or when a stroke shakes its flower
        const shaken = !!at && p.here && p.push > 0.04 && Math.abs(p.x - at.sx) < 0.22 && p.y < at.sy + 0.12;
        if (b.t <= 0 || near < 0.085 || shaken || !at) {
          choose(b, f);
          b.vy = 0.012;
        }
      } else {
        b.age += dt;
        b.settle = Math.max(0, b.settle - dt * 1.1);
        b.go = Math.min(1, b.go + dt * 2.5);
        const dx = b.wx - b.sx;
        const dy = b.wy - b.sy;
        const dist = Math.hypot(dx, dy) + 1e-5;
        if (b.mode === 1 && dist < 0.008 && b.settle <= 0) {
          // (the stem it rides is only changed once it has quite left the last one)
          b.held = b.perch;
          b.mode = 2;
          b.t = 3.5 + 4.5 * rand();
        } else if ((b.mode === 0 && dist < 0.035) || b.age > 24 || (b.mode === 1 && near < 0.1)) choose(b, f);
        // toward where it is going, by a wandering line that straightens as it arrives, slowing to land
        const sp = b.speed * (b.mode === 1 ? Math.min(1, Math.max(0.28, dist / 0.07)) : 1);
        const wob = Math.min(1, dist / 0.12) * (0.8 * Math.sin(t * 0.83 + b.seed * 10) + 0.5 * Math.sin(t * 1.9 + b.seed * 23));
        const cw = Math.cos(wob);
        const sw = Math.sin(wob);
        let wantX = ((dx * cw - dy * sw) / dist) * sp;
        let wantY = ((dx * sw + dy * cw) / dist) * sp;
        if (near < 0.17) {
          // the pointer: it gives way, a little faster than it was going, never in a hurry
          const k = (1 - near / 0.17) * sp * 1.7;
          wantX += ((b.sx - p.x) / (near + 0.01)) * k;
          wantY += ((b.sy - p.y) / (near + 0.01)) * k + 0.3 * k;
          const wl = Math.hypot(wantX, wantY);
          if (wl > sp * 1.7) {
            wantX *= (sp * 1.7) / wl;
            wantY *= (sp * 1.7) / wl;
          }
        }
        const k = 1 - Math.exp(-dt * 1.8);
        b.vx += (wantX - b.vx) * k;
        b.vy += (wantY - b.vy) * k;
        b.sx += b.vx * dt;
        b.sy += b.vy * dt;
        const vd = (b.wd - b.d) * 0.6;
        b.d += vd * dt;
        const wv = b.vx * 2 * TAN * b.d;
        if (Math.abs(wv) + Math.abs(vd) > 0.004) yawT = Math.atan2(vd + 0.45 * Math.abs(wv) * Math.sin(t * 0.37 + b.seed * 9), wv);
        pitT = 0.22 + Math.min(0.35, Math.max(-0.25, b.vy * 5));
      }
      let turn = yawT - b.yaw;
      turn -= Math.round(turn / 6.2832) * 6.2832;
      b.yaw += turn * (1 - Math.exp(-dt * 2.6));
      b.pit += (pitT - b.pit) * (1 - Math.exp(-dt * 3));
      const o = i * 4;
      const w = 2 * TAN * b.d;
      flyA.set([b.sx * w, CAM_Y + (b.sy - HOR) * w, b.d, b.settle], o);
      const at = f.perches[b.held];
      flyB.set([b.yaw, b.pit, b.go, at ? at.seed : 0], o);
      if (at) {
        flyC.set([at.x, at.d, at.h, at.stiff], o);
        flyD.set([at.lx, at.lz, at.lift, at.fwd], o);
      }
    }
  };

  const haze = new Float32Array(3);
  const range = (m: typeof bladeMesh, first: number, count: number) => {
    gl.bindVertexArray(m.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.buf);
    for (let i = 0; i < m.attrs; i++) gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, m.stride * 4, first * m.stride * 4 + i * 16);
    // (a blade has no sixth attribute: it reads as "no petal")
    if (m.attrs < 6) gl.vertexAttrib4f(6, -1, -1, 0, 0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, m.verts, count);
  };
  const flakes = (ctx: FrameContext, first: number, count: number) => {
    if (count <= 0) return;
    gl.useProgram(flakeP.prog);
    gl.uniform1f(flakeP.u("uTime"), ctx.time);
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
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, fallTex);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(plantP.u("uFall"), 4);
    for (let b = 0; b < BANDS; b++) {
      const o = b * 4;
      if (f.bands[o + 1] > 0) range(bladeMesh, f.bands[o], f.bands[o + 1]);
      if (f.bands[o + 3] > 0) range(BANDS - 1 - b >= LO_BAND ? partLo : partMesh, f.bands[o + 2], f.bands[o + 3]);
    }

    // the butterflies, over the plants and under the nearest snow
    if (flyOk && f.heroes.length) {
      stepFlies(ctx, f);
      gl.useProgram(flyP.prog);
      gl.uniform1f(flyP.u("uTime"), ctx.time);
      gl.uniform1f(flyP.u("uView"), ctx.view);
      gl.uniform1f(flyP.u("uAsp"), aspect);
      gl.uniform1f(flyP.u("uGust"), gust);
      gl.uniform1f(flyP.u("uFocus"), focus);
      gl.uniform1f(flyP.u("uDusk"), dusk);
      gl.uniform1f(flyP.u("uWing"), Math.min(0.08, Math.max(0.022, 0.2 * f.bloom)));
      gl.uniform2f(flyP.u("uRes"), ctx.width, ctx.height);
      gl.uniform1i(flyP.u("uNoise"), 0);
      gl.uniform3fv(flyP.u("uMul"), ctx.grade.mul);
      gl.uniform3fv(flyP.u("uAdd"), ctx.grade.add);
      gl.uniform3fv(flyP.u("uHaze"), haze);
      gl.uniform4fv(flyP.u("uFlyA"), flyA);
      gl.uniform4fv(flyP.u("uFlyB"), flyB);
      gl.uniform4fv(flyP.u("uFlyC"), flyC);
      gl.uniform4fv(flyP.u("uFlyD"), flyD);
      gl.bindVertexArray(flyVao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 24, flies.length);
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
      // the scene stands without its butterflies
      if (name === "butterflies") {
        flyOk = false;
        continue;
      }
      return null;
    }
  }
  if (dev) {
    (globalThis as unknown as Record<string, unknown>).__snow = () => ({
      density: dens, blades: field ? field.blades.length / STRIDE : 0, parts: field ? field.parts.length / STRIDE : 0, plumes: field?.plumes ?? 0, blossoms: field?.blossoms ?? 0, flakes: nFlakes, loose: loose.length, window: [viewport.width, viewport.height],
      flies: flyOk ? flies.map((b) => [+b.sx.toFixed(3), +b.sy.toFixed(3), +b.d.toFixed(2), b.mode]) : [], heroes: field?.heroes, perches: field?.perches.length,
    });
  }
  return { frame, draw, press };
}

// ---------------------------------------------------------------- painting the mountains

type Range = { tex: WebGLTexture | null; box: Float32Array };

/** Paints the mountains for a screen of this shape into a texture, a strip a frame so the graphics chip is
    never held long, and leaves it bound on unit 2. Null if it cannot be done here. It changes GL state freely:
    run it from onInit or onDraw. */
function* paintRange(ctx: FrameContext, linked: Linked, aspect: number): Generator<unknown, Range | null, unknown> {
  const gl = ctx.gl;
  yield* linked.wait();
  if (!linked.ok()) {
    console.warn("[snow range]", linked.log());
    return null;
  }
  const half = aspect / 2 + 0.05;
  const box = new Float32Array([-half, RANGE_Y[0], half, RANGE_Y[1]]);
  // about one texel to a pixel, in powers of two (so it can be blurred by its smaller copies anywhere)
  const fit = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, 2 ** Math.ceil(Math.log2(Math.max(1, n)) - 0.25)));
  const w = fit(ctx.width * 1.05, 256, ctx.density >= 0.7 ? 2048 : 1024);
  const h = fit(ctx.height * (RANGE_Y[1] - RANGE_Y[0]), 128, ctx.density >= 0.7 ? 512 : 256);
  const tex = gl.createTexture();
  const fbo = gl.createFramebuffer();
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const whole = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const tri = gl.createBuffer();
  const done = () => {
    gl.deleteFramebuffer(fbo);
    gl.deleteBuffer(tri);
  };
  if (!whole) {
    done();
    gl.deleteTexture(tex);
    return null;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, tri);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  // (smaller strips on a modest machine)
  const STRIPS = Math.max(4, Math.round((w * h) / (ctx.density >= 0.7 ? 87000 : 33000)));
  for (let i = 0; i < STRIPS; i++) {
    if (ctx.gl2) ctx.gl2.bindVertexArray(null);
    gl.useProgram(linked.program);
    gl.uniform1i(gl.getUniformLocation(linked.program, "uNoise"), 0);
    gl.uniform2f(gl.getUniformLocation(linked.program, "uRes"), w, h);
    gl.uniform4fv(gl.getUniformLocation(linked.program, "uBox"), box);
    gl.bindBuffer(gl.ARRAY_BUFFER, tri);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    if (ctx.gl2) ctx.gl2.vertexAttribDivisor(0, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(Math.round((i * w) / STRIPS), 0, Math.round(((i + 1) * w) / STRIPS) - Math.round((i * w) / STRIPS), h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.flush();
    yield "frame";
  }
  done();
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.activeTexture(gl.TEXTURE0);
  return { tex, box };
}

// ---------------------------------------------------------------- the stage

/** the scene's recipe, for the engine */
export function snowStage(): StageConfig {
  let snow: Snow | null = null;
  // the mountains as painted, and a fresh painting under way after the window changed shape
  let range: Range | null = null;
  let painter: Linked | null = null;
  let repaint: Generator<unknown, Range | null, unknown> | null = null;
  let settle = 0;
  const none = new Float32Array([-1, 0, 1, 1]);
  return {
    name: "snow",
    frag: FRAG,
    grades: GRADES,
    // the view never moves with the pointer: it only stirs the plants and the snow
    parallax: 0,
    maxScale: 1.25,
    onInit: function* (ctx) {
      // the mountains' painter compiles while the field is planted, and paints once that is done
      painter = ctx.link(RANGE_VS, STAGE_HEADER + RANGE_FS, { p: 0 });
      if (ctx.gl2) snow = yield* makeSnow(ctx.gl2, ctx);
      range = yield* paintRange(ctx, painter, ctx.width / Math.max(1, ctx.height));
    },
    onFrame: (ctx) => {
      ctx.gl.uniform1i(ctx.u("uRange"), 2);
      ctx.gl.uniform4fv(ctx.u("uBox"), range ? range.box : none);
      ctx.gl.uniform1f(ctx.u("uBaked"), range ? 1 : 0);
      snow?.frame(ctx);
    },
    onDraw: (ctx) => {
      snow?.draw(ctx);
      // a window much wider or narrower than the one the mountains were painted for: once it has settled they
      // are painted again, a strip a frame, the old painting shown meanwhile
      const half = ctx.width / Math.max(1, ctx.height) / 2;
      if (range && painter && !repaint && (half > range.box[2] - 0.02 || half < range.box[2] * 0.62)) {
        settle += ctx.dt;
        if (settle > 0.4) repaint = paintRange(ctx, painter, half * 2);
      } else settle = 0;
      if (repaint) {
        const r = repaint.next();
        if (r.done) {
          repaint = null;
          if (r.value) {
            if (range) ctx.gl.deleteTexture(range.tex);
            range = r.value;
          }
        }
      }
    },
    onDown: (x, y) => snow?.press(x, y),
  };
}
