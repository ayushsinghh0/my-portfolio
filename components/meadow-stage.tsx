"use client";

import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { Starfield } from "@/components/starfield";
import { useMounted } from "@/components/ui/use-mounted";
import { AmbientSound } from "@/lib/ambient-sound";
import { glQueue, type GlQueue } from "@/lib/gl-queue";
import { sceneReady } from "@/lib/stage-host";
import { hasRoom, lowerTier } from "@/lib/tier";
import { whenQuiet } from "@/lib/when-quiet";

/*
  The About page in light mode: a meadow of tall grass, feathery plumes and small blossoms under a hazy sky,
  with mountains fading into mist. The wind follows the pointer: blades bow away from where it passes and
  spring back, petals blow along with it, and a click sends a gust and a puff of petals. Scrolling the page
  turns the light from rose to gold to lilac. Everything is drawn here, by code; dark mode keeps the usual scene.
*/

export function MeadowBackdrop() {
  const mounted = useMounted();
  const { resolvedTheme } = useTheme();
  if (mounted && resolvedTheme === "light") return <MeadowStage />;
  return <Starfield />;
}

// ---------------------------------------------------------------- shaders

const TRAIL = 13;

const WIND = /* glsl */ `
uniform float uTime;
uniform sampler2D uNoise;
uniform vec4 uTrailP[${TRAIL}];   // x, z, radius, age
uniform vec4 uTrailV[${TRAIL}];   // direction x speed (x, z), strength, -
uniform vec2 uWindDir;
uniform float uGust;
uniform vec4 uTrailBox;          // where the pointer wind can reach: min x, min z, max x, max z

// the field's own breeze: broad gusts rolling across it, and a small tremble per blade
vec2 sway(vec2 p, float stiff) {
  float g = texture(uNoise, p * 0.028 - uWindDir * uTime * 0.045).r;
  float g2 = texture(uNoise, p * 0.11 + vec2(0.37, 0.71) - uWindDir * uTime * 0.15).r;
  float roll = 0.5 + 0.5 * sin(dot(p, uWindDir) * 0.75 - uTime * 1.25 + g * 3.0);
  float s = 0.05 + 0.3 * g * g + 0.1 * g2 + 0.12 * roll * g + uGust * 0.3 * g;
  float flutter = sin(uTime * (2.6 + stiff * 1.4) + p.x * 13.0 + p.y * 7.0) * 0.035;
  vec2 side = vec2(-uWindDir.y, uWindDir.x);
  return (uWindDir * s + side * flutter) * stiff;
}

// the pointer's wind: every recent stroke of the pointer pushes the blades along it and out from it,
// and each push dies away with a little springy wobble
vec2 pushed(vec2 p, float stiff) {
  vec2 acc = vec2(0.0);
  if (p.x < uTrailBox.x || p.y < uTrailBox.y || p.x > uTrailBox.z || p.y > uTrailBox.w) return acc;
  for (int i = 0; i < ${TRAIL}; i++) {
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

vec2 bendAt(vec2 p, float stiff, float lean, float yaw) {
  vec2 b = vec2(cos(yaw), sin(yaw)) * lean + sway(p, stiff) + pushed(p, stiff);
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
${WIND}
out float vT;
out float vShade;
out float vKind;
out float vDist;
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
  float w = aBlade.w * pow(1.0 - t, 0.85) * max(1.0, dist / 8.0);
  p.xz += across * w * aVert.y;
  vT = t;
  vShade = aLook.z;
  vKind = aLook.w;
  vDist = dist;
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

const GRASS_FS = /* glsl */ `#version 300 es
precision highp float;
in float vT;
in float vShade;
in float vKind;
in float vDist;
uniform vec3 uBase;
uniform vec3 uMid;
uniform vec3 uTip;
uniform vec3 uDry;
uniform vec3 uStalk;
uniform vec3 uSunCol;
uniform float uSunAmt;
${FOG}
out vec4 outColor;
void main() {
  float t = vT;
  vec3 c = mix(uBase, uMid, smoothstep(0.0, 0.55, t));
  c = mix(c, uTip, smoothstep(0.42, 1.0, t));
  // a share of the strands are darker and drier, which gives the field its depth
  float dry = step(0.7, fract(vShade * 3.17));
  c = mix(c, uDry * (0.75 + 0.45 * t), dry * 0.75);
  c *= 0.84 + 0.32 * fract(vShade * 13.7);
  float pale = step(0.88, fract(vShade * 5.31));
  c = mix(c, uTip * 1.06, pale * 0.55 * smoothstep(0.15, 1.0, t));
  if (vKind > 0.5) c = mix(uStalk * 0.7, uStalk, t);
  // light coming through the tips
  c += uSunCol * pow(t, 3.0) * uSunAmt * 0.22;
  // blades shade each other near the ground
  c *= 0.5 + 0.5 * smoothstep(0.0, 0.4, t);
  outColor = vec4(fogged(c, vDist, 1.0 - t), 1.0);
}`;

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
  gl_Position = vec4(P[gl_VertexID], 0.0, 1.0);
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
  if (e < 0.0) col = mix(col, uMist, 0.85);
  outColor = vec4(col, 1.0);
}`;

