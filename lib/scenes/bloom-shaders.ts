import { LIGHT_KEYS } from "@/lib/scenes/bloom-lights";

/*
  The meadow's shaders. Everything in the picture is worked out here from numbers: no pictures and no 3D files.

  World: metres, y up, the camera near the origin looking down -z.
  Every opaque thing writes, in the alpha channel, how far out of focus it is (0 sharp, 1 as soft as it gets);
  the last passes turn that into the soft foreground.
*/

const COLOURS = LIGHT_KEYS.length;
export const TRAIL = 8;

const COMMON = /* glsl */ `#version 300 es
precision highp float;
uniform mat4 uVP;
uniform vec3 uCam;
uniform float uTime;
uniform float uPx;        // metres a pixel covers, one metre away
uniform float uFocus;     // nearer than this goes soft
uniform vec3 uA[${COLOURS}];  // the colours it comes from
uniform vec3 uB[${COLOURS}];  // and goes to
uniform float uMix;
uniform vec2 uFrom;        // where a change of colour starts
uniform sampler2D uNoise;

float coc(float d) { return pow(clamp((uFocus - d) / max(uFocus - 0.8, 0.2), 0.0, 1.0), 0.95); }
// a change of colour spreads over the field from the foot of a flower
float turn(vec2 p) { return smoothstep(0.0, 1.0, (uMix * 19.0 - min(distance(p, uFrom), 15.0)) / 3.5); }
vec3 tint(int i, float m) { return mix(uA[i], uB[i], m); }
`;

/*
  The air over the field: how far it leans whatever stands at each point, the wind and the pointer's push together,
  and how hard the gust is there. Worked out once a frame into a small picture laid over the ground (finer near the
  eye), so that no blade has to work it out for itself.
*/
const AIR = /* glsl */ `
uniform float uAirWide;
const float AIR0 = 0.8, AIRS = 45.0;
`;
const WIND = AIR + /* glsl */ `
uniform sampler2D uAir;
vec3 air(vec2 p) {
  float d = max(-p.y, AIR0);
  vec3 a = textureLod(uAir, vec2(p.x / (uAirWide * d + 1.0) * 0.5 + 0.5, log(d / AIR0) / log(AIRS)), 0.0).xyz;
  return vec3(a.xy * 4.0 - 2.0, a.z);
}
`;

