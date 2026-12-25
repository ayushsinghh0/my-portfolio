import { type StageConfig, viewport, makeBirds, BIRDS_GLSL, CLOUD_GLSL, type FrameContext, type Grade, type Linked } from "@/lib/stage-engine";

/*
  The Experience page in light mode: a high green hillside on a clear day. A tree in red leaf stands on the
  shoulder of the hill above a valley, where a river winds down between wooded ridges toward a flat-topped
  mountain under great soft clouds. The hill is real geometry, as on the About page: every blade of grass,
  every leaf and flower is its own small mesh moving in the wind. The pointer's movement is a wind that
  combs the grass and runs through the tree; clicks throw red petals into the breeze; the clouds curl where
  it passes. Scrolling moves the day on: the clear blue of noon, a golden afternoon, then a rose dusk.
*/

// ---------------------------------------------------------------- the painted backdrop: sky, clouds, valley

const KNOTS = 28;
const CREST_W = 1.8; // the skyline is measured this far either side of the middle, in scene units

const FRAG = /* glsl */ `
${BIRDS_GLSL}
${CLOUD_GLSL}
uniform vec2 uCrest[${KNOTS}];   // the hill's skyline on screen, left to right; the 3D hill covers what lies below
uniform float uGeo;              // 1 once the 3D hill is drawn over this picture

const float HORIZON = 0.465;
const vec3 SUNDIR = vec3(-0.55, 0.62, 0.56);
const vec3 HAZE = vec3(0.78, 0.88, 0.94);    // the blue air low over the valley
const vec3 MIST = vec3(0.89, 0.94, 0.975);   // mist lying in the hollows
vec2 gSun;                                   // the sun: off the top left corner at noon, low on the left by dusk

// the first three octaves of billow(), so a cloud's light can follow the same heaps its outline shows
float billow3(vec2 p){
  float a = 0.5, v = 0.0;
  for (int i = 0; i < 3; i++) {
    float n = nz(p) * 2.0 - 1.0;
    v += a * sqrt(n * n + 0.012);
    p = ROT * p * 2.03 + 1.7;
    a *= 0.5;
  }
  return v;
}
// the fourth and fifth octaves: the fine frill that only an edge shows
float billowTail(vec2 p){
  p = ROT * p * 2.03 + 1.7;
  p = ROT * p * 2.03 + 1.7;
  p = ROT * p * 2.03 + 1.7;
  float n = nz(p) * 2.0 - 1.0;
  float v = 0.0625 * sqrt(n * n + 0.012);
  p = ROT * p * 2.03 + 1.7;
  n = nz(p) * 2.0 - 1.0;
  return v + 0.03125 * sqrt(n * n + 0.012);
}

vec3 sky(vec2 s){
  float h = clamp((s.y - HORIZON) / (1.0 - HORIZON), 0.0, 1.0);
  vec3 c = mix(vec3(0.8, 0.9, 0.95), vec3(0.54, 0.76, 0.9), smoothstep(0.0, 0.42, h));
  c = mix(c, vec3(0.31, 0.58, 0.82), smoothstep(0.32, 1.05, h));
  float sd = length(s - gSun);
  c += vec3(0.18, 0.15, 0.09) * exp(-sd * 2.4) + vec3(0.05, 0.045, 0.03) * exp(-sd * 0.9);
  // toward dusk a rose band rises from the horizon
  float dk = smoothstep(0.6, 1.0, uScroll);
  c = mix(c, vec3(1.0, 0.74, 0.7), dk * 0.45 * exp(-h * 3.5));
  return c;
}

// one cumulus: b = centre x, base y, half width, height. Rounded turrets of different heights climb out of a
// broad body over a flat base; the value is how deep inside, larger for bigger clouds so they are denser.
float cumulus(vec2 p, vec4 b, float seed){
  vec2 u = vec2((p.x - b.x) / b.z, (p.y - b.y) / b.w);
  if (abs(u.x) > 1.6 || u.y < -0.6 || u.y > 1.8) return -9.0;
  // a broad body, one dominant column, and smaller billows stepping down one side of it, every top a dome
  vec4 r = cell(vec2(seed * 13.0, seed * 7.0));
  float side = r.w > 0.5 ? 1.0 : -1.0;
  float c1 = -side * (0.12 + 0.12 * r.y);
  float body = 0.5 * sqrt(max(1.0 - u.x * u.x, 0.0));
  float e1 = (u.x - c1) / 0.5;
  float e2 = (u.x - c1 - side * 0.46) / 0.34;
  float e3 = (u.x - c1 - side * 0.82) / 0.28;
  float t1 = (0.95 + 0.12 * r.x) * pow(max(1.0 - e1 * e1, 1e-6), 0.32);
  float t2 = (0.64 + 0.1 * r.z) * pow(max(1.0 - e2 * e2, 1e-6), 0.36);
  float t3 = 0.42 * pow(max(1.0 - e3 * e3, 1e-6), 0.4);
  float top = max(max(body, t1), max(t2, t3)) * (0.94 + 0.12 * nz(vec2(u.x * 2.0 + seed, seed))) - 0.3 * max(abs(u.x) - 1.0, 0.0);
  float base = (u.y + 0.06 * (nz(vec2(u.x * 3.0, seed + 9.0)) - 0.5)) * 3.0;
  // the big heaps are built of smaller rounded heaps: billowed lobes with sharp creases between, up top only
  vec2 lq = (p - b.xy) * 15.0 + seed * 5.0;
  float lobe = abs(nz(lq) * 2.0 - 1.0) * 0.65 + abs(nz(lq * 2.1 + 3.0) * 2.0 - 1.0) * 0.35;
  top += 0.13 * (lobe - 0.45) * smoothstep(0.15, 0.3, b.w) * smoothstep(0.1, 0.5, u.y);
  return min(top - u.y, base) * pow(b.w, 0.7) * 5.0;
}
void heap(vec2 p, vec4 b, float seed, inout float d, inout vec4 bb, inout float bs){
  float v = cumulus(p, b, seed);
  if (v > d) { d = v; bb = b; bs = seed; }
}
// where the clouds stand: big heaps high up, small flat ones far off near the horizon, a few torn scraps
float cloudBodies(vec2 p, out vec4 bb, out float bs){
  float d = -9.0;
  bb = vec4(0.0, 0.6, 0.2, 0.2);
  bs = 0.0;
  heap(p, vec4(-0.8, 0.68, 0.36, 0.4), 1.0, d, bb, bs);
  heap(p, vec4(-0.38, 0.8, 0.13, 0.11), 2.0, d, bb, bs);
  heap(p, vec4(0.06, 0.6, 0.15, 0.14), 3.0, d, bb, bs);
  heap(p, vec4(0.6, 0.6, 0.27, 0.4), 4.0, d, bb, bs);
  heap(p, vec4(1.08, 0.57, 0.16, 0.13), 5.0, d, bb, bs);
  heap(p, vec4(0.24, 0.545, 0.08, 0.03), 6.0, d, bb, bs);
  heap(p, vec4(-0.16, 0.54, 0.065, 0.026), 7.0, d, bb, bs);
  heap(p, vec4(0.2, 0.9, 0.055, 0.022), 8.0, d, bb, bs);
  heap(p, vec4(0.33, 0.955, 0.04, 0.016), 9.0, d, bb, bs);
  return d;
}

// soft summer cumulus. The light at each point is what survives the cloud between it and the sun (a short
// march, Beer's law), the shade a heap throws on the heap below it, and each heap's own roundness; the base
// sits in the cloud's own shadow, lit a gentle blue-grey by the sky. They curl where the pointer passes.
vec3 clouds(vec2 s, vec3 c){
  vec2 away = s - uPointer.xy;
  vec2 q = s + vec2(-away.y, away.x) * uPointer.z * 0.8 * exp(-dot(away, away) * 40.0);
  q.x = mod(q.x - uTime * 0.004 + 1.2, 2.6) - 1.2;
  vec2 p = q + (vec2(fbm3(q * 2.3 + 3.0), fbm3(q * 2.3 + 9.1)) - 0.5) * 0.1;
  vec4 bb;
  float bs;
  float env = cloudBodies(p, bb, bs);
  float g = min(pow(bb.w, 0.7) * 5.0, 1.3);
  if (env < -0.45 * g) return c;
  // the low clouds are far away: smaller, flatter heaps
  float far = smoothstep(0.7, 0.5, s.y);
  vec2 hf = vec2(7.0, 8.5) * vec2(1.0 + far * 0.8, 1.0 + far * 2.4);
  float inner = smoothstep(0.1, 0.9, env);
  float amp = mix(0.62, 0.5, inner) * g;
  vec2 hp = p * hf + bs * 3.1;
  float b0 = billow3(hp);
  // big rounded billows (the cauliflower), smaller heaps on them, and a fine frill only toward the edge
  vec2 hq = hp * 0.45;
  float c0 = billow3(hq);
  float D = env + (c0 - 0.37) * amp * mix(0.9, 1.25, smoothstep(0.1, 0.3, bb.w)) + (b0 - 0.37) * amp * 0.7 + (billowTail(hp) - 0.04) * amp * 2.0 * (1.0 - inner);
  // the underside, torn into wisps by the wind
  float hgt = (p.y - bb.y) / bb.w;
  float baseness = smoothstep(0.3, -0.05, hgt);
  D -= baseness * smoothstep(0.42, 0.62, fbm3(vec2(p.x * 24.0, p.y * 44.0) + bs)) * 0.22 * g;
  if (D <= 0.0) return c;
  vec2 L = normalize(gSun - s);
  float occ = 0.0, sum = 0.0, t = 0.0;
  for (int i = 0; i < 4; i++) {
    float st = 0.005 + 0.005 * float(i);
    t += st;
    vec2 pp = p + L * t;
    float dd = cumulus(pp, bb, bs) + (billow3(pp * hf + bs * 3.1) - 0.37) * amp * 0.8;
    sum += max(dd, 0.0) * st;
    occ = max(occ, dd - D - t * 4.0);   // the tallest heap standing between here and the sun
  }
  // each big billow's own roundness, turned toward the sun or away (the broad billows only, so the light is soft)
  vec2 gr = vec2(billow3(hq + vec2(0.07, 0.0)), billow3(hq + vec2(0.0, 0.07))) - c0;
  float dif = clamp(dot(normalize(vec3(-gr * 9.0 * g, 1.0)), normalize(vec3(L, 0.7))), 0.0, 1.0);
  float T = exp(-sum * 5.0 - max(occ, 0.0) * 1.8) * mix(1.0, smoothstep(0.2, 1.0, dif), 0.6);
  // the tops stand in full sun, the base in the cloud's own shade
  T *= mix(0.5, 1.0, smoothstep(-0.05, 0.65, hgt));
  // cauliflower detail: the small heaps catch the light and shade their own creases, in the sunlit parts only
  vec2 gf = vec2(billow3(hp + vec2(0.06, 0.0)), billow3(hp + vec2(0.0, 0.06))) - b0;
  float dif2 = clamp(dot(normalize(vec3(-gf * 5.0 * g, 1.0)), normalize(vec3(L, 0.7))), 0.0, 1.0);
  T *= mix(1.0, 0.6 + 0.55 * dif2, 0.4 * smoothstep(0.3, 0.8, T) * (1.0 - far));
  T = mix(T, 0.8, far * 0.45);
  float dk = smoothstep(0.55, 1.0, uScroll);
  // luminous white with a breath of peach where the sun is full on it; a soft blue-grey shade
  vec3 lit = mix(vec3(1.0, 0.975, 0.95), vec3(1.0, 0.9, 0.78), uWarm * (1.0 - dk) * 0.5);
  lit = mix(lit, vec3(1.0, 0.76, 0.66), dk * 0.75);
  vec3 shade = mix(vec3(0.54, 0.61, 0.75), c, 0.2);
  shade = mix(shade, vec3(0.6, 0.55, 0.76), dk * 0.7);
  vec3 col = mix(shade, lit, T);
  col += vec3(0.035, 0.012, -0.01) * smoothstep(0.6, 1.0, T);
  // thin edges near the sun let it through
  float thin = 1.0 - smoothstep(0.0, 0.35, D);
  col += vec3(1.0, 0.95, 0.85) * thin * T * exp(-length(s - gSun) * 1.4) * 0.5;
  col = mix(col, c, far * 0.35);
  return mix(c, col, smoothstep(0.0, mix(0.09, 0.42, baseness), D));
}

// ---------------------------------------------------------------- the far mountains and the mesa

float farRange(float x){
  return 0.482 + 0.034 * (fbm3(vec2(x * 2.4 + 4.0, 1.5)) - 0.35) + 0.006 * (nz(vec2(x * 19.0, 3.0)) - 0.5);
}

// one block of the massif: a broken top, jagged walls that splay a little toward the foot.
// Returns how far inside; orient is 1 on the block's sunward side, 0 on its shaded side.
float mBlock(vec2 p, float c, float hw, float h, float seed, inout float orient){
  float top = h + (fbm3(vec2(p.x * 24.0, seed)) - 0.5) * 0.005 + (nz(vec2(p.x * 90.0, seed + 3.0)) - 0.5) * 0.0015;
  float side = hw + (fbm3(vec2(seed * 1.7, p.y * 46.0)) - 0.5) * 0.02 + max(h - p.y, 0.0) * 0.35;
  float v = min(top - p.y, side - abs(p.x - c));
  if (v > 0.0) orient = max(orient, smoothstep(c + side * 0.35, c - side * 0.7, p.x));
  return v;
}
// the massif: a summit block, shoulders stepping down on either side, and a scree apron spreading at its foot
float massif(vec2 p, out float orient, out float apron){
  orient = 0.0;
  // one broad flat top, a lower shoulder to the right, a small butte standing off to the left
  float v = mBlock(p, 0.29, 0.15, 0.638, 1.0, orient);
  v = max(v, mBlock(p, 0.49, 0.07, 0.596, 2.0, orient));
  v = max(v, mBlock(p, 0.085, 0.03, 0.572, 3.0, orient));
  float ax = abs(p.x - 0.31);
  apron = 0.47 + 0.05 * pow(smoothstep(0.4, 0.0, ax), 1.3) * (0.8 + 0.4 * fbm3(vec2(p.x * 14.0, 6.0)));
  return max(v, apron - p.y);
}

// broken rock: jointed columns, each facet turned its own way to the light, with dark cracks between
float facets(vec2 p, out float crack){
  vec2 g = p * vec2(24.0, 7.0);
  vec2 gi = floor(g);
  float d1 = 9.0, d2 = 9.0, val = 0.5;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 id = gi + vec2(float(i), float(j));
      vec4 r = cell(id + 77.0);
      vec2 o = id + 0.5 + (r.xy - 0.5) * 0.8 - g;
      float d = dot(o, o);
      if (d < d1) { d2 = d1; d1 = d; val = r.z; } else if (d < d2) { d2 = d; }
    }
  }
  crack = smoothstep(0.12, 0.0, sqrt(d2) - sqrt(d1));
  return val;
}

vec3 mesa(vec2 p, float orient, float apron){
  float cliffZone = smoothstep(apron - 0.002, apron + 0.008, p.y);
  float crack;
  float fv = facets(p + (vec2(fbm3(p * 30.0), fbm3(p * 30.0 + 4.0)) - 0.5) * 0.012, crack);
  // beds of rock, warped a little
  float sv = p.y * 80.0 + (fbm3(vec2(p.x * 6.0, 3.0)) - 0.5) * 3.0;
  float band = fract(sv);
  float light = 0.12 + 0.72 * orient + (fv - 0.5) * 0.3 - crack * 0.12 + smoothstep(0.0, 0.15, band) * smoothstep(0.4, 0.15, band) * 0.1;
  light *= 0.9 + 0.16 * nz(vec2(3.0, floor(sv) * 1.7));
  // warm sandstone in the sun, blue-grey in shade, a darker band of harder rock near the top
  vec3 rock = mix(vec3(0.3, 0.34, 0.45), vec3(0.6, 0.53, 0.5), smoothstep(0.1, 0.5, light));
  rock = mix(rock, vec3(0.9, 0.76, 0.62), smoothstep(0.5, 0.95, light));
  rock *= 1.0 - 0.18 * smoothstep(0.022, 0.012, abs(p.y - 0.612));
  // the wooded talus at its foot, lit on its left
  float sl = clamp(0.25 + 0.55 * smoothstep(0.42, 0.12, p.x) + (fbm3(p * vec2(60.0, 18.0)) - 0.5) * 0.6, 0.0, 1.0);
  vec3 scree = mix(vec3(0.16, 0.24, 0.24), vec3(0.42, 0.48, 0.38), sl);
  vec3 m = mix(scree, rock, cliffZone);
  m = mix(m, HAZE, 0.26 + 0.3 * smoothstep(0.6, 0.47, p.y));
  return mix(m, MIST, smoothstep(0.52, 0.47, p.y) * 0.6);
}

vec3 farLand(vec2 s, vec3 c){
  vec2 sF = s + uLook * vec2(0.004, 0.001);
  float px = 1.2 / uRes.y;
  float fr = farRange(sF.x);
  if (sF.y < fr) {
    float sl = (farRange(sF.x + 0.01) - farRange(sF.x - 0.01)) / 0.02;
    vec3 m = mix(vec3(0.6, 0.72, 0.85), vec3(0.74, 0.82, 0.9), clamp(0.5 + sl * 1.5, 0.0, 1.0));
    m = mix(m, HAZE, 0.45 + 0.4 * smoothstep(fr - 0.004, fr - 0.04, sF.y));
    c = mix(c, m, smoothstep(0.0, px * 2.0, fr - sF.y));
  }
  if (sF.x > -0.05 && sF.x < 0.7 && sF.y < 0.7) {
    float orient, apron;
    float mv = massif(sF, orient, apron);
    if (mv > -px) c = mix(c, mesa(sF, orient, apron), smoothstep(-px * 0.5, px * 0.5, mv));
  }
  return c;
}

// ---------------------------------------------------------------- the valley

// depth across the valley floor, from the screen height
float vDepth(float y){ return 1.0 / max(0.474 - y, 0.004); }
// the river's line on the floor, in perspective: its bends shrink and crowd toward the far end
float riverX(float y){
  float D = vDepth(y);
  return mix(0.26, 0.14, smoothstep(0.42, 0.1, y)) + (0.26 * sin(D * 0.95 + 0.4) + 0.08 * sin(D * 2.1 + 2.3)) / D;
}
// ridge i of 7, far to near: where its foot meets the floor, and the axis of the notch the river runs through.
// The notches step from side to side, so the spurs interlock and hide the river by turns.
float layerFloor(float z){ return mix(0.461, 0.165, pow(z, 1.7)); }
float layerAxis(float z, float fi){ return riverX(layerFloor(z)) + (mod(fi, 2.0) * 2.0 - 1.0) * mix(0.014, 0.075, z); }
float layerTop(float x, float z, float fl, float ax, float seed, out float rise){
  float dx = x - ax;
  float m = abs(dx) - mix(0.008, 0.038, z);
  m = 0.5 * (m + sqrt(m * m + 0.0003));
  rise = 1.0 - exp(-m / mix(0.06, 0.2, z));
  float amp = mix(0.024, 0.105, z) * mix(0.85, 1.15, smoothstep(-0.15, 0.15, dx)) * (0.7 + 0.6 * fract(seed * 0.618));
  // each ridge its own character: some broad and rolling, some sharper, now and then a peak
  float f = mix(10.0, 3.4, z) * (0.65 + 0.7 * fract(seed * 0.37));
  float n = nz(vec2(x * f + seed, seed)) * 0.5 + nz(vec2(x * f * 2.9 + seed * 1.7, seed + 4.0)) * 0.28;
  float sharp = fract(seed * 0.73);
  n += (1.0 - abs(nz(vec2(x * f * 7.0, seed + 8.0)) * 2.0 - 1.0)) * mix(0.15, 0.06, z) * (0.5 + sharp);
  n += pow(nz(vec2(x * f * 0.4 + seed * 2.3, seed + 11.0)), 3.0) * 0.6 * sharp;
  return fl + amp * rise * (0.35 + 0.9 * n);
}

// a forest canopy seen from across the valley: heaped crowns, lit on the side toward the sun, dark in the
// creases between them
float canopy(vec2 p, float size, float seed){
  vec2 g = p / size + seed;
  float h0 = billow3(g);
  float hx = billow3(g + vec2(0.18, 0.0)), hy = billow3(g + vec2(0.0, 0.18));
  float dif = dot(normalize(vec3(-(hx - h0) * 5.0, -(hy - h0) * 5.0, 1.0)), normalize(SUNDIR));
  return clamp(dif * 0.9 + (h0 - 0.37) * 1.2, 0.0, 1.2);
}

vec3 ridge(vec2 v, float z, float top, float fl, float ax, float seed){
  float below = top - v.y;
  // the crest's own slope: where it climbs toward the right, the ground faces the sun
  float r2;
  float sl = (layerTop(v.x + 0.005, z, fl, ax, seed, r2) - layerTop(v.x - 0.005, z, fl, ax, seed, r2)) / 0.01;
  float crestLight = clamp(0.5 + sl * 1.3, 0.0, 1.0);
  // spurs and gullies running down the slope, finer with distance
  float sc = mix(90.0, 22.0, z);
  vec2 rq = vec2(v.x * sc, below * sc * 1.25) + seed * 3.0;
  rq += (vec2(nz(rq * 0.3), nz(rq * 0.3 + 5.0)) - 0.5) * 1.6;
  float r0 = fbm3(rq), r1 = fbm3(rq + vec2(0.4, 0.0));
  float relief = clamp((r1 - r0) * 3.2, -1.0, 1.0);
  float light = mix(0.25 + 0.5 * crestLight, 0.42 + 0.1 * crestLight, smoothstep(0.0, 0.05 * (0.25 + z), below));
  light = clamp(light + relief * 0.32, 0.0, 1.0);
  vec3 col = mix(vec3(0.07, 0.15, 0.15), vec3(0.34, 0.5, 0.25), smoothstep(0.1, 0.9, light));
  // the canopy shows only where its crowns are big enough to read
  // the forest: crowns shrinking with distance, shown wherever they are big enough to read, a fine grain beyond
  float cs = mix(0.0024, 0.0095, z);
  float tex = smoothstep(2.5, 5.0, cs * uRes.y);
  if (tex > 0.0) col *= mix(1.0, 0.5 + 0.6 * canopy(vec2(v.x, below * 1.3), cs, seed * 11.0), tex * 0.75);
  else col *= 0.9 + 0.2 * nz(vec2(v.x, below * 1.3) * uRes.y * 0.45 + seed * 9.0);
  // rock breaking through: crags along the far crests, outcrops on the nearer slopes
  float rocky = smoothstep(0.66, 0.76, fbm3(vec2(v.x * sc * 0.22, below * sc * 0.3) + seed * 2.0));
  if (rocky > 0.0) {
    float strata = fract(v.y * 170.0 + nz(vec2(v.x * sc * 0.3, seed)) * 1.5);
    float rl = clamp(light + 0.08 * smoothstep(0.0, 0.2, strata) * smoothstep(0.5, 0.2, strata) * z - 0.05, 0.0, 1.0);
    vec3 rk = mix(vec3(0.3, 0.32, 0.36), vec3(0.72, 0.68, 0.62), smoothstep(0.15, 0.85, rl));
    col = mix(col, rk, rocky * 0.75);
  }
  col = mix(col, HAZE, mix(0.8, 0.12, pow(z, 0.75)));
  // mist lying in the hollow at its foot, thick in some places, thin in others
  // a softer, taller band than before, so it does not pile up as a bright line behind the next crest
  float mk = 0.25 + 0.75 * smoothstep(0.3, 0.7, fbm3(vec2(v.x * mix(6.0, 2.5, z) - uTime * 0.004, seed)));
  float mist = exp(-max(v.y - fl, 0.0) / mix(0.012, 0.05, z)) * mk * (0.7 + 0.3 * fbm3(vec2(v.x * mix(16.0, 6.0, z) - uTime * 0.006, v.y * 30.0 + seed)));
  return mix(col, MIST, clamp(mist, 0.0, 1.0) * 0.85);
}

// the valley floor between the ridges: fields and woods, the river, mist
vec3 valleyFloor(vec2 v, float fl, float z, float seed){
  float D = vDepth(v.y);
  float zf = clamp((0.474 - v.y) / 0.32, 0.0, 1.0);
  vec2 gp = vec2(v.x * D, D);
  // meadows and woods on the floor
  float fw = fbm3(gp * vec2(4.0, 1.0));
  vec3 col = mix(vec3(0.1, 0.2, 0.13), vec3(0.34, 0.47, 0.26), smoothstep(0.42, 0.62, fw));
  // woods on the floor in heaped crowns where they are big enough to see, a grain beyond
  float fcs = 0.004 * (1.0 - 0.6 * (1.0 - clamp((0.474 - v.y) / 0.32, 0.0, 1.0)));
  float ftex = smoothstep(2.5, 5.0, fcs * uRes.y) * (1.0 - smoothstep(0.42, 0.62, fw));
  col *= ftex > 0.0 ? mix(1.0, 0.55 + 0.6 * canopy(v, fcs, 3.0), ftex * 0.8) : 0.85 + 0.3 * nz(v * uRes.y * 0.45);
  float rx = riverX(v.y);
  float hw = 0.068 / D * (0.85 + 0.3 * nz(vec2(D * 1.3, 4.0)));
  float px = 1.0 / uRes.y;
  float dx = abs(v.x - rx);
  float wet = smoothstep(hw + px * 1.5, hw - px * 1.5, dx) * clamp(hw / px, 0.0, 1.0);
  // a darker line of bank and alder along each side
  col *= 1.0 - 0.35 * smoothstep(hw * 2.6 + px, hw, dx) * (1.0 - wet);
  // the water holds the sky, brighter up the valley, with glints drifting down it
  // still water holding the sky: brightest mid-stream, a soft sheen drifting slowly down it
  float across = clamp(dx / max(hw, px), 0.0, 1.0);
  vec3 water = mix(vec3(0.6, 0.74, 0.87), vec3(0.84, 0.91, 0.96), smoothstep(0.12, 0.44, v.y));
  water *= 1.0 - 0.12 * across * across;
  float gl = smoothstep(0.55, 0.9, nz(vec2((v.x - rx) / max(hw, px) * 0.8, D * 2.0 - uTime * 0.25)));
  water = mix(water, vec3(0.96, 0.98, 1.0), gl * 0.3);
  water = mix(water, col * 0.85, 0.4 * smoothstep(0.5, 1.0, across));
  col = mix(col, water, wet);
  col = mix(col, HAZE, mix(0.72, 0.15, pow(zf, 0.6)));
  // the floor lies mostly under mist, thinning here and there so the river and the fields show through
  float mk = 0.25 + 0.75 * smoothstep(0.3, 0.7, fbm3(vec2(v.x * mix(6.0, 2.5, z) - uTime * 0.004, seed)));
  float foot = exp(-max(fl - v.y, 0.0) / mix(0.012, 0.05, z));
  float mist = clamp(mk * (0.5 + 0.32 * foot) + 0.12 * (1.0 - zf), 0.0, 0.85);
  // near, the water shows through; far up the valley it is lost in the mist
  return mix(col, MIST, mist * (1.0 - 0.7 * wet * smoothstep(0.1, 0.6, zf)));
}

vec3 valley(vec2 s, vec3 c){
  vec2 v = s + uLook * vec2(0.009, 0.002);
  if (v.y > 0.56) return c;
  // the nearest thing covering this point; if it is a crest edge, also what lies just behind
  int kind = 0;
  int bkind = 0;   // 0 nothing, 1 ridge, 2 floor
  float fz = 0.0, ftop = 0.0, ffl = 0.0, fax = 0.0, fseed = 0.0;
  float bz = 0.0, bfl = 0.0, btop = 0.0, bax = 0.0, bseed = 0.0;
  float cover = 1.0;
  for (int i = 6; i >= 0; i--) {
    float fi = float(i);
    float z = fi / 6.0;
    float fl = layerFloor(z);
    float ax = layerAxis(z, fi);
    float seed = fi * 7.31 + 2.0;
    float rise;
    float top = layerTop(v.x, z, fl, ax, seed, rise);
    if (v.y >= top) continue;
    int k = v.y < fl - rise * mix(0.03, 0.12, z) ? 2 : 1;
    if (kind == 0) {
      kind = k; fz = z; ftop = top; ffl = fl; fax = ax; fseed = seed;
      if (k == 1) cover = smoothstep(0.0, (1.5 + (1.0 - z) * 2.5) / uRes.y, top - v.y);
      if (cover >= 1.0 || k == 2) break;
    } else {
      bkind = k; bz = z; bfl = fl; btop = top; bax = ax; bseed = seed;
      break;
    }
  }
  if (kind == 0) return c;
  vec3 front = kind == 2 ? valleyFloor(v, ffl, fz, fseed) : ridge(v, fz, ftop, ffl, fax, fseed);
  if (cover < 1.0) {
    vec3 back = bkind == 0 ? c : bkind == 2 ? valleyFloor(v, bfl, bz, bseed) : ridge(v, bz, btop, bfl, bax, bseed);
    front = mix(back, front, cover);
  }
  return front;
}

// ---------------------------------------------------------------- the hill's skyline

float crestY(float x){
  float y = uCrest[0].y;
  for (int i = 1; i < ${KNOTS}; i++) {
    vec2 a = uCrest[i - 1];
    vec2 b = uCrest[i];
    if (x > a.x) y = mix(a.y, b.y, clamp((x - a.x) / max(b.x - a.x, 1e-4), 0.0, 1.0));
  }
  return y;
}

void main(){
  vec2 s = sceneCoord();
  gSun = vec2(mix(-1.08, -1.26, uScroll), mix(1.14, 0.52, uScroll * uScroll));
#ifndef LIVE
  float cy = crestY(s.x);
  // under the 3D hill nothing here is seen
  if (uGeo > 0.5 && s.y < cy - 0.03) {
    gl_FragColor = vec4(0.2, 0.32, 0.16, 1.0);
    return;
  }
#endif
  //@start
  vec3 c = sky(s);
  c = clouds(s, c);
  c = farLand(s, c);
  //@cut
  c = valley(s, c);
  // without WebGL2 the hill is painted plainly here instead
  if (uGeo < 0.5) {
    vec3 g = mix(vec3(0.36, 0.52, 0.2), vec3(0.15, 0.29, 0.1), smoothstep(cy, cy - 0.5, s.y));
    g *= 0.9 + 0.2 * fbm3(vec2(s.x * 30.0, s.y * 60.0));
    c = mix(c, g, smoothstep(cy + 1.5 / uRes.y, cy - 1.5 / uRes.y, s.y));
  }
  //@live
  c = drawBirds(s, c, vec3(0.2, 0.26, 0.36), 0.7);
  gl_FragColor = vec4(finish(c), 1.0);
}
`;

