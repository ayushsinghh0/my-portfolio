/*
  The engine behind the light-mode scenes: one full-screen WebGL picture per page, drawn by a fragment shader.
  It owns the parts every scene shares: the canvas and its resolution (softened on slow machines), a noise
  texture made from a fixed seed, the pointer in scene units with how hard it is moving, rings left where it
  crosses water, the eye drifting with it for depth, and the time of day following the scroll. A scene adds
  its own shader and, if it likes, its own moving things through onFrame.

  Scene units: y runs 0 at the bottom of the screen to 1 at the top; x is centred and measured in screen
  heights, shifted by the scene's own view offset so narrow screens still frame the subject.
*/

export const TRAIL = 16;

export const STAGE_HEADER = /* glsl */ `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform sampler2D uNoise;
uniform float uView;
uniform vec2 uLook;
uniform vec4 uPointer;            // x, y in the scene, 1 while the pointer is here, how hard it is moving
uniform vec4 uTrail[${TRAIL}];    // rings: x, y, age in seconds, strength
uniform vec3 uMul;                // the time of day, as a grade over the whole picture
uniform vec3 uAdd;
uniform float uWarm;
uniform float uScroll;

const mat2 ROT = mat2(0.8, 0.6, -0.6, 0.8);

vec4 cell(vec2 c){ return texture2D(uNoise, (c + 0.5) / 256.0); }
float nz(vec2 p){
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return texture2D(uNoise, (i + f + 0.5) / 256.0).r;
}
float fbm3(vec2 p){
  float a = 0.5, v = 0.0;
  for (int i = 0; i < 3; i++) { v += a * nz(p); p = ROT * p * 2.03; a *= 0.5; }
  return v / 0.875;
}
float fbm4(vec2 p){
  float a = 0.5, v = 0.0;
  for (int i = 0; i < 4; i++) { v += a * nz(p); p = ROT * p * 2.03; a *= 0.5; }
  return v / 0.9375;
}
float fbm5(vec2 p){
  float a = 0.5, v = 0.0;
  for (int i = 0; i < 5; i++) { v += a * nz(p); p = ROT * p * 2.03; a *= 0.5; }
  return v / 0.96875;
}
float fall(float a, float b, float x){ return 1.0 - smoothstep(a, b, x); }
// distance from p to the segment a-b, and how far along it p lies
vec2 seg(vec2 p, vec2 a, vec2 b){
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return vec2(length(pa - ba * h), h);
}
vec2 sceneCoord(){ return vec2((gl_FragCoord.x - 0.5 * uRes.x) / uRes.y + uView, gl_FragCoord.y / uRes.y); }
// the last touches every scene shares: the time of day, a soft lens, and a little grain so nothing bands
vec3 finish(vec3 col){
  col = col * uMul + uAdd;
  vec2 uv = gl_FragCoord.xy / uRes;
  col *= 1.0 - 0.15 * pow(clamp(length((uv - 0.5) * vec2(1.0, 0.85)) * 1.3, 0.0, 1.0), 2.4);
  col += (cell(floor(gl_FragCoord.xy)).a - 0.5) * 0.022;
  return col;
}
`;

// ---------------------------------------------------------------- birds, shared by the scenes that have sky

export const BIRDS = 4;

export const BIRDS_GLSL = /* glsl */ `
uniform vec4 uBird[${BIRDS}];     // x, y, wing beat, size
// small birds gliding across the sky; their wings beat when the pointer brushes them
vec3 drawBirds(vec2 s, vec3 c, vec3 ink, float amount){
  for (int i = 0; i < ${BIRDS}; i++) {
    vec4 b = uBird[i];
    vec2 d = s - b.xy;
    if (abs(d.x) > b.w * 1.4 || abs(d.y) > b.w) continue;
    float lift = sin(b.z) * b.w * 0.55;
    vec2 tipL = vec2(-b.w, lift), tipR = vec2(b.w * 0.95, lift * 0.9);
    vec2 midL = vec2(-b.w * 0.45, lift * 0.25 + b.w * 0.12), midR = vec2(b.w * 0.45, lift * 0.25 + b.w * 0.12);
    vec2 a1 = seg(d, vec2(0.0), midL), a2 = seg(d, midL, tipL), a3 = seg(d, vec2(0.0), midR), a4 = seg(d, midR, tipR);
    float th = b.w * 0.07;
    float dd = min(min(a1.x - th, a2.x - th * (1.0 - a2.y * 0.8)), min(a3.x - th, a4.x - th * (1.0 - a4.y * 0.8)));
    dd = min(dd, length(d * vec2(1.0, 1.6)) - th * 1.4);
    c = mix(c, ink, smoothstep(0.0012, 0.0, dd) * amount);
  }
  return c;
}
`;