export const AIR_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vN;
out vec4 o;
uniform float uTime;
uniform sampler2D uNoise;
uniform vec4 uTrail[${TRAIL}];   // x, z, radius, strength
uniform vec2 uTrailV[${TRAIL}];
` + AIR + /* glsl */ `
void main() {
  float d = AIR0 * pow(AIRS, vN.y * 0.5 + 0.5);
  vec2 p = vec2(vN.x * (uAirWide * d + 1.0), -d);
  float g = textureLod(uNoise, p * 0.05 - vec2(uTime * 0.05, uTime * 0.011), 0.0).r;
  float f = textureLod(uNoise, p * 0.19 - vec2(uTime * 0.15, -uTime * 0.03), 0.0).g;
  float s = smoothstep(0.32, 0.72, g);
  vec2 lean = vec2(0.05 + 0.62 * s + 0.3 * (f - 0.45), (f - 0.5) * 0.5);
  vec2 push = vec2(0.0);
  for (int i = 0; i < ${TRAIL}; i++) {
    vec4 t = uTrail[i];
    vec2 q = p - t.xy;
    push += (q / (length(q) + 0.06) * 1.5 + uTrailV[i]) * exp(-dot(q, q) / (t.z * t.z)) * t.w;
  }
  float l = length(push);
  lean += l > 1.5 ? push * 1.5 / l : push;
  o = vec4(clamp(lean * 0.25 + 0.5, 0.0, 1.0), s, 1.0);
}`;

const HAZE = /* glsl */ `
vec3 distant(vec3 c, float d, float m) {
  c = mix(c, tint(6, m), smoothstep(3.5, 15.0, d) * 0.86);
  return mix(c, tint(2, m), smoothstep(8.0, 30.0, d));
}
`;

// ------------------------------------------------------------------ grass

export const GRASS_VS = COMMON + WIND + HAZE + /* glsl */ `
layout(location = 0) in vec2 aT;   // up the blade, side
layout(location = 1) in vec4 aA;   // x, distance, height, half width
layout(location = 2) in vec4 aB;   // yaw, lean, tone, chance
out vec4 vCol;
void main() {
  vec3 root = vec3(aA.x, 0.0, -aA.y);
  vec3 w = air(root.xz);
  float quiver = sin(uTime * (2.2 + aB.w * 2.4) + aB.w * 40.0) * 0.045;
  vec2 bend = vec2(0.3 + aB.y + w.x + quiver, sin(aB.x) * 0.42 + w.y);
  float b = max(length(bend), 0.03);
  vec2 dir = bend / b;
  float a = b * aT.x;
  float h = aA.z;
  vec3 pos = root + vec3(dir.x, 0.0, dir.y) * (h * (1.0 - cos(a)) / b);
  pos.y += h * sin(a) / b;
  float d = distance(root, vec3(uCam.x, 0.0, uCam.z));
  // Never thinner than a dot of the picture, measured across the blade as it is seen, or it would break up into specks.
  // What it covers more than it should is made up for by its colour, which keeps closer to the rest of the field
  float own = max(aA.w, uPx * d * 0.62) * (1.0 - 0.96 * pow(aT.x, 1.7));
  vec3 flat3 = normalize(vec3(cos(aB.x * 0.55), 0.0, sin(aB.x * 0.55)));
  vec2 over = normalize(vec2(cos(a), -dir.x * sin(a)) + 1e-4);
  float turned = dot(flat3.xy, over);
  float seen = own * abs(turned), dot1 = uPx * d * 0.5;
  pos += (flat3 * own + vec3(over, 0.0) * (turned < 0.0 ? -1.0 : 1.0) * max(dot1 - seen, 0.0)) * aT.y;
  gl_Position = uVP * vec4(pos, 1.0);

  float m = turn(root.xz);
  float t = aT.x;
  float left = smoothstep(0.4, -1.8, root.x);
  vec3 mid = mix(tint(4, m), tint(7, m), left * 0.75);
  vec3 tip = mix(tint(5, m), tint(7, m) * 1.12, left * 0.35);
  vec3 c = mix(tint(3, m), mid, smoothstep(0.02, 0.62, t));
  c = mix(c, tip, smoothstep(0.45, 1.0, t) * (0.16 + 0.66 * aB.z * aB.z));
  c *= 0.8 + 0.32 * aB.w;
  c = mix(c, tip * 1.12, step(0.93, aB.w) * t * 0.7);
  c += tip * (0.15 * w.z * t * t);
  c = mix(mix(mid, tip, 0.3), c, 0.45 + 0.55 * min(seen / dot1, 1.0));
  // each blade is a little darker on the side turned from the light
  c *= 1.0 - 0.13 * aT.y * (1.0 - smoothstep(2.0, 6.0, d));
  vCol = vec4(distant(c, d, m), coc(d));
}`;

export const FLAT_FS = /* glsl */ `#version 300 es
precision mediump float;
in vec4 vCol;
out vec4 o;
void main() { o = vCol; }`;

// ------------------------------------------------------------------ the ground under it

export const GROUND_VS = COMMON + /* glsl */ `
layout(location = 0) in vec2 aT;
out vec2 vP;
void main() {
  vP = vec2(aT.x * 60.0, -aT.y * 70.0 + 2.0);
  gl_Position = uVP * vec4(vP.x, 0.0, vP.y, 1.0);
}`;

export const GROUND_FS = COMMON + HAZE + /* glsl */ `
in vec2 vP;
out vec4 o;
void main() {
  float d = distance(vP, uCam.xz);
  float m = turn(vP);
  float n = texture(uNoise, vP * vec2(0.9, 0.34)).b;
  float g = texture(uNoise, vP * 0.05 - vec2(uTime * 0.05, uTime * 0.011)).r;
  vec3 c = mix(tint(3, m), tint(4, m), 0.35 + 0.5 * n + 0.3 * smoothstep(0.32, 0.72, g));
  c = mix(c, mix(tint(4, m), tint(5, m), n), smoothstep(1.5, 7.0, uCam.y) * 0.75);
  o = vec4(distant(c, distance(vec3(vP.x, 0.0, vP.y), uCam), m), coc(d));
}`;

// ------------------------------------------------------------------ the sky and the mountains

export const SKY_VS = /* glsl */ `#version 300 es
precision highp float;
out vec2 vN;
void main() {
  vN = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(vN, 1.0, 1.0);
}`;

export const SKY_FS = COMMON + /* glsl */ `
in vec2 vN;
out vec4 o;
uniform vec3 uRight, uUp, uFwd;
uniform vec2 uTan;
uniform float uSpread;     // a narrow window sees the same mountains, drawn closer together
uniform sampler2D uRidge;
void main() {
  vec3 r = normalize(uFwd + uRight * vN.x * uTan.x + uUp * vN.y * uTan.y);
  float x = r.x / max(-r.z, 0.08) / 1.53 * uSpread + 0.5;
  float h = r.y / max(length(r.xz), 0.05) / 0.728;
  float m = smoothstep(0.0, 1.0, uMix * 1.5);
  vec3 hi = tint(0, m), lo = tint(1, m), ridge = tint(10, m), haze = tint(2, m);

  // clouds: broad brushed shapes, one veil slid under another
  vec2 p = vec2(x * 0.5 + uTime * 0.0016, h * 0.62);
  vec2 q = p + 0.22 * (texture(uNoise, p * 0.55).rg - 0.5);
  float n = texture(uNoise, q * vec2(0.62, 1.0)).r * 0.62 + texture(uNoise, q * vec2(1.5, 2.1) + 0.31).g * 0.38;
  float light = smoothstep(0.34, 0.7, n * 0.8 + 0.1 + 0.34 * (x - 0.4) + 0.06);
  vec3 c = mix(lo, hi, light);

  // the far range: barely darker than the sky, washed out at the foot
  vec4 top = texture(uRidge, vec2(x * 0.5 + 0.25, 0.5)) * 0.6;
  float rag = texture(uNoise, vec2(x * 3.1, h * 2.3)).b - 0.5;
  float wash = texture(uNoise, vec2(x * 0.9, h * 1.4) + 0.6).g;
  float a = smoothstep(0.012, -0.008, h - top.r - rag * 0.02);
  c = mix(c, mix(lo, hi, 0.12 + 0.3 * wash), a * 0.86 * (0.6 + 0.4 * smoothstep(0.0, 0.3, h)));
  a = smoothstep(0.014, -0.012, h - top.g - rag * 0.018);
  c = mix(c, mix(lo, ridge, 0.3 + 0.3 * wash), a * 0.5);
  a = smoothstep(0.018, -0.014, h - top.b - rag * 0.012);
  c = mix(c, mix(lo, ridge, 0.72), a * 0.62);
  a = smoothstep(0.014, -0.016, h - top.a - rag * 0.01);
  c = mix(c, ridge, a * 0.6);
  // mist along the horizon
  c = mix(c, haze, smoothstep(0.1, 0.0, h) * 0.96);
  o = vec4(c, 0.0);
}`;

// ------------------------------------------------------------------ the plumes

export const PLUME_VS = COMMON + WIND + HAZE + /* glsl */ `
layout(location = 0) in vec2 aT;
layout(location = 1) in vec4 aA;   // x, distance, whole height, share of it that is head
layout(location = 2) in vec4 aB;   // place up the head (-1: this is the stalk), angle round it, length, chance
layout(location = 3) in vec4 aC;   // lean x, lean z, head radius, phase
out vec4 vCol;
vec3 onAxis(vec3 root, vec2 dir, float b, float h, float s) {
  float a = b * s;
  return root + vec3(dir.x * h * (1.0 - cos(a)) / b, h * sin(a) / b, dir.y * h * (1.0 - cos(a)) / b);
}
void main() {
  vec3 root = vec3(aA.x, 0.0, -aA.y);
  vec3 w = air(root.xz);
  vec2 bend = aC.xy + w.xy * vec2(0.4, 0.32) + vec2(0.03 * sin(uTime * 1.7 + aC.w), 0.0);
  float b = max(length(bend), 0.03);
  vec2 dir = bend / b;
  float h = aA.z;
  float d = distance(root, vec3(uCam.x, 0.0, uCam.z));
  float m = turn(root.xz);
  vec3 pos;
  vec3 c;
  if (aB.x < 0.0) {
    pos = onAxis(root, dir, b, h, aT.x * (1.0 - aA.w * 0.4));
    pos.x += max(0.0065, uPx * d * 0.7) * aT.y * (1.0 - 0.5 * aT.x);
    c = mix(tint(3, m), tint(4, m), 0.1 + 0.6 * aT.x);
  } else {
    float s = 1.0 - aA.w + aA.w * aB.x;
    vec3 at = onAxis(root, dir, b, h, s);
    vec3 up = normalize(onAxis(root, dir, b, h, s + 0.02) - at);
    vec3 side = normalize(cross(up, vec3(0.0, 0.0, 1.0)));
    vec3 out1 = side * cos(aB.y) + cross(side, up) * sin(aB.y);
    float r = aC.z * pow(sin(3.1416 * (0.07 + 0.88 * aB.x)), 0.62);
    float fly = 0.12 * sin(uTime * 3.0 + aB.w * 30.0 + aC.w) + 0.35 * w.z;
    vec3 along = normalize(out1 * 0.85 + up * (0.55 + 0.4 * aB.w) + vec3(fly * 0.35, 0.0, 0.0));
    pos = at + out1 * r * 0.35 * aB.w + along * (r * (0.5 + 0.55 * aB.w) + aB.z * 0.6) * aT.x;
    vec3 across = normalize(cross(along, vec3(0.0, 0.0, 1.0)) + vec3(1e-4));
    pos += across * max(0.0042, uPx * d * 0.85) * aT.y * (1.0 - 0.65 * aT.x);
    float lit = 0.5 + 0.5 * dot(out1, normalize(vec3(0.5, 0.2, 0.85)));
    c = mix(mix(tint(8, m), tint(9, m), 0.55), tint(8, m), clamp(lit * 0.75 + aT.x * 0.45, 0.0, 1.0));
  }
  gl_Position = uVP * vec4(pos, 1.0);
  c = mix(c, tint(2, m), smoothstep(6.0, 26.0, d) * 0.7);
  vCol = vec4(c, coc(d) * 0.8);
}`;

// ------------------------------------------------------------------ the big flower

const HEAD = /* glsl */ `
uniform vec3 uHead;        // where the stem meets the flower
uniform mat3 uTurn;        // how the head is held
uniform float uOpen;       // bud 0 to bloom 1
uniform vec3 uStemC;       // the curve of the stem
uniform float uScale;
uniform vec3 uFoot;        // where it stands
uniform float uThick;      // how stout the stem and its leaves are
vec3 stemAt(float t) { return mix(mix(uFoot, uStemC, t), mix(uStemC, uHead, t), t); }
`;

export const PETAL_VS = COMMON + HEAD + /* glsl */ `
layout(location = 0) in vec2 aT;   // along the petal, across it
layout(location = 1) in vec4 aA;   // angle round the flower, rise, curl, late curl
layout(location = 2) in vec4 aB;   // length, half width, start radius, start height
layout(location = 3) in vec4 aC;   // cup, ruffle, ruffles, seed
layout(location = 4) in vec4 aD;   // depth in the flower (2: filament, 3: leaf), widest point, tip, place on the stem
out vec3 vN;
out vec3 vP;
out vec2 vT;
flat out vec4 vD;
float open;
vec3 surface(float u, float v) {
  float rise = mix(1.5, aA.y, open) + 0.035 * sin(uTime * 1.25 + aC.w * 21.0) * u;
  float c1 = aA.z * open, c2 = aA.w * open;
  // the petal's middle line: where its rise has carried it by u
  vec2 g = vec2(0.0);
  const vec4 s4 = vec4(0.0694318, 0.3300095, 0.6699905, 0.9305682);
  const vec4 w4 = vec4(0.1739274, 0.3260726, 0.3260726, 0.1739274);
  vec4 s = s4 * u;
  vec4 th = rise + c1 * s + c2 * s * s;
  g = vec2(dot(cos(th), w4), dot(sin(th), w4)) * u;
  float L = aB.x * mix(0.42, 1.0, open);
  float at = rise + c1 * u + c2 * u * u;
  vec2 n = vec2(-sin(at), cos(at));
  float wide = aB.y * mix(0.55, 1.0, open) * pow(max(sin(3.14159 * pow(clamp(u, 0.0, 1.0), aD.y)), 0.0), aD.z);
  // a base that is never quite a point, so petals meet
  wide = max(wide, aB.y * 0.16 * (1.0 - u));
  float cup = aC.x + 0.0001;
  float ph = v * cup;
  float lat = sin(ph) / cup * wide;
  float lift = (1.0 - cos(ph)) / cup * wide;
  float edge = smoothstep(0.15, 1.0, u);
  // broad bends over the whole petal, and a frill that lives only at its rim
  float rim = smoothstep(0.42, 1.0, max(abs(v), u * u));
  float along = v * 1.25 + sign(v) * (1.0 - u) * 1.5 * abs(v);
  float wave = 0.55 * sin(v * 2.3 + aC.w * 37.0 + u * 0.8) * (0.2 + 0.8 * v * v)
    + rim * (0.75 * sin(along * aC.z + aC.w * 23.0) + 0.4 * sin(along * aC.z * 2.1 + aC.w * 51.0));
  lift += aC.y * edge * wave * mix(0.4, 1.0, open);
  vec2 rh = vec2(aB.z, aB.w) + g * L + n * lift;
  vec3 p = vec3(rh.x, rh.y, lat);
  float ca = cos(aA.x), sa = sin(aA.x);
  return vec3(p.x * ca - p.z * sa, p.y, p.x * sa + p.z * ca);
}
void main() {
  bool leaf = aD.x > 2.5;
  open = leaf ? 1.0 : smoothstep(0.0, 1.0, uOpen * 1.35 - 0.35 * clamp(aD.x, 0.0, 1.0));
  const float e = 0.012;
  vec3 p = surface(aT.x, aT.y);
  float su = aT.x > 0.5 ? -e : e;
  float sv = aT.y > 0.0 ? -e * 2.0 : e * 2.0;
  vec3 du = (surface(aT.x + su, aT.y) - p) * sign(su);
  vec3 dv = (surface(aT.x, aT.y + sv) - p) * sign(sv);
  vec3 n = normalize(cross(dv, du) + vec3(0.0, 1e-7, 0.0));
  vec3 pos;
  if (leaf) {
    pos = stemAt(aD.w) + p * uThick;
    pos.y += 0.02 * sin(uTime * 1.1 + aC.w * 9.0) * aT.x;
    vN = n;
  } else {
    pos = uHead + uTurn * (p * uScale);
    vN = uTurn * n;
  }
  vP = pos;
  vT = aT;
  vD = vec4(aD.x, aC.w, 0.0, 0.0);
  gl_Position = uVP * vec4(pos, 1.0);
}`;

export const PETAL_FS = /* glsl */ `#version 300 es
precision highp float;
in vec3 vN;
in vec3 vP;
in vec2 vT;
flat in vec4 vD;
out vec4 o;
uniform vec3 uCam;
uniform sampler2D uNoise;
uniform vec3 uF[7];        // throat, middle, edge, streak, filament, leaf dark, leaf light
uniform vec2 uStreak;      // how strong the streaks are, how many
uniform float uSoft;       // while it changes it is a soft shape, not a sharp one
void main() {
  vec3 V = normalize(uCam - vP);
  vec3 N = normalize(vN);
  float side = dot(N, V);
  bool inner = side > 0.0;
  if (!inner) N = -N;
  float u = vT.x, v = vT.y;
  const vec3 L = vec3(-0.38, 0.8, 0.46);
  float vein = texture(uNoise, vec2(v * uStreak.y * 0.16 + vD.y * 3.7, u * 0.11 + vD.y)).b - 0.5;
  float fine = texture(uNoise, vec2(v * 1.6 + vD.y * 5.1, u * 0.16)).a - 0.5;
  if (vD.x > 2.5) {
    float mid = smoothstep(0.1, 0.0, abs(v));
    vec3 c = mix(uF[5], uF[6], clamp(0.35 + 0.5 * dot(N, L) + 0.4 * fine + 0.25 * mid, 0.0, 1.0));
    o = vec4(c, 0.0);
    return;
  }
  if (vD.x > 1.5) {
    o = vec4(uF[4] * (0.7 + 0.6 * u), 0.0);
    return;
  }
  vec3 throat = uF[0], mid = uF[1], edge = uF[2];
  float rim = clamp(u + 0.22 * v * v * u + 0.12 * vein, 0.0, 1.0);
  vec3 c = mix(throat, mid, smoothstep(0.06, 0.44, u + 0.14 * vein));
  c = mix(c, edge, smoothstep(0.4, 1.0, rim) * 0.92);
  c = mix(c, uF[3], uStreak.x * smoothstep(-0.02, 0.22, vein) * smoothstep(1.0, 0.3, u) * smoothstep(0.02, 0.2, u));
  // the hollow of a petal keeps its colour; its back, with the light behind it, is paler
  c = inner ? mix(c, mid, 0.26) : mix(c, edge, 0.16);
  float lit = dot(N, L);
  float shade = smoothstep(-0.6, 0.75, lit);
  // light that comes through from behind warms it
  float thru = pow(max(dot(-N, L), 0.0), 1.4);
  // its own colour deepens in the shade, rather than going grey
  c *= mix(mix(mid, vec3(0.86), 0.42), vec3(1.05), shade);
  c += mid * mid * thru * 0.2;
  // deep between the petals it is darker and richer
  float deep = (1.0 - smoothstep(0.0, 0.58, u)) * 0.55 + 0.16 * (1.0 - smoothstep(0.0, 1.0, vD.x)) * (1.0 - u);
  c = mix(c, c * mix(mid, vec3(1.0), 0.35), deep);
  c *= 1.0 + 0.09 * fine + 0.06 * vein;
  float grazing = pow(1.0 - abs(side), 3.0);
  c = mix(c, edge * 1.05, grazing * 0.4 + 0.2 * smoothstep(0.86, 1.0, max(u, abs(v) * smoothstep(0.1, 0.5, u))));
  o = vec4(min(c, vec3(1.0)), uSoft);
}`;

export const STEM_VS = COMMON + HEAD + /* glsl */ `
layout(location = 0) in vec2 aT;
uniform vec3 uF[7];
out vec4 vCol;
void main() {
  float t = aT.x;
  vec3 at = stemAt(t);
  vec3 up = normalize(stemAt(min(t + 0.03, 1.0)) - stemAt(max(t - 0.03, 0.0)));
  vec3 side = normalize(cross(up, vec3(0.0, 0.0, 1.0)));
  vec3 n = side * cos(aT.y) + cross(side, up) * sin(aT.y);
  float knot = exp(-pow((t - 0.62) * 26.0, 2.0)) + exp(-pow((t - 0.8) * 30.0, 2.0));
  float r = (mix(0.037, 0.025, t) + 0.008 * knot + 0.03 * smoothstep(0.95, 1.0, t)) * uThick;
  vec3 pos = at + n * r;
  gl_Position = uVP * vec4(pos, 1.0);
  float lit = clamp(0.4 + 0.5 * dot(n, normalize(vec3(-0.8, 0.3, 0.5))) + 0.16 * sin(aT.y * 5.0 + t * 9.0), 0.0, 1.0);
  vCol = vec4(mix(uF[5] * 0.72, uF[6], lit * lit * 0.8), 0.0);
}`;

// the heart of the flower: anthers and seeds, each a small round thing
export const SEED_VS = COMMON + HEAD + /* glsl */ `
layout(location = 0) in vec4 aA;   // place in the head, size
layout(location = 1) in vec4 aB;   // colour, pointedness
out vec4 vC;
void main() {
  float open = smoothstep(0.45, 1.0, uOpen);
  vec3 p = aA.xyz * vec3(mix(0.4, 1.0, open), mix(0.6, 1.0, open), mix(0.4, 1.0, open));
  vec3 pos = uHead + uTurn * (p * uScale);
  gl_Position = uVP * vec4(pos, 1.0);
  gl_PointSize = max(1.5, aA.w * uScale * open * 2.0 / (uPx * distance(pos, uCam)));
  vC = vec4(aB.rgb, aB.a);
}`;

export const SEED_FS = /* glsl */ `#version 300 es
precision mediump float;
in vec4 vC;
out vec4 o;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = dot(q, q);
  if (r > 1.0) discard;
  float lit = 0.55 + 0.55 * clamp(dot(vec3(q.x, -q.y, sqrt(1.0 - r)), vec3(-0.4, 0.65, 0.62)), 0.0, 1.0);
  o = vec4(vC.rgb * lit + vC.a * smoothstep(0.35, 0.0, length(q - vec2(-0.2, -0.3))), 0.0);
}`;

// ------------------------------------------------------------------ small flowers, tufts and floating down

export const FLORA_VS = COMMON + WIND + /* glsl */ `
layout(location = 0) in vec2 aT;
layout(location = 1) in vec4 aA;   // x, distance, height, size
layout(location = 2) in vec4 aB;   // kind (0 flower, 1 tuft), turn, colour, chance
out vec2 vQ;
out vec4 vCol;
flat out vec2 vK;
void main() {
  vec3 root = vec3(aA.x, 0.0, -aA.y);
  vec3 w = air(root.xz);
  float m = turn(root.xz);
  float d = distance(root, vec3(uCam.x, 0.0, uCam.z));
  vec3 pos = root + vec3(0.12 + w.x * 0.4, 1.0 - 0.12 * length(w.xy), w.y * 0.3) * aA.z;
  float a = aB.x > 0.5 ? -0.5 - w.x * 0.5 + aB.y * 0.4 : aB.y * 6.28;
  float ca = cos(a), sa = sin(a);
  vec2 s = aB.x > 0.5 ? vec2(0.3, 1.0) : vec2(1.0, 0.72 + 0.28 * aB.w);
  vec2 q = aT * s;
  if (aB.x > 0.5) q = vec2(q.x * ca - q.y * sa, q.x * sa + q.y * ca);
  float size = max(aA.w, uPx * d * 1.4);
  pos += vec3(q * size, 0.0);
  gl_Position = uVP * vec4(pos, 1.0);
  vQ = aB.x > 0.5 ? aT : vec2(aT.x * ca - aT.y * sa, aT.x * sa + aT.y * ca);
  vec3 c = aB.x > 0.5 ? mix(tint(9, m), tint(8, m), aB.z) : mix(tint(8, m), tint(11, m), step(0.55, aB.z));
  float far = smoothstep(6.0, 22.0, d);
  vCol = vec4(mix(c, tint(2, m), far * 0.6), 1.0 - far * 0.5);
  vK = vec2(aB.x, aB.w);
}`;

export const FLORA_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vQ;
in vec4 vCol;
flat in vec2 vK;
out vec4 o;
uniform sampler2D uNoise;
void main() {
  float a;
  vec3 c = vCol.rgb;
  float r = length(vQ);
  if (vK.x > 0.5) {
    // fine hairs, swept up and out from the middle
    float n = texture(uNoise, vec2((vQ.y - abs(vQ.x) * 0.9) * 0.55 + vK.y * 7.0, vQ.x * 0.05 + vK.y + step(0.0, vQ.x) * 0.31)).a;
    float w = 0.9 * pow(max(1.0 - vQ.y * vQ.y, 0.0), 0.75) * (0.75 - 0.25 * vQ.y);
    a = smoothstep(0.5, -0.35, abs(vQ.x) - w + (n - 0.42) * 1.9) * smoothstep(1.0, 0.7, abs(vQ.y)) * 0.85;
    c *= 0.86 + 0.24 * n;
  } else {
    float an = atan(vQ.y, vQ.x);
    float p = 0.52 + 0.44 * pow(abs(cos(an * 2.5)), 0.55);
    a = smoothstep(p, p - 0.14, r);
    c = mix(c * 0.93, c, smoothstep(0.1, 0.6, r));
    c = mix(vec3(1.0, 0.86, 0.45), c, smoothstep(0.1, 0.2, r));
  }
  if (a < 0.02) discard;
  o = vec4(c, a * vCol.a);
}`;