// ---------------------------------------------------------------- the hill in 3D: shaders

const TRAIL = 8;

// shared by every 3D pass
const HEAD3 = /* glsl */ `#version 300 es
precision highp float;
uniform mat4 uVP;
uniform vec3 uCam;
uniform float uTime;
uniform sampler2D uNz;      // smooth noise that tiles
uniform vec3 uSun;          // toward the sun
uniform vec3 uSunCol;
uniform vec3 uSky;          // the light from the open sky
uniform vec3 uHaze;
uniform vec3 uMul;          // the time of day
uniform vec3 uAdd;
uniform vec2 uRes;
uniform vec2 uWind;         // the breeze's direction over the ground
uniform float uGust;        // how hard the pointer is stirring things
uniform vec4 uTrailP[${TRAIL}];   // the pointer's strokes over the ground: x, z, radius, age
uniform vec4 uTrailV[${TRAIL}];   // their direction and speed (x, z), strength
uniform vec4 uTrailBox;
uniform vec4 uGustO;        // where the pointer touched the tree (x, y, z) and how long ago
uniform vec4 uGustP;        // its direction across the screen (x, y) and strength
uniform float uDusk;        // 0 by day, 1 at dusk
`;

// fragment passes only
const FRAG3 = /* glsl */ `
vec3 air(vec3 c, float dist){
  float f = 1.0 - exp(-pow(dist / 46.0, 1.35));
  return mix(c, uHaze, clamp(f, 0.0, 0.8));
}
vec3 finish3(vec3 col){
  col = col * uMul + uAdd;
  vec2 uv = gl_FragCoord.xy / uRes;
  col *= 1.0 - 0.15 * pow(clamp(length((uv - 0.5) * vec2(1.0, 0.85)) * 1.3, 0.0, 1.0), 2.4);
  return col;
}
`;

