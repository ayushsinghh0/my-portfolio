/*
  The About page in light mode: a meadow of tall grass, feathery plumes and small blossoms under a hazy sky,
  with mountains fading into mist. The wind follows the pointer: blades bow away from where it passes and
  spring back, petals blow along with it, and a click sends a gust and a puff of petals. Scrolling the page
  turns the light from rose to gold to lilac. Everything is drawn here, by code; dark mode keeps the usual scene.

  Like the other light scenes it lives in a worker of its own (lib/scenes/meadow.worker.ts), so the page's own
  thread never draws a blade of it. It keeps its own small engine rather than lib/stage-engine.ts because its sky
  is part of the same space as its grass, not a picture behind it.
*/
import { glQueue, type GlQueue } from "@/lib/gl-queue";
import { gpuMeter } from "@/lib/gpu-meter";
import { CRISP, keepPace, type Step } from "@/lib/pace";
import type { StageEnv, StageEvents, StageHandle } from "@/lib/stage-engine";

// ---------------------------------------------------------------- shaders

const TRAIL = 13;

// The wind is worked out once a frame for the whole field, on a small map of the ground seen from above (finer near
// the eye), and each blade reads it at its foot.
const MAP = /* glsl */ `
#define MAP_NEAR 0.9
#define MAP_LOG 4.42              // the log of how many times further off the far end is
uniform float uTime;
uniform vec2 uWindDir;
uniform float uMapWide;
`;

const AIR_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vNdc;
out vec4 outWind;
${MAP}
uniform sampler2D uNoise;
uniform vec4 uTrailP[${TRAIL}];   // x, z, radius, age
uniform vec4 uTrailV[${TRAIL}];   // direction x speed (x, z), strength, -
uniform float uGust;
void main() {
  float d = MAP_NEAR * exp(MAP_LOG * (vNdc.y * 0.5 + 0.5));
  vec2 p = vec2(vNdc.x * (uMapWide * d + 1.0), -d);
  // the field's own breeze: broad gusts rolling across it
  float g = texture(uNoise, p * 0.028 - uWindDir * uTime * 0.045).r;
  float g2 = texture(uNoise, p * 0.11 + vec2(0.37, 0.71) - uWindDir * uTime * 0.15).r;
  float roll = 0.5 + 0.5 * sin(dot(p, uWindDir) * 0.75 - uTime * 1.25 + g * 3.0);
  float s = 0.05 + 0.3 * g * g + 0.1 * g2 + 0.12 * roll * g + uGust * 0.3 * g;
  // the pointer's wind: every recent stroke of the pointer pushes the blades along it and out from it,
  // and each push dies away with a little springy wobble
  vec2 acc = vec2(0.0);
  for (int i = 0; i < ${TRAIL}; i++) {
    vec4 a = uTrailP[i];
    vec4 v = uTrailV[i];
    if (v.z <= 0.001) continue;
    vec2 q = p - a.xy;
    float f = exp(-dot(q, q) / (a.z * a.z));
    float env = exp(-a.w * 1.45) * (1.0 + 0.5 * sin(a.w * 7.5));
    vec2 away = q / (length(q) + 0.03);
    acc += (v.xy * 0.95 + away * (0.3 + 0.35 * length(v.xy))) * (f * env * v.z);
  }
  outWind = vec4((uWindDir * s + acc) * 0.2 + 0.5, 0.0, 1.0);
}`;

const WIND = /* glsl */ `
${MAP}
uniform sampler2D uAir;
vec2 bendAt(vec2 p, float stiff, float lean, float yaw) {
  float d = max(-p.y, MAP_NEAR);
  vec2 wind = (textureLod(uAir, vec2(p.x / (uMapWide * d + 1.0) * 0.5 + 0.5, log(d / MAP_NEAR) / MAP_LOG), 0.0).xy - 0.5) * 5.0;
  // and a small tremble of its own
  float flutter = sin(uTime * (2.6 + stiff * 1.4) + p.x * 13.0 + p.y * 7.0) * 0.035;
  vec2 b = vec2(cos(yaw), sin(yaw)) * lean + (wind + vec2(-uWindDir.y, uWindDir.x) * flutter) * stiff;
  float l = length(b);
  return l > 1.35 ? b / l * 1.35 : b;
}

// a point on a bowed stem, t from root (0) to tip (1)
vec3 stemPoint(vec2 base, vec2 b, float h, float t) {
  float bl = length(b);
  vec2 off = b * h * (0.3 * t + 0.7 * t * t);
  float y = h * t * (1.0 - 0.36 * bl * bl * t);
  return vec3(base.x + off.x, max(y, 0.0), base.y + off.y);
}
`;

const FOG = /* glsl */ `
uniform vec3 uMist;
uniform float uFog;
vec3 fogged(vec3 c, float dist, float lowness) {
  float f = 1.0 - exp(-pow(dist / uFog, 1.3));
  // mist lies low over the field, thicker toward the roots in the middle distance
  f = max(f, lowness * smoothstep(3.0, 22.0, dist) * 0.45);
  return mix(c, uMist, clamp(f, 0.0, 1.0));
}
`;

const GRASS_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aVert;    // t along the blade, side
layout(location = 1) in vec4 aBlade;   // x, z, height, width
layout(location = 2) in vec4 aLook;    // yaw, stiffness, shade, kind (0 grass, 1 plume stalk)
uniform mat4 uViewProj;
uniform vec3 uCam;
uniform float uPx;               // how wide a dot is, a metre away
${WIND}
uniform vec3 uBase;
uniform vec3 uMid;
uniform vec3 uTip;
uniform vec3 uDry;
uniform vec3 uStalk;
uniform vec3 uSunCol;
uniform float uSunAmt;
${FOG}
out vec3 vCol;
vec3 colour(float t, float shade, float kind) {
  vec3 c = mix(uBase, uMid, smoothstep(0.0, 0.55, t));
  c = mix(c, uTip, smoothstep(0.42, 1.0, t));
  // a share of the strands are darker and drier, which gives the field its depth
  float dry = step(0.7, fract(shade * 3.17));
  c = mix(c, uDry * (0.75 + 0.45 * t), dry * 0.75);
  c *= 0.84 + 0.32 * fract(shade * 13.7);
  float pale = step(0.88, fract(shade * 5.31));
  c = mix(c, uTip * 1.06, pale * 0.55 * smoothstep(0.15, 1.0, t));
  if (kind > 0.5) c = mix(uStalk * 0.7, uStalk, t);
  // light coming through the tips
  c += uSunCol * t * t * t * uSunAmt * 0.22;
  // blades shade each other near the ground
  return c * (0.5 + 0.5 * smoothstep(0.0, 0.4, t));
}
void main() {
  float t = aVert.x;
  vec2 base = aBlade.xy;
  float yaw = aLook.x;
  vec2 b = bendAt(base, aLook.y, 0.06 + 0.16 * fract(aLook.z * 7.31), yaw);
  vec3 p = stemPoint(base, b, aBlade.z, t);
  // blades turn partly toward the eye, so none of them vanish edge-on
  vec2 toCam = normalize(uCam.xz - base + 1e-4);
  vec2 across = normalize(mix(vec2(-sin(yaw), cos(yaw)), vec2(-toCam.y, toCam.x), 0.6));
  float dist = length(uCam - p);
  // Never thinner than a dot of the picture, measured across the blade as it is seen, or it would break up into specks.
  // What it covers more than it should is made up for by its colour, which keeps closer to the rest of the field
  float own = max(aBlade.w * max(1.0, dist / 8.0), uPx * dist * 0.6) * pow(1.0 - t, 0.85);
  vec2 over = normalize(vec2(1.0 - 0.72 * dot(b, b) * t, -b.x * (0.3 + 1.4 * t)) + 1e-4);
  float turned = across.x * over.x;
  float seen = own * abs(turned), dot1 = uPx * dist * 0.5;
  p.xz += across * own * aVert.y;
  p.xy += over * (turned < 0.0 ? -1.0 : 1.0) * max(dot1 - seen, 0.0) * aVert.y;
  vec3 c = colour(t, aLook.z, aLook.w);
  if (aLook.w < 0.5) c = mix(mix(uMid, uTip, 0.4), c, 0.45 + 0.55 * min(seen / dot1, 1.0));
  vCol = fogged(c, dist, 1.0 - t);
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

const GRASS_FS = /* glsl */ `#version 300 es
precision mediump float;
in vec3 vCol;
out vec4 outColor;
void main() { outColor = vec4(vCol, 1.0); }`;

const BLOSSOM_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aBloom;   // x, z, height, size
layout(location = 2) in vec4 aLook;    // yaw, stiffness, tint, -
uniform mat4 uViewProj;
uniform vec3 uCam;
uniform vec3 uRight;
uniform vec3 uUp;
${WIND}
out vec2 vUv;
out float vTint;
out float vDist;
void main() {
  vec2 b = bendAt(aBloom.xy, aLook.y, 0.1, aLook.x);
  vec3 p = stemPoint(aBloom.xy, b, aBloom.z, 1.0);
  p += (uRight * aCorner.x + uUp * aCorner.y) * aBloom.w;
  vUv = aCorner;
  vTint = aLook.z;
  vDist = length(uCam - p);
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

const BLOSSOM_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
in float vTint;
in float vDist;
uniform vec3 uBloom;
${FOG}
out vec4 outColor;
void main() {
  float r = length(vUv);
  float a = atan(vUv.y, vUv.x);
  float edge = 0.9 + 0.1 * cos(a * 5.0);
  if (r > edge) discard;
  vec3 c = mix(uBloom, vec3(1.0, 0.98, 0.96), vTint);
  c = mix(c * 1.05, vec3(1.0, 0.93, 0.6), smoothstep(0.32, 0.0, r) * 0.7);
  outColor = vec4(fogged(c, vDist, 0.0), 1.0);
}`;