// loose petals, riding the air before the eye
export const LOOSE_VS = COMMON + /* glsl */ `
layout(location = 0) in vec2 aT;
layout(location = 1) in vec4 aA;   // x, height, distance, size
layout(location = 2) in vec4 aB;   // speed, spin, phase, chance
uniform float uLoose;
uniform vec3 uPetal[2];
out vec4 vCol;
void main() {
  float t = uTime;
  float on = smoothstep(aB.w - 0.04, aB.w + 0.04, uLoose);
  const float H = 9.0;
  vec3 p = vec3(aA.x, 0.0, -aA.z);
  p.y = mod(aA.y * H - t * aB.x * 0.42 - uCam.y, H) - H * 0.5 + uCam.y;
  p.x += mod(t * 0.16 * aB.x + aA.x + 4.0, 8.0) - 4.0 - aA.x + 0.3 * sin(t * 0.9 * aB.x + aB.z);
  p.z += 0.25 * cos(t * 0.7 + aB.z);
  // a small curled leaf of a thing, turning over as it goes
  float u = aT.x, v = aT.y;
  float w = 0.62 * pow(max(sin(3.1416 * pow(u, 1.25)), 0.0), 0.55);
  vec3 q = vec3(v * w, u - 0.5, 0.42 * v * v * w - 0.35 * (u - 0.5) * (u - 0.5));
  float a = t * aB.y + aB.z, b = t * aB.y * 0.7 + aB.z * 2.3;
  q = vec3(q.x * cos(a) - q.z * sin(a), q.y, q.x * sin(a) + q.z * cos(a));
  q = vec3(q.x * cos(b) - q.y * sin(b), q.x * sin(b) + q.y * cos(b), q.z);
  vec3 pos = p + q * aA.w * on;
  gl_Position = uVP * vec4(pos, 1.0);
  float lit = 0.95 + 0.1 * sin(a + 0.7);
  vCol = vec4(mix(uPetal[0], uPetal[1], 0.15 + 0.85 * smoothstep(0.0, 0.9, u)) * lit, coc(aA.z * 1.25) * 0.75);
}`;