// vertex passes that move in the wind
const WIND3 = /* glsl */ `
// the breeze over the hill: broad gusts rolling across it, and a small tremble per blade
vec2 breeze(vec2 p, float stiff){
  float g = texture(uNz, p * 0.035 - uWind * uTime * 0.05).r;
  float g2 = texture(uNz, p * 0.13 + vec2(0.37, 0.71) - uWind * uTime * 0.16).r;
  float roll = 0.5 + 0.5 * sin(dot(p, uWind) * 0.9 - uTime * 1.3 + g * 3.0);
  float s = 0.05 + 0.28 * g * g + 0.1 * g2 + 0.12 * roll * g + uGust * 0.3 * g;
  float flutter = sin(uTime * (2.6 + stiff * 1.4) + p.x * 13.0 + p.y * 7.0) * 0.035;
  return (uWind * s + vec2(-uWind.y, uWind.x) * flutter) * stiff;
}
// the pointer's wind: every recent stroke pushes the grass along it and out from it, and each push dies
// away with a little springy wobble
vec2 pushed(vec2 p){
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
  return acc;
}
// a whole tree or bush leaning and rocking in the breeze; give is how far a point is from the stiff trunk
vec3 crownSway(vec3 c, float give){
  float g = texture(uNz, c.xz * 0.05 - uWind * uTime * 0.04).r;
  float s = (0.015 + 0.05 * g * g + 0.05 * uGust) * give * (0.7 + 0.3 * sin(uTime * 0.8 + c.x * 0.5));
  return vec3(uWind.x, 0.0, uWind.y) * s + vec3(0.0, sin(uTime * 1.1 + c.x) * 0.004 * give, 0.0);
}
`;

const GROUND_VS = HEAD3 + /* glsl */ `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNor;
out vec3 vPos;
out vec3 vNor;
void main(){
  vPos = aPos;
  vNor = aNor;
  gl_Position = uVP * vec4(aPos, 1.0);
}`;

const GROUND_FS = HEAD3 + FRAG3 + /* glsl */ `
in vec3 vPos;
in vec3 vNor;
uniform vec4 uShadow;       // the tree's shade on the grass: centre x, z, radius x, radius z
out vec4 outColor;
void main(){
  vec2 g = vPos.xz;
  float dist = length(uCam - vPos);
  vec3 n = normalize(vNor);
  // patches of richer and paler grass, and the light on each hummock
  float pa = texture(uNz, g * 0.045).r;
  float pb = texture(uNz, g * 0.16 + 0.3).r;
  float lam = clamp(dot(n, uSun), 0.0, 1.0);
  vec3 c = mix(vec3(0.08, 0.17, 0.06), vec3(0.24, 0.4, 0.13), smoothstep(0.25, 0.75, pa * 0.6 + pb * 0.4));
  c = mix(c, vec3(0.26, 0.33, 0.1), smoothstep(0.62, 0.8, pb) * 0.35);
  // the grain of many blades seen from afar, faded where it would be finer than a pixel or two
  vec2 fq = g * vec2(0.6, 0.2);
  float fine = texture(uNz, fq).r;
  c *= 1.0 + (fine - 0.5) * 0.8 * smoothstep(0.02, 0.005, length(fwidth(fq)));
  c *= 0.5 + 0.8 * lam;
  c += uSunCol * vec3(0.14, 0.18, 0.04) * pow(lam, 3.0) * smoothstep(0.45, 0.8, pb);
  // the red tree's shade
  vec2 sd = (g - uShadow.xy) / uShadow.zw;
  float sh = smoothstep(1.0, 0.2, length(sd)) * (0.6 + 0.4 * texture(uNz, g * 0.9).r);
  c *= 1.0 - 0.45 * sh;
  c = mix(c, c * vec3(0.78, 0.88, 1.12), uDusk * 0.6);
  outColor = vec4(finish3(air(c, dist)), 1.0);
}`;

const BLADE_VS = HEAD3 + WIND3 + /* glsl */ `
layout(location = 0) in vec2 aVert;    // t along the blade, side
layout(location = 1) in vec4 aBlade;   // x, z, height, width
layout(location = 2) in vec4 aLook;    // yaw, stiffness, shade, ground height
layout(location = 3) in vec4 aLight;   // sun on the slope here, shade under the tree, -, -
out float vT;
out float vShade;
out float vDist;
out float vLight;
void main(){
  float t = aVert.x;
  vec2 base = aBlade.xy;
  float yaw = aLook.x;
  vec2 b = vec2(cos(yaw), sin(yaw)) * (0.06 + 0.16 * fract(aLook.z * 7.31)) + breeze(base, aLook.y) + pushed(base) * aLook.y;
  float l = length(b);
  if (l > 1.3) b *= 1.3 / l;
  float h = aBlade.z;
  vec2 off = b * h * (0.3 * t + 0.7 * t * t);
  float y = h * t * (1.0 - 0.36 * dot(b, b) * t);
  vec3 p = vec3(base.x + off.x, aLook.w + max(y, 0.0), base.y + off.y);
  // blades turn partly toward the eye, so none of them vanish edge-on
  vec2 toCam = normalize(uCam.xz - base + 1e-4);
  vec2 across = normalize(mix(vec2(-sin(yaw), cos(yaw)), vec2(-toCam.y, toCam.x), 0.6));
  float dist = length(uCam - p);
  // never thinner than a dot of the picture, measured across the blade as it is seen, or it would break up into specks
  float w = aBlade.w * pow(1.0 - t, 0.85) * max(1.0, dist / 6.5);
  vec2 over = normalize(vec2(1.0 - 0.72 * dot(b, b) * t, -b.x * (0.3 + 1.4 * t)) + 1e-4);
  float turned = across.x * over.x;
  p.xz += across * w * aVert.y;
  p.xy += over * (turned < 0.0 ? -1.0 : 1.0) * max(dist * 0.364 / uRes.y - w * abs(turned), 0.0) * aVert.y;
  vT = t;
  vShade = aLook.z;
  vDist = dist;
  vLight = aLight.x * (1.0 - 0.45 * aLight.y);
  gl_Position = uVP * vec4(p, 1.0);
}`;

const BLADE_FS = HEAD3 + FRAG3 + /* glsl */ `
in float vT;
in float vShade;
in float vDist;
in float vLight;
out vec4 outColor;
void main(){
  float t = vT;
  // mossy greens: dark at the root, fresh in the middle, a sunlit yellow-green at the tip
  vec3 c = mix(vec3(0.07, 0.16, 0.08), vec3(0.24, 0.43, 0.17), smoothstep(0.0, 0.55, t));
  c = mix(c, vec3(0.6, 0.71, 0.36), smoothstep(0.45, 1.0, t));
  // a share of the strands are darker and drier, which gives the turf its depth
  float dry = step(0.74, fract(vShade * 3.17));
  c = mix(c, vec3(0.45, 0.5, 0.2) * (0.75 + 0.45 * t), dry * 0.6);
  c *= 0.84 + 0.32 * fract(vShade * 13.7);
  c *= 0.55 + 0.6 * vLight;
  c += uSunCol * pow(t, 3.0) * 0.1 * vLight;
  c *= 0.5 + 0.5 * smoothstep(0.0, 0.4, t);
  // at dusk the low sun catches the tips warm while the turf below cools into blue shade
  c = mix(c, c * vec3(0.72, 0.86, 1.2), uDusk * smoothstep(0.5, 0.0, t) * 0.8);
  c = mix(c, vec3(0.72, 0.74, 0.2) * (0.5 + 0.65 * vLight), uDusk * smoothstep(0.15, 0.6, t) * 0.62);
  c += vec3(1.0, 0.5, 0.26) * pow(t, 3.0) * uDusk * 0.45 * (0.4 + 0.6 * vLight);
  outColor = vec4(finish3(air(c, vDist)), 1.0);
}`;

const LEAF_VS = HEAD3 + WIND3 + /* glsl */ `
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aLeaf;    // x, y, z, size
layout(location = 2) in vec4 aNorm;    // facing (x, y, z), depth in the crown (0 deep inside, 1 outside)
layout(location = 3) in vec4 aInfo;    // turn, tint, give, kind (0 the tree, 1 a red bush, 2 a green shrub)
out vec2 vUv;
out vec3 vN;
out float vAo;
out float vTint;
out float vKind;
out float vDist;
out float vFlip;
out vec3 vPos;
void main(){
  vec3 c = aLeaf.xyz;
  float seed = aInfo.y * 31.0 + aInfo.x;
  vec3 pos = c + crownSway(c, aInfo.z);
  // the pointer's gust: a wave running out through the leaves from where it touched, then a shiver
  float stir = 0.0;
  if (uGustP.z > 0.001 && aInfo.w < 0.5) {
    vec3 d = c - uGustO.xyz;
    float r = length(d);
    float wave = r - uGustO.w * 2.4;
    float front = exp(-wave * wave * 2.5);
    float after = smoothstep(uGustO.w * 2.4 + 0.4, uGustO.w * 2.4 - 0.6, r) * exp(-uGustO.w * 1.1);
    stir = (front + after * 0.6) * uGustP.z;
    pos += normalize(vec3(uGustP.xy, -0.2) + d * 0.25) * front * uGustP.z * 0.1;
  }
  // the low bushes feel the pointer's wind over the ground as the grass does
  if (aInfo.w > 0.5) {
    vec2 pw = pushed(c.xz);
    pos.xz += pw * 0.05;
    stir += min(length(pw), 1.0) * 0.6;
  }
  float tremble = sin(uTime * (5.0 + fract(seed) * 4.0) + seed * 6.0);
  pos += vec3(tremble * 0.004, tremble * 0.003, 0.0) * (0.5 + stir * 6.0);
  float turn = aInfo.x + tremble * (0.08 + stir * 0.9);
  // the card faces the eye, narrowed as the leaf turns edge-on
  vec3 V = normalize(uCam - pos);
  float face = abs(dot(aNorm.xyz, V));
  vec2 q = aCorner * vec2(mix(0.5, 1.0, face), 1.0);
  float cs = cos(turn), sn = sin(turn);
  q = vec2(cs * q.x - sn * q.y, sn * q.x + cs * q.y);
  pos += vec3(q * aLeaf.w, 0.0);
  vUv = aCorner;
  vN = aNorm.xyz;
  vAo = aNorm.w;
  vTint = aInfo.y;
  vKind = aInfo.w;
  vDist = length(uCam - pos);
  vFlip = stir;
  vPos = pos;
  gl_Position = uVP * vec4(pos, 1.0);
}`;

