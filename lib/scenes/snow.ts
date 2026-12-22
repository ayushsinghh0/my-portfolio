/*
  Home, in light mode: a field of frosted grass under falling snow, before a snowy range on a clear cold
  morning, the first sun warming its summits (a photograph, graded to this light) under a sky drawn here. White plume grasses stand out of the field, and
  two flowers stand in it, one snow white and one sky blue, one on each side of the page, each with a scatter
  of tiny blossoms and sparks of light about its foot, and a bed of the same flowers going back behind them.

  The pointer never moves the eye. It does three gentler things: it blows the grass, the flowers and the
  snow about; its height slides the focus between the near grass and the far field, so whatever is out of
  focus melts into soft shapes; and its travel across the screen drifts the light between ice blue, pearl
  and a faint lavender dawn.

  The backdrop shader is kept short on purpose (the photograph, the snowfield: a few lookups and no loops of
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

// ---------------------------------------------------------------- the backdrop: the range, then the snowfield

/*
  Beyond the meadow is a photograph of a snowy range ("a view of a snowy mountain range at sunset", Ingushetia,
  by Dmitrii Rogov on Unsplash, under the Unsplash License; see THIRD-PARTY-NOTICES.md), graded once, offline,
  to this scene's light: its sky cut away along the ridge (the picture's alpha), the snow re-coloured from its
  own brightness, blue in shade and white in sun, and the faces the low sun warmed in the original touched
  with a soft gold, the one warm note against the blue and white flowers in front. Its bottom, which always
  lies under the meadow, is cut off. It fills the width, and is never smaller than on a wide laptop, so on a
  phone it is a tall slice about the summit. It stands with its summit a little under the top of the page and
  is cut by the meadow's horizon. It softens as the focus comes up close. The sky behind it is drawn here.
*/
const PHOTO = {
  // a strong computer takes the large copy; a phone or a modest machine the small one (a third of the bytes and
  // of the memory on the graphics chip, and still sharper than it is shown on such a screen)
  urls: { big: "/scenes/range-1920.webp", small: "/scenes/range-1024.webp" },
  aspect: 1920 / 1088,
  // the summit, as shares of the photograph's width and height from its top left
  peak: [0.62, 0.388],
  // where the summit stands, as a share of the page's height down from its top
  peakAt: 0.1,
  // the narrowest the photograph is drawn, in scene units (the page's height is 1)
  minW: 1.6,
  // the rows the meadow's horizon may cut it at: never so high the range is cut near its top, never past its foot
  rows: [0.706, 0.985],
};
// the colour of the cold air at the range's foot, for the snowfield and the far grass to fade into
const HAZE_RGB: [number, number, number] = [0.83, 0.87, 0.94];

const FRAG = /* glsl */ `
${LENS_GLSL}
uniform float uSoft;              // 0 with the far field in focus .. 1 with the focus up close
uniform sampler2D uPhoto;         // the range, premultiplied: clear where the sky was
uniform vec4 uFit;                // where it lies: its left edge's share past the page's middle, its width, the row at the horizon, its height
uniform float uShown;             // 0 until it has come in, then rising to 1
const vec3 HAZE = vec3(${HAZE_RGB.map((v) => v.toFixed(3)).join(", ")});
void main(){
  vec2 s = sceneCoord();
  float up = clamp((s.y - HOR) / (1.0 - HOR), 0.0, 1.0);
  // a clear cold morning: a clean blue overhead, paling down to a bright band over the range, and low behind
  // the summit a faint warmth where the sun has just come up
  vec3 sky = mix(vec3(0.935, 0.94, 0.95), vec3(0.79, 0.86, 0.955), smoothstep(0.0, 0.55, up));
  sky = mix(sky, vec3(0.62, 0.75, 0.93), smoothstep(0.45, 1.05, up));
  vec2 sg = vec2(s.x / 0.7, (up - 0.12) / 0.32);
  sky += vec3(0.045, 0.02, -0.03) * exp(-dot(sg, sg));
  vec2 st = vec2(uFit.x + s.x / uFit.y, uFit.z - (s.y - HOR) / uFit.w);
  // a little softer as the focus comes up close (never so soft that the range loses its shape)
  vec4 far = texture2D(uPhoto, st, 1.8 * uSoft * uSoft) * uShown;
  vec3 col = sky * (1.0 - far.a) + far.rgb;
  // (a thin mist drifting before the summit, where the lines under the name are read)
  vec2 m = vec2(s.x / 0.5, (s.y - 0.83) / 0.075);
  col = mix(col, vec3(0.9, 0.93, 0.98), 0.26 * exp(-dot(m, m)));
  vec3 haze = mix(HAZE, texture2D(uPhoto, vec2(st.x, uFit.z), 7.0).rgb, 0.25 * uShown);
  float blur = 0.0025 + 0.012 * uSoft;

  // low snow rises in the middle distance, left and right
  float rise = HOR + 0.006 + 0.05 * nz(vec2(s.x * 1.3 + 2.0, 20.0)) * smoothstep(0.1, 0.7, abs(s.x - 0.1));
  float inr = smoothstep(rise + blur, rise - blur, s.y);
  float rl = clamp((s.y - HOR) / max(rise - HOR, 0.002), 0.0, 1.0);
  vec3 rc = mix(vec3(0.75, 0.82, 0.93), vec3(0.95, 0.965, 0.99), rl * rl);
  col = mix(col, mix(rc, haze, 0.6), inr);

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
  col = mix(col, haze, 0.5 * exp(-pow((s.y - HOR - 0.004) / 0.026, 2.0)));
  gl_FragColor = vec4(finish(col), 1.0);
}
`;

