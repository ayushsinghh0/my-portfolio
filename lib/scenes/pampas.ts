import { type StageConfig, viewport, makeBirds, BIRDS_GLSL, type FrameContext, type Grade } from "@/lib/stage-engine";

/*
  The Home page in light mode: a pastel dream of a landscape. Towering soft cumulus lit pink and peach sail
  slowly across a luminous blue sky; pastel dunes fade away into haze, low mist drifts along the horizon, a
  pink sand path winds off into the distance through golden grass, a lone tree stands far away, and tall
  cream pampas plumes rise in the foreground. Only the grass answers the pointer: blades and plumes bow away
  from where it passes and spring back. Scrolling turns the light from a bright noon to a golden afternoon
  and a soft rose dusk.

  The clouds are real volumes: they are lit by a light march toward the sun once, when the scene starts,
  into a wrapping panorama a few tiles at a time, so drawing them each frame costs one texture read. The
  grass and the plumes are real geometry, thousands of instanced blades swaying in the vertex shader under
  the same camera as the painted backdrop. Everything is drawn here, by code.
*/

// ---------------------------------------------------------------- the world

const CAM_H = 1.0;
const DEG = Math.PI / 180;
/** the cloud panorama: this much azimuth, wrapping, from just under the horizon to above the top of the view */
const SPAN = 2.6;
const EL0 = -0.03;
/** how fast the clouds sail, radians a second */
const DRIFT = 0.0035;
const MAXC = 40;
const TR = 12;
const WIND = (() => {
  const x = 0.92;
  const z = -0.36;
  const l = Math.hypot(x, z);
  return [x / l, z / l];
})();
const norm3 = (x: number, y: number, z: number) => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};
/** the sun on every cloud, in that cloud's own frame: from the left, high and a little behind the eye */
const SUN_CLOUD = norm3(-0.82, 0.46, -0.2);
/** where the sky glows: off to the upper left */
const SUN_SKY = norm3(-0.82, 0.4, -0.42);
/** the same light, as the grass sees it */
const SUN_GROUND = norm3(-0.8, 0.5, 0.2);

/** the lens for a screen shape: a wider view on tall screens; the horizon always sits at 40% of the height */
function lens(aspect: number) {
  const tanY = Math.max(Math.tan(24 * DEG), Math.tan(19 * DEG) / aspect);
  const pitch = Math.atan(0.2 * tanY);
  return { tanY, sp: Math.sin(pitch), cp: Math.cos(pitch), top: pitch + Math.atan(tanY) };
}

// the path across the ground, z forward from the eye; the backdrop and the planting share it
const pathX = (z: number) => (0.4 + 0.05 * z) * Math.sin(0.14 * z + 2.14) + 0.25 * Math.sin(0.37 * z + 0.5);
const pathW = (z: number) => 0.58 + 0.07 * Math.sin(0.31 * z + 1.0);

// ---------------------------------------------------------------- the backdrop: sky, clouds, dunes, ground

