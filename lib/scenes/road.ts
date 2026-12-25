import { type StageConfig, viewport, makeBirds, BIRDS_GLSL, type FrameContext, type Grade, type Linked } from "@/lib/stage-engine";

/*
  The Contact page in light mode: a country road at sunset. A dry dirt track with two worn ruts runs
  straight into the distance between meadows of orange and red wildflowers, past a pylon and a row of poles,
  hedges, tree lines and a farmhouse or two, toward layered violet mountains with the sun sinking just above
  them under a few towering soft cumulus heaps. Wind turbines turn on the plain, birds drift over, and now
  and then a small car comes out from behind a far hedge and drives off up the road trailing gold dust. Ripe wheat stands thick in the near corners, swaying in the wind and parting where the
  pointer passes; flowers nod on their stems, butterflies wander, petals blow by and motes of dust hang in
  the low sun. Nothing moves with the pointer but the plants and the birds. Scrolling lets the sun go down,
  deeper gold and then a violet dusk with the first stars and the car's lamps lit, and near the end of the
  page the eye moves gently a little way up the road.
  The backdrop is one full-screen shader; the plants, the car and the small things in the air are real
  geometry drawn over it with the same perspective. Everything is drawn here, by code.
*/

// ---------------------------------------------------------------- the backdrop

// the copse right of the road that the car comes out from behind: its height in eye heights at x across the
// ground. The backdrop paints it and the car's own shader hides behind this same outline, so the two agree
const HEDGE_GLSL = /* glsl */ `
// a round crown rising out of the bushes, from eye height to its top
float crownTop(float x, float c, float r, float top){
  float u = (x - c) / r;
  if (abs(u) >= 1.0) return 0.0;
  return 1.0 + (top - 1.0) * sqrt(1.0 - u * u) + 0.05 * r * sin(x * 9.0 / r) + 0.025 * r * sin(x * 23.0 / r);
}
float hedgeTop(float x){
  if (x < 0.9 || x > 9.6) return 0.0;
  // a bank of bushes in rounded lumps, never lower than the car's roof...
  float h = 0.93 + 0.1 * sqrt(max(0.0, sin(x * 2.4 + 0.6))) + 0.07 * sqrt(max(0.0, sin(x * 5.3 + 2.0))) + 0.03 * sin(x * 13.0);
  // ...three trees standing up out of it...
  h = max(h, crownTop(x, 2.9, 0.85, 1.9));
  h = max(h, crownTop(x, 4.95, 1.25, 2.6));
  h = max(h, crownTop(x, 7.3, 0.95, 2.1));
  // ...standing close and full right up to the road, so the car shows only once it is nearly round the
  // turn, and rounded off out in the field
  h = max(h * sqrt(clamp((x - 1.05) / 0.3, 0.0, 1.0)), 0.92 * sqrt(max(0.0, 1.0 - (x - 1.12) * (x - 1.12) / 0.0484)));
  return h * sqrt(clamp((9.6 - x) / 0.9, 0.0, 1.0));
}
`;

