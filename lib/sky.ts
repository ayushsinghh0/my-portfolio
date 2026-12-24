/*
  The dark theme's sky, behind every page: near-black, with a few stars that breathe, thin smoke low down, and now
  and then a shooting star (one wherever the page is clicked). The roots are drawn over it (lib/roots.ts).

  Nothing here touches the page, so it runs in a worker (lib/sky.worker.ts), started and told about the page the
  same way as the light scenes (lib/stage-host.ts).
*/
import { letGo } from "@/lib/gl-queue";
import type { StageEnv, StageEvents, StageHandle } from "@/lib/stage-engine";

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

const COMMON = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;

float hash(vec2 p){
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
`;

const NEBULA = `${COMMON}
uniform vec3 uShoot;
uniform sampler2D uSmoke;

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

  // thin smoke drifting slowly through the dark, low down, warmed a little from below by the embers
  float low = smoothstep(0.15, -0.5, uv.y);
  col += mix(vec3(0.03, 0.03, 0.034), vec3(0.06, 0.034, 0.02), low) * texture2D(uSmoke, gl_FragCoord.xy / uRes).r * (0.25 + 0.75 * low);

  col *= 1.0 - 0.3 * dot(uv, uv);
  col += (hash(gl_FragCoord.xy + uTime) - 0.5) * 0.006;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}
`;

/* The smoke is soft all through, so it is worked out at a quarter of the size, a sixteenth of the sums, and spread
   over the sky: it was nearly the whole cost of a frame. */
const SMOKE = `${COMMON}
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

void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  vec2 sq = vec2(uv.x * 1.4 + uTime * 0.01, uv.y * 2.6 - uTime * 0.016);
  float sm = fbm(sq + (fbm(sq * 0.6 + vec2(uTime * 0.008, 3.0)) - 0.5) * 1.4);
  gl_FragColor = vec4(smoothstep(0.48, 0.82, sm));
}
`;

const SMALLER = 4;

export function runSky(canvas: HTMLCanvasElement | OffscreenCanvas, env: StageEnv, events: StageEvents): StageHandle {
  const gl = (canvas as HTMLCanvasElement).getContext("webgl", { antialias: false, alpha: false, depth: false, powerPreference: "low-power" }) as WebGLRenderingContext | null;
  if (!gl) {
    events.fail("context");
    return { move: () => {}, down: () => {}, leave: () => {}, update: () => {}, dispose: (done) => done?.() };
  }
  let disposed = false;
  canvas.addEventListener("webglcontextlost", () => !disposed && events.lost?.());

  const compile = (type: number, src: string) => {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    return shader;
  };
  // Where the browser can, shaders compile on another thread and are only asked about once they are done: asking
  // sooner makes the caller wait for the graphics chip.
  const par = gl.getExtension("KHR_parallel_shader_compile") as { COMPLETION_STATUS_KHR: number } | null;
  const vert = compile(gl.VERTEX_SHADER, VERT);
  const [smoke, night] = [SMOKE, NEBULA].map((frag) => {
    const program = gl.createProgram()!;
    gl.attachShader(program, vert);
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, frag));
    gl.bindAttribLocation(program, 0, "p");
    gl.linkProgram(program);
    return { program, uRes: null, uTime: null, uShoot: null } as { program: WebGLProgram } & Record<"uRes" | "uTime" | "uShoot", WebGLUniformLocation | null>;
  });
  const linking = () => !!par && [smoke, night].some(({ program }) => !gl.getProgramParameter(program, par.COMPLETION_STATUS_KHR));

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const cloth = gl.createTexture();
  const into = gl.createFramebuffer();
  const small = { w: 0, h: 0 };
  gl.bindTexture(gl.TEXTURE_2D, cloth);
  for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
  for (const at of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, at, gl.LINEAR);

  let sized = false;
  const resize = () => {
    const w = Math.max(env.winW, 1);
    const scale = Math.min(1, 1600 / w);
    const cw = Math.max(2, Math.round(w * scale));
    const ch = Math.max(2, Math.round(Math.max(env.winH, 1) * scale));
    if (sized && canvas.width === cw && canvas.height === ch) return false;
    sized = true;
    canvas.width = cw;
    canvas.height = ch;
    small.w = Math.ceil(cw / SMALLER);
    small.h = Math.ceil(ch / SMALLER);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, small.w, small.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, into);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cloth, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return true;
  };

  const shoot = { x: 0, y: 0, at: -100 };
  let raf = 0;
  let time = 0;
  let last = performance.now();
  let ready = false;
  let shown = false;
  // frames still to draw while it only waits (kept for the other theme) or is only a picture (a very modest
  // machine): the first, and one after the canvas is resized, which clears it
  let owed = 1;
  const resting = () => !!env.hidden || ((!!env.standby || !!env.still) && owed <= 0);

  // whether one is on its way: the two clocks here are the ones in the picture above
  const flying = () => {
    if (time - shoot.at < 0.9) return true;
    for (let k = 0; k < 2; k++) {
      const period = 9 + k * 7;
      const at = time / period + k * 0.43 + 0.08;
      if ((at - Math.floor(at)) * period < 1.1) return true;
    }
    return false;
  };

  const frame = (now: number) => {
    raf = 0;
    if (disposed || resting()) return;
    raf = requestAnimationFrame(frame);
    // The stars only breathe and the smoke only drifts: 30 frames a second, 20 on a modest machine and 15 while
    // nothing on the page moves look the same. A shooting star is quick, and is drawn as often as the screen shows it.
    // On a touch screen the sky holds still while the page moves under the finger.
    if (shown && env.busy && env.coarse) return void (last = now);
    if (shown && now - last < (flying() ? 10.4 : 1000 / (env.calm ? 15 : env.lite ? 20 : 30) - 4)) return;
    if (!ready) {
      if (linking()) return;
      for (const p of [smoke, night]) {
        if (!gl.getProgramParameter(p.program, gl.LINK_STATUS)) {
          if (process.env.NODE_ENV !== "production") console.warn("[sky]", gl.getProgramInfoLog(p.program));
          // a graphics chip that cannot run it gets the page's plain background instead
          disposed = true;
          return events.fail("shader");
        }
        for (const name of ["uRes", "uTime", "uShoot"] as const) p[name] = gl.getUniformLocation(p.program, name);
      }
      ready = true;
    }
    time += Math.min((now - last) / 1000, 0.1);
    last = now;

    gl.bindFramebuffer(gl.FRAMEBUFFER, into);
    gl.viewport(0, 0, small.w, small.h);
    gl.useProgram(smoke.program);
    gl.uniform2f(smoke.uRes, small.w, small.h);
    gl.uniform1f(smoke.uTime, time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(night.program);
    gl.uniform2f(night.uRes, canvas.width, canvas.height);
    gl.uniform1f(night.uTime, time);
    gl.uniform3f(night.uShoot, shoot.x, shoot.y, shoot.at);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (owed > 0) owed--;
    if (!shown) {
      shown = true;
      events.ready();
    }
  };
  const wake = () => {
    if (raf || disposed || resting()) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };
  resize();
  wake();

  return {
    move: () => {},
    down: (x, y) => {
      shoot.x = x / Math.max(env.winW, 1);
      shoot.y = 1 - y / Math.max(env.winH, 1);
      shoot.at = time;
    },
    leave: () => {},
    update: (next) => {
      Object.assign(env, next);
      if (resize()) owed = Math.max(owed, 1);
      wake();
    },
    dispose: (done) => {
      disposed = true;
      cancelAnimationFrame(raf);
      letGo(gl, linking, done);
    },
  };
}