const FRAG = /* glsl */ `
${BIRDS_GLSL}
uniform sampler2D uClouds;
uniform vec4 uCloudMap;     // azimuth at the panorama's left edge (drifting), 1 / its span, elevation at its foot, 1 / its height
uniform float uCloudAmt;    // 0 until the clouds are baked, then fading in
uniform vec2 uCloudTexel;
uniform vec4 uCam;          // tan of half the vertical view, sin and cos of the pitch, the eye's sideways drift
uniform vec3 uSunDir;
uniform vec3 uZen;
uniform vec3 uSky;
uniform vec3 uHor;
uniform vec3 uHaze;
uniform vec3 uSunCol;
uniform vec3 uCSun;         // the sunlit tops: white touched with pink
uniform vec3 uCPeach;       // the half-lit sun side: warm peach
uniform vec3 uCAmb;         // the deep shade: cool blue-lilac
uniform vec3 uCBounce;      // the undersides, lit by the warm ground
uniform vec4 uCMix;         // sunlight, sky light, light from below, haze low on the sky
uniform vec3 uFar;
uniform vec3 uMid;
uniform vec3 uNear;
uniform vec3 uSand;
uniform vec3 uGold;
uniform vec3 uGoldDark;
uniform vec3 uTree;

const float CAM_H = ${CAM_H.toFixed(2)};
const float TREE_A = 0.478;

float pathX(float z){ return (0.4 + 0.05 * z) * sin(0.14 * z + 2.14) + 0.25 * sin(0.37 * z + 0.5); }
float pathW(float z){ return 0.58 + 0.07 * sin(0.31 * z + 1.0); }
float hs1(float n){ return fract(sin(n) * 43758.5453); }

vec3 rayDir(vec2 s){
  float x = s.x * 2.0 * uCam.x;
  float y = (s.y - 0.5) * 2.0 * uCam.x;
  return normalize(vec3(x, uCam.y + y * uCam.z, -uCam.z + y * uCam.y));
}

vec3 skyCol(vec3 rd){
  float e = max(rd.y, 0.0);
  vec3 c = mix(uHor, uSky, smoothstep(0.0, 0.2, e));
  c = mix(c, uZen, smoothstep(0.1, 0.66, e));
  float sd = max(dot(rd, uSunDir), 0.0);
  c += uSunCol * (pow(sd, 3.0) * 0.1 + pow(sd, 16.0) * 0.16);
  c = mix(c, uHaze, exp(-e * 24.0) * 0.82);
  return c;
}

vec3 addClouds(vec3 c, vec3 rd, float az, float el){
  if (uCloudAmt <= 0.0) return c;
  vec2 uv = vec2((az - uCloudMap.x) * uCloudMap.y, (el - uCloudMap.z) * uCloudMap.w);
  if (uv.y <= 0.0 || uv.y >= 1.0) return c;
  // the heaps churn, very slowly
  vec2 w = uv * vec2(70.0, 18.0);
  uv.x += (nz(w + uTime * vec2(0.05, 0.03)) - 0.5) * 0.0005;
  uv.y += (nz(w + vec2(17.0, 5.0) - uTime * vec2(0.04, 0.05)) - 0.5) * 0.002;
  vec4 k = texture2D(uClouds, uv);
  float fade = uCloudAmt * smoothstep(1.0, 0.9, uv.y);
  float A = k.a * fade;
  if (A < 0.002) return c;
  // how much sun reaches this part: the brightest tops near white, the half-lit sun side peach,
  // and the sky's blue-lilac taking over only in the deep shade
  float s = k.r / max(k.a, 1e-3);
  vec3 sunT = mix(uCPeach, uCSun, smoothstep(0.45, 0.95, s));
  float sd = max(dot(rd, uSunDir), 0.0);
  vec3 col = sunT * k.r * uCMix.x * (1.0 + 0.3 * pow(sd, 4.0));
  col += uCAmb * k.g * uCMix.y * (1.0 - 0.75 * s);
  col += uCBounce * k.b * uCMix.z;
  // the thin edges toward the sun shine
  col += uCSun * k.r * pow(1.0 - k.a, 2.0) * pow(sd, 3.0) * 0.6;
  col *= fade;
  // low on the sky, toward the horizon, the far heaps melt into the haze
  float hz = exp(-max(el, 0.0) * 14.0) * uCMix.w;
  col = mix(col, mix(uHaze, uHor, 0.4) * A, hz);
  return c * (1.0 - A) + col;
}

float ridge(float x, float row){
  float n = nz(vec2(x, row)) * 0.6 + nz(vec2(x * 2.3, row + 19.0)) * 0.28 + nz(vec2(x * 5.1, row + 43.0)) * 0.12;
  return smoothstep(0.18, 0.92, n);
}
float crest(float a, float freq, float row, float lo, float amp){ return lo + amp * ridge(a * freq, row); }

// one range of dunes, lit from the left, hazier toward its foot
vec3 dunes(vec3 c, float a, float e, float px, float freq, float row, float lo, float amp, vec3 col, float haze, float soft){
  float h = crest(a, freq, row, lo, amp);
  if (e > h + px * soft * 2.0) return c;
  float slope = (crest(a + 0.004, freq, row, lo, amp) - h) / 0.004;
  // a lower dune standing in front within the same range, so the faces are not one flat sheet
  float hi = lo + amp * 0.62 * ridge(a * freq * 1.7 + 3.1, row + 5.0);
  if (e < hi) {
    slope = (lo + amp * 0.62 * ridge((a + 0.004) * freq * 1.7 + 3.1, row + 5.0) - hi) / 0.004;
    h = hi + amp * 0.12;
  }
  float lit = smoothstep(-0.6, 0.6, slope);
  float below = (h - e) / max(amp, 1e-4);
  // the faces toward the light are warm and bright, the others a soft lilac shade
  vec3 k = mix(col * vec3(0.76, 0.74, 0.9), col * 1.1 + uSunCol * 0.05, lit);
  k += uSunCol * 0.08 * exp(-below * 6.0) * lit;
  k = mix(k, uHaze, clamp(haze + (1.0 - exp(-below * 1.2)) * 0.3, 0.0, 1.0));
  return mix(c, k, smoothstep(h + px * soft, h - px * soft, e));
}

// fog lying at the foot of a range, in the hollow before the next one, drifting
vec3 hollowFog(vec3 c, float a, float e, float lo, float thick, float amt){
  float f = exp(-max(e - lo, 0.0) / thick);
  if (f < 0.01) return c;
  float n = fbm3(vec2(a * 6.0 - uTime * 0.008, e * 90.0 + lo * 50.0));
  return mix(c, uHaze * 1.02, clamp(f * amt * (0.55 + 0.6 * n), 0.0, 1.0));
}

// a lone tree far away on the dunes, half lost in the haze
vec3 tree(vec3 c, float a, float e, float px){
  float base = crest(TREE_A, 8.0, 37.0, 0.0, 0.02) - 0.0012;
  float H = 0.027;
  vec2 q = vec2(a - TREE_A, e - base) / H;
  if (abs(q.x) > 0.9 || q.y < -0.25 || q.y > 1.15) return c;
  float pq = px / H;
  // its shadow on the grass
  c *= 1.0 - 0.1 * smoothstep(0.55, 0.0, length(vec2(q.x - 0.22, q.y * 5.0))) * step(q.y, 0.04);
  float tx = abs(q.x - q.y * 0.07 + 0.01) - 0.032 * (1.0 - 0.45 * q.y);
  float trunk = smoothstep(pq, -pq, tx) * smoothstep(0.62, 0.55, q.y) * step(-0.03, q.y);
  float d1 = length((q - vec2(-0.04, 0.7)) / vec2(0.5, 0.3));
  float d2 = length((q - vec2(0.24, 0.6)) / vec2(0.34, 0.24));
  float d3 = length((q - vec2(-0.32, 0.57)) / vec2(0.3, 0.2));
  float d = min(min(d1, d2), d3) - 1.0;
  d += (nz(q * 24.0 + 4.0) - 0.5) * 0.4 + (nz(q * 9.0 + 1.0) - 0.5) * 0.3;
  float crown = smoothstep(pq * 4.0, -pq * 4.0, d);
  vec3 k = uTree * (0.78 + 0.45 * smoothstep(0.35, -0.45, q.x) * smoothstep(0.35, 0.85, q.y));
  // hazier toward its foot, where the mist lies
  float hz = mix(0.66, 0.5, smoothstep(0.0, 0.9, q.y));
  k = mix(k, uHaze, hz);
  c = mix(c, mix(uTree * 0.75, uHaze, 0.66), trunk);
  return mix(c, k, crown);
}

vec3 ground(vec3 rd, float px){
  float dy = max(-rd.y, 1e-4);
  float t = CAM_H / dy;
  vec2 g = vec2(uCam.w + rd.x * t, -rd.z * t);
  float fl = t * px;
  float fd = fl / dy;
  float detail = smoothstep(0.9, 0.15, fd);
  // golden grass, in patches of blonde and honey, a little olive, and shadowed clumps
  float n1 = fbm3(g * vec2(0.21, 0.13) + 3.0);
  vec3 c = mix(uGoldDark, uGold, smoothstep(0.3, 0.75, n1));
  c = mix(c, c * vec3(0.82, 0.9, 0.62), smoothstep(0.62, 0.82, fbm3(g * vec2(0.34, 0.2) + 17.0)) * 0.45);
  c *= mix(1.0, 0.88 + 0.24 * nz(g * vec2(1.6, 0.7) + 11.0), detail);
  // seen low across the field, the lit tops of the grass take over
  c = mix(c, uGold * 1.1 + uSunCol * 0.05, smoothstep(6.0, 40.0, t) * 0.55);
  // between the near blades the ground lies in shade
  c *= mix(0.58, 1.0, smoothstep(2.5, 12.0, t));
  // the path, its edges overgrown
  float pc = pathX(g.y);
  float w = pathW(g.y);
  float ragged = (fbm3(g * vec2(2.6, 1.3)) - 0.5) * 0.55 * smoothstep(0.5, 0.08, fd);
  float across = (g.x - pc) / w;
  float dx = abs(across) + ragged;
  float aa = fl * 2.5 / w + 0.02;
  float on = smoothstep(1.0 + aa, 1.0 - aa, dx);
  if (on > 0.0) {
    // pale, dry sand down the middle where it is walked; deeper, damper and rosier toward the margins
    vec3 sand = uSand * (0.92 + 0.12 * fbm3(g * vec2(0.6, 0.4) + 5.0));
    sand *= mix(1.07, 0.88, smoothstep(0.15, 1.0, abs(across)));
    sand = mix(sand, sand * vec3(0.94, 0.88, 0.9), smoothstep(0.5, 1.0, abs(across)));
    sand *= 1.0 + (nz(g * vec2(3.0, 1.6) + 31.0) - 0.5) * 0.08 * detail;
    // two worn wheel tracks, packed a little darker and smoother
    float rut = exp(-pow((abs(across) - 0.44) / 0.09, 2.0)) * (0.6 + 0.4 * nz(g * vec2(1.0, 0.3) + 7.0));
    sand *= 1.0 - 0.13 * rut;
    sand *= 1.0 + 0.04 * exp(-pow(across / 0.2, 2.0));
    // fine ripples laid by the wind: sinuous crests, lit on one side, smoothed in the tracks
    float ph = g.y * 30.0 + sin(g.x * 3.1 + g.y * 1.3) * 3.4 + (nz(g * vec2(2.3, 2.9)) - 0.5) * 7.0 + g.x * 4.0;
    float crestl = smoothstep(0.55, 1.0, sin(ph)) - 0.6 * smoothstep(0.2, 0.85, sin(ph - 1.1));
    sand *= 1.0 + 0.06 * crestl * smoothstep(0.03, 0.006, fd) * (1.0 - 0.7 * rut);
    // footprints near the eye, staggered down the middle, each a shallow dip shaded on its sunward wall
    if (t < 7.0) {
      float cellN = floor(g.y / 0.46);
      float sideF = mod(cellN, 2.0) * 2.0 - 1.0;
      vec2 fp = vec2(pc + sideF * 0.08 + (hs1(cellN * 1.3) - 0.5) * 0.1, (cellN + 0.5) * 0.46 + (hs1(cellN * 2.7) - 0.5) * 0.12);
      vec2 dq = vec2((g.x - fp.x) / 0.06, (g.y - fp.y) / 0.15);
      float r = length(dq);
      float print = smoothstep(1.0, 0.3, r) * step(0.45, hs1(cellN * 4.1)) * smoothstep(7.0, 3.5, t) * (0.5 + 0.5 * hs1(cellN * 7.7));
      sand *= 1.0 - print * (0.012 + 0.025 * clamp(-dq.x, 0.0, 1.0)) + print * 0.02 * clamp(dq.x, 0.0, 1.0);
    }
    // pebbles near the eye, each with its lit side and its small shadow
    if (t < 5.5) {
      vec2 cg = g / 0.16;
      vec2 ci = floor(cg);
      float hp = hs1(dot(ci, vec2(12.9898, 78.233)));
      if (hp > 0.86) {
        vec2 ctr = ci + 0.2 + 0.6 * vec2(hs1(hp * 31.0), hs1(hp * 57.0));
        float pr = 0.06 + 0.1 * hs1(hp * 91.0);
        vec2 pd = (cg - ctr);
        float pa = fl / 0.16 * 1.5;
        float stone = smoothstep(pr + pa, pr - pa, length(pd * vec2(1.0, 0.8)));
        float shadow = smoothstep(pr * 1.5, pr * 0.5, length((pd - vec2(pr * 0.6, 0.0)) * vec2(1.0, 0.8))) * (1.0 - stone);
        vec3 sc = uSand * vec3(0.9, 0.86, 0.87) * (0.9 + 0.25 * smoothstep(pr, -pr, pd.x));
        sand *= 1.0 - 0.1 * shadow;
        sand = mix(sand, sc, stone * smoothstep(1.0, 0.7, abs(across)));
      }
    }
    // the grass shades the margins, and sand spills in among its roots
    sand *= 1.0 - 0.2 * smoothstep(0.55, 1.05, dx);
    sand = mix(sand, uSand * 1.05, smoothstep(10.0, 50.0, t) * 0.5);
    c = mix(c, sand, on);
  }
  // low fog drifting over the far field
  float ff = smoothstep(9.0, 42.0, t);
  float fn = fbm3(vec2(g.x * 0.06 - uTime * 0.012, g.y * 0.035 + 2.0));
  c = mix(c, uHaze * 1.02, ff * (0.18 + 0.4 * smoothstep(0.3, 0.8, fn)));
  return mix(c, uHaze, clamp(1.0 - exp(-t / 95.0), 0.0, 1.0) * 0.9);
}

// low mist drifting along the horizon
vec3 mist(vec3 c, float a, float e){
  float m = (e - 0.006) / 0.022;
  float band = exp(-m * m);
  if (band < 0.01) return c;
  float w = fbm3(vec2(a * 7.0 - uTime * 0.012, e * 80.0 + a * 2.0));
  return mix(c, uHaze * 1.02, band * (0.28 + 0.5 * smoothstep(0.35, 0.85, w)));
}

void main(){
  vec2 s = sceneCoord();
  vec3 rd = rayDir(s);
  float az = atan(rd.x, -rd.z);
  float el = asin(clamp(rd.y, -1.0, 1.0));
  float px = 2.0 * uCam.x / uRes.y;
  vec3 col = uHaze;
  if (el > -0.003) {
    col = skyCol(rd);
    col = addClouds(col, rd, az, el);
    col = drawBirds(s, col, uZen * 0.4 + vec3(0.08, 0.05, 0.1), 0.5);
    // the dunes roll back range behind range, paler and hazier with distance, fog in every hollow
    if (el < 0.14) {
      col = dunes(col, az, el, px, 1.5, 5.0, 0.012, 0.1, mix(uFar, uHaze, 0.2), 0.48, 2.6);
      col = hollowFog(col, az, el, 0.012, 0.014, 0.62);
      col = dunes(col, az, el, px, 2.6, 11.0, 0.008, 0.075, uFar, 0.32, 1.9);
      col = hollowFog(col, az, el, 0.008, 0.011, 0.58);
      col = dunes(col, az, el, px, 3.7, 17.0, 0.005, 0.055, mix(uFar, uMid, 0.5), 0.2, 1.6);
      col = hollowFog(col, az, el, 0.005, 0.008, 0.55);
      col = dunes(col, az, el, px, 5.4, 23.0, 0.003, 0.04, uMid, 0.1, 1.3);
      col = hollowFog(col, az, el, 0.003, 0.006, 0.5);
      col = dunes(col, az, el, px, 8.0, 37.0, 0.0, 0.02, uNear, 0.05, 1.0);
      col = tree(col, az, el, px);
    }
  }
  if (el < 0.003) {
    vec3 g = ground(rd, px);
    col = mix(g, col, smoothstep(-0.003, 0.003, el));
  }
  col = mist(col, az, el);
  gl_FragColor = vec4(finish(col), 1.0);
}
`;

