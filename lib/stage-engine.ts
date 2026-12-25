/*
  The engine behind the light-mode scenes: one full-screen WebGL picture per page, drawn by a fragment shader.
  It owns the parts every scene shares: the canvas and its resolution (softened on slow machines), a noise
  texture made from a fixed seed, the pointer in scene units with how hard it is moving, rings left where it
  crosses water, the eye drifting with it for depth, and the time of day following the scroll. A scene adds
  its own shader and, if it likes, its own moving things through onFrame.

  Nothing here touches the page: a scene and this engine run in a worker (lib/stage-worker.ts), so building
  and drawing never hold up the words and cards. lib/stage-host.ts is the page's side of it.

  Scene units: y runs 0 at the bottom of the screen to 1 at the top; x is centred and measured in screen
  heights, shifted by the scene's own view offset so narrow screens still frame the subject.
*/

import { glQueue } from "@/lib/gl-queue";
import { gpuMeter } from "@/lib/gpu-meter";
import { CRISP, keepPace, type Step } from "@/lib/pace";

export const TRAIL = 16;

export const STAGE_HEADER = /* glsl */ `
precision highp float;
uniform vec2 uRes;
uniform float uGrain;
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
  col += (cell(floor(gl_FragCoord.xy)).a - 0.5) * 0.022 * uGrain;
  return col;
}
`;

// ---------------------------------------------------------------- birds, shared by the scenes that have sky

/** room for this many birds in the shader; a scene asks for as many as it wants, up to this */
export const BIRDS = 12;

