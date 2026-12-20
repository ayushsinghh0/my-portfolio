"use client";

import { type RefObject, useEffect, useRef } from "react";
import { profile } from "@/data/portfolio";

/**
 * Full-screen painted backdrop.
 * Dark theme: a near-black night sky with small, sharp stars.
 * Light theme: a rainy sunset in a brushed, painterly style, with butterflies.
 * Both follow the pointer. Drawn at reduced resolution and ~30fps so it stays
 * cheap on old laptops and phones.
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

const SUNSET = `${COMMON}
float cloud(vec2 q, float t){
  float w = fbm(q * 1.6 + t);
  return fbm(q + vec2(w, w * 0.6) * 0.9);
}

float crest(float x, float k){
  return noise(vec2(x * 0.7 + k * 11.3, k * 4.7)) * 0.7 + (1.0 - abs(2.0 * noise(vec2(x * 1.9 - k * 3.1, k * 9.2)) - 1.0)) * 0.3;
}

// a gull seen from far off: two curved wings that beat
float bird(vec2 q, float flap){
  float ax = abs(q.x);
  float wing = ax * flap - ax * ax * 0.85;
  return smoothstep(0.1, 0.03, abs(q.y - wing)) * smoothstep(1.0, 0.75, ax);
}

void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float asp = uRes.x / uRes.y;
  vec2 p = vec2(uv.x * asp, uv.y);
  vec2 m = uMouse - 0.5;
  vec2 mp = vec2(uMouse.x * asp, uMouse.y);
  float t = uTime;

  // the whole scene leans a little with the pointer, like a camera on a slow head
  p += m * vec2(0.018, 0.012);
  float hz = 0.4;
  vec2 dm = p - mp;
  float gust = exp(-dot(dm, dm) * 6.0);

  // sky: ember at the horizon, rose, then a soft evening blue
  float sy = clamp((p.y - hz) / (1.0 - hz), 0.0, 1.0);
  vec3 sky = mix(vec3(1.0, 0.76, 0.46), vec3(0.99, 0.62, 0.52), smoothstep(0.0, 0.26, sy));
  sky = mix(sky, vec3(0.86, 0.66, 0.8), smoothstep(0.16, 0.52, sy));
  sky = mix(sky, vec3(0.62, 0.74, 0.95), smoothstep(0.42, 1.0, sy));

  vec2 sun = vec2(asp * (0.5 + m.x * 0.03), hz + 0.045);
  float sd = length(p - sun);
  sky += vec3(1.0, 0.5, 0.2) * exp(-sd * 3.0) * 0.55;
  sky += vec3(1.0, 0.8, 0.5) * exp(-sd * 9.0) * 0.5;
  sky = mix(sky, vec3(1.0, 0.97, 0.86), smoothstep(0.075, 0.068, sd));

  // two decks of cloud, lit on their undersides by the low sun
  vec3 col = sky;
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    vec2 q = vec2(p.x * (0.8 + fi * 0.7) + t * (0.01 + fi * 0.008) + m.x * (0.06 + fi * 0.08), p.y * (2.8 + fi * 1.9) + fi * 4.0);
    float dens = cloud(q, t * 0.008) - gust * 0.1;
    float mask = smoothstep(0.5, 0.67, dens) * smoothstep(hz + 0.04 + fi * 0.05, hz + 0.3, p.y);
    float under = clamp((cloud(q + vec2(0.0, 0.12), t * 0.008) - dens) * 5.0 + 0.5, 0.0, 1.0);
    vec3 top = mix(vec3(0.78, 0.6, 0.76), vec3(0.74, 0.76, 0.93), sy);
    vec3 belly = mix(vec3(1.0, 0.62, 0.4), vec3(1.0, 0.86, 0.8), sy);
    vec3 cc = mix(top, belly, under) + vec3(1.0, 0.55, 0.25) * exp(-sd * 3.4) * 0.3;
    col = mix(col, cc, mask * (0.92 - fi * 0.14));
  }

  // gulls crossing the sky
  for (int k = 0; k < 7; k++) {
    float fk = float(k);
    float h = hash(vec2(fk, 3.0));
    float h2 = hash(vec2(fk, 8.0));
    float size = 0.011 + 0.013 * hash(vec2(fk, 5.0));
    vec2 pos = vec2(fract(t * 0.018 * (0.7 + h) + h2) * (asp + 0.4) - 0.2,
      0.6 + 0.26 * h + sin(t * 0.6 + h * 9.0) * 0.012);
    float flap = 0.2 + 0.8 * sin(t * (5.0 + 3.0 * h) + h * 20.0);
    col = mix(col, vec3(0.2, 0.14, 0.22), bird((p - pos) / size, flap) * 0.8);
  }

  // the sea: sky colour laid flat, small waves, and the sun's road across it
  if (p.y < hz) {
    float d = (hz - p.y) / hz;
    float z = 1.0 / (d + 0.06);
    vec2 wq = vec2((p.x - sun.x) * z, z);
    float wave = sin(wq.y * 5.0 + fbm(wq * vec2(1.2, 0.35) + t * 0.25) * 7.0 - t * 1.1);
    vec3 sea = mix(vec3(0.98, 0.66, 0.46), vec3(0.34, 0.44, 0.64), smoothstep(0.0, 0.7, d));
    sea += wave * 0.035;
    float road = smoothstep(0.035 + d * 0.3, 0.0, abs(p.x - sun.x));
    float spark = pow(noise(vec2(p.x * 80.0 * (1.0 - d * 0.6), wq.y * 9.0 - t * 2.0)), 2.0);
    sea += vec3(1.0, 0.82, 0.55) * road * (0.25 + 0.75 * spark) * (0.5 + 0.5 * wave) * 0.9;
    // the pointer skims light off the water under it
    sea += vec3(1.0, 0.9, 0.7) * gust * spark * 0.6;
    sea = mix(sea, vec3(1.0, 0.8, 0.6), smoothstep(0.04, 0.0, d) * 0.5);
    col = sea;
  }

  // dunes in the foreground, one behind the other
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float x = p.x + m.x * (0.05 + fi * 0.06);
    float hgt = 0.11 - fi * 0.075 + crest(x, fi + 1.0) * (0.11 + fi * 0.03);
    float xs = x - (hgt - p.y) * 1.4;
    float slope = (crest(xs + 0.03, fi + 1.0) - crest(xs - 0.03, fi + 1.0)) / 0.06;
    vec3 dune = mix(vec3(0.5, 0.29, 0.24), vec3(0.95, 0.66, 0.42), smoothstep(-0.7, 0.7, slope * sign(sun.x - x)));
    dune = mix(dune, dune * vec3(0.72, 0.6, 0.66), fi * 0.6);
    dune *= 1.0 + sin((p.y - hgt) * 300.0 + fbm(vec2(x * 5.0, fi)) * 14.0) * 0.03;
    dune += vec3(1.0, 0.8, 0.55) * smoothstep(0.01, 0.0, hgt - p.y) * 0.25;
    col = mix(col, dune, smoothstep(hgt + 0.003, hgt - 0.003, p.y));
  }

  // motes of light in the air; they gather and brighten around the pointer
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float sc = 9.0 + fi * 7.0;
    vec2 q = p * sc + vec2(t * (0.08 + fi * 0.05), -t * (0.12 + fi * 0.06));
    vec2 id = floor(q);
    float h = hash(id + fi * 13.0);
    if (h > 0.62) {
      vec2 f = fract(q) - 0.5 - (vec2(hash(id + 2.0), hash(id + 5.0)) - 0.5) * 0.6;
      float r = 0.03 + 0.05 * hash(id + 7.0) + gust * 0.05;
      float tw = 0.5 + 0.5 * sin(t * (1.0 + h * 2.0) + h * 50.0);
      col += vec3(1.0, 0.86, 0.6) * smoothstep(r, 0.0, length(f)) * tw * (0.1 + gust * 0.55);
    }
  }

  col *= 0.97 + 0.06 * fbm(vec2(p.x * 30.0, p.y * 7.0));
  col += (hash(gl_FragCoord.xy) - 0.5) * 0.024;
  gl_FragColor = vec4(col, 1.0);
}
`;

/**
 * Dark theme: thin branches grow in from the edges of the screen, then sit still.
 * A second canvas lights the twigs near the pointer like a current running
 * through them, and a click sends a pulse out along everything it reaches.
 */