// ---------------------------------------------------------------- the clouds, baked once

const SCREEN_VS = /* glsl */ `#version 300 es
const vec2 P[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
void main() { gl_Position = vec4(P[gl_VertexID], 0.0, 1.0); }`;

const BAKE_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler3D uN3;
uniform vec4 uMap;          // azimuth at the left edge, span, elevation at the foot, at the top
uniform vec2 uSize;
uniform vec3 uSun;
uniform vec4 uA[${MAXC}];   // azimuth, distance, height of the base, seed
uniform vec4 uB[${MAXC}];   // half width, height / width, depth / width, how ragged
uniform int uCount;
out vec4 outColor;

const float SIG = 64.0;     // how thick a cloud is to the eye: its surface is crisp
const float SIGL = 10.0;    // and to the sun
const float HZ = 500.0;     // the air in between, thin here: the haze is laid on by elevation when drawn

vec4 L[10];
float gHr, gVy, gShear;

float n3(vec3 p){
  vec3 i = floor(p);
  vec3 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return texture(uN3, (i + f + 0.5) * 0.015625).r;
}
float h1(float n){ return fract(sin(n) * 43758.5453); }

// the cloud's big forms: a heap of soft masses, rising narrower toward the top
void heap(float seed, float hr){
  for (int i = 0; i < 10; i++) {
    float k = float(i);
    float fi = k / 9.0;
    float r1 = h1(seed + k * 7.13), r2 = h1(seed + k * 3.71 + 1.3), r3 = h1(seed + k * 5.19 + 2.7), r4 = h1(seed + k * 9.7 + 4.1);
    float y = hr * (0.16 + 0.66 * pow(fi, 0.85) * (0.8 + 0.3 * r1));
    float x = (r2 - 0.5) * mix(1.05, 0.8, fi);
    float z = (r3 - 0.5) * 0.55;
    float r = mix(0.3, 0.5, clamp(hr, 0.0, 1.0)) * (1.0 - 0.42 * fi) * (0.62 + 0.65 * r4);
    L[i] = vec4(x, y, z, r);
  }
}
float masses(vec3 q){
  float s = 0.0;
  for (int i = 0; i < 10; i++) {
    vec3 d = (q - L[i].xyz) / (L[i].w * vec3(1.0, gVy, 0.9));
    s += exp(-dot(d, d) * 1.7);
  }
  return s;
}
vec3 n3v(vec3 p){ return vec3(n3(p), n3(p + vec3(17.3, 5.1, 9.7)), n3(p + vec3(3.9, 21.4, 13.2))) - 0.5; }
// the forms: masses warped into lumpy heaps over a level, gently uneven base that rounds up into them,
// then worn at the surface into cauliflower billows, rounded swellings parted by creases, at three scales
float density(vec3 q, float seed, float ero, bool fine){
  q.x -= q.y * gShear;
  vec3 so = vec3(seed * 0.37, seed * 0.11, seed * 0.23);
  vec3 qw = q + n3v(q * 2.1 + so) * 0.3;
  float bq = q.y + (n3(q * vec3(2.4, 1.0, 2.4) + so + 3.0) - 0.5) * 0.12;
  float base = smoothstep(-0.03, 0.2 + 0.08 * gHr, bq);
  float d = (masses(qw) - 0.34) * base - 0.14 * (1.0 - base);
  if (d < -0.3) return 0.0;
  vec3 w = q * 5.2 + so * 1.7;
  float b = 0.0, amp = 0.5, sum = 0.0;
  for (int o = 0; o < 3; o++) {
    if (!fine && o > 0) break;
    float n = n3(w) * 2.0 - 1.0;
    b += amp * sqrt(n * n + 0.006);
    sum += amp;
    w = w * 2.21 + vec3(1.7, 3.1, 0.9);
    amp *= 0.38;
  }
  // more worn low down, rounder up top; the billows only near the surface, so no stray puffs float off
  float hf = clamp(q.y / (gHr + 0.1), 0.0, 1.0);
  float rag = mix(1.35, 0.9, hf);
  float near = smoothstep(-0.2, 0.02, d);
  return clamp((d + (b - 0.36 * sum) * ero * 1.05 * rag * near) * 12.0, 0.0, 1.0);
}
float toSun(vec3 q, float seed, float ero){
  float od = 0.0, st = 0.016, t = 0.004;
  for (int j = 0; j < 6; j++) {
    t += st;
    od += density(q + uSun * t, seed, ero, false) * st;
    st *= 1.7;
  }
  return od;
}

void main(){
  vec2 uv = gl_FragCoord.xy / uSize;
  float az = uMap.x + uv.x * uMap.y;
  float el = mix(uMap.z, uMap.w, uv.y);
  float ce = cos(el), se = sin(el);
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 acc = vec3(0.0);
  float A = 0.0, T = 1.0;
  for (int k = 0; k < ${MAXC}; k++) {
    if (k >= uCount || T < 0.02) break;
    vec4 a = uA[k];
    vec4 b = uB[k];
    float W = b.x, hr = b.y;
    float da = az - a.x;
    vec3 rd = vec3(sin(da) * ce, se, -cos(da) * ce);
    vec3 o = vec3(0.0, -a.z / W, a.y / W);
    vec3 inv = 1.0 / (rd + vec3(1e-6));
    vec3 t0 = (vec3(-1.25, -0.08, -b.z) - o) * inv;
    vec3 t1 = (vec3(1.25, hr * 1.15 + 0.22, b.z) - o) * inv;
    vec3 tn3 = min(t0, t1), tf3 = max(t0, t1);
    float tn = max(max(tn3.x, tn3.y), max(tn3.z, 0.0));
    float tf = min(min(tf3.x, tf3.y), tf3.z);
    if (tf <= tn) continue;
    gHr = hr;
    gVy = clamp(hr * 1.5, 0.55, 1.0);
    gShear = (h1(a.w * 1.31) - 0.4) * 0.35;
    heap(a.w, hr);
    // find the cloud in long strides, then step back and go through its surface in short ones
    float dc = (tf - tn) / 40.0;
    float df = dc * 0.3;
    float dt = dc;
    float t = tn + dc * jit;
    bool inside = false;
    for (int i = 0; i < 110; i++) {
      if (t > tf) break;
      vec3 q = o + rd * t;
      float dn = density(q, a.w, b.w, true);
      if (dn > 0.002) {
        if (!inside) {
          inside = true;
          t = max(tn, t - dc) + df * jit;
          dt = df;
          continue;
        }
        float al = 1.0 - exp(-dn * SIG * dt);
        float od = toSun(q, a.w, b.w);
        // sunlight, straight through and scattered on and on inside the cloud
        float sun = (exp(-od * SIGL) + 0.45 * exp(-od * SIGL * 0.25) + 0.22 * exp(-od * SIGL * 0.07)) / 1.67;
        float hf = clamp(q.y / (hr + 0.1), 0.0, 1.0);
        float sky = mix(0.4, 1.0, smoothstep(0.0, 0.9, hf));
        float below = (1.0 - hf) * (1.0 - hf);
        float w = T * al * exp(-t * W / HZ);
        acc += w * vec3(sun, sky, below);
        A += w;
        T *= 1.0 - al;
        if (T < 0.02) break;
      }
      t += dt;
    }
  }
  outColor = vec4(acc, A);
}`;

// the cloudscape, by angle (degrees): azimuth, elevation of the base, half width, then height / width,
// depth / width, how ragged, and how far off (for the order they stand in)
type CloudSpec = [number, number, number, number, number, number, number];
const CLOUDS: CloudSpec[] = [
  // a bank of towering heaps rising from behind the far dunes
  [30, 1.0, 14, 1.4, 0.7, 1.0, 90],
  [-33, 1.2, 12, 1.15, 0.7, 1.0, 92],
  [6, 0.8, 11, 0.85, 0.65, 1.05, 95],
  [-58, 1.0, 11, 1.0, 0.7, 1.0, 94],
  [55, 1.1, 11, 1.0, 0.7, 1.0, 93],
  [-12, 1.3, 9, 0.75, 0.65, 1.05, 96],
  [73, 1.0, 9, 0.8, 0.65, 1.05, 97],
  // lower heaps in front of them
  [17, 0.4, 7, 0.55, 0.6, 1.15, 70],
  [-22, 0.5, 7, 0.5, 0.6, 1.15, 72],
  [43, 0.4, 7, 0.55, 0.6, 1.15, 71],
  [-45, 0.5, 7, 0.5, 0.6, 1.15, 73],
  [-3, 0.3, 8, 0.42, 0.6, 1.2, 68],
  [-70, 0.4, 7, 0.5, 0.6, 1.15, 70],
  // smaller heaps sailing higher
  [-20, 11, 4.5, 0.55, 0.6, 1.1, 40],
  [16, 14, 4, 0.5, 0.6, 1.1, 38],
  [47, 10, 5, 0.5, 0.6, 1.1, 42],
  [-49, 13, 4.5, 0.5, 0.6, 1.1, 41],
  [66, 15, 3.5, 0.45, 0.6, 1.15, 39],
  // and a few small ones high up, seen on tall screens
  [-4, 21, 3.5, 0.42, 0.6, 1.15, 24],
  [31, 25, 3, 0.4, 0.6, 1.15, 22],
  [-37, 23, 3.5, 0.4, 0.6, 1.15, 23],
  [58, 30, 3, 0.4, 0.6, 1.15, 20],
  [-63, 28, 3.5, 0.4, 0.6, 1.15, 21],
  [11, 35, 3, 0.36, 0.6, 1.2, 18],
];

function cloudSet() {
  type C = { az: number; d: number; alt: number; w: number; hr: number; dep: number; ero: number; seed: number };
  const all: C[] = [];
  CLOUDS.forEach((c, i) => {
    const d = c[6];
    const one: C = {
      az: c[0] * DEG, d, alt: d * Math.tan(c[1] * DEG), w: d * Math.tan(c[2] * DEG),
      hr: c[3], dep: c[4], ero: c[5], seed: 3.1 + i * 17.37,
    };
    all.push(one);
    const half = Math.atan((one.w * 1.25) / one.d) + 0.02;
    if (one.az - half < -SPAN / 2) all.push({ ...one, az: one.az + SPAN });
    if (one.az + half > SPAN / 2) all.push({ ...one, az: one.az - SPAN });
  });
  all.sort((p, q) => p.d - q.d);
  const n = Math.min(MAXC, all.length);
  const a = new Float32Array(MAXC * 4);
  const b = new Float32Array(MAXC * 4);
  for (let i = 0; i < n; i++) {
    const c = all[i];
    a.set([c.az, c.d, c.alt, c.seed], i * 4);
    b.set([c.w, c.hr, c.dep, c.ero], i * 4);
  }
  return { a, b, n };
}

// ---------------------------------------------------------------- the grass and the plumes

const CAMERA = /* glsl */ `
uniform vec3 uEye;
uniform vec4 uLens;     // sin and cos of the pitch, tan of half the vertical view, aspect
uniform float uView;
uniform float uFog;
// a point to the clip space of the backdrop's camera; sc is where it shows, in the engine's scene units
vec4 toClip(vec3 p, out vec2 sc){
  vec3 d = p - uEye;
  float cy = d.y * uLens.y + d.z * uLens.x;
  float cz = max(d.y * uLens.x - d.z * uLens.y, 1e-3);
  sc = vec2(d.x, cy) / (cz * 2.0 * uLens.z) + vec2(0.0, 0.5);
  return vec4((sc.x - uView) * 2.0 / uLens.w * cz, (sc.y * 2.0 - 1.0) * cz, cz * 1.0005 - 0.2, cz);
}
float fogAt(float dist){ return clamp(1.0 - exp(-pow(dist / uFog, 1.3)), 0.0, 0.88); }
`;

const WIND_GLSL = /* glsl */ `
uniform float uTime;
uniform sampler2D uNoise;
uniform vec2 uWindDir;
uniform float uGust;
uniform vec4 uTrailP[${TR}];   // x, y on screen (scene units), radius, age
uniform vec4 uTrailV[${TR}];   // velocity x, y, strength, -
uniform vec4 uTrailBox;