// ---------------------------------------------------------------- the plants: one program for every part

// how a stem stands in the wind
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
  float coc = min(uRes.y * 0.0065 * abs(1.0 / max(root.y, 0.45) - uFocus), 0.0075 * uRes.y);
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
      // knocked loose: the petal lets go with a little lift and floats down like a falling leaf, swinging side to
      // side across a line of its own and sinking slowest at the end of each swing, where it turns and catches
      // the air; it rocks with each swing and turns slowly about itself (some tumble over and over), glides out
      // away from the flower and drifts downwind. Each petal goes its own way, at its own pace (one flower's
      // petals never fall as one), and they come to rest scattered over the grass and down in it, pressed half
      // flat. Two minutes on, a new one opens on the head in its place.
      if (age >= 0.0) {
        if (age >= 120.0) {
          float gb = smoothstep(120.0, 128.0, age);
          p = P0 + (p - P0) * gb;
          fade *= gb;
        } else {
          // the petal's own seed
          float sd = fract(aF.x * 0.6180339 + seed * 7.13);
          vec2 cm = aC.y * vec2(cos(th0) - cos(th0 + k * 0.5), sin(th0 + k * 0.5) - sin(th0)) / k;
          vec3 piv = P0 + R * cm.x + A * cm.y;
          float rest = 0.015 + 0.11 * fract(sd * 3.7);
          float vt = 0.24 + 0.2 * fract(sd * 5.3);
          float fallH = max(piv.y - rest, 0.0);
          float aL = fallH / vt + 0.4;
          float ae = min(age, aL);
          float beat = 2.0 + 1.6 * fract(sd * 9.1);
          float sway = 1.0 - exp(-ae * 2.2);
          float ph = ae * beat + sd * 40.0;
          float drop = min(vt * (ae - (1.0 - exp(-ae * 2.5)) / 2.5 + 0.5 * sway * (sin(2.0 * ph) - sin(80.0 * sd)) / (2.0 * beat)), fallH);
          float landed = smoothstep(aL - 0.3, aL + 0.05, age);
          float ang0 = sd * 6.2832;
          vec3 dir = vec3(cos(ang0), 0.0, sin(ang0));
          vec3 q = p - piv;
          vec3 nq = n;
          turn(q, nq, vec3(0.0, 1.0, 0.0), ae * (0.8 + 0.9 * fract(sd * 4.3)) * (fract(sd * 3.1) > 0.5 ? 1.0 : -1.0));
          turn(q, nq, normalize(cross(dir, vec3(0.0, 1.0, 0.0))), 0.75 * cos(ph) * sway);
          turn(q, nq, dir, step(0.55, fract(sd * 2.9)) * ae * (2.2 + 2.0 * fract(sd * 6.1)));
          q.y *= mix(1.0, 0.45, landed);
          // (out from the flower, the way the petal pointed, a few tens of centimetres, slowing as it goes)
          vec3 outw = normalize(vec3(R.x, 0.0, R.z) + dir * 0.35);
          float reach = 0.18 + 0.42 * fract(sd * 8.7);
          vec3 drift = vec3(WIND.x, 0.0, WIND.y) * (0.11 * ae) + outw * reach * (1.0 - exp(-ae * 1.1)) + dir * (0.12 * sin(ph) * sway);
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
  // (a flower's petals and threads each get a seed of their own, so no two crumple or catch the light alike)
  vK = vec4(kind, aD.w, aE.z, kind > 1.5 && kind < 2.5 ? fract(seed + aC.x * 0.1591 + aC.w * 0.37) : seed);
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
// the flowers' colours, each a heart, a body and a rim, and only two of them: snow white with a cool heart (0),
// and sky blue, deep and intense at the claw (1), or a little paler (2). A white petal is a true white, never
// brighter than white: its folds and the light through it give it its shape.
void palette(float hue, out vec3 heart, out vec3 body, out vec3 rim){
  int i = int(hue + 0.5);
  if (i == 1) { heart = vec3(0.04, 0.2, 0.5); body = vec3(0.47, 0.75, 1.0); rim = vec3(0.8, 0.91, 1.0); }
  else if (i == 2) { heart = vec3(0.08, 0.29, 0.62); body = vec3(0.6, 0.83, 1.0); rim = vec3(0.87, 0.94, 1.0); }
  else { heart = vec3(0.79, 0.84, 0.9); body = vec3(0.95, 0.955, 0.965); rim = vec3(0.985, 0.985, 0.99); }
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
    // frosted grass: every blade rimed a silvery white, the green of its heart showing through in a thin line down
    // the midrib, fine lines running up either side of it, a few ice crystals catching the light, and a deep green
    // down among the roots where the blades crowd. (The fine work fades out on a blade only a few pixels wide.)
    e = 1.0 - au;
    float fineK = clamp(1.0 - fwidth(au) * 5.0, 0.0, 1.0);
    float rib = smoothstep(0.34, 0.0, au);
    float vein = pow(abs(cos(au * 9.42 + seed * 2.0)), 10.0) * fineK;
    vec3 green = mix(vec3(0.06, 0.2, 0.2), vec3(0.26, 0.48, 0.46), smoothstep(0.0, 0.7, t));
    green = mix(green, vec3(0.22, 0.45, 0.44), step(0.5, pal) * 0.5);
    vec3 frost = mix(vec3(0.77, 0.8, 0.97), vec3(0.98, 0.98, 1.02), smoothstep(0.05, 0.8, t)) * 1.1;
    frost = mix(frost, vec3(1.04, 1.06, 1.08), tint * 0.3);
    float rime = smoothstep(0.03, 0.42, t) * (0.72 + 0.28 * tint);
    rime = clamp(rime * (1.0 - 0.55 * rib) + smoothstep(0.62, 1.0, au) * 0.22 * smoothstep(0.0, 0.3, t), 0.0, 1.0);
    c = mix(green, frost, rime);
    c *= 1.0 - 0.1 * vein * rime;
    float xtal = sn(vec2(t * 64.0 + seed * 41.0, au * 3.0 + seed * 13.0)).r;
    c += vec3(0.06, 0.065, 0.07) * smoothstep(0.76, 0.92, xtal) * rime * fineK;
    c = mix(vec3(0.12, 0.21, 0.28), c, smoothstep(0.0, 0.3, t));
    c *= 0.95 + 0.08 * fract(seed * 13.7);
    ao = 0.6 + 0.4 * smoothstep(0.0, 0.45, t);
    thin = 0.45;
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
      // a tiny blossom: snow white or sky blue
      pr = 1.36 * pow(t, 0.5) * sqrt(max(1.0 - pow(t, 3.4), 0.0));
      c = mix(vec3(0.95, 0.955, 0.965), vec3(0.5, 0.72, 0.96), smoothstep(0.45, 0.62, tint));
      c = mix(c, vec3(0.26, 0.5, 0.9), smoothstep(0.8, 0.9, tint));
      c *= 0.82 + 0.18 * smoothstep(0.0, 0.5, t);
      ao = 0.8 + 0.2 * t;
    } else if (pal < 1.5) {
      // the flower: broad crumpled petals, snow white or sky blue, deep and intense at the claw and paling out
      // to the edge, veined and creased, rimed with frost along the edge and sugared with it over the face, a few
      // grains of ice catching the light, and the light coming through them
      // (tint: 0 for the outermost whorl .. 1 for the heart; the inner petals stand in the others' shade)
      pr = 1.16 * pow(t, 0.4) * sqrt(max(1.0 - pow(t, 7.0), 0.0)) * (1.0 + (0.05 * sin(t * 23.0 + seed * 50.0) + 0.025 * sin(t * 51.0 + seed * 90.0)) * t);
      vec3 hHeart;
      vec3 hBody;
      vec3 hRim;
      palette(vHue, hHeart, hBody, hRim);
      // (a white petal shows its creases more softly than a blue one, and its heart is only a cool shadow)
      float pale = step(vHue, 0.5);
      c = mix(hHeart, hBody, smoothstep(0.0, mix(0.62, 0.4, pale), t));
      c = mix(c, hRim, smoothstep(0.6, 1.0, t) * 0.7 * (1.0 - 0.6 * tint));
      c = mix(c, mix(c, hHeart, 0.6), tint * 0.6 * (1.0 - 0.3 * t));
      // each petal a shade apart from the next, so where they overlap they still read as separate petals
      c *= 0.93 + 0.08 * fract(seed * 7.7);
      float rel = au / (pr + 0.15);
      // (the finest work fades out on a petal only a few pixels across)
      float fineP = clamp(1.0 - fwidth(rel) * 6.0, 0.0, 1.0);
      float crum = sn(vec2(rel * 7.0 + seed * 37.0, t * 11.0 + seed * 13.0)).r;
      float streak = sn(vec2(rel * 46.0 + seed * 21.0, t * 2.5 + seed * 5.0)).g;
      c *= mix(0.88 + 0.16 * crum, 0.93 + 0.09 * crum, pale);
      c *= 1.0 - mix(0.12, 0.06, pale) * smoothstep(0.5, 0.85, streak) * (1.0 - 0.5 * t);
      // frost only along the very edge, finely, and now and then a single grain of ice catching the light
      float rimeP = smoothstep(0.14, 0.0, pr - au) * smoothstep(0.3, 0.95, t);
      float sugar = sn(vec2(rel * 70.0 + seed * 11.0, t * 70.0 + seed * 7.0)).r;
      float glint = smoothstep(0.9, 0.97, sn(vec2(rel * 150.0 + seed * 3.0, t * 150.0 + seed * 19.0)).g) * fineP;
      c = mix(c, vec3(0.9, 0.94, 0.98), rimeP * mix(0.45, 0.2, pale) * fineP + smoothstep(0.65, 0.95, sugar) * 0.06 * fineP * t);
      c += vec3(0.1, 0.11, 0.12) * glint * t * (1.0 - 0.6 * pale);
      c = mix(c, hBody * 0.9, back * 0.3 * (1.0 - 0.5 * t));
      ao = 0.45 + 0.55 * smoothstep(0.0, 0.58 + 0.3 * tint, t);
      body = 0.88 + 0.1 * smoothstep(0.4, 0.0, t);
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
    c *= 1.0 - (pal > 0.5 ? 0.18 : 0.06) * pow(abs(sin(vv * (pal > 0.5 ? 14.0 : 8.0) + seed * 9.0)), 6.0) * (1.0 - 0.5 * t) * step(pal, 1.5) * clamp(1.0 - fwidth(vv) * 10.0, 0.3, 1.0);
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
  // up from the snow; through a sky blue petal the light comes out a deeper blue
  float diff = max(dot(N, SUN), 0.0);
  float through = max(dot(-N, SUN), 0.0) * thin;
  vec3 amb = mix(vec3(0.8, 0.85, 0.95), vec3(0.72, 0.81, 0.98), N.y * 0.5 + 0.5) * 0.84;
  vec3 light = amb * ao + vec3(1.0, 0.975, 0.93) * (diff * 0.5 + through * 0.5) * (0.55 + 0.45 * ao);
  // thin edges let more light through
  light += vec3(0.1, 0.11, 0.12) * thin * smoothstep(0.3, 0.0, e);
  vec3 col = c * light;
  float petal = step(1.5, kind) * step(kind, 2.5) * step(0.5, pal) * step(pal, 1.5);
  col = mix(col, c * c * light * 1.15, petal * through * 0.35);
  // a flower's blue keeps its depth against the pale field (a white one stays white)
  col = mix(vec3(dot(col, vec3(0.299, 0.587, 0.114))), col, 1.0 + 0.08 * petal);
  // a white petal is lit a little warmer and fuller than the cold air around it would light it, so it reads as
  // white rather than grey; then a soft shoulder on every petal's brightest light, so a white flower keeps its
  // folds instead of burning out
  col = mix(col, col * vec3(1.2, 1.17, 1.1), petal * step(vHue, 0.5));
  vec3 hi = max(col - 0.8, 0.0);
  col = mix(col, col - hi + hi / (1.0 + hi * 4.0), petal);
  // at dusk everything cools and dims, the two flowers a little less
  float bloom = petal;
  col = mix(col, col * vec3(0.9, 0.9, 1.08) + vec3(0.03, 0.01, 0.04), uDusk * 0.6 * (1.0 - 0.5 * bloom));
  // the air between
  float air = 1.0 - exp(-max(vP.z - 2.0, 0.0) / 10.0);
  col = mix(col, uHaze, clamp(air, 0.0, 0.94));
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

// everything that grows is planted at this share of the size the scene was first made with, so the range behind
// has the room it needs
const SHRINK = 0.7;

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
    const top = mix(foot0 + SHRINK * (top0 - foot0), 1 - (downPx + 0.33 * across) * px, tall);
    const sx = mix(sx0, sgn * (edge - (inPx - leanPx) * px) - 0.006, tall);
    heroes.push({ sx, foot, top, d: (0.5 * CAM_Y) / ((HOR - foot) * TAN), hx: sx - sgn * leanPx * px * tall, tall });
    // a head that size, and a stem stiff enough that the wind cannot carry it across the name
    shape.push({ len: ((across * px) / 1.95) * SHRINK, stiff: 0.085 * Math.min(2, Math.max(1, inPx / 46)) });
  }
  // and on a phone two smaller ones stand low in the corners, for the foot of the page, where the field is open
  if (tall > 0.5) {
    for (const sgn of [-1, 1]) {
      const foot = -0.05;
      const sx = sgn * (edge - (sgn < 0 ? 0.1 : 0.085));
      heroes.push({ sx, foot, top: foot + SHRINK * ((sgn < 0 ? 0.13 : 0.185) - foot), d: (0.5 * CAM_Y) / ((HOR - foot) * TAN), hx: sx, tall: 0 });
      shape.push({ len: (sgn < 0 ? 0.033 : 0.036) * SHRINK, stiff: 0.36 });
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
    h *= SHRINK;
    // a flower that stands low (on a phone) keeps a little clearing in front of it
    for (const hr of heroes) {
      const hh = CAM_Y + (hr.top - HOR) * 2 * TAN * hr.d;
      if (d < hr.d + 0.2 && Math.abs(sx - hr.sx) < 0.13) h = Math.min(h, hh * (0.22 + 0.2 * r));
    }
    const yaw = r3 * Math.PI * 2;
    const lean = 0.08 + 0.42 * r4;
    bl.push(x, d, h, 0, Math.cos(yaw) * lean, Math.sin(yaw) * lean, 0.55 + 0.6 * r2, rand(), 0, 0, 0.0048 + 0.004 * r3 + h * 0.012, 0, 0, 0, BLADE, r4 < 0.28 ? 1 : 0, 0, 0, rand(), 0);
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
    const wd = (0.042 + 0.024 * rand()) * SHRINK;
    const lr = rand();
    const sr = rand();
    if (heroes.some((hr) => d < hr.d + 0.5 && sx > hr.sx - 0.06 - 0.16 * wide && sx < hr.sx + 0.05 + 0.05 * wide)) continue;
    const h = SHRINK * Math.max(0.3, CAM_Y + (Math.max(top, HOR - 0.5 * CAM_Y / (d * TAN) + 0.09) - HOR) * 2 * TAN * d);
    const long = Math.min(h * 0.6, (0.2 + 0.14 * lr) * SHRINK);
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
  // ---- the two flowers, each with tiny blossoms gathered about its foot
  // (where the top of a flower just made stands on the screen when the air is still)
  const headX = (made: ReturnType<typeof flower>, x: number, d: number, h: number, fwd: number) => (x + made.lx * h) / (2 * TAN * (d + made.lz * h - fwd));
  let blossoms = 0;
  // a head about a tenth of the window's width beside the page; smaller in a phone's corner
  const lenS = (0.06 + (Math.min(0.17, 0.094 * aspect) - 0.06) * wide) * SHRINK;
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
    const made = flower({ tiny: false, x, d, h, len, bush: hi < 2, pluck: true, hue: hi % 2, bend: { x: bendX, z: -0.035, stiff: shape[hi].stiff, k: hr.tall } });
    hr.hx = headX(made, x, d, h, -len * 0.3 * made.A[2]);
    if (hi === 0) garden = { len, d, h };
    const n = Math.round((hi < 2 ? 64 : 36) * (0.5 + 0.5 * dens));
    for (let i = 0; i < n; i++) {
      if (i % 6 === 5) yield;
      const a = rand() * 6.283;
      const r = Math.sqrt(-2 * Math.log(1 - rand() * 0.98)) * 0.42;
      const dd = Math.max(Math.min(1.3, d - 0.15), d + Math.sin(a) * r * 1.3 - 0.15);
      const bx = x + Math.cos(a) * r * (0.8 + 0.4 * wide);
      const bh = Math.min((0.14 + 0.24 * rand()) * SHRINK, h * 0.6);
      const bl = (0.016 + 0.013 * rand()) * (0.7 + 0.3 * wide) * SHRINK;
      flower({ tiny: true, x: bx, d: dd, h: bh, len: bl });
      blossoms++;
    }
  }
  // ---- a garden behind the two, the way a bed of flowers looks from its edge: the same flower in rows going
  // back, each row smaller to the eye. Twelve about seven tenths the size of the big two, then fifteen at half,
  // then a row at a tenth to a quarter, then the far rows, a twentieth to a fifth. Near rows are built in full; far
  // ones, a few pixels across, with fewer parts. Each can lose its petals.
  const few = tall > 0.5;
  const gScale = Math.max(0.5, dens);
  const beds: { n: number; lo: number; hi: number; rows: number; lite: boolean; stamens: number }[] = [
    { n: few ? 6 : 12, lo: 0.66, hi: 0.74, rows: 8, lite: false, stamens: 22 },
    { n: few ? 9 : 15, lo: 0.46, hi: 0.54, rows: 7, lite: true, stamens: 14 },
    { n: few ? 14 : 24, lo: 0.1, hi: 0.25, rows: 6, lite: true, stamens: 12 },
    { n: few ? 17 : 30, lo: 0.05, hi: 0.2, rows: 5, lite: true, stamens: 8 },
  ];
  const hues = [0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2];
  const refH = Math.min(garden.h, 0.95 * SHRINK);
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
      const h = Math.max(0.26 * SHRINK, refH * Math.min(1, phys) * (0.55 + 0.38 * rand()));
      const x = sx * 2 * TAN * d;
      flower({ tiny: false, x, d, h, len, rows: bed.rows, lite: bed.lite, stamens: bed.stamens, pluck: true, bed: true, hue: hues[Math.floor(rand() * hues.length)] });
    }
  }
  yield;
  // and a thin scatter of blossoms over the rest of the field
  const loose = Math.round(160 * dens * span);
  for (let i = 0; i < loose; i++) {
    if (i % 6 === 5) yield;
    const d = 1 / (1 / 1.4 + (1 / 14 - 1 / 1.4) * Math.pow(rand(), 0.8));
    const sx = (rand() * 2 - 1) * (edge + 0.08);
    flower({ tiny: true, x: sx * 2 * TAN * d, d, h: (0.14 + 0.2 * rand()) * SHRINK, len: (0.014 + 0.013 * rand()) * SHRINK });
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
  return { blades, parts, bands, heroes, plumes, blossoms, plucks, petals };
}

// ---------------------------------------------------------------- building and drawing

type Snow = { frame: (ctx: FrameContext) => void; draw: (ctx: FrameContext) => void; press: (x: number, y: number) => void; setHaze: (rgb: Float32Array) => void };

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
    // the flower under the click, the nearest if heads overlap, loses one petal, from the outer whorl first;
    // the eighth click shakes all the rest loose at once, outer to inner, and leaves only its heart of stamens
    // and seed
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
      // (the last shower comes away over about a second, a few hundredths of a second between petals)
      const n = q.clicks >= 8 ? left : 1;
      for (let k = 0; k < n; k++) {
        const row = q.rows.find((r) => r.some(free));
        if (!row) break;
        const ids = row.filter(free);
        setFall(ids[Math.floor(rand() * ids.length)], now + 0.001 + k * Math.min(0.06, 1.0 / n));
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

  const haze = new Float32Array(3);
  // the colour of the air at the horizon, once the far scene is painted
  let farHaze: Float32Array | null = null;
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
    if (farHaze) haze.set(farHaze);
    else {
      haze[0] = 0.845 + (0.94 - 0.845) * w;
      haze[1] = 0.895 + (0.87 - 0.895) * w;
      haze[2] = 0.955 + (0.86 - 0.955) * w;
    }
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
      heroes: field?.heroes,
    });
  }
  const setHaze = (rgb: Float32Array) => {
    farHaze = rgb;
  };
  return { frame, draw, press, setHaze };
}