const FRAG = /* glsl */ `
${BIRDS_GLSL}
${HEDGE_GLSL}
uniform float uSpin;               // how far the turbines have turned
uniform float uCamZ;               // how far the eye has moved up the road
uniform vec4 uCar;                 // the car's nose on the ground (across, along), its lamps on the road, shown
uniform float uHedge;              // how far off the hedge stands that the car comes out from behind

const float HORIZON = 0.36;
const vec2 SUN = vec2(-0.17, 0.555);
const float VPX = -0.02;           // where the road meets the horizon
const vec3 HAZE = vec3(1.0, 0.79, 0.62);

float sq(float x){ return x * x; }

vec4 clumps(vec2 q, float CS, float seed, float fray, out vec2 centre){
  vec2 gi = floor(q / CS);
  float bestP = -1e9;
  vec4 best = vec4(0.0);
  centre = vec2(0.0);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 cc0 = gi + vec2(float(i), float(j));
      vec4 r = cell(cc0 + vec2(seed, 17.0));
      vec2 cc = (cc0 + 0.5 + (r.xy - 0.5) * 0.55) * CS;
      vec2 n2 = (q - cc) / (CS * (0.72 + 0.5 * r.z));
      float inside = 1.0 - length(n2) + fray;
      if (inside <= 0.0) continue;
      float pri = -cc.y + r.x * 0.03;
      if (pri > bestP) { bestP = pri; best = vec4(n2, inside, r.w); centre = cc; }
    }
  }
  return best;
}

// how clearly a pattern of this size (in eye heights across, or along, the ground) still shows at distance d
float seeX(float period, float d){ return smoothstep(2.5, 6.0, period * d * uRes.y); }
float seeZ(float period, float d){ return smoothstep(2.5, 6.0, period * d * d * uRes.y); }

// ---------------------------------------------------------------- sky

vec3 skyBase(vec2 s){
  float h = clamp((s.y - HORIZON) / (1.0 - HORIZON), 0.0, 1.0);
  float sd = length((s - SUN) * vec2(0.75, 1.1));
  vec3 c = mix(vec3(1.0, 0.8, 0.52), vec3(0.98, 0.62, 0.45), smoothstep(0.1, 0.6, h));
  c = mix(c, vec3(0.5, 0.64, 0.7), smoothstep(0.45, 1.0, h) * smoothstep(-0.2, 0.9, s.x) * 0.85);
  c = mix(c, vec3(1.0, 0.94, 0.72), exp(-sd * 5.0) * 0.8);
  // the sun itself, a little flattened by the thick air low down
  float disc = length((s - SUN) * vec2(1.0, 1.08));
  c = mix(c, vec3(1.0, 0.98, 0.88), smoothstep(0.024, 0.021, disc));
  c += vec3(1.0, 0.85, 0.55) * exp(-disc * 30.0) * 0.5;
  return c;
}

vec3 sky(vec2 s){
  vec3 c = skyBase(s);
  // the first stars, once dusk has come
  float night = smoothstep(0.65, 1.0, uScroll);
  if (night > 0.0) {
    vec2 g = s * 140.0;
    vec4 r = cell(floor(g) + 300.0);
    float star = step(0.985, r.w) * smoothstep(0.25, 0.0, length(fract(g) - 0.5 - (r.xy - 0.5) * 0.6));
    c += vec3(1.0, 0.95, 0.9) * star * night * smoothstep(0.55, 0.85, s.y) * (0.6 + 0.4 * sin(uTime * 2.0 + r.z * 30.0)) * 1.4;
  }
  return c;
}

// ---------------------------------------------------------------- clouds

// billow noise: rounded lobes with creases between them, as on a cauliflower
float bnz(vec2 p){ return abs(nz(p) * 2.0 - 1.0); }
float smax(float a, float b, float k){
  float h = max(k - abs(a - b), 0.0) / k;
  return max(a, b) + h * h * k * 0.25;
}
// a heap's broad form: a wide base mass with a taller tower rising out of it off centre, the edge boiling
float heapField(vec2 q, float ww, float k, float t){
  float tx = (fract(k * 0.37) - 0.5) * 0.6 * ww;
  float base = 1.0 - length(vec2(q.x / ww, (q.y - 0.22) / (q.y > 0.22 ? 0.42 : 0.3)));
  float tower = 1.0 - length(vec2((q.x - tx) / (ww * 0.58), (q.y - 0.6) / 0.5));
  float up = 0.55 + 0.6 * smoothstep(0.0, 1.0, q.y);
  vec2 p = q * 1.7 + vec2(k * 3.1 + t, k);
  float lobes = bnz(p) * 0.6 + bnz(ROT * p * 2.03 + 5.0) * 0.4;
  // the lobes may push the edge out only a little way past the form, so no stray puff floats free of it
  float env = smax(base, tower, 0.3);
  return env + min((lobes - 0.42) * 0.75 * up, 0.1 + max(env, 0.0));
}
// the billows on it: rounded lumps on lumps
float billow(vec2 q, float k, float t){
  vec2 p = q * 4.4 + vec2(k * 2.3, -t * 1.5);
  return (bnz(p) * 0.65 + bnz(ROT * p * 2.03 + 3.0) * 0.35 - 0.42) * 0.42 + (nz(q * 12.0 + k * 7.0) - 0.5) * 0.06;
}
// a big cumulus heap, its billowed top lit pink-white and peach by the low sun, its shaded base melting into
// the haze. base is the middle of its foot, w its half width, ht its height
vec3 heap(vec2 s, vec3 c, vec2 base, float w, float ht, float k){
  vec2 q = (s - base) / ht;
  float ww = w / ht;
  if (abs(q.x) > ww * 1.5 || q.y < -0.4 || q.y > 1.5) return c;
  float t = uTime * 0.008;
  float F = heapField(q, ww, k, t);
  if (F < -0.5) return c;
  float boil = 0.45 + 0.75 * smoothstep(0.0, 1.0, q.y);
  float D = F + min(billow(q, k, t) * boil, max(F + 0.12, 0.0));
  if (D <= 0.0) return c;
  // light falling on the billows from above and from the sun's side: how quickly the cloud thins a step
  // that way tells the faces turned to the light from the ones turned away
  vec2 L = normalize(mix(vec2(0.0, 1.0), normalize(SUN - s), 0.45));
  vec2 q2 = q + L * 0.07;
  float F2 = heapField(q2, ww, k, t);
  float D2 = F2 + min(billow(q2, k, t) * boil, max(F2 + 0.12, 0.0));
  float lit = clamp((D - D2) * 4.0 + 0.5, 0.0, 1.0);
  float up = smoothstep(-0.1, 1.0, q.y);
  float th = smoothstep(0.0, 0.9, D);
  vec2 nB = normalize(vec2(q.x / (ww * ww), (q.y - 0.4) / 0.36));
  float face = dot(nB, normalize(SUN - s));
  vec3 shade = mix(vec3(0.74, 0.68, 0.85), c, 0.3);
  vec3 col = mix(shade, vec3(1.0, 0.9, 0.88), clamp(0.1 + 0.75 * lit + 0.45 * up - 0.25 * th, 0.0, 1.0));
  // the lit billows blush with the sunset, and the sides facing the low sun go peach, then rose
  col = mix(col, vec3(1.0, 0.83, 0.8), lit * up * 0.35);
  col = mix(col, vec3(1.0, 0.78, 0.64), smoothstep(-0.1, 0.9, face) * (0.25 + 0.4 * lit) * (1.0 - 0.4 * up));
  // close to the sun its thin edges glow
  float dS = length((s - SUN) * vec2(1.0, 1.3));
  col += vec3(1.0, 0.86, 0.7) * (1.0 - smoothstep(0.0, 0.25, D)) * 0.4 * exp(-dS * 4.0) * max(face, 0.0);
  // the base dissolves into the warm haze below
  float foot = smoothstep(-0.3, 0.25, q.y);
  col = mix(c, col, 0.55 + 0.45 * foot);
  // a soft edge a few pixels wide, never a hard line and never a blur
  return mix(c, col, smoothstep(0.0, 15.0 / (uRes.y * ht), D) * foot * 0.97);
}

// small soft heaps far off, low over the hills, mostly lost in the haze
float farD(vec2 u){
  float H = smoothstep(0.38, 0.82, nz(vec2(u.x * 0.42, 45.6))) * smoothstep(0.2, 0.55, nz(vec2(u.x * 0.06, 30.8)));
  return H * 0.9 - 0.14 - abs(u.y - 0.3) * 1.3 + (fbm3(u * 2.1 + vec2(22.0, 6.0)) - 0.5) * 0.75;
}
vec3 farClouds(vec2 s, vec3 c){
  vec2 u = vec2(s.x * 26.0 + uTime * 0.03 + 222.0, (s.y - 0.53) * 26.0);
  if (u.y < -0.6 || u.y > 1.6) return c;
  float D = farD(u);
  if (D <= 0.0) return c;
  float up = smoothstep(-0.3, 1.0, u.y);
  vec3 col = mix(mix(vec3(0.82, 0.74, 0.84), c, 0.35), vec3(1.0, 0.9, 0.86), up);
  col = mix(col, c, 0.4);
  return mix(c, col, smoothstep(0.0, 0.3, D) * smoothstep(-0.4, 0.3, u.y) * 0.85);
}

vec3 clouds(vec2 s, vec3 c){
  if (s.y < HORIZON + 0.1) return c;
  // far to near: the soft band over the hills, then the heaps
  c = farClouds(s, c);
  if (uRes.x < uRes.y) {
    // a tall screen gets one towering heap of its own, just clear of the sun
    return heap(s, c, vec2(0.06, 0.56), 0.21, 0.29, 9.0);
  }
  c = heap(s, c, vec2(-0.06, 0.835), 0.24, 0.2, 3.0);
  c = heap(s, c, vec2(-0.62, 0.71), 0.34, 0.23, 7.0);
  c = heap(s, c, vec2(0.5, 0.6), 0.27, 0.32, 11.0);
  return c;
}

// ---------------------------------------------------------------- mountains

float ridged(vec2 q){
  float a = 0.5, v = 0.0, w = 1.0;
  for (int i = 0; i < 4; i++) {
    float n = 1.0 - abs(nz(q) * 2.0 - 1.0);
    n *= n;
    v += a * n * w;
    w = clamp(n * 1.6, 0.0, 1.0);
    q = ROT * q * 2.1;
    a *= 0.5;
  }
  return v;
}
// a ridged line, for broken crests
float rid1(float x, float seed){
  float v = 0.0, a = 0.5, f = 1.0;
  for (int i = 0; i < 4; i++) {
    float n = 1.0 - abs(nz(vec2(x * f, seed + float(i) * 17.0)) * 2.0 - 1.0);
    v += a * n * n;
    f *= 2.13;
    a *= 0.48;
  }
  return v;
}
// a peak with concave flanks
float peakF(float x, float c, float w, float hgt){
  float t = max(0.0, 1.0 - abs(x - c) / w);
  return hgt * t * sqrt(t);
}

float farEnv(float x){
  float e = peakF(x, 0.34, 0.5, 0.22);
  e = max(e, peakF(x, 0.61, 0.42, 0.2));
  e = max(e, peakF(x, 0.9, 0.5, 0.15));
  e = max(e, peakF(x, 0.08, 0.36, 0.1));
  e = max(e, peakF(x, -0.53, 0.42, 0.12));
  e = max(e, peakF(x, -0.88, 0.36, 0.085));
  return HORIZON + 0.035 + e;
}
float farTop(float x){
  float e = farEnv(x);
  float amp = 0.25 + (e - HORIZON) * 2.6;
  return e + (rid1(x * 5.0, 3.0) - 0.3) * 0.05 * amp + (nz(vec2(x * 23.0, 9.0)) - 0.5) * 0.008 * amp;
}
float midEnv(float x){
  float e = 0.028 + 0.035 * fbm3(vec2(x * 2.2, 5.0));
  e += peakF(x, 0.5, 0.36, 0.065) + peakF(x, -0.42, 0.32, 0.045) + peakF(x, 0.86, 0.3, 0.05);
  e -= 0.018 * exp(-sq((x - SUN.x) * 4.0));
  return HORIZON + e;
}
float midTop(float x){
  float e = midEnv(x);
  return e + (rid1(x * 9.0, 21.0) - 0.3) * 0.024 * (0.4 + (e - HORIZON) * 8.0) + (nz(vec2(x * 41.0, 27.0)) - 0.5) * 0.005;
}

// a mountain face: the broad slope of the range, and spurs and gullies running down it, lit from the sun's side
vec3 mountain(vec2 s, float top, float slope, float sc, float seed, vec3 shade, vec3 lit, float haze){
  float dd = max(top - s.y, 0.0);
  float side = s.x > SUN.x ? 1.0 : -1.0;
  // fall lines run down and away from the crest
  float m = slope / (slope * slope + 0.3);
  vec2 g = vec2((s.x + m * dd * 0.9) * sc, dd * sc * 0.8 + seed);
  g += (vec2(fbm3(g * 0.7), fbm3(g * 0.7 + 4.3)) - 0.5) * 1.1;
  float r0 = ridged(g), r1 = ridged(g + vec2(0.1, 0.0));
  float spur = (r1 - r0) / 0.1;
  // broader buttresses, a scale up
  vec2 g2 = vec2((s.x + m * dd * 0.6) * sc * 0.4, dd * sc * 0.3 + seed * 1.7);
  float b0 = fbm3(g2), b1 = fbm3(g2 + vec2(0.08, 0.0));
  float butt = (b1 - b0) / 0.08;
  float face = slope * side * 0.85 + spur * side * 0.3 + butt * side * 0.5 + 0.05;
  float l = smoothstep(-0.5, 0.6, face);
  vec3 col = mix(shade, lit, l);
  col *= 0.84 + 0.26 * r0;
  // the crest catching the light
  col += vec3(1.0, 0.76, 0.58) * fall(0.0, 0.0035, dd) * l * 0.22;
  // the air thickens toward the plain, and glows under the sun
  float hz = haze * (0.35 + 0.65 * fall(0.0, 0.12, s.y - HORIZON)) + 0.18 * exp(-abs(s.x - SUN.x) * 3.0);
  hz += 0.25 * fall(0.0, 0.035, s.y - HORIZON);
  return mix(col, vec3(1.0, 0.77, 0.63), clamp(hz, 0.0, 0.95));
}

// ---------------------------------------------------------------- the plain, turbines, power line

// a wind turbine: a slender tower, a nacelle, three turning blades
float turbine(vec2 s, vec2 base, float h, float phase){
  float d = 1.0;
  vec2 hub = base + vec2(0.0, h);
  vec2 r = seg(s, base, hub);
  d = min(d, r.x - mix(0.0016, 0.0008, r.y) * h * 6.0);
  for (int i = 0; i < 3; i++) {
    float a = phase + float(i) * 2.0944;
    vec2 tip = hub + vec2(sin(a), cos(a)) * h * 0.55;
    vec2 b = seg(s, hub, tip);
    d = min(d, b.x - mix(0.0012, 0.0003, b.y) * h * 6.0);
  }
  d = min(d, length(s - hub) - h * 0.03);
  return d;
}

vec3 plain(vec2 s, vec3 c){
  // hedges and round trees standing on the far plain, soft in the haze
  vec2 cen;
  vec4 lump = clumps(s, 0.011, 61.0, (fbm3(s * 230.0) - 0.5) * 0.55, cen);
  float tp = HORIZON - 0.002 + 0.026 * smoothstep(0.5, 0.72, fbm3(vec2(cen.x * 6.0, 9.0))) * step(0.12, abs(cen.x - VPX));
  if (lump.z > 0.0 && cen.y < tp && cen.y > HORIZON - 0.008) {
    float zz = sqrt(max(0.0, 1.0 - dot(lump.xy, lump.xy)));
    float lit = clamp(dot(normalize(vec3(lump.xy, zz)), normalize(vec3(SUN.x < cen.x ? -0.7 : 0.7, 0.5, 0.2))), 0.0, 1.0);
    vec3 tc = mix(vec3(0.36, 0.25, 0.3), vec3(0.78, 0.5, 0.4), lit * lit);
    tc = mix(tc, HAZE, 0.32 + 0.25 * exp(-abs(cen.x - SUN.x) * 3.0));
    c = mix(c, tc, smoothstep(0.0, 0.14, lump.z));
  }
  // turbines on the plain, turning, pale in the haze
  if (s.x > 0.08) {
    for (int i = 0; i < 4; i++) {
      float fi = float(i);
      vec2 base = vec2(0.14 + fi * 0.09 + fi * fi * 0.012, HORIZON + 0.001);
      float h = 0.05 - fi * 0.006;
      float d = turbine(s, base, h, uSpin * (1.0 + fi * 0.13) + fi * 1.7);
      c = mix(c, mix(vec3(0.96, 0.84, 0.78), HAZE, 0.1 + fi * 0.06), smoothstep(0.0012, 0.0, d) * 0.85);
    }
  }
  return c;
}

// the pylon on the left and the poles along the road, with their wires sagging between them. The poles
// stand at real places on the ground, so they come a little nearer as the eye moves up the road.
vec3 powerline(vec2 s, vec3 c){
  vec3 ink = vec3(0.24, 0.14, 0.16);
  float d = 1.0;
  // the pylon: a tapering lattice, its feet planted in the field
  vec2 pb = vec2(-0.5, HORIZON - 0.016);
  float ph = 0.316;
  float u = (s.y - pb.y) / ph;
  if (u > 0.0 && u < 1.0) {
    float hw = mix(0.026, 0.004, pow(u, 0.62));
    float leg = abs(abs(s.x - pb.x) - hw);
    d = min(d, leg - 0.0012);
    float cross = abs(fract(u * 9.0) - 0.5) * 2.0;
    float brace = abs(abs(s.x - pb.x) - hw * cross);
    if (abs(s.x - pb.x) < hw) d = min(d, brace - 0.0007);
    for (int k = 0; k < 2; k++) {
      float ay = pb.y + ph * (0.78 + float(k) * 0.12);
      float aw = 0.05 - float(k) * 0.012;
      if (abs(s.y - ay) < 0.0015 && abs(s.x - pb.x) < aw) d = min(d, 0.0);
    }
  }
  c = mix(c, mix(ink, HAZE, 0.12), smoothstep(0.0012, 0.0, d));
  // poles receding along the right of the road, paler as they go
  vec2 top0 = vec2(0.0);
  for (int i = 0; i < 6; i++) {
    float k = float(i);
    float z = 8.33 * (1.0 + k * 0.9) - uCamZ;
    float px = VPX + (2.75 + 0.167 * (1.0 + k * 0.9)) / z;
    float py = HORIZON - 1.0 / z;
    float h = 2.17 / z;
    if (i == 0) top0 = vec2(px, py + h * 0.92);
    float foot = py;
    float hz = uHedge - uCamZ;
    if (z > hz && abs(s.x - px) < 0.3 / z) foot = max(py, HORIZON - (1.0 - hedgeTop((px - VPX) * hz)) / hz);
    vec2 r = seg(s, vec2(px, foot), vec2(px, py + h));
    float dp = r.x - 0.025 / z;
    if (abs(s.y - (py + h * 0.92)) < 0.015 / z + 0.0004 && abs(s.x - px) < 0.29 / z) dp = min(dp, 0.0);
    c = mix(c, mix(ink, HAZE, k * 0.07), smoothstep(0.0012, 0.0, dp));
  }
  // wires: from the top left corner to the pylon, and on along the poles
  for (int w = 0; w < 3; w++) {
    float fw = float(w);
    float ax = -0.5 - 0.05 + fw * 0.05;
    float ay = HORIZON - 0.01 + 0.31 * 0.9;
    float t = clamp((s.x - (-1.0)) / (ax + 1.0), 0.0, 1.0);
    float yy = mix(1.06 - fw * 0.03, ay, t) - 0.06 * sin(3.1416 * t);
    if (s.x < ax) c = mix(c, ink, smoothstep(0.0011, 0.0, abs(s.y - yy)) * 0.9);
    float t2 = clamp((s.x - ax) / (top0.x + 0.01 - ax), 0.0, 1.0);
    float yy2 = mix(ay, top0.y - 0.008, t2) - 0.035 * sin(3.1416 * t2);
    if (s.x > ax && s.x < top0.x + 0.01) c = mix(c, ink, smoothstep(0.0009, 0.0, abs(s.y - yy2)) * 0.8);
  }
  return c;
}

// a leafy mound seen against the light: dark beneath, its upper, sunward edge burning gold
vec3 moundShade(vec2 n2, float inside, vec3 dark, vec3 lit, float x){
  float up = smoothstep(-0.7, 0.9, n2.y);
  float edge = 1.0 - smoothstep(0.0, 0.25, inside);
  float sunward = clamp(0.65 * n2.y + 0.55 * n2.x * sign(SUN.x - x) + 0.15, 0.0, 1.0);
  vec3 col = mix(dark, lit, up * 0.8);
  col *= 0.7 + 0.3 * smoothstep(-1.2, 0.2, n2.y);
  return col + vec3(1.0, 0.64, 0.34) * edge * sunward * (0.15 + 0.5 * exp(-abs(x - SUN.x) * 1.5));
}

// round trees about the pylon's feet, and tufts of grass where the poles stand
vec3 feet(vec2 s, vec3 c){
  if (s.y > HORIZON + 0.07) return c;
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    vec4 r = cell(vec2(fi, 77.0));
    // a pair close together left of the pylon, one behind it, two further right, all of a size of their own
    vec3 t = i == 0 ? vec3(-0.71, 0.017, 0.006) : (i == 1 ? vec3(-0.665, 0.024, 0.01) : (i == 2 ? vec3(-0.535, 0.013, 0.0) : (i == 3 ? vec3(-0.405, 0.021, 0.008) : vec3(-0.3, 0.011, 0.002))));
    vec2 base = vec2(t.x, HORIZON - 0.008 - t.z);
    float R = t.y;
    vec2 cen = base + vec2(0.0, R * 0.95 + 0.004);
    vec2 n = (s - cen) / vec2(R * (1.05 + 0.3 * r.z), R);
    if (abs(n.x) > 1.8 || n.y > 1.8 || s.y < base.y - 0.004) continue;
    float fr = (fbm3((s - cen) * 120.0 + fi * 9.0) - 0.5) * 0.6 + (fbm3((s - cen) * 300.0 + fi * 3.0) - 0.5) * 0.25;
    float inside = 1.0 - length(n) + fr;
    // contact shadow on the field
    c *= 1.0 - 0.35 * exp(-sq((s.x - base.x) / (R * 1.4)) - sq((s.y - base.y) / 0.003));
    float trunk = fall(0.0008, 0.0016, abs(s.x - base.x)) * step(base.y, s.y) * step(s.y, cen.y);
    c = mix(c, vec3(0.2, 0.13, 0.15), trunk);
    if (inside > 0.0) {
      vec3 tc = moundShade(n, inside, vec3(0.2, 0.15, 0.2), vec3(0.42, 0.32, 0.26), s.x);
      c = mix(c, mix(tc, HAZE, 0.12), smoothstep(0.0, 0.06, inside));
    }
  }
  for (int i = 0; i < 6; i++) {
    float k = float(i);
    float z = 8.33 * (1.0 + k * 0.9) - uCamZ;
    float px = VPX + (2.75 + 0.167 * (1.0 + k * 0.9)) / z;
    float py = HORIZON - 1.0 / z;
    vec2 n = (s - vec2(px, py + 0.0167 / z)) / vec2(0.167 / z, 0.0667 / z);
    if (abs(n.x) > 1.8 || abs(n.y) > 2.2 || z > uHedge - uCamZ) continue;
    n.y *= n.y < 0.0 ? 0.45 : 1.0;
    float inside = 1.0 - length(n) + (fbm3(s * 19.2 * z + k * 7.0) - 0.5) * 0.9;
    c *= 1.0 - 0.3 * exp(-dot(n * vec2(0.8, 1.6), n * vec2(0.8, 1.6))) * step(inside, 0.0);
    if (inside > 0.0) c = mix(c, moundShade(n, inside, vec3(0.17, 0.16, 0.2), vec3(0.4, 0.36, 0.24), s.x), smoothstep(0.0, 0.08, inside));
  }
  return c;
}

// ---------------------------------------------------------------- the road and the meadow beneath the plants

vec3 ground(vec2 s){
  float d = max(HORIZON - s.y, 0.0006);
  float rx = s.x - VPX;
  float Zr = 1.0 / d;
  float X = rx * Zr, Z = Zr + uCamZ;               // across and along the ground, in eye heights
  float pxW = 1.0 / (uRes.y * d);                  // one pixel, in eye heights across the ground
  float back = exp(-abs(s.x - SUN.x) * 1.4);       // looking toward the sun, against the light
  float glow = fall(0.0, 0.16, d);                 // the far ground, under the low sun
  float wave = sin(X * 1.2 + uTime * 1.3 + Z * 0.5 + fbm3(vec2(X, Z) * 0.2) * 3.0) * 0.5 + 0.5;

  // ---- the road: dry packed earth with two worn wheel ruts, grit and small stones close by
  float sd = X < 0.0 ? -1.0 : 1.0;
  float halfW = 0.64 + (fbm3(vec2(Z * 0.35, sd * 7.0 + 3.0)) - 0.5) * 0.22 + 0.004 / d;
  float verge = (fbm3(vec2(X * 2.6, Z * 0.9) + 9.0) - 0.5) * 0.34 * seeZ(1.1, d);
  float edgeD = abs(X) - halfW + verge;
  float onRoad = 1.0 - smoothstep(-0.025 - pxW, 0.025 + pxW, edgeD);
  float lane = X / halfW, al = abs(lane);
  float rut = exp(-sq((al - 0.5) / 0.16));
  vec3 soil = mix(vec3(0.8, 0.62, 0.52), vec3(0.66, 0.5, 0.43), smoothstep(0.02, 0.3, d));
  float clod = fbm3(vec2(X * 6.0, Z * 2.2));
  soil *= 1.0 + (clod - 0.5) * 0.4 * min(seeX(0.17, d), seeZ(0.45, d));
  float stria = fbm3(vec2(X * 26.0, Z * 0.5));
  soil *= 1.0 + (stria - 0.5) * 0.55 * (0.3 + rut) * seeX(0.04, d);
  float grit = nz(vec2(X, Z * 0.3) * 55.0);
  soil *= 1.0 + (grit - 0.5) * 0.3 * min(seeX(0.018, d), seeZ(0.06, d));
  // fine pebbles, each lit on top and dark at its foot
  vec2 pg = vec2(X * 34.0, Z * 10.0);
  vec4 pr = cell(floor(pg) + 90.0);
  vec2 pf = fract(pg) - 0.5 - (pr.xy - 0.5) * 0.5;
  float peb = step(0.66, pr.w) * smoothstep(0.3, 0.12, length(pf * vec2(1.0, 1.3)));
  float pv = min(seeX(0.03, d), seeZ(0.1, d));
  soil *= 1.0 + peb * (0.12 + 0.3 * smoothstep(-0.2, 0.2, pf.y) - 0.18 * pr.z) * pv;
  // the ruts, pressed darker and smoother, and the hump between them dry and pale with dust
  soil = mix(soil, soil * vec3(0.8, 0.76, 0.8), rut * 0.75);
  soil *= 1.0 + 0.08 * exp(-sq((al - 0.3) / 0.08)) + 0.04 * smoothstep(0.22, 0.0, al);
  // far off the road goes soft under a haze of its own dust
  soil = mix(soil, vec3(1.0, 0.86, 0.72), fall(0.0, 0.1, d) * 0.32);
  // a warm sheen running out toward the sun
  soil = mix(soil, vec3(1.0, 0.83, 0.64), glow * glow * 0.6);
  soil += vec3(1.0, 0.7, 0.45) * glow * back * (0.04 + 0.1 * rut);
  soil *= 0.82 + 0.18 * smoothstep(-0.02, -0.2, edgeD);
  // the car's lamps light the road ahead of it, once dusk comes
  float ahead = Z - uCar.y;
  soil += vec3(1.0, 0.82, 0.55) * uCar.z * uCar.w * smoothstep(0.0, 0.8, ahead) * exp(-max(ahead, 0.0) * 0.22)
    * exp(-sq((X - uCar.x) / (0.3 + max(ahead, 0.0) * 0.05))) * 0.55;

  // ---- the meadow under the standing flowers: drifts of colour in dark foliage, golden in the haze
  float drift = smoothstep(0.26, 0.6, fbm3(vec2(X * 0.18, Z * 0.06) + 3.0));
  float hueN = nz(vec2(X * 0.22, Z * 0.07) + 20.0);
  float near = smoothstep(0.02, 0.26, d);
  vec3 leafD = mix(vec3(0.62, 0.38, 0.38), vec3(0.13, 0.12, 0.18), near);
  vec3 leafL = mix(vec3(0.88, 0.56, 0.4), vec3(0.32, 0.32, 0.22), near);
  // the colour a drift takes from afar: orange, here and there red or rose
  vec3 mass = hueN < 0.4 ? vec3(1.0, 0.52, 0.2) : (hueN < 0.68 ? vec3(0.95, 0.3, 0.17) : vec3(1.0, 0.56, 0.52));
  vec3 bloom = mix(vec3(1.0, 0.6, 0.34), mass, near);
  // clumps and the shade between them, in the ground's own perspective, shrinking with distance
  vec2 P = vec2(X, log(Z));
  float cl = fbm3(P * 7.0 + 5.0);
  float top = smoothstep(0.38, 0.72, cl);
  vec3 fol = mix(leafD, leafL, top * 0.75) * (0.62 + 0.38 * top);
  // dabs of colour where the flowers crowd, each row of them staggered and wandering, so they never line up
  vec2 fg = P * 26.0;
  fg.y += (nz(vec2(X * 1.3, P.y * 3.0) + 60.0) - 0.5) * 2.4;
  fg.x += floor(fg.y) * 0.618 + (nz(vec2(P.y * 6.0, X * 0.8) + 40.0) - 0.5) * 3.0;
  vec4 f4 = cell(floor(fg) + vec2(400.0, 7.0));
  vec2 fp = fract(fg) - 0.5 - (f4.xy - 0.5) * vec2(0.4, 0.6);
  float dab = step(f4.w, drift * (0.25 + 0.75 * top)) * smoothstep(0.42, 0.22, length(fp * vec2(1.0, 1.4)));
  float dv = smoothstep(0.07, 0.14, d);
  vec3 midF = mix(fol, mass * (0.65 + 0.4 * top), drift * (0.25 + 0.5 * top) * (1.0 - dv * 0.6));
  midF = mix(midF, mass * (0.8 + 0.35 * smoothstep(-0.3, 0.3, fp.y)), dab * dv);
  vec3 farF = mix(mix(leafD, leafL, 0.4), bloom, drift * 0.75);
  float rows = fbm3(vec2(X * 0.6, Z * 0.3) + 11.0);
  farF *= 1.0 + (rows - 0.5) * 0.16 * seeZ(3.3, d) * seeX(1.6, d);
  // further out the meadows give way to a patchwork of other fields: stubble gold, sage, rose, lavender
  float pc = fbm3(vec2(X * 0.05, Z * 0.035) + 31.0);
  float pc2 = nz(vec2(X * 0.07, Z * 0.05) + 55.0);
  vec3 crop = mix(vec3(1.0, 0.74, 0.46), vec3(0.76, 0.64, 0.46), smoothstep(0.38, 0.48, pc));
  crop = mix(crop, vec3(0.96, 0.6, 0.55), smoothstep(0.56, 0.66, pc));
  crop = mix(crop, vec3(0.76, 0.62, 0.76), smoothstep(0.7, 0.8, pc2));
  farF = mix(farF, crop * (0.92 + 0.16 * rows), 0.6 * smoothstep(18.0, 36.0, Z));
  vec3 field = mix(farF, midF, smoothstep(0.025, 0.07, d));
  field += vec3(1.0, 0.7, 0.4) * back * glow * 0.14;
  vec3 col = mix(field, soil, onRoad);

  // ---- hedgerows far out on the plain: bushes in rounded lumps, dark against the light, gilded along the top
  if (d < 0.07) {
    for (int k = 2; k >= 0; k--) {
      float fk = float(k);
      float Zk = 15.0 + fk * 10.0 + fk * fk * 4.0 - uCamZ;
      float Xh = rx * Zk;
      if (abs(Xh) < 1.4) continue;
      float present = smoothstep(0.4, 0.52, nz(vec2(Xh * 0.1, fk * 9.0 + 3.0)));
      if (present <= 0.0) continue;
      float Y = (s.y - HORIZON) * Zk + 1.0;          // height above the ground there, in eye heights
      if (Y < -0.05 || Y > 0.8) continue;
      float lump = sqrt(max(0.0, sin(Xh * 1.6 + nz(vec2(Xh * 0.5, fk * 7.0)) * 6.0)));
      float ht = (0.05 + 0.36 * lump + 0.22 * smoothstep(0.7, 0.85, nz(vec2(Xh * 0.7, fk * 3.0 + 40.0)))) * present;
      float pxh = Zk / uRes.y;
      float edge = ht + (nz(vec2(Xh, Y) * 8.0 + fk * 5.0) - 0.5) * 0.08;
      float hA = smoothstep(edge + pxh, edge - pxh, Y) * smoothstep(-pxh, pxh, Y);
      if (hA <= 0.0) continue;
      float leaf = nz(vec2(Xh, Y) * 9.0 + fk * 3.0);
      vec3 hc = mix(vec3(0.26, 0.18, 0.24), vec3(0.52, 0.36, 0.34), smoothstep(0.0, ht, Y) * 0.5 + leaf * 0.25);
      hc += vec3(1.0, 0.66, 0.36) * smoothstep(edge - 3.0 * pxh, edge, Y) * (0.25 + 0.6 * back);
      hc = mix(hc, HAZE, 0.2 + fk * 0.17);
      col = mix(col, hc, hA);
    }
  }
  // gusts running through the flowers
  col *= 1.0 + (wave - 0.5) * 0.06 * (1.0 - onRoad);
  // the far fields dissolve into the haze
  return mix(col, HAZE, fall(0.0, 0.05, d) * 0.75);
}

// ---------------------------------------------------------------- the copse, tree lines and farms far out on the plain

// what the air does to a thing this far off: aerial perspective, then the haze itself
vec3 airAt(vec3 c, float zv, float air){
  float d = 1.0 / zv;
  c = mix(c, c * 0.6 + vec3(0.5, 0.32, 0.28), (1.0 - smoothstep(0.02, 0.26, d)) * air);
  return mix(c, HAZE, (1.0 - smoothstep(0.0, 0.05, d)) * 0.75);
}

// the copse right of the road that the car comes out from behind: a bank of bushes with three trees in it,
// dark against the low sun, every edge turned to it gilded
vec3 entryHedge(vec2 s, vec3 c, inout float near){
  float zv = uHedge - uCamZ;
  float x = (s.x - VPX) * zv;
  float Y = 1.0 + (s.y - HORIZON) * zv;            // height above the ground there, in eye heights
  if (Y < -0.3 || Y > 2.8 || x < 0.8 || x > 9.7) return c;
  float ht = hedgeTop(x);
  if (ht <= 0.001) return c;
  float px = zv / uRes.y;                          // one pixel there, in eye heights
  // above the height of the car's roof, where it can never be seen through, the crowns and bush tops break
  // up into ragged leafy clumps; below it the outline stays exactly the one the car hides behind
  float rag = (fbm3(vec2(x, Y) * 4.0 + 90.0) - 0.5) * mix(0.3, 0.6, smoothstep(1.1, 1.4, ht)) * smoothstep(0.92, 1.02, ht);
  ht = max(min(ht, 0.9), ht + rag);
  // its shade falls on the field in front of it
  if (Y < 0.0) return c * (1.0 - 0.3 * smoothstep(0.2, 0.6, ht) * smoothstep(-1.2 * ht / zv - px, 0.0, Y));
  float a = smoothstep(ht + px * 0.8, ht - px * 0.8, Y);
  if (a <= 0.0) return c;
  float back = exp(-abs(s.x - SUN.x) * 1.4);
  // leafy clumps, bigger up in the crowns, each lit on the side toward the sun and dark on the other
  vec2 lp = vec2(x, Y) * mix(6.0, 3.2, smoothstep(1.05, 1.3, Y)) + 70.0;
  float leaf = fbm3(lp);
  float rim = clamp((leaf - fbm3(lp + vec2(-0.25, 0.3))) * 6.0 + 0.5, 0.0, 1.0);
  vec3 hc = mix(vec3(0.15, 0.11, 0.16), vec3(0.32, 0.24, 0.25), smoothstep(0.0, 2.4, Y) * 0.15 + rim * 0.2);
  hc *= 0.88 + 0.24 * leaf;
  hc += vec3(1.0, 0.62, 0.32) * smoothstep(ht - 4.0 * px, ht, Y) * (0.15 + 0.55 * back);
  near = max(near, a);
  return mix(c, airAt(hc, zv, 0.24), a);
}

// one round-headed tree of a far line, standing in its own stretch of it
float lineTree(float X, float k, float seed){
  vec4 r = cell(vec2(k, seed + 40.0));
  if (r.w < 0.3) return 0.0;
  float rr = 0.7 + 0.6 * r.z;
  float u = (X - (k + 0.5 + (r.x - 0.5) * 0.6) * 1.7) / rr;
  if (abs(u) >= 1.0) return 0.0;
  return 1.3 + 1.5 * r.y - rr * (1.0 - sqrt(1.0 - u * u));
}
// a line of trees along a far field boundary, joined by low hedge, each line back paler in the haze
vec3 treeLine(vec2 s, vec3 c, float Zw, float seed){
  float zv = Zw - uCamZ;
  float X = (s.x - VPX) * zv;
  float Y = 1.0 + (s.y - HORIZON) * zv;
  if (Y < -0.1 || Y > 3.2 || abs(X) < 2.0) return c;
  float present = smoothstep(0.3, 0.45, nz(vec2(X * 0.045, seed))) * smoothstep(2.0, 3.0, abs(X));
  if (present <= 0.0) return c;
  float px = zv / uRes.y;
  float k = floor(X / 1.7);
  float top = max(0.4 + 0.3 * nz(vec2(X * 0.8, seed + 3.0)), max(lineTree(X, k, seed), max(lineTree(X, k - 1.0, seed), lineTree(X, k + 1.0, seed))));
  top *= present;
  top += (nz(vec2(X * 6.0, Y * 6.0) + seed) - 0.5) * 0.2 * step(0.05, top);
  float a = smoothstep(top + px, top - px, Y) * smoothstep(-px, px, Y);
  if (a <= 0.0) return c;
  float back = exp(-abs(s.x - SUN.x) * 1.4);
  vec3 tc = mix(vec3(0.3, 0.21, 0.27), vec3(0.48, 0.34, 0.35), smoothstep(0.0, 2.6, Y) * 0.6);
  tc *= 0.85 + 0.3 * nz(vec2(X, Y) * 3.0 + seed);
  tc += vec3(1.0, 0.62, 0.34) * smoothstep(top - 4.0 * px, top, Y) * (0.1 + 0.4 * back);
  return mix(c, airAt(tc * 0.9, zv, 0.22), a);
}

// a farmhouse with its chimney, a gambrel-roofed barn beside it and a tree on the other side, all against the
// light; once it goes the windows are lit
vec3 farmhouse(vec2 s, vec3 c, vec2 at, float flip){
  float zv = at.y - uCamZ;
  float X = ((s.x - VPX) * zv - at.x) * flip;
  float Y = 1.0 + (s.y - HORIZON) * zv;
  if (X < -4.4 || X > 3.2 || Y < -0.1 || Y > 3.2) return c;
  float px = zv / uRes.y;
  // the house: walls, a pitched roof overhanging them, a chimney
  float roofY = 1.3 + 1.0 * max(0.0, 1.0 - abs(X) / 1.25);
  float house = max(abs(X) - 1.0, Y - min(roofY, 1.32));
  float roof = max(abs(X) - 1.18, max(Y - roofY, 1.18 - Y));
  float chim = max(abs(X - 0.5) - 0.09, max(Y - 2.5, 1.5 - Y));
  // the barn: a wide gambrel roof over low walls
  float u = abs(X + 2.55) / 1.45;
  float barnY = u < 0.55 ? 1.98 - 0.45 * u : 1.73 - (u - 0.55) * 1.55;
  float barn = max(u - 1.0, Y - barnY);
  // the tree: a round crown on a short trunk
  vec2 tq = vec2(X - 2.25, Y - 2.0) / vec2(0.85, 0.8);
  float crown = (length(tq) - 1.0) * 0.8 + (nz(vec2(X, Y) * 5.0 + at) - 0.5) * 0.25;
  float trunk = max(abs(X - 2.25) - 0.07, Y - 1.4);
  float dd = min(min(min(house, roof), min(chim, barn)), min(crown, trunk));
  float a = smoothstep(px, -px, dd) * smoothstep(-px, px, Y);
  if (a <= 0.0) return c;
  float back = exp(-abs(s.x - SUN.x) * 1.4);
  // walls in shade toward us, warm with the light of the sky; roofs darker; everything edged with gold
  vec3 hc = vec3(0.42, 0.3, 0.3);
  if (barn < 0.0 && min(house, roof) > 0.0) hc = vec3(0.4, 0.23, 0.24);
  if (min(roof, chim) < 0.0 && house > 0.0) hc = vec3(0.22, 0.15, 0.19);
  if (min(crown, trunk) < 0.0 && min(min(house, roof), barn) > 0.0) hc = vec3(0.2, 0.17, 0.18) * (0.8 + 0.5 * nz(vec2(X, Y) * 7.0));
  // the barn's big door, and the windows of the house
  float door = step(abs(X + 2.55), 0.42) * step(Y, 0.95);
  float win = step(abs(abs(X) - 0.5), 0.14) * step(abs(Y - 0.85), 0.16);
  hc = mix(hc, vec3(0.18, 0.11, 0.13), max(door * step(barn, 0.0), win * step(house, 0.0)) * 0.8);
  hc += vec3(1.0, 0.6, 0.32) * smoothstep(-3.0 * px, 0.0, dd) * step(0.9, Y) * (0.2 + 0.5 * back);
  hc = airAt(hc, zv, 0.3);
  hc = mix(hc, vec3(1.0, 0.8, 0.45) * 1.8, win * step(house, 0.0) * smoothstep(0.6, 0.9, uScroll));
  return mix(c, hc, a);
}

// far to near, with the copse put in its place among them
vec3 farLand(vec2 s, vec3 c, inout float near){
  c = treeLine(s, c, 110.0, 5.0);
  c = farmhouse(s, c, vec2(-70.0, 90.0), -1.0);
  if (uHedge >= 55.0) c = entryHedge(s, c, near);
  c = treeLine(s, c, 55.0, 23.0);
  if (uHedge >= 40.0 && uHedge < 55.0) c = entryHedge(s, c, near);
  c = farmhouse(s, c, vec2(-6.5, 40.0), 1.0);
  if (uHedge < 40.0) c = entryHedge(s, c, near);
  return c;
}

void main(){
  vec2 s = sceneCoord();
  float px = 1.0 / uRes.y;
  //@start
  vec3 c = vec3(0.0);
  if (s.y > HORIZON - 0.003) {
    c = sky(s);
    float ft = farTop(s.x);
    float mt = midTop(s.x);
    if (s.y > min(ft, mt) - px * 2.0) c = clouds(s, c);
    if (s.y < ft + px * 1.5 && s.y > mt - px * 2.0) {
      float dd = max(ft - s.y, 0.0);
      float w = 0.012 + dd * 0.5;
      float slope = (farEnv(s.x + w) - farEnv(s.x - w)) / (2.0 * w);
      slope = mix(slope, (farTop(s.x + 0.005) - farTop(s.x - 0.005)) / 0.01, fall(0.0, 0.03, dd) * 0.7);
      vec3 m = mountain(s, ft, slope, 9.0, 2.0, vec3(0.56, 0.5, 0.7), vec3(0.98, 0.67, 0.58), 0.38);
      c = mix(c, m, smoothstep(ft + px * 1.2, ft - px * 1.2, s.y));
    }
    if (s.y < mt + px * 1.5) {
      float dd = max(mt - s.y, 0.0);
      float w = 0.01 + dd * 0.5;
      float slope = (midEnv(s.x + w) - midEnv(s.x - w)) / (2.0 * w);
      slope = mix(slope, (midTop(s.x + 0.004) - midTop(s.x - 0.004)) / 0.008, fall(0.0, 0.02, dd) * 0.7);
      vec3 m = mountain(s, mt, slope, 12.0, 9.0, vec3(0.33, 0.3, 0.48), vec3(0.74, 0.5, 0.54), 0.16);
      // wooded lower slopes
      float wood = smoothstep(0.03, 0.0, s.y - HORIZON - 0.012 - 0.02 * fbm3(vec2(s.x * 9.0, 4.0)));
      m = mix(m, m * (0.8 + 0.3 * fbm3(s * vec2(260.0, 300.0))) * vec3(0.92, 0.9, 1.0), wood * 0.7);
      c = mix(c, m, smoothstep(mt + px, mt - px, s.y));
    }
  }
  //@cut
  if (s.y > HORIZON - 0.012 && s.y < HORIZON + 0.09) c = plain(s, c);
  if (s.y < HORIZON) c = ground(s);
  //@cut
  float near = 0.0;
  if (s.y > HORIZON - 0.07 && s.y < HORIZON + 0.12) c = farLand(s, c, near);
  // the haze lying along the horizon, softening the join of land and hills
  c = mix(c, HAZE, fall(0.0, s.y > HORIZON ? 0.035 : 0.016, abs(s.y - HORIZON)) * 0.32 * (1.0 - near));
  c = powerline(s, c);
  c = feet(s, c);
  //@live
  c = drawBirds(s, c, vec3(0.3, 0.16, 0.18), 0.75);
  c += vec3(1.0, 0.6, 0.3) * uWarm * 0.1 * exp(-length(s - SUN) * 2.2);
  gl_FragColor = vec4(finish(c), 1.0);
}
`;