const LEAF_FS = HEAD3 + FRAG3 + /* glsl */ `
in vec2 vUv;
in vec3 vN;
in float vAo;
in float vTint;
in float vKind;
in float vDist;
in float vFlip;
in vec3 vPos;
out vec4 outColor;
// a leaf along the y axis, tip up: how far inside its outline
float leafAt(vec2 p){
  if (abs(p.y) > 1.0) return -1.0;
  float w = 0.42 * pow(max(1.0 - p.y * p.y, 0.0), 0.75) * (1.0 + 0.2 * p.y);
  return w - abs(p.x);
}
void main(){
  // a small spray of three leaves on each card, spreading from one stalk
  float best = -1.0, which = 0.0, rib = 1.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float a = (fi - 1.0) * 0.75 + (vTint - 0.5) * 0.6;
    vec2 o = vec2(sin(a), cos(a)) * 0.38 - vec2(0.0, 0.25);
    float cs = cos(a), sn = sin(a);
    vec2 lp = vUv - o;
    lp = vec2(cs * lp.x - sn * lp.y, sn * lp.x + cs * lp.y) / 0.62;
    float d = leafAt(lp);
    if (d > best) { best = d; which = fi; rib = abs(lp.x); }
  }
  if (best < 0.0) discard;
  vec3 n = normalize(vN);
  // deep wine through crimson to a little orange-red, by cluster and by leaf; or the greens of a shrub
  float tn = vTint;
  vec3 red = tn < 0.5 ? mix(vec3(0.3, 0.035, 0.08), vec3(0.58, 0.09, 0.13), tn * 2.0) : mix(vec3(0.58, 0.09, 0.13), vec3(0.68, 0.22, 0.13), (tn - 0.5) * 2.0);
  vec3 green = mix(vec3(0.13, 0.26, 0.08), vec3(0.32, 0.47, 0.15), tn);
  bool shrub = vKind > 1.5;
  vec3 alb = shrub ? green : red;
  alb *= 0.9 + 0.08 * which;
  alb *= 1.0 + 0.1 * smoothstep(0.07, 0.0, rib);
  // sunlight on the outer leaves; toward the core of the crown the shade deepens
  float ao = smoothstep(0.04, 0.8, vAo);
  float shade = mix(0.06, 1.0, ao * ao * (3.0 - 2.0 * ao));
  float direct = max(dot(n, uSun), 0.0);
  vec3 col = alb * (uSky * (0.1 + 0.4 * ao) + uSunCol * direct * shade * (shrub ? 1.15 : 1.5));
  col += uSunCol * (shrub ? vec3(0.04, 0.06, 0.015) : vec3(0.09, 0.035, 0.02)) * direct * shade;
  // each leaf darkens toward its edge where it tucks under the next, so the crown reads as a mass, not cut-outs
  col *= 0.72 + 0.28 * smoothstep(0.0, 0.14, best);
  // a gust turns leaves over to show their paler backs
  col = mix(col, col * 1.3 + vec3(0.035, 0.015, 0.015), clamp(vFlip, 0.0, 1.0) * 0.45 * step(0.5, fract(vTint * 13.0)));
  // a little softer than pure crimson
  col = mix(vec3(dot(col, vec3(0.3, 0.59, 0.11))), col, shrub ? 1.0 : 0.88);
  outColor = vec4(finish3(air(col, vDist)), 1.0);
}`;

const WOOD_VS = HEAD3 + WIND3 + /* glsl */ `
layout(location = 0) in vec2 aRing;    // around 0..1, along 0..1
layout(location = 1) in vec4 aA;       // start, radius
layout(location = 2) in vec4 aB;       // end, radius
layout(location = 3) in vec4 aF;       // give at the start, give at the end, bark seed, how open to the sun
out vec3 vN;
out vec3 vPos;
out vec2 vBark;
out float vDist;
out float vOpen;
void main(){
  float t = aRing.y;
  float ang = aRing.x * 6.2831853;
  vec3 ax = aB.xyz - aA.xyz;
  float len = length(ax);
  vec3 dir = ax / len;
  vec3 u = normalize(cross(dir, abs(dir.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
  vec3 v = cross(dir, u);
  vec3 nrm = cos(ang) * u + sin(ang) * v;
  vec3 c = mix(aA.xyz, aB.xyz, t);
  // never thinner than about a pixel, so the twigs do not flicker in and out
  float r = max(mix(aA.w, aB.w, t), length(uCam - c) * 0.728 / uRes.y * 0.6);
  // a little into the piece before it and the one after, so the bark does not crack open where they meet at an angle
  c += dir * (t * 2.0 - 1.0) * r * 0.22 + crownSway(c, mix(aF.x, aF.y, t));
  vec3 p = c + nrm * r;
  vN = nrm;
  vPos = p;
  vBark = vec2(aRing.x * (1.0 + r * 40.0), t * len * 9.0 + aF.z);
  vDist = length(uCam - p);
  vOpen = aF.w;
  gl_Position = uVP * vec4(p, 1.0);
}`;

const WOOD_FS = HEAD3 + FRAG3 + /* glsl */ `
in vec3 vN;
in vec3 vPos;
in vec2 vBark;
in float vDist;
in float vOpen;
out vec4 outColor;
void main(){
  vec3 n = normalize(vN);
  float lam = max(dot(n, uSun), 0.0);
  // grey-brown bark with fissures running along it
  float bark = texture(uNz, vBark * vec2(0.08, 0.03)).r;
  float fis = smoothstep(0.35, 0.6, texture(uNz, vBark * vec2(0.25, 0.04) + 0.5).r);
  vec3 alb = mix(vec3(0.17, 0.13, 0.1), vec3(0.42, 0.35, 0.28), bark) * (0.72 + 0.38 * fis);
  vec3 col = alb * (uSky * 0.34 + uSunCol * lam * 1.1 * mix(0.3, 1.0, vOpen));
  outColor = vec4(finish3(air(col, vDist)), 1.0);
}`;

const BLOOM_VS = HEAD3 + WIND3 + /* glsl */ `
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aBloom;   // x, z, height, size
layout(location = 2) in vec4 aLook;    // yaw, stiffness, tint, ground height
out vec2 vUv;
out float vTint;
out float vDist;
out float vLit;
out float vSeed;
void main(){
  vec2 b = vec2(cos(aLook.x), sin(aLook.x)) * 0.1 + breeze(aBloom.xy, aLook.y) + pushed(aBloom.xy) * aLook.y;
  float h = aBloom.z;
  vec3 p = vec3(aBloom.x + b.x * h, aLook.w + h * (1.0 - 0.3 * dot(b, b)), aBloom.y + b.y * h);
  // each blossom turned its own way: most face up and a little toward the light, nodding in the wind
  float tilt = 0.35 + 0.9 * fract(aLook.z * 17.3);
  vec3 n = normalize(vec3(sin(aLook.x) * tilt + b.x * 1.5, 1.0, cos(aLook.x) * tilt + 0.35 + b.y * 1.5));
  vec3 u = normalize(cross(vec3(0.0, 0.0, 1.0), n));
  vec3 w = cross(n, u);
  p += (u * aCorner.x + w * aCorner.y) * aBloom.w;
  vUv = aCorner;
  vTint = aLook.z;
  vDist = length(uCam - p);
  vLit = 0.55 + 0.6 * max(dot(n, uSun), 0.0);
  vSeed = fract(aLook.x * 3.1);
  gl_Position = uVP * vec4(p, 1.0);
}`;

const BLOOM_FS = HEAD3 + FRAG3 + /* glsl */ `
in vec2 vUv;
in float vTint;
in float vDist;
in float vLit;
in float vSeed;
out vec4 outColor;
void main(){
  float r = length(vUv);
  float a = atan(vUv.y, vUv.x) + vSeed * 6.28;
  // five rounded petals
  float lobe = cos(a * 5.0);
  float edge = 0.72 + 0.26 * smoothstep(-0.3, 1.0, lobe);
  if (r > edge) discard;
  // soft pinks, some white, a few buttercup yellow; only now and then a deep rose
  vec3 pink = mix(vec3(0.9, 0.52, 0.62), vec3(0.97, 0.75, 0.8), fract(vTint * 3.7));
  pink = mix(pink, vec3(0.82, 0.28, 0.42), step(0.9, fract(vTint * 7.1)));
  vec3 c = mix(pink, vec3(0.96, 0.94, 0.9), step(0.8, vTint));
  c = mix(c, vec3(0.97, 0.83, 0.38), step(0.93, vTint));
  // a cup: shaded deep inside, lighter toward the petal tips, a fine crease between petals
  c *= mix(0.62, 1.04, smoothstep(0.08, 0.75, r));
  c *= 0.86 + 0.14 * smoothstep(-0.9, -0.2, lobe);
  c = mix(c, vec3(0.95, 0.78, 0.35), smoothstep(0.2, 0.06, r) * 0.7);
  c *= vLit * (0.75 + 0.25 * uSunCol);
  outColor = vec4(finish3(air(c, vDist)), 1.0);
}`;

const PETAL_VS = HEAD3 + /* glsl */ `
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aPetal;   // x, y, z, size
layout(location = 2) in vec4 aSpin;    // turn, flip, tint, alpha
out vec2 vUv;
out float vTint;
out float vAlpha;
out float vDist;
void main(){
  float c = cos(aSpin.x), s = sin(aSpin.x);
  vec2 q = vec2(aCorner.x * (0.3 + 0.7 * abs(cos(aSpin.y))), aCorner.y * 0.62);
  q = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
  vec3 p = aPetal.xyz + vec3(q * aPetal.w, 0.0);
  vUv = aCorner;
  vTint = aSpin.z;
  vAlpha = aSpin.w;
  vDist = length(uCam - p);
  gl_Position = uVP * vec4(p, 1.0);
}`;

const PETAL_FS = HEAD3 + FRAG3 + /* glsl */ `
in vec2 vUv;
in float vTint;
in float vAlpha;
in float vDist;
out vec4 outColor;
void main(){
  float d = length(vec2(vUv.x * (1.15 + vUv.y * 0.4), vUv.y));
  float a = smoothstep(1.0, 0.8, d) * vAlpha;
  if (a < 0.01) discard;
  vec3 c = mix(vec3(0.8, 0.12, 0.2), vec3(0.97, 0.55, 0.6), vTint * 0.6 + 0.3 * smoothstep(0.4, 1.0, d));
  c = finish3(air(c * (0.75 + 0.35 * uSunCol.g), vDist));
  outColor = vec4(c * a, a);
}`;

// ---------------------------------------------------------------- butterflies over the flowers

/*
  A few small ones, warm white, soft yellow and a pale orange. Each is four flat wings (two triangles apiece)
  hinged on the line of its body, all drawn in one call. Where each one is comes in a handful of numbers a
  frame; the beat of its wings, the bob of its body and the slow opening and closing while it rests are
  worked out here from the time and a seed of its own. One that has settled rides the flower it sits on.
*/
const FLIES = 8;

const FLY_VS = HEAD3 + WIND3 + /* glsl */ `
layout(location = 0) in vec4 aVert;    // a wing's corner: out from the body (0, 1), along it (0, 1), side (-1, 1), hind wing (0, 1)
layout(location = 1) in vec4 aFly;     // the length of a forewing, seed, tint
uniform vec4 uFlyA[${FLIES}];          // where it is (x, y, z), and how settled (0 in the air .. 1 at rest)
uniform vec4 uFlyB[${FLIES}];          // its heading, its pitch, how hard it is flying
uniform vec4 uFlyC[${FLIES}];          // the flower it is on: x, z, height, stiffness
uniform vec4 uFlyD[${FLIES}];          // that flower's turn, the ground under it, how far above it the butterfly sits
out vec2 vUv;
out vec3 vN;
out vec4 vK;
out float vDist;
out float vFade;
void main(){
  vec4 A = uFlyA[gl_InstanceID];
  vec4 B = uFlyB[gl_InstanceID];
  vec4 C = uFlyC[gl_InstanceID];
  vec4 D = uFlyD[gl_InstanceID];
  float L = aFly.x;
  float seed = aFly.y;
  float hind = aVert.w;
  float s = A.w * A.w * (3.0 - 2.0 * A.w);
  vec3 c = A.xyz;
  if (s > 0.0) {
    // at rest it is wherever the wind, or the pointer, has carried its flower
    vec2 b = vec2(cos(D.x), sin(D.x)) * 0.1 + breeze(C.xy, C.w) + pushed(C.xy) * C.w;
    float h = C.z;
    c = mix(c, vec3(C.x + b.x * h, D.y + h * (1.0 - 0.3 * dot(b, b)) + D.z, C.y + b.y * h), s);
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
  float dist = length(uCam - c);
  // softer with distance, and never drawn finer than the screen can show
  float px = dist * 0.728 / uRes.y;
  float soft = clamp(0.02 + 0.5 * px / L, 0.0, 0.4);
  float mg = soft + 0.07;
  vec2 lo = hind < 0.5 ? vec2(0.0, -0.3) : vec2(0.0, -0.75);
  vec2 hi = hind < 0.5 ? vec2(1.0, 0.84) : vec2(0.8, 0.1);
  vec2 uv = mix(lo - mg, hi + mg, aVert.xy);
  vec3 p = c + f * (uv.y * L) + o * (uv.x * L);
  vUv = uv;
  vN = cross(f, o) * -aVert.z;
  vK = vec4(hind, aFly.z, seed, soft);
  vDist = dist;
  vFade = clamp(L / px / 2.5, 0.0, 1.0);
  gl_Position = uVP * vec4(p, 1.0);
}`;

