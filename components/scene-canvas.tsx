"use client";

import { type RefObject, useEffect, useRef } from "react";
import { profile } from "@/data/portfolio";

/**
 * Full-screen backdrop.
 * Dark theme: near-black sky with a few stars, under a canvas of fine branches.
 * Light theme: a sunset photograph brought to life. The land stays still while
 * the cloud drifts, birds cross and motes of light hang in the air.
 *
 * The scene keeps its slow drift even when the system asks for reduced motion:
 * it is ambient, never flashes, and the page would otherwise look broken on the
 * many Windows machines that ship with animation effects switched off.
 */

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

const COMMON = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uMouse;
uniform float uScroll;

float hash(vec2 p){
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p){
  float a = 0.5, v = 0.0;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v;
}
`;

const NEBULA = `${COMMON}
uniform vec3 uShoot;

float streak(vec2 uv, vec2 head, vec2 dir, float len, float width){
  vec2 rel = uv - head;
  float along = dot(rel, -dir);
  float perp = abs(rel.x * dir.y - rel.y * dir.x);
  float tail = step(0.0, along) * smoothstep(len, 0.0, along) * smoothstep(width, 0.0, perp);
  return tail + exp(-dot(rel, rel) * 14000.0) * 1.4;
}

void main(){
  float asp = uRes.x / uRes.y;
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;

  // hard black; the branches drawn above this carry the scene
  vec3 col = vec3(0.016, 0.016, 0.018);

  // a handful of faint, slowly breathing stars far behind the branches
  float unit = uRes.y / 820.0;
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float cell = (22.0 + fi * 19.0) * unit;
    vec2 g = gl_FragCoord.xy / cell;
    vec2 id = floor(g);
    float h = hash(id + fi * 31.0);
    if (h > 0.972) {
      vec2 q = fract(g) - 0.5 - (vec2(hash(id + 1.3), hash(id + 7.7)) - 0.5) * 0.6;
      float r = (0.5 + 0.6 * hash(id + 4.1)) * unit / cell;
      float tw = 0.45 + 0.55 * sin(uTime * (0.4 + h * 1.6) + h * 80.0);
      col += smoothstep(r, r * 0.2, length(q)) * tw * 0.22;
    }
  }

  // shooting stars: two on their own slow clocks, one wherever you click
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    float period = 9.0 + fk * 7.0;
    float tt = uTime / period + fk * 0.43 + 0.08;
    float id = floor(tt);
    float life = fract(tt) * period / 1.1;
    if (life < 1.0) {
      vec2 start = vec2((hash(vec2(id, fk + 1.0)) - 0.25) * asp * 0.9, 0.12 + 0.34 * hash(vec2(id, fk + 4.0)));
      vec2 dir = normalize(vec2(-1.0, -0.38 - 0.3 * hash(vec2(id, fk + 8.0))));
      col += vec3(0.86, 0.93, 1.0) * streak(uv, start + dir * life * 0.95, dir, 0.2, 0.0022) * sin(life * 3.1416);
    }
  }
  float sl = (uTime - uShoot.z) / 0.9;
  if (sl > 0.0 && sl < 1.0) {
    vec2 start = (uShoot.xy - 0.5) * vec2(asp, 1.0);
    vec2 dir = normalize(vec2(-0.86, -0.5));
    col += vec3(0.8, 0.95, 1.0) * streak(uv, start + dir * sl * 0.8, dir, 0.24, 0.0026) * sin(sl * 3.1416);
  }

  col *= 1.0 - 0.3 * dot(uv, uv);
  col += (hash(gl_FragCoord.xy + uTime) - 0.5) * 0.006;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}
`;

const PAINTING = `${COMMON}
uniform sampler2D uTex;
uniform vec2 uTexSize;
uniform float uFade;
uniform vec4 uPush;   // xy: pointer, zw: how far the cloud near it is being dragged
uniform vec4 uFrame;  // x: horizon height in the picture, y: where it sits on screen, z: darkness of the land, w: haze behind the name
uniform vec2 uSun;

float lum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }

// a bird seen from far off: two curved wings that beat
float bird(vec2 q, float flap){
  float ax = abs(q.x);
  float wing = ax * flap - ax * ax * 0.85;
  return smoothstep(0.1, 0.03, abs(q.y - wing)) * smoothstep(1.0, 0.75, ax);
}