function useBranches(baseRef: RefObject<HTMLCanvasElement | null>, glowRef: RefObject<HTMLCanvasElement | null>) {
  useEffect(() => {
    const base = baseRef.current;
    const glow = glowRef.current;
    const bctx = base?.getContext("2d");
    const gctx = glow?.getContext("2d");
    if (!base || !glow || !bctx || !gctx) return;

    const root = document.documentElement;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const CELL = 80;
    const MAX = 30000;
    const R15 = Math.PI / 12;

    let w = 0;
    let h = 0;
    let cols = 1;
    let segs: number[] = [];
    let depth: number[] = [];
    let buckets = new Map<number, number[]>();
    let steps: Array<() => void> = [];
    let raf = 0;
    let lastGrow = 0;
    let grownFor = "";
    let glowLive = 0;
    const pointer = { x: -9999, y: -9999, at: -1e9 };

    const step = (x: number, y: number, rad: number, counter: { n: number }) => {
      if (segs.length >= MAX * 4) return;
      const len = Math.random() * 6;
      counter.n += 1;
      const nx = x + len * Math.cos(rad);
      const ny = y + len * Math.sin(rad);
      bctx.beginPath();
      bctx.moveTo(x, y);
      bctx.lineTo(nx, ny);
      bctx.stroke();
      const mx = (x + nx) / 2;
      const my = (y + ny) / 2;
      if (mx >= 0 && my >= 0 && mx < w && my < h) {
        const key = Math.floor(my / CELL) * cols + Math.floor(mx / CELL);
        let bucket = buckets.get(key);
        if (!bucket) buckets.set(key, (bucket = []));
        bucket.push(segs.length);
        depth[segs.length / 4] = counter.n;
        segs.push(x, y, nx, ny);
      }
      if (nx < -100 || nx > w + 100 || ny < -100 || ny > h + 100) return;
      const r1 = rad + Math.random() * R15;
      const r2 = rad - Math.random() * R15;
      const rate = counter.n <= 30 ? 0.8 : 0.5;
      if (Math.random() < rate) steps.push(() => step(nx, ny, r1, counter));
      if (Math.random() < rate) steps.push(() => step(nx, ny, r2, counter));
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
      segs = [];
      depth = [];
      buckets = new Map();
      const any = () => Math.random() * 0.9 + 0.05;
      const turn = () => Math.random() * Math.PI * 2;
      // roots on every edge, plus a few that start out in the open so the middle is never bare
      steps = [
        () => step(any() * w, -5, Math.PI / 2, { n: 0 }),
        () => step(any() * w, h + 5, -Math.PI / 2, { n: 0 }),
        () => step(w * 0.5 + (Math.random() - 0.5) * w * 0.3, h * 0.45, turn(), { n: 0 }),
        () => step(w * 0.5 + (Math.random() - 0.5) * w * 0.3, h * 0.2, turn(), { n: 0 }),
      ];
      if (w >= 640) {
        steps.push(
          () => step(-5, any() * h, 0, { n: 0 }),
          () => step(w + 5, any() * h, Math.PI, { n: 0 }),
          () => step(any() * w, -5, Math.PI / 2, { n: 0 }),
          () => step(any() * w, h + 5, -Math.PI / 2, { n: 0 }),
          () => step(-5, any() * h, 0, { n: 0 }),
          () => step(w + 5, any() * h, Math.PI, { n: 0 }),
          () => step(w * 0.25, h * 0.6, turn(), { n: 0 }),
          () => step(w * 0.75, h * 0.6, turn(), { n: 0 }),
          () => step(w * 0.3, h * 0.25, turn(), { n: 0 }),
          () => step(w * 0.7, h * 0.3, turn(), { n: 0 }),
        );
      }
      grownFor = w + "x" + h;
      if (reduced) {
        for (let i = 0; i < 6000 && steps.length; i++) advance();
        steps = [];
      }
    };

    /**
     * Stroke the twigs inside a region. "wave" picks only the segments a travelling
     * crest is passing over, which is what makes the light look like it is flowing
     * along a wire rather than just switched on.
     */
    const strokeTwigs = (
      x0: number, y0: number, x1: number, y1: number,
      pick: (mx: number, my: number, i: number) => boolean,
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
          for (const i of bucket) {
            if (!pick((segs[i] + segs[i + 2]) / 2, (segs[i + 1] + segs[i + 3]) / 2, i / 4)) continue;
            gctx.moveTo(segs[i], segs[i + 1]);
            gctx.lineTo(segs[i + 2], segs[i + 3]);
          }
        }
      }
      gctx.strokeStyle = style;
      gctx.lineWidth = width;
      gctx.stroke();
    };

    let hovered: Element | null = null;
    let hoverTint = "190 205 255";
    const toRgb = (value: string) => {
      const hex = value.trim().replace("#", "");
      if (hex.length !== 6) return "190 205 255";
      return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(" ");
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!root.classList.contains("dark")) return;
      if (grownFor !== window.innerWidth + "x" + window.innerHeight && now - lastGrow > 400) {
        lastGrow = now;
        start();
      }
      if (steps.length && now - lastGrow > 22) {
        lastGrow = now;
        advance();
      }

      const card = document.querySelector(".tile:hover");
      if (card !== hovered) {
        hovered = card;
        if (card) hoverTint = toRgb(getComputedStyle(card).getPropertyValue("--tint"));
      }
      const active = now - pointer.at < 2200 || hovered !== null;
      if (!active && glowLive <= 0) return;
      glowLive = active ? 30 : glowLive - 1;

      // fade what was drawn before; nothing is ever allowed to build up into a glare
      gctx.globalCompositeOperation = "destination-out";
      gctx.fillStyle = "rgba(0, 0, 0, 0.22)";
      gctx.fillRect(0, 0, w, h);
      gctx.globalCompositeOperation = "source-over";

      // Light runs along each branch from root to tip, in short coloured dashes.
      // It follows the wood, so it never reads as rings spreading from the pointer.
      const flow = now * 0.03;
      const dash = (i: number, lane: number) => {
        const along = (((depth[i] - flow) % 54) + 54) % 54;
        return along < 6 && Math.floor((depth[i] - flow) / 54 + 1e4) % 3 === lane;
      };
      const lanes = ["150 200 255", "186 160 255", "130 232 208"];

      if (now - pointer.at < 2200 && !hovered) {
        const fade = Math.min(1, (2200 - (now - pointer.at)) / 800);
        const R = 170;
        const px = pointer.x;
        const py = pointer.y;
        const near = (mx: number, my: number) => Math.hypot(mx - px, my - py) < R;
        strokeTwigs(px - R, py - R, px + R, py + R, near, "rgba(170 200 255 / " + 0.06 * fade + ")", 1);
        lanes.forEach((rgb, lane) => {
          strokeTwigs(px - R, py - R, px + R, py + R, (mx, my, i) => near(mx, my) && dash(i, lane), "rgba(" + rgb + " / " + 0.5 * fade + ")", 1.15);
        });
      }

      // a hovered card wakes the twigs running under and around it, in its own colour
      if (hovered) {
        const rect = hovered.getBoundingClientRect();
        const pad = 38;
        const inside = (mx: number, my: number) =>
          mx > rect.left - pad && mx < rect.right + pad && my > rect.top - pad && my < rect.bottom + pad;
        strokeTwigs(rect.left - pad, rect.top - pad, rect.right + pad, rect.bottom + pad, inside, "rgba(" + hoverTint + " / 0.07)", 1);
        strokeTwigs(rect.left - pad, rect.top - pad, rect.right + pad, rect.bottom + pad,
          (mx, my, i) => inside(mx, my) && (dash(i, 0) || dash(i, 1) || dash(i, 2)), "rgba(" + hoverTint + " / 0.45)", 1.15);
      }
    };

    const onMove = (e: PointerEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.at = performance.now();
    };
    const onDown = onMove;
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

