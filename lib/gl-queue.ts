/*
  The order a scene's graphics programs are built in. Building one keeps a processor thread or two at work for up
  to a second, and a scene has six to twelve. Asked for all at once they take every thread the computer has, and
  on a busy laptop the page (and every other tab, which share the browser's graphics process) stands still until
  the last is done. So once the page is open they are built one after another: the live scene arrives a little
  later, over its own still picture, and the page stays free. Behind the loading screen, where nobody is waiting
  on a frame, they go together.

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
};

export function glQueue(gl: Gl, together: () => boolean): GlQueue {
  const par = gl.getExtension("KHR_parallel_shader_compile") as { COMPLETION_STATUS_KHR: number } | null;
  const waiting: { program: WebGLProgram; build: () => void }[] = [];
  let current: WebGLProgram | null = null;
  // a browser that cannot say when it is done builds each as it is asked for
  const finished = (program: WebGLProgram) => !par || !!gl.getProgramParameter(program, par.COMPLETION_STATUS_KHR);
  const step = () => {
    if (!waiting.length) return;
    if (current && finished(current)) current = null;
    while (waiting.length && (!current || !par || together())) {
      const next = waiting.shift()!;
      next.build();
      current = next.program;
    }
  };
  return {
    add: (program, build) => {
      waiting.push({ program, build });
      step();
    },
    ready: (program) => {
      step();
      return !waiting.some((w) => w.program === program) && finished(program);
    },
    step,
  };
}