// sunset, deeper gold, violet dusk
const GRADES: Grade[] = [
  { mul: [1, 1, 1], add: [0, 0, 0], warm: 0 },
  { mul: [1.05, 0.9, 0.78], add: [0.02, 0.0, -0.01], warm: 1 },
  { mul: [0.52, 0.48, 0.74], add: [0.03, 0.01, 0.07], warm: 0.2 },
];

// ---------------------------------------------------------------- the geometry

const VP_X = -0.02;
const SUN_X = -0.17;
const HZN = 0.36;
const CAR_X = 0.32; // the car keeps to the right-hand rut
const CAR_PERIOD = 60; // seconds from one car to the next
const CAR_DRIVE = 36; // seconds one takes to come out from behind the hedge and vanish up the road
const PUSH = 0.25; // how far the eye moves up the road by the end of the page, in eye heights

// The car only ever shows far off: it comes along a lane behind a hedge, turns onto the road through the
// gap and drives away, so even at its nearest it is no wider than about a fortieth of the screen. The
// hedge stands as far off as the screen's shape needs for that; a narrow phone needs it much further.
const CAR_WIDTH = 0.94;
const CAR_R = 1.6; // the turn onto the road
const CAR_LANE = 4.5; // how far it runs along the lane, out of sight, before turning
const CAR_ARC = (CAR_R * Math.PI) / 2;
const hedgeAt = (aspect: number) => Math.min(80, Math.max(16, CAR_WIDTH / (0.021 * aspect)));