// ------------------------------------------------------------------ bees and butterflies

export const CRITTER_VS = COMMON + /* glsl */ `
layout(location = 0) in vec2 aT;
layout(location = 1) in vec4 aA;   // kind (0 butterfly, 1 bee), side, size, phase
layout(location = 2) in vec4 aB;   // centre and reach of its round
uniform float uShow;
out vec2 vQ;
flat out vec2 vK;
vec3 way(float t) {
  return vec3(sin(t * 0.61 + aA.w) + 0.5 * sin(t * 1.27 + aA.w * 2.1), 0.5 * sin(t * 0.93 + aA.w * 1.7) + 0.2 * sin(t * 2.3 + aA.w), cos(t * 0.52 + aA.w * 1.3));
}
void main() {
  float t = uTime * (aA.x > 0.5 ? 0.85 : 0.62);
  vec3 at = aB.xyz + way(t) * vec3(aB.w, aB.w * 0.55, aB.w * 0.4);
  vec3 go = way(t + 0.05) - way(t);
  float size = aA.z * uShow;
  vec3 pos;
  if (aA.x > 0.5) {
    float s = go.x < 0.0 ? -1.0 : 1.0;
    pos = at + vec3(aT.x * s, aT.y, 0.0) * size;
    pos.y += 0.012 * sin(uTime * 9.0 + aA.w);
    vQ = aT;
  } else {
    float flap = 0.15 + 1.15 * abs(sin(uTime * (7.0 + aA.w) + aA.w * 5.0));
    vec2 w = vec2(aT.x * 0.5 + 0.5, aT.y);
    float head = atan(go.y, go.x) - 1.57;
    vec3 q = vec3(w.x * aA.y * cos(flap), w.y, w.x * sin(flap));
    q = vec3(q.x * cos(head) - q.y * sin(head), (q.x * sin(head) + q.y * cos(head)) * 0.8 + q.z * 0.55, q.z);
    pos = at + q * size;
    vQ = w;
  }
  vK = vec2(aA.x, aA.w);
  gl_Position = uVP * vec4(pos, 1.0);
}`;