export const BIRDS_GLSL = /* glsl */ `
uniform vec4 uBird[${BIRDS}];     // x, y, wing beat, size (0: no bird)
uniform vec2 uFlock;              // the lowest and the highest any of them reaches just now
// small birds gliding across the sky; their wings beat when the pointer brushes them
vec3 drawBirds(vec2 s, vec3 c, vec3 ink, float amount){
  if (s.y < uFlock.x || s.y > uFlock.y) return c;
  for (int i = 0; i < ${BIRDS}; i++) {
    vec4 b = uBird[i];
    vec2 d = s - b.xy;
    if (b.w <= 0.0 || abs(d.x) > b.w * 1.4 || abs(d.y) > b.w) continue;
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

type Bird = { x: number; y: number; vx: number; vy: number; phase: number; beat: number; size: number; flap: number; rush: number };

/**
 * birds crossing the sky slowly from right to left, between two heights. When the pointer stirs, anywhere on
 * the page, the whole flock flies twice as fast for one second, never faster, then eases back to its glide;
 * scrolling hurries them the same way. A bird the pointer brushes also beats its wings and climbs.
 */
export function makeBirds(low: number, high: number, size = 0.009, count = 11) {
  const rand = Math.random;
  const n = Math.min(BIRDS, count);
  const birds: Bird[] = Array.from({ length: n }, (_, i) => ({
    x: -0.9 + (i / n) * 2.4 + rand() * 0.12, y: low + rand() * (high - low), vx: -(0.014 + rand() * 0.008), vy: 0,
    phase: rand() * 6.28, beat: 0, size: size * (0.75 + rand() * 0.5), flap: rand() * 3, rush: 0,
  }));
  const data = new Float32Array(BIRDS * 4);
  // seconds of hurry left after the pointer last stirred
  let stirred = 0;
  let lastPush = 0;
  return (ctx: FrameContext) => {
    const { dt, pointer } = ctx;
    // the pointer's push only rises while it is actually moving
    if (pointer.here && pointer.push > lastPush + 0.002) stirred = 1;
    else stirred = Math.max(0, stirred - dt);
    lastPush = pointer.push;
    let lowest = 9;
    let highest = -9;
    birds.forEach((b, i) => {
      if (pointer.here && Math.hypot(pointer.x - b.x, pointer.y - b.y) < 0.06) b.beat = Math.min(1, b.beat + dt * 4);
      b.flap -= dt;
      if (b.flap < 0) {
        b.beat = Math.max(b.beat, 0.6);
        b.flap = 4 + rand() * 5;
      }
      b.beat = Math.max(0, b.beat - dt * 0.35);
      // how much faster than its glide: twice as fast at most, while the pointer's stir or a scroll lasts
      const want = Math.max(stirred > 0 ? 1 : 0, ctx.scrollSpeed);
      b.rush += (want - b.rush) * Math.min(1, dt * (want > b.rush ? 6 : 1.6));
      b.phase += dt * (1.2 + Math.max(b.beat, b.rush) * 9);
      b.vy += ((b.beat > 0.5 ? 0.012 : -0.002) - b.vy) * Math.min(1, dt * 1.5);
      b.x += b.vx * (1 + b.rush) * dt;
      b.y = Math.min(high + 0.04, Math.max(low - 0.04, b.y + b.vy * dt));
      if (b.x < -1.6) {
        b.x = 1.6 + rand() * 0.4;
        b.y = low + rand() * (high - low);
      }
      const flapping = b.beat >= 0.4 || b.rush > 0.3;
      lowest = Math.min(lowest, b.y - b.size);
      highest = Math.max(highest, b.y + b.size);
      data.set([b.x, b.y, flapping ? b.phase : 0.35 + Math.sin(b.phase) * 0.12, b.size], i * 4);
    });
    ctx.each((u) => {
      ctx.gl.uniform4fv(u("uBird"), data);
      ctx.gl.uniform2f(u("uFlock"), lowest, highest);
    });
  };
}

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

/* The last pass, where a dot is as large as one of the screen's or larger: the edges of the picture smoothed, which costs
   a small part of what several samples to every dot would. A dot like none of the four about it is a gap between two
   blades or the last of a tip, and is made like them; and where light and dark meet, the picture is drawn out a little
   along the line they meet on, which takes out its steps. */
const EDGES = `precision highp float;
uniform sampler2D uSheet;
uniform vec2 uDot;
uniform float uCrisp;            // how much more every dot stands out from those about it, but never past them
vec3 at(vec2 q){ return texture2D(uSheet, q).rgb; }
void main(){
  vec2 q = gl_FragCoord.xy * uDot;
  vec3 c = at(q), a = at(q - vec2(uDot.x, 0.0)), b = at(q + vec2(uDot.x, 0.0)), d = at(q - vec2(0.0, uDot.y)), e = at(q + vec2(0.0, uDot.y));
  vec3 low = min(min(a, b), min(d, e)), top = max(max(a, b), max(d, e));
  c = clamp(c, low, top);
  c = clamp(c + (c * 4.0 - a - b - d - e) * uCrisp, low, top);
  vec3 grey = vec3(0.3, 0.59, 0.11);
  vec2 g = vec2(dot(b - a, grey), dot(e - d, grey));
  float l = length(g);
  if (l > 0.05) {
    vec2 along = vec2(-g.y, g.x) / l * uDot;
    vec3 m = c * 0.28 + 0.22 * (at(q + along * 0.9) + at(q - along * 0.9)) + 0.14 * (at(q + along * 2.3) + at(q - along * 2.3));
    c = mix(c, m, smoothstep(0.05, 0.2, l));
  }
  gl_FragColor = vec4(c, 1.0);
}`;

/*
  A scene's backdrop is one long painter's chain, c = something(s, c), and a large one takes the browser's compiler
  six or seven seconds: the time grows much faster than the length. So where a scene marks places in its main() the
  chain is cut there into several programs, which together take less than half as long and can be built side by side.
  What comes before //@start belongs to all of them. Each but the last paints into a texture that keeps every shade,
  and the next goes on from it at its //@cut: the same sums, the same picture. (Only c may pass a cut.)

  Nearly all of a backdrop hardly moves: rock stands still, cloud drifts a few pixels a second. Working all of it out
  again for every frame was two thirds of what a scene asked of the graphics chip. So what comes before //@live is a
  slow picture: a strip of it is painted each frame, and when all the strips are done the screen crosses over to it
  from the one before while the next is painted. What a strip is told (the time, the light, where the eye is) stays
  the same until its picture is whole. After //@live comes what does move, birds and the light of the hour, in full
  for every frame.
*/
const PART_VERT = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;
// The noise has no smaller copies of itself, so asking for the full one is the same picture, and it lets a loop
// that reads it stay a loop. uAt: how far up the screen the strip being painted lies, for a part that paints it at
// the foot of a texture of its own; and where the strip begins.
const PART_HEADER = `#version 300 es
precision highp float;
uniform sampler2D uBefore;
uniform sampler2D uOld;
uniform sampler2D uNew;
uniform float uCross;
uniform vec2 uAt;
out vec4 partOut;
#define texture2D(tex, at) textureLod(tex, at, 0.0)
#define onScreen (gl_FragCoord + vec4(0.0, uAt.x, 0.0, 0.0))
`;
const OLD_UNIT = 5;
const NEW_UNIT = 6;
const BEFORE_UNIT = 7;
const SHEET_UNIT = 8;
function parts(frag: string): string[] | null {
  const start = frag.indexOf("//@start");
  if (start < 0) return null;
  const all = frag.slice(0, start);
  const [slow, live] = frag.slice(start).split("//@live");
  const chain = slow.split("//@cut");
  const make = (from: string, links: string, to = "", define = "") =>
    PART_HEADER + define + `${STAGE_HEADER}${all}${from}${links}${to}`.replaceAll("gl_FragColor", "partOut").replaceAll("gl_FragCoord", "onScreen");
  return [
    ...chain.map((links, i) =>
      make(
        i ? "vec3 c = texelFetch(uBefore, ivec2(onScreen.xy) - ivec2(0, int(uAt.y)), 0).rgb;" : "",
        links,
        // a slow picture is kept in ten bits a colour, with room above white for what shines
        i < chain.length - 1 ? "gl_FragColor = vec4(c, 1.0);\n}\n" : "gl_FragColor = vec4(c * 0.5, 1.0);\n}\n",
      ),
    ),
    make("ivec2 here = ivec2(gl_FragCoord.xy); vec3 c = mix(texelFetch(uOld, here, 0).rgb, texelFetch(uNew, here, 0).rgb, uCross) * 2.0;", live, "", "#define LIVE\n"),
  ];
}

export type Grade = { mul: [number, number, number]; add: [number, number, number]; warm: number };

export type StagePointer = { x: number; y: number; here: boolean; push: number; moved: number };

export type FrameContext = {
  gl: WebGLRenderingContext;
  /** the same context when the browser gives WebGL2 (most do), for scenes that draw real geometry */
  gl2: WebGL2RenderingContext | null;
  /** set the backdrop's own uniforms: it may be made of several programs (see parts), and each is told */
  each: (set: (u: Place) => void) => void;
  time: number;
  dt: number;
  pointer: StagePointer;
  scroll: number;
  /** how fast the page is scrolling, 0 (still) to 1 (quickly) */
  scrollSpeed: number;
  /** the eye's drift with the pointer, -1..1, already scaled by the scene's parallax */
  look: { x: number; y: number };
  width: number;
  height: number;
  /** what the scene is drawn onto: the canvas, or the picture its edges are smoothed from. To go back to after drawing
   *  into something of its own */
  onto: WebGLFramebuffer | null;
  /** for a scene that smooths its own edges: how much every dot is to stand out from those about it */
  crisp: number;
  /** how much of the film's grain to lay over: all of it where a dot is a dot of the screen, little where one covers
   *  several of them and each grain would show as a speck */
  grain: number;
  /** the view offset in scene units, as the backdrop sees it */
  view: number;
  /** the grade over the whole picture, for a scene's own passes */
  grade: Grade;
  addRing: (x: number, y: number, strength: number) => void;
  rings: { x: number; y: number; born: number; strength: number }[];
  /** how much geometry this machine should get, 1 on a strong desktop down to about 0.4 on a modest phone:
      multiply instance counts by it */
  density: number;
  /** compile and link a program of the scene's own without waiting on it: inside a generator onInit,
      `yield* linked.wait()` lets other work run until it is ready, then check `linked.ok()` */
  link: (vert: string, frag: string, attribs?: Record<string, number>) => Linked;
  /** the window in CSS pixels (a scene may run in a worker, where there is no window to ask) */
  viewWidth: number;
  viewHeight: number;
  /** which of a scene's looks the reader chose, where it has several (home's flowers) */
  pick: number;
};

/** where a program keeps the uniform of that name */
export type Place = (name: string) => WebGLUniformLocation | null;

export type Linked = {
  program: WebGLProgram;
  ready: () => boolean;
  ok: () => boolean;
  log: () => string;
  wait: () => Generator<"frame", void, unknown>;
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
  /** set the backdrop's own uniforms, with ctx.each */
  onFrame?: (ctx: FrameContext) => void;
  /** once, while the backdrop's programs are being built: build the scene's own programs and buffers. It may be a generator:
      the engine then runs it in slices of a few milliseconds a frame, so building never blocks the page.
      Yield inside long loops (every few hundred items); `yield "frame"` ends the slice at once. The scene's
      onDraw is not called until it has finished. */
  onInit?: (ctx: FrameContext) => void | Generator<unknown, void, unknown>;
  /** whether everything the scene draws is made. The page keeps the scene's still picture up until it is, so a
      scene that finishes building while it draws is never seen half made */
  whole?: () => boolean;
  /** true while something in the slow part of the backdrop (what comes before //@live) really moves: it is then
      painted whole for every frame */
  moving?: () => boolean;
  /** true once the scene paints every point itself: the backdrop is left out */
  covered?: () => boolean;
  /** false for a scene that draws nothing by depth onto the canvas itself */
  depth?: boolean;
  /** true for a scene that smooths its own edges */
  smooths?: boolean;
  /** every frame, after the backdrop is drawn: draw the scene's own geometry over it. Any GL state may be
      changed; the engine sets its own again before the next frame. Use a vertex array object. */
  onDraw?: (ctx: FrameContext) => void;
  /** the largest render scale, as a fraction of device pixels; heavy scenes lower it */
  maxScale?: number;
  /** how far the view drifts with the pointer, 0 (still) to 1; default 0.35 */
  parallax?: number;
};

/** What the engine needs to know about the page. It never reads the page itself, so it can run in a worker:
    whoever hosts it (lib/stage-host.ts) keeps this up to date. */
export type StageEnv = {
  /** the canvas as displayed, in CSS pixels */
  width: number;
  height: number;
  /** the window, in CSS pixels */
  winW: number;
  winH: number;
  dpr: number;
  /** how far down the page the reader is, 0 at the top to 1 at the bottom */
  scroll: number;
  hidden: boolean;
  /** a touch screen */
  coarse: boolean;
  /** the reader is typing or scrolling: the scene steps back so the page stays quick under the finger */
  busy?: boolean;
  /** nothing has moved on the page for a few seconds: the scene draws less often until something does */
  calm?: boolean;
  /** a modest machine (little memory or few cores), or one this scene found struggling: less of everything */
  lite?: boolean;
  /** kept ready for the other theme: it draws its first frames (so everything it uses is built) and then
      waits, out of sight, until the theme is switched to it */
  standby?: boolean;
  /** a computer with power to spare: its programs may be built two at a time */
  room?: boolean;
  /** which of the scene's looks the reader chose, where it has several (components/flower-picker.tsx) */
  pick?: number;
  /** the page is still behind its opening (lib/opening.ts): nobody can see it, so build as fast as possible */
  opening?: boolean;
  /** a very modest machine: what is drawn on it at all (the night sky) is a picture that does not move */
  still?: boolean;
};

export type StageEvents = {
  /** the first frames are drawn: the picture can fade in */
  ready: () => void;
  /** how far the building is, 0 to 1; told only while the page is opening */
  progress?: (share: number) => void;
  /** the scene cannot run here: "context" if the browser gave no WebGL, "shader" if its picture failed to build */
  fail: (why: "context" | "shader") => void;
  /** the machine could not keep up and the picture was softened: the page can lighten itself too */
  slow?: () => void;
  /** a modest phone that cannot keep up even so: its still picture serves it better than a scene that stutters */
  weak?: () => void;
  /** the browser took the graphics away (a phone does, from a tab left in the background): it has to begin again */
  lost?: () => void;
};

export type StageHandle = {
  /** the pointer, in window pixels */
  move: (cx: number, cy: number) => void;
  down: (cx: number, cy: number) => void;
  leave: () => void;
  /** something about the page changed */
  update: (next: Partial<StageEnv>) => void;
  /** stop drawing and let the graphics go; `done` once that is finished */
  dispose: (done?: () => void) => void;
};

type Surface = HTMLCanvasElement | OffscreenCanvas;

/** what draws a scene on a canvas: this engine with a scene's recipe, or a small engine of a scene's own */
export type StageRun = (canvas: Surface, env: StageEnv, events: StageEvents) => StageHandle;
export const stageRun =
  (make: () => StageConfig): StageRun =>
  (canvas, env, events) =>
    runStage(canvas, make(), env, events);

/** the window in CSS pixels, for a scene's own code: in a worker there is no window to ask. One scene runs
    per worker (or per page), so one holder is enough. */
export const viewport = { width: 1280, height: 720 };

export function runStage(canvas: Surface, config: StageConfig, env: StageEnv, events: StageEvents): StageHandle {
  const opts: WebGLContextAttributes = { antialias: false, alpha: false, depth: config.depth !== false, powerPreference: "high-performance", preserveDrawingBuffer: false };
  const el = canvas as HTMLCanvasElement;
  const gl2 = el.getContext("webgl2", opts) as WebGL2RenderingContext | null;
  const gl = (gl2 ?? el.getContext("webgl", opts)) as WebGLRenderingContext | null;
  if (!gl) {
    events.fail("context");
    return { move: () => {}, down: () => {}, leave: () => {}, update: () => {}, dispose: (done) => done?.() };
  }
  viewport.width = env.winW;
  viewport.height = env.winH;
  const dev = process.env.NODE_ENV !== "production";
  const hooks = globalThis as unknown as { __stageTime?: number; __stageScroll?: number; __stage?: unknown };
  // the picture leans after a mouse; never after a finger, which would drag the whole scene about while the
  // reader only meant to swipe a row of cards or scroll
  const parallax = env.coarse ? 0 : (config.parallax ?? 0.35);
  let disposed = false;
  let raf = 0;
  let built = false;
  canvas.addEventListener("webglcontextlost", () => !disposed && events.lost?.());

  const compile = (type: number, src: string) => {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    return sh;
  };
  // the backdrop: one program, or several where the browser can keep every shade between them
  const deep = !!gl2 && !!(gl2.getExtension("EXT_color_buffer_float") || gl2.getExtension("EXT_color_buffer_half_float"));
  const cut = deep ? parts(config.frag) : null;
  const backdrop = (cut ?? [STAGE_HEADER + config.frag]).map((frag) => {
    const program = gl.createProgram()!;
    const cache = new Map<string, WebGLUniformLocation | null>();
    const u: Place = (name) => {
      if (!cache.has(name)) cache.set(name, gl.getUniformLocation(program, name));
      return cache.get(name)!;
    };
    return { program, frag, u, shaders: [] as WebGLShader[] };
  });
  // the parts of the slow picture are only told anything when a new one is begun (see parts)
  let fresh = true;
  const each = (set: (u: Place) => void) => {
    for (const part of fresh ? backdrop : backdrop.slice(-1)) {
      gl.useProgram(part.program);
      set(part.u);
    }
  };
  type Cloth = { tex: WebGLTexture | null; into: WebGLFramebuffer | null };
  const cloth = (): Cloth => ({ tex: gl.createTexture(), into: gl.createFramebuffer() });
  const weave = ({ tex, into }: Cloth, w: number, h: number, format: number, type: number, of?: number, filter?: number) => {
    if (!gl2) return;
    gl2.bindTexture(gl2.TEXTURE_2D, tex);
    gl2.texImage2D(gl2.TEXTURE_2D, 0, format, w, h, 0, of ?? gl2.RGBA, type, null);
    for (const side of [gl2.TEXTURE_WRAP_S, gl2.TEXTURE_WRAP_T]) gl2.texParameteri(gl2.TEXTURE_2D, side, gl2.CLAMP_TO_EDGE);
    for (const at of [gl2.TEXTURE_MIN_FILTER, gl2.TEXTURE_MAG_FILTER]) gl2.texParameteri(gl2.TEXTURE_2D, at, filter ?? gl2.NEAREST);
    gl2.bindFramebuffer(gl2.FRAMEBUFFER, into);
    gl2.framebufferTexture2D(gl2.FRAMEBUFFER, gl2.COLOR_ATTACHMENT0, gl2.TEXTURE_2D, tex, 0);
  };
  // what the parts of a strip are painted into, by turns, the size of a strip
  const between = cut ? Array.from({ length: Math.min(2, backdrop.length - 2) }, cloth) : [];
  // the picture before, the one on show, and the one being painted
  let [older, newer, coming] = cut ? [cloth(), cloth(), cloth()] : [];
  let strips = 8;
  let strip = 0;
  let high = 0;
  let cross = 1;
  let painted = "";
  let whole = true;
  let due = false;
  // whether a new picture is begun with this frame, and whether it is painted all at once
  const beginPicture = () => {
    if (!cut) return;
    const size = `${canvas.width} ${canvas.height}`;
    // one more after the last movement, so it comes to rest where it stopped
    const last = due;
    due = painted !== size || !!config.moving?.();
    whole = due || last;
    if (whole) strip = 0;
    fresh = strip === 0;
    if (strip === 0) {
      // as many a second whatever the frame rate
      const count = keep.state().halved ? 5 : 8;
      if (count !== strips || painted !== size) {
        strips = count;
        high = Math.ceil(canvas.height / strips);
        gl.activeTexture(gl.TEXTURE0 + BEFORE_UNIT);
        for (const c of between) weave(c, canvas.width, high, gl2!.RGBA16F, gl2!.HALF_FLOAT);
      }
    }
    if (painted !== size) {
      painted = size;
      for (const c of [older, newer, coming]) weave(c!, canvas.width, canvas.height, gl2!.RGB10_A2, gl2!.UNSIGNED_INT_2_10_10_10_REV);
    }
  };
  const paintStrip = (n: number) => {
    const y = n * high;
    const h = Math.min(high, canvas.height - y);
    if (h <= 0) return;
    gl.activeTexture(gl.TEXTURE0 + BEFORE_UNIT);
    for (let i = 0; i < backdrop.length - 1; i++) {
      const part = backdrop[i];
      const final = i === backdrop.length - 2;
      if (i) gl.bindTexture(gl.TEXTURE_2D, between[(i - 1) % 2].tex);
      gl.bindFramebuffer(gl.FRAMEBUFFER, final ? coming!.into : between[i % 2].into);
      // every dot is painted over: a phone's chip need not fetch what was there
      if (!final || n === 0) gl2!.invalidateFramebuffer(gl2!.FRAMEBUFFER, [gl2!.COLOR_ATTACHMENT0]);
      gl.viewport(0, final ? y : 0, canvas.width, h);
      gl.useProgram(part.program);
      gl.uniform2f(part.u("uAt"), final ? 0 : y, y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  };
  const paint = () => {
    const last = backdrop[backdrop.length - 1];
    if (cut) {
      if (whole) for (let n = 0; n < strips; n++) paintStrip(n);
      else paintStrip(strip++);
      if (whole || strip === strips) {
        [older, newer, coming] = [newer, coming, older];
        strip = 0;
        cross = whole ? 1 : 0;
      }
      if (cross < 1) cross = Math.min(1, cross + 1 / strips);
      gl.activeTexture(gl.TEXTURE0 + OLD_UNIT);
      gl.bindTexture(gl.TEXTURE_2D, older!.tex);
      gl.activeTexture(gl.TEXTURE0 + NEW_UNIT);
      gl.bindTexture(gl.TEXTURE_2D, newer!.tex);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, ctx.onto);
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    gl.useProgram(last.program);
    if (cut) gl.uniform1f(last.u("uCross"), cross);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const quad = gl.createBuffer();
  const noise = gl.createTexture();

  let quality = 1;
  // An iPhone or iPad says nothing of its memory, and was taken for the most modest of phones. One whose browser can
  // draw this off the page's thread (iOS 17) is quicker than most that do say.
  const apple = env.coarse && typeof OffscreenCanvas === "function" && canvas instanceof OffscreenCanvas && /iPhone|iPad|Macintosh/.test(navigator.userAgent);
  // How strong the machine looks, from what the browser will say: 0 a modest phone or tablet, 1 middling, 2 strong.
  const machine = (() => {
    const nav = navigator as Navigator & { deviceMemory?: number };
    const cores = nav.hardwareConcurrency || 4;
    const mem = nav.deviceMemory || 4;
    if (env.lite) return 0;
    if (env.coarse) return apple || (cores >= 8 && mem >= 8) ? 1 : 0;
    return cores >= 8 ? 2 : cores >= 4 ? 1 : 0;
  })();
  // The drawing buffer is sized to the canvas as displayed (which leaves out a desktop scrollbar), so fine
  // detail is drawn 1:1 instead of resampled.
  const viewW = () => Math.max(env.width, 1);
  const viewH = () => Math.max(env.height, 1);
  // What a machine begins with, before it is known what it can draw: about one dot for each CSS pixel on a phone, fewer
  // on a modest one; a modest computer draws one too, however sharp its screen.
  const plainScale = () => {
    const cap = env.coarse ? (machine === 0 || env.lite ? 0.8 : 1) : env.lite ? 1 : 9;
    return Math.min(env.dpr || 1, config.maxScale ?? 1.25, 2000 / viewW(), cap);
  };
  // And what is still worth drawing where there is room for it: on a phone's dense screen two dots each way, where
  // blades and petals have no steps in their edges any more; on a computer's up to half as many again as it can
  // show, which smooths them as well. Less where there is little memory to keep it in.
  const finest = () => Math.min((env.dpr || 1) * 1.5, env.coarse ? (env.lite ? 1.5 : 2) : env.lite ? 1.25 : 1.75, 2600 / viewW());
  const resize = () => {
    const w = viewW();
    const scale = plainScale() * quality;
    const cw = Math.max(2, Math.round(w * scale));
    const ch = Math.max(2, Math.round(viewH() * scale));
    if (canvas.width !== cw) canvas.width = cw;
    if (canvas.height !== ch) canvas.height = ch;
  };
  // how much finer a dot is made to look where it covers several of the screen's, which soften it
  const crispNow = () => (1 - grainNow()) * 0.2;
  const grainNow = () => Math.min(1, Math.max(0.3, (canvas.width / viewW() / (env.dpr || 1) - 0.4) * 2));
  const viewShift = () => (config.viewShift ? config.viewShift(viewW() / viewH()) : 0);
  const toScene = (x: number, y: number): [number, number] => {
    const h = viewH();
    return [(x - viewW() / 2) / h + viewShift(), 1 - y / h];
  };

  const rings: FrameContext["rings"] = [];
  const trailData = new Float32Array(TRAIL * 4);
  const pointer: StagePointer = { x: -9, y: -9, here: false, push: 0, moved: 0 };
  const raw = { x: 0, y: 0, t: 0 };
  const look = { x: 0, y: 0 };
  // the pointer as the slow picture feels it: it comes, goes and moves without a jump
  const eased = { x: 0, y: 0, here: 0 };
  const grade: Grade = { mul: [1, 1, 1], add: [0, 0, 0], warm: 0 };
  let time = 0;
  let lastRing = 0;
  let scroll = 0;
  let lastTarget = -1;
  let scrollSpeed = 0;
  const addRing = (x: number, y: number, strength: number) => {
    rings.unshift({ x, y, born: time, strength });
    if (rings.length > TRAIL) rings.length = TRAIL;
  };
  // geometry for this machine: phones and few-core machines get less (the same judgement the cores and memory
  // the browser reports allow; the frame-time check below still softens the picture if it is too much)
  const density = (() => {
    const nav = navigator as Navigator & { deviceMemory?: number };
    const cores = nav.hardwareConcurrency || 4;
    const mem = nav.deviceMemory || 4;
    if (env.lite) return env.coarse ? 0.3 : 0.5;
    if (env.coarse) return apple || (cores >= 8 && mem >= 8) ? 0.6 : cores >= 6 && mem >= 4 ? 0.42 : 0.3;
    return cores >= 8 ? 1 : cores >= 4 ? 0.75 : 0.5;
  })();
  // nothing is built under a hand that scrolls or types, nor, for the theme not on show, while anything moves at all
  const unseen = () => !!env.opening && !env.standby;
  const hold = () => !unseen() && (!!env.busy || (!!env.standby && !env.calm));
  const queue = glQueue(gl, hold, env.room ? 2 : 1, unseen);
  let made = false;
  let told01 = 0;
  const tell = () => {
    if (!unseen()) return;
    // more programs may be asked for until the scene's own things are made
    const share = queue.share() * (made ? 0.95 : 0.7);
    if (share > told01 + 0.01) events.progress?.((told01 = share));
  };
  const link = (vert: string, frag: string, attribs: Record<string, number> = {}): Linked => {
    const prog = gl.createProgram()!;
    let shaders: WebGLShader[] = [];
    queue.add(prog, () => {
      shaders = [compile(gl.VERTEX_SHADER, vert), compile(gl.FRAGMENT_SHADER, frag)];
      for (const s of shaders) gl.attachShader(prog, s);
      for (const [name, at] of Object.entries(attribs)) gl.bindAttribLocation(prog, at, name);
      gl.linkProgram(prog);
    });
    const ready = () => queue.ready(prog);
    const ok = () => !!gl.getProgramParameter(prog, gl.LINK_STATUS);
    const log = () => shaders.map((s) => gl.getShaderInfoLog(s)).find(Boolean) || gl.getProgramInfoLog(prog) || "";
    return { program: prog, ready, ok, log, wait: function* () { while (!ready()) yield "frame"; } };
  };
  const ctx: FrameContext = {
    gl, gl2, each, time: 0, dt: 0, pointer, scroll: 0, scrollSpeed: 0, look, width: 0, height: 0, onto: null, crisp: 0, grain: 1, view: 0, grade, addRing, rings, density, link,
    viewWidth: env.winW, viewHeight: env.winH, pick: env.pick ?? 0,
  };

  const move = (cx: number, cy: number) => {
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
  const down = (cx: number, cy: number) => {
    const [x, y] = toScene(cx, cy);
    if (config.waterLine !== undefined && y < config.waterLine) addRing(x, y, 1.6);
    config.onDown?.(x, y, ctx);
  };
  const leave = () => {
    pointer.here = false;
  };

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

  // the engine's own state, set again every frame since a scene's geometry may have changed it
  const own = () => {
    if (gl2) gl2.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    if (gl2) gl2.vertexAttribDivisor(0, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, noise);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.viewport(0, 0, canvas.width, canvas.height);
  };

  let last = 0;
  let frames = 0;
  // the scene has been handed to the page: whole, and drawn twice
  let shown = false;
  let shownAt = 0;
  let wholeAt = 0;
  let complete = 0;
  // What a machine that cannot keep up gives up, in this order (lib/pace.ts): a little sharpness, then the page's
  // frosted glass, which the browser blurs again for every frame drawn here, then a little more sharpness.
  const soften = (to: number): Step => {
    let from = 1;
    return {
      less: () => {
        from = quality;
        quality = to;
        resize();
      },
      more: () => {
        quality = from;
        resize();
      },
    };
  };
  const plain: Step = {
    less: () => {
      if (!told) events.slow?.();
      told = true;
    },
  };
  const meter = gpuMeter(gl2);
  const keep = keepPace(env, env.coarse ? [soften(0.85), plain, soften(0.72)] : [soften(0.85), soften(0.75), plain, soften(0.65)], () => {
    // even half the frames of that are too much: a modest phone goes back to the scene's still picture
    if (env.coarse && env.lite && !gaveUp) {
      gaveUp = true;
      events.weak?.();
    } else if (!env.coarse && quality > 0.5) {
      quality = 0.5;
      resize();
    }
  }, meter, (by, crisp) => {
    if (crisp && plainScale() * quality >= CRISP.enough) return null;
    const to = Math.min(quality * by, (crisp ? Math.min(CRISP.most, finest()) : finest()) / plainScale());
    if (to < quality * 1.12) return null;
    quality = to;
    resize();
    return {
      crisp: to * plainScale() <= CRISP.most + 0.01,
      less: () => {
        // (half of the way back, which is half the dots; the steps after it go below what the machine began with)
        quality = Math.sqrt(to);
        resize();
      },
      more: () => {
        quality = to;
        resize();
      },
    };
  });
  let told = false;
  let gaveUp = false;
  // the blur that lifts off the page costs the graphics chip more than the page will
  let judgeFrom = 0;
  const frame = (now: number) => {
    if (paused()) {
      raf = 0;
      return;
    }
    raf = requestAnimationFrame(frame);
    keep.offer(now);
    // a phone's own scrolling comes first, and nobody's hand on the page is no reason to draw every frame there: what
    // is drawn when, and what a machine that cannot keep up gives up instead of its frames, is lib/pace.ts
    if (last && frames > 2 && !keep.due(now, last)) return;
    queue.step();
    const dt = last ? Math.min((now - last) / 1000, 0.1) : 1 / 60;
    last = now;
    time += dt;
    const fixed = dev ? hooks.__stageTime : undefined;

    const target = dev && typeof hooks.__stageScroll === "number" ? hooks.__stageScroll : Math.min(1, Math.max(0, env.scroll));
    if (lastTarget >= 0) scrollSpeed = Math.max(scrollSpeed * Math.exp(-dt * 2.2), Math.min(1, (Math.abs(target - lastTarget) / Math.max(dt, 1e-3)) * 1.6));
    lastTarget = target;
    scroll += (target - scroll) * Math.min(1, dt * 3);
    gradeAt(scroll);

    while (rings.length && time - rings[rings.length - 1].born > 4) rings.pop();
    trailData.fill(0);
    rings.forEach((r, i) => trailData.set([r.x, r.y, time - r.born, r.strength], i * 4));
    pointer.push *= Math.exp(-dt * 2.5);
    const lx = pointer.here ? (raw.x / Math.max(1, env.winW) - 0.5) * 2 * parallax : 0;
    const ly = pointer.here ? (0.5 - raw.y / Math.max(1, env.winH)) * 2 * parallax : 0;
    look.x += (lx - look.x) * Math.min(1, dt * 1.2);
    look.y += (ly - look.y) * Math.min(1, dt * 1.2);
    const follow = eased.here < 0.02 ? 1 : 1 - Math.exp(-dt * 6);
    if (pointer.here) {
      eased.x += (pointer.x - eased.x) * follow;
      eased.y += (pointer.y - eased.y) * follow;
    }
    eased.here += ((pointer.here ? 1 : 0) - eased.here) * (1 - Math.exp(-dt * 4));

    ctx.time = typeof fixed === "number" ? fixed : time;
    ctx.dt = dt;
    ctx.scroll = scroll;
    ctx.scrollSpeed = scrollSpeed;
    ctx.view = viewShift();
    ctx.viewWidth = env.winW;
    ctx.viewHeight = env.winH;
    ctx.pick = env.pick ?? 0;

    meter.begin(!shown);
    picture();
    meter.end();

    frames++;
    if (!shown && (!config.whole || config.whole()) && ++complete >= 2) {
      // it is shown once it is known what this machine can draw evenly, or after a while in any case
      if (complete === 2) wholeAt = now;
      meter.weigh(picture);
      keep.settle(now);
      if (keep.settled() || now - wholeAt > (env.opening ? 2500 : 1200)) {
        shown = true;
        shownAt = frames;
        if (!gaveUp) events.ready();
      }
    }
    if (env.standby && shown) owed--;
    if (shown && frames > shownAt + 18 && !env.busy && !env.opening && now > judgeFrom) keep.judge(now);
    if (dev) hooks.__stage = { name: config.name, quality, machine, ...keep.state(), scroll, rings: rings.length, canvas: [canvas.width, canvas.height] };
  };
  // Where the picture is drawn before its edges are smoothed. A computer that draws it finer than its screen needs none
  // of that: there it is smoothed as it is shown.
  const edges = gl2 && !config.smooths ? { ...link(VERT, EDGES, { p: 0 }), tex: gl.createTexture(), into: gl.createFramebuffer(), depth: gl.createRenderbuffer(), size: "" } : null;
  // where its program keeps the size of a dot, once it is known that it has come out well
  let dot: WebGLUniformLocation | null | undefined;
  let crispAt: WebGLUniformLocation | null = null;
  const lay = () => {
    if (!gl2 || !edges || canvas.width > viewW() * (env.dpr || 1) * 1.2) return null;
    if (dot === undefined) {
      dot = edges.ok() ? gl.getUniformLocation(edges.program, "uDot") : null;
      if (dot) {
        gl.useProgram(edges.program);
        crispAt = gl.getUniformLocation(edges.program, "uCrisp");
        gl.uniform1i(gl.getUniformLocation(edges.program, "uSheet"), SHEET_UNIT);
      }
    }
    if (!dot) return null;
    const size = `${canvas.width} ${canvas.height}`;
    if (edges.size !== size) {
      edges.size = size;
      gl.activeTexture(gl.TEXTURE0 + SHEET_UNIT);
      weave(edges, canvas.width, canvas.height, gl2.RGB8, gl2.UNSIGNED_BYTE, gl2.RGB, gl2.LINEAR);
      if (config.depth !== false) {
        gl.bindRenderbuffer(gl.RENDERBUFFER, edges.depth);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl2.DEPTH_COMPONENT24, canvas.width, canvas.height);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, edges.depth);
      }
      gl.activeTexture(gl.TEXTURE0);
    }
    return edges.into;
  };
  const smooth = () => {
    if (!gl2 || !edges || !dot || !ctx.onto) return;
    if (config.depth !== false) gl2.invalidateFramebuffer(gl2.FRAMEBUFFER, [gl2.DEPTH_ATTACHMENT]);
    own();
    gl.disable(gl.CULL_FACE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0 + SHEET_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, edges.tex);
    gl.activeTexture(gl.TEXTURE0);
    gl.useProgram(edges.program);
    gl.uniform2f(dot, 1 / canvas.width, 1 / canvas.height);
    gl.uniform1f(crispAt, crispNow());
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  // one frame, as everything stands now
  const picture = () => {
    ctx.width = canvas.width;
    ctx.height = canvas.height;
    ctx.grain = grainNow();
    ctx.crisp = crispNow();
    const covered = !!config.covered?.();
    if (!covered) beginPicture();
    ctx.onto = lay();
    own();
    gl.bindFramebuffer(gl.FRAMEBUFFER, ctx.onto);
    config.onFrame?.(ctx);
    each((u) => {
      gl.uniform2f(u("uRes"), canvas.width, canvas.height);
      gl.uniform1f(u("uGrain"), ctx.grain);
      gl.uniform1f(u("uTime"), ctx.time);
      gl.uniform1f(u("uView"), ctx.view);
      gl.uniform2f(u("uLook"), look.x, look.y);
      gl.uniform4f(u("uPointer"), eased.here > 0.02 ? eased.x : -9, eased.here > 0.02 ? eased.y : -9, eased.here, pointer.push * eased.here);
      gl.uniform4fv(u("uTrail"), trailData);
      gl.uniform3fv(u("uMul"), grade.mul);
      gl.uniform3fv(u("uAdd"), grade.add);
      gl.uniform1f(u("uWarm"), grade.warm);
      gl.uniform1f(u("uScroll"), scroll);
    });
    if (!covered) paint();
    config.onDraw?.(ctx);
    smooth();
  };

  // frames still to draw while on standby, once it is ready: two, and one after the canvas is resized (which clears it)
  let owed = 2;
  const paused = () => env.hidden || (!!env.standby && owed <= 0);
  const onVisibility = () => {
    if (!built) return;
    cancelAnimationFrame(raf);
    if (!paused() && !disposed) {
      last = 0;
      keep.pause();
      raf = requestAnimationFrame(frame);
    }
  };

  // The backdrop's programs compile off the thread where the browser allows, and are only asked about once done; the
  // scene's own things are made meanwhile.
  const build = () => {
    for (const part of backdrop)
      queue.add(part.program, () => {
        part.shaders = [compile(gl.VERTEX_SHADER, cut ? PART_VERT : VERT), compile(gl.FRAGMENT_SHADER, part.frag)];
        for (const sh of part.shaders) gl.attachShader(part.program, sh);
        gl.bindAttribLocation(part.program, 0, "p");
        gl.linkProgram(part.program);
      });
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    // noise made here from a fixed seed, so a scene is the same on every visit
    const grain = new Uint8Array(256 * 256 * 4);
    let seed = 7031;
    for (let i = 0; i < grain.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      grain[i] = seed >>> 24;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, noise);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, grain);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    resize();
    ctx.width = canvas.width;
    ctx.height = canvas.height;
    ctx.grain = grainNow();
    ctx.crisp = crispNow();
    // the last step: every program finished, and the graphics driver given a moment with them
    const begin = () => {
      if (disposed) return;
      made = true;
      tell();
      if (!queue.rested()) {
        raf = requestAnimationFrame(begin);
        return;
      }
      const broken = backdrop.find((part) => !gl.getProgramParameter(part.program, gl.LINK_STATUS));
      if (broken) {
        if (dev) console.warn(`[${config.name}]`, broken.shaders.map((sh) => gl.getShaderInfoLog(sh)).find(Boolean) || gl.getProgramInfoLog(broken.program));
        events.fail("shader");
        return;
      }
      each((u) => {
        gl.uniform1i(u("uNoise"), 0);
        gl.uniform1i(u("uBefore"), BEFORE_UNIT);
        gl.uniform1i(u("uOld"), OLD_UNIT);
        gl.uniform1i(u("uNew"), NEW_UNIT);
      });
      built = true;
      if (!env.hidden) raf = requestAnimationFrame(frame);
    };
    const init = config.onInit?.(ctx);
    if (!init) return begin();
    // a generator builds in slices of about 6 ms a frame, while the programs are being built
    const slice = () => {
      if (disposed) return;
      if (hold()) {
        raf = requestAnimationFrame(slice);
        return;
      }
      queue.step();
      tell();
      const end = performance.now() + (unseen() ? 30 : 6);
      try {
        for (;;) {
          const r = init.next();
          if (r.done) return begin();
          if (r.value === "frame" || performance.now() > end) break;
        }
      } catch (e) {
        if (dev) console.warn(`[${config.name}] building failed`, e);
        return begin();
      }
      raf = requestAnimationFrame(slice);
    };
    slice();
  };
  build();

  return {
    move,
    down,
    leave,
    update: (next) => {
      const sized = (next.width !== undefined && next.width !== env.width) || (next.height !== undefined && next.height !== env.height) || (next.dpr !== undefined && next.dpr !== env.dpr);
      const vis = (next.hidden !== undefined && next.hidden !== env.hidden) || (next.standby !== undefined && next.standby !== env.standby);
      const lighter = !!next.lite && !env.lite;
      if (env.opening && next.opening === false) judgeFrom = performance.now() + 1000;
      Object.assign(env, next);
      if (env.standby && sized) owed = Math.max(owed, 1);
      // a machine found modest after the scene was built keeps what was built, but draws it less finely
      if (lighter) {
        if (built) resize();
      }
      viewport.width = env.winW;
      viewport.height = env.winH;
      if (sized && built) resize();
      if (vis || (sized && env.standby)) onVisibility();
    },
    dispose: (done) => {
      disposed = true;
      cancelAnimationFrame(raf);
      queue.retire(done);
    },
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