// how far along its way the car is after t seconds: gently along the lane and round the turn, then
// picking up speed on the road
function carDistance(t: number) {
  const a = 4;
  const b = 8;
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  const ramp = t < a ? 0 : t < b ? (b - a) * (u * u * u - (u * u * u * u) / 2) : (b - a) * 0.5 + (t - b);
  return 1.4 * t + 1.2 * ramp;
}

// where the car's middle is at distance s, and which way it heads: x, z, heading x, heading z. The lane runs
// just behind the hedge, from the right toward the road
function carAt(s: number, hedge: number, out: Float32Array) {
  const lane = hedge + 0.8;
  if (s < CAR_LANE) {
    out[0] = CAR_X + CAR_R + CAR_LANE - s;
    out[1] = lane;
    out[2] = -1;
    out[3] = 0;
  } else if (s < CAR_LANE + CAR_ARC) {
    const a = (s - CAR_LANE) / CAR_R;
    out[0] = CAR_X + CAR_R - CAR_R * Math.sin(a);
    out[1] = lane + CAR_R - CAR_R * Math.cos(a);
    out[2] = -Math.cos(a);
    out[3] = Math.sin(a);
  } else {
    out[0] = CAR_X;
    out[1] = lane + CAR_R + (s - CAR_LANE - CAR_ARC);
    out[2] = 0;
    out[3] = 1;
  }
}

/* The camera sits one eye height above the middle of the road looking straight along it, with the same
   focal length as the backdrop (one screen height) and the horizon at HZN, so a point on the ground at
   (x, z) lands exactly where the backdrop draws that spot. Every vertex shader shares this. */