const PLUME_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;  // u along the head 0..1, v across -1..1
layout(location = 1) in vec4 aBlade;   // x, z, height, head width
layout(location = 2) in vec4 aLook;    // yaw, stiffness, shade, -
uniform mat4 uViewProj;
uniform vec3 uCam;
${WIND}
out vec2 vUv;
out float vShade;
out float vDist;
void main() {
  vec2 b = bendAt(aBlade.xy, aLook.y, 0.06 + 0.16 * fract(aLook.z * 7.31), aLook.x);
  float h = aBlade.z;
  float u = aCorner.x;
  vec3 p = stemPoint(aBlade.xy, b, h, mix(0.62, 1.06, u));
  vec3 axis = normalize(stemPoint(aBlade.xy, b, h, 1.0) - stemPoint(aBlade.xy, b, h, 0.78));
  vec3 side = normalize(cross(axis, normalize(uCam - p)));
  float w = aBlade.w * pow(sin(3.14159 * pow(u, 0.75)), 0.8);
  p += side * w * aCorner.y;
  vUv = aCorner;
  vShade = aLook.z;
  vDist = length(uCam - p);
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

const PLUME_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
in float vShade;
in float vDist;
uniform vec3 uPlume;
uniform vec3 uSunCol;
uniform float uSunAmt;
uniform sampler2D uNoise;
${FOG}
out vec4 outColor;
void main() {
  float v = vUv.y;
  float body = pow(max(1.0 - v * v, 0.0), 1.3);
  // fine hairs running out along the head
  float hair = texture(uNoise, vec2(v * 1.9 + vShade * 3.0, vUv.x * 0.08 + vShade)).r;
  hair = 0.62 + 0.55 * smoothstep(0.3, 0.8, hair);
  float a = min(1.0, body * hair * smoothstep(0.0, 0.1, vUv.x) * 1.1);
  vec3 c = uPlume * (0.86 + 0.14 * vUv.x) + uSunCol * uSunAmt * 0.12 * body;
  c = fogged(c, vDist, 0.0);
  outColor = vec4(c * a, a);
}`;

const PETAL_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aPetal;   // x, y, z, size
layout(location = 2) in vec4 aSpin;    // angle, flip, tint, alpha
uniform mat4 uViewProj;
uniform vec3 uCam;
uniform vec3 uRight;
uniform vec3 uUp;
out vec2 vUv;
out float vTint;
out float vAlpha;
out float vDist;
void main() {
  float c = cos(aSpin.x), s = sin(aSpin.x);
  vec2 q = vec2(aCorner.x * (0.35 + 0.65 * abs(cos(aSpin.y))), aCorner.y);
  q = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
  vec3 p = aPetal.xyz + (uRight * q.x + uUp * q.y) * aPetal.w;
  vUv = aCorner;
  vTint = aSpin.z;
  vAlpha = aSpin.w;
  vDist = length(uCam - p);
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

const PETAL_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
in float vTint;
in float vAlpha;
in float vDist;
uniform vec3 uPetal;
${FOG}
out vec4 outColor;
void main() {
  vec2 q = vUv;
  float d = length(vec2(q.x * (1.25 + q.y * 0.55), q.y));
  float a = smoothstep(1.0, 0.82, d) * vAlpha;
  if (a < 0.01) discard;
  vec3 c = mix(uPetal, vec3(1.0, 0.97, 0.97), vTint * 0.3 + 0.3 * smoothstep(0.5, 1.0, d));
  c = fogged(c, vDist, 0.0);
  outColor = vec4(c * a, a);
}`;

const SCREEN_VS = /* glsl */ `#version 300 es
precision highp float;
const vec2 P[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vNdc;
void main() {
  vNdc = P[gl_VertexID];
  // as far off as anything can be: the sky is only coloured in where no grass stands before it
  gl_Position = vec4(P[gl_VertexID], 1.0, 1.0);
}`;

const SKY_HEAD = /* glsl */ `#version 300 es
precision highp float;
in vec2 vNdc;
uniform vec3 uFwd;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec2 uTan;
uniform float uTime;
uniform sampler2D uNoise;
uniform vec3 uZen;
uniform vec3 uHor;
uniform vec3 uMist;
uniform vec3 uSunCol;
uniform vec3 uSunDir;
uniform float uSunAmt;
uniform vec3 uFar;
uniform vec3 uNear;
uniform vec3 uBase;
uniform vec3 uMid;
uniform vec3 uCam;
uniform float uFog;
out vec4 outColor;
vec3 rayDir() {
  return normalize(uFwd + vNdc.x * uTan.x * uRight + vNdc.y * uTan.y * uUp);
}
float n1(float x, float row) { return texture(uNoise, vec2(x, row)).r; }
`;

const SKY_FS = SKY_HEAD + /* glsl */ `
float ridge(float x, float row) {
  float n = n1(x, row) * 0.55 + n1(x * 2.07, row + 0.21) * 0.28 + n1(x * 4.3, row + 0.43) * 0.17;
  float sharp = 1.0 - abs(2.0 * n1(x * 1.3, row + 0.6) - 1.0);
  return n * 0.75 + sharp * 0.25;
}
void main() {
  vec3 rd = rayDir();
  float e = rd.y;
  float az = atan(rd.x, -rd.z);
  vec3 col = mix(uHor, uZen, smoothstep(0.0, 0.5, e));
  // soft high haze in the sky
  float haze = n1(az * 0.35 + uTime * 0.0015, 0.8 + e * 1.5);
  col = mix(col, uHor, smoothstep(0.5, 0.85, haze) * 0.3 * smoothstep(0.04, 0.3, e));
  // the sun, mostly as light in the haze
  float sd = max(dot(rd, uSunDir), 0.0);
  col += uSunCol * uSunAmt * (pow(sd, 6.0) * 0.22 + pow(sd, 40.0) * 0.35 + pow(sd, 900.0) * 0.9);
  // two ranges of mountains, the far one almost gone in the haze
  float far = 0.035 + 0.16 * pow(ridge(az * 0.55 + 0.3, 0.12), 1.35);
  float near = 0.014 + 0.08 * ridge(az * 0.9 + 2.1, 0.33);
  float inFar = smoothstep(far + 0.0015, far - 0.0015, e);
  float inNear = smoothstep(near + 0.0015, near - 0.0015, e);
  vec3 farCol = mix(uFar, uHor, 0.35 + 0.4 * smoothstep(far, 0.0, e));
  vec3 nearCol = mix(uNear, uMist, 0.2 + 0.55 * smoothstep(near, -0.005, e));
  // light falls on the sunward slopes
  farCol += uSunCol * uSunAmt * 0.06 * n1(az * 3.0, 0.5);
  col = mix(col, farCol, inFar);
  col = mix(col, nearCol, inNear);
  // a bright band of mist lying on the horizon
  col = mix(col, uMist, exp(-abs(e) * 30.0) * 0.7);
  // Under the horizon lies the ground the grass stands on, as dark as the grass is at its roots and lost in the same
  // mist: it is what is seen between the blades
  if (e < 0.0) {
    float away = uCam.y / -e;
    vec3 earth = mix(uBase, uMid, 0.3 + 0.4 * texture(uNoise, (uCam.xz + rd.xz * away) * vec2(0.9, 0.35)).r) * 0.6;
    float lost = max(1.0 - exp(-pow(away / uFog, 1.3)), smoothstep(3.0, 22.0, away) * 0.45);
    col = mix(earth, mix(col, uMist, 0.85), lost);
  }
  outColor = vec4(col, 1.0);
}`;

const MIST = /* glsl */ `
// drifting banks of mist over the far field, and how much they cover
vec4 mist() {
  vec3 rd = rayDir();
  float e = rd.y;
  float az = atan(rd.x, -rd.z);
  float w1 = texture(uNoise, vec2(az * 0.9 + uTime * 0.004, e * 5.0 + 0.3)).r;
  float w2 = texture(uNoise, vec2(az * 2.6 - uTime * 0.007, e * 14.0 + 0.7)).r;
  float wisp = smoothstep(0.3, 0.85, w1 * 0.65 + w2 * 0.45);
  float band = exp(-pow((e + 0.012) / 0.05, 2.0));
  // thinner veils over the near grass
  float low = smoothstep(-0.03, -0.12, e) * smoothstep(-0.5, -0.2, e);
  float w3 = texture(uNoise, vec2(az * 1.4 + uTime * 0.01, e * 3.0 + uTime * 0.004)).r;
  float a = band * (0.35 + 0.6 * wisp) * 0.85 + low * smoothstep(0.5, 0.9, w3) * 0.22;
  return vec4(mix(uMist, uSunCol, 0.15 * uSunAmt) * a, a);
}
`;

/* The meadow is drawn once to a dot and its edges are smoothed here, as Home's are: several samples to every dot, which
   is what the browser would do, cost twice as much as all the rest of it together. A dot like none of the four about it
   is a gap between two blades or the last of a tip, and is made like them; and where light and dark meet, the picture is
   drawn out a little along the line they meet on, which takes out its steps. */
const FINISH_FS = SKY_HEAD + MIST + /* glsl */ `
uniform sampler2D uPicture;
uniform vec2 uDot;
uniform float uCrisp;      // how much more every dot stands out from those about it, but never past them
void main() {
  vec2 q = vNdc * 0.5 + 0.5;
  vec3 c = texture(uPicture, q).rgb;
  vec3 a = texture(uPicture, q - vec2(uDot.x, 0.0)).rgb, b = texture(uPicture, q + vec2(uDot.x, 0.0)).rgb;
  vec3 d = texture(uPicture, q - vec2(0.0, uDot.y)).rgb, e = texture(uPicture, q + vec2(0.0, uDot.y)).rgb;
  vec3 low = min(min(a, b), min(d, e)), top = max(max(a, b), max(d, e));
  c = clamp(c, low, top);
  c = clamp(c + (c * 4.0 - a - b - d - e) * uCrisp, low, top);
  vec2 g = vec3(0.3, 0.59, 0.11) * mat2x3(b - a, e - d);
  float l = length(g);
  if (l > 0.05) {
    vec2 along = vec2(-g.y, g.x) / l * uDot;
    vec3 m = c * 0.28 + 0.22 * (texture(uPicture, q + along * 0.9).rgb + texture(uPicture, q - along * 0.9).rgb)
      + 0.14 * (texture(uPicture, q + along * 2.3).rgb + texture(uPicture, q - along * 2.3).rgb);
    c = mix(c, m, smoothstep(0.05, 0.2, l));
  }
  vec4 veil = mist();
  outColor = vec4(c * (1.0 - veil.a) + veil.rgb, 1.0);
}`;

// ---------------------------------------------------------------- the light, by scroll

type Palette = {
  zen: number[];
  hor: number[];
  mist: number[];
  sun: number[];
  sunAmt: number;
  far: number[];
  near: number[];
  base: number[];
  mid: number[];
  tip: number[];
  dry: number[];
  stalk: number[];
  plume: number[];
  bloom: number[];
  petal: number[];
};

const rgb = (hex: string) => {
  const v = parseInt(hex.slice(1), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
};

const PALETTES: Palette[] = [
  // clear summer noon: deep sky blue, fresh green grass
  {
    zen: rgb("#3f8fe0"), hor: rgb("#cfe7fa"), mist: rgb("#e6f2fb"), sun: rgb("#fffbea"), sunAmt: 0.7,
    far: rgb("#93b8db"), near: rgb("#6f9cc0"),
    base: rgb("#0f3a1d"), mid: rgb("#3c8b36"), tip: rgb("#b2df66"), dry: rgb("#6c8a2c"),
    stalk: rgb("#a9bb79"), plume: rgb("#ffffff"), bloom: rgb("#fff7cf"), petal: rgb("#f2f9ff"),
  },
  // golden hour: green and gold under a blue sky
  {
    zen: rgb("#5d9bd6"), hor: rgb("#fde3b6"), mist: rgb("#fff0d9"), sun: rgb("#ffe7a6"), sunAmt: 1.0,
    far: rgb("#a3b6cc"), near: rgb("#86a29a"),
    base: rgb("#1c3912"), mid: rgb("#64972f"), tip: rgb("#e3d96e"), dry: rgb("#97802f"),
    stalk: rgb("#cdbd7e"), plume: rgb("#fff9ea"), bloom: rgb("#fff3bf"), petal: rgb("#fff4d2"),
  },
  // after the rain: a washed, deep blue sky, cool sea-green grass
  {
    zen: rgb("#2c6cc4"), hor: rgb("#c2e1f6"), mist: rgb("#dcecf8"), sun: rgb("#fff6dc"), sunAmt: 0.55,
    far: rgb("#6189bb"), near: rgb("#4a74a5"),
    base: rgb("#0a2d24"), mid: rgb("#2c7853"), tip: rgb("#9ed8a0"), dry: rgb("#48683c"),
    stalk: rgb("#8fae9a"), plume: rgb("#f4faff"), bloom: rgb("#e3f1ff"), petal: rgb("#d6ebff"),
  },
];

const KEYS = Object.keys(PALETTES[0]) as (keyof Palette)[];

function paletteAt(s: number): Palette {
  const span = PALETTES.length - 1;
  const x = Math.min(span, Math.max(0, s * span));
  const i = Math.min(span - 1, Math.floor(x));
  const f = x - i;
  const k = f * f * (3 - 2 * f);
  const a = PALETTES[i];
  const b = PALETTES[i + 1];
  const out = {} as Palette;
  for (const key of KEYS) {
    const va = a[key];
    const vb = b[key];
    if (typeof va === "number" && typeof vb === "number") (out[key] as number) = va + (vb - va) * k;
    else (out[key] as number[]) = (va as number[]).map((v, j) => v + ((vb as number[])[j] - v) * k);
  }
  return out;
}

// ---------------------------------------------------------------- helpers

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// tileable smooth noise in one channel, several octaves
function makeNoise(size: number) {
  const rand = rng(20261220);
  const out = new Float32Array(size * size);
  let amp = 0.5;
  let total = 0;
  for (const period of [4, 8, 16, 32, 64]) {
    const grid = Array.from({ length: period * period }, rand);
    const at = (x: number, y: number) => grid[((y + period) % period) * period + ((x + period) % period)];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const gx = (x / size) * period;
        const gy = (y / size) * period;
        const ix = Math.floor(gx);
        const iy = Math.floor(gy);
        let fx = gx - ix;
        let fy = gy - iy;
        fx = fx * fx * (3 - 2 * fx);
        fy = fy * fy * (3 - 2 * fy);
        const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * fx;
        const bottom = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * fx;
        out[y * size + x] += (top + (bottom - top) * fy) * amp;
      }
    }
    total += amp;
    amp *= 0.55;
  }
  const bytes = new Uint8Array(size * size);
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of out) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  for (let i = 0; i < out.length; i++) bytes[i] = Math.round(((out[i] - lo) / (hi - lo || total)) * 255);
  return bytes;
}