export const CRITTER_FS = /* glsl */ `#version 300 es
precision mediump float;
in vec2 vQ;
flat in vec2 vK;
out vec4 o;
uniform vec3 uWing[2];
void main() {
  vec3 c;
  float a;
  if (vK.x > 0.5) {
    vec2 b = vQ / vec2(0.62, 0.36) + vec2(0.0, 0.3);
    float body = smoothstep(1.0, 0.82, dot(b, b));
    float stripe = smoothstep(-0.15, 0.15, sin(vQ.x * 13.0 + 0.6));
    vec2 w = (vQ - vec2(-0.05, 0.42)) / vec2(0.34, 0.42);
    float wing = smoothstep(1.0, 0.75, dot(w, w)) * 0.55;
    c = mix(vec3(1.0), mix(vec3(0.2, 0.12, 0.08), vec3(0.98, 0.74, 0.2), stripe), body);
    a = max(body, wing);
  } else {
    vec2 up = (vQ - vec2(0.44, 0.36)) / vec2(0.46, 0.5);
    vec2 dn = (vQ - vec2(0.34, -0.4)) / vec2(0.36, 0.42);
    float f = min(dot(up, up), dot(dn, dn));
    a = smoothstep(1.0, 0.8, f) * 0.94;
    c = mix(mix(uWing[0], uWing[1], 0.55), uWing[0] * 1.08, smoothstep(1.0, 0.62, f));
    c = mix(c, uWing[1] * 0.6, smoothstep(0.09, 0.04, vQ.x) * step(abs(vQ.y), 0.6));
    c = mix(c, vec3(1.0), 0.75 * smoothstep(0.12, 0.04, length(vQ - vec2(0.62, 0.5))));
  }
  if (a < 0.03) discard;
  o = vec4(c, a);
}`;