const GEO = /* glsl */ `
uniform vec4 uCam;        // 2 / aspect, the road's vanishing point on screen less the view offset, eye z, -
uniform vec2 uRes;
uniform float uTime;
uniform sampler2D uNoise;
uniform vec4 uTrail[8];   // the pointer, now and lately: x, y in the scene, age, strength
const float HZN = 0.36;
const float VPX = -0.02;
const vec2 SUNP = vec2(-0.17, 0.555);
const float NEAR = 0.2;
const float FAR = 300.0;
const float WHEAT_CARRY = 0.75;

vec4 project(vec3 p){
  float zc = p.z - uCam.z;
  return vec4(uCam.x * (p.x + uCam.y * zc), 2.0 * (p.y - 1.0) + (2.0 * HZN - 1.0) * zc,
    (zc * (FAR + NEAR) - 2.0 * FAR * NEAR) / (FAR - NEAR), zc);
}
vec2 sceneOf(vec3 p){
  float zc = max(p.z - uCam.z, 0.05);
  return vec2(VPX + p.x / zc, HZN + (p.y - 1.0) / zc);
}
float backlit(vec3 p){ return exp(-abs(sceneOf(p).x - SUNP.x) * 1.4); }

// the field's own breeze from the right: broad gusts rolling across it, and a small tremble per stem
vec2 windAt(vec2 g, float stiff){
  float n1 = texture(uNoise, g * 0.0018 + vec2(uTime * 0.0012, uTime * 0.0003)).r;
  float n1b = texture(uNoise, g * 0.006 + vec2(0.37 + uTime * 0.003, 0.71)).r;
  float n2 = texture(uNoise, g * 0.03 + vec2(0.13, 0.29 + uTime * 0.01)).r;
  float roll = 0.5 + 0.5 * sin(g.x * 0.7 + g.y * 0.3 + uTime * 1.2 + n1 * 3.0);
  float s = 0.05 + 0.2 * n1 * n1 + 0.12 * n1b * n1 + 0.06 * n2 + 0.1 * roll * n1;
  float flutter = sin(uTime * (2.3 + stiff * 1.2) + g.x * 13.0 + g.y * 7.0) * 0.03;
  return vec2(-s + flutter * 0.4, flutter - s * 0.2) * stiff;
}
// the pointer parts the stems it passes over, and each push dies away with a little springy wobble
vec2 pushAt(vec2 sc){
  vec2 acc = vec2(0.0);
  for (int i = 0; i < 8; i++) {
    vec4 tr = uTrail[i];
    vec2 d = sc - tr.xy;
    float f = exp(-dot(d, d) * 170.0);
    float env = smoothstep(0.0, 0.12, tr.z) * exp(-tr.z * 1.5) * (1.0 + 0.5 * sin(tr.z * 7.0));
    acc += vec2(d.x / (abs(d.x) + 0.012), 0.35) * (f * env * tr.w);
  }
  return acc;
}
vec2 bendAt(vec2 base, float stiff, float lean, float h){
  vec2 b = vec2(cos(lean), sin(lean)) * 0.12 + windAt(base, stiff);
  b += pushAt(sceneOf(vec3(base.x, h * 0.85, base.y))) * 0.9;
  float l = length(b);
  return l > 1.3 ? b / l * 1.3 : b;
}
// a point on a bowed stem, t from root (0) to tip (1)
vec3 stemPoint(vec2 base, vec2 b, float h, float t){
  float bl = length(b);
  vec2 off = b * h * (0.3 * t + 0.7 * t * t);
  float y = h * t * (1.0 - 0.36 * bl * bl * t);
  return vec3(base.x + off.x, max(y, 0.0), base.y + off.y);
}
`;

// shared by the fragment shaders: the same air the backdrop paints into its ground, the time of day, the lens
const SHADE = /* glsl */ `
uniform vec3 uMul;
uniform vec3 uAdd;
uniform vec2 uRes;
const vec3 HAZE = vec3(1.0, 0.79, 0.62);
vec3 finishAir(vec3 c, float zc, float air){
  float d = 1.0 / max(zc, 0.01);
  // with distance darks lift to a warm mauve and colours pale, then all of it melts into the haze
  c = mix(c, c * 0.6 + vec3(0.5, 0.32, 0.28), (1.0 - smoothstep(0.02, 0.26, d)) * air);
  c = mix(c, HAZE, (1.0 - smoothstep(0.0, 0.05, d)) * 0.75);
  c = c * uMul + uAdd;
  vec2 uv = gl_FragCoord.xy / uRes;
  return c * (1.0 - 0.15 * pow(clamp(length((uv - 0.5) * vec2(1.0, 0.85)) * 1.3, 0.0, 1.0), 2.4));
}
vec3 finishGeo(vec3 c, float zc){ return finishAir(c, zc, 1.0); }
`;

// stems: grass blades, flower stems, wheat straws and wheat leaves
const STEM_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aVert;    // t along the stem, side
layout(location = 1) in vec4 aBlade;   // x, z, height, width
layout(location = 2) in vec4 aLook;    // lean, stiffness, shade, kind (0 grass, 1 flower stem, 2 straw, 3 wheat leaf)
${GEO}
out float vT;
out float vSide;
out float vShade;
out float vKind;
out float vZ;
out float vBack;
out float vH;
void main(){
  float t = aVert.x;
  float kind = aLook.w;
  // the wheat in the corners keeps most of its place in the picture as the eye moves up the road
  vec2 base = aBlade.xy + vec2(0.0, kind > 1.5 ? uCam.z * WHEAT_CARRY : 0.0);
  vec2 b = bendAt(base, aLook.y, aLook.x, aBlade.z);
  vec3 p = stemPoint(base, b, aBlade.z, t);
  float zc = max(p.z - uCam.z, 0.1);
  float taper = (kind < 0.5 || kind > 2.5) ? pow(1.0 - t, 0.9) : 1.0 - 0.45 * t;
  // never thinner than a dot of the picture, so nothing breaks up into specks in the distance
  float w = max(aBlade.w * taper, zc / uRes.y * (0.75 - 0.2 * t));
  p.x += w * aVert.y;
  vT = t;
  vSide = aVert.y;
  vShade = aLook.z;
  vKind = kind;
  vZ = zc;
  vBack = backlit(p);
  vH = p.y;
  gl_Position = project(p);
}`;

const STEM_FS = /* glsl */ `#version 300 es
precision highp float;
in float vT;
in float vSide;
in float vShade;
in float vKind;
in float vZ;
in float vBack;
in float vH;
${SHADE}
out vec4 outColor;
void main(){
  float t = vT;
  vec3 c;
  float trans;
  if (vKind < 0.5) {
    c = mix(vec3(0.14, 0.15, 0.12), vec3(0.36, 0.38, 0.2), smoothstep(0.0, 0.7, t));
    c = mix(c, vec3(0.62, 0.52, 0.28), step(0.72, fract(vShade * 3.17)) * 0.6);
    trans = 0.5;
  } else if (vKind < 1.5) {
    c = mix(vec3(0.12, 0.13, 0.1), vec3(0.3, 0.32, 0.18), t);
    trans = 0.3;
  } else if (vKind < 2.5) {
    c = mix(vec3(0.2, 0.14, 0.08), vec3(0.68, 0.48, 0.24), smoothstep(0.1, 0.9, t));
    trans = 0.4;
  } else {
    c = mix(vec3(0.2, 0.18, 0.1), vec3(0.56, 0.46, 0.26), smoothstep(0.0, 0.9, t));
    trans = 0.4;
  }
  c *= 0.82 + 0.36 * fract(vShade * 13.7);
  // the low sun ahead shines through the thin upper parts
  c += vec3(1.0, 0.66, 0.32) * pow(t, 1.6) * trans * (0.18 + 0.6 * vBack);
  // and the plants shade each other near the ground; deep in the wheat it is dusky
  c *= 0.45 + 0.55 * smoothstep(0.0, 0.45, t);
  if (vKind > 1.5) c *= (0.35 + 0.65 * smoothstep(0.12, 0.8, vH)) * (0.4 + 0.6 * smoothstep(0.35, 0.95, t));
  float a = 1.0 - smoothstep(0.55, 1.0, abs(vSide));
  if (a < 0.04) discard;
  outColor = vec4(finishGeo(c, vZ) * a, a);
}`;

// flower heads: an open flower turns its face up to the sky, so from here it is a flattened disc of petals
const HEAD_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aBlade;   // x, z, stem height, head size
layout(location = 2) in vec4 aLook;    // lean, stiffness, tint, kind (0 open, 1 bud)
${GEO}
out vec2 vUv;
out float vTint;
out float vKind;
out float vZ;
out float vBack;
void main(){
  vec2 b = bendAt(aBlade.xy, aLook.y, aLook.x, aBlade.z);
  vec3 p = stemPoint(aBlade.xy, b, aBlade.z, 1.0);
  float zc = max(p.z - uCam.z, 0.1);
  float size = max(aBlade.w, zc / uRes.y * 1.5);
  vec2 shape = mix(vec2(1.0, 0.4 + 0.32 * fract(aLook.z * 7.7)), vec2(0.55, 0.85), step(0.5, aLook.w));
  p.xy += aCorner * shape * size;
  p.y += size * shape.y * 0.6;
  vUv = aCorner;
  vTint = aLook.z;
  vKind = aLook.w;
  vZ = zc;
  vBack = backlit(p);
  gl_Position = project(p);
}`;

const HEAD_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
in float vTint;
in float vKind;
in float vZ;
in float vBack;
${SHADE}
out vec4 outColor;
vec3 hue(float t){
  return t < 0.38 ? vec3(1.0, 0.5, 0.16) : (t < 0.62 ? vec3(0.92, 0.22, 0.14) : (t < 0.82 ? vec3(1.0, 0.6, 0.62) : (t < 0.94 ? vec3(1.0, 0.82, 0.36) : vec3(1.0, 0.95, 0.9))));
}
void main(){
  vec2 q = vUv;
  float r = length(q);
  float aa = fwidth(r) * 1.3;
  vec3 base = hue(vTint);
  float a;
  vec3 c;
  if (vKind < 0.5) {
    float ang = atan(q.y, q.x);
    float np = floor(5.0 + fract(vTint * 13.1) * 4.0);
    float edge = 0.62 + 0.38 * pow(abs(cos(ang * np * 0.5 + vTint * 40.0)), 0.7);
    a = 1.0 - smoothstep(edge - aa, edge + aa, r);
    // petals glow where the light comes through them; the far half catches the sky
    c = base * (0.62 + 0.5 * smoothstep(0.2, 0.95, r)) * (0.85 + 0.25 * smoothstep(-0.6, 0.6, q.y));
    c += vec3(1.0, 0.62, 0.3) * vBack * 0.28 * smoothstep(0.3, 1.0, r);
    c = mix(c, vec3(0.3, 0.16, 0.06), 1.0 - smoothstep(0.16, 0.3, r));
    c = mix(c, vec3(0.95, 0.72, 0.25), (1.0 - smoothstep(0.06, 0.14, r)) * 0.5);
  } else {
    a = 1.0 - smoothstep(0.9 - aa, 0.9 + aa, r);
    c = mix(base * 0.45, base * 0.95, smoothstep(-0.8, 0.8, q.y + q.x * 0.3));
    c += vec3(1.0, 0.6, 0.3) * vBack * 0.15;
  }
  if (a < 0.04) discard;
  outColor = vec4(finishGeo(c, vZ) * a, a);
}`;

// wheat ears: two rows of plump kernels, each with a long fine awn rising from it
const EAR_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;   // u along the ear (past 1, the awns at the tip), v across
layout(location = 1) in vec4 aBlade;    // x, z, height, half width of the ear
layout(location = 2) in vec4 aLook;     // lean, stiffness, shade, the ear's length as a share of the height
${GEO}
out vec2 vUv;
out float vShade;
out float vZ;
out float vBack;
void main(){
  vec2 base = aBlade.xy + vec2(0.0, uCam.z * WHEAT_CARRY);
  vec2 b = bendAt(base, aLook.y, aLook.x, aBlade.z);
  float h = aBlade.z;
  float t0 = 1.0 - aLook.w;
  float u = aCorner.x;
  vec3 p = stemPoint(base, b, h, mix(t0, 1.0, u));
  vec3 axis = normalize(stemPoint(base, b, h, 1.0) - stemPoint(base, b, h, t0 + 0.6 * aLook.w));
  vec3 side = normalize(cross(axis, normalize(vec3(0.0, 1.0, uCam.z) - p)));
  float zc = max(p.z - uCam.z, 0.1);
  float w = max(aBlade.w, zc / uRes.y * 0.9);
  p += side * w * 3.0 * aCorner.y;
  vUv = vec2(u, aCorner.y * 3.0);
  vShade = aLook.z;
  vZ = zc;
  vBack = backlit(p);
  gl_Position = project(p);
}`;