// ---------------------------------------------------------------- the photograph

type Photo = { tex: WebGLTexture };

/** the photograph, fetched and decoded off the page's thread where it can be (null if it cannot be had) */
async function fetchPhoto(url: string): Promise<ImageBitmap | null> {
  try {
    // a worker may be started from a blob: address, which a path from the site's root cannot be read against
    const res = await fetch(new URL(url, self.location.origin));
    if (!res.ok) return null;
    // (premultiplied, so its smaller copies blend the cut edge cleanly into the sky)
    return await createImageBitmap(await res.blob(), { premultiplyAlpha: "premultiply" });
  } catch {
    return null;
  }
}

/** puts the photograph on the graphics chip, with its smaller copies for the soft focus, and leaves it on unit 2 */
function upload(gl: WebGLRenderingContext, bmp: ImageBitmap): Photo | null {
  const tex = gl.createTexture();
  if (!tex) return null;
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.activeTexture(gl.TEXTURE0);
  return { tex };
}

/** where the photograph lies on a page of this shape: see uFit */
function fitPhoto(aspect: number, out: Float32Array) {
  const w = Math.max(aspect, PHOTO.minW);
  const h = w / PHOTO.aspect;
  // the summit a little under the top of the page, never so low that the meadow cuts the range near its top
  const row = Math.min(PHOTO.rows[1], Math.max(PHOTO.rows[0], PHOTO.peak[1] + (1 - HOR - PHOTO.peakAt) / h));
  // on a page narrower than the photograph, the slice shown is drawn toward the summit
  const half = aspect / 2 / w;
  const mid = Math.min(1 - half, Math.max(half, PHOTO.peak[0] - 0.02));
  out[0] = mid;
  out[1] = w;
  out[2] = row;
  out[3] = h;
}