// a program is only asked for here; asking how it went before the browser is done would hold the page up
function link(gl: WebGL2RenderingContext, queue: GlQueue, vs: string, fs: string) {
  const make = (type: number, src: string) => {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    return sh;
  };
  const prog = gl.createProgram()!;
  queue.add(prog, () => {
    gl.attachShader(prog, make(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, make(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
  });
  return prog;
}

function finish(gl: WebGL2RenderingContext, prog: WebGLProgram) {
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? "link");
  const cache = new Map<string, WebGLUniformLocation | null>();
  const u = (name: string) => {
    if (!cache.has(name)) cache.set(name, gl.getUniformLocation(prog, name));
    return cache.get(name) ?? null;
  };
  return { prog, u };
}

type Program = ReturnType<typeof finish>;

// one mesh, many copies: the shape in attribute 0, each copy's data in attributes 1 and 2. from() says which copy
// it starts at, so several meshes can share one buffer of copies
function mesh(gl: WebGL2RenderingContext, shape: Float32Array, dataBuf: WebGLBuffer) {
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, shape, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribDivisor(1, 1);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribDivisor(2, 1);
  const from = (copy: number) => {
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, dataBuf);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, copy * 32);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, copy * 32 + 16);
    gl.bindVertexArray(null);
  };
  from(0);
  return { vao, dataBuf, from, verts: shape.length / 2 };
}

