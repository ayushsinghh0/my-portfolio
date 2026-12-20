"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";
import { Starfield } from "@/components/starfield";
import { useMounted } from "@/components/ui/use-mounted";
import { startStage, makeBirds, BIRDS_GLSL, CLOUD_GLSL, type Grade } from "@/lib/stage-engine";

/*
  The AyushGPT page in light mode: a mountain pavilion at sunset. On the left a dark cliff carries a
  pavilion with sweeping eaves and a long stair down through red maples; to the right the sun sinks
  over far ranges and a sea of cloud fills the valleys below. Great clouds burn gold where they face the
  sun. The pointer stirs the sea of cloud and curls the clouds above; scrolling lets the sun go down and
  the lanterns come on. Everything is drawn here, by code.
*/

export function PeakBackdrop() {
  const mounted = useMounted();
  const { resolvedTheme } = useTheme();
  if (mounted && resolvedTheme === "light") return <PeakStage />;
  return <Starfield />;
}

const FRAG = /* glsl */ `
${BIRDS_GLSL}
${CLOUD_GLSL}

const vec2 SUN = vec2(0.46, 0.47);
const float SEA = 0.36;            // the top of the sea of cloud

// ---------------------------------------------------------------- sky and clouds

vec3 sky(vec2 s){
  float h = clamp((s.y - SEA) / (1.0 - SEA), 0.0, 1.0);
  float sd = length((s - SUN) * vec2(0.75, 1.2));
  vec3 c = mix(vec3(1.0, 0.66, 0.38), vec3(0.86, 0.46, 0.46), smoothstep(0.05, 0.4, h));
  c = mix(c, vec3(0.3, 0.3, 0.52), smoothstep(0.35, 0.9, h));
  c = mix(c, vec3(0.17, 0.2, 0.4), smoothstep(0.75, 1.0, h) * smoothstep(-0.9, 0.2, -s.x + 0.4));
  c = mix(c, vec3(1.0, 0.86, 0.6), exp(-sd * 5.0) * 0.85);
  float disc = length(s - SUN);
  c = mix(c, vec3(1.0, 0.96, 0.84), smoothstep(0.03, 0.026, disc));
  c += vec3(1.0, 0.75, 0.45) * exp(-disc * 22.0) * 0.45;
  return c;
}

float cloudEnv(vec2 p){
  float f = -1.0;
  f = max(f, 1.0 - length((p - vec2(0.42, 0.92)) / vec2(0.55, 0.14)));
  f = max(f, 1.0 - length((p - vec2(-0.2, 0.98)) / vec2(0.4, 0.09)));
  f = max(f, 1.0 - length((p - vec2(0.85, 0.78)) / vec2(0.28, 0.08)));
  f = max(f, 1.0 - length((p - vec2(0.52, 0.66)) / vec2(0.42, 0.035)));
  f = max(f, 1.0 - length((p - vec2(0.16, 0.72)) / vec2(0.28, 0.04)));
  f = max(f, 1.0 - length((p - vec2(0.7, 0.58)) / vec2(0.26, 0.025)));
  f = max(f, 1.0 - length((p - vec2(-0.1, 0.8)) / vec2(0.2, 0.05)));
  return f;
}
float cloudD(vec2 q){
  vec2 w = vec2(mod(q.x + 1.3, 2.8) - 1.3, q.y);
  return cloudEnv(w) * 0.8 + (fbm3(q * 3.0) - 0.5) * 0.36 + (billow(q * vec2(9.0, 12.0)) - 0.42) * 0.36;
}
// clouds lit from behind and below by the low sun: navy in their own shadow, ember where they face it,
// their thin edges burning gold near the sun; they curl where the pointer passes
vec3 clouds(vec2 s, vec3 c){
  vec2 away = s - uPointer.xy;
  vec2 q = s + vec2(-away.y, away.x) * uPointer.z * 0.8 * exp(-dot(away, away) * 40.0);
  q.x -= uTime * 0.004;
  float D = cloudD(q);
  if (D < -0.02) return c;
  vec2 toSun = normalize(SUN - q) * 0.01;
  float lit = clamp((D - cloudD(q + toSun)) * 12.0 + 0.45, 0.0, 1.0);
  float near = exp(-length((q - SUN) * vec2(0.8, 1.2)) * 2.0);
  float rim = 1.0 - smoothstep(0.0, 0.16, D);
  vec3 shade = mix(vec3(0.42, 0.3, 0.44), vec3(0.2, 0.2, 0.36), smoothstep(0.6, 0.95, q.y));
  vec3 litC = mix(vec3(0.95, 0.42, 0.32), vec3(1.0, 0.66, 0.36), near);
  vec3 cc = mix(shade, litC, clamp(lit * (0.45 + 0.55 * near), 0.0, 1.0));
  cc = mix(cc, vec3(1.0, 0.88, 0.58), clamp(rim * lit * (0.3 + 0.9 * near), 0.0, 1.0));
  return mix(c, cc, smoothstep(0.0, 0.09, D));
}

// ---------------------------------------------------------------- far ranges and the sea of cloud

float rangeTop(float x, float base, float amp, float seed){
  return base + amp * fbm3(vec2(x * 3.0 + seed, seed)) + amp * 0.3 * (nz(vec2(x * 16.0, seed)) - 0.5);
}

vec3 ranges(vec2 s, vec3 c){
  vec2 sF = s + uLook * vec2(0.004, 0.001);
  float t1 = rangeTop(sF.x, SEA + 0.02, 0.09, 3.0);
  if (sF.y < t1) {
    float sl = rangeTop(sF.x + 0.02, SEA + 0.02, 0.09, 3.0) - rangeTop(sF.x - 0.02, SEA + 0.02, 0.09, 3.0);
    float face = smoothstep(-0.01, 0.03, sl * clamp((sF.x - SUN.x) * 12.0, -1.0, 1.0));
    vec3 m = mix(vec3(0.42, 0.36, 0.56), vec3(0.86, 0.56, 0.54), face * 0.5);
    c = mix(m, vec3(1.0, 0.72, 0.56), 0.35 + fall(0.0, 0.06, sF.y - SEA) * 0.3);
    c += vec3(1.0, 0.7, 0.45) * fall(0.0, 0.003, t1 - sF.y) * exp(-abs(sF.x - SUN.x) * 3.0) * 0.5;
  }
  float t2 = rangeTop(sF.x, SEA - 0.01, 0.06, 9.0);
  if (sF.y < t2) c = mix(vec3(0.32, 0.28, 0.48), vec3(1.0, 0.7, 0.55), 0.3 + fall(0.0, 0.05, sF.y - SEA + 0.02) * 0.3);
  return c;
}

float seaD(vec2 q){
  return (SEA + 0.02 - q.y) * 5.0 + (fbm3(q * vec2(2.2, 5.0)) - 0.5) * 0.7 + (billow(q * vec2(8.0, 16.0)) - 0.42) * 0.5;
}
// the sea of cloud filling the valleys: rose and gold on the tops that face the sun, blue in the troughs;
// the pointer stirs it
vec3 sea(vec2 s, vec3 c){
  if (s.y > SEA + 0.1) return c;
  vec2 away = s - uPointer.xy;
  vec2 q = s + vec2(-away.y, away.x) * uPointer.z * 1.0 * exp(-dot(away, away) * 30.0) + away * uPointer.w * uPointer.z * 0.08 * exp(-dot(away, away) * 30.0);
  q.x -= uTime * 0.006;
  float D = seaD(q);
  if (D < -0.05) return c;
  vec2 toSun = normalize(SUN - q) * 0.012;
  float lit = clamp((D - seaD(q + toSun)) * 6.0 + 0.45, 0.0, 1.0);
  float near = exp(-abs(q.x - SUN.x) * 2.4) * fall(0.0, 0.25, SEA - q.y + 0.05);
  vec3 low = mix(vec3(0.44, 0.38, 0.6), vec3(0.3, 0.28, 0.5), smoothstep(0.2, 0.0, q.y));
  vec3 cc = mix(low, vec3(0.98, 0.66, 0.6), lit * (0.45 + 0.4 * near));
  cc = mix(cc, vec3(1.0, 0.86, 0.66), lit * near * 0.6);
  // the sun's path across the cloud tops
  cc += vec3(1.0, 0.7, 0.4) * near * 0.2;
  return mix(c, cc, smoothstep(0.0, 0.18, D));
}

// ---------------------------------------------------------------- the cliff, the pavilion and the stair

float stairCentre(float y){ return -0.47 + (0.46 - y) * 0.62; }

float cliffTop(float x){
  return 0.44 - max(0.0, x + 0.4) * 0.5 + (fbm3(vec2(x * 8.0, 2.0)) - 0.5) * 0.06 + (nz(vec2(x * 34.0, 5.0)) - 0.5) * 0.014 - max(0.0, -0.92 - x) * 2.0;
}

vec3 cliff(vec2 s, vec3 c, float lamp){
  vec3 ink = vec3(0.09, 0.08, 0.17);
  float ct = cliffTop(s.x);
  // the rock, its face to the sun catching a little warm light
  if (s.y < ct) {
    // ledges and buttresses: the faces turned to the sun warm, the rest in shadow
    vec2 rq = s * vec2(6.0, 11.0);
    float h = fbm4(rq), hx = fbm4(rq + vec2(0.03, 0.0)), hy = fbm4(rq + vec2(0.0, 0.05));
    vec3 n = normalize(vec3(-(hx - h) * 9.0, -(hy - h) * 6.0, 1.0));
    float l = clamp(dot(n, normalize(vec3(0.8, 0.35, 0.5))), 0.0, 1.0);
    vec3 r = mix(ink, vec3(0.32, 0.21, 0.3), smoothstep(0.4, 0.9, l));
    r += vec3(1.0, 0.5, 0.32) * smoothstep(0.8, 0.98, l) * 0.16;
    r += vec3(0.95, 0.48, 0.32) * fall(0.0, 0.014, ct - s.y) * 0.35;
    c = r;
  }
  // the stair: treads catching the light, two railings with their posts
  float sc = stairCentre(s.y);
  float hw = 0.05 + (0.46 - s.y) * 0.08;
  if (s.y < 0.47 && s.y > -0.05 && abs(s.x - sc) < hw) {
    float step = fract(s.y * 70.0 + s.x * 0.0);
    vec3 st = mix(vec3(0.16, 0.13, 0.24), vec3(0.42, 0.3, 0.38), smoothstep(0.7, 0.95, step));
    st += vec3(1.0, 0.6, 0.4) * smoothstep(0.85, 1.0, step) * 0.15 * smoothstep(-hw, hw, s.x - sc);
    c = st;
  }
  for (int side = 0; side < 2; side++) {
    float sx = sc + (side == 0 ? -hw : hw);
    float rail = abs(s.x - sx);
    if (s.y < 0.5 && s.y > -0.05) {
      // the rail runs parallel to the stair, a little above the treads
      float top = smoothstep(0.004, 0.002, rail) ;
      c = mix(c, vec3(0.32, 0.08, 0.08), top);
      float post = smoothstep(0.003, 0.0015, abs(fract(s.y * 18.0) - 0.5) * 0.055) * smoothstep(0.012, 0.0, rail) * 0.0;
      c = mix(c, ink, post);
    }
  }
  // the platform the pavilion stands on
  if (s.y < 0.47 && s.y > 0.43 && s.x > -0.86 && s.x < -0.4) c = mix(vec3(0.2, 0.15, 0.24), vec3(0.4, 0.28, 0.32), smoothstep(0.43, 0.47, s.y));
  // pillars, red under the eaves, with lanterns between them
  for (int i = 0; i < 4; i++) {
    float px = -0.8 + float(i) * 0.12;
    if (abs(s.x - px) < 0.009 && s.y > 0.47 && s.y < 0.66) {
      float lit = smoothstep(-0.009, 0.009, s.x - px);
      c = mix(vec3(0.24, 0.05, 0.06), vec3(0.62, 0.16, 0.1), lit);
    }
    if (i < 3) {
      vec2 lp = vec2(px + 0.06, 0.61);
      float l = length((s - lp) * vec2(1.0, 0.7));
      c = mix(c, vec3(1.0, 0.72, 0.36) * (0.7 + 0.6 * lamp), smoothstep(0.012, 0.009, l));
      c += vec3(1.0, 0.6, 0.3) * exp(-l * 60.0) * (0.15 + 0.6 * lamp);
    }
  }
  // the railing round the platform
  if (s.y > 0.47 && s.y < 0.5 && s.x > -0.86 && s.x < -0.4) {
    float bal = smoothstep(0.35, 0.5, abs(fract(s.x * 90.0) - 0.5));
    if (s.y > 0.494) bal = 1.0;
    c = mix(c, vec3(0.3, 0.07, 0.07), bal * 0.9);
  }
  // the roof: a deep hip roof with eaves sweeping up at the corners, its tiles lit on the sunward side
  float rx = (s.x + 0.62) / 0.32;
  float ax = abs(rx);
  float eave = 0.655 + 0.045 * pow(ax, 6.0);
  float ridge = max(0.655 + 0.175 * pow(1.0 - max(ax - 0.12, 0.0) / 0.88, 1.9), eave + 0.014);
  if (ax < 1.0 && s.y > eave && s.y < max(ridge, eave + 0.02)) {
    float u = (s.y - eave) / max(ridge - eave, 0.01);
    vec3 rf = mix(vec3(0.1, 0.09, 0.17), vec3(0.24, 0.2, 0.3), u);
    rf *= 0.85 + 0.15 * smoothstep(0.3, 0.5, abs(fract(s.x * 160.0) - 0.5));
    rf += vec3(1.0, 0.55, 0.35) * smoothstep(-0.2, 1.0, rx) * 0.18 * (1.0 - u);
    rf = mix(rf, vec3(0.55, 0.14, 0.1), fall(0.0, 0.008, s.y - eave) * 0.8);
    c = rf;
  }
  // the finial
  if (abs(s.x + 0.62) < 0.004 && s.y > 0.83 && s.y < 0.87) c = ink;
  return c;
}

// red maples: billowing crowns of small leaves, dark inside, ember where the sun reaches them
vec3 maple(vec2 s, vec3 c, vec2 at, vec2 size, float seed){
  vec2 p = (s - at) / size;
  float env = 1.0 - length(p * vec2(1.0, 1.3));
  if (env < -0.6) return c;
  float near = exp(-length(s - uPointer.xy) * 9.0) * uPointer.z;
  vec2 q = s + vec2(sin(uTime * 1.1 + s.y * 20.0), cos(uTime * 0.9 + s.x * 17.0)) * (0.0012 + 0.008 * uPointer.w * near);
  float D = env * 0.8 + (fbm3(q * 18.0 + seed) - 0.5) * 0.4 + (billow(q * 40.0 + seed) - 0.42) * 0.4;
  if (D < -0.05) return c;
  vec2 toSun = normalize(SUN - q) * 0.008;
  vec2 pS = (q + toSun - at) / size;
  float D2 = (1.0 - length(pS * vec2(1.0, 1.3))) * 0.8 + (fbm3((q + toSun) * 18.0 + seed) - 0.5) * 0.4 + (billow((q + toSun) * 40.0 + seed) - 0.42) * 0.4;
  float lit = clamp((D - D2) * 7.0 + 0.4, 0.0, 1.0);
  float dots = nz(ROT * q * 600.0);
  float tone = lit * 0.7 + (dots - 0.5) * 0.5;
  vec3 m = mix(vec3(0.16, 0.03, 0.06), vec3(0.6, 0.08, 0.08), smoothstep(0.1, 0.5, tone));
  m = mix(m, vec3(1.0, 0.42, 0.22), smoothstep(0.55, 0.95, tone));
  return mix(c, m, smoothstep(0.0, 0.14, D + (dots - 0.5) * 0.25));
}

void main(){
  vec2 s = sceneCoord();
  float lamp = smoothstep(0.4, 1.0, uScroll);
  vec2 sF = s + uLook * vec2(0.003, 0.001);
  vec3 c = sky(sF);
  c = clouds(sF, c);
  c = drawBirds(sF, c, vec3(0.2, 0.12, 0.2), 0.8);
  c = ranges(s, c);
  vec2 sM = s + uLook * vec2(0.008, 0.002);
  c = sea(sM, c);
  vec2 sN = s + uLook * vec2(0.016, 0.004);
  c = maple(sN, c, vec2(-0.95, 0.72), vec2(0.18, 0.2), 7.0);
  c = cliff(sN, c, lamp);
  c = maple(sN, c, vec2(-0.3, 0.36), vec2(0.08, 0.06), 11.0);
  c = maple(sN, c, vec2(-0.72, 0.36), vec2(0.13, 0.09), 13.0);
  c = maple(sN, c, vec2(0.75, 0.02), vec2(0.2, 0.12), 17.0);
  c += vec3(1.0, 0.6, 0.3) * uWarm * 0.1 * exp(-length(s - SUN) * 2.2);
  gl_FragColor = vec4(finish(c), 1.0);
}
`;

// sunset, deeper ember, dusk with the lanterns lit
const GRADES: Grade[] = [
  { mul: [1, 1, 1], add: [0, 0, 0], warm: 0 },
  { mul: [1.04, 0.9, 0.8], add: [0.02, 0.0, -0.01], warm: 1 },
  { mul: [0.55, 0.5, 0.75], add: [0.02, 0.01, 0.06], warm: 0.3 },
];

export function PeakStage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const stepBirds = makeBirds(0.6, 0.84, 0.008);
    return startStage(canvas, {
      name: "peak",
      frag: FRAG,
      grades: GRADES,
      viewShift: (asp) => 0.2 * Math.min(1, Math.max(0, (1.5 - asp) / 1.0)),
      onFrame: (ctx) => stepBirds(ctx),
    });
  }, []);

  return (
    <div className="stage pointer-events-none fixed inset-0 z-0" aria-hidden="true" data-stage="peak">
      <canvas ref={canvasRef} className="stage-canvas" />
      <div className="stage-veil" />
    </div>
  );
}