// ---------------------------------------------------------------- the stage

/** the scene's recipe, for the engine */
export function snowStage(): StageConfig {
  let snow: Snow | null = null;
  // the photograph: decoded and waiting to go on the chip, then on it
  let bmp: ImageBitmap | null = null;
  let photo: Photo | null = null;
  // it could not be had: the scene stands without it
  let missing = false;
  const fit = new Float32Array(4);
  return {
    name: "snow",
    frag: FRAG,
    grades: GRADES,
    // the view never moves with the pointer: it only stirs the plants and the snow
    parallax: 0,
    maxScale: 1.25,
    onInit: function* (ctx) {
      // the photograph comes in while the field is planted (a page under 1100 pixels across, or a modest
      // machine, takes the smaller copy)
      fetchPhoto(ctx.width >= 1100 && ctx.density >= 0.75 ? PHOTO.urls.big : PHOTO.urls.small).then((b) => {
        bmp = b;
        missing = !b;
      });
      if (ctx.gl2) snow = yield* makeSnow(ctx.gl2, ctx);
      snow?.setHaze(new Float32Array(HAZE_RGB));
    },
    onFrame: (ctx) => {
      fitPhoto(ctx.width / Math.max(1, ctx.height), fit);
      ctx.gl.uniform1i(ctx.u("uPhoto"), 2);
      ctx.gl.uniform4fv(ctx.u("uFit"), fit);
      ctx.gl.uniform1f(ctx.u("uShown"), photo ? 1 : 0);
      snow?.frame(ctx);
    },
    onDraw: (ctx) => {
      snow?.draw(ctx);
      if (bmp && !photo) {
        photo = upload(ctx.gl, bmp);
        missing = !photo;
        bmp.close();
        bmp = null;
      }
    },
    // the page keeps the still picture until the mountains are in
    whole: () => !!photo || missing,
    onDown: (x, y) => snow?.press(x, y),
  };
}