const FLY_FS = HEAD3 + FRAG3 + /* glsl */ `
in vec2 vUv;
in vec3 vN;
in vec4 vK;
in float vDist;
in float vFade;
out vec4 outColor;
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
  vec2 dq = vUv - (hind < 0.5 ? vec2(0.0, 0.1) : vec2(0.0, -0.04));
  float rho = length(dq);
  float phi = atan(dq.x, dq.y);
  vec2 fan = hind < 0.5 ? vec2(0.8, 2.02) : vec2(1.5, 3.05);
  float t = clamp((phi - fan.x) / (fan.y - fan.x), 0.0, 1.0);
  float reach = hind < 0.5 ? 0.98 * (mix(1.0, 0.56, t) + 0.07 * sin(3.1416 * t)) : 0.7 * (1.0 - 0.22 * (2.0 * t - 1.0) * (2.0 * t - 1.0)) * (1.0 + 0.025 * sin(t * 25.0));
  float corner = hind < 0.5 ? 0.13 : 0.3;
  float e = softMin(softMin(reach - rho, sin(clamp(phi - fan.x, -1.5, 1.5)) * rho, corner), sin(clamp(fan.y - phi, -1.5, 1.5)) * rho, corner);
  float fw = fwidth(e) + 1e-4;
  float wing = smoothstep(-0.5 * sf, 0.5 * sf + fw, e);
  // warm white, a soft yellow, now and then a pale orange; fine veins, a brown dusting at the rim and the
  // forewing's tip
  vec3 c = mix(vec3(0.985, 0.965, 0.9), vec3(0.985, 0.9, 0.56), smoothstep(0.42, 0.6, tint));
  c = mix(c, vec3(0.97, 0.74, 0.47), smoothstep(0.8, 0.88, tint));
  float vein = pow(abs(sin(t * 3.1416 * (hind < 0.5 ? 7.0 : 6.0))), 10.0) * smoothstep(0.1, 0.4, rho) / (1.0 + 6.0 * sf);
  float rim = smoothstep(0.1, 0.0, e) * 0.7 + (1.0 - hind) * 0.6 * smoothstep(0.7, 0.96, rho);
  c = mix(c, vec3(0.5, 0.37, 0.25), clamp(vein * 0.26 + rim * 0.36, 0.0, 0.55));
  c *= 0.9 + 0.1 * smoothstep(0.0, 0.5, rho);
  vec2 bq = vec2(vUv.x / 0.06, (vUv.y + 0.05) / 0.46);
  float body = smoothstep(1.0, 0.55 - sf, length(bq));
  c = mix(c, vec3(0.2, 0.16, 0.13), body);
  float alpha = max(wing * mix(0.88, 0.97, max(vein, rim)), body * 0.95) * vFade;
  if (alpha < 0.01) discard;
  // full sun on one face, the same sun glowing through from the other
  vec3 n = normalize(vN);
  float sun = dot(n, uSun);
  vec3 col = c * (uSky * 0.5 + uSunCol * (0.36 + max(sun, 0.0) * 0.52 + max(-sun, 0.0) * 0.42 * (1.0 - body)));
  col = mix(col, col * vec3(0.8, 0.86, 1.1), uDusk * 0.45);
  col = finish3(air(col, vDist));
  outColor = vec4(col * alpha, alpha);
}`;

// ---------------------------------------------------------------- noon, golden afternoon, rose dusk

const GRADES: Grade[] = [
  { mul: [1, 1, 1], add: [0, 0, 0], warm: 0 },
  { mul: [1.07, 0.97, 0.85], add: [0.03, 0.012, -0.018], warm: 1 },
  { mul: [0.66, 0.56, 0.76], add: [0.06, 0.02, 0.07], warm: 0.45 },
];

// ---------------------------------------------------------------- the land: shared by the geometry and the pointer

const CAM_Y = 1.1;
const TAN_Y = Math.tan((20 * Math.PI) / 180);
const SHIFT_Y = 0.07; // a lens shift that puts the horizon where the painted one is, 0.465 up the screen
const HOR = 0.465;
const WIND = [0.96, -0.28];
const SUN3 = (() => {
  const v = [-0.65, 0.62, 0.35];
  const l = Math.hypot(v[0], v[1], v[2]);
  return v.map((c) => c / l);
})();

const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// how far ahead the hill's shoulder lies, across the view: far on the left, close on the right
const crestD = (x: number) => Math.max(9 - 0.9 * (x + 2.8), 4.4) + 0.35 * Math.sin(x * 1.1 + 0.6) + 0.2 * Math.sin(x * 2.9 + 2.0);
// the height of the ground at x, d ahead: a slope rising to the left, a bank in the near right, small
// hummocks everywhere, falling away past the shoulder into the valley
const ground = (x: number, d: number) => {
  let h = -0.21 * Math.min(x, 1.2) - 0.06 * Math.max(x - 1.2, 0) + 0.006 * d;
  h += 0.7 * sstep(1.6, 3.6, x) * sstep(8, 3, d);
  h += 0.045 * Math.sin(x * 1.7 + d * 0.9) * Math.sin(d * 1.3 - x * 0.6) + 0.025 * Math.sin(x * 3.1 - d * 2.3);
  const over = d - crestD(x);
  if (over > 0) h -= Math.min(1.4 * over * over, 40);
  return h;
};
const groundNormal = (x: number, d: number) => {
  const e = 0.05;
  const hx = (ground(x + e, d) - ground(x - e, d)) / (2 * e);
  const hd = (ground(x, d + e) - ground(x, d - e)) / (2 * e);
  const l = Math.hypot(hx, 1, hd);
  return [-hx / l, 1 / l, hd / l];
};
const sunOn = (n: number[]) => Math.max(0, n[0] * SUN3[0] + n[1] * SUN3[1] + n[2] * SUN3[2]);
// where a point lands on the screen, in scene units, as the camera at rest sees it
const sceneX = (x: number, d: number) => x / (2 * TAN_Y * d);
const sceneY = (y: number, d: number) => HOR + (0.5 * (y - CAM_Y)) / (d * TAN_Y);

// the world x whose stretch of shoulder lands at screen x sx: a table, so columns and blades can be spread
// evenly across the screen
const COL_LO = -1.2;
const COL_HI = 1.9;
const COLS = (() => {
  const n = 256;
  const out = new Float32Array(n);
  let prev = -1e9;
  for (let i = 0; i < n; i++) {
    const sx = COL_LO + ((COL_HI - COL_LO) * i) / (n - 1);
    let a = -60;
    let b = 14;
    for (let k = 0; k < 40; k++) {
      const m = (a + b) / 2;
      if (sceneX(m, crestD(m)) < sx) a = m;
      else b = m;
    }
    prev = Math.max((a + b) / 2, prev + 0.01);
    out[i] = prev;
  }
  return out;
})();
const colX = (sx: number) => {
  const f = Math.min(1, Math.max(0, (sx - COL_LO) / (COL_HI - COL_LO))) * (COLS.length - 1);
  const i = Math.min(COLS.length - 2, Math.floor(f));
  return COLS[i] + (COLS[i + 1] - COLS[i]) * (f - i);
};

// the hill's skyline as the backdrop needs it: a line that never rises above the real edge, so the
// backdrop can skip everything beneath it
const CREST = (() => {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i <= 600; i++) {
    const x = colX(COL_LO + ((COL_HI - COL_LO) * i) / 600);
    const d = crestD(x);
    let top = -1;
    for (let k = -8; k <= 4; k++) top = Math.max(top, sceneY(ground(x, d + k * 0.05), d + k * 0.05));
    xs.push(sceneX(x, d));
    ys.push(top);
  }
  const out = new Float32Array(KNOTS * 2);
  const step = (CREST_W * 2) / (KNOTS - 1);
  for (let k = 0; k < KNOTS; k++) {
    const kx = -CREST_W + k * step;
    let lo = Infinity;
    for (let i = 0; i < xs.length; i++) if (Math.abs(xs[i] - kx) <= step) lo = Math.min(lo, ys[i]);
    out[k * 2] = kx;
    // past the ends of the hill that was measured: its last heights, kept low to be safe
    out[k * 2 + 1] = isFinite(lo) ? lo : kx < xs[0] ? ys[0] : ys[ys.length - 1] - 0.05;
  }
  return out;
})();

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// smooth noise in one channel that tiles, several octaves; it yields every few rows, so it can be built in slices
function* smoothNoise(size: number): Generator<unknown, Uint8Array, unknown> {
  const rand = rng(20261221);
  const acc = new Float32Array(size * size);
  let amp = 0.5;
  for (const period of [4, 8, 16, 32, 64]) {
    const grid = new Float32Array(period * period);
    for (let i = 0; i < grid.length; i++) grid[i] = rand();
    for (let y = 0; y < size; y++) {
      if (y % 8 === 7) yield;
      const gy = (y / size) * period;
      const iy = Math.floor(gy);
      let fy = gy - iy;
      fy = fy * fy * (3 - 2 * fy);
      const y0 = (iy % period) * period;
      const y1 = ((iy + 1) % period) * period;
      for (let x = 0; x < size; x++) {
        const gx = (x / size) * period;
        const ix = Math.floor(gx);
        let fx = gx - ix;
        fx = fx * fx * (3 - 2 * fx);
        const x0 = ix % period;
        const x1 = (ix + 1) % period;
        const top = grid[y0 + x0] + (grid[y0 + x1] - grid[y0 + x0]) * fx;
        const bot = grid[y1 + x0] + (grid[y1 + x1] - grid[y1 + x0]) * fx;
        acc[y * size + x] += (top + (bot - top) * fy) * amp;
      }
    }
    amp *= 0.55;
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < acc.length; i++) {
    lo = Math.min(lo, acc[i]);
    hi = Math.max(hi, acc[i]);
  }
  yield;
  const out = new Uint8Array(size * size);
  for (let i = 0; i < acc.length; i++) {
    out[i] = Math.round(((acc[i] - lo) / (hi - lo || 1)) * 255);
    if ((i & 16383) === 16383) yield;
  }
  return out;
}

type Prog = { prog: WebGLProgram; u: (n: string) => WebGLUniformLocation | null };

const QUAD = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
const BLADE = new Float32Array([0, -1, 0, 1, 0.25, -1, 0.25, 1, 0.5, -1, 0.5, 1, 0.75, -1, 0.75, 1, 1, -1, 1, 1]);

// one mesh, many copies: the shape in attribute 0, each copy's data in vec4 attributes from 1 up
function instanced(gl: WebGL2RenderingContext, shape: Float32Array, data: Float32Array, vec4s: number, dynamic = false) {
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, shape, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const buf = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, data, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
  for (let i = 0; i < vec4s; i++) {
    gl.enableVertexAttribArray(1 + i);
    gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, vec4s * 16, i * 16);
    gl.vertexAttribDivisor(1 + i, 1);
  }
  gl.bindVertexArray(null);
  return { vao, buf, verts: shape.length / 2, count: data.length / (vec4s * 4) };
}

type Petal = { x: number; y: number; z: number; vx: number; vy: number; vz: number; a: number; va: number; f: number; vf: number; size: number; tint: number; life: number; burst: boolean; wait: number };

// ---------------------------------------------------------------- the hill in 3D: building and drawing

type Hill = { frame: (ctx: FrameContext) => void; draw: (ctx: FrameContext) => void; press: (sx: number, sy: number) => void };

// on a narrow screen the view slides left, toward the tree
const hillView = (asp: number) => -0.36 * Math.min(1, Math.max(0, (1.5 - asp) / 1.0));

