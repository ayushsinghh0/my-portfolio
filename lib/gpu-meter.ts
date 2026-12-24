/*
  What a drawn frame costs the graphics chip, and whether it is keeping up. How often a scene is given its
  turn says little about that: the browser goes on offering frames while the chip falls behind, and it is the page
  that then waits. Both answers arrive by themselves a frame or two later, so nothing is ever held up by asking. Where
  a browser has no such clock (Firefox, Safari) the second one has to do.
*/
const EVERY = 4;
const KEPT = 5;

export type Meter = ReturnType<typeof gpuMeter>;

export function gpuMeter(gl: WebGL2RenderingContext | null) {
  const clock = gl?.getExtension("EXT_disjoint_timer_query_webgl2") as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null | undefined;
  let asked: WebGLQuery | null = null;
  let open = false;
  let turn = 0;
  let stale = false;
  // the frames given to the chip and not yet known to be finished, the oldest first
  const sent: WebGLSync[] = [];
  const seen: number[] = [];

  const read = () => {
    if (!gl || !clock || !asked || open || !gl.getQueryParameter(asked, gl.QUERY_RESULT_AVAILABLE)) return;
    const ms = Number(gl.getQueryParameter(asked, gl.QUERY_RESULT)) / 1e6;
    if (!stale && !gl.getParameter(clock.GPU_DISJOINT_EXT) && ms > 0) {
      seen.push(ms);
      if (seen.length > KEPT) seen.shift();
    }
    stale = false;
    gl.deleteQuery(asked);
    asked = null;
  };

  return {
    /** false where the browser does not say what a frame costs */
    timed: !!clock,
    /** around everything a frame draws. every: measured each time, while it is being settled what the machine can do */
    begin: (every?: boolean) => {
      read();
      if (!gl || !clock || asked || (turn++ % EVERY && !every)) return;
      asked = gl.createQuery();
      if (!asked) return;
      gl.beginQuery(clock.TIME_ELAPSED_EXT, asked);
      open = true;
    },
    end: () => {
      if (!gl) return;
      if (open && clock) gl.endQuery(clock.TIME_ELAPSED_EXT);
      open = false;
      const mark = sent.length < 3 ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (mark) sent.push(mark);
    },
    /** the frame before the last is still being drawn. (One ahead is how a chip works, and some browsers are a frame
     *  late in saying that it is done.) */
    behind: () => {
      // (nothing at all is what a browser says that has taken the graphics away)
      while (gl && sent.length && gl.getSyncParameter(sent[0], gl.SYNC_STATUS) !== gl.UNSIGNALED) gl.deleteSync(sent.shift()!);
      return sent.length > 1;
    },
    /** ms a frame costs, the middle one of the last few; 0 while that is not known */
    cost: () => (seen.length < 3 ? 0 : [...seen].sort((a, b) => a - b)[seen.length >> 1]),
    /** the least of them: what it costs with nothing else on the chip */
    least: () => (seen.length < 3 ? 0 : Math.min(...seen)),
    /** the picture has changed: what was measured was another one */
    reset: () => {
      seen.length = 0;
      stale = !!asked;
    },
  };
}