const MIST_FS = SKY_HEAD + /* glsl */ `
void main() {
  vec3 rd = rayDir();
  float e = rd.y;
  float az = atan(rd.x, -rd.z);
  // drifting banks of mist over the far field
  float w1 = texture(uNoise, vec2(az * 0.9 + uTime * 0.004, e * 5.0 + 0.3)).r;
  float w2 = texture(uNoise, vec2(az * 2.6 - uTime * 0.007, e * 14.0 + 0.7)).r;
  float wisp = smoothstep(0.3, 0.85, w1 * 0.65 + w2 * 0.45);
  float band = exp(-pow((e + 0.012) / 0.05, 2.0));
  // thinner veils over the near grass
  float low = smoothstep(-0.03, -0.12, e) * smoothstep(-0.5, -0.2, e);
  float w3 = texture(uNoise, vec2(az * 1.4 + uTime * 0.01, e * 3.0 + uTime * 0.004)).r;
  float a = band * (0.35 + 0.6 * wisp) * 0.85 + low * smoothstep(0.5, 0.9, w3) * 0.22;
  vec3 c = mix(uMist, uSunCol, 0.15 * uSunAmt);
  outColor = vec4(c * a, a);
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

// a computer found too slow for sixty meadows a second draws an even thirty from then on, on every visit to the page
let halved = false;

/** standby: kept ready for the light theme while the dark one is on show; it draws its first frames, then
 *  waits (the stylesheet hides it) until the theme is switched to it */
export function MeadowStage({ standby = false }: { standby?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const soundRef = useRef<AmbientSound | null>(null);
  const [soundOn, setSoundOn] = useState(false);
  const [failed, setFailed] = useState(false);
  const standbyRef = useRef(standby);
  const wakeRef = useRef<(() => void) | null>(null);
  const wantedRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    standbyRef.current = standby;
    wakeRef.current?.();
    wantedRef.current?.();
    // a meadow sent back to standby falls silent
    if (standby && soundRef.current?.playing) {
      soundRef.current.stop();
      setSoundOn(false);
    }
  }, [standby]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // touch screens are dense: one drawn pixel per CSS pixel is plenty there, and 30 frames a second leaves the
    // graphics chip room for scrolling and tapping
    const touch = window.matchMedia("(pointer: coarse)").matches;
    const html = document.documentElement;
    // a very modest machine keeps the still of the meadow (the stylesheet shows it)
    if (html.hasAttribute("data-still")) {
      setFailed(true);
      sceneReady(standbyRef.current);
      return;
    }
    // on a touch screen, as tall as the screen gets whatever the address bar is doing (100lvh, in the stylesheet)
    const tall = () => (touch ? canvas.clientHeight || window.innerHeight : window.innerHeight);
    let stop: (() => void) | undefined;
    let waiting = 0;
    let gone = false;
    let retire: (() => void) | undefined;
    const begin = () => {
      if (gone) return;
      if (html.hasAttribute("data-still")) {
        setFailed(true);
        return;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, touch ? 1 : 1.5);
      // Thin blades need their edges smoothed, on all but the densest screens. A phone's chip does that for next to
      // nothing, so there the browser may do it. On a laptop's it was two thirds of the cost of a frame: there the
      // meadow does it itself, with half the samples (see soft).
      const smooth = dpr < 1.4;
      const gl = canvas.getContext("webgl2", {
        antialias: smooth && touch,
        alpha: false,
        depth: true,
        powerPreference: "high-performance",
      });
      if (!gl) {
        setFailed(true);
        sceneReady(standbyRef.current);
        return;
      }

      const queue = glQueue(gl, undefined, hasRoom() ? 2 : 1);
      // only once the canvas is off the page: in development React may set the same one up twice
      retire = () => setTimeout(() => !canvas.isConnected && queue.retire());
      const linking = [
        link(gl, queue, GRASS_VS, GRASS_FS),
        link(gl, queue, BLOSSOM_VS, BLOSSOM_FS),
        link(gl, queue, PLUME_VS, PLUME_FS),
        link(gl, queue, PETAL_VS, PETAL_FS),
        link(gl, queue, SCREEN_VS, SKY_FS),
        link(gl, queue, SCREEN_VS, MIST_FS),
      ];
      const linked = () => {
        if (gone) return;
        if (linking.some((prog) => !queue.ready(prog)) || !queue.rested()) {
          waiting = requestAnimationFrame(linked);
          return;
        }
        stop = build(gl, linking, dpr, smooth && !touch);
      };
      linked();
    };
    const build = (gl: WebGL2RenderingContext, linking: WebGLProgram[], dpr: number, smooth: boolean) => {
      let grassP: Program, bloomP: Program, plumeP: Program, petalP: Program, skyP: Program, mistP: Program;
      try {
        [grassP, bloomP, plumeP, petalP, skyP, mistP] = linking.map((prog) => finish(gl, prog));
      } catch (error) {
        console.error(error);
        setFailed(true);
        sceneReady(standbyRef.current);
        return;
      }

      // noise
      const NOISE = 256;
      const noiseTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, noiseTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, NOISE, NOISE, 0, gl.RED, gl.UNSIGNED_BYTE, makeNoise(NOISE));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);

      // ---- the field
      const rand = rng(7);
      const aspectNow = () => Math.max(0.4, window.innerWidth / Math.max(1, tall()));
      const tanY = Math.tan(FOV_Y / 2);
      // wide enough for the widest screen this field may meet, plus room for the camera to sway
      const tanXMax = tanY * 2.6 + 0.08;
      const patch = (x: number, z: number) => {
        // gentle clumps: taller and shorter patches
        return 0.72 + 0.5 * (0.5 + 0.25 * Math.sin(x * 0.9 + z * 0.4) + 0.25 * Math.sin(x * 0.37 - z * 0.83 + 1.7));
      };
      const area = window.innerWidth * tall();
      const small = window.innerWidth < 640;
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
      const grass = instanced(gl, new Float32Array([0, -1, 0, 1, 0.25, -1, 0.25, 1, 0.5, -1, 0.5, 1, 0.75, -1, 0.75, 1, 1, 0]), bladeData);
      const farGrass = mesh(gl, new Float32Array([0, -1, 0, 1, 0.5, -1, 0.5, 1, 1, 0]), grass.dataBuf);
      const stalks = mesh(gl, new Float32Array([0, -1, 0, 1, 0.25, -1, 0.25, 1, 0.5, -1, 0.5, 1, 0.75, -1, 0.75, 1, 1, 0]), grass.dataBuf);
      stalks.from(BLADES);
      const farRow = Math.floor((ROWS * Math.log(10 / NEAR_Z)) / Math.log(FAR_Z / NEAR_Z));
      // The field is laid out for the widest window there is, in no order, so that any share of it is an even
      // thinning. What is drawn is planted from it: only the blades this window can see (and those just outside,
      // which lean in), the nearest first, so that the grass hidden behind them is never coloured in.
      const planted = { near: 0, far: 0, aspect: 0 };
      const plant = (share: number) => {
        const aspect = aspectNow();
        const edge = Math.min(tanXMax, Math.tan(Math.atan(tanY * aspect) + 0.06));
        const many = Math.round(BLADES * share);
        const seen = (i: number) => Math.abs(bladeData[i * 8]) <= -bladeData[i * 8 + 1] * edge + 0.8;
        const starts = new Uint32Array(ROWS + 1);
        for (let i = 0; i < many; i++) if (seen(i)) starts[rowOf[i] + 1]++;
        for (let row = 0; row < ROWS; row++) starts[row + 1] += starts[row];
        planted.near = starts[farRow];
        planted.far = starts[ROWS] - starts[farRow];
        planted.aspect = aspect;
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
      const basis = { fwd: [0, 0, -1], right: [1, 0, 0], up: [0, 1, 0] };
      const viewProj = new Float32Array(16);
      const updateCamera = (aspect: number) => {
        const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
        const f = [sy * cp, sp, -cy * cp];
        const r = [cy, 0, sy];
        const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
        basis.fwd = f;
        basis.right = r;
        basis.up = u;
        const e = [cam.x, cam.y, cam.z];
        const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        // view (column-major)
        const v = [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, e), -dot(u, e), dot(f, e), 1];
        const near = 0.05;
        const far = 200;
        const fy = 1 / tanY;
        const p = [fy / aspect, 0, 0, 0, 0, fy, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
        for (let c = 0; c < 4; c++) {
          for (let rr = 0; rr < 4; rr++) {
            let s = 0;
            for (let k = 0; k < 4; k++) s += p[k * 4 + rr] * v[c * 4 + k];
            viewProj[c * 4 + rr] = s;
          }
        }
      };
      const project = (x: number, y: number, z: number) => {
        const m = viewProj;
        const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
        const cyy = m[1] * x + m[5] * y + m[9] * z + m[13];
        const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
        if (cw <= 0.01) return null;
        return [((cx / cw) * 0.5 + 0.5) * window.innerWidth, (0.5 - (cyy / cw) * 0.5) * tall()];
      };

      // pointer: where it meets the grass, and the trail of wind it leaves
      const trailP = new Float32Array(TRAIL * 4);
      const trailV = new Float32Array(TRAIL * 4);
      const trailBox = new Float32Array([1e9, 1e9, -1e9, -1e9]);
      let trailNext = 1;
      const pointer = { in: false, sx: 0, sy: 0, x: 0, z: -6, r: 0.6, lastX: 0, lastZ: -6, lastEmit: 0, speed: 0, vsx: 0, vsy: 0, lastT: 0, nx: 0, ny: 0 };
      const ground = (sx: number, sy: number) => {
        const nx = (sx / window.innerWidth) * 2 - 1;
        const ny = 1 - (sy / tall()) * 2;
        const tx = tanY * aspectNow();
        const f = basis.fwd, r = basis.right, u = basis.up;
        const d = [f[0] + nx * tx * r[0] + ny * tanY * u[0], f[1] + nx * tx * r[1] + ny * tanY * u[1], f[2] + nx * tx * r[2] + ny * tanY * u[2]];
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

      const onPointer = (sx: number, sy: number) => {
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
        pointer.nx = (sx / window.innerWidth) * 2 - 1;
        pointer.ny = 1 - (sy / tall()) * 2;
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
      const onMove = (e: PointerEvent) => onPointer(e.clientX, e.clientY);
      const onTouch = (e: TouchEvent) => {
        const t = e.touches[0];
        if (t) onPointer(t.clientX, t.clientY);
      };
      const onDown = (e: PointerEvent) => {
        const target = e.target as Element | null;
        if (target?.closest?.('a, button, input, textarea, select, label, [role="button"]')) return;
        onPointer(e.clientX, e.clientY);
        const g = ground(e.clientX, e.clientY);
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
        soundRef.current?.chime(e.clientX / Math.max(1, window.innerWidth), 0.8);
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
      const onLeave = () => (pointer.in = false);

      // ---- sizing and quality
      let quality = 1;
      let drawShare = 1;
      const resize = () => {
        const w = window.innerWidth;
        const h = tall();
        const scale = dpr * quality;
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        gl.viewport(0, 0, canvas.width, canvas.height);
        if (soft) {
          for (const [buffer, format] of [[soft.color, gl.RGB8], [soft.depth, gl.DEPTH_COMPONENT24]] as const) {
            gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
            gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 2, format, canvas.width, canvas.height);
          }
        }
        if (aspectNow() > planted.aspect || aspectNow() < planted.aspect * 0.8) plant(drawShare);
      };
      // drawn here first, two samples to a pixel, then onto the canvas
      let soft = smooth ? { frame: gl.createFramebuffer(), color: gl.createRenderbuffer(), depth: gl.createRenderbuffer() } : null;
      resize();
      if (soft) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, soft.frame);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, soft.color);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, soft.depth);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) soft = null;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }

      // ---- frame
      let raf = 0;
      let last = performance.now();
      const start = last;
      let slow = 0;
      let s = 0;
      let gust = 0;
      let lastMood = -1;
      const setPalette = (prog: Program, pal: Palette) => {
        const v3 = (name: string, v: number[]) => gl.uniform3f(prog.u(name), v[0], v[1], v[2]);
        v3("uZen", pal.zen); v3("uHor", pal.hor); v3("uMist", pal.mist); v3("uSunCol", pal.sun);
        v3("uFar", pal.far); v3("uNear", pal.near); v3("uBase", pal.base); v3("uMid", pal.mid);
        v3("uTip", pal.tip); v3("uDry", pal.dry); v3("uStalk", pal.stalk); v3("uPlume", pal.plume);
        v3("uBloom", pal.bloom); v3("uPetal", pal.petal);
        gl.uniform1f(prog.u("uSunAmt"), pal.sunAmt);
      };
      const shared = (prog: Program, time: number, pal: Palette) => {
        gl.useProgram(prog.prog);
        gl.uniform1f(prog.u("uTime"), time);
        gl.uniform1i(prog.u("uNoise"), 0);
        gl.uniformMatrix4fv(prog.u("uViewProj"), false, viewProj);
        gl.uniform3f(prog.u("uCam"), cam.x, cam.y, cam.z);
        gl.uniform3f(prog.u("uRight"), basis.right[0], basis.right[1], basis.right[2]);
        gl.uniform3f(prog.u("uUp"), basis.up[0], basis.up[1], basis.up[2]);
        gl.uniform3f(prog.u("uFwd"), basis.fwd[0], basis.fwd[1], basis.fwd[2]);
        gl.uniform2f(prog.u("uTan"), tanY * aspectNow(), tanY);
        gl.uniform4fv(prog.u("uTrailP"), trailP);
        gl.uniform4fv(prog.u("uTrailV"), trailV);
        gl.uniform2f(prog.u("uWindDir"), WIND_DIR[0], WIND_DIR[1]);
        gl.uniform1f(prog.u("uGust"), gust);
        gl.uniform1f(prog.u("uFog"), 19);
        gl.uniform4fv(prog.u("uTrailBox"), trailBox);
        const sun = [0.18, 0.2, -1];
        const sl = Math.hypot(sun[0], sun[1], sun[2]);
        gl.uniform3f(prog.u("uSunDir"), sun[0] / sl, sun[1] / sl, sun[2] / sl);
        setPalette(prog, pal);
      };

      // on standby the first two frames are drawn (so everything the meadow uses is built), then it waits
      let owed = 2;
      let drawn = 0;
      let scrolled = -1e4;
      const onScroll = () => {
        scrolled = performance.now();
      };
      const frame = (now: number) => {
        if (standbyRef.current && owed <= 0) {
          raf = 0;
          return;
        }
        raf = requestAnimationFrame(frame);
        // phones and modest machines (see machineScript in app/layout.tsx) draw about 30 times a second
        const capped = touch || halved || html.hasAttribute("data-lite");
        if (capped && now - last < 29) return;
        // a modest phone rests it while the page moves under a finger
        if (touch && drawn > 2 && now - scrolled < 200 && html.hasAttribute("data-lite")) {
          last = now;
          return;
        }
        const dt = Math.min((now - last) / 1000, 0.05);
        if (standbyRef.current) slow = 0;
        else if (now - last > (capped ? 50 : 30)) slow += 1;
        else slow = Math.max(0, slow - 0.2);
        last = now;
        if (slow > 40 && touch && html.hasAttribute("data-lite")) {
          // a modest phone: thinner and softer at once, and if that is still too much, a picture of itself
          slow = 0;
          if (drawShare > 0.6) {
            drawShare = 0.6;
            quality = 0.75;
            plant(drawShare);
            resize();
          } else {
            cancelAnimationFrame(raf);
            raf = 0;
            lowerTier("low");
            setFailed(true);
            canvas.parentElement?.removeAttribute("data-ready");
            return;
          }
        } else if (slow > 12 && !capped) {
          // the page waits for its meadow: at every other frame it has room to move smoothly, and no blade is lost
          slow = 0;
          halved = true;
        } else if (slow > 40) {
          slow = 0;
          if (drawShare > 0.55) {
            drawShare -= 0.2;
            plant(drawShare);
          } else if (quality > 0.6) {
            quality -= 0.15;
            resize();
          }
        }
        const time = (now - start) / 1000;

        // scroll turns the light
        const span = Math.max(1, document.documentElement.scrollHeight - tall());
        s += (Math.min(1, Math.max(0, window.scrollY / span)) - s) * (1 - Math.exp(-dt * 3));
        const pal = paletteAt(s);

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
        trailP.set([pointer.x, pointer.z, pointer.r * 0.8, 0], 0);
        trailV.set([0, 0, pointer.in ? 0.28 : 0, 0], 0);
        trailBox.set([1e9, 1e9, -1e9, -1e9]);
        for (let i = 0; i < TRAIL; i++) {
          if (trailV[i * 4 + 2] <= 0.001) continue;
          const reach = trailP[i * 4 + 2] * 2.6;
          trailBox[0] = Math.min(trailBox[0], trailP[i * 4] - reach);
          trailBox[1] = Math.min(trailBox[1], trailP[i * 4 + 1] - reach);
          trailBox[2] = Math.max(trailBox[2], trailP[i * 4] + reach);
          trailBox[3] = Math.max(trailBox[3], trailP[i * 4 + 1] + reach);
        }
        pointer.speed *= Math.exp(-dt * 2.2);
        pointer.vsx *= Math.exp(-dt * 5);
        pointer.vsy *= Math.exp(-dt * 5);
        gust += (Math.min(1, pointer.speed) - gust) * (1 - Math.exp(-dt * 1.5));

        // petals
        const wind = 0.35 + gust * 0.9;
        const pvx = pointer.vsx / 650;
        const pvy = pointer.vsy / 650;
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
          if (pointer.in && (pvx !== 0 || pvy !== 0)) {
            const sp = project(p.x, p.y, p.z);
            if (sp) {
              const d = Math.hypot(sp[0] - pointer.sx, sp[1] - pointer.sy);
              if (d < 150) {
                const f = (1 - d / 150) * 5 * dt * Math.min(3, -p.z * 0.25 + 0.4);
                p.vx += (pvx * basis.right[0] - pvy * basis.up[0] * 0.3) * f;
                p.vz += (pvx * basis.right[2]) * f;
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
          const fade = p.burst ? Math.min(1, p.life * 4) : Math.min(1, (p.y - 0.03) * 6);
          petalData.set([p.x, p.y, p.z, p.size, p.a, p.f, p.tint, Math.max(0, fade)], n * 8);
          n++;
        }

        // sound follows the light and the wind
        const sound = soundRef.current;
        if (sound) {
          const mood = Math.round(s * 2);
          if (mood !== lastMood) {
            lastMood = mood;
            sound.setMood(mood, false);
          }
          sound.setBreeze(gust);
        }

        // ---- draw
        if (soft) gl.bindFramebuffer(gl.FRAMEBUFFER, soft.frame);
        gl.clearColor(pal.mist[0], pal.mist[1], pal.mist[2], 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, noiseTex);

        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        shared(skyP, time, pal);
        gl.bindVertexArray(screenVao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(true);
        shared(grassP, time, pal);
        gl.bindVertexArray(grass.vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, grass.verts, planted.near);
        gl.bindVertexArray(farGrass.vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, farGrass.verts, planted.far);
        gl.bindVertexArray(stalks.vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, stalks.verts, PLUMES);

        shared(bloomP, time, pal);
        gl.bindVertexArray(blooms.vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.round(BLOOMS * drawShare));

        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        shared(plumeP, time, pal);
        gl.bindVertexArray(plumes.vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, plumes.verts, PLUMES);

        shared(petalP, time, pal);
        gl.bindVertexArray(petalMesh.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, petalMesh.dataBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, petalData, 0, n * 8);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);

        gl.disable(gl.DEPTH_TEST);
        shared(mistP, time, pal);
        gl.bindVertexArray(screenVao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.depthMask(true);
        gl.bindVertexArray(null);
        if (soft) {
          const { width: w, height: h } = canvas;
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, soft.frame);
          gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
          gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
          gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          // a browser that will not copy it over gets the meadow drawn straight onto the canvas
          if (!drawn && gl.getError() !== gl.NO_ERROR) {
            soft = null;
            return;
          }
        }
        if (standbyRef.current) owed--;
        if (++drawn === 2) {
          canvas.parentElement?.setAttribute("data-ready", "");
          sceneReady(standbyRef.current);
        }
      };

      const onVisibility = () => {
        cancelAnimationFrame(raf);
        raf = 0;
        if (!document.hidden && !(standbyRef.current && owed <= 0)) {
          last = performance.now();
          raf = requestAnimationFrame(frame);
        }
      };
      wakeRef.current = onVisibility;
      // resizing clears the canvas: a meadow on standby draws once more, so it never comes up blank
      const onResize = () => {
        if (touch && canvas.width === Math.max(1, Math.round(window.innerWidth * dpr * quality)) && canvas.height === Math.max(1, Math.round(tall() * dpr * quality))) return;
        resize();
        if (standbyRef.current) {
          owed = Math.max(owed, 1);
          onVisibility();
        }
      };
      window.addEventListener("pointermove", onMove, { passive: true });
      window.addEventListener("pointerdown", onDown, { passive: true });
      window.addEventListener("touchmove", onTouch, { passive: true });
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("blur", onLeave);
      document.documentElement.addEventListener("pointerleave", onLeave);
      window.addEventListener("resize", onResize);
      document.addEventListener("visibilitychange", onVisibility);
      raf = requestAnimationFrame(frame);
      if (process.env.NODE_ENV !== "production") {
        (window as unknown as { __meadow?: () => object }).__meadow = () => ({ blades: BLADES, plumes: PLUMES, petals: petals.length, quality, drawShare, s });
      }

      return () => {
        cancelAnimationFrame(raf);
        wakeRef.current = null;
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerdown", onDown);
        window.removeEventListener("touchmove", onTouch);
        window.removeEventListener("scroll", onScroll);
        window.removeEventListener("blur", onLeave);
        document.documentElement.removeEventListener("pointerleave", onLeave);
        window.removeEventListener("resize", onResize);
        document.removeEventListener("visibilitychange", onVisibility);
      };
    };
    // where a still of it is showing, the meadow waits until the page is open and quiet
    let cancel = () => {};
    let begun = false;
    // kept for the other theme, it is built only while nobody is doing anything (as in lib/stage-host.ts)
    const wanted = () => {
      if (begun || gone || (standbyRef.current && !html.hasAttribute("data-calm"))) return;
      begun = true;
      window.removeEventListener("calm", wanted);
      wantedRef.current = null;
      if (html.hasAttribute("data-poster")) cancel = whenQuiet(begin);
      else begin();
    };
    window.addEventListener("calm", wanted);
    wantedRef.current = wanted;
    wanted();
    return () => {
      gone = true;
      window.removeEventListener("calm", wanted);
      wantedRef.current = null;
      cancel();
      cancelAnimationFrame(waiting);
      stop?.();
      retire?.();
    };
  }, []);

  useEffect(() => () => soundRef.current?.close(), []);

  const toggleSound = () => {
    if (!soundRef.current) soundRef.current = new AmbientSound();
    const sound = soundRef.current;
    if (sound.playing) {
      sound.stop();
      setSoundOn(false);
    } else {
      void sound.start();
      setSoundOn(true);
    }
  };

  return (
    <>
      <div className="meadow-stage pointer-events-none fixed inset-0 z-0" aria-hidden data-failed={failed || undefined}>
        <canvas ref={canvasRef} className="meadow-canvas" />
        <div className="meadow-veil" />
      </div>
      <button
        type="button"
        className="ambient-sound"
        hidden={standby}
        aria-pressed={soundOn}
        title={soundOn ? "Turn the sound off" : "Turn the sound on"}
        onClick={toggleSound}
      >
        <span className="ambient-sound-bars" data-on={soundOn} aria-hidden>
          <i />
          <i />
          <i />
          <i />
        </span>
        <span className="ambient-sound-label">Sound</span>
      </button>
    </>
  );
}