// ------------------------------------------------------------------ floating light and the pointer's pollen

export const DUST_VS = COMMON + /* glsl */ `
layout(location = 0) in vec4 aA;   // place, size
layout(location = 1) in float aB;  // how strong
out float vA;
void main() {
  gl_Position = uVP * vec4(aA.xyz, 1.0);
  gl_PointSize = clamp(aA.w / (uPx * distance(aA.xyz, uCam)), 1.0, 26.0);
  vA = aB;
}`;

export const DUST_FS = /* glsl */ `#version 300 es
precision mediump float;
in float vA;
out vec4 o;
void main() {
  float r = length(gl_PointCoord * 2.0 - 1.0);
  o = vec4(1.0, 1.0, 1.0, smoothstep(1.0, 0.45, r) * vA);
}`;

// ------------------------------------------------------------------ the lens

export const SHRINK_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vN;
out vec4 o;
uniform sampler2D uTex;
uniform vec2 uStep;
void main() {
  vec2 q = vN * 0.5 + 0.5;
  vec4 a = texture(uTex, q + uStep * vec2(-1.0, -1.0));
  vec4 b = texture(uTex, q + uStep * vec2(1.0, -1.0));
  vec4 c = texture(uTex, q + uStep * vec2(-1.0, 1.0));
  vec4 d = texture(uTex, q + uStep * vec2(1.0, 1.0));
  o = (a + b + c + d) * 0.25;
}`;

// each point gathers from the soft things near enough to spread over it
export const LENS_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vN;
out vec4 o;
uniform sampler2D uTex;
uniform vec2 uReach;
const int N = 30;
void main() {
  vec2 q = vN * 0.5 + 0.5;
  vec3 sum = vec3(0.0);
  float w = 0.0, all = 0.0;
  for (int i = 0; i < N; i++) {
    float f = (float(i) + 0.5) / float(N);
    float r = sqrt(f);
    float a = float(i) * 2.39996;
    vec4 s = texture(uTex, q + vec2(cos(a), sin(a)) * r * uReach);
    float k = smoothstep(r - 0.32, r + 0.06, s.a);
    sum += s.rgb * k;
    w += k;
    all += 1.0;
  }
  // kept in proportion to how much was gathered, so where there was nothing it adds nothing when it is spread out again
  float much = clamp(w / all * 1.7, 0.0, 1.0);
  o = vec4(sum / max(w, 0.001) * much, much);
}`;

