/*
  The order a scene's graphics programs are built in. Building one keeps a processor thread or two at work for up
  to a second, and a scene has six to twelve. Asked for all at once they take every thread the computer has, and
  on a busy laptop the page (and every other tab, which share the browser's graphics process) stands still until
  the last is done. So once the page is open they are built one after another: the live scene arrives a little
  later, over its own still picture, and the page stays free. `hold` puts the next one off (while the reader scrolls).

  A computer with power to spare (hasRoom in lib/tier.ts) gets two lanes: two programs at a time. While the page is
  still behind its opening (lib/opening.ts) there is nothing to hold up, and there are four.

  A program is only asked about once the browser says it is finished; asking sooner would wait for it.
*/
type Gl = WebGLRenderingContext | WebGL2RenderingContext;

export type GlQueue = {
  /** build `program` (its shaders and its link) when its turn comes */
  add: (program: WebGLProgram, build: () => void) => void;
  /** whether it is finished: it can be used, or asked what went wrong */
  ready: (program: WebGLProgram) => boolean;
  /** start the next one if the last is finished; call it every frame */
  step: () => void;
  /** all is built, and the graphics driver has had a moment with it (see REST) */
  rested: () => boolean;
  /** how much of what was asked for so far is finished, 0 to 1 */
  share: () => number;
  /** the scene is being left: build nothing more, finish the one in hand, then let the graphics go */
  retire: (done?: () => void) => void;
};

/*
  Leaving a scene while one of its programs is still being built used to stop the whole browser: letting go of a
  half-built program makes the graphics process wait until it is finished, four or five seconds for a large one,
  and nothing on any page is drawn meanwhile. So whoever leaves waits here, out of sight, for the browser to say
  that it is done. The finished program is kept on disk too, so the next visit to that page has it at once.
*/
export function letGo(gl: Gl, busy: () => boolean, done?: () => void) {
  const look = () => {
    if (!gl.isContextLost() && busy()) return void setTimeout(look, 80);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    done?.();
  };
  look();
}

// A finished program still has to be translated by the graphics driver for its own chip. It does so on the side, but
// a drawing that needs the program meanwhile waits for it, and every other drawing in the browser behind that: about
// a second when a browser that has been here before takes all of them from its cache at once.
// Behind the opening's cover nobody can see it wait, and the page opens only once it runs evenly.
const REST = 1200;
const REST_UNSEEN = 250;
const UNSEEN_LANES = 4;

export function glQueue(gl: Gl, hold: () => boolean = () => false, lanes = 1, unseen: () => boolean = () => false): GlQueue {
  const par = gl.getExtension("KHR_parallel_shader_compile") as { COMPLETION_STATUS_KHR: number } | null;
  const waiting: { program: WebGLProgram; build: () => void }[] = [];
  let current: WebGLProgram[] = [];
  let changed = performance.now();
  let asked = 0;
  // a browser that cannot say when it is done builds each as it is asked for
  const finished = (program: WebGLProgram) => !par || !!gl.getProgramParameter(program, par.COMPLETION_STATUS_KHR);
  const step = () => {
    const left = current.filter((program) => !finished(program));
    if (left.length < current.length) changed = performance.now();
    current = left;
    while (waiting.length && (current.length < (unseen() ? UNSEEN_LANES : lanes) || !par) && !hold()) {
      const next = waiting.shift()!;
      next.build();
      current.push(next.program);
    }
  };
  return {
    add: (program, build) => {
      waiting.push({ program, build });
      asked++;
      step();
    },
    ready: (program) => {
      step();
      return !waiting.some((w) => w.program === program) && finished(program);
    },
    step,
    rested: () => {
      step();
      return !current.length && !waiting.length && performance.now() - changed > (unseen() ? REST_UNSEEN : REST);
    },
    share: () => (asked ? 1 - (waiting.length + current.length) / asked : 0),
    retire: (done) => {
      waiting.length = 0;
      letGo(gl, () => current.some((program) => !finished(program)), done);
    },
  };
}