type Butterfly = { el: HTMLSpanElement; x: number; y: number; vx: number; vy: number; seed: number };

export function SceneCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const flockRef = useRef<HTMLDivElement>(null);
  const branchRef = useRef<HTMLCanvasElement>(null);
  const glowRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  // the clip only plays while the light theme is showing
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const root = document.documentElement;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const sync = () => {
      if (root.classList.contains("dark") || reduced || document.hidden) video.pause();
      else video.play().catch(() => {});
    };
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    document.addEventListener("visibilitychange", sync);
    // show the clip as soon as a frame is ready (a still frame, under reduced motion)
    const live = () => video.setAttribute("data-live", "true");
    video.addEventListener("loadeddata", live, { once: true });
    video.addEventListener("playing", live, { once: true });
    if (video.readyState >= 2) live();
    // loop only the bright part of the clip, with a short dip so the cut is not seen
    const end = profile.lightVideoLoopEnd;
    let rewinding = false;
    const onTime = () => {
      if (!end || rewinding || video.currentTime < end - 0.7) return;
      rewinding = true;
      video.style.opacity = "0.25";
      window.setTimeout(() => {
        video.currentTime = 0;
        video.style.opacity = "";
        rewinding = false;
      }, 650);
    };
    video.addEventListener("timeupdate", onTime);
    sync();
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  useBranches(branchRef, glowRef);

  useEffect(() => {
    const canvas = canvasRef.current;
    const flock = flockRef.current;
    if (!canvas || !flock) return;

    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
    if (!gl) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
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
      return {
        program,
        uRes: gl.getUniformLocation(program, "uRes"),
        uTime: gl.getUniformLocation(program, "uTime"),
        uMouse: gl.getUniformLocation(program, "uMouse"),
        uScroll: gl.getUniformLocation(program, "uScroll"),
        uShoot: gl.getUniformLocation(program, "uShoot"),
      };
    };
    const programs = { dark: build(NEBULA), light: build(SUNSET) };
    if (!programs.dark || !programs.light) return;

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // a frozen frame (reduced motion) should not catch a shooting star mid-flight
    let time = reduced ? 2 : 0;
    let isDark = root.classList.contains("dark");
    let quality = 0.6;
    let dirty = true;
    const resize = () => {
      const w = Math.max(window.innerWidth, 1);
      // the night sky is cheap and needs sharp stars; the painting is heavier and likes softness
      const scale = isDark ? Math.min(1, 1600 / w) : Math.min(quality, 1100 / w);
      canvas.width = Math.max(2, Math.round(window.innerWidth * scale));
      canvas.height = Math.max(2, Math.round(window.innerHeight * scale));
      gl.viewport(0, 0, canvas.width, canvas.height);
      dirty = true;
    };

    const target = { x: 0.62, y: 0.6 };
    const mouse = { x: 0.62, y: 0.6 };
    let pointerPx = { x: window.innerWidth * 0.6, y: window.innerHeight * 0.4 };
    let lastInput = -1e9;
    const setTarget = (x: number, y: number) => {
      target.x = x / window.innerWidth;
      target.y = 1 - y / window.innerHeight;
      pointerPx = { x, y };
      root.style.setProperty("--px", (target.x - 0.5).toFixed(3));
      root.style.setProperty("--py", (0.5 - target.y).toFixed(3));
      lastInput = performance.now();
      dirty = true;
    };
    const onPointer = (e: PointerEvent) => setTarget(e.clientX, e.clientY);
    const shoot = { x: 0, y: 0, at: -100 };
    const onDown = (e: PointerEvent) => {
      shoot.x = e.clientX / window.innerWidth;
      shoot.y = 1 - e.clientY / window.innerHeight;
      shoot.at = time;
      scatterAt = performance.now();
      setTarget(e.clientX, e.clientY);
    };
    const onTouch = (e: TouchEvent) => e.touches[0] && setTarget(e.touches[0].clientX, e.touches[0].clientY);
    const onScroll = () => {
      dirty = true;
    };

    const themeObserver = new MutationObserver(() => {
      isDark = root.classList.contains("dark");
      resize();
    });
    themeObserver.observe(root, { attributes: true, attributeFilter: ["class"] });

    /* butterflies: a small flock that drifts and is drawn toward the pointer */
    const count = window.innerWidth < 768 ? 4 : 8;
    const butterflies: Butterfly[] = Array.from(flock.children)
      .slice(0, count)
      .map((el, i) => ({
        el: el as HTMLSpanElement,
        x: window.innerWidth * (0.15 + ((i * 0.37) % 0.7)),
        y: window.innerHeight * (0.2 + ((i * 0.23) % 0.5)),
        vx: 0,
        vy: 0,
        seed: i * 1.7 + 0.5,
      }));
    Array.from(flock.children)
      .slice(count)
      .forEach((el) => ((el as HTMLElement).style.display = "none"));

    let flockPlaced = false;
    let scatterAt = 0;
    const moveFlock = (time: number, dt: number) => {
      const chasing = performance.now() - lastInput < 4000;
      for (const b of butterflies) {
        const wanderX = window.innerWidth * (0.5 + 0.42 * Math.sin(time * 0.11 * (1 + b.seed * 0.13) + b.seed * 3));
        const wanderY = window.innerHeight * (0.42 + 0.3 * Math.cos(time * 0.09 * (1 + b.seed * 0.1) + b.seed * 5));
        const orbit = 46 + b.seed * 16;
        const goalX = chasing ? pointerPx.x + Math.cos(time * 0.9 + b.seed * 2.4) * orbit : wanderX;
        const goalY = chasing ? pointerPx.y + Math.sin(time * 1.1 + b.seed * 2.4) * orbit * 0.7 : wanderY;
        b.vx += ((goalX - b.x) * 0.9 + Math.sin(time * 3.1 + b.seed * 9) * 70) * dt;
        b.vy += ((goalY - b.y) * 0.9 + Math.cos(time * 2.7 + b.seed * 7) * 70) * dt;
        // too close and they startle away
        const fx = b.x - pointerPx.x;
        const fy = b.y - pointerPx.y;
        const fd = Math.hypot(fx, fy) || 1;
        if (fd < 70) {
          b.vx += (fx / fd) * (70 - fd) * 60 * dt;
          b.vy += (fy / fd) * (70 - fd) * 60 * dt;
        }
        if (scatterAt > 0 && performance.now() - scatterAt < 60) {
          b.vx += (fx / fd) * 900 + Math.sin(b.seed * 12) * 200;
          b.vy += (fy / fd) * 900 - 250;
        }
        const damp = Math.exp(-dt * 1.6);
        b.vx *= damp;
        b.vy *= damp;
        if (dt === 0) {
          b.x = wanderX;
          b.y = wanderY;
        }
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        const tilt = Math.max(-35, Math.min(35, b.vx * 0.12));
        const flip = b.vx < 0 ? -1 : 1;
        b.el.style.transform = `translate3d(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px, 0) rotate(${tilt.toFixed(1)}deg) scale(${(flip * (0.8 + (b.seed % 1) * 0.5)).toFixed(2)}, ${(0.8 + (b.seed % 1) * 0.5).toFixed(2)})`;
      }
    };

    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let frames = 0;
    let cost = 0;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;

      if (!isDark && (!reduced || !flockPlaced)) {
        moveFlock(reduced ? 40 : now / 1000, reduced ? 0 : dt);
        flockPlaced = true;
      }

      acc += dt;
      if (acc < 1 / 32) return;
      if (reduced && !dirty) {
        acc = 0;
        return;
      }
      dirty = false;
      if (!reduced) time += acc;
      acc = 0;

      const ease = reduced ? 1 : 0.07;
      mouse.x += (target.x - mouse.x) * ease;
      mouse.y += (target.y - mouse.y) * ease;

      if (!isDark && videoRef.current?.dataset.live) return;
      const start = performance.now();
      const prog = isDark ? programs.dark! : programs.light!;
      gl.useProgram(prog.program);
      gl.uniform2f(prog.uRes, canvas.width, canvas.height);
      gl.uniform1f(prog.uTime, time);
      gl.uniform2f(prog.uMouse, mouse.x, mouse.y);
      gl.uniform1f(prog.uScroll, window.scrollY / Math.max(window.innerHeight, 1));
      if (prog.uShoot) gl.uniform3f(prog.uShoot, shoot.x, shoot.y, shoot.at);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // A struggling machine gets a smaller canvas instead of a slow page.
      if (!isDark && frames < 40) {
        gl.finish();
        cost += performance.now() - start;
        frames++;
        if (frames === 40 && cost / 40 > 14 && quality > 0.35) {
          quality = 0.35;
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
    window.addEventListener("scroll", onScroll, { passive: true });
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
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <>
      <canvas ref={canvasRef} className="scene-canvas" aria-hidden="true" />
      {profile.lightVideo ? (
        <>
          <video ref={videoRef} className="scene-video" muted loop playsInline preload="auto" aria-hidden="true">
            {profile.lightVideoSmall ? <source src={profile.lightVideoSmall} media="(max-width: 768px)" type="video/mp4" /> : null}
            {profile.lightVideoLarge ? <source src={profile.lightVideoLarge} media="(min-width: 1600px)" type="video/mp4" /> : null}
            <source src={profile.lightVideo} type="video/mp4" />
          </video>
          <div className="scene-video-light" aria-hidden="true" />
        </>
      ) : null}
      <canvas ref={branchRef} className="scene-branches" aria-hidden="true" />
      <canvas ref={glowRef} className="scene-branches scene-branches-glow" aria-hidden="true" />
      <div ref={flockRef} hidden />
    </>
  );
}