const EAR_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
in float vShade;
in float vZ;
in float vBack;
${SHADE}
out vec4 outColor;
void main(){
  float u = vUv.x, v = vUv.y;
  float av = abs(v);
  float prof = pow(sin(3.14159 * clamp(pow(u, 0.75), 0.0, 1.0)), 0.5) * step(u, 1.0);
  float row = u * 15.0 + (v > 0.0 ? 0.5 : 0.0);
  float k = abs(fract(row) - 0.5) * 2.0;
  float edge = prof * (0.72 + 0.28 * (1.0 - k * k));
  float aa = fwidth(v) * 1.2;
  float body = 1.0 - smoothstep(edge - aa, edge + aa, av);
  // the awns: fine bristles rising from every kernel and splaying a little outward
  float outer = max(av - edge, 0.0);
  float wv = u * 7.5 - outer * 0.9 + (v > 0.0 ? 0.25 : 0.75);
  float lw = fwidth(wv) + 1e-4;
  float line = 1.0 - smoothstep(0.4 * lw, 1.4 * lw, abs(fract(wv) - 0.5));
  float awn = line * step(edge * 0.95, av) * (1.0 - smoothstep(1.0, 2.6, outer + (1.0 - min(u, 1.0)) * 0.6)) * smoothstep(0.08, 0.3, u);
  // kernels: brown-gold, darker in the creases between them and on the shaded side
  vec3 grain = mix(vec3(0.4, 0.26, 0.11), vec3(0.84, 0.6, 0.28), (1.0 - k) * 0.55 + 0.25 * smoothstep(-1.0, 1.0, v));
  grain *= 0.8 + 0.35 * fract(vShade * 11.3);
  // the outline of the ear glows where the sun comes through it
  float rimE = smoothstep(edge * 0.5, edge, av) * body;
  vec3 c = grain + vec3(1.0, 0.64, 0.28) * rimE * (0.22 + 0.7 * vBack);
  vec3 awnC = vec3(0.84, 0.64, 0.36) + vec3(1.0, 0.68, 0.32) * vBack * 0.45;
  float a = max(body, awn * 0.55);
  if (a < 0.04) discard;
  c = mix(awnC, c, body / a);
  outColor = vec4(finishGeo(c, vZ) * a, a);
}`;

// small things in the air, each moved by its own clock: motes in the sun, petals, butterflies, the car's
// dust and the glow of its tail lamps
const SPRITE_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aBase;    // x, y, z, size
layout(location = 2) in vec4 aSeed;    // three randoms, kind
uniform vec4 uCarP;                     // the car's middle on the ground (across, along), bounce, shown
uniform vec4 uCarH;                     // which way it is heading
uniform float uLamps;
${GEO}
out vec2 vUv;
out float vKind;
out float vA;
out float vZ;
out float vTint;
out float vBack;
void main(){
  float kind = aSeed.w;
  vec3 p = aBase.xyz;
  float size = aBase.w;
  float a = 1.0;
  float spin = 0.0;
  vec2 squash = vec2(1.0);
  float t = uTime;
  float ph = aSeed.x * 6.2832;
  if (kind < 0.5) {
    // a mote of dust, seen only where the low sun lights it from behind
    p += vec3(sin(t * 0.11 + ph) * 0.4, sin(t * 0.17 + aSeed.y * 6.28) * 0.12, cos(t * 0.09 + aSeed.z * 6.28) * 0.4);
    a = exp(-length((sceneOf(p) - SUNP) * vec2(1.0, 1.5)) * 2.6) * (0.55 + 0.45 * sin(t * 1.3 + aSeed.y * 20.0));
  } else if (kind < 1.5) {
    // a petal riding the breeze across the view
    float range = 0.5 + (p.z - uCam.z) * 1.15;
    p.x = mod(p.x - t * (0.22 + 0.2 * aSeed.y) + range, 2.0 * range) - range;
    p.y += sin(t * 1.2 + ph) * 0.06;
    spin = t * (1.2 + aSeed.z * 2.0) + ph;
    squash = vec2(0.3 + 0.7 * abs(cos(t * 1.9 + aSeed.y * 6.28)), 0.62);
  } else if (kind < 2.5) {
    // a butterfly wandering over the flowers
    p.x += sin(t * 0.31 + ph) * 0.7 + sin(t * 0.83 + ph * 2.0) * 0.18;
    p.z += cos(t * 0.23 + ph) * 0.6;
    p.y = 0.3 + 0.1 * sin(t * 1.1 + ph) + 0.03 * sin(t * 4.7 + ph);
    squash = vec2(0.18 + 0.82 * abs(sin(t * 15.0 + ph * 3.0)), 0.8);
  } else if (kind < 3.5) {
    // dust thrown up behind the car, hanging gold in the sun
    float age = fract(t * 0.3 + aSeed.x);
    vec2 h = uCarH.xy;
    vec2 g = uCarP.xy + vec2(h.y, -h.x) * (aSeed.y - 0.5) * 0.8 * (0.6 + age) - h * (1.2 + age * 7.0);
    p = vec3(g.x, 0.1 + age * (0.3 + 0.4 * aSeed.z), g.y);
    size *= 0.7 + age * 2.6;
    a = (1.0 - age) * smoothstep(0.0, 0.15, age) * uCarP.w * uCarH.z * 0.13;
  } else {
    // a tail lamp's glow at dusk
    vec2 h = uCarH.xy;
    vec2 g = uCarP.xy + vec2(h.y, -h.x) * p.x + h * (p.z - 1.0);
    p = vec3(g.x, p.y + uCarP.z, g.y);
    a = uLamps * uCarP.w * uCarH.z;
  }
  float zc = p.z - uCam.z;
  if (zc < 0.3) a = 0.0;
  float cs = cos(spin), sn = sin(spin);
  vec2 q = aCorner * squash;
  q = vec2(cs * q.x - sn * q.y, sn * q.x + cs * q.y);
  p.xy += q * max(size, max(zc, 0.3) / uRes.y * 1.5);
  vUv = aCorner;
  vKind = kind;
  vA = a;
  vZ = max(zc, 0.1);
  vTint = aSeed.z;
  vBack = backlit(p);
  gl_Position = a <= 0.001 ? vec4(2.0, 2.0, 2.0, 1.0) : project(p);
}`;

const SPRITE_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
in float vKind;
in float vA;
in float vZ;
in float vTint;
in float vBack;
${SHADE}
out vec4 outColor;
void main(){
  vec2 q = vUv;
  float r = length(q);
  vec3 c;
  float a;
  bool glow = false;
  if (vKind < 0.5) {
    a = exp(-r * r * 5.0) * vA;
    c = vec3(1.0, 0.92, 0.74) * uMul;
    glow = true;
  } else if (vKind < 1.5) {
    float d = length(vec2(q.x * (1.2 + q.y * 0.5), q.y));
    a = 1.0 - smoothstep(0.75, 1.0, d);
    c = mix(vec3(1.0, 0.5, 0.22), vec3(1.0, 0.62, 0.64), step(0.5, vTint)) * (0.8 + 0.3 * q.y) + vec3(1.0, 0.6, 0.3) * vBack * 0.25;
    c = finishGeo(c, vZ);
  } else if (vKind < 2.5) {
    vec2 w = vec2(abs(q.x), q.y);
    float up = length((w - vec2(0.5, 0.22)) * vec2(1.0, 1.25));
    float lo = length((w - vec2(0.36, -0.38)) * vec2(1.25, 1.4));
    float wing = max(1.0 - smoothstep(0.4, 0.5, up), 1.0 - smoothstep(0.26, 0.34, lo));
    float body = (1.0 - smoothstep(0.05, 0.09, abs(q.x))) * (1.0 - smoothstep(0.55, 0.7, abs(q.y)));
    a = max(wing, body);
    vec3 wc = mix(vec3(1.0, 0.55, 0.12), vec3(1.0, 0.96, 0.88), step(0.66, vTint));
    // dark borders, as on a monarch
    float border = smoothstep(0.3, 0.45, up) * (1.0 - smoothstep(0.45, 0.5, up)) + smoothstep(0.18, 0.3, lo) * (1.0 - smoothstep(0.3, 0.34, lo));
    wc = mix(wc, vec3(0.12, 0.08, 0.06), clamp(border, 0.0, 1.0) * 0.85);
    wc += vec3(1.0, 0.6, 0.25) * vBack * 0.3;
    c = finishGeo(mix(wc, vec3(0.1, 0.08, 0.07), body), vZ);
  } else if (vKind < 3.5) {
    a = exp(-r * r * 3.5) * (1.0 - smoothstep(0.6, 1.0, r)) * vA;
    c = finishGeo(mix(vec3(0.92, 0.74, 0.6), vec3(1.0, 0.84, 0.66), vBack), vZ);
  } else {
    a = exp(-r * r * 6.0) * vA;
    c = vec3(1.0, 0.25, 0.12) * 1.4;
    glow = true;
  }
  if (a < 0.004) discard;
  outColor = glow ? vec4(c * a, 0.0) : vec4(c * a, a);
}`;

// the car: a small rounded estate in faded sea green, seen from behind and far off as it drives toward the sun
const CAR_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aNrm;     // normal, material
uniform vec4 uCarP;                     // its middle on the ground (across, along), bounce, shown
uniform vec4 uCarH;                     // which way it is heading, on the ground
${GEO}
out vec3 vN;
out vec3 vNL;
out float vMat;
out vec3 vLocal;
out float vZ;
out float vBack;
void main(){
  vec3 p = aPos;
  if (aNrm.w < 5.5) p.y += uCarP.z;
  vec2 h = uCarH.xy;
  vec2 r = vec2(h.y, -h.x);
  vec2 g = uCarP.xy + r * p.x + h * (p.z - 1.0);
  vec3 wp = vec3(g.x, p.y, g.y);
  vec2 nh = r * aNrm.x + h * aNrm.z;
  vN = vec3(nh.x, aNrm.y, nh.y);
  vNL = aNrm.xyz;
  vMat = aNrm.w;
  vLocal = aPos;
  vZ = max(wp.z - uCam.z, 0.1);
  vBack = backlit(wp);
  gl_Position = project(wp);
}`;

const CAR_FS = /* glsl */ `#version 300 es
precision highp float;
in vec3 vN;
in vec3 vNL;
in float vMat;
in vec3 vLocal;
in float vZ;
in float vBack;
uniform float uLamps;
uniform vec4 uCarP;
uniform vec4 uCam;
uniform float uHedge;
${SHADE}
${HEDGE_GLSL}
out vec4 outColor;
const vec3 SUNDIR = vec3(-0.146, 0.19, 0.971);
void main(){
  // out of sight behind the far hedge until it comes through the gap onto the road
  float hz = uHedge - uCam.z;
  if (vZ > hz) {
    float rx = (gl_FragCoord.x - 0.5 * uRes.x) / uRes.y - uCam.y;
    if (gl_FragCoord.y / uRes.y < 0.36 - (1.0 - hedgeTop(rx * hz)) / hz) discard;
  }
  vec3 N = normalize(vN);
  float mat = vMat;
  float y = vLocal.y, z = vLocal.z;
  if (mat < 0.5 && abs(normalize(vNL).x) > 0.85) {
    // the side windows, cut out of the flanks of the cabin, with the pillars between them
    float win = step(0.585, y) * step(y, 0.79) * step(0.13 + (y - 0.5) * 0.42, z) * step(z, 1.6 - (y - 0.56) * 1.1);
    win *= step(0.035, abs(z - 0.92)) * step(0.022, abs(z - 0.44));
    if (win > 0.5) mat = 1.0;
    // and the dark wheel arches
    if (min(length(vec2(z - 0.42, y - 0.17)), length(vec2(z - 1.66, y - 0.17))) < 0.235) mat = 2.0;
  }
  float sunD = max(dot(N, SUNDIR), 0.0);
  vec3 amb = mix(vec3(0.4, 0.32, 0.36), vec3(0.84, 0.7, 0.72), 0.5 + 0.5 * N.y);
  vec3 c;
  float a = uCarP.w;
  if (mat < 0.5) {
    // paint, glossy enough to hold the sky on its roof and shoulders, darker low down where the body tucks under
    c = vec3(0.1, 0.42, 0.44) * (amb * 0.7 + vec3(1.0, 0.74, 0.5) * sunD * 1.1);
    c += vec3(0.95, 0.78, 0.7) * smoothstep(0.55, 1.0, N.y) * 0.24;
    c += vec3(1.0, 0.7, 0.42) * pow(1.0 - abs(N.z), 4.0) * vBack * 0.15;
    c *= 0.6 + 0.4 * smoothstep(0.12, 0.42, y);
  } else if (mat < 1.5) {
    // glass holding the sky behind us, pale violet and rose, brightest toward its top, the dark of the cabin
    // showing through low down
    vec3 skyR = mix(vec3(0.94, 0.72, 0.64), vec3(0.76, 0.7, 0.88), smoothstep(0.2, 0.9, N.y));
    c = mix(vec3(0.13, 0.11, 0.15), skyR, 0.3 + 0.5 * smoothstep(0.5, 0.8, y));
  } else if (mat < 2.5) {
    c = vec3(0.07, 0.06, 0.07) * amb * 1.2;
  } else if (mat < 3.5) {
    c = vec3(0.62, 0.08, 0.06) * (0.6 + amb * 0.4);
  } else if (mat < 4.5) {
    c = mix(vec3(0.3, 0.28, 0.3), vec3(0.85, 0.74, 0.62), 0.5 + 0.5 * N.y) * 0.7;
  } else if (mat < 5.5) {
    c = vec3(0.85, 0.82, 0.72) * amb;
  } else {
    // a soft contact shadow close about its wheels, drawn back a little toward us by the low sun ahead
    vec2 q = vec2(vLocal.x / 0.62, (vLocal.z - 0.95) / 1.3);
    a *= exp(-dot(q, q) * 2.2) * 0.5;
    c = vec3(0.26, 0.17, 0.17);
  }
  c = finishAir(c, vZ, 0.22);
  if (mat > 2.5 && mat < 3.5) c += vec3(1.0, 0.22, 0.12) * uLamps * 1.2;
  outColor = vec4(c * a, a);
}`;

// ---- helpers

type Noise = { nz: (x: number, y: number) => number; fbm3: (x: number, y: number) => number };