float sn(vec2 p){
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return texture(uNoise, (i + f + 0.5) / 256.0).r;
}
// the field's own breeze: gusts rolling across it and a small tremble in each stem
vec2 sway(vec2 p, float stiff){
  float g = sn(p * 0.32 - uWindDir * uTime * 0.55);
  float g2 = sn(p * 1.3 + vec2(31.7, 11.3) - uWindDir * uTime * 1.7);
  float roll = 0.5 + 0.5 * sin(dot(p, uWindDir) * 0.8 - uTime * 1.3 + g * 3.0);
  float s = 0.05 + 0.28 * g * g + 0.09 * g2 + 0.12 * roll * g + uGust * 0.25 * g;
  float flutter = sin(uTime * (2.4 + stiff * 1.3) + p.x * 13.0 + p.y * 7.0) * 0.035;
  return (uWindDir * s + vec2(-uWindDir.y, uWindDir.x) * flutter) * stiff;
}
// the pointer's wind, where the plant shows on screen: each stroke pushes along it and out from it,
// and dies away with a springy wobble
vec2 pushed(vec2 s, float stiff){
  vec2 acc = vec2(0.0);
  if (s.x < uTrailBox.x || s.y < uTrailBox.y || s.x > uTrailBox.z || s.y > uTrailBox.w) return acc;
  for (int i = 0; i < ${TR}; i++) {
    vec4 a = uTrailP[i];
    vec4 v = uTrailV[i];
    if (v.z <= 0.001) continue;
    vec2 d = s - a.xy;
    float f = exp(-dot(d, d) / (a.z * a.z));
    float env = exp(-a.w * 1.45) * (1.0 + 0.5 * sin(a.w * 7.5));
    vec2 away = d / (length(d) + 0.02);
    acc += (v.xy * 0.9 + away * (0.35 + 0.3 * length(v.xy))) * (f * env * v.z);
  }
  return vec2(acc.x, -acc.y * 0.6) * stiff;
}
vec2 bendAt(vec2 base, float h, float stiff, float lean, float yaw){
  vec2 b = vec2(cos(yaw), sin(yaw)) * lean + sway(base, stiff);
  vec2 sc;
  toClip(vec3(base.x, h * 0.7, base.y), sc);
  b += pushed(sc, 1.0);
  float l = length(b);
  return l > 1.35 ? b / l * 1.35 : b;
}
// a point on a bowed stem, t from the root (0) to the tip (1)
vec3 stemPoint(vec2 base, vec2 b, float h, float t){
  float bl = length(b);
  vec2 off = b * h * (0.3 * t + 0.7 * t * t);
  float y = h * t * (1.0 - 0.36 * bl * bl * t);
  return vec3(base.x + off.x, max(y, 0.0), base.y + off.y);
}
`;

const BLADE_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aVert;    // t along the blade, side
layout(location = 1) in vec4 aBlade;   // x, z, height, width
layout(location = 2) in vec4 aLook;    // yaw, stiffness, shade, kind * 2 + lean (kind: 0 grass, 1 plume stalk, 2 plume leaf)
uniform vec3 uSun3;
${CAMERA}
${WIND_GLSL}
out float vT;
out float vShade;
out float vKind;
out float vFog;
out float vLit;
out float vClump;
out float vPatch;
out float vRoot;
void main() {
  float t = aVert.x;
  vec2 base = aBlade.xy;
  float kind = floor(aLook.w * 0.5);
  float lean = aLook.w - kind * 2.0;
  vec2 b = bendAt(base, aBlade.z, aLook.y, lean, aLook.x);
  vec3 p = stemPoint(base, b, aBlade.z, t);
  // blades turn partly toward the eye, so none vanish edge-on
  vec2 toCam = normalize(uEye.xz - base + 1e-4);
  vec2 across = normalize(mix(vec2(-sin(aLook.x), cos(aLook.x)), vec2(-toCam.y, toCam.x), 0.6));
  float dist = length(uEye - p);
  float w = aBlade.w * pow(1.0 - t * 0.98, 0.85) * max(1.0, dist / 9.0);
  p.xz += across * w * aVert.y;
  vec2 sc;
  gl_Position = toClip(p, sc);
  vT = t;
  vShade = aLook.z;
  vKind = kind;
  // the haze, thicker low down where the fog lies over the field
  vFog = clamp(fogAt(dist) * mix(1.3, 0.85, smoothstep(0.0, 0.5, p.y)), 0.0, 0.9);
  vec2 lean2 = b + vec2(1e-3, 0.0);
  vLit = 0.5 + 0.5 * dot(normalize(lean2), normalize(uSun3.xz)) * min(1.0, length(lean2) * 2.5);
  // clumps in shadow, and broad drifts of blonde and honey
  vClump = sn(base * 0.9 + vec2(7.3, 1.1));
  vPatch = sn(base * 0.16 + vec2(3.7, 9.2));
  // short blades are open to the light right down to the ground; tall ones shade their own feet
  vRoot = mix(0.8, 0.5, smoothstep(0.12, 0.5, aBlade.z));
}`;

const BLADE_FS = /* glsl */ `#version 300 es
precision mediump float;
in float vT;
in float vShade;
in float vKind;
in float vFog;
in float vLit;
in float vClump;
in float vPatch;
in float vRoot;
uniform vec3 uBase;
uniform vec3 uMid;
uniform vec3 uTip;
uniform vec3 uDry;
uniform vec3 uStalk;
uniform vec3 uLeaf;
uniform vec3 uSunCol;
uniform vec3 uFogCol;
uniform vec3 uMul;
uniform vec3 uAdd;
uniform vec2 uRes;
out vec4 outColor;
void main() {
  float t = vT;
  vec3 c = mix(uBase, uMid, smoothstep(0.0, 0.5, t));
  c = mix(c, uTip, smoothstep(0.45, 1.0, t));
  // a share of the strands are drier and darker, a few paler, which gives the field its depth
  float dry = step(0.7, fract(vShade * 3.17));
  c = mix(c, uDry * (0.8 + 0.4 * t), dry * 0.65);
  float pale = step(0.9, fract(vShade * 5.31));
  c = mix(c, uTip * 1.04, pale * 0.5 * smoothstep(0.2, 1.0, t));
  c *= 0.86 + 0.28 * fract(vShade * 13.7);
  // blonde and honey in broad drifts, and here and there a little olive still in the stems
  float hc = fract(vShade * 7.31);
  c *= mix(vec3(1.07, 1.05, 1.0), vec3(1.0, 0.85, 0.64), smoothstep(0.35, 0.7, vPatch * 0.75 + hc * 0.25));
  c = mix(c, c * vec3(0.78, 0.9, 0.56), step(0.9, hc) * (1.0 - 0.5 * smoothstep(0.4, 1.0, t)));
  // pale seed tips on some blades
  c = mix(c, uTip * vec3(1.06, 1.0, 0.95), step(0.86, fract(vShade * 11.3)) * smoothstep(0.8, 0.93, t) * 0.8);
  // clumps standing in their own shadow
  c *= mix(1.0, 0.66, smoothstep(0.58, 0.8, vClump));
  if (vKind > 0.5 && vKind < 1.5) c = mix(uStalk * 0.55, uStalk * 0.92, t);
  if (vKind > 1.5) c = mix(uBase * 1.15, mix(uMid, uLeaf, 0.55), smoothstep(0.0, 0.7, t)) * (0.9 + 0.2 * fract(vShade * 5.1));
  c *= mix(0.86, 1.1, vLit);
  // light coming through the tips
  c += uSunCol * pow(t, 3.0) * 0.16;
  // blades shade each other near the ground
  c *= vRoot + (1.0 - vRoot) * smoothstep(0.0, 0.38, t);
  c = mix(c, uFogCol, vFog);
  c = c * uMul + uAdd;
  vec2 uv = gl_FragCoord.xy / uRes;
  c *= 1.0 - 0.15 * pow(clamp(length((uv - 0.5) * vec2(1.0, 0.85)) * 1.3, 0.0, 1.0), 2.4);
  outColor = vec4(c, 1.0);
}`;