// The hill is built in slices: a generator the engine steps a few milliseconds a frame, yielding inside every
// long loop, so building it never blocks the page. It returns null if a program fails.
function* makeHill(gl: WebGL2RenderingContext, ctx: FrameContext): Generator<unknown, Hill | null, unknown> {
  const dev = process.env.NODE_ENV !== "production";
  const small = viewport.width < 760;
  const rand = rng(1207);
  // how much geometry this machine gets (1 on a strong desktop): a modest one gets fewer leaves and blades,
  // each a little bigger, so the crown and the slope still read full
  const dens = Math.min(1, Math.max(0.3, ctx.density));
  // a phone's picture is small, so its grass and leaves can be finer: more of each, each smaller and thinner,
  // for about the same pixels to fill (the cost of a blade or a leaf is mostly its area on the screen)
  const gd = small ? Math.min(1, dens + 0.3) : dens;
  const fill = (small ? 0.8 : 1) / Math.sqrt(gd);

  // the programs compile off the main thread where the browser allows; their status is read only once they
  // are ready (at the end of the build), so nothing waits on the GPU
  const links: [string, Linked][] = [];
  const start = (name: string, vsSrc: string, fsSrc: string): Prog => {
    const l = ctx.link(vsSrc, fsSrc);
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
  const groundP = start("ground", GROUND_VS, GROUND_FS);
  yield;
  const bladeP = start("blades", BLADE_VS, BLADE_FS);
  yield;
  const leafP = start("leaves", LEAF_VS, LEAF_FS);
  yield;
  const woodP = start("wood", WOOD_VS, WOOD_FS);
  yield;
  const bloomP = start("blooms", BLOOM_VS, BLOOM_FS);
  yield;
  const petalP = start("petals", PETAL_VS, PETAL_FS);
  yield;
  const flyP = start("butterflies", FLY_VS, FLY_FS);
  yield;

  // smooth noise for the wind and the ground's patches
  const noiseData = yield* smoothNoise(256);
  const nzTex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, nzTex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, noiseData);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.activeTexture(gl.TEXTURE0);
  yield;

  // ---- the ground: columns spread evenly over the screen, rows crowding toward the shoulder
  const NX = 160;
  const ND = 84;
  const gpos = new Float32Array(NX * ND * 6);
  for (let i = 0; i < NX; i++) {
    const x = colX(COL_LO + ((COL_HI - COL_LO) * i) / (NX - 1));
    const reach = crestD(x) + 1.4;
    for (let j = 0; j < ND; j++) {
      const u = j / (ND - 1);
      const d = 1.0 + (reach - 1.0) * (1 - Math.pow(1 - u, 1.6));
      const n = groundNormal(x, d);
      gpos.set([x, ground(x, d), -d, n[0], n[1], n[2]], (i * ND + j) * 6);
    }
    if ((i & 3) === 3) yield;
  }
  const gidx = new Uint16Array((NX - 1) * (ND - 1) * 6);
  let gi = 0;
  for (let i = 0; i < NX - 1; i++) {
    for (let j = 0; j < ND - 1; j++) {
      const a = i * ND + j;
      const b = a + ND;
      gidx.set([a, b, a + 1, a + 1, b, b + 1], gi);
      gi += 6;
    }
    if (i % 40 === 39) yield;
  }
  const groundVao = gl.createVertexArray()!;
  gl.bindVertexArray(groundVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, gpos, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, gidx, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  const groundCount = gidx.length;
  yield;

  // ---- the red tree: a trunk rooted in the grass, limbs, branches and twigs, and clusters of leaves
  const TREE = { x: -2.75, d: 8.4 };
  const tBase = [TREE.x, ground(TREE.x, TREE.d) - 0.03, -TREE.d];
  const crownC = [tBase[0] + 0.06, tBase[1] + 2.12, tBase[2]];
  const crownR = [1.58, 0.92, 1.22];
  const SHADOW = [TREE.x + 0.5, TREE.d + 0.2, 1.2, 0.6];
  const give = (p: number[]) => Math.max(0, p[1] - tBase[1] - 0.45) * 0.55 + Math.hypot(p[0] - tBase[0], p[2] - tBase[2]) * 0.35;
  const norm = (v: number[]) => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const segs: number[] = [];
  const addSeg = (a: number[], b: number[], r0: number, r1: number, open: number) => {
    segs.push(a[0], a[1], a[2], r0, b[0], b[1], b[2], r1, give(a), give(b), rand() * 9, open);
  };
  const tips: number[][] = [];
  const grow = (a: number[], dir: number[], len: number, r: number, depth: number) => {
    const b = [a[0] + dir[0] * len, a[1] + dir[1] * len, a[2] + dir[2] * len];
    const r1 = r * (depth === 0 ? 0.72 : 0.62);
    // each limb in two pieces with a slight crook, so none of them is a straight stick
    const bend = [(rand() - 0.5) * 0.2, 0.06 + rand() * 0.06, (rand() - 0.5) * 0.2];
    const mid = [0, 1, 2].map((c) => a[c] + dir[c] * len * 0.5 + bend[c] * len);
    const rm = (r + r1) * 0.5;
    const open = depth === 0 ? 1 : 0.6 - depth * 0.1;
    addSeg(a, mid, r, rm, open);
    addSeg(mid, b, rm, r1, open);
    if (depth >= 3) {
      tips.push(b);
      return;
    }
    const kids = depth === 0 ? 4 : depth === 1 ? 3 : 2;
    const side = norm(Math.abs(dir[1]) < 0.95 ? [dir[2], 0, -dir[0]] : [1, 0, 0]);
    const side2 = [dir[1] * side[2] - dir[2] * side[1], dir[2] * side[0] - dir[0] * side[2], dir[0] * side[1] - dir[1] * side[0]];
    for (let k = 0; k < kids; k++) {
      const az = (k / kids) * Math.PI * 2 + rand() * 0.9 + depth;
      const tilt = (depth === 0 ? 0.85 : 0.55) + rand() * 0.35;
      const ca = Math.cos(az);
      const sa = Math.sin(az);
      let nd = [0, 1, 2].map((c) => dir[c] * Math.cos(tilt) + (side[c] * ca + side2[c] * sa) * Math.sin(tilt));
      // the crown spreads wide rather than tall
      nd[1] = nd[1] * 0.7 + 0.12;
      nd = norm(nd);
      grow(b, nd, len * (0.74 + rand() * 0.12), r1 * 0.92, depth + 1);
    }
  };
  // a slightly leaning trunk, flaring at the foot, then the limbs
  const knee = [tBase[0] + 0.03, tBase[1] + 0.55, tBase[2] + 0.01];
  addSeg([tBase[0], tBase[1] - 0.05, tBase[2]], knee, 0.17, 0.12, 1);
  grow(knee, norm([0.07, 1, -0.02]), 0.72, 0.12, 0);
  // one low limb reaching out to the right
  const lowFrom = tips.length;
  grow([knee[0] + 0.01, knee[1] + 0.32, knee[2]], norm([0.85, 0.5, 0.15]), 0.5, 0.065, 1);
  const lowTips = tips.slice(lowFrom);
  // roots spreading into the grass
  for (let k = 0; k < 5; k++) {
    const az = (k / 5) * Math.PI * 2 + 0.4;
    const out = [tBase[0] + Math.cos(az) * (0.34 + rand() * 0.12), tBase[1] - 0.06, tBase[2] + Math.sin(az) * (0.24 + rand() * 0.08)];
    addSeg([tBase[0], tBase[1] + 0.16, tBase[2]], out, 0.09, 0.025, 1);
  }

  // leaves: clusters over the crown's shell, most leaves on a cluster's outside, each turned outward
  const leafList: number[] = [];
  const crownLeaves: number[][] = [];
  // n leaves tried over a cluster; those the eye could never see (deep inside, or on the far side of the
  // mass and not at its edge) are mostly left out, which keeps the overdraw down
  const cluster = (c: number[], r: number[], n: number, size: number, kind: number, mass: number[], massR: number[], giveK: number, tint: number) => {
    const toEye = norm([-mass[0], CAM_Y - mass[1], -mass[2]]);
    for (let i = 0; i < n; i++) {
      let o = [0, 0, 0];
      let ol = 2;
      while (ol > 1 || ol < 0.05) {
        o = [rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1];
        ol = Math.hypot(o[0], o[1], o[2]);
      }
      const k = Math.pow(ol, 0.45) / ol;
      o = [o[0] * k * r[0], o[1] * k * r[1], o[2] * k * r[2]];
      const p = [c[0] + o[0], c[1] + o[1], c[2] + o[2]];
      const m = [(p[0] - mass[0]) / massR[0], (p[1] - mass[1]) / massR[1], (p[2] - mass[2]) / massR[2]];
      const outer = Math.hypot(m[0], m[1], m[2]);
      const facing = (m[0] * toEye[0] + m[1] * toEye[1] + m[2] * toEye[2]) / (outer || 1);
      const keep = rand();
      if ((facing < -0.25 && outer < 0.95 && keep < 0.78) || (outer < 0.5 && keep < 0.5)) continue;
      const nrm = norm([m[0] * 0.8 + (o[0] / r[0]) * 1.2 + (rand() - 0.5) * 0.5, m[1] * 0.8 + (o[1] / r[1]) * 1.2 + (rand() - 0.5) * 0.5 + 0.15, m[2] * 0.8 + (o[2] / r[2]) * 1.2 + (rand() - 0.5) * 0.5]);
      // deep in the mass, on the inner side of a cluster, or low down, the leaves are in shade
      const up = Math.min(1, Math.max(0, 0.5 + m[1] * 0.5));
      const ao = Math.min(1, Math.max(0, (outer - 0.4) / 0.62)) * (0.55 + 0.45 * Math.min(1, Math.hypot(o[0] / r[0], o[1] / r[1], o[2] / r[2]))) * (0.62 + 0.38 * up);
      const tn = Math.min(1, Math.max(0, tint + (rand() - 0.5) * 0.3));
      leafList.push(p[0], p[1], p[2], size * (0.75 + rand() * 0.5), nrm[0], nrm[1], nrm[2], ao, rand() * 6.283, tn, kind === 0 ? give(p) : giveK, kind);
      if (kind === 0 && outer > 0.75) crownLeaves.push(p);
    }
  };
  const leafSize = (small ? 0.054 : 0.05) * fill;
  const CLUSTERS = small ? 66 : 80;
  const PER = Math.round((small ? 98 : 104) * gd);
  for (let i = 0; i < CLUSTERS; i++) {
    // points spread evenly over the crown's dome (a golden-angle spiral, jittered), none on its underside
    const yy = 1 - ((i + 0.5) / CLUSTERS) * 1.45;
    const ring = Math.sqrt(Math.max(0, 1 - yy * yy));
    const ang = i * 2.39996 + (rand() - 0.5) * 0.5;
    const dir = norm([Math.cos(ang) * ring + (rand() - 0.5) * 0.15, yy + (rand() - 0.5) * 0.15, Math.sin(ang) * ring + (rand() - 0.5) * 0.15]);
    const rr = 0.7 + rand() * 0.22;
    const c = [crownC[0] + dir[0] * crownR[0] * rr, crownC[1] + dir[1] * crownR[1] * rr, crownC[2] + dir[2] * crownR[2] * rr];
    const cs = 0.26 + rand() * 0.14;
    // each cluster its own red: mostly crimson, some deep wine (more of them low down), a few going orange
    const roll = rand();
    const tint = roll < 0.12 ? 0.72 + rand() * 0.18 : roll < 0.4 ? 0.1 + rand() * 0.2 : 0.32 + rand() * 0.3;
    cluster(c, [cs * 1.15, cs * 0.75, cs], PER, leafSize, 0, crownC, crownR, 0, Math.max(0, tint - Math.max(0, -dir[1]) * 0.2));
    // a twig from the nearest branch tip out into the cluster
    let best = tips[0];
    let bd = Infinity;
    for (const tp of tips) {
      const dd = Math.hypot(tp[0] - c[0], tp[1] - c[1], tp[2] - c[2]);
      if (dd < bd) {
        bd = dd;
        best = tp;
      }
    }
    if (best && bd > 0.05) addSeg(best, [best[0] + (c[0] - best[0]) * 0.8, best[1] + (c[1] - best[1]) * 0.8, best[2] + (c[2] - best[2]) * 0.8], 0.012, 0.005, 0.4);
    yield;
  }
  // small sprays of leaves at the ends of the low limb, so it is not bare
  for (const tp of lowTips) {
    cluster([tp[0], tp[1] + 0.06, tp[2]], [0.24, 0.15, 0.2], Math.round((small ? 60 : 70) * gd), leafSize, 0, crownC, crownR, 0, 0.3 + rand() * 0.3);
    yield;
  }
  // on an upright screen the whole tree is a little smaller, so its crown keeps below the name and the line under it
  if (viewport.width * 5 < viewport.height * 4) {
    const K = 0.84;
    const about = (v: number[], at: number) => {
      for (let c = 0; c < 3; c++) v[at + c] = tBase[c] + (v[at + c] - tBase[c]) * K;
      v[at + 3] *= K;
    };
    for (let i = 0; i < segs.length; i += 12) {
      about(segs, i);
      about(segs, i + 4);
    }
    for (let i = 0; i < leafList.length; i += 12) about(leafList, i);
    for (const p of crownLeaves) for (let c = 0; c < 3; c++) p[c] = tBase[c] + (p[c] - tBase[c]) * K;
    for (let c = 0; c < 3; c++) {
      crownC[c] = tBase[c] + (crownC[c] - tBase[c]) * K;
      crownR[c] *= K;
    }
  }
  const wood = instanced(gl, (() => {
    const ring: number[] = [];
    for (let i = 0; i <= 7; i++) ring.push(i / 7, 0, i / 7, 1);
    return new Float32Array(ring);
  })(), new Float32Array(segs), 3);
  yield;
  // the red bushes on the slope and on the far shoulder; two leafy green bushes on the shoulder at the right
  const bush = function* (x: number, d: number, r: number[], n: number, size: number, kind: number) {
    const c = [x, ground(x, d) + r[1] * 0.62, -d];
    const parts = Math.max(4, Math.round(n / 80));
    for (let k = 0; k < parts; k++) {
      const off = [(rand() - 0.5) * r[0] * 1.1, (rand() - 0.25) * r[1] * 0.7, (rand() - 0.5) * r[2] * 1.1];
      cluster([c[0] + off[0], c[1] + off[1], c[2] + off[2]], [r[0] * 0.55, r[1] * 0.55, r[2] * 0.55], Math.round(n / parts), size, kind, c, r, 0.12, 0.25 + rand() * 0.5);
      yield;
    }
  };
  const bushK = (small ? 0.7 : 1) * gd;
  const bushSize = (small ? 1.1 : 1) * fill;
  yield* bush(-0.15, 6.0, [0.42, 0.3, 0.34], Math.round(800 * bushK), 0.047 * bushSize, 1);
  yield* bush(-7.7, 12.4, [0.7, 0.45, 0.55], Math.round(450 * bushK), 0.08 * bushSize, 1);
  yield* bush(2.15, 4.75, [0.3, 0.24, 0.26], Math.round(430 * bushK), 0.036 * bushSize, 2);
  yield* bush(2.6, 4.1, [0.22, 0.18, 0.2], Math.round(300 * bushK), 0.036 * bushSize, 2);
  const leafData = new Float32Array(leafList);
  yield;
  const leaves = instanced(gl, QUAD, leafData, 3);
  yield;

  // ---- grass and flowers, over what the screen shows; built now, and again (in slices, over a few frames)
  // if a resize shows more than was built
  const shadowAt = (x: number, d: number) => Math.max(0, 1 - Math.hypot((x - SHADOW[0]) / SHADOW[2], (d - SHADOW[1]) / SHADOW[3]));
  const patch = (x: number, d: number) => 0.75 + 0.45 * (0.5 + 0.25 * Math.sin(x * 1.3 + d * 0.5) + 0.25 * Math.sin(x * 0.47 - d * 1.1 + 1.7));
  const blades = instanced(gl, BLADE, new Float32Array(12), 3);
  const blooms = instanced(gl, QUAD, new Float32Array(8), 2);
  blades.count = 0;
  blooms.count = 0;
  let built = [0, 0];
  const fieldInfo = { blades: 0, blooms: 0 };
  // flowers a butterfly may settle on: x, d, height, stiffness, turn, the ground there
  let perches: number[][] = [];
  let hatch = () => {};
  const buildField = function* (s0: number, s1: number): Generator<unknown, void, unknown> {
    const fr = rng(4409);
    const inView = (x: number, d: number) => {
      const sx = sceneX(x, d);
      return sx > s0 - 0.04 && sx < s1 + 0.04;
    };
    const total = Math.round((small ? 5600 : 7600) * Math.min(1.35, Math.max(0.6, (s1 - s0) / 1.9)) * gd);
    // and shorter, so a phone's meadow reads as a fine lawn and not as a few tall tufts
    const tall = small ? 0.82 : 1;
    const data = new Float32Array(total * 12);
    let n = 0;
    const addBlade = (x: number, d: number, h: number) => {
      const nr = groundNormal(x, d);
      data.set([x, -d, h * patch(x, d), (0.0045 + fr() * 0.004) * fill, fr() * Math.PI * 2, 0.8 + fr() * 0.45, fr(), ground(x, d), sunOn(nr) * 1.6, shadowAt(x, d), 0, 0], n * 12);
      n++;
    };
    let guard = 0;
    // the shoulder, where the grass stands against the valley: as many blades across the screen near and far
    const shoulder = Math.round(total * 0.33);
    while (n < shoulder && guard++ < total * 30) {
      if (guard % 300 === 0) yield;
      const x = colX(s0 - 0.04 + fr() * (s1 - s0 + 0.08));
      const d0 = crestD(x);
      if (fr() > Math.min(1, d0 / 7)) continue;
      const d = d0 + 0.05 - Math.pow(fr(), 1.6) * 0.95;
      addBlade(x, d, (0.12 + Math.pow(fr(), 1.4) * 0.2) * tall);
    }
    // the slope, as evenly over the screen as can be: spread in depth so that each band of the screen gets
    // its share
    guard = 0;
    while (n < total && guard++ < total * 30) {
      if (guard % 300 === 0) yield;
      const d = 1.9 * Math.pow(26 / 1.9, fr());
      // the far slope is small on the screen and mostly hazed: it needs fewer blades than the near grass
      if (d > 11 && fr() < 0.45) continue;
      const x = 2 * TAN_Y * d * (s0 - 0.04 + fr() * (s1 - s0 + 0.08));
      if (d > crestD(x) - 0.2) continue;
      addBlade(x, d, (0.1 + Math.pow(fr(), 1.5) * 0.2) * tall);
    }
    yield;
    gl.bindBuffer(gl.ARRAY_BUFFER, blades.buf);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n * 12), gl.STATIC_DRAW);
    blades.count = n;
    if (dev) fieldInfo.blades = n;

    // flowers, in drifts of one colour with a few strays, and a few alone
    const want = Math.round((small ? 300 : 560) * gd);
    const fd = new Float32Array(want * 8);
    let m = 0;
    guard = 0;
    while (m < want && guard++ < 6000) {
      if (guard % 40 === 0) yield;
      const d = 2.0 * Math.pow(12 / 2.0, fr());
      const cx = 2 * TAN_Y * d * (s0 + fr() * (s1 - s0));
      if (d > crestD(cx) - 0.5) continue;
      const r = 0.2 + fr() * 0.6;
      const count = fr() < 0.2 ? 1 : 6 + Math.floor(fr() * 20);
      const tintBase = fr();
      for (let k = 0; k < count && m < want; k++) {
        const x = cx + (fr() + fr() + fr() - 1.5) * r;
        const dd = d + (fr() + fr() + fr() - 1.5) * r * 0.7;
        if (dd < 1.6 || dd > crestD(x) - 0.3 || !inView(x, dd)) continue;
        // most of a drift one colour (pinks, or now and then white), a few strays of any
        const tint = fr() < 0.8 ? (tintBase < 0.78 ? tintBase * 0.85 + fr() * 0.12 : 0.8 + fr() * 0.12) : fr();
        fd.set([x, -dd, 0.06 + fr() * 0.11, 0.02 + fr() * 0.016, fr() * 6.283, 0.9 + fr() * 0.3, tint, ground(x, dd)], m * 8);
        m++;
      }
    }
    yield;
    gl.bindBuffer(gl.ARRAY_BUFFER, blooms.buf);
    gl.bufferData(gl.ARRAY_BUFFER, fd.subarray(0, m * 8), gl.STATIC_DRAW);
    blooms.count = m;
    if (dev) fieldInfo.blooms = m;
    built = [s0, s1];
    // a few dozen of the nearer flowers, well inside the view, for the butterflies
    const seats: number[][] = [];
    for (let i = 0; i < m; i++) {
      const o = i * 8;
      const sx = sceneX(fd[o], -fd[o + 1]);
      if (-fd[o + 1] > 2.3 && -fd[o + 1] < 8.5 && sx > s0 + 0.06 && sx < s1 - 0.06) seats.push([fd[o], -fd[o + 1], fd[o + 2], fd[o + 5], fd[o + 4], fd[o + 7]]);
    }
    const stride = Math.max(1, Math.ceil(seats.length / 48));
    perches = seats.filter((_, i) => i % stride === 0);
    hatch();
  };
  // the field for the view as the engine will first draw it (its view from the same aspect)
  {
    const aspect = ctx.width / Math.max(1, ctx.height);
    const view = hillView(aspect);
    yield* buildField(view - aspect / 2, view + aspect / 2);
  }
  let refill: Generator<unknown, void, unknown> | null = null;

  // ---- petals blowing off the tree
  const PETALS = Math.max(8, Math.round((small ? 22 : 34) * dens));
  const BURST = 36;
  const petals: Petal[] = [];
  const petalData = new Float32Array((PETALS + BURST) * 8);
  const petalMesh = instanced(gl, QUAD, petalData, 2, true);
  const fromTree = (p: Petal, wait: number) => {
    const src = crownLeaves.length ? crownLeaves[Math.floor(rand() * crownLeaves.length)] : crownC;
    Object.assign(p, {
      x: src[0], y: src[1], z: src[2], vx: 0.1, vy: -0.05, vz: 0,
      a: rand() * 6.28, va: (rand() - 0.5) * 3, f: rand() * 6.28, vf: 1 + rand() * 3,
      size: 0.032 + rand() * 0.022, tint: rand(), life: 1, burst: false, wait,
    });
    return p;
  };
  for (let i = 0; i < PETALS; i++) petals.push(fromTree({} as Petal, rand() * 9));
  const burst = (p: Petal, at: { x: number; y: number; z: number }) => {
    const ang = rand() * Math.PI * 2;
    const sp = 0.4 + rand() * 0.9;
    Object.assign(p, {
      x: at.x + Math.cos(ang) * 0.05, y: at.y, z: at.z + Math.sin(ang) * 0.05,
      vx: Math.cos(ang) * sp, vy: 0.5 + rand() * 0.9, vz: Math.sin(ang) * sp * 0.5,
      a: rand() * 6.28, va: (rand() - 0.5) * 9, f: rand() * 6.28, vf: 3 + rand() * 5,
      size: 0.036 + rand() * 0.026, tint: rand() * 0.6, life: 1, burst: true, wait: 0,
    });
  };

  // ---- the butterflies: a few wandering over the flowers (two to four on a touch screen), each drifting
  // from flower to flower by a line that is never straight, settling a few seconds, and lifted gently into
  // the air when a stroke of the pointer passes near
  type Fly = {
    x: number; y: number; d: number; vx: number; vy: number; vd: number; yaw: number; pit: number; go: number; settle: number;
    /** 0 in the air, 1 coming in to land, 2 at rest */
    mode: number; t: number; age: number; wx: number; wy: number; wd: number; perch: number; held: number; seed: number; speed: number; rise: number;
  };
  // (a touch screen's best is 0.6 of the full geometry, a slow desktop's 0.5: the desktop still gets five)
  const nFly = dens >= 0.95 ? 7 : dens >= 0.7 ? 6 : dens > 0.55 ? 4 : dens >= 0.45 ? 5 : dens >= 0.4 ? 3 : 2;
  let flyOk = true;
  const flies: Fly[] = Array.from({ length: nFly }, () => ({
    x: 0, y: 0, d: 4, vx: 0, vy: 0, vd: 0, yaw: 0, pit: 0.2, go: 1, settle: 0, mode: 0, t: 0, age: 0, wx: 0, wy: 0, wd: 4, perch: -1, held: 0, seed: rand(), speed: 0.17 + 0.09 * rand(), rise: 0,
  }));
  const flyA = new Float32Array(FLIES * 4);
  const flyB = new Float32Array(FLIES * 4);
  const flyC = new Float32Array(FLIES * 4);
  const flyD = new Float32Array(FLIES * 4);
  const flyMesh = (() => {
    const v: number[] = [];
    for (const hind of [1, 0]) for (const side of [-1, 1]) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 0], [1, 1], [0, 1]]) v.push(a, b, side, hind);
    const each = new Float32Array(FLIES * 4);
    flies.forEach((b, i) => each.set([0.04 + 0.016 * rand(), b.seed, rand(), 0], i * 4));
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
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
    return vao;
  })();
  const SEAT = 0.028; // how far above a flower's middle a butterfly sits
  const seatY = (s: number[]) => s[5] + s[2] * 0.997 + SEAT;
  // where to next: a flower to land on, or somewhere in the air above one
  const choose = (b: Fly) => {
    b.age = 0;
    b.mode = 0;
    b.perch = -1;
    if (!perches.length) return;
    const i = Math.floor(rand() * perches.length);
    const s = perches[i];
    // not too far off in one go, when there is a choice
    if (Math.hypot(s[0] - b.x, s[1] - b.d) > 3.2 && rand() < 0.75) {
      const j = Math.floor(rand() * perches.length);
      if (Math.hypot(perches[j][0] - b.x, perches[j][1] - b.d) < Math.hypot(s[0] - b.x, s[1] - b.d)) return go(b, j);
    }
    go(b, i);
  };
  const go = (b: Fly, i: number) => {
    const s = perches[i];
    if (rand() < 0.5 && !flies.some((o) => o !== b && o.perch === i)) {
      b.perch = i;
      b.mode = 1;
      b.wx = s[0] + 0.1 * s[2] * Math.cos(s[4]);
      b.wd = s[1] - 0.1 * s[2] * Math.sin(s[4]);
      b.wy = seatY(s);
    } else {
      b.wx = s[0] + (rand() - 0.5) * 0.9;
      b.wd = Math.max(2, s[1] + (rand() - 0.5) * 0.9);
      b.wy = ground(b.wx, b.wd) + 0.3 + 0.42 * rand();
    }
  };
  hatch = () => {
    if (!perches.length) return;
    flies.forEach((b, i) => {
      const s = perches[Math.floor(rand() * perches.length)];
      b.x = s[0] + (rand() - 0.5) * 0.6;
      b.d = Math.max(2, s[1] + (rand() - 0.5) * 0.6);
      b.y = ground(b.x, b.d) + 0.2 + 0.3 * rand();
      b.vx = 0;
      b.vy = 0;
      b.vd = 0;
      b.settle = 0;
      b.go = 1;
      b.rise = 0;
      choose(b);
      // the first is found already at rest on a flower
      if (i === 0) {
        const k = perches.indexOf(s);
        b.perch = k;
        b.held = k;
        b.x = s[0];
        b.d = s[1];
        b.y = seatY(s);
        b.mode = 2;
        b.settle = 1;
        b.go = 0;
        b.t = 5 + 4 * rand();
      }
    });
  };
  hatch();
  const stepFlies = (ctx: FrameContext) => {
    const dt = ctx.dt;
    const t = ctx.time;
    const p = ctx.pointer;
    for (let i = 0; i < flies.length; i++) {
      const b = flies[i];
      // a stroke of the pointer passing close on the screen lifts it
      let stirred = false;
      if (p.here && p.push > 0.05) {
        const sx = sceneX(b.x - cam.x, b.d);
        const sy = sceneY(b.y - cam.y + CAM_Y, b.d);
        stirred = Math.hypot(sx - p.x, sy - p.y) < 0.085;
      }
      if (stirred && b.rise < 0.5) {
        b.rise = 1;
        b.mode = 0;
        b.perch = -1;
        b.age = 0;
        b.wx = b.x + (rand() - 0.5) * 0.5;
        b.wd = Math.max(2, b.d + (rand() - 0.5) * 0.4);
        b.wy = Math.min(ground(b.wx, b.wd) + 1.1, Math.max(b.y, ground(b.wx, b.wd) + 0.15) + 0.4 + 0.25 * rand());
      }
      b.rise = Math.max(0, b.rise - dt * 0.5);
      let yawT = b.yaw;
      let pitT = 0.25;
      if (b.mode === 2) {
        const at = perches[b.perch];
        b.t -= dt;
        b.settle = Math.min(1, b.settle + dt * 1.3);
        b.go = Math.max(0, b.go - dt * 2);
        b.vx = 0;
        b.vy = 0;
        b.vd = 0;
        yawT = b.seed * 12.566;
        if (b.t <= 0 || !at) {
          choose(b);
          b.vy = 0.05;
        }
      } else {
        b.age += dt;
        b.settle = Math.max(0, b.settle - dt * 1.1);
        b.go = Math.min(1, b.go + dt * 2.5);
        const dx = b.wx - b.x;
        const dy = b.wy - b.y;
        const dd = b.wd - b.d;
        const dist = Math.hypot(dx, dy, dd) + 1e-5;
        if (b.mode === 1 && dist < 0.02 && b.settle <= 0) {
          // (the flower it rides is only changed once it has quite left the last one)
          b.held = b.perch;
          b.mode = 2;
          b.t = 3.5 + 4.5 * rand();
        } else if ((b.mode === 0 && dist < 0.12) || b.age > 20) choose(b);
        // toward where it is going, by a wandering line that straightens as it arrives, slowing to land
        const sp = b.speed * (b.mode === 1 ? Math.min(1, Math.max(0.25, dist / 0.35)) : 1) * (1 + 0.7 * b.rise);
        const wob = Math.min(1, dist / 0.5) * (0.8 * Math.sin(t * 0.83 + b.seed * 10) + 0.5 * Math.sin(t * 1.9 + b.seed * 23));
        const cw = Math.cos(wob);
        const sw = Math.sin(wob);
        const wantX = ((dx * cw - dd * sw) / dist) * sp;
        const wantD = ((dx * sw + dd * cw) / dist) * sp;
        const wantY = (dy / dist) * sp + Math.min(1, dist / 0.5) * 0.05 * Math.sin(t * 1.3 + b.seed * 31);
        const k = 1 - Math.exp(-dt * 1.8);
        b.vx += (wantX - b.vx) * k;
        b.vy += (wantY - b.vy) * k;
        b.vd += (wantD - b.vd) * k;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.d += b.vd * dt;
        if (b.mode === 0) b.y = Math.max(b.y, ground(b.x, b.d) + 0.14);
        if (Math.abs(b.vx) + Math.abs(b.vd) > 0.01) yawT = Math.atan2(-b.vd, b.vx);
        pitT = 0.22 + Math.min(0.35, Math.max(-0.25, b.vy * 1.6));
      }
      let turn = yawT - b.yaw;
      turn -= Math.round(turn / 6.2832) * 6.2832;
      b.yaw += turn * (1 - Math.exp(-dt * 2.6));
      b.pit += (pitT - b.pit) * (1 - Math.exp(-dt * 3));
      const o = i * 4;
      flyA.set([b.x, b.y, -b.d, b.settle], o);
      flyB.set([b.yaw, b.pit, b.go, 0], o);
      const at = perches[b.held];
      if (at) {
        flyC.set([at[0], -at[1], at[2], at[3]], o);
        flyD.set([at[4], at[5], SEAT, 0], o);
      }
    }
  };

  // ---- the pointer: its strokes over the grass, and its touch on the tree
  const trailP = new Float32Array(TRAIL * 4);
  const trailV = new Float32Array(TRAIL * 4);
  const trailBox = new Float32Array(4);
  let trailNext = 1;
  const last = { x: 0, z: 0, t: 0, ok: false, sx: 0, sy: 0, dx: 0, dy: 0 };
  const gustO = new Float32Array([0, 0, 0, 9]);
  const gustP = new Float32Array([1, 0, 0, 0]);
  let gust = 0;
  const cam = { x: 0, y: CAM_Y };
  const hit = { x: 0, y: 0, z: 0, d: 0 };
  // where a point on the screen looks out to: the ground it meets (true), or nothing below the sky (false)
  const ray = (sx: number, sy: number) => {
    const kx = 2 * TAN_Y * sx;
    const ky = 2 * TAN_Y * (sy - HOR);
    let prev = 1;
    for (let d = 1; d < 40; d += 0.25) {
      if (cam.y + ky * d < ground(cam.x + kx * d, d)) {
        let a = prev;
        let b = d;
        for (let k = 0; k < 6; k++) {
          const m = (a + b) / 2;
          if (cam.y + ky * m < ground(cam.x + kx * m, m)) b = m;
          else a = m;
        }
        hit.x = cam.x + kx * b;
        hit.y = cam.y + ky * b;
        hit.z = -b;
        hit.d = b;
        return true;
      }
      prev = d;
    }
    return false;
  };
  // the crown on the screen, roughly, as an ellipse
  const crownS = { x: sceneX(crownC[0], TREE.d), y: sceneY(crownC[1], TREE.d), rx: crownR[0] / (TREE.d * 2 * TAN_Y), ry: crownR[1] / (TREE.d * 2 * TAN_Y) };
  const inCrown = (sx: number, sy: number, k: number) => ((sx - crownS.x) / crownS.rx) ** 2 + ((sy - crownS.y) / crownS.ry) ** 2 < k;
  const emit = (x: number, z: number, r: number, vx: number, vz: number, strength: number) => {
    trailP[trailNext * 4] = x;
    trailP[trailNext * 4 + 1] = z;
    trailP[trailNext * 4 + 2] = r;
    trailP[trailNext * 4 + 3] = 0;
    trailV[trailNext * 4] = vx;
    trailV[trailNext * 4 + 1] = vz;
    trailV[trailNext * 4 + 2] = strength;
    trailNext = trailNext >= TRAIL - 1 ? 1 : trailNext + 1;
  };
  const touchTree = (sx: number, sy: number, dx: number, dy: number, strength: number) => {
    const d = TREE.d;
    gustO[0] = cam.x + 2 * TAN_Y * sx * d;
    gustO[1] = cam.y + 2 * TAN_Y * (sy - HOR) * d;
    gustO[2] = -d;
    gustO[3] = 0;
    const l = Math.hypot(dx, dy) || 1;
    gustP[0] = dx / l;
    gustP[1] = dy / l;
    gustP[2] = Math.min(1, strength);
  };

  const press = (sx: number, sy: number) => {
    const onTree = inCrown(sx, sy, 1.15);
    const onGround = ray(sx, sy);
    if (onTree) touchTree(sx, sy, 0.3, 0.6, 1);
    if (onGround) emit(hit.x, hit.z, 0.08 * hit.d + 0.2, 0, 0, 1.7);
    // a handful of petals thrown into the wind from where it was pressed
    const at = onTree || !onGround
      ? { x: cam.x + 2 * TAN_Y * sx * TREE.d, y: cam.y + 2 * TAN_Y * (sy - HOR) * TREE.d, z: -TREE.d }
      : { x: hit.x, y: hit.y + 0.2, z: hit.z };
    let made = 0;
    for (const p of petals) {
      if (made >= 12) break;
      if (p.burst && p.life <= 0) {
        burst(p, at);
        made++;
      }
    }
    while (made < 12 && petals.length < PETALS + BURST) {
      const p = {} as Petal;
      petals.push(p);
      burst(p, at);
      made++;
    }
  };

  // ---- the camera: level, with lens shifts so it matches the painted horizon and the view's slide
  const vp = new Float32Array(16);
  const setCamera = (ctx: FrameContext) => {
    const aspect = ctx.width / Math.max(1, ctx.height);
    cam.x = ctx.look.x * 0.5;
    cam.y = CAM_Y + ctx.look.y * 0.12;
    const f = 1 / TAN_Y;
    const near = 0.1;
    const far = 140;
    vp.fill(0);
    vp[0] = f / aspect;
    vp[5] = f;
    vp[8] = (2 * ctx.view) / aspect;
    vp[9] = SHIFT_Y;
    vp[10] = (far + near) / (near - far);
    vp[11] = -1;
    vp[12] = (f / aspect) * -cam.x;
    vp[13] = f * -cam.y;
    vp[14] = (2 * far * near) / (near - far);
  };

  const sunCol = new Float32Array([1, 0.97, 0.9]);
  const sunDir = new Float32Array(SUN3);
  const shared = (p: Prog, ctx: FrameContext) => {
    gl.useProgram(p.prog);
    gl.uniformMatrix4fv(p.u("uVP"), false, vp);
    gl.uniform3f(p.u("uCam"), cam.x, cam.y, 0);
    gl.uniform1f(p.u("uTime"), ctx.time);
    gl.uniform1i(p.u("uNz"), 1);
    gl.uniform3fv(p.u("uSun"), sunDir);
    gl.uniform3fv(p.u("uSunCol"), sunCol);
    gl.uniform3f(p.u("uSky"), 0.56, 0.66, 0.82);
    gl.uniform3f(p.u("uHaze"), 0.78, 0.87, 0.93);
    gl.uniform3fv(p.u("uMul"), ctx.grade.mul);
    gl.uniform3fv(p.u("uAdd"), ctx.grade.add);
    gl.uniform2f(p.u("uRes"), ctx.width, ctx.height);
    gl.uniform2f(p.u("uWind"), WIND[0], WIND[1]);
    gl.uniform1f(p.u("uGust"), gust);
    gl.uniform4fv(p.u("uTrailP"), trailP);
    gl.uniform4fv(p.u("uTrailV"), trailV);
    gl.uniform4fv(p.u("uTrailBox"), trailBox);
    gl.uniform4fv(p.u("uGustO"), gustO);
    gl.uniform4fv(p.u("uGustP"), gustP);
    gl.uniform1f(p.u("uDusk"), sstep(0.55, 1, ctx.scroll));
  };

  // every frame, before the backdrop: the camera, the light, the pointer
  const frame = (ctx: FrameContext) => {
    setCamera(ctx);
    const dt = ctx.dt;
    // the sun sinks toward the left as the day goes on, and warms
    const sc = ctx.scroll;
    const sx = SUN3[0] * 1.05;
    const sy = 0.62 - 0.42 * sc;
    const sz = SUN3[2] * (1 - sc * 0.5);
    const sl = Math.hypot(sx, sy, sz);
    sunDir[0] = sx / sl;
    sunDir[1] = sy / sl;
    sunDir[2] = sz / sl;
    sunCol[1] = 0.97 - 0.12 * sc;
    sunCol[2] = 0.9 - 0.22 * sc;

    for (let i = 1; i < TRAIL; i++) {
      trailP[i * 4 + 3] += dt;
      if (trailP[i * 4 + 3] > 3.2) trailV[i * 4 + 2] = 0;
    }
    gustO[3] += dt;
    if (gustO[3] > 4) gustP[2] = 0;
    const p = ctx.pointer;
    if (p.here) {
      last.dx = p.x - last.sx;
      last.dy = p.y - last.sy;
      last.sx = p.x;
      last.sy = p.y;
      if (ray(p.x, p.y)) {
        const r = 0.07 * hit.d + 0.08;
        const moved = Math.hypot(hit.x - last.x, hit.z - last.z);
        if (!last.ok || moved > r * 0.32 || ctx.time - last.t > 0.07) {
          if (last.ok && moved > 1e-4 && p.push > 0.04) {
            const k = Math.min(1.4, p.push * 1.8);
            emit(hit.x, hit.z, r * 1.15, ((hit.x - last.x) / moved) * k, ((hit.z - last.z) / moved) * k, 1);
          }
          last.x = hit.x;
          last.z = hit.z;
          last.t = ctx.time;
          last.ok = true;
        }
        trailP[0] = hit.x;
        trailP[1] = hit.z;
        trailP[2] = r * 0.8;
        trailP[3] = 0;
        trailV[0] = 0;
        trailV[1] = 0;
        trailV[2] = 0.28;
      } else {
        trailV[2] = 0;
        last.ok = false;
      }
      // running the pointer through the crown sends a gust through the leaves
      if (inCrown(p.x, p.y, 1.1) && p.push > 0.06 && (gustO[3] > 0.45 || gustP[2] < p.push)) touchTree(p.x, p.y, last.dx, last.dy, 0.35 + p.push * 0.9);
    } else {
      trailV[2] = 0;
      last.ok = false;
      last.dx = 0;
      last.dy = 0;
    }
    trailBox[0] = 1e9;
    trailBox[1] = 1e9;
    trailBox[2] = -1e9;
    trailBox[3] = -1e9;
    for (let i = 0; i < TRAIL; i++) {
      if (trailV[i * 4 + 2] <= 0.001) continue;
      const reach = trailP[i * 4 + 2] * 2.6;
      trailBox[0] = Math.min(trailBox[0], trailP[i * 4] - reach);
      trailBox[1] = Math.min(trailBox[1], trailP[i * 4 + 1] - reach);
      trailBox[2] = Math.max(trailBox[2], trailP[i * 4] + reach);
      trailBox[3] = Math.max(trailBox[3], trailP[i * 4 + 1] + reach);
    }
    gust += (Math.min(1, p.here ? p.push : 0) - gust) * (1 - Math.exp(-dt * 1.5));
  };

  // the petals: carried by the breeze, pushed by the pointer, settling on the grass
  const movePetals = (ctx: FrameContext) => {
    const dt = ctx.dt;
    const t = ctx.time;
    const wind = 0.3 + gust * 0.8;
    const p0 = ctx.pointer;
    let n = 0;
    for (const p of petals) {
      if (p.burst && p.life <= 0) continue;
      if (!p.burst && p.wait > 0) {
        p.wait -= dt;
        continue;
      }
      const turb = Math.sin(t * 0.9 + p.f) * 0.2;
      const k = p.burst ? 1.5 : 1.0;
      p.vx += (WIND[0] * wind + turb * 0.3 - p.vx) * k * dt;
      p.vz += (WIND[1] * wind * 0.5 - p.vz) * dt;
      p.vy += (Math.sin(t * 1.3 + p.a) * 0.1 - 0.12 - p.vy) * k * dt - (p.burst ? 0.4 * dt : 0);
      const d = -p.z;
      if (p0.here && p0.push > 0.05 && d > 0.3) {
        // the pointer pushes petals it passes, outward and along its stroke
        const sx = sceneX(p.x - cam.x, d);
        const sy = sceneY(p.y - cam.y + CAM_Y, d);
        const dd = Math.hypot(sx - p0.x, sy - p0.y);
        if (dd < 0.14) {
          const w = 2 * TAN_Y * d;
          const f = (1 - dd / 0.14) * p0.push * 3 * dt * w;
          p.vx += ((sx - p0.x) / (dd + 0.01)) * f + last.dx * 30 * f;
          p.vy += ((sy - p0.y) / (dd + 0.01)) * f + last.dy * 30 * f;
          p.va += f * 6;
        }
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.a += p.va * dt;
      p.f += p.vf * dt;
      p.va *= Math.exp(-dt * 0.6);
      const floor = ground(p.x, -p.z);
      let alpha = 1;
      if (p.burst) {
        p.life -= dt / 6;
        if (p.y < floor + 0.02) p.life = Math.min(p.life, 0.1);
        alpha = Math.min(1, p.life * 4);
      } else {
        if (p.y < floor + 0.02 || d < 0.5 || sceneX(p.x, d) > 1.6 || sceneY(p.y, d) < -0.1) {
          fromTree(p, 0.5 + rand() * 4);
          continue;
        }
        alpha = Math.min(1, (p.y - floor) * 4);
      }
      const o = n * 8;
      petalData[o] = p.x;
      petalData[o + 1] = p.y;
      petalData[o + 2] = p.z;
      petalData[o + 3] = p.size;
      petalData[o + 4] = p.a;
      petalData[o + 5] = p.f;
      petalData[o + 6] = p.tint;
      petalData[o + 7] = Math.max(0, alpha);
      n++;
    }
    return n;
  };

  const draw = (ctx: FrameContext) => {
    const aspect = ctx.width / Math.max(1, ctx.height);
    const s0 = ctx.view - aspect / 2;
    const s1 = ctx.view + aspect / 2;
    // a resize that shows more than was built: the field is rebuilt over a few frames, the old one drawn meanwhile
    if (!refill && (s0 < built[0] - 0.01 || s1 > built[1] + 0.01)) refill = buildField(s0, s1);
    if (refill) {
      const end = performance.now() + 4;
      while (refill && performance.now() < end) if (refill.next().done) refill = null;
    }
    const n = movePetals(ctx);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, nzTex);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND);

    shared(groundP, ctx);
    gl.uniform4f(groundP.u("uShadow"), SHADOW[0], -SHADOW[1], SHADOW[2], SHADOW[3]);
    gl.bindVertexArray(groundVao);
    gl.drawElements(gl.TRIANGLES, groundCount, gl.UNSIGNED_SHORT, 0);

    shared(woodP, ctx);
    gl.bindVertexArray(wood.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, wood.verts, wood.count);

    shared(leafP, ctx);
    gl.bindVertexArray(leaves.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, leaves.count);

    shared(bladeP, ctx);
    gl.bindVertexArray(blades.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, blades.verts, blades.count);

    if (blooms.count > 0) {
      shared(bloomP, ctx);
      gl.bindVertexArray(blooms.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, blooms.count);
    }

    if (flyOk && perches.length) {
      stepFlies(ctx);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      shared(flyP, ctx);
      gl.uniform4fv(flyP.u("uFlyA"), flyA);
      gl.uniform4fv(flyP.u("uFlyB"), flyB);
      gl.uniform4fv(flyP.u("uFlyC"), flyC);
      gl.uniform4fv(flyP.u("uFlyD"), flyD);
      gl.bindVertexArray(flyMesh);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 24, flies.length);
    }

    if (n > 0) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      shared(petalP, ctx);
      gl.bindVertexArray(petalMesh.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, petalMesh.buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, petalData, 0, n * 8);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    }

    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  };

  // the programs, compiled meanwhile: wait until they are ready, and only then read whether they linked
  for (const [name, l] of links) {
    yield* l.wait();
    if (!l.ok()) {
      console.warn(`[hill ${name}]`, l.log());
      // the hill stands without its butterflies
      if (name === "butterflies") {
        flyOk = false;
        continue;
      }
      return null;
    }
  }
  if (dev) {
    (globalThis as unknown as Record<string, unknown>).__hill = () => ({ state: "ready", density: dens, ...fieldInfo, leaves: leaves.count, wood: wood.count, petals: petals.length, flies: flyOk ? flies.length : 0, perches: perches.length });
  }
  return { frame, draw, press };
}

// ---------------------------------------------------------------- the stage

/** the scene's recipe, for the engine */
export function hillStage(): StageConfig {
  const stepBirds = makeBirds(0.62, 0.88, 0.008, 11);
  let hill: Hill | null = null;

  return {
    name: "hill",
    frag: FRAG,
    grades: GRADES,
    parallax: 0.12,
    maxScale: 1.2,
    viewShift: hillView,
    // built in slices, a few milliseconds a frame; drawing starts once it is done
    onInit: function* (ctx) {
      if (ctx.gl2) hill = yield* makeHill(ctx.gl2, ctx);
    },
    onFrame: (ctx) => {
      stepBirds(ctx);
      if (hill) hill.frame(ctx);
      ctx.each((u) => {
        ctx.gl.uniform2fv(u("uCrest"), CREST);
        ctx.gl.uniform1f(u("uGeo"), hill ? 1 : 0);
      });
    },
    onDraw: (ctx) => hill?.draw(ctx),
    onDown: (x, y) => hill?.press(x, y),
  };
}