// 1 where the picture is cloud or sky and free to move, 0 on the dark land
float loose(vec3 c, float above){
  return mix(smoothstep(uFrame.z, uFrame.z + 0.1, lum(c)), 1.0, smoothstep(-0.01, 0.02, above));
}

void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float ra = uRes.x / uRes.y;
  float ta = uTexSize.x / uTexSize.y;
  float t = uTime;

  // fill the screen with the picture, keeping the horizon where the layout wants it
  vec2 span = ra > ta ? vec2(1.0, ta / ra) : vec2(ra / ta, 1.0);
  float cy = clamp(uFrame.x - (uFrame.y - 0.5) * span.y, 0.5 * span.y, 1.0 - 0.5 * span.y);
  vec2 tuv = vec2(0.5 + (uv.x - 0.5) * span.x, cy + (uv.y - 0.5) * span.y);
  vec2 p = vec2(uv.x * ra, uv.y);

  vec3 base = texture2D(uTex, tuv).rgb;
  float above = tuv.y - uFrame.x;
  float open = loose(base, above);
  // the sun and the horizon line never move
  open *= smoothstep(0.04, 0.2, length((tuv - uSun) * vec2(ta, 1.0))) * smoothstep(0.0, 0.03, abs(above));

  // the pointer drags the cloud around it, and the cloud settles back
  vec2 dp = vec2((uv.x - uPush.x) * ra, uv.y - uPush.y);
  float near = exp(-dot(dp, dp) * 6.0);
  vec2 drag = uPush.zw * near;
  vec2 dragT = drag * vec2(span.x / ra, span.y);

  // Wind. Each patch of cloud is slid along and cross-faded with a copy half a
  // cycle behind it, so it keeps travelling without ever leaving its place.
  float n1 = fbm(tuv * vec2(2.6, 4.4) + 11.0);
  float n2 = fbm(tuv * vec2(3.2, 5.2) + 31.0);
  float pace = (0.55 + 0.9 * n1) * (above > 0.0 ? 1.0 : 0.3 + 1.5 * min(-above * 2.4, 1.0));
  vec2 wind = vec2(0.056 * pace, 0.014 * (n2 - 0.5));
  float ph = t / 6.5 + n2 * 1.4;
  float a = fract(ph);
  float b = fract(ph + 0.5);
  vec2 ua = tuv - (wind * (a - 0.5) + dragT) * open;
  vec2 ub = tuv - (wind * (b - 0.5) + dragT) * open;
  vec3 ca = texture2D(uTex, ua).rgb;
  vec3 cb = texture2D(uTex, ub).rgb;
  ca = mix(base, ca, loose(ca, ua.y - uFrame.x));
  cb = mix(base, cb, loose(cb, ub.y - uFrame.x));
  vec3 col = mix(ca, cb, abs(1.0 - 2.0 * a));

  // richer reds, the way a painter would push them
  col = mix(vec3(lum(col)), col, 1.3);
  col *= vec3(1.07, 0.975, 0.965);

  // the sun breathes, with faint shafts turning slowly above the horizon
  vec2 suv = vec2(0.5 + (uSun.x - 0.5) / span.x, 0.5 + (uSun.y - cy) / span.y);
  vec2 sd = vec2((uv.x - suv.x) * ra, uv.y - suv.y);
  float sr = length(sd);
  float ang = atan(sd.y, sd.x);
  float shafts = noise(vec2(ang * 2.6 + t * 0.04, 2.0)) * 0.65 + noise(vec2(ang * 6.0 - t * 0.06, 7.0)) * 0.35;
  col += vec3(1.0, 0.7, 0.4) * smoothstep(0.45, 0.9, shafts) * exp(-sr * 2.4) * smoothstep(0.04, 0.2, sr) * smoothstep(-0.06, 0.1, sd.y) * 0.075;
  col += vec3(1.0, 0.78, 0.5) * exp(-sr * 4.5) * (0.035 + 0.03 * sin(t * 0.45));

  // a flock passing in a loose V, and a few stragglers far off going the other way
  float cyc = t * 0.024 + 0.35;
  float run = fract(cyc);
  float alt = 0.7 + 0.12 * hash(vec2(floor(cyc), 2.0));
  vec2 lead = vec2(run * (ra + 0.5) - 0.25, alt + run * 0.05 + sin(t * 0.3) * 0.008);
  for (int k = 0; k < 7; k++) {
    float fk = float(k);
    float side = mod(fk, 2.0) * 2.0 - 1.0;
    float rank = floor((fk + 1.0) * 0.5);
    vec2 pos = lead + vec2(-rank * 0.03 + sin(t * 0.4 + fk) * 0.004, side * rank * 0.017 + cos(t * 0.5 + fk * 2.0) * 0.004);
    float flap = 0.25 + 0.75 * sin(t * 6.5 + fk * 1.9);
    col = mix(col, vec3(0.13, 0.09, 0.11), bird((p - pos) / (0.011 + 0.002 * hash(vec2(fk, 5.0))), flap) * 0.85);
  }
  float cyc2 = t * 0.011 + 0.7;
  vec2 far = vec2(ra + 0.2 - fract(cyc2) * (ra + 0.4), 0.6 + 0.08 * hash(vec2(floor(cyc2), 9.0)));
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    vec2 pos = far + vec2(fk * 0.02, sin(fk * 2.3) * 0.012 + sin(t * 0.35 + fk) * 0.004);
    float flap = 0.25 + 0.75 * sin(t * 7.5 + fk * 2.6);
    col = mix(col, vec3(0.2, 0.14, 0.17), bird((p - pos) / 0.0065, flap) * 0.6);
  }

  // motes of light hanging in the air; the pointer carries the near ones with it
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float sc = 6.0 + fi * 5.0;
    vec2 q = (p - drag * (2.0 + fi * 1.5)) * sc - vec2(0.05 + fi * 0.03, 0.07 + fi * 0.03) * t;
    vec2 id = floor(q);
    float hh = hash(id + fi * 13.0);
    if (hh > 0.8) {
      vec2 f = fract(q) - 0.5 - (vec2(hash(id + 2.0), hash(id + 5.0)) - 0.5) * 0.5;
      f += 0.09 * vec2(sin(t * 0.6 + hh * 40.0), cos(t * 0.45 + hh * 23.0));
      float r = 0.03 + 0.035 * hash(id + 7.0);
      float tw = 0.5 + 0.5 * sin(t * (0.7 + hh * 1.4) + hh * 50.0);
      col += vec3(1.0, 0.88, 0.66) * smoothstep(r, 0.0, length(f)) * tw * (0.3 + near * 0.5);
    }
  }

  // a pale haze up top keeps the name easy to read
  col = mix(col, vec3(1.0, 0.95, 0.9), uFrame.w * smoothstep(0.45, 1.0, uv.y));

  // canvas tooth and brush grain
  col *= 0.985 + 0.03 * fbm(vec2(p.x * 26.0, p.y * 9.0) + 3.0);
  col += (hash(gl_FragCoord.xy) - 0.5) * 0.016;

  // until the picture has arrived, a plain evening gradient
  vec3 rest = mix(vec3(0.42, 0.45, 0.6), vec3(0.98, 0.74, 0.6), smoothstep(0.0, 0.55, uv.y));
  rest = mix(rest, vec3(0.6, 0.62, 0.8), smoothstep(0.6, 1.0, uv.y));
  gl_FragColor = vec4(mix(rest, col, uFade), 1.0);
}
`;

/**
 * Dark theme: thin branches grow in from the edges and from behind the name,
 * then sit still. Touch one with the pointer and a current runs along the wood
 * from that spot, out to the tips and back toward the root, once, and dies away.
 */
function useBranches(baseRef: RefObject<HTMLCanvasElement | null>, glowRef: RefObject<HTMLCanvasElement | null>) {
  useEffect(() => {
    const base = baseRef.current;
    const glow = glowRef.current;
    const bctx = base?.getContext("2d");
    const gctx = glow?.getContext("2d");
    if (!base || !glow || !bctx || !gctx) return;

    type Tree = { n: number; pending: number; tries: number; replant: () => void };
    type Spark = { heads: number[]; up: number; from: number; gone: number; reach: number };

    const root = document.documentElement;
    const CELL = 80;
    const MAX = 36000;
    const R15 = Math.PI / 12;

    let w = 0;
    let h = 0;
    let cols = 1;
    let count = 0;
    // every twig, and how the twigs join up: that is what lets a current follow the wood
    const segs = new Float32Array(MAX * 4);
    const parent = new Int32Array(MAX);
    const kidA = new Int32Array(MAX);
    const kidB = new Int32Array(MAX);
    const depth = new Int32Array(MAX);
    const heat = new Float32Array(MAX);
    const lit = new Uint8Array(MAX);
    let hot: number[] = [];
    let sparks: Spark[] = [];
    let buckets = new Map<number, number[]>();
    let steps: Array<() => void> = [];
    let raf = 0;
    let lastGrow = 0;
    let lastFrame = 0;
    let grownFor = "";
    let stepDebt = 0;
    let growDebt = 0;
    let drawn = false;

    const step = (x: number, y: number, rad: number, tree: Tree, from: number) => {
      tree.pending -= 1;
      if (count < MAX) {
        const len = Math.random() * 6;
        tree.n += 1;
        const nx = x + len * Math.cos(rad);
        const ny = y + len * Math.sin(rad);
        bctx.beginPath();
        bctx.moveTo(x, y);
        bctx.lineTo(nx, ny);
        bctx.stroke();
        const id = count++;
        segs[id * 4] = x;
        segs[id * 4 + 1] = y;
        segs[id * 4 + 2] = nx;
        segs[id * 4 + 3] = ny;
        parent[id] = from;
        kidA[id] = -1;
        kidB[id] = -1;
        depth[id] = from < 0 ? 0 : depth[from] + 1;
        if (from >= 0) {
          if (kidA[from] < 0) kidA[from] = id;
          else kidB[from] = id;
        }
        const mx = (x + nx) / 2;
        const my = (y + ny) / 2;
        if (mx >= 0 && my >= 0 && mx < w && my < h) {
          const key = Math.floor(my / CELL) * cols + Math.floor(mx / CELL);
          let bucket = buckets.get(key);
          if (!bucket) buckets.set(key, (bucket = []));
          bucket.push(id);
        }
        if (nx > -100 && nx < w + 100 && ny > -100 && ny < h + 100) {
          const rate = tree.n <= 30 ? 0.8 : 0.5;
          for (const side of [1, -1]) {
            if (Math.random() >= rate) continue;
            const next = rad + side * Math.random() * R15;
            tree.pending += 1;
            steps.push(() => step(nx, ny, next, tree, id));
          }
        }
      }
      // a tree that withers young is planted again, so no part of the screen is left bare
      if (tree.pending === 0 && tree.n < 180 && tree.tries < 6 && count < MAX) {
        tree.tries += 1;
        tree.replant();
      }
    };

    const plant = (sx: () => number, sy: () => number, dir: () => number) => {
      const tree: Tree = { n: 0, pending: 0, tries: 0, replant: () => {} };
      tree.replant = () => {
        tree.n = 0;
        tree.pending += 1;
        steps.push(() => step(sx(), sy(), dir(), tree, -1));
      };
      tree.replant();
    };

    const advance = () => {
      const prev = steps;
      steps = [];
      for (const fn of prev) {
        if (Math.random() < 0.5) steps.push(fn);
        else fn();
      }
    };

    const start = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      cols = Math.ceil(w / CELL) + 1;
      for (const canvas of [base, glow]) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      gctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      bctx.clearRect(0, 0, w, h);
      bctx.lineWidth = 1;
      bctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
      count = 0;
      hot = [];
      sparks = [];
      heat.fill(0);
      lit.fill(0);
      buckets = new Map();
      steps = [];

      const at = (v: number) => () => v;
      const any = (size: number) => () => (Math.random() * 0.9 + 0.05) * size;
      const around = (v: number, spread: number) => () => v + (Math.random() - 0.5) * spread;
      const turn = () => Math.random() * Math.PI * 2;
      const down = around(Math.PI / 2, 0.5);
      const up = around(-Math.PI / 2, 0.5);
      // roots on every edge, a few out in the open, and some behind and beside the name
      plant(any(w), at(-5), down);
      plant(any(w), at(h + 5), up);
      plant(around(w * 0.5, w * 0.3), at(h * 0.45), turn);
      plant(around(w * 0.5, w * 0.2), at(h * 0.12), turn);
      if (w >= 640) {
        plant(at(-5), any(h), at(0));
        plant(at(w + 5), any(h), at(Math.PI));
        plant(any(w), at(-5), down);
        plant(any(w), at(h + 5), up);
        plant(at(-5), any(h), at(0));
        plant(at(w + 5), any(h), at(Math.PI));
        plant(at(w * 0.25), at(h * 0.6), turn);
        plant(at(w * 0.75), at(h * 0.6), turn);
        plant(around(w * 0.34, w * 0.08), at(-5), down);
        plant(around(w * 0.66, w * 0.08), at(-5), down);
        plant(around(w * 0.3, w * 0.06), at(h * 0.2), turn);
        plant(around(w * 0.7, w * 0.06), at(h * 0.22), turn);
      }
      grownFor = w + "x" + h;
    };

    /** Stroke the twigs inside a rectangle that pass the test, as one path. */
    const strokeTwigs = (
      x0: number, y0: number, x1: number, y1: number,
      pick: (mx: number, my: number, id: number) => boolean,
      style: string, width: number,
    ) => {
      gctx.beginPath();
      const c0 = Math.max(0, Math.floor(x0 / CELL));
      const c1 = Math.min(cols - 1, Math.floor(x1 / CELL));
      const r0 = Math.max(0, Math.floor(y0 / CELL));
      const r1 = Math.floor(y1 / CELL);
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const bucket = buckets.get(r * cols + c);
          if (!bucket) continue;
          for (const id of bucket) {
            const i = id * 4;
            if (!pick((segs[i] + segs[i + 2]) / 2, (segs[i + 1] + segs[i + 3]) / 2, id)) continue;
            gctx.moveTo(segs[i], segs[i + 1]);
            gctx.lineTo(segs[i + 2], segs[i + 3]);
          }
        }
      }
      gctx.strokeStyle = style;
      gctx.lineWidth = width;
      gctx.stroke();
    };

    const nearest = (x: number, y: number, reach: number) => {
      let best = -1;
      let bestD = reach * reach;
      const c0 = Math.max(0, Math.floor((x - reach) / CELL));
      const c1 = Math.min(cols - 1, Math.floor((x + reach) / CELL));
      const r0 = Math.max(0, Math.floor((y - reach) / CELL));
      const r1 = Math.floor((y + reach) / CELL);
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const bucket = buckets.get(r * cols + c);
          if (!bucket) continue;
          for (const id of bucket) {
            const i = id * 4;
            const dx = (segs[i] + segs[i + 2]) / 2 - x;
            const dy = (segs[i + 1] + segs[i + 3]) / 2 - y;
            const d = dx * dx + dy * dy;
            if (d < bestD) {
              bestD = d;
              best = id;
            }
          }
        }
      }
      return best;
    };

    const ignite = (id: number, v: number) => {
      if (v > heat[id]) heat[id] = v;
      if (!lit[id]) {
        lit[id] = 1;
        hot.push(id);
      }
    };

    /** Start a current at the twig nearest this point, if the pointer is actually touching one. */
    const strike = (x: number, y: number, touch: number, reach: number) => {
      const id = nearest(x, y, touch);
      if (id < 0) return false;
      sparks.push({ heads: [id], up: parent[id], from: id, gone: 0, reach });
      if (sparks.length > 12) sparks.shift();
      return true;
    };

    let hovered: Element | null = null;
    let hoverAmt = 0;
    let hoverTint = "255 200 60";
    let hoverBox = { left: 0, top: 0, right: 0, bottom: 0 };
    const toRgb = (value: string) => {
      const hex = value.trim().replace("#", "");
      if (hex.length !== 6) return "255 200 60";
      return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(" ");
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!root.classList.contains("dark")) return;
      const dt = Math.min((now - lastFrame) / 1000, 0.05);
      lastFrame = now;
      if (grownFor !== window.innerWidth + "x" + window.innerHeight && now - lastGrow > 400) {
        lastGrow = now;
        start();
      }
      // growth keeps the same pace whatever the screen's refresh rate
      if (steps.length) {
        growDebt += dt / 0.011;
        let turns = Math.min(Math.floor(growDebt), 6);
        growDebt -= Math.floor(growDebt);
        if (process.env.NODE_ENV !== "production" && (window as unknown as { __sceneFast?: boolean }).__sceneFast) turns = 5000;
        for (; turns > 0 && steps.length; turns--) advance();
      }

      const card = document.querySelector(".tile:hover");
      if (card !== hovered) {
        hovered = card;
        if (card) hoverTint = toRgb(getComputedStyle(card).getPropertyValue("--tint"));
      }
      if (hovered) hoverBox = hovered.getBoundingClientRect();
      hoverAmt += ((hovered ? 1 : 0) - hoverAmt) * Math.min(1, dt * 7);

      if (!sparks.length && !hot.length && hoverAmt < 0.01) {
        if (drawn) gctx.clearRect(0, 0, w, h);
        drawn = false;
        return;
      }
      drawn = true;
      gctx.clearRect(0, 0, w, h);
      gctx.lineCap = "round";

      // a hovered card wakes the twigs running under and around it, in its own colour
      if (hoverAmt >= 0.01) {
        const pad = 38;
        const x0 = hoverBox.left - pad;
        const y0 = hoverBox.top - pad;
        const x1 = hoverBox.right + pad;
        const y1 = hoverBox.bottom + pad;
        const flow = now * 0.035;
        const inside = (mx: number, my: number) => mx > x0 && mx < x1 && my > y0 && my < y1;
        strokeTwigs(x0, y0, x1, y1, inside, "rgba(" + hoverTint + " / " + 0.16 * hoverAmt + ")", 1);
        strokeTwigs(x0, y0, x1, y1,
          (mx, my, id) => inside(mx, my) && (((depth[id] - flow) % 46) + 46) % 46 < 7,
          "rgba(" + hoverTint + " / " + 0.62 * hoverAmt + ")", 1.2);
      }

      // each current moves on a few twigs, out toward the tips and back toward the root
      stepDebt += dt * 240;
      let run = Math.min(Math.floor(stepDebt), 14);
      stepDebt -= Math.floor(stepDebt);
      for (; run > 0; run--) {
        for (const s of sparks) {
          const v = 1 - s.gone / s.reach;
          if (v <= 0.05) {
            s.heads = [];
            s.up = -1;
            continue;
          }
          const next: number[] = [];
          for (const id of s.heads) {
            ignite(id, v);
            if (kidA[id] >= 0) next.push(kidA[id]);
            if (kidB[id] >= 0) next.push(kidB[id]);
          }
          if (s.up >= 0) {
            ignite(s.up, v * 0.85);
            // now and then it spills into a side branch on the way
            const other = kidA[s.up] === s.from ? kidB[s.up] : kidA[s.up];
            if (other >= 0 && Math.random() < 0.3) next.push(other);
            s.from = s.up;
            s.up = parent[s.up];
          }
          if (next.length > 14) next.length = 14;
          s.heads = next;
          s.gone += 1;
        }
      }
      sparks = sparks.filter((s) => s.heads.length > 0 || s.up >= 0);

      // white-hot where the current is now, cooling through yellow and amber to ember behind it
      if (hot.length) {
        const cool = Math.pow(0.5, dt / 0.17);
        const tiers = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
        const keep: number[] = [];
        for (const id of hot) {
          const v = heat[id];
          const tier = tiers[v > 0.62 ? 0 : v > 0.3 ? 1 : v > 0.13 ? 2 : 3];
          const i = id * 4;
          tier.moveTo(segs[i], segs[i + 1]);
          tier.lineTo(segs[i + 2], segs[i + 3]);
          const left = v * cool;
          if (left < 0.06) {
            heat[id] = 0;
            lit[id] = 0;
          } else {
            heat[id] = left;
            keep.push(id);
          }
        }
        hot = keep;
        gctx.globalCompositeOperation = "lighter";
        gctx.lineWidth = 5;
        gctx.strokeStyle = "rgba(255, 150, 20, 0.1)";
        gctx.stroke(tiers[0]);
        gctx.stroke(tiers[1]);
        gctx.lineWidth = 1;
        gctx.strokeStyle = "rgba(255, 112, 16, 0.5)";
        gctx.stroke(tiers[3]);
        gctx.lineWidth = 1.15;
        gctx.strokeStyle = "rgba(255, 165, 24, 0.8)";
        gctx.stroke(tiers[2]);
        gctx.lineWidth = 1.35;
        gctx.strokeStyle = "rgba(255, 214, 40, 0.96)";
        gctx.stroke(tiers[1]);
        gctx.lineWidth = 1.6;
        gctx.strokeStyle = "rgba(255, 244, 196, 1)";
        gctx.stroke(tiers[0]);
        gctx.globalCompositeOperation = "source-over";
      }
    };

    let lastX = -1e4;
    let lastY = -1e4;
    let lastStrike = 0;
    const onMove = (e: PointerEvent) => {
      if (!root.classList.contains("dark")) return;
      const now = performance.now();
      const moved = Math.hypot(e.clientX - lastX, e.clientY - lastY);
      if (moved < 12 || now - lastStrike < 60) return;
      // look along the path the pointer just took, so a fast sweep still touches what it crossed
      const hops = moved > 400 ? 1 : Math.min(6, Math.ceil(moved / 28));
      let fired = 0;
      for (let k = 1; k <= hops && fired < 2; k++) {
        const f = k / hops;
        if (strike(lastX + (e.clientX - lastX) * f, lastY + (e.clientY - lastY) * f, 15, 240)) fired++;
      }
      lastX = e.clientX;
      lastY = e.clientY;
      if (fired) lastStrike = now;
    };
    // a click or tap reaches further and sends the current further
    const onDown = (e: PointerEvent) => {
      if (!root.classList.contains("dark")) return;
      lastX = e.clientX;
      lastY = e.clientY;
      if (strike(e.clientX, e.clientY, 70, 420)) lastStrike = performance.now();
    };
    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) raf = requestAnimationFrame(frame);
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [baseRef, glowRef]);
}

/** Where things sit in the light theme's photograph, measured from its bottom-left corner. */
const PICTURE = {
  horizon: 0.506,
  horizonOnScreen: 0.52,
  sun: [0.495, 0.514],
  land: 0.15,
  haze: 0.2,
};

export function SceneCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const branchRef = useRef<HTMLCanvasElement>(null);
  const glowRef = useRef<HTMLCanvasElement>(null);

  useBranches(branchRef, glowRef);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
    if (!gl) return;

    const root = document.documentElement;

    const compile = (type: number, src: string) => {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      return shader;
    };
    const vert = compile(gl.VERTEX_SHADER, VERT);
    const build = (frag: string) => {
      const program = gl.createProgram()!;
      gl.attachShader(program, vert);
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, frag));
      gl.bindAttribLocation(program, 0, "p");
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
      const at = (name: string) => gl.getUniformLocation(program, name);
      return {
        program,
        uRes: at("uRes"),
        uTime: at("uTime"),
        uMouse: at("uMouse"),
        uScroll: at("uScroll"),
        uShoot: at("uShoot"),
        uTex: at("uTex"),
        uTexSize: at("uTexSize"),
        uFade: at("uFade"),
        uPush: at("uPush"),
        uFrame: at("uFrame"),
        uSun: at("uSun"),
      };
    };
    const dark = build(NEBULA);
    const light = build(PAINTING);
    if (!dark || !light) return;

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    let time = 0;
    let isDark = root.classList.contains("dark");
    let quality = 1;
    const resize = () => {
      const w = Math.max(window.innerWidth, 1);
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      // the night sky is cheap; the picture is drawn as sharp as the screen unless the machine struggles
      const scale = isDark ? Math.min(1, 1600 / w) : Math.min(dpr, 2560 / w) * quality;
      canvas.width = Math.max(2, Math.round(window.innerWidth * scale));
      canvas.height = Math.max(2, Math.round(window.innerHeight * scale));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    // the photograph: fetched the first time the light theme is shown, at a size that suits the screen
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([150, 140, 160]));
    const picture = { asked: false, ready: false, w: 3, h: 2, at: 0 };
    const loadPicture = () => {
      if (picture.asked || !profile.lightPhoto) return;
      picture.asked = true;
      const need = Math.max(window.innerWidth, window.innerHeight * 1.5) * Math.min(window.devicePixelRatio || 1, 2);
      const wanted = window.innerWidth < 768 ? 2560 : need > 1800 ? 3840 : need > 1200 ? 2560 : 1600;
      const width = Math.min(wanted, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number);
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.decoding = "async";
      img.onload = () => {
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        picture.w = img.naturalWidth;
        picture.h = img.naturalHeight;
        picture.at = time;
        picture.ready = true;
      };
      img.src = profile.lightPhoto.replace("{w}", String(width));
    };

    const target = { x: 0.5, y: 0.5 };
    const mouse = { x: 0.5, y: 0.5 };
    const setTarget = (x: number, y: number) => {
      target.x = x / window.innerWidth;
      target.y = 1 - y / window.innerHeight;
    };
    const onPointer = (e: PointerEvent) => setTarget(e.clientX, e.clientY);
    const shoot = { x: 0, y: 0, at: -100 };
    const onDown = (e: PointerEvent) => {
      shoot.x = e.clientX / window.innerWidth;
      shoot.y = 1 - e.clientY / window.innerHeight;
      shoot.at = time;
      setTarget(e.clientX, e.clientY);
    };
    const onTouch = (e: TouchEvent) => e.touches[0] && setTarget(e.touches[0].clientX, e.touches[0].clientY);

    const themeObserver = new MutationObserver(() => {
      isDark = root.classList.contains("dark");
      resize();
    });
    themeObserver.observe(root, { attributes: true, attributeFilter: ["class"] });

    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let frames = 0;
    let cost = 0;
    const within = (v: number) => Math.max(-0.05, Math.min(0.05, v));

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      acc += Math.min((now - last) / 1000, 0.1);
      last = now;
      if (acc < 1 / 32) return;
      time += acc;
      // while developing, a fixed moment can be asked for so a still frame can be inspected
      const fixed = process.env.NODE_ENV === "production" ? undefined : (window as unknown as { __sceneTime?: number }).__sceneTime;
      if (typeof fixed === "number") time = fixed;

      const ease = 1 - Math.exp(-acc * 2.3);
      mouse.x += (target.x - mouse.x) * ease;
      mouse.y += (target.y - mouse.y) * ease;
      acc = 0;

      const started = performance.now();
      const prog = isDark ? dark : light;
      gl.useProgram(prog.program);
      gl.uniform2f(prog.uRes, canvas.width, canvas.height);
      gl.uniform1f(prog.uTime, time);
      gl.uniform2f(prog.uMouse, mouse.x, mouse.y);
      gl.uniform1f(prog.uScroll, window.scrollY / Math.max(window.innerHeight, 1));
      if (isDark) {
        gl.uniform3f(prog.uShoot, shoot.x, shoot.y, shoot.at);
      } else {
        loadPicture();
        const lag = Math.min(1, Math.max(0, (time - picture.at) / 0.9));
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.uniform1i(prog.uTex, 0);
        gl.uniform2f(prog.uTexSize, picture.w, picture.h);
        gl.uniform1f(prog.uFade, picture.ready ? lag * lag * (3 - 2 * lag) : 0);
        // the cloud near the pointer trails behind it: the further ahead the pointer gets, the harder the pull
        gl.uniform4f(
          prog.uPush,
          mouse.x,
          mouse.y,
          within((target.x - mouse.x) * (canvas.width / canvas.height) * 0.3),
          within((target.y - mouse.y) * 0.3),
        );
        gl.uniform4f(prog.uFrame, PICTURE.horizon, PICTURE.horizonOnScreen, PICTURE.land, PICTURE.haze);
        gl.uniform2f(prog.uSun, PICTURE.sun[0], PICTURE.sun[1]);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // A struggling machine gets a softer picture instead of a slow page.
      if (!isDark && picture.ready && frames < 40) {
        gl.finish();
        cost += performance.now() - started;
        frames++;
        if (frames === 40 && cost / 40 > 14) {
          quality = 0.6;
          resize();
        }
      }
    };

    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    };

    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("touchmove", onTouch, { passive: true });
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVisibility);

    resize();
    raf = requestAnimationFrame(frame);
    canvas.dataset.ready = "true";

    return () => {
      cancelAnimationFrame(raf);
      themeObserver.disconnect();
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("touchmove", onTouch);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <>
      <canvas ref={canvasRef} className="scene-canvas" aria-hidden="true" />
      <canvas ref={branchRef} className="scene-branches" aria-hidden="true" />
      <canvas ref={glowRef} className="scene-branches scene-branches-glow" aria-hidden="true" />
    </>
  );
}