type Bird = { x: number; y: number; vx: number; vy: number; phase: number; beat: number; size: number; flap: number };

/** a few birds crossing the sky slowly from right to left, between two heights */
export function makeBirds(low: number, high: number, size = 0.009) {
  const rand = Math.random;
  const birds: Bird[] = Array.from({ length: BIRDS }, (_, i) => ({
    x: 0.1 + i * 0.3 + rand() * 0.12, y: low + rand() * (high - low), vx: -(0.014 + rand() * 0.008), vy: 0,
    phase: rand() * 6.28, beat: 0, size: size * (0.85 + rand() * 0.4), flap: rand() * 3,
  }));
  const data = new Float32Array(BIRDS * 4);
  // a slow glide with now and then a few wing beats; brushed by the pointer, a bird beats its wings and climbs
  return (ctx: FrameContext) => {
    const { dt, pointer } = ctx;
    birds.forEach((b, i) => {
      if (pointer.here && Math.hypot(pointer.x - b.x, pointer.y - b.y) < 0.05) b.beat = Math.min(1, b.beat + dt * 4);
      b.flap -= dt;
      if (b.flap < 0) {
        b.beat = Math.max(b.beat, 0.6);
        b.flap = 4 + rand() * 5;
      }
      b.beat = Math.max(0, b.beat - dt * 0.35);
      b.phase += dt * (1.2 + b.beat * 9);
      b.vy += ((b.beat > 0.5 ? 0.012 : -0.002) - b.vy) * Math.min(1, dt * 1.5);
      b.x += b.vx * (1 + b.beat * 0.6) * dt;
      b.y = Math.min(high + 0.04, Math.max(low - 0.04, b.y + b.vy * dt));
      if (b.x < -1.5) {
        b.x = 1.5 + rand() * 0.4;
        b.y = low + rand() * (high - low);
      }
      data.set([b.x, b.y, b.beat < 0.4 ? 0.35 + Math.sin(b.phase) * 0.12 : b.phase, b.size], i * 4);
    });
    ctx.gl.uniform4fv(ctx.u("uBird"), data);
  };
}

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

export type Grade = { mul: [number, number, number]; add: [number, number, number]; warm: number };

export type StagePointer = { x: number; y: number; here: boolean; push: number; moved: number };

export type FrameContext = {
  gl: WebGLRenderingContext;
  u: (name: string) => WebGLUniformLocation | null;
  time: number;
  dt: number;
  pointer: StagePointer;
  scroll: number;
  addRing: (x: number, y: number, strength: number) => void;
  rings: { x: number; y: number; born: number; strength: number }[];
};

export type StageConfig = {
  name: string;
  frag: string;
  /** the light at the top, the middle and the bottom of the page */
  grades: Grade[];
  /** slides the view on narrow screens, given width / height */
  viewShift?: (aspect: number) => number;
  /** below this height pointer movement leaves rings on water */
  waterLine?: number;
  /** a pointer move, in scene units, already tracked; return nothing */
  onMove?: (ctx: FrameContext) => void;
  /** a press on the scene (not on a link or button) */
  onDown?: (x: number, y: number, ctx: FrameContext) => void;
  /** set the scene's own uniforms */
  onFrame?: (ctx: FrameContext) => void;
  /** the largest render scale, as a fraction of device pixels; heavy scenes lower it */
  maxScale?: number;
};