// the backdrop's own noise, made again here from the same seed, so the flowers grow in the drifts it paints.
// A generator, so building it never holds the page up
function* makeNoise(): Generator<undefined, Noise, unknown> {
  const g = new Uint8Array(256 * 256 * 4);
  let seed = 7031;
  for (let i = 0; i < g.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    g[i] = seed >>> 24;
    if ((i & 16383) === 16383) yield;
  }
  const at = (x: number, y: number) => g[(((y & 255) << 8) + (x & 255)) * 4] / 255;
  const nz = (x: number, y: number) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    let fx = x - ix;
    let fy = y - iy;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const a = at(ix, iy);
    const b = at(ix + 1, iy);
    const c = at(ix, iy + 1);
    const d = at(ix + 1, iy + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  const fbm3 = (x: number, y: number) => {
    let a = 0.5;
    let v = 0;
    for (let i = 0; i < 3; i++) {
      v += a * nz(x, y);
      const nx = (0.8 * x - 0.6 * y) * 2.03;
      const ny = (0.6 * x + 0.8 * y) * 2.03;
      x = nx;
      y = ny;
      a *= 0.5;
    }
    return v / 0.875;
  };
  return { nz, fbm3 };
}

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

type Planting = { stems: Float32Array; heads: Float32Array; straws: Float32Array; ears: Float32Array; sprites: Float32Array };

// where everything grows, for a screen of this shape and a machine of this strength (density 1 on a strong
// desktop, down to about 0.4 on a modest phone, with leaves, blades and heads a little bigger to keep a thinner
// planting looking full). Each copy: eight floats, as the shaders read them. A generator that pauses every few
// hundred tries, so planting never holds the page up
function* plant(aspect: number, view: number, small: boolean, density: number, noise: Noise): Generator<undefined, Planting, unknown> {
  const { nz, fbm3 } = noise;
  const rand = rng(11);
  const count = (n: number, least = 1) => Math.max(least, Math.round(n * density));
  const comp = Math.pow(density, -0.3);
  const xMin = -aspect / 2 + view;
  const xMax = aspect / 2 + view;
  const roadHalf = (z: number, side: number) => 0.64 + (fbm3(z * 0.35, side * 7 + 3) - 0.5) * 0.22;
  const drift = (x: number, z: number) => smooth(0.26, 0.6, fbm3(x * 0.18 + 3, z * 0.06 + 3));
  const acrossAt = (z: number) => (xMin - 0.04 + rand() * (xMax - xMin + 0.08) - VP_X) * z;

  const stems: number[][] = [];
  const heads: number[][] = [];
  const straws: number[][] = [];
  const ears: number[][] = [];

  // flowers, gathered in the drifts the backdrop paints
  const FLOWERS = count(small ? 1200 : 3000);
  for (let n = 0, tries = 0; n < FLOWERS && tries < FLOWERS * 14; tries++) {
    if ((tries & 255) === 255) yield;
    const z = 2.3 * Math.pow(17 / 2.3, rand());
    const x = acrossAt(z);
    if (Math.abs(x) < roadHalf(z, x < 0 ? -1 : 1) + 0.1) continue;
    const clump = smooth(0.3, 0.72, nz(x * 1.4 + 50, z * 0.9 + 50));
    if (rand() > (0.08 + 0.92 * drift(x, z)) * (0.25 + 0.75 * clump)) continue;
    const h = 0.12 + Math.pow(rand(), 1.3) * 0.24;
    const lean = rand() * 6.283;
    const stiff = 0.8 + rand() * 0.5;
    const hn = nz(x * 0.22 + 20, z * 0.07 + 20);
    const own = hn < 0.4 ? 0.2 : hn < 0.68 ? 0.5 : 0.72;
    const tint = rand() < 0.8 ? own + (rand() - 0.5) * 0.06 : rand();
    stems.push([x, z, h, 0.0022, lean, stiff, rand(), 1]);
    heads.push([x, z, h, (0.017 + rand() * 0.02) * comp, lean, stiff, tint, rand() < 0.15 ? 1 : 0]);
    n++;
  }
  // grass, thick along the verges and between the drifts
  const GRASS = count(small ? 900 : 2000);
  for (let n = 0, tries = 0; n < GRASS && tries < GRASS * 8; tries++) {
    if ((tries & 255) === 255) yield;
    const z = 2.2 * Math.pow(14 / 2.2, rand());
    const x = acrossAt(z);
    if (Math.abs(x) < roadHalf(z, x < 0 ? -1 : 1) - 0.05) continue;
    stems.push([x, z, 0.08 + Math.pow(rand(), 1.2) * 0.26, (0.004 + rand() * 0.004) * comp, rand() * 6.283, 0.9 + rand() * 0.4, rand(), 0]);
    n++;
  }
  // ripe wheat standing thick in both near corners: tallest right at the edges of the picture, where the
  // nearest ears rise past the horizon against the hills, lower toward the road
  const WHEAT = count(small ? 900 : 1900);
  const spread = small ? aspect * 0.42 : Math.min(0.55, 0.16 + aspect * 0.18);
  const zNear = small ? 1.6 : 1.05;
  const zFar = small ? 5.5 : 3.9;
  const margin = small ? 0.02 : 0.15;
  for (let n = 0, tries = 0; n < WHEAT && tries < WHEAT * 8; tries++) {
    if ((tries & 255) === 255) yield;
    const left = tries % 2 === 0;
    const u = rand();
    const z = zNear * Math.pow(zFar / zNear, u);
    const near = 1 - u;
    const e = Math.pow(rand(), 1.4);
    const inward = e * spread * (0.35 + 0.65 * near);
    const sx = left ? xMin - 0.05 + inward : xMax + 0.05 - inward;
    const x = (sx - VP_X) * z;
    if (Math.abs(x) < roadHalf(z, x < 0 ? -1 : 1) + margin) continue;
    const h = 0.45 + rand() * 0.4 + 0.38 * Math.pow(1 - e, 1.5) * near;
    const lean = Math.PI + (rand() - 0.5) * 1.8;
    const stiff = 1.0 + rand() * 0.4;
    const shade = rand();
    straws.push([x, z, h, 0.0042 * comp, lean, stiff, shade, 2]);
    ears.push([x, z, h, (0.0072 + rand() * 0.002) * Math.sqrt(comp), lean, stiff, shade, 0.11 + rand() * 0.03]);
    if (rand() < 0.35 * comp) straws.push([x + (rand() - 0.5) * 0.05, z + (rand() - 0.5) * 0.05, 0.22 + rand() * 0.3, 0.009 * comp, rand() * 6.283, 0.7 + rand() * 0.3, rand(), 3]);
    n++;
  }

  // things in the air
  const sprites: number[][] = [];
  yield;
  const MOTES = count(small ? 30 : 64);
  for (let i = 0; i < MOTES; i++) {
    const z = 3 + rand() * 11;
    const sx = SUN_X + (rand() - 0.5) * 0.9;
    const sy = 0.22 + rand() * 0.3;
    sprites.push([(sx - VP_X) * z, 1 + (sy - HZN) * z, z, z * 0.0028, rand(), rand(), rand(), 0]);
  }
  const PETALS = count(small ? 18 : 36);
  for (let i = 0; i < PETALS; i++) {
    const z = 1.6 + rand() * 6;
    sprites.push([(rand() * 2 - 1) * (0.5 + z * 1.15), 0.1 + rand() * 0.7, z, 0.012 + rand() * 0.008, rand(), rand(), rand(), 1]);
  }
  const FLIES = count(small ? 4 : 7, 2);
  for (let i = 0; i < FLIES; i++) {
    const z = 2.8 + rand() * 3.5;
    const side = i % 2 === 0 ? -1 : 1;
    sprites.push([side * (1.1 + rand() * 1.3), 0.3, z, 0.026 + rand() * 0.01, rand(), rand(), rand(), 2]);
  }
  for (let i = 0; i < 14; i++) sprites.push([0, 0, 0, 0.16 + rand() * 0.08, i / 14 + rand() * 0.05, rand(), rand(), 3]);
  sprites.push([-0.38, 0.4, -0.08, 0.07, 0, 0, 0, 4], [0.38, 0.4, -0.08, 0.07, 0, 0, 0, 4]);

  const p: Planting = {
    stems: yield* pack(stems),
    heads: yield* pack(heads),
    straws: yield* pack(straws),
    ears: yield* pack(ears),
    sprites: yield* pack(sprites),
  };
  return p;
}

// one set of copies laid out far to near, so soft edges blend over what lies behind them. The order comes
// from a native sort of numbers (distance, then the order they were planted in), which is quick even on a phone
function* pack(rows: number[][]): Generator<undefined, Float32Array, unknown> {
  const n = rows.length;
  const keys = new Float64Array(n);
  for (let i = 0; i < n; i++) keys[i] = Math.floor((40 - rows[i][1]) * 1e5) * 16384 + i;
  keys.sort();
  yield;
  const out = new Float32Array(n * 8);
  for (let k = 0; k < n; k++) {
    out.set(rows[keys[k] % 16384], k * 8);
    if ((k & 1023) === 1023) yield;
  }
  return out;
}

// the car's side outline, tail to nose: z, y, and what the panel from here to the next point is made of
// (0 paint, 1 glass, 4 trim, -1 the underside, never seen)
const CAR_PROFILE: [number, number, number][] = [
  [0.02, 0.15, 4],
  [-0.04, 0.27, 0],
  [-0.01, 0.5, 1],
  [0.1, 0.77, 0],
  [0.24, 0.83, 0],
  [1.26, 0.835, 0],
  [1.42, 0.79, 1],
  [1.7, 0.56, 0],
  [2.02, 0.51, 0],
  [2.09, 0.42, 0],
  [2.08, 0.25, 4],
  [2.0, 0.15, -1],
];
// the body's half width at a height: straight sides, the cabin drawing in toward the roof
const carHalf = (y: number) => (y <= 0.52 ? 0.47 : 0.47 - ((y - 0.52) / 0.315) * 0.12);

// the car as triangles. Each vertex: position, normal, material.
function carMesh() {
  const out: number[] = [];
  const vert = (p: number[], n: number[], m: number) => out.push(p[0], p[1], p[2], n[0], n[1], n[2], m);
  const unit = (n: number[]) => {
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    return [n[0] / l, n[1] / l, n[2] / l];
  };
  // its shadow first: drawn on its own, without writing depth
  for (const p of [[-0.8, 0.004, -0.6], [0.8, 0.004, -0.6], [0.8, 0.004, 2.5], [-0.8, 0.004, -0.6], [0.8, 0.004, 2.5], [-0.8, 0.004, 2.5]]) vert(p, [0, 1, 0], 6);
  const shadowVerts = 6;

  // the shell: each panel of the outline swept across the width. Each outline point shares one normal between
  // the panels either side of it, and the normals lean outward at the sides, so the shell shades round
  const P = CAR_PROFILE;
  const cz = 1.0;
  const cy = 0.45;
  const segN = P.map((a, i) => {
    const b = P[(i + 1) % P.length];
    const n = unit([0, b[0] - a[0], -(b[1] - a[1])]);
    return n[1] * ((a[1] + b[1]) / 2 - cy) + n[2] * ((a[0] + b[0]) / 2 - cz) < 0 ? [0, -n[1], -n[2]] : n;
  });
  const pointN = P.map((_, i) => {
    const before = (i + P.length - 1) % P.length;
    const ns = [segN[i], segN[before]].filter((_, k) => P[k === 0 ? i : before][2] >= 0);
    return unit([0, ns.reduce((s, n) => s + n[1], 0), ns.reduce((s, n) => s + n[2], 0)]);
  });
  const lean = (n: number[], side: number) => unit([side * 0.5, n[1], n[2]]);
  for (let i = 0; i < P.length; i++) {
    const a = P[i];
    const j = (i + 1) % P.length;
    const b = P[j];
    if (a[2] < 0) continue;
    const wa = carHalf(a[1]);
    const wb = carHalf(b[1]);
    const A0 = [-wa, a[1], a[0]];
    const A1 = [wa, a[1], a[0]];
    const B0 = [-wb, b[1], b[0]];
    const B1 = [wb, b[1], b[0]];
    const nA0 = lean(pointN[i], -1);
    const nA1 = lean(pointN[i], 1);
    const nB0 = lean(pointN[j], -1);
    const nB1 = lean(pointN[j], 1);
    vert(A0, nA0, a[2]);
    vert(A1, nA1, a[2]);
    vert(B1, nB1, a[2]);
    vert(A0, nA0, a[2]);
    vert(B1, nB1, a[2]);
    vert(B0, nB0, a[2]);
  }
  // the flanks: a fan from the middle of the outline, on both sides
  for (const s of [-1, 1]) {
    const sideN = (y: number) => unit([s, y <= 0.52 ? 0 : 0.4, 0]);
    const C = [s * carHalf(cy), cy, cz];
    for (let i = 0; i < P.length; i++) {
      const a = P[i];
      const b = P[(i + 1) % P.length];
      vert(C, sideN(cy), 0);
      vert([s * carHalf(a[1]), a[1], a[0]], sideN(a[1]), 0);
      vert([s * carHalf(b[1]), b[1], b[0]], sideN(b[1]), 0);
    }
  }
  // wheels: short ten-sided drums
  const wheel = (zc: number, x0: number, x1: number) => {
    const r = 0.17;
    const K = 10;
    for (let k = 0; k < K; k++) {
      const a0 = (k / K) * Math.PI * 2;
      const a1 = ((k + 1) / K) * Math.PI * 2;
      const p0 = [zc + r * Math.cos(a0), r + r * Math.sin(a0)];
      const p1 = [zc + r * Math.cos(a1), r + r * Math.sin(a1)];
      const n0 = [0, Math.sin(a0), Math.cos(a0)];
      const n1 = [0, Math.sin(a1), Math.cos(a1)];
      vert([x0, p0[1], p0[0]], n0, 2);
      vert([x1, p0[1], p0[0]], n0, 2);
      vert([x1, p1[1], p1[0]], n1, 2);
      vert([x0, p0[1], p0[0]], n0, 2);
      vert([x1, p1[1], p1[0]], n1, 2);
      vert([x0, p1[1], p1[0]], n1, 2);
      for (const x of [x0, x1]) {
        const nx = [x < 0 ? -1 : 1, 0, 0];
        vert([x, r, zc], nx, 2);
        vert([x, p0[1], p0[0]], nx, 2);
        vert([x, p1[1], p1[0]], nx, 2);
      }
    }
  };
  for (const zc of [0.42, 1.66]) {
    wheel(zc, -0.46, -0.31);
    wheel(zc, 0.31, 0.46);
  }
  // small boxes: the dark underside, bumper, tail lamps, number plate
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, m: number) => {
    const quads: [number[][], number[]][] = [
      [[[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0]],
      [[[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1]],
      [[[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]],
      [[[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0]],
      [[[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0]],
    ];
    for (const [q, n] of quads) for (const k of [0, 1, 2, 0, 2, 3]) vert(q[k], n, m);
  };
  box(-0.42, 0.42, 0.05, 0.15, 0.06, 1.98, 2);
  box(-0.49, 0.49, 0.13, 0.25, -0.07, 0.08, 4);
  box(-0.45, -0.31, 0.34, 0.46, -0.05, 0.0, 3);
  box(0.31, 0.45, 0.34, 0.46, -0.05, 0.0, 3);
  box(-0.11, 0.11, 0.255, 0.33, -0.06, -0.02, 5);
  return { data: new Float32Array(out), shadowVerts, verts: out.length / 7 };
}

type Prog = { p: WebGLProgram; u: (n: string) => WebGLUniformLocation | null };
type Batch = { vao: WebGLVertexArrayObject; buf: WebGLBuffer; verts: number; count: number };

// the plants, the car and the things in the air, drawn over the backdrop with its perspective. Everything
// that moves is moved in the vertex shaders; each frame only a few uniforms change. All of it is built in small
// slices (the engine runs onInit as a generator), so building never holds the page up.
function makeGeometry(shift: (aspect: number) => number) {
  let gl: WebGL2RenderingContext | null = null;
  let ready = false;
  let failed = false;
  let stemP: Prog | null = null;
  let headP: Prog | null = null;
  let earP: Prog | null = null;
  let spriteP: Prog | null = null;
  let carP: Prog | null = null;
  let noise: Noise | null = null;
  let density = 1;
  let job: Generator<unknown, void, unknown> | null = null;
  const batches: Record<string, Batch> = {};
  let car: { vao: WebGLVertexArrayObject; shadowVerts: number; verts: number } | null = null;
  const planted = { aspect: 0, view: 0, at: -9 };
  let clock = 0;
  let cur: FrameContext | null = null;

  // the pointer's wind: where it is, and where it lately passed, newest first
  const trail = new Float32Array(32);
  const marks = new Float32Array(28);
  let markCount = 0;
  let lastX = -9;
  let lastY = -9;
  const cam = new Float32Array(4);
  const carState = new Float32Array(4);
  const carHead = new Float32Array(4);
  const carPath = new Float32Array(4);
  let lamps = 0;
  let camZ = 0;
  let paintedZ = 0;
  let hedge = 30;

  // a program the engine linked, with its uniforms looked up once each
  const wrap = (g: WebGL2RenderingContext, l: Linked): Prog => {
    const cache = new Map<string, WebGLUniformLocation | null>();
    return {
      p: l.program,
      u: (n) => {
        if (!cache.has(n)) cache.set(n, g.getUniformLocation(l.program, n));
        return cache.get(n) ?? null;
      },
    };
  };
  const instanced = (g: WebGL2RenderingContext, shape: number[], data: Float32Array): Batch => {
    const vao = g.createVertexArray()!;
    g.bindVertexArray(vao);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ARRAY_BUFFER, new Float32Array(shape), g.STATIC_DRAW);
    g.enableVertexAttribArray(0);
    g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
    g.vertexAttribDivisor(0, 0);
    const buf = g.createBuffer()!;
    g.bindBuffer(g.ARRAY_BUFFER, buf);
    g.bufferData(g.ARRAY_BUFFER, data, g.STATIC_DRAW);
    g.enableVertexAttribArray(1);
    g.vertexAttribPointer(1, 4, g.FLOAT, false, 32, 0);
    g.vertexAttribDivisor(1, 1);
    g.enableVertexAttribArray(2);
    g.vertexAttribPointer(2, 4, g.FLOAT, false, 32, 16);
    g.vertexAttribDivisor(2, 1);
    g.bindVertexArray(null);
    return { vao, buf, verts: shape.length / 2, count: data.length / 8 };
  };
  const strip = (segs: number, end: number) => {
    const s: number[] = [];
    for (let i = 0; i <= segs; i++) s.push((i / segs) * end, -1, (i / segs) * end, 1);
    return s;
  };
  const QUAD = [-1, -1, 1, -1, -1, 1, 1, 1];

  // plant for a screen of this shape and upload the copies. While first building, each set is uploaded in
  // a slice of its own; on a later resize all five go up together, so heads never sit on the wrong stems
  function* replant(g: WebGL2RenderingContext, aspect: number, view: number, first: boolean): Generator<unknown, void, unknown> {
    planted.aspect = aspect;
    planted.view = view;
    planted.at = clock;
    if (!noise) noise = yield* makeNoise();
    const p = yield* plant(aspect, view, viewport.width < 760, density, noise);
    const put = (name: string, shape: number[], data: Float32Array) => {
      const b = batches[name];
      if (!b) batches[name] = instanced(g, shape, data);
      else {
        g.bindBuffer(g.ARRAY_BUFFER, b.buf);
        g.bufferData(g.ARRAY_BUFFER, data, g.STATIC_DRAW);
        b.count = data.length / 8;
      }
    };
    const sets: [string, number[], Float32Array][] = [
      ["stems", strip(6, 1), p.stems],
      ["heads", QUAD, p.heads],
      ["straws", strip(7, 1), p.straws],
      ["ears", strip(10, 1.3), p.ears],
      ["sprites", QUAD, p.sprites],
    ];
    for (const [name, shape, data] of sets) {
      put(name, shape, data);
      if (first) yield;
    }
  }

  const common = (pr: Prog) => {
    const g = gl!;
    const c = cur!;
    g.useProgram(pr.p);
    g.uniform4fv(pr.u("uCam"), cam);
    g.uniform2f(pr.u("uRes"), c.width, c.height);
    g.uniform1f(pr.u("uTime"), c.time);
    g.uniform1i(pr.u("uNoise"), 0);
    g.uniform4fv(pr.u("uTrail"), trail);
    g.uniform3fv(pr.u("uMul"), c.grade.mul);
    g.uniform3fv(pr.u("uAdd"), c.grade.add);
    g.uniform4fv(pr.u("uCarP"), carState);
    g.uniform4fv(pr.u("uCarH"), carHead);
    g.uniform1f(pr.u("uLamps"), lamps);
    g.uniform1f(pr.u("uHedge"), hedge);
  };
  const drawSet = (pr: Prog | null, name: string) => {
    const g = gl!;
    const b = batches[name];
    if (!pr || !b || !b.count) return;
    common(pr);
    g.bindVertexArray(b.vao);
    g.drawArraysInstanced(g.TRIANGLE_STRIP, 0, b.verts, b.count);
  };
  return {
    *init(ctx: FrameContext): Generator<unknown, void, unknown> {
      const g = ctx.gl2;
      if (!g) return;
      gl = g;
      density = ctx.density;
      // all five compile side by side, off the main thread where the browser allows; none is asked whether it
      // linked until it is ready, since asking sooner would hold the page until the GPU had finished
      const linked = [
        ctx.link(STEM_VS, STEM_FS),
        ctx.link(HEAD_VS, HEAD_FS),
        ctx.link(EAR_VS, EAR_FS),
        ctx.link(SPRITE_VS, SPRITE_FS),
        ctx.link(CAR_VS, CAR_FS),
      ];
      for (const l of linked) yield* l.wait();
      for (const l of linked) {
        if (l.ok()) continue;
        failed = true;
        if (process.env.NODE_ENV !== "production") console.warn("[road geometry]", l.log());
        return;
      }
      [stemP, headP, earP, spriteP, carP] = linked.map((l) => wrap(g, l));
      yield;
      const m = carMesh();
      yield;
      const vao = g.createVertexArray()!;
      g.bindVertexArray(vao);
      g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
      g.bufferData(g.ARRAY_BUFFER, m.data, g.STATIC_DRAW);
      g.enableVertexAttribArray(0);
      g.vertexAttribPointer(0, 3, g.FLOAT, false, 28, 0);
      g.enableVertexAttribArray(1);
      g.vertexAttribPointer(1, 4, g.FLOAT, false, 28, 12);
      g.bindVertexArray(null);
      car = { vao, shadowVerts: m.shadowVerts, verts: m.verts };
      yield;
      const aspect = ctx.width / Math.max(1, ctx.height);
      yield* replant(g, aspect, shift(viewport.width / Math.max(1, viewport.height)), true);
      ready = true;
    },

    // every frame, while the backdrop's program is current: the pointer's wind, the car, the eye on the road
    frame(ctx: FrameContext) {
      clock += ctx.dt;
      const p = ctx.pointer;
      for (let i = 0; i < markCount; i++) marks[i * 4 + 2] += ctx.dt;
      while (markCount > 0 && marks[(markCount - 1) * 4 + 2] > 3) markCount--;
      if (p.here && Math.hypot(p.x - lastX, p.y - lastY) > 0.012) {
        marks.copyWithin(4, 0, 24);
        marks[0] = p.x;
        marks[1] = p.y;
        marks[2] = 0;
        marks[3] = 0.35 + 0.65 * Math.min(1, p.push * 1.5);
        markCount = Math.min(7, markCount + 1);
        lastX = p.x;
        lastY = p.y;
      }
      trail.fill(0);
      if (p.here) {
        trail[0] = p.x;
        trail[1] = p.y;
        trail[2] = 0.3;
        trail[3] = 0.22;
      }
      for (let i = 0; i < markCount * 4; i++) trail[4 + i] = marks[i];

      // now and then a car comes out from behind the far hedge, turns onto the road and drives off toward
      // the sun, fading into the haze
      const aspect = ctx.width / Math.max(1, ctx.height);
      hedge = hedgeAt(aspect);
      const phase = (ctx.time + 57) % CAR_PERIOD;
      const shown = phase < CAR_DRIVE ? 1 - smooth(CAR_DRIVE * 0.7, CAR_DRIVE, phase) : 0;
      const s = carDistance(phase);
      carAt(s, hedge, carPath);
      const onRoad = smooth(CAR_LANE + CAR_ARC * 0.5, CAR_LANE + CAR_ARC + 1.5, s);
      carState[0] = carPath[0] + 0.025 * Math.sin(phase * 0.35) * onRoad;
      carState[1] = carPath[1];
      carState[2] = 0.006 * Math.sin(phase * 8.5) + 0.004 * Math.sin(phase * 13.1) + 0.004 * (1 - onRoad) * Math.sin(phase * 5.3);
      carState[3] = shown;
      carHead[0] = carPath[2];
      carHead[1] = carPath[3];
      carHead[2] = onRoad; // its dust and lamp glow only once it is out in the open
      lamps = smooth(0.55, 0.9, ctx.scroll);
      // near the end of the page the eye moves a little way up the road; it rests wherever the page rests
      camZ = PUSH * smooth(0.62, 1.0, ctx.scroll);
      ctx.each((u) => {
        ctx.gl.uniform1f(u("uCamZ"), camZ);
        ctx.gl.uniform4f(u("uCar"), carState[0] + carHead[0] * 1.05, carState[1] + carHead[1] * 1.05, lamps * onRoad, shown);
        ctx.gl.uniform1f(u("uHedge"), hedge);
      });

      // a new screen shape is planted afresh a few milliseconds a frame, the old planting showing meanwhile
      if (gl && ready && !job && (Math.abs(aspect - planted.aspect) > 0.04 || Math.abs(ctx.view - planted.view) > 0.02) && clock - planted.at > 0.6) {
        job = replant(gl, aspect, ctx.view, false);
      }
      if (job) {
        const end = performance.now() + 4;
        while (performance.now() < end) {
          if (job.next().done) {
            job = null;
            break;
          }
        }
      }
    },

    // the eye moving up the road, or a car's lamps on it
    moving: () => {
      const still = Math.abs(camZ - paintedZ) < 1e-4;
      paintedZ = camZ;
      return !still || lamps * carHead[2] * carState[3] > 0.02;
    },

    draw(ctx: FrameContext) {
      const g = gl;
      // nothing to draw until everything is built (or if a program failed to link)
      if (!g || failed || !ready) return;
      cur = ctx;
      cam[0] = 2 / (ctx.width / Math.max(1, ctx.height));
      cam[1] = VP_X - ctx.view;
      cam[2] = camZ;
      cam[3] = 0;
      g.clear(g.DEPTH_BUFFER_BIT);
      g.enable(g.DEPTH_TEST);
      g.depthFunc(g.LEQUAL);
      g.enable(g.BLEND);
      g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
      if (car && carP && carState[3] > 0) {
        common(carP);
        g.bindVertexArray(car.vao);
        g.depthMask(false);
        g.drawArrays(g.TRIANGLES, 0, car.shadowVerts);
        g.depthMask(true);
        g.drawArrays(g.TRIANGLES, car.shadowVerts, car.verts - car.shadowVerts);
      }
      g.depthMask(true);
      drawSet(stemP, "stems");
      drawSet(headP, "heads");
      drawSet(stemP, "straws");
      drawSet(earP, "ears");
      g.depthMask(false);
      drawSet(spriteP, "sprites");
      g.depthMask(true);
      g.bindVertexArray(null);
    },
  };
}

// on narrow screens the view slides a little left, to keep the sun and the road in the picture
const viewShift = (asp: number) => -0.05 * Math.min(1, Math.max(0, (1.5 - asp) / 1.0));

/** the scene's recipe, for the engine */
export function roadStage(): StageConfig {
  const stepBirds = makeBirds(0.6, 0.86, 0.0075, 12);
  const geo = makeGeometry(viewShift);
  let spin = 0;
  let speed = 0.35;
  return {
    name: "road",
    moving: geo.moving,
    frag: FRAG,
    grades: GRADES,
    parallax: 0,
    maxScale: 1.15,
    viewShift,
    onInit: (ctx) => geo.init(ctx),
    onFrame: (ctx) => {
      stepBirds(ctx);
      // the turbines quicken when the pointer stirs the air
      speed += (0.35 + ctx.pointer.push * 2.2 - speed) * Math.min(1, ctx.dt * 1.2);
      spin += speed * ctx.dt;
      ctx.each((u) => ctx.gl.uniform1f(u("uSpin"), spin));
      geo.frame(ctx);
    },
    onDraw: (ctx) => geo.draw(ctx),
  };
}
