"use client";

import { type RefObject, useEffect, useRef } from "react";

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
// height of one dune crest line
float crest(float x, float fi){
  float n = noise(vec2(x * (0.55 + fi * 0.3) + fi * 11.3, fi * 4.7));
  float n2 = noise(vec2(x * (1.7 + fi * 0.6) - fi * 3.1, fi * 9.2));
  float ridge = 1.0 - abs(2.0 * n2 - 1.0);
  return n * 0.72 + ridge * 0.28;
}

void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float asp = uRes.x / uRes.y;
  vec2 p = vec2(uv.x * asp, uv.y);
  vec2 m = uMouse - 0.5;
  vec2 mp = vec2(uMouse.x * asp, uMouse.y);
  float t = uTime;

  // heat shimmer low over the sand
  float shimmer = (fbm(vec2(p.x * 9.0, p.y * 30.0 - t * 0.5)) - 0.5) * 0.004 * smoothstep(0.6, 0.3, p.y);
  vec2 bp = p + vec2(shimmer, 0.0);
  float y = bp.y;

  // desert sky: bleached at the horizon, dusty amber above, a thin cool top
  vec3 sky = mix(vec3(1.0, 0.93, 0.8), vec3(0.98, 0.8, 0.58), smoothstep(0.42, 0.7, y));
  sky = mix(sky, vec3(0.86, 0.72, 0.6), smoothstep(0.66, 0.9, y));
  sky = mix(sky, vec3(0.72, 0.7, 0.68), smoothstep(0.86, 1.1, y));

  // a huge pale sun hanging in the dust, with a smaller companion
  vec2 sun = vec2(asp * (0.66 + m.x * 0.04), 0.6 + m.y * 0.03);
  float sd = length(bp - sun);
  sky += vec3(1.0, 0.72, 0.4) * exp(-sd * 2.2) * 0.42;
  sky = mix(sky, vec3(1.0, 0.98, 0.9), smoothstep(0.15, 0.142, sd) * 0.92);
  vec2 moon = vec2(asp * (0.2 + m.x * 0.02), 0.8 + m.y * 0.015);
  sky = mix(sky, vec3(0.99, 0.93, 0.84), smoothstep(0.034, 0.03, length(bp - moon)) * 0.7);

  // high dust drifting across the sun
  float haze = fbm(vec2(bp.x * 1.1 - t * 0.012, bp.y * 5.0));
  sky = mix(sky, vec3(1.0, 0.88, 0.7), smoothstep(0.45, 0.8, haze) * 0.28 * smoothstep(0.35, 0.6, y));

  // the pointer is a warm gust: it lights and stirs what is near it
  vec2 dm = bp - mp;
  float gust = exp(-dot(dm, dm) * 6.0);

  vec3 col = sky;

  // far mesas, almost lost in the haze
  float mesa = 0.47 + (floor(fbm(vec2(bp.x * 1.6 + 3.0, 1.0)) * 5.0) / 5.0 - 0.4) * 0.08;
  col = mix(col, vec3(0.9, 0.72, 0.56), smoothstep(mesa + 0.003, mesa - 0.003, y) * 0.75);

  // five ranks of dunes: a lit face, a shadowed face and a sharp crest between them
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float x = bp.x + m.x * (0.03 + fi * 0.05);
    float amp = 0.07 + fi * 0.03;
    float base = 0.4 - fi * 0.085;
    float hgt = base + crest(x, fi) * amp;
    // slip faces lean away from the crest, so light and shadow meet on a diagonal
    float xs = x - (hgt - y) * (1.6 - fi * 0.2) + (fbm(vec2(x * 2.0, y * 6.0 + fi)) - 0.5) * 0.12;
    float slope = (crest(xs + 0.03, fi) - crest(xs - 0.03, fi)) / 0.06;
    float depth = fi / 4.0;
    vec3 lit = mix(vec3(0.97, 0.8, 0.6), vec3(0.93, 0.6, 0.3), depth);
    vec3 shade = mix(vec3(0.84, 0.66, 0.52), vec3(0.5, 0.26, 0.14), depth);
    float face = smoothstep(-0.7, 0.7, -slope);
    vec3 dune = mix(shade, lit, face);
    // wind ripples following the slope
    float rip = sin((y - hgt) * (260.0 + fi * 60.0) + fbm(vec2(x * 5.0, fi)) * 14.0 + slope * 6.0);
    dune *= 1.0 + rip * 0.035 * depth;
    // faces darken as they fall away from the crest; the crest itself catches light
    dune *= 1.0 - smoothstep(0.0, 0.24, hgt - y) * 0.2;
    dune += vec3(1.0, 0.86, 0.62) * smoothstep(0.012, 0.0, hgt - y) * 0.2 * face;
    dune += vec3(1.0, 0.78, 0.5) * gust * 0.16;
    col = mix(col, dune, smoothstep(hgt + 0.003, hgt - 0.003, y));
    // sand lifting off each crest
    float plume = fbm(vec2(x * 3.0 - t * (0.1 + fi * 0.04), y * 9.0 + fi));
    col = mix(col, vec3(1.0, 0.9, 0.74), smoothstep(0.5, 0.85, plume) * smoothstep(0.05, 0.0, abs(y - hgt - 0.012)) * (0.3 + gust));
  }

  // blown sand, thicker and brighter where the pointer stirs it
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    vec2 q = vec2(p.x * (26.0 + fi * 20.0) - t * (2.2 + fi * 1.4) + p.y * 5.0, p.y * (180.0 + fi * 90.0));
    float h = hash(vec2(floor(q.y), fi * 3.0 + 1.0));
    float streak = smoothstep(0.985 - gust * 0.05, 1.0, fract(q.x * 0.11 + h * 31.0)) * step(0.7 - gust * 0.3, h);
    col += vec3(1.0, 0.93, 0.8) * streak * (0.12 + gust * 0.3) * smoothstep(0.75, 0.2, p.y);
  }

  // spice: glints that only show around the pointer
  vec2 gq = gl_FragCoord.xy / (uRes.y / 260.0);
  float gh = hash(floor(gq));
  col += vec3(1.0, 0.86, 0.5) * step(0.94, gh) * gust * (0.5 + 0.5 * sin(t * 6.0 + gh * 90.0)) * 0.7
    * smoothstep(0.5, 0.1, length(fract(gq) - 0.5));

  // painted finish: soft brush grain
  col *= 0.97 + 0.06 * fbm(vec2(p.x * 30.0, p.y * 7.0));
  col += (hash(gl_FragCoord.xy) - 0.5) * 0.026;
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
    const MAX = 14000;
    const R15 = Math.PI / 12;

    let w = 0;
    let h = 0;
    let cols = 1;
    let segs: number[] = [];
    let buckets = new Map<number, number[]>();
    let steps: Array<() => void> = [];
    let raf = 0;
    let lastGrow = 0;
    let grownFor = "";
    let glowLive = 0;
    const pointer = { x: -9999, y: -9999, at: -1e9 };
    const pulses: Array<{ x: number; y: number; at: number }> = [];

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
      bctx.strokeStyle = "rgba(255, 255, 255, 0.13)";
      segs = [];
      buckets = new Map();
      const mid = () => Math.random() * 0.6 + 0.2;
      steps = [
        () => step(mid() * w, -5, Math.PI / 2, { n: 0 }),
        () => step(mid() * w, h + 5, -Math.PI / 2, { n: 0 }),
      ];
      if (w >= 640) {
        steps.push(
          () => step(-5, mid() * h, 0, { n: 0 }),
          () => step(w + 5, mid() * h, Math.PI, { n: 0 }),
          () => step(mid() * w, -5, Math.PI / 2, { n: 0 }),
          () => step(w + 5, mid() * h, Math.PI, { n: 0 }),
        );
      }
      grownFor = w + "x" + h;
      if (reduced) {
        for (let i = 0; i < 6000 && steps.length; i++) advance();
        steps = [];
      }
    };

    const strokeRing = (cx: number, cy: number, inner: number, outer: number, style: string, width: number, blur: number, keep: number) => {
      gctx.beginPath();
      const c0 = Math.max(0, Math.floor((cx - outer) / CELL));
      const c1 = Math.min(cols - 1, Math.floor((cx + outer) / CELL));
      const r0 = Math.max(0, Math.floor((cy - outer) / CELL));
      const r1 = Math.floor((cy + outer) / CELL);
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const bucket = buckets.get(r * cols + c);
          if (!bucket) continue;
          for (const i of bucket) {
            const d = Math.hypot((segs[i] + segs[i + 2]) / 2 - cx, (segs[i + 1] + segs[i + 3]) / 2 - cy);
            if (d < inner || d >= outer || Math.random() > keep) continue;
            gctx.moveTo(segs[i], segs[i + 1]);
            gctx.lineTo(segs[i + 2], segs[i + 3]);
          }
        }
      }
      gctx.strokeStyle = style;
      gctx.lineWidth = width;
      gctx.shadowBlur = blur;
      gctx.stroke();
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

      const active = now - pointer.at < 2600 || pulses.length > 0;
      if (!active && glowLive <= 0) return;
      glowLive = active ? 40 : glowLive - 1;

      // let the last frame's light decay, then add this frame's
      gctx.globalCompositeOperation = "destination-out";
      gctx.shadowBlur = 0;
      gctx.fillStyle = "rgba(0, 0, 0, 0.11)";
      gctx.fillRect(0, 0, w, h);
      gctx.globalCompositeOperation = "lighter";

      const hue = 200 + 55 * Math.sin(now / 2100);
      gctx.shadowColor = "hsl(" + hue + " 100% 60%)";
      if (now - pointer.at < 2600) {
        const fade = Math.min(1, (2600 - (now - pointer.at)) / 900);
        strokeRing(pointer.x, pointer.y, 110, 190, "hsla(" + hue + " 100% 62% / " + 0.1 * fade + ")", 1, 0, 0.8);
        strokeRing(pointer.x, pointer.y, 55, 110, "hsla(" + hue + " 100% 68% / " + 0.26 * fade + ")", 1.2, 6, 0.75);
        strokeRing(pointer.x, pointer.y, 0, 55, "hsla(" + (hue - 15) + " 100% 86% / " + 0.8 * fade + ")", 1.5, 14, 0.55);
      }
      for (let i = pulses.length - 1; i >= 0; i--) {
        const age = now - pulses[i].at;
        if (age > 1300) {
          pulses.splice(i, 1);
          continue;
        }
        const radius = age * 0.62;
        strokeRing(pulses[i].x, pulses[i].y, Math.max(0, radius - 34), radius, "hsla(" + (hue + 40) + " 100% 78% / " + (1 - age / 1300) * 0.85 + ")", 1.5, 12, 0.85);
      }
    };

    const onMove = (e: PointerEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.at = performance.now();
    };
    const onDown = (e: PointerEvent) => {
      onMove(e);
      pulses.push({ x: e.clientX, y: e.clientY, at: performance.now() });
      if (pulses.length > 3) pulses.shift();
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

type Butterfly = { el: HTMLSpanElement; x: number; y: number; vx: number; vy: number; seed: number };

export function SceneCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const flockRef = useRef<HTMLDivElement>(null);
  const branchRef = useRef<HTMLCanvasElement>(null);
  const glowRef = useRef<HTMLCanvasElement>(null);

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
      <canvas ref={branchRef} className="scene-branches" aria-hidden="true" />
      <canvas ref={glowRef} className="scene-branches scene-branches-glow" aria-hidden="true" />
      <div ref={flockRef} className="sky-flock" aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => (
          <span key={i} className={`bfly bfly-${i % 4}`}>
            <svg viewBox="0 0 56 44" width="56" height="44">
              {[0, 1].map((side) => (
                <g key={side} transform={side ? "translate(56 0) scale(-1 1)" : undefined}>
                  <g className="bfly-wing">
                    <path className="bfly-fore" d="M28 21C24 9 14 1 6 3 0 5 1 15 6 20c5 4 14 4 22 1Z" />
                    <path className="bfly-hind" d="M28 22c-9 0-17 4-17 11 0 6 6 9 11 5 4-3 6-10 6-16Z" />
                    <path className="bfly-vein" d="M28 21 9 6M28 21 5 13M28 21 12 19M28 22 14 34M28 22 21 38" />
                    <path className="bfly-spot" d="M5 6h.01M3.5 10h.01M4 14.5h.01M7 18.5h.01M12 35h.01M15.5 38h.01M19.5 39h.01" />
                  </g>
                </g>
              ))}
              <path className="bfly-body" d="M28 13v20" />
              <path className="bfly-feeler" d="M28 13c-1-5-4-8-7-9M28 13c1-5 4-8 7-9" />
            </svg>
          </span>
        ))}
      </div>
    </>
  );
}