export function startStage(canvas: HTMLCanvasElement, config: StageConfig): () => void {
  const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "high-performance", preserveDrawingBuffer: false });
  if (!gl) {
    canvas.style.display = "none";
    return () => {};
  }
  const dev = process.env.NODE_ENV !== "production";

  const compile = (type: number, src: string) => {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (dev && !gl.getShaderParameter(sh, gl.COMPILE_STATUS)) console.warn(`[${config.name}]`, gl.getShaderInfoLog(sh));
    return sh;
  };
  const program = gl.createProgram()!;
  gl.attachShader(program, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, STAGE_HEADER + config.frag));
  gl.bindAttribLocation(program, 0, "p");
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    canvas.style.display = "none";
    return () => {};
  }
  gl.useProgram(program);
  const cache = new Map<string, WebGLUniformLocation | null>();
  const u = (name: string) => {
    if (!cache.has(name)) cache.set(name, gl.getUniformLocation(program, name));
    return cache.get(name)!;
  };

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  // noise made here from a fixed seed, so a scene is the same on every visit
  const grain = new Uint8Array(256 * 256 * 4);
  let seed = 7031;
  for (let i = 0; i < grain.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    grain[i] = seed >>> 24;
  }
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, grain);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.uniform1i(u("uNoise"), 0);

  let quality = 1;
  const resize = () => {
    const w = Math.max(window.innerWidth, 1);
    const scale = Math.min(window.devicePixelRatio || 1, config.maxScale ?? 1.5, 2200 / w) * quality;
    canvas.width = Math.max(2, Math.round(window.innerWidth * scale));
    canvas.height = Math.max(2, Math.round(window.innerHeight * scale));
    gl.viewport(0, 0, canvas.width, canvas.height);
  };
  const viewShift = () => (config.viewShift ? config.viewShift(window.innerWidth / Math.max(window.innerHeight, 1)) : 0);
  const toScene = (x: number, y: number): [number, number] => {
    const h = Math.max(window.innerHeight, 1);
    return [(x - window.innerWidth / 2) / h + viewShift(), 1 - y / h];
  };

  const rings: FrameContext["rings"] = [];
  const trailData = new Float32Array(TRAIL * 4);
  const pointer: StagePointer = { x: -9, y: -9, here: false, push: 0, moved: 0 };
  const raw = { x: 0, y: 0, t: 0 };
  const look = { x: 0, y: 0 };
  let time = 0;
  let lastRing = 0;
  let scroll = 0;
  const addRing = (x: number, y: number, strength: number) => {
    rings.unshift({ x, y, born: time, strength });
    if (rings.length > TRAIL) rings.length = TRAIL;
  };
  const ctx: FrameContext = { gl, u, time: 0, dt: 0, pointer, scroll: 0, addRing, rings };

  const onMove = (cx: number, cy: number) => {
    const [x, y] = toScene(cx, cy);
    const now = performance.now();
    if (raw.t) {
      const v = Math.hypot(cx - raw.x, cy - raw.y) / Math.max(1, now - raw.t);
      pointer.push = Math.max(pointer.push, Math.min(1, v / 1.2));
    }
    raw.x = cx;
    raw.y = cy;
    raw.t = now;
    pointer.moved = pointer.here ? Math.hypot(x - pointer.x, y - pointer.y) : 0;
    pointer.x = x;
    pointer.y = y;
    pointer.here = true;
    if (config.waterLine !== undefined && y < config.waterLine && pointer.moved > 0.012 && time - lastRing > 0.045) {
      addRing(x, y, 0.35 + 0.65 * Math.min(1, pointer.push * 1.4));
      lastRing = time;
    }
    config.onMove?.(ctx);
  };
  const onPointerMove = (e: PointerEvent) => onMove(e.clientX, e.clientY);
  const onTouch = (e: TouchEvent) => {
    if (e.touches[0]) onMove(e.touches[0].clientX, e.touches[0].clientY);
  };
  const onDown = (e: PointerEvent) => {
    const t = e.target as Element | null;
    if (t && t.closest("a, button, input, textarea, select, label, [role=button], [contenteditable]")) return;
    const [x, y] = toScene(e.clientX, e.clientY);
    if (config.waterLine !== undefined && y < config.waterLine) addRing(x, y, 1.6);
    config.onDown?.(x, y, ctx);
  };
  const onLeave = () => {
    pointer.here = false;
  };

  const grade: Grade = { mul: [1, 1, 1], add: [0, 0, 0], warm: 0 };
  const gradeAt = (sv: number) => {
    const g = config.grades;
    const x = Math.min(g.length - 1.001, Math.max(0, sv * (g.length - 1)));
    const i = Math.floor(x);
    const f = x - i;
    const k = f * f * (3 - 2 * f);
    const a = g[i];
    const b = g[i + 1];
    for (let c = 0; c < 3; c++) {
      grade.mul[c] = a.mul[c] + (b.mul[c] - a.mul[c]) * k;
      grade.add[c] = a.add[c] + (b.add[c] - a.add[c]) * k;
    }
    grade.warm = a.warm + (b.warm - a.warm) * k;
  };

  let raf = 0;
  let last = performance.now();
  let frames = 0;
  let cost = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    time += dt;
    const w = window as unknown as { __stageTime?: number; __stageScroll?: number };
    const fixed = dev ? w.__stageTime : undefined;

    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const target = dev && typeof w.__stageScroll === "number" ? w.__stageScroll : Math.min(1, window.scrollY / max);
    scroll += (target - scroll) * Math.min(1, dt * 3);
    gradeAt(scroll);

    while (rings.length && time - rings[rings.length - 1].born > 4) rings.pop();
    trailData.fill(0);
    rings.forEach((r, i) => trailData.set([r.x, r.y, time - r.born, r.strength], i * 4));
    pointer.push *= Math.exp(-dt * 2.5);
    const lx = pointer.here ? (raw.x / window.innerWidth - 0.5) * 2 : 0;
    const ly = pointer.here ? (0.5 - raw.y / window.innerHeight) * 2 : 0;
    look.x += (lx - look.x) * Math.min(1, dt * 1.6);
    look.y += (ly - look.y) * Math.min(1, dt * 1.6);

    ctx.time = time;
    ctx.dt = dt;
    ctx.scroll = scroll;
    config.onFrame?.(ctx);

    const started = performance.now();
    gl.uniform2f(u("uRes"), canvas.width, canvas.height);
    gl.uniform1f(u("uTime"), typeof fixed === "number" ? fixed : time);
    gl.uniform1f(u("uView"), viewShift());
    gl.uniform2f(u("uLook"), look.x, look.y);
    gl.uniform4f(u("uPointer"), pointer.here ? pointer.x : -9, pointer.here ? pointer.y : -9, pointer.here ? 1 : 0, pointer.push);
    gl.uniform4fv(u("uTrail"), trailData);
    gl.uniform3fv(u("uMul"), grade.mul);
    gl.uniform3fv(u("uAdd"), grade.add);
    gl.uniform1f(u("uWarm"), grade.warm);
    gl.uniform1f(u("uScroll"), scroll);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // a machine that struggles gets a softer picture rather than a slow page
    if (frames < 120) {
      gl.finish();
      cost += performance.now() - started;
      frames++;
      // the loading counter waits for the first finished frames before it lifts
      if (frames === 2) window.dispatchEvent(new Event("stage-ready"));
      if (frames % 30 === 0) {
        if (cost / 30 > 17 && quality > 0.5) {
          quality = quality > 0.8 ? 0.72 : 0.52;
          resize();
        }
        cost = 0;
      }
    }
    if (dev) (window as unknown as Record<string, unknown>).__stage = { name: config.name, quality, scroll, rings: rings.length, canvas: [canvas.width, canvas.height] };
  };

  const onVisibility = () => {
    cancelAnimationFrame(raf);
    if (!document.hidden) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  };

  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerdown", onDown, { passive: true });
  window.addEventListener("touchmove", onTouch, { passive: true });
  window.addEventListener("blur", onLeave);
  document.documentElement.addEventListener("pointerleave", onLeave);
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", onVisibility);
  resize();
  raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerdown", onDown);
    window.removeEventListener("touchmove", onTouch);
    window.removeEventListener("blur", onLeave);
    document.documentElement.removeEventListener("pointerleave", onLeave);
    window.removeEventListener("resize", resize);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}

/* Soft billows: the rounded heaps of a cumulus, with gentle creases between them (a smoothed |noise|,
   so the creases never turn into hard cracks). Scenes build a cloud's density from their own outline
   plus this, and light it by how the density falls away toward the sun. */
export const CLOUD_GLSL = /* glsl */ `
float billow(vec2 p){
  float a = 0.5, v = 0.0;
  for (int i = 0; i < 5; i++) {
    float n = nz(p) * 2.0 - 1.0;
    v += a * sqrt(n * n + 0.012);
    p = ROT * p * 2.03 + 1.7;
    a *= 0.5;
  }
  return v;
}
`;
