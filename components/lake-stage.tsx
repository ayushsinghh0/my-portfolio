"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";
import { Starfield } from "@/components/starfield";
import { useMounted } from "@/components/ui/use-mounted";
import { startStage, makeBirds, BIRDS_GLSL, CLOUD_GLSL, TRAIL, type Grade } from "@/lib/stage-engine";

/*
  The home page in light mode: a still violet lake at the end of the day. Two trees in pink leaf lean
  together on a small island ringed with stones and red shrubs, pink heather blooms along the far shore,
  and a forest of tall trees fades into the mist behind. The water holds all of it upside down. The
  pointer moving over the water spreads rings that set the reflections swaying and push the floating
  petals aside; passing through the crown stirs the leaves and shakes petals loose; a bird brushed by the
  pointer flaps and climbs. Scrolling turns the light from lilac to a warmer rose and on into dusk.
  Everything is drawn here, by code.
*/

export function LakeBackdrop() {
  const mounted = useMounted();
  const { resolvedTheme } = useTheme();
  if (mounted && resolvedTheme === "light") return <LakeStage />;
  return <Starfield />;
}

const PETALS = 24;

const FRAG = /* glsl */ `
uniform vec4 uPetal[${PETALS}];   // x, y, turn, size
uniform vec2 uPetalS[${PETALS}];  // 1 when floating on the water, how visible
${BIRDS_GLSL}
${CLOUD_GLSL}

const float WATER = 0.43;         // the far shore of the lake
const vec3 FOG = vec3(0.86, 0.77, 0.87);

// ---------------------------------------------------------------- the shores

float islandEdge(float x){
  float u = (x + 0.58) / 0.69;
  if (u <= 0.0 || u >= 1.0) return -1.0;
  return 0.376 + 0.004 * sin(u * 7.0) - 0.004 * u + (nz(vec2(x * 30.0, 4.0)) - 0.5) * 0.005;
}
// how high the island rises above its waterline: a low spit of stones on the left, a mound under the trees
float islandHeight(float x){
  float u = clamp((x + 0.58) / 0.69, 0.0, 1.0);
  float h = 0.005 + 0.012 * smoothstep(0.0, 0.3, u) + 0.058 * exp(-pow((u - 0.57) / 0.2, 2.0));
  h *= smoothstep(0.0, 0.05, u) * smoothstep(1.0, 0.93, u);
  return h + (fbm3(vec2(x * 14.0, 2.0)) - 0.5) * 0.01 * smoothstep(0.2, 0.5, u);
}
float shoreRight(float x){
  float f = 0.372 - 0.036 * smoothstep(0.08, 0.9, x) + (nz(vec2(x * 26.0, 9.0)) - 0.5) * 0.005 + (fbm3(vec2(x * 7.0, 3.0)) - 0.5) * 0.016;
  float k = smoothstep(0.112, 0.26, x);
  // a bank that bows and wanders as it comes toward us, not a ruled diagonal
  return mix(WATER, f, pow(k, 0.75)) + (fbm3(vec2(x * 18.0, 6.0)) - 0.5) * 0.014 * k * (1.0 - k) * 4.0;
}
// where open water ends, looking up from a point on it
float frontEdge(float x){
  float e = WATER;
  float ie = islandEdge(x);
  if (ie > 0.0) e = min(e, ie);
  if (x > 0.112) e = min(e, shoreRight(x));
  return e;
}
// the line the island, the trees and the heather are mirrored about
float mirrorLine(float x){
  return mix(0.375, shoreRight(x), smoothstep(0.1, 0.16, x));
}

// ---------------------------------------------------------------- sky, far shore, forest and mist

vec3 sky(vec2 s){
  float hi = smoothstep(0.42, 1.0, s.y);
  float k = smoothstep(-0.6, 0.95, s.x + (s.y - 0.5) * 0.25);
  vec3 c = mix(vec3(0.96, 0.9, 0.94), vec3(0.6, 0.43, 0.59), k * mix(0.3, 1.0, hi));
  c = mix(c, vec3(0.91, 0.82, 0.89), fall(0.43, 0.62, s.y) * 0.75);
  c += vec3(0.05, 0.045, 0.045) * exp(-length((s - vec2(-0.45, 0.86)) * vec2(0.7, 1.0)) * 2.2);
  // a soft rose cloud high on the right; it curls where the pointer passes through it
  vec2 cq = s;
  vec2 away = s - uPointer.xy;
  float pd = dot(away, away);
  cq += vec2(-away.y, away.x) * 0.9 * exp(-pd * 45.0) * uPointer.z;
  cq = vec2(cq.x * 2.1 + uTime * 0.004, cq.y * 4.6);
  float cl = fbm5(cq + (fbm3(cq * 0.7 + 3.0) - 0.5) * 1.4);
  float cm = smoothstep(0.48, 0.78, cl) * smoothstep(0.62, 0.98, s.y) * smoothstep(-0.1, 0.6, s.x);
  vec3 cloud = mix(vec3(0.62, 0.4, 0.58), vec3(0.93, 0.74, 0.87), smoothstep(0.5, 0.85, cl + (s.y - 0.8) * 0.4));
  c = mix(c, cloud, cm * 0.72);
  return drawBirds(s, c, vec3(0.42, 0.3, 0.45), 0.75);
}

// low hills along the far shore on the left, with cypresses pale in the haze
vec3 farShore(vec2 s, vec3 c){
  float hill = WATER + 0.004 + 0.03 * fbm3(vec2(s.x * 3.2 + 2.0, 1.0)) * fall(-0.5, -0.1, s.x);
  hill += 0.026 * exp(-pow((s.x + 0.62) * 6.0, 2.0));
  if (s.y < hill) c = mix(c, vec3(0.8, 0.7, 0.82), 0.78);
  vec3 stand = vec3(0.71, 0.6, 0.75);
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float x0 = -0.9 + fi * 0.026 + (i > 2 ? 0.16 : 0.0) + (i > 4 ? 0.08 : 0.0);
    float h = 0.035 + 0.03 * fract(fi * 0.618 + 0.2);
    float u = (s.y - WATER) / h;
    if (u < 0.0 || u > 1.0) continue;
    float hw = 0.0065 * pow(1.0 - u, 0.6) * min(1.0, u * 4.0 + 0.4);
    c = mix(c, stand, smoothstep(0.0, 0.0015, hw - abs(s.x - x0)) * 0.8);
  }
  return c;
}

// a row of tall trees standing in the mist, full through the middle and drawn to a point
float grove(vec2 s, float cw, float base, float lo, float hi, float seed){
  float id = floor(s.x / cw);
  float cov = 0.0;
  for (int j = -1; j <= 1; j++) {
    float at = id + float(j);
    vec4 r = cell(vec2(at, seed));
    float x0 = (at + 0.5 + (r.x - 0.5) * 0.7) * cw;
    float h = mix(lo, hi, r.y);
    float u = (s.y - base) / h;
    if (u < 0.0 || u > 1.0) continue;
    if (r.w < 0.22) continue;
    float prof = pow(1.0 - u, 0.85) * (0.8 + 0.2 * smoothstep(0.0, 0.3, u));
    prof = min(prof, sqrt(max(0.0, 1.0 - u * u)) * 0.9);
    float hw = cw * (0.5 + 0.3 * r.z) * prof * (0.86 + 0.28 * nz(vec2(s.y * 38.0, at * 3.1)));
    hw += (nz(vec2(s.y * 180.0 + s.x * 70.0, at * 5.7)) - 0.5) * cw * 0.3 * (1.0 - 0.5 * u);
    cov = max(cov, smoothstep(-0.003, 0.004, hw - abs(s.x - x0)) * smoothstep(0.0, 0.18, u));
  }
  return cov;
}

// mist drifting through the trees: thick low down, thinning upward, curling where the pointer passes
float mist(vec2 s, float top, float speed, float seed){
  vec2 away = s - uPointer.xy;
  vec2 q = s + vec2(-away.y, away.x) * uPointer.z * 0.8 * exp(-dot(away, away) * 50.0);
  q = vec2(q.x * 2.2 - uTime * speed, q.y * 7.0 + seed);
  float m = fbm3(q + (fbm3(q * 0.6 + 2.0) - 0.5) * 1.2);
  float thick = 1.0 + 0.35 * smoothstep(0.55, 1.0, uScroll);
  return clamp(fall(top - 0.2, top, s.y + (m - 0.5) * 0.15) * (0.55 + 0.45 * m) * thick, 0.0, 1.0);
}

// the lake far off, behind the island: shaded as the open water is, so the two meet without a seam
vec3 farWater(vec2 s, vec2 sF){
  float z = 1.0 / (WATER - s.y + 0.04);
  float w1 = fbm3(vec2(s.x * 7.0 + uTime * 0.02, z * 2.2 - uTime * 0.18));
  vec2 r = vec2(sF.x, 2.0 * WATER - sF.y + (w1 - 0.5) * 0.006);
  vec3 refl = farShore(r, sky(r));
  vec3 c = mix(vec3(0.4, 0.28, 0.46), refl * vec3(0.8, 0.71, 0.86), 0.9);
  return mix(c, FOG, fall(0.0, 0.14, WATER - s.y) * 0.32 * (0.6 + 0.4 * nz(vec2(s.x * 4.0 - uTime * 0.02, s.y * 30.0))));
}

vec3 backdrop(vec2 s){
  vec2 sF = s + uLook * vec2(0.003, 0.001);
  vec2 sM = s + uLook * vec2(0.007, 0.002);
  if (s.y < WATER) return farWater(s, sF);
  vec3 c = sky(sF);
  float foot = fall(0.0, 0.03, s.y - WATER);
  c = farShore(sF, c);
  float g1 = grove(sM, 0.032, 0.5, 0.18, 0.3, 11.0) * smoothstep(-0.1, 0.2, sM.x);
  float bark = nz(sM * vec2(140.0, 40.0));
  c = mix(c, mix(vec3(0.68, 0.57, 0.72), FOG, 0.5 - bark * 0.1), g1 * 0.6);
  c = mix(c, FOG, mist(sM, 0.78, 0.007, 1.0) * 0.78);
  float g2 = grove(sM, 0.04, 0.46, 0.24, 0.34, 23.0) * smoothstep(0.0, 0.3, sM.x);
  c = mix(c, mix(vec3(0.54, 0.42, 0.6), FOG, 0.36 - bark * 0.12), g2 * 0.82);
  c = mix(c, FOG, mist(sM, 0.66, 0.011, 7.0) * 0.8);
  float g3 = grove(sM, 0.052, 0.44, 0.17, 0.27, 37.0) * smoothstep(0.14, 0.4, sM.x);
  c = mix(c, mix(vec3(0.4, 0.28, 0.45), FOG, 0.24 - bark * 0.12), g3 * 0.9);
  c = mix(c, FOG, mist(sM, 0.56, 0.015, 13.0) * 0.72);
  return mix(c, FOG, foot * (0.25 + 0.4 * smoothstep(0.0, 0.3, s.x)));
}

// ---------------------------------------------------------------- the island and its trees

// the outline of the two crowns together: above zero inside
float crownEnv(vec2 s){
  float f = -1.0;
  f = max(f, 1.0 - length((s - vec2(-0.55, 0.6)) / vec2(0.14, 0.085)));
  f = max(f, 1.0 - length((s - vec2(-0.46, 0.7)) / vec2(0.15, 0.11)));
  f = max(f, 1.0 - length((s - vec2(-0.35, 0.83)) / vec2(0.15, 0.12)));
  f = max(f, 1.0 - length((s - vec2(-0.19, 0.9)) / vec2(0.16, 0.1)));
  f = max(f, 1.0 - length((s - vec2(-0.05, 0.82)) / vec2(0.14, 0.11)));
  f = max(f, 1.0 - length((s - vec2(0.08, 0.67)) / vec2(0.11, 0.13)));
  f = max(f, 1.0 - length((s - vec2(-0.28, 0.69)) / vec2(0.18, 0.11)));
  // the hollow under the crown, where the trunks show
  f = min(f, length((s - vec2(-0.27, 0.5)) / vec2(0.15, 0.085)) - 1.0 + 0.25);
  return f;
}

// trunks and boughs: one trunk sweeping left, a slimmer one leaning right, and the boughs into the crown
float wood(vec2 s){
  float d = 1.0;
  vec2 r;
  r = seg(s, vec2(-0.255, 0.44), vec2(-0.268, 0.49));  d = min(d, r.x - mix(0.02, 0.016, r.y));
  r = seg(s, vec2(-0.268, 0.49), vec2(-0.298, 0.54));  d = min(d, r.x - mix(0.016, 0.012, r.y));
  r = seg(s, vec2(-0.298, 0.54), vec2(-0.35, 0.59));   d = min(d, r.x - mix(0.012, 0.009, r.y));
  r = seg(s, vec2(-0.35, 0.59), vec2(-0.5, 0.62));     d = min(d, r.x - mix(0.008, 0.003, r.y));
  r = seg(s, vec2(-0.35, 0.59), vec2(-0.4, 0.73));     d = min(d, r.x - mix(0.007, 0.003, r.y));
  r = seg(s, vec2(-0.3, 0.55), vec2(-0.26, 0.74));     d = min(d, r.x - mix(0.007, 0.0028, r.y));
  r = seg(s, vec2(-0.42, 0.605), vec2(-0.6, 0.575));   d = min(d, r.x - mix(0.004, 0.0018, r.y));
  r = seg(s, vec2(-0.165, 0.44), vec2(-0.162, 0.5));   d = min(d, r.x - mix(0.015, 0.012, r.y));
  r = seg(s, vec2(-0.162, 0.5), vec2(-0.142, 0.56));   d = min(d, r.x - mix(0.012, 0.009, r.y));
  r = seg(s, vec2(-0.142, 0.56), vec2(-0.08, 0.63));   d = min(d, r.x - mix(0.009, 0.005, r.y));
  r = seg(s, vec2(-0.08, 0.63), vec2(0.06, 0.66));     d = min(d, r.x - mix(0.005, 0.002, r.y));
  r = seg(s, vec2(-0.12, 0.6), vec2(-0.13, 0.75));     d = min(d, r.x - mix(0.005, 0.0022, r.y));
  r = seg(s, vec2(-0.05, 0.64), vec2(0.02, 0.76));     d = min(d, r.x - mix(0.004, 0.0018, r.y));
  r = seg(s, vec2(-0.255, 0.45), vec2(-0.3, 0.435));   d = min(d, r.x - mix(0.008, 0.002, r.y));
  r = seg(s, vec2(-0.165, 0.45), vec2(-0.12, 0.437));  d = min(d, r.x - mix(0.007, 0.002, r.y));
  r = seg(s, vec2(-0.4, 0.66), vec2(-0.47, 0.71));     d = min(d, r.x - mix(0.003, 0.0012, r.y));
  r = seg(s, vec2(-0.5, 0.62), vec2(-0.56, 0.66));     d = min(d, r.x - mix(0.0025, 0.001, r.y));
  r = seg(s, vec2(-0.27, 0.66), vec2(-0.21, 0.72));    d = min(d, r.x - mix(0.003, 0.0012, r.y));
  r = seg(s, vec2(-0.2, 0.62), vec2(-0.235, 0.67));    d = min(d, r.x - mix(0.003, 0.0012, r.y));
  return d;
}

// the crown's density: its outline, broken into billows and sprays
float crownD(vec2 q){
  return crownEnv(q) * 0.85 + (fbm3(q * 8.0) - 0.5) * 0.3 + (billow(q * 20.0) - 0.42) * 0.34;
}

// the crown: one mass of tiny blossoms, pink where it faces the bright sky at the upper left, deep plum
// beneath and inside; at its edges it thins into separate sprays and specks with sky between
vec4 canopy(vec2 s, float refl){
  float near = exp(-length(s - uPointer.xy) * 8.0) * uPointer.z;
  float stir = (0.0018 + 0.014 * uPointer.w * near) * smoothstep(0.48, 0.7, s.y);
  vec2 q = s + vec2(sin(uTime * 0.9 + s.y * 11.0 + s.x * 5.0), cos(uTime * 0.75 + s.x * 9.0)) * stir;
  if (crownEnv(q) < -0.5) return vec4(0.0);
  float D = crownD(q);
  if (D < -0.14) return vec4(0.0);
  float top = clamp(0.45 + (q.y - 0.7) * 1.7 - (q.x + 0.3) * 0.45, 0.0, 1.0);
  if (refl > 0.5) {
    float body = fbm3(q * vec2(24.0, 9.0));
    vec3 rc = mix(vec3(0.36, 0.14, 0.32), vec3(0.8, 0.5, 0.72), clamp(top * 0.85 + (body - 0.5) * 0.6, 0.0, 1.0));
    rc = mix(rc, FOG * 0.86, smoothstep(-0.08, 0.2, q.x) * 0.22);
    float lines = smoothstep(0.35, 0.75, nz(vec2(q.x * 5.0, q.y * 150.0 + uTime * 0.5)));
    return vec4(rc, smoothstep(-0.05, 0.22, D) * (0.55 + 0.25 * lines));
  }
  vec2 lq = q + vec2(sin(uTime * 1.3 + q.y * 40.0), cos(uTime * 1.1 + q.x * 37.0)) * 0.0012;
  float dots = nz(ROT * lq * 260.0) * 0.6 + nz(lq * 520.0 + 3.0) * 0.4;
  vec2 toL = normalize(vec2(-0.62, 0.66)) * 0.012;
  float lit = clamp((D - crownD(q + toL)) * 8.0 + 0.5, 0.0, 1.0);
  float thick = smoothstep(0.0, 0.4, D);
  float tone = top * 0.48 + lit * 0.44 + (dots - 0.5) * 0.46 - thick * 0.08;
  vec3 c = mix(vec3(0.19, 0.04, 0.15), vec3(0.4, 0.11, 0.31), smoothstep(0.04, 0.3, tone));
  c = mix(c, vec3(0.67, 0.31, 0.55), smoothstep(0.28, 0.56, tone));
  c = mix(c, vec3(0.9, 0.64, 0.81), smoothstep(0.54, 0.82, tone));
  c = mix(c, vec3(0.98, 0.86, 0.94), smoothstep(0.84, 1.06, tone));
  // air between us and the far side of the crown
  c = mix(c, FOG * 0.86, smoothstep(-0.08, 0.2, q.x) * 0.26);
  return vec4(c, smoothstep(0.02, 0.2, D + (dots - 0.5) * 0.32));
}

// a low growth of red and magenta grasses over the mound, thickest under the trees, its top a fringe of blades
vec4 shrubs(vec2 s, float ie, float top, float refl){
  float u = (s.x + 0.58) / 0.69;
  if (u < 0.12 || u > 0.995) return vec4(0.0);
  float hgt = (0.004 + 0.018 * exp(-pow((u - 0.64) / 0.2, 2.0))) * smoothstep(0.3, 0.5, u) * smoothstep(0.995, 0.9, u);
  float crest = top - 0.006 + hgt * (0.5 + 1.0 * fbm3(vec2(s.x * 14.0, 3.0)));
  float blades = nz(vec2(s.x * 520.0, s.y * 70.0)) * 0.5 + nz(vec2(s.x * 210.0, s.y * 40.0)) * 0.3 + fbm3(s * 90.0) * 0.2;
  float edge = crest + (blades - 0.5) * 0.01 - s.y;
  if (edge < -0.01 || s.y < ie - 0.001) return vec4(0.0);
  if (refl > 0.5) {
    return vec4(mix(vec3(0.2, 0.04, 0.12), vec3(0.4, 0.1, 0.22), fbm3(s * 50.0)), smoothstep(0.0, 0.008, edge) * 0.9);
  }
  float hu = clamp((s.y - (top - 0.004)) / max(hgt, 1e-3), 0.0, 1.0);
  float tone = hu * 0.5 + (blades - 0.5) * 0.55 + (fbm3(s * 45.0) - 0.5) * 0.35 - (s.x + 0.25) * 0.35 + 0.05;
  vec3 c = mix(vec3(0.16, 0.04, 0.1), vec3(0.4, 0.08, 0.2), smoothstep(0.0, 0.35, tone));
  c = mix(c, vec3(0.66, 0.24, 0.42), smoothstep(0.4, 0.9, tone));
  c = mix(c, FOG * 0.8, smoothstep(-0.1, 0.1, s.x) * 0.2);
  return vec4(c, smoothstep(0.0, 0.004, edge));
}

// the heather: fluffy pink plumes over dark leaves, in three rows, swaying and parting for the pointer
vec4 plumes(vec2 s, float cw, float scale, float seed, float lift, float refl){
  float id = floor(s.x / cw);
  vec4 acc = vec4(0.0);
  for (int j = -1; j <= 1; j++) {
    float at = id + float(j);
    vec4 r = cell(vec2(at, seed));
    float x0 = (at + 0.5 + (r.x - 0.5) * 0.8) * cw;
    if (x0 < 0.13) continue;
    float rise = smoothstep(0.12, 0.85, x0);
    float foot = shoreRight(x0) + lift + smoothstep(0.115, 0.24, x0) * (0.03 + 0.065 * rise) * 0.55;
    float h = scale * (0.08 + 0.07 * r.y) * (0.25 + 0.75 * rise);
    if (r.w < 0.25) continue;
    float u = (s.y - foot) / h;
    if (u < 0.0 || u > 1.0) continue;
    float near = exp(-length(vec2(x0, foot + h * 0.7) - uPointer.xy) * 14.0) * uPointer.z;
    float bend = sin(uTime * 1.05 + at * 1.7) * 0.003 + sin(uTime * 2.2 + at * 3.1) * 0.001
               + uPointer.w * near * 0.02 * sign(x0 - uPointer.x);
    float xx = s.x - x0 - bend * u * u;
    float fluff = refl > 0.5 ? 0.5 : fbm3(vec2(xx * 120.0, s.y * 90.0) + at * 3.0);
    float hw = cw * (0.16 + 0.1 * r.z) * pow(1.0 - u, 0.6) * smoothstep(0.0, 0.1, u) * (0.6 + 0.8 * fluff);
    if (abs(xx) > hw) continue;
    float dots = refl > 0.5 ? 0.6 : nz(ROT * vec2(xx, s.y) * 600.0 + at * 7.0);
    float body = 1.0 - abs(xx) / hw;
    float a = smoothstep(0.2, 0.5, dots * 0.7 + body * 0.55);
    float lit = u * 0.55 + (dots - 0.5) * 0.5 + fluff * 0.3 + (xx < 0.0 ? 0.1 : -0.12);
    vec3 c = mix(vec3(0.34, 0.08, 0.3), vec3(0.72, 0.3, 0.62), smoothstep(0.05, 0.55, lit));
    c = mix(c, vec3(0.94, 0.7, 0.9), smoothstep(0.6, 1.0, lit) * 0.8);
    acc.rgb = mix(acc.rgb, c, a);
    acc.a = max(acc.a, a);
  }
  return acc;
}

// the top of the bank: a fringe of fine upright sprays, each a scatter of tiny flowers, swaying and
// parting for the pointer
vec3 plumeLayer(vec2 s, vec3 c, float refl){
  if (refl > 0.5 || s.x < 0.13) return c;
  float rise = smoothstep(0.12, 0.88, s.x);
  float topL = shoreRight(s.x) + smoothstep(0.115, 0.24, s.x) * (0.03 + 0.065 * rise) * (0.72 + 0.56 * fbm3(vec2(s.x * 6.5, 4.0)));
  float tall = 0.02 + 0.05 * rise;
  float u = (s.y - topL + 0.012) / tall;
  if (u < 0.0 || u > 1.0) return c;
  float near = exp(-length(s - uPointer.xy) * 12.0) * uPointer.z;
  float sway = sin(uTime * 1.05 + s.x * 40.0) * 0.002 + uPointer.w * near * 0.012 * sign(s.x - uPointer.x);
  float x = s.x - sway * u * u;
  // sprays: narrow upright streaks of differing height
  float spray = nz(vec2(x * 260.0, 3.0)) * 0.55 + nz(vec2(x * 640.0, 7.0)) * 0.45;
  float reach = spray * (0.6 + 0.6 * fbm3(vec2(x * 30.0, 1.0)));
  float dots = nz(ROT * vec2(x, s.y) * 900.0) * 0.6 + nz(vec2(x, s.y) * 1500.0) * 0.4;
  float a = smoothstep(0.0, 0.25, reach - u) * smoothstep(0.42, 0.62, dots + (reach - u) * 0.4);
  float lit = u * 0.6 + (dots - 0.5) * 0.6 + 0.1;
  vec3 pc = mix(vec3(0.36, 0.09, 0.32), vec3(0.74, 0.32, 0.64), smoothstep(0.1, 0.6, lit));
  pc = mix(pc, vec3(0.93, 0.68, 0.88), smoothstep(0.62, 1.0, lit) * 0.7);
  return mix(c, pc, a * 0.95);
}

vec3 heather(vec2 s, vec3 c, float refl){
  if (s.x < 0.115) return c;
  float front = shoreRight(s.x);
  float grow = smoothstep(0.115, 0.24, s.x);
  float rise = smoothstep(0.12, 0.88, s.x);
  float topL = front + grow * (0.03 + 0.065 * rise) * (0.72 + 0.56 * fbm3(vec2(s.x * 6.5, 4.0)));
  if (s.y < front) return c;
  if (s.y > topL + 0.02) return plumeLayer(s, c, refl);
  float near = exp(-length(s - uPointer.xy) * 12.0) * uPointer.z;
  vec2 q = s + vec2(sin(uTime * 1.0 + s.x * 30.0) * 0.0015 + uPointer.w * near * 0.01 * sign(s.x - uPointer.x), 0.0) * smoothstep(front, topL, s.y);
  if (refl > 0.5) {
    float m = topL - s.y + (fbm3(s * 70.0) - 0.5) * 0.012;
    float uu = clamp((s.y - front) / max(topL - front, 1e-3), 0.0, 1.0);
    vec3 rc = mix(vec3(0.24, 0.06, 0.22), vec3(0.72, 0.32, 0.62), uu * (0.6 + 0.6 * fbm3(s * 40.0)));
    return mix(c, rc, smoothstep(0.0, 0.01, m) * grow);
  }
  float fluff = fbm3(q * 60.0 + 2.0);
  float dots = nz(ROT * q * 520.0) * 0.6 + nz(q * 900.0) * 0.4;
  const float CS = 0.024;
  vec2 gi = floor(q / CS);
  float bestP = -1e9;
  vec2 bn = vec2(0.0), bc = vec2(0.0);
  float bin = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 cc0 = gi + vec2(float(i), float(j));
      vec4 r = cell(cc0 + vec2(13.0, 57.0));
      vec2 cc = (cc0 + 0.5 + (r.xy - 0.5) * 0.6) * CS;
      if (cc.x < 0.12) continue;
      float ft = shoreRight(cc.x);
      float tp = ft + smoothstep(0.115, 0.24, cc.x) * (0.03 + 0.065 * smoothstep(0.12, 0.88, cc.x)) * (0.72 + 0.56 * fbm3(vec2(cc.x * 6.5, 4.0)));
      if (cc.y < ft + 0.004 || cc.y > tp - 0.006 + r.w * 0.012) continue;
      vec2 n2 = (q - cc) / (CS * (0.72 + 0.5 * r.z));
      n2 += (vec2(fluff, fbm3(q * 60.0 + r.zw * 5.0)) - 0.5) * 0.6;
      float inside = 1.0 - length(n2) + (dots - 0.5) * 0.45;
      if (inside <= 0.0) continue;
      float pri = -cc.y + r.x * 0.01;
      if (pri > bestP) { bestP = pri; bn = n2; bc = cc; bin = inside; }
    }
  }
  // the dark leaves under the flowers
  float base = step(front, s.y) * smoothstep(0.0, 0.004, mix(front, topL, 0.55) + (dots - 0.5) * 0.01 - s.y) * grow;
  c = mix(c, mix(vec3(0.15, 0.04, 0.14), vec3(0.32, 0.1, 0.28), dots), base);
  if (bestP > -1e8) {
    float zz = sqrt(max(0.0, 1.0 - dot(bn, bn)));
    float diff = clamp(dot(normalize(vec3(bn * 0.7, zz + 0.3)), normalize(vec3(-0.55, 0.7, 0.45))), 0.0, 1.0);
    float ht = clamp((bc.y - front) / max(topL - front, 1e-3), 0.0, 1.0);
    float tone = ht * 0.5 + diff * 0.35 + (dots - 0.5) * 0.42 + (fluff - 0.5) * 0.3 - 0.05;
    vec3 hc = mix(vec3(0.18, 0.05, 0.16), vec3(0.46, 0.15, 0.4), smoothstep(0.0, 0.34, tone));
    hc = mix(hc, vec3(0.74, 0.36, 0.66), smoothstep(0.34, 0.72, tone));
    hc = mix(hc, vec3(0.92, 0.7, 0.88), smoothstep(0.76, 1.05, tone));
    hc = mix(hc, FOG, (1.0 - rise) * 0.1);
    c = mix(c, hc, smoothstep(0.0, 0.04, bin));
  }
  return plumeLayer(s, c, refl);
}

vec3 foreground(vec2 s, vec3 c, float refl){
  vec2 sI = s + uLook * vec2(0.012, 0.003);
  vec2 sH = s + uLook * vec2(0.016, 0.004);
  float ie = islandEdge(sI.x);
  float top = ie + islandHeight(sI.x);
  // trunks and boughs, with their sunny side on the left
  float w = wood(sI);
  if (w < 0.003) {
    float rim = wood(sI + vec2(0.006, -0.002));
    vec3 bark = mix(vec3(0.12, 0.05, 0.12), vec3(0.3, 0.17, 0.28), smoothstep(-0.004, 0.003, rim) * 0.7 + nz(sI * vec2(40.0, 300.0)) * 0.3);
    c = mix(c, bark, smoothstep(0.0025, 0.0, w));
  }
  // the island: stones at the water, dark earth up to the shrubs
  if (ie > 0.0 && sI.y >= ie - 0.001 && sI.y < top) {
    float uu = (sI.y - ie) / max(top - ie, 1e-3);
    vec3 earth = mix(vec3(0.2, 0.12, 0.21), vec3(0.42, 0.33, 0.45), uu * 0.7 + smoothstep(-0.2, -0.5, sI.x) * 0.3);
    earth *= 0.8 + 0.34 * fbm3(sI * vec2(70.0, 160.0));
    // the low spit on the left catches the sky; a pale wet line along the water
    earth = mix(earth, vec3(0.56, 0.48, 0.6), smoothstep(-0.3, -0.55, sI.x) * (1.0 - uu) * 0.15);
    vec3 isl = mix(earth, vec3(0.62, 0.54, 0.66), fall(0.0, 0.002, sI.y - ie) * 0.25);
    c = mix(c, isl, smoothstep(top, top - 0.002, sI.y));
  }
  if (ie > 0.0) {
    vec4 sh = shrubs(sI, ie, top, refl);
    c = mix(c, sh.rgb, sh.a);
  }
  vec4 cn = canopy(sI, refl);
  c = mix(c, cn.rgb, cn.a);
  return heather(sH, c, refl);
}

// ---------------------------------------------------------------- the water

vec2 rings(vec2 s, out float crest){
  vec2 off = vec2(0.0);
  crest = 0.0;
  for (int i = 0; i < ${TRAIL}; i++) {
    vec4 tr = uTrail[i];
    if (tr.w <= 0.0) continue;
    float squash = 0.22 + 1.7 * max(WATER - tr.y, 0.0);
    vec2 d = (s - tr.xy) * vec2(1.0, 1.0 / squash);
    float r = length(d);
    float R = 0.004 + tr.z * 0.1;
    float env = exp(-pow((r - R) / (0.014 + tr.z * 0.02), 2.0)) * exp(-tr.z * 1.2) * tr.w;
    float wave = sin((r - R) * 160.0) * env;
    off += d / (r + 1e-4) * wave * 0.007;
    crest += wave;
  }
  return off;
}

vec3 water(vec2 s){
  vec2 sW = s + uLook * vec2(0.014, 0.0);
  float near = clamp((WATER - s.y) / WATER, 0.0, 1.0);
  float z = 1.0 / (WATER - s.y + 0.04);
  float crest;
  vec2 rip = rings(sW, crest);
  float w1 = fbm3(vec2(sW.x * 7.0 + uTime * 0.02, z * 2.2 - uTime * 0.18));
  float w2 = nz(vec2(sW.x * 24.0 - uTime * 0.05, z * 6.5 + uTime * 0.4));
  vec2 disp = vec2((w2 - 0.5) * 0.004 * (0.4 + near), (w1 - 0.5) * 0.02 * (0.3 + near)) + rip;
  float rx = s.x + disp.x;
  // the far view mirrored about the far shore, the island and the heather about their own waterlines
  vec3 refl = backdrop(vec2(rx, min(2.0 * WATER - s.y + disp.y, 0.999)));
  refl = mix(refl, FOG * 0.9, smoothstep(0.1, 0.5, rx) * 0.3);
  float m = mirrorLine(rx);
  refl = foreground(vec2(rx, 2.0 * m - s.y + disp.y), refl, 1.0);
  vec3 deep = mix(vec3(0.4, 0.28, 0.46), vec3(0.13, 0.06, 0.17), smoothstep(0.0, 0.9, near));
  vec3 c = mix(deep, refl * vec3(0.8, 0.71, 0.86), mix(0.9, 0.6, near));
  c *= 1.0 - 0.2 * fall(0.0, 0.025, frontEdge(s.x) - s.y) * step(frontEdge(s.x), WATER - 0.002) * step(s.y, frontEdge(s.x));
  c += vec3(0.95, 0.84, 0.96) * smoothstep(0.72, 0.95, w2) * smoothstep(0.55, 0.75, w1) * 0.07 * (1.0 - near * 0.6);
  c = mix(c, FOG, smoothstep(0.72, 0.95, nz(vec2(sW.x * 2.5 - uTime * 0.01, z * 13.0 - uTime * 0.25))) * 0.16 * (0.4 + near));
  c += vec3(1.0, 0.9, 0.98) * max(crest, 0.0) * 0.12;
  c -= vec3(0.06, 0.05, 0.07) * max(-crest, 0.0);
  // drifts of fallen blossom and foam, moving aside for the rings
  vec2 fq = vec2(sW.x * z * 0.8 + rip.x * 45.0 - uTime * 0.006, z * 6.0 + rip.y * 30.0);
  float fm = fbm4(fq + (nz(fq * 0.5 + 3.0) - 0.5) * 0.9);
  float zone = smoothstep(0.2, 0.42, sW.x) * fall(0.3, 0.36, s.y) * smoothstep(0.1, 0.16, s.y)
             + smoothstep(0.035, 0.01, abs(s.y - 0.075)) * smoothstep(0.0, 0.08, sW.x) * fall(0.38, 0.5, sW.x);
  float speck = nz(vec2(sW.x * z * 55.0, z * 105.0)) * 0.6 + nz(vec2(sW.x * z * 150.0, z * 260.0)) * 0.4;
  float drift = smoothstep(0.645, 0.665, fm) * zone;
  float rimF = (smoothstep(0.645, 0.66, fm) - smoothstep(0.665, 0.7, fm)) * zone;
  vec3 fc = mix(vec3(0.66, 0.52, 0.72), vec3(0.95, 0.88, 0.96), smoothstep(0.35, 0.85, speck));
  c = mix(c, fc, drift * (0.25 + 0.35 * speck));
  c = mix(c, vec3(1.0, 0.96, 1.0), rimF * 0.7);
  c = mix(c, FOG, fall(0.0, 0.14, WATER - s.y) * 0.32 * (0.6 + 0.4 * nz(vec2(s.x * 4.0 - uTime * 0.02, s.y * 30.0))));
  c = mix(c, FOG, fall(0.0, 0.03, WATER - s.y) * (0.25 + 0.4 * smoothstep(0.0, 0.3, s.x)));
  return c;
}

// ---------------------------------------------------------------- petals

vec4 petals(vec2 s){
  vec4 acc = vec4(0.0);
  for (int i = 0; i < ${PETALS}; i++) {
    vec4 pt = uPetal[i];
    vec2 st = uPetalS[i];
    if (st.y <= 0.0) continue;
    vec2 d = s - pt.xy;
    float size = pt.w;
    if (st.x > 0.5) size *= 0.45 + 1.4 * max(WATER - pt.y, 0.0);
    if (dot(d, d) > size * size * 4.0) continue;
    float cs = cos(pt.z), sn = sin(pt.z);
    vec2 q = vec2(cs * d.x - sn * d.y, sn * d.x + cs * d.y);
    if (st.x > 0.5) q = vec2(d.x, d.y / (0.3 + 0.8 * max(WATER - pt.y, 0.0)));
    float e = length(q / vec2(size, size * 0.62));
    float a = smoothstep(1.0, 0.75, e) * st.y;
    vec3 pc = mix(vec3(0.98, 0.68, 0.87), vec3(0.78, 0.3, 0.6), smoothstep(0.2, 1.0, e));
    acc.rgb = mix(acc.rgb, pc, a);
    acc.a = max(acc.a, a);
  }
  return acc;
}

void main(){
  vec2 s = sceneCoord();
  float edge = frontEdge(s.x + uLook.x * 0.012);
  vec3 col = s.y < edge ? water(s) : foreground(s, s.y < WATER ? water(s) : backdrop(s), 0.0);
  vec4 pt = petals(s);
  col = mix(col, pt.rgb, pt.a * 0.95);
  col += vec3(1.0, 0.62, 0.38) * uWarm * 0.09 * exp(-length((s - vec2(-0.45, 0.86)) * vec2(0.7, 1.0)) * 2.0);
  gl_FragColor = vec4(finish(col), 1.0);
}
`;