const HEAD_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;  // u along the head 0..1, v across -1..1
layout(location = 1) in vec4 aBlade;   // x, z, height, half width of the head
layout(location = 2) in vec4 aLook;    // yaw, stiffness, shade, layer * 2 + lean
uniform vec3 uSun3;
${CAMERA}
${WIND_GLSL}
out vec2 vUv;
out float vShade;
out float vFog;
out float vLit;
out float vLayer;
out float vSeed;
void main() {
  vSeed = step(aBlade.w, 0.04);
  float layer = floor(aLook.w * 0.5 + 0.001);
  float lean = aLook.w - layer * 2.0;
  vec2 b = bendAt(aBlade.xy, aBlade.z, aLook.y, lean, aLook.x);
  float h = aBlade.z;
  float u = aCorner.x;
  vec3 p = stemPoint(aBlade.xy, b, h, mix(0.66, 1.03, u));
  vec3 axis = normalize(stemPoint(aBlade.xy, b, h, 1.0) - stemPoint(aBlade.xy, b, h, 0.8));
  // the top of a heavy plume nods over, the way it leans
  vec2 bd = (b + vec2(1e-3, 0.0)) / (length(b) + 1e-3);
  float droop = pow(smoothstep(0.5, 1.0, u), 2.0) * h * mix(0.05, 0.02, vSeed);
  p += vec3(bd.x, 0.0, bd.y) * droop - vec3(0.0, droop * 0.7, 0.0);
  vec3 side = normalize(cross(axis, normalize(uEye - p)));
  // three layers make the head full: one broad, two narrower to either side
  float wide = layer < 0.5 ? 1.0 : 0.78;
  float off = layer < 0.5 ? 0.0 : (layer < 1.5 ? -0.3 : 0.3);
  float w = aBlade.w * wide * pow(sin(3.14159 * pow(u, 0.82)), 0.7) * (1.08 - 0.3 * u);
  p += side * w * (aCorner.y + off) + axis * off * aBlade.w * 0.3;
  vec2 sc;
  gl_Position = toClip(p, sc);
  vUv = aCorner;
  vShade = aLook.z;
  vLayer = layer;
  vFog = clamp(fogAt(length(uEye - p)) * 1.1, 0.0, 0.9);
  vLit = 0.5 + 0.5 * dot(side * aCorner.y, uSun3);
}`;

const HEAD_FS = /* glsl */ `#version 300 es
precision mediump float;
in vec2 vUv;
in float vShade;
in float vFog;
in float vLit;
in float vLayer;
in float vSeed;
uniform vec3 uStraw;
uniform vec3 uPlume;
uniform vec3 uPlumeShade;
uniform vec3 uSunCol;
uniform vec3 uFogCol;
uniform vec3 uMul;
uniform vec3 uAdd;
uniform vec2 uRes;
out vec4 outColor;
float hsh(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  float u = vUv.x;
  float av = abs(vUv.y);
  // fine silky fibres sweeping up and out from the spine, uneven in length, spacing and angle; crisp, but
  // never finer than a pixel
  float k = u * (38.0 + 10.0 * vShade) - av * (17.0 + 6.0 * hsh(floor(u * 5.0 + vShade * 9.0))) + vShade * 23.0 + vLayer * 0.37;
  float r = hsh(floor(k) * 1.37 + vShade * 7.1 + vLayer * 3.3);
  float fw = fwidth(k) + 0.02;
  float strand = 1.0 - smoothstep(0.2, 0.2 + fw, abs(fract(k) - 0.5 + (r - 0.5) * 0.5));
  float k2 = k * 2.3 + 0.31;
  float fw2 = fwidth(k2) + 0.02;
  float strand2 = (1.0 - smoothstep(0.14, 0.14 + fw2, abs(fract(k2) - 0.5))) * hsh(floor(k2) * 2.1 + vShade * 3.0);
  float hair = 0.42 + 0.58 * max(strand * (0.5 + 0.5 * r), strand2 * 0.7);
  // each fibre reaches its own distance from the spine, so the outline is feathery
  float tuft = hsh(floor(u * 8.0 + vShade * 17.0 + vLayer * 2.0));
  float reach = 0.5 + 0.28 * tuft + 0.22 * r;
  float body = 1.0 - smoothstep(reach - 0.3, reach, av);
  // a dense, opaque heart, the fibres thinning out toward the edges
  float core = 1.0 - smoothstep(0.24, 0.6, av);
  float a = body * mix(hair, 0.96, core);
  a *= mix(1.0, 0.55, vSeed);
  a *= smoothstep(0.0, 0.08, u) * (1.0 - 0.6 * smoothstep(0.93, 1.0, u));
  a *= vLayer < 0.5 ? 1.0 : 0.85;
  // creamy pink, a touch deeper in the heart on the shaded side
  vec3 c = mix(uPlumeShade, uPlume, 0.62 + 0.38 * vLit);
  c *= 0.92 + 0.12 * r;
  c *= mix(1.0, 0.9, core * (1.0 - vLit));
  c = mix(c, uStraw * (0.72 + 0.22 * vLit), vSeed * 0.95);
  // where the fringe catches the sun it glows
  c += uSunCol * 0.22 * (1.0 - core) * smoothstep(0.45, 1.0, vLit);
  c = mix(c, uFogCol, vFog);
  c = c * uMul + uAdd;
  vec2 q = gl_FragCoord.xy / uRes;
  c *= 1.0 - 0.15 * pow(clamp(length((q - 0.5) * vec2(1.0, 0.85)) * 1.3, 0.0, 1.0), 2.4);
  outColor = vec4(c * a, a);
}`;

// ---------------------------------------------------------------- the light, by scroll

const rgb = (hex: string) => {
  const v = parseInt(hex.slice(1), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
};

const PAL_KEYS = [
  "zen", "sky", "hor", "haze", "sun", "cSun", "cPeach", "cAmb", "cBounce", "far", "mid", "near", "sand", "gold", "goldDark",
  "tree", "base", "bladeMid", "tip", "dry", "stalk", "leaf", "plume", "plumeShade",
] as const;
type PalKey = (typeof PAL_KEYS)[number];
type Palette = Record<PalKey, number[]>;

const pal = (o: Record<PalKey, string>): Palette => {
  const out = {} as Palette;
  for (const k of PAL_KEYS) out[k] = rgb(o[k]);
  return out;
};

const PALETTES: Palette[] = [
  // a bright pastel noon
  pal({
    zen: "#3f88de", sky: "#86bdf0", hor: "#d6e6f5", haze: "#f7e3e6", sun: "#fff4ea",
    cSun: "#fff1ee", cPeach: "#ffcdb8", cAmb: "#aaa6e6", cBounce: "#fbd0cc",
    far: "#e6cde0", mid: "#f0cbbf", near: "#ebc89a", sand: "#f4bdb8", gold: "#dab26c", goldDark: "#866a3a", tree: "#4f6040",
    base: "#6b5530", bladeMid: "#cda55c", tip: "#f3dca4", dry: "#a87d48", stalk: "#e3cfb0", leaf: "#c8ac6c",
    plume: "#fbe6dc", plumeShade: "#cfaaa8",
  }),
  // a golden afternoon
  pal({
    zen: "#4a86d4", sky: "#93bde8", hor: "#f0dcc8", haze: "#fadcc4", sun: "#ffe6bd",
    cSun: "#fff0e2", cPeach: "#ffc49c", cAmb: "#ada4dc", cBounce: "#fbcdb6",
    far: "#e8d0dc", mid: "#f4d0bc", near: "#f0c690", sand: "#f6c0aa", gold: "#e3b060", goldDark: "#8f6a34", tree: "#55603c",
    base: "#73582a", bladeMid: "#d4a250", tip: "#f8dd98", dry: "#b07a40", stalk: "#ecd4ae", leaf: "#d0aa62",
    plume: "#fce4d2", plumeShade: "#d2a89e",
  }),
  // a soft rose dusk
  pal({
    zen: "#6a74c0", sky: "#a89cd6", hor: "#f4c0cc", haze: "#f8c8cc", sun: "#ffc8b4",
    cSun: "#ffe7e2", cPeach: "#ffb6a6", cAmb: "#a296d4", cBounce: "#f8bcc4",
    far: "#d8c0dc", mid: "#e8bcc4", near: "#e4b49c", sand: "#eeb0b0", gold: "#d8a070", goldDark: "#7c5a40", tree: "#58584a",
    base: "#6a4c36", bladeMid: "#c89060", tip: "#f2cfa0", dry: "#a46c4c", stalk: "#e8c8b4", leaf: "#c09468",
    plume: "#fadcd8", plumeShade: "#cca4b2",
  }),
];

const GRADES: Grade[] = [
  { mul: [1, 1, 1], add: [0, 0, 0], warm: 0 },
  { mul: [1.02, 0.99, 0.95], add: [0.01, 0.005, 0], warm: 0.6 },
  { mul: [0.97, 0.93, 0.98], add: [0.02, 0.01, 0.03], warm: 0.3 },
];

function makePalette(): Palette {
  const out = {} as Palette;
  for (const k of PAL_KEYS) out[k] = [0, 0, 0];
  return out;
}

function paletteInto(out: Palette, s: number) {
  const span = PALETTES.length - 1;
  const x = Math.min(span, Math.max(0, s * span));
  const i = Math.min(span - 1, Math.floor(x));
  const f = x - i;
  const k = f * f * (3 - 2 * f);
  const a = PALETTES[i];
  const b = PALETTES[i + 1];
  for (const key of PAL_KEYS) {
    const o = out[key];
    const va = a[key];
    const vb = b[key];
    o[0] = va[0] + (vb[0] - va[0]) * k;
    o[1] = va[1] + (vb[1] - va[1]) * k;
    o[2] = va[2] + (vb[2] - va[2]) * k;
  }
}

// ---------------------------------------------------------------- helpers

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

type Program = { prog: WebGLProgram; u: (name: string) => WebGLUniformLocation | null };

/** compile and link without waiting; check with linked() once the browser says it is done */
function program(gl: WebGL2RenderingContext, vs: string, fs: string): Program {
  const make = (type: number, src: string) => {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    return sh;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, make(gl.VERTEX_SHADER, vs));
  gl.attachShader(prog, make(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(prog);
  const cache = new Map<string, WebGLUniformLocation | null>();
  const u = (name: string) => {
    if (!cache.has(name)) cache.set(name, gl.getUniformLocation(prog, name));
    return cache.get(name) ?? null;
  };
  return { prog, u };
}

function linkError(gl: WebGL2RenderingContext, p: WebGLProgram) {
  if (gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
  const shaders = gl.getAttachedShaders(p) ?? [];
  return shaders.map((s) => gl.getShaderInfoLog(s)).join("\n") || gl.getProgramInfoLog(p) || "link failed";
}

// one mesh, many copies: the shape in attribute 0, each copy's data in attributes 1 and 2
function instanced(gl: WebGL2RenderingContext, shape: Float32Array) {
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  const shapeBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, shapeBuf);
  gl.bufferData(gl.ARRAY_BUFFER, shape, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const dataBuf = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, dataBuf);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0);
  gl.vertexAttribDivisor(1, 1);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);
  gl.vertexAttribDivisor(2, 1);
  gl.bindVertexArray(null);
  return { vao, dataBuf, verts: shape.length / 2, count: 0 };
}

// ---------------------------------------------------------------- planting

type Planting = { blades: Float32Array; heads: Float32Array };

function plant(aspect: number, tanY: number, small: boolean): Planting {
  const rand = rng(20261220);
  const blades: number[] = [];
  const windYaw = Math.atan2(WIND[1], WIND[0]);
  const half = (z: number) => z * tanY * aspect + 0.35;
  const screenX = (x: number, z: number) => x / (2 * tanY * z);
  const patch = (x: number, z: number) => 0.75 + 0.45 * (0.5 + 0.25 * Math.sin(x * 0.7 + z * 0.3) + 0.25 * Math.sin(x * 0.29 - z * 0.61 + 1.7));
  const area = Math.min(1.3, Math.max(small ? 0.95 : 0.6, (viewport.width * viewport.height) / (1280 * 720)));

  // golden grass, thickest near the eye, leaning over the edges of the path
  const G = Math.round((small ? 6800 : 17000) * area);
  // from the ground at the foot of the screen
  const Z0 = Math.min(2.6, (0.9 * CAM_H) / Math.tan(Math.atan(tanY) - Math.atan(0.2 * tanY)));
  const Z1 = 34;
  for (let i = 0; i < G; i++) {
    const z = Z0 * Math.pow(Z1 / Z0, Math.pow(rand(), 1.1));
    let x = (rand() * 2 - 1) * half(z);
    const pc = pathX(z);
    const pw = pathW(z);
    let lean = 0.05 + 0.2 * rand();
    let yaw = windYaw + (rand() - 0.5) * 2.6;
    let edge = false;
    if (Math.abs(x - pc) < pw * 0.9) {
      if (rand() < 0.5) continue;
      const side = x < pc ? -1 : 1;
      // the margin wanders: here the grass creeps out onto the sand, there it holds back
      const wander = 0.84 + 0.14 * Math.sin(z * 1.9 + side * 2.3) + 0.1 * Math.sin(z * 5.3 + side * 0.7);
      x = pc + side * pw * (wander - 0.1 + rand() * 0.36);
      edge = true;
      lean = 0.3 + 0.45 * rand();
      yaw = side < 0 ? (rand() - 0.5) * 1.3 : Math.PI + (rand() - 0.5) * 1.3;
    }
    // shorter toward the path, so its edge is a soft overgrown fringe rather than a wall
    const nearPath = smooth(pw * 2.2, pw * 0.9, Math.abs(x - pc));
    const tall = smooth(0.4, 0.8, Math.abs(screenX(x, z))) * (z < 9 ? 1 : 0.5);
    const h = (0.2 + 0.5 * Math.pow(rand(), 1.3)) * patch(x, z) * (1 + 0.9 * tall) * (1 - 0.45 * nearPath) * (edge ? 0.45 + 0.55 * rand() : 1);
    blades.push(x, -z, h, 0.006 + rand() * 0.006, yaw, 0.8 + rand() * 0.45, rand(), lean);
  }

  // stray tufts out on the sand, more of them toward the margins
  const TUFTS = small ? 26 : 60;
  for (let k = 0; k < TUFTS; k++) {
    const z = Z0 * Math.pow(14 / Z0, Math.pow(rand(), 1.2));
    const pc = pathX(z);
    const pw = pathW(z);
    const off = (rand() < 0.5 ? -1 : 1) * pw * (0.25 + 0.6 * Math.sqrt(rand()));
    const n = 4 + Math.floor(rand() * 6);
    const sc = 0.6 + rand() * 0.6;
    for (let j = 0; j < n; j++) {
      const a = rand() * Math.PI * 2;
      const r = rand() * 0.05 * sc;
      blades.push(pc + off + Math.cos(a) * r, -(z + Math.sin(a) * r), (0.07 + rand() * 0.16) * sc, 0.005 + rand() * 0.004, a, 0.9 + rand() * 0.3, rand(), 0.25 + rand() * 0.4);
    }
  }

  type Head = { z: number; data: number[] };
  const heads: Head[] = [];

  // slender seed heads standing up out of the grass, more of them toward the sides
  const S = small ? 110 : 300;
  for (let i = 0; i < S; i++) {
    const z = Z0 * Math.pow(12 / Z0, Math.pow(rand(), 1.3));
    const x = (rand() * 2 - 1) * half(z);
    if (Math.abs(x - pathX(z)) < pathW(z) * 1.15) continue;
    const xs = Math.abs(screenX(x, z));
    if (rand() > 0.3 + 0.7 * smooth(0.2, 0.7, xs)) continue;
    const h = (0.5 + rand() * 0.45) * (1 + 0.5 * smooth(0.4, 0.8, xs));
    const yaw = windYaw + (rand() - 0.5) * 2.2;
    const stiff = 0.9 + rand() * 0.3;
    const shade = rand();
    const lean = 0.1 + rand() * 0.25;
    blades.push(x, -z, h, 0.0032, yaw, stiff, shade, 2 + lean);
    heads.push({ z, data: [x, -z, h, 0.016 + rand() * 0.012, yaw, stiff, shade, lean] });
  }

  // pampas clumps: tall ones framing the view on either side, smaller ones out over the field
  const clusters: [number, number, number][] = [];
  const xe = aspect / 2;
  if (small) {
    clusters.push([-xe + 0.04, 3.1, 0.95], [xe - 0.05, 3.3, 0.9], [-xe + 0.12, 4.6, 0.8], [xe - 0.13, 5.0, 0.8], [-xe + 0.02, 6.6, 0.7], [xe - 0.03, 7.1, 0.7]);
  } else {
    clusters.push([-xe + 0.17, 3.3, 1.15], [-xe + 0.3, 4.4, 1.0], [-xe + 0.07, 5.0, 1.1], [-xe + 0.37, 6.2, 0.9], [-xe + 0.22, 8.5, 0.8], [-xe + 0.12, 7.2, 0.85]);
    clusters.push([-xe + 0.02, 3.0, 1.2], [-xe + 0.45, 9.6, 0.75]);
    clusters.push([xe - 0.14, 3.6, 1.1], [xe - 0.05, 4.8, 1.0], [xe - 0.2, 6.0, 0.9], [xe - 0.45, 7.0, 0.85], [xe - 0.09, 9.0, 0.8]);
    clusters.push([xe - 0.02, 3.1, 1.15], [xe - 0.3, 3.9, 0.95], [xe - 0.38, 10.0, 0.75]);
  }
  for (let k = 0; k < (small ? 9 : 22); k++) {
    const z = 8 + Math.pow(rand(), 1.4) * 30;
    const side = rand() < 0.5 ? -1 : 1;
    const x = pathX(z) + side * (pathW(z) + 0.3 + rand() * 2.5 * (z / 10));
    clusters.push([screenX(x, z), z, 0.55 + rand() * 0.3]);
  }
  for (const [xs, z, sc] of clusters) {
    const cx = xs * 2 * tanY * z;
    const near = z < 7;
    const n = near ? 4 + Math.floor(rand() * 4) : 1 + Math.floor(rand() * 3);
    const inward = xs < 0 ? 0 : Math.PI;
    for (let j = 0; j < n; j++) {
      const bx = cx + (rand() - 0.5) * 0.6 * sc;
      const bz = z + (rand() - 0.5) * 0.7 * sc;
      const h = (0.8 + rand() * 1.05) * sc;
      const lean = 0.05 + rand() * 0.2;
      const yaw = (near ? (rand() < 0.7 ? -Math.PI / 2 : inward) : windYaw) + (rand() - 0.5) * 1.6;
      const stiff = 0.55 + rand() * 0.25;
      const shade = rand();
      blades.push(bx, -bz, h, 0.009 * Math.max(sc, 0.7), yaw, stiff, shade, 2 + lean);
      const hw = (0.058 + rand() * 0.026) * h;
      for (let layer = 0; layer < 3; layer++) heads.push({ z: bz - layer * 0.001, data: [bx, -bz, h, hw, yaw, stiff, shade, layer * 2 + lean] });
    }
    const leaves = near ? 16 : 8;
    for (let j = 0; j < leaves; j++) {
      blades.push(
        cx + (rand() - 0.5) * 0.35 * sc, -(z + (rand() - 0.5) * 0.35 * sc), (0.55 + rand() * 0.6) * sc,
        0.012 + rand() * 0.008, rand() * Math.PI * 2, 0.9 + rand() * 0.3, rand(), 4.5 + rand() * 0.5,
      );
    }
  }
  heads.sort((p, q) => q.z - p.z);
  const headData = new Float32Array(heads.length * 8);
  heads.forEach((h, i) => headData.set(h.data, i * 8));
  return { blades: new Float32Array(blades), heads: headData };
}

// ---------------------------------------------------------------- the scene

function makeScene() {
  const stepBirds = makeBirds(0.66, 0.92, 0.0065, 7);
  const cur = makePalette();
  const trailP = new Float32Array(TR * 4);
  const trailV = new Float32Array(TR * 4);
  const trailBox = new Float32Array([9, 9, -9, -9]);
  const ptr = { here: false, x: 0, y: 0, vx: 0, vy: 0, ex: 0, ey: 0, et: 0, speed: 0 };
  let trailNext = 1;
  let gust = 0;
  let clock = 0;
  let eyeX = 0;
  let aspect = 1.6;
  let L = lens(aspect);

  let gl: WebGL2RenderingContext | null = null;
  let bladeP: Program | null = null;
  let headP: Program | null = null;
  let bakeP: Program | null = null;
  let par: { COMPLETION_STATUS_KHR: number } | null = null;
  let linked = false;
  let failed = false;
  let blades: ReturnType<typeof instanced> | null = null;
  let heads: ReturnType<typeof instanced> | null = null;
  const planted = { aspect: 0, at: -9 };

  // the cloud bake
  const bake = {
    tex: null as WebGLTexture | null,
    fbo: null as WebGLFramebuffer | null,
    n3: null as WebGLTexture | null,
    vao: null as WebGLVertexArrayObject | null,
    w: 0,
    h: 0,
    el1: 0,
    tiles: [] as number[],
    tileW: 256,
    tileH: 128,
    cols: 1,
    next: 0,
    doneAt: 0,
    uniformsSet: false,
  };
  const clouds = cloudSet();

  const startBake = (g: WebGL2RenderingContext) => {
    const h = Math.min(Math.max(viewport.height, 1), 900);
    const scale = (1.05 * h) / (2 * L.tanY);
    bake.el1 = Math.max(L.top + 0.04, 0.5);
    bake.w = Math.min(3072, Math.max(512, Math.round(SPAN * scale)));
    bake.h = Math.min(640, Math.max(128, Math.round((bake.el1 - EL0) * scale)));
    const half = g.getExtension("EXT_color_buffer_float") !== null;
    if (bake.tex) g.deleteTexture(bake.tex);
    bake.tex = g.createTexture();
    g.bindTexture(g.TEXTURE_2D, bake.tex);
    if (half) g.texImage2D(g.TEXTURE_2D, 0, g.RGBA16F, bake.w, bake.h, 0, g.RGBA, g.HALF_FLOAT, null);
    else g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, bake.w, bake.h, 0, g.RGBA, g.UNSIGNED_BYTE, null);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.REPEAT);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    if (!bake.fbo) bake.fbo = g.createFramebuffer();
    g.bindFramebuffer(g.FRAMEBUFFER, bake.fbo);
    g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, bake.tex, 0);
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    // tiles from the middle of the view outward, so what shows first is done first
    bake.cols = Math.ceil(bake.w / bake.tileW);
    const rows = Math.ceil(bake.h / bake.tileH);
    const cx = bake.w / 2;
    const cy = bake.h * 0.3;
    const dist = (i: number) => {
      const x = ((i % bake.cols) + 0.5) * bake.tileW - cx;
      const y = (Math.floor(i / bake.cols) + 0.5) * bake.tileH - cy;
      return x * x + y * y * 4;
    };
    bake.tiles = Array.from({ length: bake.cols * rows }, (_, i) => i).sort((p, q) => dist(p) - dist(q));
    bake.next = 0;
    bake.doneAt = 0;
    bake.uniformsSet = false;
  };

  const bakeTile = (g: WebGL2RenderingContext) => {
    if (!bakeP || !bake.fbo || bake.next >= bake.tiles.length) return;
    const p = bakeP;
    g.useProgram(p.prog);
    if (!bake.uniformsSet) {
      g.uniform1i(p.u("uN3"), 2);
      g.uniform4f(p.u("uMap"), -SPAN / 2, SPAN, EL0, bake.el1);
      g.uniform2f(p.u("uSize"), bake.w, bake.h);
      g.uniform3f(p.u("uSun"), SUN_CLOUD[0], SUN_CLOUD[1], SUN_CLOUD[2]);
      g.uniform4fv(p.u("uA"), clouds.a);
      g.uniform4fv(p.u("uB"), clouds.b);
      g.uniform1i(p.u("uCount"), clouds.n);
      bake.uniformsSet = true;
    }
    g.bindFramebuffer(g.FRAMEBUFFER, bake.fbo);
    g.viewport(0, 0, bake.w, bake.h);
    g.activeTexture(g.TEXTURE1);
    g.bindTexture(g.TEXTURE_2D, null);
    g.activeTexture(g.TEXTURE2);
    g.bindTexture(g.TEXTURE_3D, bake.n3);
    g.enable(g.SCISSOR_TEST);
    const tile = bake.tiles[bake.next];
    const x0 = (tile % bake.cols) * bake.tileW;
    const y0 = Math.floor(tile / bake.cols) * bake.tileH;
    g.scissor(x0, y0, Math.min(bake.tileW, bake.w - x0), Math.min(bake.tileH, bake.h - y0));
    g.disable(g.BLEND);
    g.disable(g.DEPTH_TEST);
    g.bindVertexArray(bake.vao);
    g.drawArrays(g.TRIANGLES, 0, 3);
    g.disable(g.SCISSOR_TEST);
    g.activeTexture(g.TEXTURE0);
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    bake.next++;
    if (bake.next >= bake.tiles.length) bake.doneAt = performance.now();
  };

  const replant = (g: WebGL2RenderingContext) => {
    if (!blades || !heads) return;
    const p = plant(aspect, L.tanY, viewport.width < 760);
    g.bindBuffer(g.ARRAY_BUFFER, blades.dataBuf);
    g.bufferData(g.ARRAY_BUFFER, p.blades, g.STATIC_DRAW);
    blades.count = p.blades.length / 8;
    g.bindBuffer(g.ARRAY_BUFFER, heads.dataBuf);
    g.bufferData(g.ARRAY_BUFFER, p.heads, g.STATIC_DRAW);
    heads.count = p.heads.length / 8;
    planted.aspect = aspect;
    planted.at = clock;
  };

  const emit = (x: number, y: number, r: number, vx: number, vy: number, strength: number) => {
    const i = trailNext;
    trailNext = trailNext >= TR - 1 ? 1 : trailNext + 1;
    trailP[i * 4] = x;
    trailP[i * 4 + 1] = y;
    trailP[i * 4 + 2] = r;
    trailP[i * 4 + 3] = 0;
    trailV[i * 4] = vx;
    trailV[i * 4 + 1] = vy;
    trailV[i * 4 + 2] = strength;
  };

  const v3 = (g: WebGLRenderingContext, loc: WebGLUniformLocation | null, v: number[]) => g.uniform3f(loc, v[0], v[1], v[2]);

  return {
    init(ctx: FrameContext) {
      aspect = ctx.width / Math.max(1, ctx.height);
      L = lens(aspect);
      const g = ctx.gl2;
      if (!g) return;
      gl = g;
      par = g.getExtension("KHR_parallel_shader_compile") as { COMPLETION_STATUS_KHR: number } | null;
      bladeP = program(g, BLADE_VS, BLADE_FS);
      headP = program(g, HEAD_VS, HEAD_FS);
      bakeP = program(g, SCREEN_VS, BAKE_FS);
      // noise in three dimensions for the clouds, from a fixed seed
      const N = 64;
      const vox = new Uint8Array(N * N * N);
      let sd = 90217;
      for (let i = 0; i < vox.length; i++) {
        sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0;
        vox[i] = sd >>> 24;
      }
      bake.n3 = g.createTexture();
      g.activeTexture(g.TEXTURE2);
      g.bindTexture(g.TEXTURE_3D, bake.n3);
      g.texImage3D(g.TEXTURE_3D, 0, g.R8, N, N, N, 0, g.RED, g.UNSIGNED_BYTE, vox);
      g.texParameteri(g.TEXTURE_3D, g.TEXTURE_MIN_FILTER, g.LINEAR);
      g.texParameteri(g.TEXTURE_3D, g.TEXTURE_MAG_FILTER, g.LINEAR);
      g.texParameteri(g.TEXTURE_3D, g.TEXTURE_WRAP_S, g.REPEAT);
      g.texParameteri(g.TEXTURE_3D, g.TEXTURE_WRAP_T, g.REPEAT);
      g.texParameteri(g.TEXTURE_3D, g.TEXTURE_WRAP_R, g.REPEAT);
      g.activeTexture(g.TEXTURE0);
      bake.vao = g.createVertexArray();
      startBake(g);
      // a blade: one strip narrowing to the tip; a plume head: a strip of twelve segments
      blades = instanced(g, new Float32Array([0, -1, 0, 1, 0.25, -1, 0.25, 1, 0.5, -1, 0.5, 1, 0.75, -1, 0.75, 1, 1, 0]));
      const strip: number[] = [];
      for (let i = 0; i <= 12; i++) strip.push(i / 12, -1, i / 12, 1);
      heads = instanced(g, new Float32Array(strip));
      replant(g);
    },

    frame(ctx: FrameContext) {
      const g = ctx.gl;
      const dt = ctx.dt;
      clock += dt;
      aspect = ctx.width / Math.max(1, ctx.height);
      L = lens(aspect);
      paletteInto(cur, ctx.scroll);
      eyeX = ctx.look.x * 0.6;
      stepBirds(ctx);

      // the backdrop
      const u = ctx.u;
      const fade = bake.doneAt ? Math.min(1, (performance.now() - bake.doneAt) / 1400) : 0;
      if (bake.tex && fade > 0) {
        g.activeTexture(g.TEXTURE1);
        g.bindTexture(g.TEXTURE_2D, bake.tex);
        g.activeTexture(g.TEXTURE0);
      }
      g.uniform1i(u("uClouds"), 1);
      g.uniform1f(u("uCloudAmt"), fade * fade * (3 - 2 * fade));
      g.uniform2f(u("uCloudTexel"), 1 / Math.max(1, bake.w), 1 / Math.max(1, bake.h));
      g.uniform4f(u("uCloudMap"), -SPAN / 2 + ctx.time * DRIFT, 1 / SPAN, EL0, 1 / Math.max(0.01, bake.el1 - EL0));
      g.uniform4f(u("uCam"), L.tanY, L.sp, L.cp, eyeX);
      g.uniform3f(u("uSunDir"), SUN_SKY[0], SUN_SKY[1], SUN_SKY[2]);
      g.uniform4f(u("uCMix"), 0.95, 0.8, 0.6, 0.7);
      v3(g, u("uZen"), cur.zen);
      v3(g, u("uSky"), cur.sky);
      v3(g, u("uHor"), cur.hor);
      v3(g, u("uHaze"), cur.haze);
      v3(g, u("uSunCol"), cur.sun);
      v3(g, u("uCSun"), cur.cSun);
      v3(g, u("uCPeach"), cur.cPeach);
      v3(g, u("uCAmb"), cur.cAmb);
      v3(g, u("uCBounce"), cur.cBounce);
      v3(g, u("uFar"), cur.far);
      v3(g, u("uMid"), cur.mid);
      v3(g, u("uNear"), cur.near);
      v3(g, u("uSand"), cur.sand);
      v3(g, u("uGold"), cur.gold);
      v3(g, u("uGoldDark"), cur.goldDark);
      v3(g, u("uTree"), cur.tree);

      // the pointer's trail across the grass, in scene units
      const p = ctx.pointer;
      if (p.here) {
        if (!ptr.here) {
          ptr.x = p.x;
          ptr.y = p.y;
          ptr.ex = p.x;
          ptr.ey = p.y;
        }
        const k = dt > 0 ? 1 / dt : 60;
        ptr.vx += ((p.x - ptr.x) * k - ptr.vx) * 0.5;
        ptr.vy += ((p.y - ptr.y) * k - ptr.vy) * 0.5;
        ptr.x = p.x;
        ptr.y = p.y;
        const sp = Math.hypot(ptr.vx, ptr.vy);
        ptr.speed = Math.max(ptr.speed, Math.min(1.5, sp));
        const moved = Math.hypot(p.x - ptr.ex, p.y - ptr.ey);
        if ((moved > 0.022 || clock - ptr.et > 0.07) && sp > 0.06) {
          const m = Math.min(1.4, sp) / Math.max(sp, 1e-4);
          emit(p.x, p.y, 0.085, ptr.vx * m, ptr.vy * m, 1);
          ptr.ex = p.x;
          ptr.ey = p.y;
          ptr.et = clock;
        }
      }
      ptr.here = p.here;
      ptr.vx *= Math.exp(-dt * 5);
      ptr.vy *= Math.exp(-dt * 5);
      ptr.speed *= Math.exp(-dt * 2.2);
      gust += (Math.min(1, ptr.speed) - gust) * (1 - Math.exp(-dt * 1.5));
      for (let i = 1; i < TR; i++) {
        trailP[i * 4 + 3] += dt;
        if (trailP[i * 4 + 3] > 3.2) trailV[i * 4 + 2] = 0;
      }
      trailP[0] = p.x;
      trailP[1] = p.y;
      trailP[2] = 0.06;
      trailP[3] = 0;
      trailV[0] = 0;
      trailV[1] = 0;
      trailV[2] = p.here ? 0.25 : 0;
      trailBox[0] = 9;
      trailBox[1] = 9;
      trailBox[2] = -9;
      trailBox[3] = -9;
      for (let i = 0; i < TR; i++) {
        if (trailV[i * 4 + 2] <= 0.001) continue;
        const reach = trailP[i * 4 + 2] * 2.6;
        trailBox[0] = Math.min(trailBox[0], trailP[i * 4] - reach);
        trailBox[1] = Math.min(trailBox[1], trailP[i * 4 + 1] - reach);
        trailBox[2] = Math.max(trailBox[2], trailP[i * 4] + reach);
        trailBox[3] = Math.max(trailBox[3], trailP[i * 4 + 1] + reach);
      }
    },

    draw(ctx: FrameContext) {
      const g = gl;
      if (!g || failed || !bladeP || !headP || !bakeP || !blades || !heads) return;
      if (!linked) {
        if (par && ![bladeP, headP, bakeP].every((p) => g.getProgramParameter(p.prog, par!.COMPLETION_STATUS_KHR))) return;
        for (const p of [bladeP, headP, bakeP]) {
          const err = linkError(g, p.prog);
          if (err) {
            failed = true;
            if (process.env.NODE_ENV !== "production") console.warn("[pampas]", err);
            return;
          }
        }
        linked = true;
      }
      if (Math.abs(aspect - planted.aspect) > 0.06 && clock - planted.at > 0.6) {
        replant(g);
        if (lens(aspect).top + 0.04 > bake.el1 + 0.05) startBake(g);
      }
      if (bake.next < bake.tiles.length) bakeTile(g);

      g.bindFramebuffer(g.FRAMEBUFFER, null);
      g.viewport(0, 0, ctx.width, ctx.height);
      g.depthMask(true);
      g.clear(g.DEPTH_BUFFER_BIT);
      g.enable(g.DEPTH_TEST);
      g.depthFunc(g.LESS);
      g.disable(g.BLEND);
      g.activeTexture(g.TEXTURE0);

      const { mul, add } = ctx.grade;
      const common = (p: Program) => {
        g.useProgram(p.prog);
        g.uniform3f(p.u("uEye"), eyeX, CAM_H, 0);
        g.uniform4f(p.u("uLens"), L.sp, L.cp, L.tanY, aspect);
        g.uniform1f(p.u("uView"), ctx.view);
        g.uniform1f(p.u("uFog"), 48);
        g.uniform1f(p.u("uTime"), ctx.time);
        g.uniform1i(p.u("uNoise"), 0);
        g.uniform2f(p.u("uWindDir"), WIND[0], WIND[1]);
        g.uniform1f(p.u("uGust"), gust);
        g.uniform4fv(p.u("uTrailP"), trailP);
        g.uniform4fv(p.u("uTrailV"), trailV);
        g.uniform4fv(p.u("uTrailBox"), trailBox);
        g.uniform3f(p.u("uSun3"), SUN_GROUND[0], SUN_GROUND[1], SUN_GROUND[2]);
        g.uniform3f(p.u("uMul"), mul[0], mul[1], mul[2]);
        g.uniform3f(p.u("uAdd"), add[0], add[1], add[2]);
        g.uniform2f(p.u("uRes"), ctx.width, ctx.height);
        v3(g, p.u("uSunCol"), cur.sun);
        g.uniform3f(p.u("uFogCol"), cur.haze[0] * 0.6 + cur.hor[0] * 0.4, cur.haze[1] * 0.6 + cur.hor[1] * 0.4, cur.haze[2] * 0.6 + cur.hor[2] * 0.4);
      };

      common(bladeP);
      v3(g, bladeP.u("uBase"), cur.base);
      v3(g, bladeP.u("uMid"), cur.bladeMid);
      v3(g, bladeP.u("uTip"), cur.tip);
      v3(g, bladeP.u("uDry"), cur.dry);
      v3(g, bladeP.u("uStalk"), cur.stalk);
      v3(g, bladeP.u("uLeaf"), cur.leaf);
      g.bindVertexArray(blades.vao);
      g.drawArraysInstanced(g.TRIANGLE_STRIP, 0, blades.verts, blades.count);

      g.enable(g.BLEND);
      g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
      g.depthMask(false);
      common(headP);
      v3(g, headP.u("uPlume"), cur.plume);
      v3(g, headP.u("uPlumeShade"), cur.plumeShade);
      v3(g, headP.u("uStraw"), cur.tip);
      g.bindVertexArray(heads.vao);
      g.drawArraysInstanced(g.TRIANGLE_STRIP, 0, heads.verts, heads.count);
      g.depthMask(true);
      g.disable(g.BLEND);
      g.bindVertexArray(null);

      if (process.env.NODE_ENV !== "production") {
        (globalThis as unknown as { __pampas?: object }).__pampas = {
          baked: bake.next >= bake.tiles.length,
          tiles: `${bake.next}/${bake.tiles.length}`,
          bake: [bake.w, bake.h],
          blades: blades.count,
          heads: heads.count,
        };
      }
    },
  };
}

/** the scene's recipe, for the engine */
export function pampasStage(): StageConfig {
  const scene = makeScene();
  return {
    name: "pampas",
    frag: FRAG,
    grades: GRADES,
    parallax: 0.1,
    maxScale: 1.25,
    onInit: (ctx) => scene.init(ctx),
    onFrame: (ctx) => scene.frame(ctx),
    onDraw: (ctx) => scene.draw(ctx),
  };
}