export const FINISH_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vN;
out vec4 o;
uniform sampler2D uTex;
uniform sampler2D uSoftTex;
uniform vec2 uSoftStep;
uniform vec2 uStep;
uniform float uTime;
uniform float uCrisp;      // how much more every dot stands out from those about it, but never past them
uniform float uGrain;      // less of it where a dot covers several of the screen's, and each grain would show
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
// A dot like none of the four about it is a gap between two blades or the last of a tip, and is made like them. Then,
// where light and dark meet, the picture is drawn out a little along the line they meet on, which takes out its steps
vec3 even(vec2 q, vec3 c) {
  vec3 a = texture(uTex, q - vec2(uStep.x, 0.0)).rgb, b = texture(uTex, q + vec2(uStep.x, 0.0)).rgb;
  vec3 d = texture(uTex, q - vec2(0.0, uStep.y)).rgb, e = texture(uTex, q + vec2(0.0, uStep.y)).rgb;
  vec3 low = min(min(a, b), min(d, e)), top = max(max(a, b), max(d, e));
  c = clamp(c, low, top);
  c = clamp(c + (c * 4.0 - a - b - d - e) * uCrisp, low, top);
  vec2 g = vec3(0.3, 0.59, 0.11) * mat2x3(b - a, e - d);
  float l = length(g);
  vec2 along = vec2(-g.y, g.x) / max(l, 1e-4) * uStep;
  vec3 m = c * 0.28 + 0.22 * (texture(uTex, q + along * 0.9).rgb + texture(uTex, q - along * 0.9).rgb)
    + 0.14 * (texture(uTex, q + along * 2.3).rgb + texture(uTex, q - along * 2.3).rgb);
  return mix(c, m, smoothstep(0.05, 0.2, l));
}
void main() {
  vec2 q = vN * 0.5 + 0.5;
  vec4 s = texture(uTex, q);
  s.rgb = even(q, s.rgb);
  vec4 n = 0.25 * (texture(uSoftTex, q + uSoftStep * vec2(-0.5, -0.5)) + texture(uSoftTex, q + uSoftStep * vec2(0.5, -0.5))
    + texture(uSoftTex, q + uSoftStep * vec2(-0.5, 0.5)) + texture(uSoftTex, q + uSoftStep * vec2(0.5, 0.5)));
  vec3 c = mix(s.rgb, n.rgb / max(n.a, 0.01), max(smoothstep(0.0, 0.75, n.a), smoothstep(0.02, 0.3, s.a) * smoothstep(0.02, 0.16, n.a)));
  // the film: a breath of grain, a little more in the shade
  float g = hash(gl_FragCoord.xy + fract(uTime * 7.0) * 61.0) - 0.5;
  c += g * (0.032 - 0.014 * dot(c, vec3(0.33))) * uGrain;
  o = vec4(c, 1.0);
}`;