// the light at three points down the page: lilac evening, a warmer rose, dusk
const GRADES: Grade[] = [
  { mul: [1, 1, 1], add: [0, 0, 0], warm: 0 },
  { mul: [1.05, 0.95, 0.86], add: [0.03, 0.012, -0.012], warm: 1 },
  { mul: [0.64, 0.57, 0.8], add: [0.02, 0.0, 0.04], warm: 0.25 },
];

type Petal = { x: number; y: number; vx: number; vy: number; rot: number; vr: number; size: number; water: boolean; land: number; age: number; life: number };

// where the crowns are, for petals to fall from and the pointer to stir
const CROWN: [number, number, number, number][] = [
  [-0.55, 0.6, 0.14, 0.085],
  [-0.46, 0.7, 0.15, 0.11],
  [-0.35, 0.83, 0.15, 0.12],
  [-0.19, 0.9, 0.16, 0.1],
  [-0.05, 0.82, 0.14, 0.11],
  [0.08, 0.67, 0.11, 0.13],
  [-0.28, 0.69, 0.18, 0.11],
];
const inCrown = (x: number, y: number) => CROWN.some(([cx, cy, rx, ry]) => Math.hypot((x - cx) / rx, (y - cy) / ry) < 0.9);

export function LakeStage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rand = Math.random;

    const petals: Petal[] = [];
    const floatAt = (): Petal => ({
      x: -0.9 + rand() * 1.8, y: 0.03 + rand() * 0.3, vx: 0, vy: 0, rot: rand() * 6.28, vr: 0,
      size: 0.006 + rand() * 0.004, water: true, land: 0, age: rand() * 20, life: 40 + rand() * 30,
    });
    const fallFrom = (x?: number, y?: number): Petal => {
      const [cx, cy, rx, ry] = CROWN[Math.floor(rand() * CROWN.length)];
      return {
        x: x ?? cx + (rand() - 0.5) * rx * 1.4, y: y ?? cy + (rand() - 0.5) * ry * 1.2,
        vx: 0.01 + rand() * 0.015, vy: -0.02 - rand() * 0.02, rot: rand() * 6.28, vr: (rand() - 0.5) * 4,
        size: 0.006 + rand() * 0.004, water: false, land: 0.03 + rand() * 0.31, age: 0, life: 40 + rand() * 30,
      };
    };
    for (let i = 0; i < 14; i++) petals.push(floatAt());
    const petalData = new Float32Array(PETALS * 4);
    const petalState = new Float32Array(PETALS * 2);
    let nextFall = 1.5;
    let lastShake = 0;

    const stepBirds = makeBirds(0.78, 0.94);

    return startStage(canvas, {
      name: "lake",
      frag: FRAG,
      grades: GRADES,
      waterLine: 0.4,
      viewShift: (asp) => -0.24 * Math.min(1, Math.max(0, (1.5 - asp) / 1.0)),
      onMove: (ctx) => {
        const p = ctx.pointer;
        if (inCrown(p.x, p.y) && p.moved > 0.01 && ctx.time - lastShake > 0.14 && petals.length < PETALS) {
          petals.push(fallFrom(p.x + (rand() - 0.5) * 0.04, p.y + (rand() - 0.5) * 0.03));
          lastShake = ctx.time;
        }
      },
      onDown: (x, y) => {
        if (inCrown(x, y)) for (let i = 0; i < 6 && petals.length < PETALS; i++) petals.push(fallFrom(x + (rand() - 0.5) * 0.08, y + (rand() - 0.5) * 0.06));
      },
      onFrame: (ctx) => {
        const { dt, time, rings } = ctx;
        nextFall -= dt;
        if (nextFall <= 0 && petals.length < PETALS) {
          petals.push(fallFrom());
          nextFall = 1.8 + rand() * 2.4;
        }
        for (const p of petals) {
          p.age += dt;
          if (!p.water) {
            p.vy = Math.max(p.vy - dt * 0.01, -0.05);
            p.x += (p.vx + Math.sin(time * 1.7 + p.rot) * 0.012) * dt;
            p.y += p.vy * dt;
            p.rot += p.vr * dt;
            if (p.y <= p.land) {
              p.water = true;
              p.vx = 0.003;
              p.vy = 0;
              ctx.addRing(p.x, p.y, 0.25);
            }
          } else {
            for (const r of rings) {
              if (time - r.born > 2) continue;
              const dx = p.x - r.x;
              const dy = (p.y - r.y) * 2.5;
              const d = Math.hypot(dx, dy);
              if (d < 0.09) {
                const f = (1 - d / 0.09) * r.strength * 0.05 * dt * 60;
                p.vx += (dx / (d + 1e-4)) * f * 0.02;
                p.vy += (dy / (d + 1e-4)) * f * 0.008;
              }
            }
            p.vx += (0.003 - p.vx) * Math.min(1, dt * 0.8);
            p.vy *= Math.exp(-dt * 1.2);
            p.x += p.vx * dt;
            p.y = Math.min(0.37, Math.max(0.005, p.y + p.vy * dt));
            p.rot += p.vx * dt * 20;
          }
        }
        for (let i = petals.length - 1; i >= 0; i--) if (petals[i].age > petals[i].life || petals[i].x > 1.6) petals.splice(i, 1);
        petalData.fill(0);
        petalState.fill(0);
        petals.slice(0, PETALS).forEach((p, i) => {
          petalData.set([p.x, p.y, p.rot, p.size], i * 4);
          const fade = Math.min(1, p.age / 1.5) * Math.min(1, (p.life - p.age) / 4);
          petalState.set([p.water ? 1 : 0, Math.max(0, fade)], i * 2);
        });
        stepBirds(ctx);
        const { gl, u } = ctx;
        gl.uniform4fv(u("uPetal"), petalData);
        gl.uniform2fv(u("uPetalS"), petalState);
      },
    });
  }, []);

  return (
    <div className="lake-stage pointer-events-none fixed inset-0 z-0" aria-hidden="true">
      <canvas ref={canvasRef} className="lake-canvas" />
      <div className="lake-veil" />
    </div>
  );
}