function instanced(gl: WebGL2RenderingContext, shape: Float32Array, data: Float32Array, dynamic = false) {
  const dataBuf = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, dataBuf);
  gl.bufferData(gl.ARRAY_BUFFER, data, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
  return mesh(gl, shape, dataBuf);
}

// ---------------------------------------------------------------- the stage

const CAM_H = 1.0;
const FOV_Y = (40 * Math.PI) / 180;
const PITCH = (-2.6 * Math.PI) / 180;
const NEAR_Z = 1.1;
const FAR_Z = 72;
const WIND_DIR = (() => {
  const x = 0.86;
  const z = -0.3;
  const l = Math.hypot(x, z);
  return [x / l, z / l];
})();

export function runMeadow(canvas: HTMLCanvasElement | OffscreenCanvas, env: StageEnv, events: StageEvents): StageHandle {
  const nothing: StageHandle = { move: () => {}, down: () => {}, leave: () => {}, update: () => {}, dispose: (done) => done?.() };
  const touch = env.coarse;
  // what a machine begins with, before it is known what it can draw: one dot for each CSS pixel on a phone and on a
  // modest computer
  const dprNow = () => Math.min(env.dpr || 1, touch || env.lite ? 1 : 1.5);
  // and what is still worth drawing where there is room for it (see lib/stage-engine.ts); a computer's screen is
  // already drawn as fine as it is, and its edges smoothed
  const finest = () => Math.min(env.dpr || 1, touch ? (env.lite ? 1.5 : 2) : env.lite ? 1.25 : 2, 2600 / winW());
  // (thin blades need their edges smoothed: the meadow does that itself, see FINISH_FS)
  const gl = (canvas as HTMLCanvasElement).getContext("webgl2", {
    antialias: false,
    alpha: false,
    depth: false,
    powerPreference: "high-performance",
  }) as WebGL2RenderingContext | null;
  if (!gl) {
    events.fail("context");
    return nothing;
  }

  let disposed = false;
  let raf = 0;
  canvas.addEventListener("webglcontextlost", () => !disposed && events.lost?.());
  const winW = () => Math.max(env.winW, 1);
  const winH = () => Math.max(env.winH, 1);

  // nothing is built under a hand that scrolls or types, nor, for the theme not on show, while anything moves at all
  // (behind the opening, lib/opening.ts, nobody has a hand on it)
  const unseen = () => !!env.opening && !env.standby;
  const queue = glQueue(gl, () => !unseen() && (!!env.busy || (!!env.standby && !env.calm)), env.room ? 2 : 1, unseen);
  const linking = [
    link(gl, queue, GRASS_VS, GRASS_FS),
    link(gl, queue, BLOSSOM_VS, BLOSSOM_FS),
    link(gl, queue, PLUME_VS, PLUME_FS),
    link(gl, queue, PETAL_VS, PETAL_FS),
    link(gl, queue, SCREEN_VS, SKY_FS),
    link(gl, queue, SCREEN_VS, AIR_FS),
    link(gl, queue, SCREEN_VS, FINISH_FS),
  ];
  let meadow: ReturnType<typeof build> | null = null;
  let judgeFrom = 0;
  const linked = () => {
    if (disposed) return;
    if (unseen()) events.progress?.(queue.share() * 0.9);
    if (linking.some((prog) => !queue.ready(prog)) || !queue.rested()) {
      raf = requestAnimationFrame(linked);
      return;
    }
    try {
      meadow = build();
    } catch (error) {
      if (process.env.NODE_ENV !== "production") console.warn("[meadow]", error);
      events.fail("shader");
    }
  };

  const build = () => {
    const all = linking.map((prog) => finish(gl, prog));
    const [grassP, bloomP, plumeP, petalP, skyP, airP, finishP] = all;

    // noise
    const NOISE = 256;
    const noiseTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, noiseTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, NOISE, NOISE, 0, gl.RED, gl.UNSIGNED_BYTE, makeNoise(NOISE));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);

    // what never changes is told to each program once
    const sun = [0.18, 0.2, -1];
    const sl = Math.hypot(sun[0], sun[1], sun[2]);
    for (const { prog, u } of all) {
      gl.useProgram(prog);
      gl.uniform1i(u("uNoise"), 0);
      gl.uniform1i(u("uAir"), 1);
      gl.uniform1i(u("uPicture"), 2);
      gl.uniform2f(u("uWindDir"), WIND_DIR[0], WIND_DIR[1]);
      gl.uniform1f(u("uFog"), 19);
      gl.uniform3f(u("uSunDir"), sun[0] / sl, sun[1] / sl, sun[2] / sl);
    }

    // the wind over the ground (see AIR_FS); half floats where the browser can draw into them, so the slowest sway
    // has no steps in it
    const AIR_W = 160;
    const AIR_H = 192;
    const fine = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
    const air = { tex: gl.createTexture(), into: gl.createFramebuffer() };
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, air.tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, fine ? gl.RGBA16F : gl.RGBA8, AIR_W, AIR_H);
    for (const at of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, at, gl.LINEAR);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, air.into);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, air.tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // ---- the field
    const rand = rng(7);
    const aspectNow = () => Math.max(0.4, winW() / winH());
    const tanY = Math.tan(FOV_Y / 2);
    // wide enough for the widest screen this field may meet, plus room for the camera to sway
    const tanXMax = tanY * 2.6 + 0.08;
    const patch = (x: number, z: number) => {
      // gentle clumps: taller and shorter patches
      return 0.72 + 0.5 * (0.5 + 0.25 * Math.sin(x * 0.9 + z * 0.4) + 0.25 * Math.sin(x * 0.37 - z * 0.83 + 1.7));
    };
    const area = winW() * winH();
    const small = winW() < 640;
    const BLADES = Math.round((small ? 22000 : 52000) * Math.min(1.35, Math.max(0.75, area / (1280 * 720))));
    const PLUMES = small ? 55 : 115;
    const bladeData = new Float32Array((BLADES + PLUMES) * 8);
    const ROWS = 2048;
    const rowOf = new Uint16Array(BLADES);
    const zAt = (u: number) => NEAR_Z * Math.pow(FAR_Z / NEAR_Z, u);
    for (let i = 0; i < BLADES; i++) {
      const u = rand();
      rowOf[i] = Math.floor(u * ROWS);
      const z = zAt(u);
      const half = z * tanXMax + 0.8;
      const x = (rand() * 2 - 1) * half;
      const o = i * 8;
      bladeData[o] = x;
      bladeData[o + 1] = -z;
      bladeData[o + 2] = (0.28 + Math.pow(rand(), 1.4) * 0.72) * patch(x, z);
      bladeData[o + 3] = 0.0035 + rand() * 0.0045;
      bladeData[o + 4] = rand() * Math.PI * 2;
      bladeData[o + 5] = 0.8 + rand() * 0.45;
      bladeData[o + 6] = rand();
      bladeData[o + 7] = 0;
    }
    const plumeData = new Float32Array(PLUMES * 8);
    for (let i = 0; i < PLUMES; i++) {
      const z = 2.2 * Math.pow(32 / 2.2, Math.pow(rand(), 1.25));
      const half = z * tanY * 2.1 + 0.5;
      const x = (rand() * 2 - 1) * half;
      const h = 0.95 + rand() * 0.55;
      const yaw = rand() * Math.PI * 2;
      const stiff = 1.25 + rand() * 0.4;
      const shade = rand();
      const o = (BLADES + i) * 8;
      bladeData.set([x, -z, h, 0.0065, yaw, stiff, shade, 1], o);
      plumeData.set([x, -z, h, 0.05 + rand() * 0.035, yaw, stiff, shade, 0], i * 8);
    }
    // blade: one strip, two strands of vertices narrowing to the tip. Beyond ten metres a blade is a few dozen
    // pixels tall and its bow shows as well with half the points
    const grass = instanced(gl, new Float32Array([0, -1, 0, 1, 0.25, -1, 0.25, 1, 0.5, -1, 0.5, 1, 0.75, -1, 0.75, 1, 1, -1, 1, 1]), bladeData);
    const farGrass = mesh(gl, new Float32Array([0, -1, 0, 1, 0.5, -1, 0.5, 1, 1, -1, 1, 1]), grass.dataBuf);
    const stalks = mesh(gl, new Float32Array([0, -1, 0, 1, 0.25, -1, 0.25, 1, 0.5, -1, 0.5, 1, 0.75, -1, 0.75, 1, 1, -1, 1, 1]), grass.dataBuf);
    stalks.from(BLADES);
    const farRow = Math.floor((ROWS * Math.log(10 / NEAR_Z)) / Math.log(FAR_Z / NEAR_Z));
    // The field is laid out for the widest window there is, in no order, so that any share of it is an even
    // thinning. What is drawn is planted from it: only the blades this window can see (and those just outside,
    // which lean in), the nearest first, so that the grass hidden behind them is never coloured in.
    const planted = { near: 0, far: 0, aspect: 0, edge: 1 };
    // how far up a blade must reach to be seen over the lower edge of the window
    const reach = Math.tan(FOV_Y / 2 - PITCH) + 0.03;
    const plant = (share: number) => {
      const aspect = aspectNow();
      const edge = Math.min(tanXMax, Math.tan(Math.atan(tanY * aspect) + 0.06));
      const many = Math.round(BLADES * share);
      const seen = (i: number) => {
        const o = i * 8;
        const z = -bladeData[o + 1];
        return Math.abs(bladeData[o]) <= z * edge + 0.8 && bladeData[o + 2] > CAM_H - z * reach;
      };
      const starts = new Uint32Array(ROWS + 1);
      for (let i = 0; i < many; i++) if (seen(i)) starts[rowOf[i] + 1]++;
      for (let row = 0; row < ROWS; row++) starts[row + 1] += starts[row];
      planted.near = starts[farRow];
      planted.far = starts[ROWS] - starts[farRow];
      planted.aspect = aspect;
      planted.edge = edge;
      const sown = new Float32Array(starts[ROWS] * 8);
      for (let i = 0; i < many; i++) {
        if (!seen(i)) continue;
        const to = starts[rowOf[i]]++ * 8;
        for (let k = 0; k < 8; k++) sown[to + k] = bladeData[i * 8 + k];
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, grass.dataBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, sown);
      farGrass.from(planted.near);
    };
    plant(1);

    const BLOOMS = small ? 1200 : 2400;
    const bloomData = new Float32Array(BLOOMS * 8);
    for (let i = 0; i < BLOOMS; i++) {
      const z = 1.3 * Math.pow(24 / 1.3, rand());
      const half = z * tanXMax + 0.4;
      bloomData.set(
        [(rand() * 2 - 1) * half, -z, 0.22 + rand() * 0.5, 0.005 + rand() * 0.006, rand() * 6.28, 0.9 + rand() * 0.3, rand(), 0],
        i * 8,
      );
    }
    const quad = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
    const blooms = instanced(gl, quad, bloomData);
    // a plume head: a strip of eight segments, so it can swell in the middle and taper at both ends
    const plumeStrip: number[] = [];
    for (let i = 0; i <= 8; i++) plumeStrip.push(i / 8, -1, i / 8, 1);
    const plumes = instanced(gl, new Float32Array(plumeStrip), plumeData);

    // ---- petals, moved here on the CPU
    const PETALS = small ? 70 : 130;
    const BURST = 70;
    const petalMax = PETALS + BURST;
    type Petal = { x: number; y: number; z: number; vx: number; vy: number; vz: number; a: number; va: number; f: number; vf: number; size: number; tint: number; life: number; burst: boolean };
    const petals: Petal[] = [];
    const prand = rng(99);
    const spawnPetal = (p: Petal | null, anywhere: boolean): Petal => {
      const z = 1.4 + Math.pow(prand(), 1.6) * 14;
      const half = z * tanY * aspectNow() + 0.6;
      const x = anywhere ? (prand() * 2 - 1) * half : -half - prand() * 0.5;
      const out = p ?? ({} as Petal);
      Object.assign(out, {
        x, y: 0.15 + prand() * 1.6, z: -z,
        vx: 0.3, vy: 0, vz: 0,
        a: prand() * 6.28, va: (prand() - 0.5) * 3, f: prand() * 6.28, vf: 1 + prand() * 3,
        size: 0.015 + prand() * 0.016, tint: prand(), life: 1, burst: false,
      });
      return out;
    };
    for (let i = 0; i < PETALS; i++) petals.push(spawnPetal(null, true));
    const petalData = new Float32Array(petalMax * 8);
    const petalMesh = instanced(gl, quad, petalData, true);

    const screenVao = gl.createVertexArray();

    // ---- camera
    const cam = { x: 0, y: CAM_H, z: 0, yaw: 0, pitch: PITCH };
    const fwd = new Float32Array([0, 0, -1]);
    const right = new Float32Array([1, 0, 0]);
    const up = new Float32Array([0, 1, 0]);
    const viewProj = new Float32Array(16);
    const view = new Float32Array(16);
    const lens = new Float32Array(16);
    const against = (a: Float32Array) => a[0] * cam.x + a[1] * cam.y + a[2] * cam.z;
    const updateCamera = (aspect: number) => {
      const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
      fwd[0] = sy * cp; fwd[1] = sp; fwd[2] = -cy * cp;
      right[0] = cy; right[1] = 0; right[2] = sy;
      up[0] = right[1] * fwd[2] - right[2] * fwd[1];
      up[1] = right[2] * fwd[0] - right[0] * fwd[2];
      up[2] = right[0] * fwd[1] - right[1] * fwd[0];
      // view (column-major)
      for (let c = 0; c < 3; c++) {
        view[c * 4] = right[c]; view[c * 4 + 1] = up[c]; view[c * 4 + 2] = -fwd[c]; view[c * 4 + 3] = 0;
      }
      view[12] = -against(right); view[13] = -against(up); view[14] = against(fwd); view[15] = 1;
      const near = 0.05;
      const far = 200;
      lens[0] = 1 / tanY / aspect;
      lens[5] = 1 / tanY;
      lens[10] = (far + near) / (near - far);
      lens[11] = -1;
      lens[14] = (2 * far * near) / (near - far);
      for (let c = 0; c < 4; c++) {
        for (let r = 0; r < 4; r++) {
          let sum = 0;
          for (let k = 0; k < 4; k++) sum += lens[k * 4 + r] * view[c * 4 + k];
          viewProj[c * 4 + r] = sum;
        }
      }
    };

    // pointer: where it meets the grass, and the trail of wind it leaves
    const trailP = new Float32Array(TRAIL * 4);
    const trailV = new Float32Array(TRAIL * 4);
    let trailNext = 1;
    const pointer = { in: false, sx: 0, sy: 0, x: 0, z: -6, r: 0.6, lastX: 0, lastZ: -6, lastEmit: 0, speed: 0, vsx: 0, vsy: 0, lastT: 0, nx: 0, ny: 0 };
    const ground = (sx: number, sy: number) => {
      const nx = (sx / winW()) * 2 - 1;
      const ny = 1 - (sy / winH()) * 2;
      const tx = tanY * aspectNow();
      const d = [0, 1, 2].map((c) => fwd[c] + nx * tx * right[c] + ny * tanY * up[c]);
      const l = Math.hypot(d[0], d[1], d[2]);
      d[0] /= l; d[1] /= l; d[2] /= l;
      let t = 40;
      if (d[1] < -0.002) t = Math.min(40, (0.5 - cam.y) / d[1]);
      else {
        const flat = Math.hypot(d[0], d[2]) || 1;
        d[0] /= flat; d[2] /= flat;
      }
      return { x: cam.x + d[0] * t, z: cam.z + d[2] * t, dist: Math.max(0.5, t) };
    };
    const emit = (x: number, z: number, r: number, vx: number, vz: number, strength: number) => {
      const i = trailNext;
      trailNext = trailNext >= TRAIL - 1 ? 1 : trailNext + 1;
      trailP.set([x, z, r, 0], i * 4);
      trailV.set([vx, vz, strength, 0], i * 4);
    };

    const move = (sx: number, sy: number) => {
      const now = performance.now();
      const dt = Math.max(1, now - pointer.lastT) / 1000;
      if (pointer.in) {
        const vx = (sx - pointer.sx) / dt;
        const vy = (sy - pointer.sy) / dt;
        pointer.vsx += (vx - pointer.vsx) * 0.5;
        pointer.vsy += (vy - pointer.vsy) * 0.5;
      }
      pointer.sx = sx;
      pointer.sy = sy;
      pointer.lastT = now;
      pointer.in = true;
      pointer.nx = (sx / winW()) * 2 - 1;
      pointer.ny = 1 - (sy / winH()) * 2;
      const g = ground(sx, sy);
      pointer.x = g.x;
      pointer.z = g.z;
      pointer.r = 0.12 * g.dist + 0.12;
      const moved = Math.hypot(g.x - pointer.lastX, g.z - pointer.lastZ);
      const speed = Math.hypot(pointer.vsx, pointer.vsy);
      pointer.speed = Math.max(pointer.speed, Math.min(1.5, speed / 650));
      if (moved > pointer.r * 0.32 || now - pointer.lastEmit > 70) {
        if (moved > 1e-4 && speed > 40) {
          const k = Math.min(1.4, speed / 650);
          emit(g.x, g.z, pointer.r * 1.15, ((g.x - pointer.lastX) / moved) * k, ((g.z - pointer.lastZ) / moved) * k, 1);
        }
        pointer.lastX = g.x;
        pointer.lastZ = g.z;
        pointer.lastEmit = now;
      }
    };
    const burstPetal = (p: Petal, g: { x: number; z: number; dist: number }) => {
      const ang = prand() * Math.PI * 2;
      const sp = (0.6 + prand() * 1.4) * Math.min(2.2, 0.35 + g.dist * 0.12);
      Object.assign(p, {
        x: g.x + Math.cos(ang) * 0.05, y: 0.35 + prand() * 0.45, z: g.z + Math.sin(ang) * 0.05,
        vx: Math.cos(ang) * sp, vy: 0.6 + prand() * 1.3, vz: Math.sin(ang) * sp,
        a: prand() * 6.28, va: (prand() - 0.5) * 9, f: prand() * 6.28, vf: 3 + prand() * 5,
        size: 0.022 + prand() * 0.022, tint: prand() * 0.6, life: 1, burst: true,
      });
    };
    const down = (sx: number, sy: number) => {
      move(sx, sy);
      const g = ground(sx, sy);
      // a gust out from the click, and a puff of petals
      emit(g.x, g.z, pointer.r * 2.2, 0, 0, 1.7);
      let made = 0;
      for (const p of petals) if (p.burst && p.life <= 0 && made < 36) { burstPetal(p, g); made++; }
      while (made < 36 && petals.length < petalMax) {
        const p = spawnPetal(null, true);
        petals.push(p);
        burstPetal(p, g);
        made++;
      }
    };

    // ---- sizing and quality
    let quality = 1;
    let drawShare = 1;
    // drawn here first, then finished onto the canvas
    const picture = { into: gl.createFramebuffer(), tex: gl.createTexture(), depth: gl.createRenderbuffer() };
    const resize = () => {
      const w = Math.max(1, Math.round(winW() * dprNow() * quality));
      const h = Math.max(1, Math.round(winH() * dprNow() * quality));
      if (canvas.width !== w || canvas.height !== h || !drawn) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, picture.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        for (const at of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, at, gl.LINEAR);
        for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
        gl.bindRenderbuffer(gl.RENDERBUFFER, picture.depth);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
        gl.bindFramebuffer(gl.FRAMEBUFFER, picture.into);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, picture.tex, 0);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, picture.depth);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
      if (aspectNow() > planted.aspect || aspectNow() < planted.aspect * 0.8) plant(drawShare);
    };
    let drawn = 0;
    resize();

    // ---- the light, told to the programs only when it turns
    let pal = paletteAt(0);
    let lit = -1;
    const light = (s: number) => {
      if (Math.abs(s - lit) < 2e-4) return;
      lit = s;
      pal = paletteAt(s);
      for (const { prog, u } of all) {
        gl.useProgram(prog);
        const v3 = (name: string, v: number[]) => gl.uniform3f(u(name), v[0], v[1], v[2]);
        v3("uZen", pal.zen); v3("uHor", pal.hor); v3("uMist", pal.mist); v3("uSunCol", pal.sun);
        v3("uFar", pal.far); v3("uNear", pal.near); v3("uBase", pal.base); v3("uMid", pal.mid);
        v3("uTip", pal.tip); v3("uDry", pal.dry); v3("uStalk", pal.stalk); v3("uPlume", pal.plume);
        v3("uBloom", pal.bloom); v3("uPetal", pal.petal);
        gl.uniform1f(u("uSunAmt"), pal.sunAmt);
      }
    };
    const shared = ({ prog, u }: Program, time: number, aspect: number) => {
      gl.useProgram(prog);
      gl.uniform1f(u("uTime"), time);
      gl.uniformMatrix4fv(u("uViewProj"), false, viewProj);
      gl.uniform3f(u("uCam"), cam.x, cam.y, cam.z);
      gl.uniform3fv(u("uRight"), right);
      gl.uniform3fv(u("uUp"), up);
      gl.uniform3fv(u("uFwd"), fwd);
      gl.uniform2f(u("uTan"), tanY * aspect, tanY);
      gl.uniform1f(u("uMapWide"), planted.edge + 0.02);
      gl.uniform1f(u("uPx"), (2 * tanY) / canvas.height);
    };

    // ---- frame
    let last = performance.now();
    // the meadow's own clock: it stands still while the meadow does, so the wind goes on from where it was
    let time = 0;
    let s = 0;
    let gust = 0;
    // on standby the first two frames are drawn (so everything the meadow uses is built), then it waits
    let owed = 2;
    let told = false;
    let gaveUp = false;
    // What a machine that cannot keep up gives up, in this order (lib/pace.ts): sharpness, the page's frosted glass,
    // some of the blades. Only then every other frame.
    const soften = (to: number): Step => {
      let from = 1;
      return {
        less: () => {
          from = quality;
          quality = to;
          resize();
        },
        more: () => {
          quality = from;
          resize();
        },
      };
    };
    const thin = (to: number): Step => {
      let from = 1;
      return {
        less: () => {
          from = drawShare;
          plant((drawShare = to));
        },
        more: () => plant((drawShare = from)),
      };
    };
    const plain: Step = {
      less: () => {
        if (!told) events.slow?.();
        told = true;
      },
    };
    let shownAt = 0;
    let wholeAt = 0;
    const meter = gpuMeter(gl);
    const keep = keepPace(env, [soften(0.85), plain, soften(0.72), thin(0.8), thin(0.6)], () => {
      if (touch && env.lite) {
        // a modest phone: if that is still too much, a picture of itself
        gaveUp = true;
        events.weak?.();
      } else if (quality > 0.55) {
        quality = 0.55;
        resize();
      }
    }, meter, (by, crisp) => {
      if (crisp && dprNow() * quality >= CRISP.enough) return null;
      const to = Math.min(quality * by, (crisp ? Math.min(CRISP.most, finest()) : finest()) / dprNow());
      if (to < quality * 1.12) return null;
      quality = to;
      resize();
      return {
        crisp: to * dprNow() <= CRISP.most + 0.01,
        less: () => {
          // (half of the way back, which is half the dots; the steps after it go below what the machine began with)
          quality = Math.sqrt(to);
          resize();
        },
        more: () => {
          quality = to;
          resize();
        },
      };
    });
    const paused = () => gaveUp || env.hidden || (!!env.standby && owed <= 0);
    const frame = (now: number) => {
      if (paused()) {
        raf = 0;
        return;
      }
      raf = requestAnimationFrame(frame);
      keep.offer(now);
      if (drawn > 2 && !keep.due(now, last)) return;
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      if (shownAt && drawn > shownAt + 18 && !env.standby && !env.busy && !env.opening && now > judgeFrom) keep.judge(now);
      if (gaveUp) return;
      time += dt;

      // scroll turns the light
      s += (Math.min(1, Math.max(0, env.scroll)) - s) * (1 - Math.exp(-dt * 3));
      light(s);

      // the camera leans gently toward the pointer
      const k = 1 - Math.exp(-dt * 2);
      cam.yaw += ((pointer.in ? pointer.nx * 0.035 : 0) + Math.sin(time * 0.05) * 0.01 - cam.yaw) * k;
      cam.pitch += (PITCH + (pointer.in ? pointer.ny * 0.012 : 0) - cam.pitch) * k;
      const aspect = aspectNow();
      updateCamera(aspect);

      // the pointer's trail ages; the resting pointer parts the grass a little
      for (let i = 1; i < TRAIL; i++) {
        trailP[i * 4 + 3] += dt;
        if (trailP[i * 4 + 3] > 3.2) trailV[i * 4 + 2] = 0;
      }
      trailP[0] = pointer.x; trailP[1] = pointer.z; trailP[2] = pointer.r * 0.8; trailP[3] = 0;
      trailV[0] = 0; trailV[1] = 0; trailV[2] = pointer.in ? 0.28 : 0; trailV[3] = 0;
      pointer.speed *= Math.exp(-dt * 2.2);
      pointer.vsx *= Math.exp(-dt * 5);
      pointer.vsy *= Math.exp(-dt * 5);
      gust += (Math.min(1, pointer.speed) - gust) * (1 - Math.exp(-dt * 1.5));

      // petals
      const wind = 0.35 + gust * 0.9;
      const pvx = pointer.vsx / 650;
      const pvy = pointer.vsy / 650;
      const blown = pointer.in && Math.abs(pvx) + Math.abs(pvy) > 1e-3;
      let n = 0;
      for (const p of petals) {
        if (p.burst && p.life <= 0) continue;
        const turb = Math.sin(time * 0.9 + p.f) * 0.25;
        const tx = WIND_DIR[0] * wind + turb * 0.3;
        const tz = WIND_DIR[1] * wind;
        const ty = Math.sin(time * 1.3 + p.a) * 0.12 - 0.04;
        const drag = p.burst ? 1.6 : 1.1;
        p.vx += (tx - p.vx) * drag * dt;
        p.vz += (tz - p.vz) * drag * dt;
        p.vy += (ty - p.vy) * drag * dt - (p.burst ? 0.5 * dt : 0);
        // the pointer blows the petals it passes
        if (blown) {
          const m = viewProj;
          const cw = m[3] * p.x + m[7] * p.y + m[11] * p.z + m[15];
          if (cw > 0.01) {
            const px = (((m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12]) / cw) * 0.5 + 0.5) * winW();
            const py = (0.5 - ((m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13]) / cw) * 0.5) * winH();
            const d = Math.hypot(px - pointer.sx, py - pointer.sy);
            if (d < 150) {
              const f = (1 - d / 150) * 5 * dt * Math.min(3, -p.z * 0.25 + 0.4);
              p.vx += (pvx * right[0] - pvy * up[0] * 0.3) * f;
              p.vz += pvx * right[2] * f;
              p.vy += -pvy * f * 0.6;
              p.va += pvx * f * 4;
            }
          }
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.a += p.va * dt;
        p.f += p.vf * dt;
        p.va *= Math.exp(-dt * 0.6);
        if (p.burst) {
          p.life -= dt / 5.5;
          if (p.y < 0.05) p.life = Math.min(p.life, 0.1);
        } else {
          const half = -p.z * tanY * aspect + 1.2;
          if (p.y < 0.03 || Math.abs(p.x) > half || p.z > -0.9 || p.z < -18) spawnPetal(p, false);
        }
        const o = n * 8;
        petalData[o] = p.x; petalData[o + 1] = p.y; petalData[o + 2] = p.z; petalData[o + 3] = p.size;
        petalData[o + 4] = p.a; petalData[o + 5] = p.f; petalData[o + 6] = p.tint;
        petalData[o + 7] = Math.max(0, p.burst ? Math.min(1, p.life * 4) : Math.min(1, (p.y - 0.03) * 6));
        n++;
      }

      flying = n;
      meter.begin(!shownAt);
      paint();
      meter.end();
      if (env.standby && shownAt) owed--;
      if (++drawn >= 2 && !shownAt) {
        // it is shown once it is known what this machine can draw evenly, or after a while in any case
        if (drawn === 2) wholeAt = now;
        meter.weigh(paint);
        keep.settle(now);
        if (keep.settled() || now - wholeAt > (env.opening ? 2500 : 1200)) {
          shownAt = drawn;
          if (!gaveUp) events.ready();
        }
      }
      if (process.env.NODE_ENV !== "production") {
        (globalThis as unknown as { __stage?: unknown }).__stage = { name: "meadow", blades: BLADES, petals: petals.length, quality, drawShare, ...keep.state(), s };
      }
    };
    // one frame, as everything stands now
    let flying = 0;
    const paint = () => {
      const aspect = aspectNow();
      // ---- the wind
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, air.into);
      gl.viewport(0, 0, AIR_W, AIR_H);
      shared(airP, time, aspect);
      gl.uniform4fv(airP.u("uTrailP"), trailP);
      gl.uniform4fv(airP.u("uTrailV"), trailV);
      gl.uniform1f(airP.u("uGust"), gust);
      gl.bindVertexArray(screenVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.viewport(0, 0, canvas.width, canvas.height);

      // ---- draw: the grass first, nearest first, then the sky wherever none of it stands, then what is see-through
      gl.bindFramebuffer(gl.FRAMEBUFFER, picture.into);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(true);
      gl.clearColor(pal.mist[0], pal.mist[1], pal.mist[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      shared(grassP, time, aspect);
      gl.bindVertexArray(grass.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, grass.verts, planted.near);
      gl.bindVertexArray(farGrass.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, farGrass.verts, planted.far);
      gl.bindVertexArray(stalks.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, stalks.verts, PLUMES);

      shared(bloomP, time, aspect);
      gl.bindVertexArray(blooms.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.round(BLOOMS * drawShare));

      shared(skyP, time, aspect);
      gl.bindVertexArray(screenVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      shared(plumeP, time, aspect);
      gl.bindVertexArray(plumes.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, plumes.verts, PLUMES);

      shared(petalP, time, aspect);
      gl.bindVertexArray(petalMesh.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, petalMesh.dataBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, petalData, 0, flying * 8);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, flying);

      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.bindVertexArray(screenVao);
      gl.disable(gl.BLEND);
      gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      shared(finishP, time, aspect);
      gl.uniform2f(finishP.u("uDot"), 1 / canvas.width, 1 / canvas.height);
      // a dot that covers several of the screen's is softened by it (see lib/stage-engine.ts)
      gl.uniform1f(finishP.u("uCrisp"), Math.min(0.14, Math.max(0, 0.36 - (0.4 * canvas.width) / winW() / (env.dpr || 1))));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
    };

    const wake = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      if (paused() || disposed) return;
      last = performance.now();
      keep.pause();
      raf = requestAnimationFrame(frame);
    };
    wake();
    return {
      move,
      down,
      leave: () => {
        pointer.in = false;
      },
      // resizing clears the canvas: a meadow on standby draws once more, so it never comes up blank
      sized: () => {
        resize();
        if (env.standby) owed = Math.max(owed, 1);
        wake();
      },
      wake,
    };
  };

  linked();

  return {
    move: (x, y) => meadow?.move(x, y),
    down: (x, y) => meadow?.down(x, y),
    leave: () => meadow?.leave(),
    update: (next) => {
      const sized = (["winW", "winH", "dpr", "lite"] as const).some((key) => next[key] !== undefined && next[key] !== env[key]);
      const vis = (["hidden", "standby"] as const).some((key) => next[key] !== undefined && next[key] !== env[key]);
      if (env.opening && next.opening === false) judgeFrom = performance.now() + 1000;
      Object.assign(env, next);
      if (sized) meadow?.sized();
      else if (vis) meadow?.wake();
    },
    dispose: (done) => {
      disposed = true;
      cancelAnimationFrame(raf);
      queue.retire(done);
    },
  };
}
