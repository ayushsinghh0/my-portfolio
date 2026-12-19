"use client";

import { useEffect, useRef } from "react";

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
void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  vec2 m = (uMouse - 0.5) * vec2(uRes.x / uRes.y, 1.0);

  // near-black with a barely-there neutral haze so it never reads as flat
  vec3 col = vec3(0.031, 0.031, 0.031);
  float haze = fbm(uv * 1.25 - m * 0.08 + uTime * 0.008);
  col += vec3(0.012) * smoothstep(0.38, 0.9, haze);

  // the pointer carries a small, quiet pool of light
  float d = length(uv - m);
  float near = exp(-d * d * 10.0);
  col += vec3(0.03) * near;

  // three depths of small, sharp stars that drift against the pointer
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float cell = 15.0 + fi * 11.0;
    vec2 g = (gl_FragCoord.xy - uMouse * uRes * (0.012 + 0.014 * fi)) / cell;
    vec2 id = floor(g);
    float h = hash(id + fi * 31.0);
    if (h > 0.962) {
      vec2 o = (vec2(hash(id + 1.3), hash(id + 7.7)) - 0.5) * 0.7;
      float r = (0.55 + 0.75 * hash(id + 4.1)) / cell;
      float tw = 0.7 + 0.3 * sin(uTime * (0.6 + h * 2.2) + h * 60.0);
      float st = smoothstep(r, r * 0.25, length(fract(g) - 0.5 - o));
      float bright = (0.12 + 0.3 * hash(id + 9.9)) * (1.0 - fi * 0.18);
      col += st * tw * (bright + near * 0.55) * vec3(1.0);
    }
  }

  col *= 1.0 - 0.3 * dot(uv, uv);
  col += (hash(gl_FragCoord.xy + uTime) - 0.5) * 0.008;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}
`;

const SUNSET = `${COMMON}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float asp = uRes.x / uRes.y;
  vec2 p = vec2(uv.x * asp, uv.y);
  vec2 m = uMouse - 0.5;

  // wobble every lookup a little so edges look brushed, not computed
  vec2 w = vec2(fbm(p * 3.0 + uTime * 0.008), fbm(p * 3.0 + 9.3)) - 0.5;
  vec2 bp = p + w * 0.04;
  float y = bp.y;

  vec3 low = vec3(1.0, 0.86, 0.62);
  vec3 mid = vec3(0.99, 0.74, 0.68);
  vec3 high = vec3(0.86, 0.78, 0.92);
  vec3 top = vec3(0.72, 0.78, 0.95);
  vec3 sky = mix(low, mid, smoothstep(0.26, 0.5, y));
  sky = mix(sky, high, smoothstep(0.46, 0.78, y));
  sky = mix(sky, top, smoothstep(0.74, 1.05, y));

  vec2 sun = vec2(asp * (0.8 + m.x * 0.06), 0.4 + m.y * 0.04);
  float sd = length(bp - sun);
  sky += vec3(1.0, 0.5, 0.22) * exp(-sd * 3.0) * 0.5;
  sky = mix(sky, vec3(1.0, 0.96, 0.84), smoothstep(0.078, 0.066, sd));

  // long horizontal cloud strokes, lit warm from below
  float c = fbm(vec2(bp.x * 1.25 + uTime * 0.01 + m.x * 0.08, bp.y * 4.4) + w * 1.6);
  float cm = smoothstep(0.48, 0.7, c) * smoothstep(0.36, 0.6, y);
  vec3 cloudCol = mix(vec3(1.0, 0.82, 0.74), vec3(0.78, 0.6, 0.76), smoothstep(0.5, 0.98, y));
  cloudCol = mix(cloudCol, vec3(1.0, 0.95, 0.88), smoothstep(0.62, 0.82, c));
  vec3 col = mix(sky, cloudCol, cm * 0.86);

  // three hazy ridgelines that slide against each other with the pointer
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float ridge = 0.27 - fi * 0.075
      + (fbm(vec2(bp.x * (1.3 + fi * 0.9) + fi * 7.0 + m.x * (0.03 + fi * 0.05), fi * 3.0)) - 0.5) * (0.17 - fi * 0.025);
    vec3 hc = mix(vec3(0.84, 0.68, 0.76), vec3(0.55, 0.47, 0.64), fi * 0.5);
    hc += (c - 0.5) * 0.07;
    col = mix(col, hc, smoothstep(ridge + 0.005, ridge - 0.005, y));
  }

  // rain: two sheets of slanted streaks
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    vec2 rp = vec2(p.x * (120.0 + fi * 90.0) + p.y * (22.0 + fi * 14.0), p.y * (2.6 + fi) + uTime * (1.3 + fi * 0.6));
    float rid = floor(rp.x);
    float rh = hash(vec2(rid, fi * 7.0 + 1.7));
    float fall = fract(rp.y + rh * 13.0);
    float streak = step(0.8, rh) * smoothstep(0.22, 0.0, fall) * smoothstep(0.45, 0.1, abs(fract(rp.x) - 0.5));
    col += vec3(1.0, 0.98, 0.96) * streak * (0.2 - fi * 0.07);
  }

  // dry-brush texture and canvas grain
  col *= 0.965 + 0.07 * fbm(vec2(p.x * 38.0, p.y * 6.0) + w * 9.0);
  col += (hash(gl_FragCoord.xy) - 0.5) * 0.03;
  gl_FragColor = vec4(col, 1.0);
}
`;

type Butterfly = { el: HTMLSpanElement; x: number; y: number; vx: number; vy: number; seed: number };

export function SceneCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const flockRef = useRef<HTMLDivElement>(null);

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
      };
    };
    const programs = { dark: build(NEBULA), light: build(SUNSET) };
    if (!programs.dark || !programs.light) return;

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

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
        const damp = Math.exp(-dt * 1.6);
        b.vx *= damp;
        b.vy *= damp;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        const tilt = Math.max(-35, Math.min(35, b.vx * 0.12));
        b.el.style.transform = `translate3d(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px, 0) rotate(${tilt.toFixed(1)}deg) scale(${(0.9 + (b.seed % 1) * 0.6).toFixed(2)})`;
      }
    };

    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let time = 0;
    let frames = 0;
    let cost = 0;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;

      if (!reduced && !isDark) moveFlock(now / 1000, dt);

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
      window.removeEventListener("touchmove", onTouch);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <>
      <canvas ref={canvasRef} className="scene-canvas" aria-hidden="true" />
      <div ref={flockRef} className="scene-flock dark:hidden" aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => (
          <span key={i} className={`scene-butterfly scene-butterfly-${i % 4}`}>
            <span className="aot-butterfly-core">
              <span className="aot-bfly-wing aot-bfly-wing-left" />
              <span className="aot-bfly-wing aot-bfly-wing-right" />
              <span className="aot-bfly-body" />
            </span>
          </span>
        ))}
      </div>
    </>
  );
}
