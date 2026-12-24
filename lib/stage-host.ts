/*
  The page's side of a scene. While the page is behind its opening (lib/opening.ts) it starts at once; on a page in
  use it waits until that has loaded and gone quiet. Then it hands the canvas to the
  scene's worker, and from then on only passes along what the scene cannot see for itself: the pointer, how
  far the page is scrolled, the size of the window, and whether the tab is showing. All the building and
  drawing happens in the worker, so the page's own thread stays free for the words and cards.

  Where a browser cannot draw WebGL in a worker, the same scene runs on the page instead.

  A scene can also be kept on standby for the other theme (components/scene-backdrop.tsx): it is built and
  draws its first frames, then waits out of sight, so switching the theme shows it at once.
*/
import { hasRoom, lowerTier } from "@/lib/tier";
import { isOpening, report, whenOpened } from "@/lib/opening";
import { judge, whenQuiet } from "@/lib/when-quiet";
import type { StageEnv, StageHandle, StageRun } from "@/lib/stage-engine";
import type { FromStage, ToStage } from "@/lib/stage-worker";

export type StageSource = {
  /** start the scene's worker */
  worker: () => Worker;
  /** the same scene, for running on the page when a worker cannot */
  local: () => Promise<StageRun>;
  /** drawn on the most modest machine too, where the others are only a picture */
  always?: boolean;
  /** told of a press anywhere, on a link or a button too */
  anywhere?: boolean;
};

export type MountOptions = {
  /** false after a worker has already failed here: run on the page */
  useWorker: boolean;
  /** the worker could not get WebGL: the caller should mount again on a fresh canvas with useWorker false */
  onWorkerFailed: () => void;
  /** the browser took the scene's graphics away: the caller may mount again on a fresh canvas, and says if it will */
  onLost?: () => boolean;
  /** read whenever the scene is told about the page: true while it is kept ready for the other theme */
  standby?: { readonly current: boolean };
};

export type StageMount = {
  /** stop the scene and let go of everything */
  stop: () => void;
  /** tell the scene again about the page (after `standby` changed) */
  sync: () => void;
};

/** A scene became ready (or found it cannot draw here): `detail.standby` says whether it is the one on show. */
export type SceneReady = CustomEvent<{ standby: boolean }>;
export const sceneReady = (standby: boolean) => {
  if (!standby) report("scene", 1);
  window.dispatchEvent(new CustomEvent("scene-ready", { detail: { standby } }));
};

export function mountStage(canvas: HTMLCanvasElement, source: StageSource, options: MountOptions): StageMount {
  // the picture fades in once it is drawn; until then the page's own gradient shows
  canvas.style.opacity = "0";
  canvas.style.transition = "opacity 0.9s ease";

  let disposed = false;
  let worker: Worker | null = null;
  let handle: StageHandle | null = null;
  const cleanups: (() => void)[] = [];

  // while the reader types, or scrolls, the scene steps back so the page stays quick
  let typing = false;
  let scrolling = false;
  // the head script (app/layout.tsx) marks the page calm while nothing moves on it, and lite on a modest machine
  const root = document.documentElement;
  // how far the page can scroll: measured with the rest, so a scrolling page is not measured again for every frame
  let far = 1;
  // The scenes let the day pass as the page is scrolled. A page with next to nothing to scroll goes only as far as it
  // is scrolled: a thumb's width would otherwise turn noon into night, under words that have not moved.
  const scrollNow = () => Math.min(1, Math.max(0, window.scrollY / Math.max(far, window.innerHeight * 0.5)));
  // on a touch screen the canvas is as tall as the screen gets (100lvh) and stays so: the window's own height
  // changes each time the address bar slides away, and a new canvas size mid-scroll is a stall
  const touch = window.matchMedia("(pointer: coarse)").matches;
  const readEnv = (): StageEnv => {
    far = Math.max(1, root.scrollHeight - window.innerHeight);
    return {
      width: canvas.clientWidth || window.innerWidth,
      height: canvas.clientHeight || window.innerHeight,
      winW: window.innerWidth,
      winH: touch ? canvas.clientHeight || window.innerHeight : window.innerHeight,
      dpr: window.devicePixelRatio || 1,
      scroll: scrollNow(),
      hidden: document.hidden,
      coarse: touch,
      busy: typing || scrolling,
      calm: root.hasAttribute("data-calm"),
      lite: root.hasAttribute("data-lite"),
      standby: !!options.standby?.current,
      room: hasRoom(),
      pick: Number(root.dataset.flower) || 0,
      still: root.hasAttribute("data-still"),
      opening: isOpening(),
    };
  };

  const send = (m: ToStage) => {
    if (worker) worker.postMessage(m);
    else if (!handle || m.type === "init") return;
    else if (m.type === "env") handle.update(m.env);
    else if (m.type === "move") handle.move(m.x, m.y);
    else if (m.type === "down") handle.down(m.x, m.y);
    else if (m.type === "leave") handle.leave();
  };
  // a scene is never cut off mid-build: it closes itself once that is safe (lib/gl-queue.ts)
  const letGo = () => {
    cleanups.splice(0).forEach((c) => c());
    send({ type: "stop" });
    worker = null;
    handle?.dispose();
    handle = null;
  };
  const progress = (share: number) => report("scene", share);
  const shown = () => {
    if (disposed) return;
    // behind the opening's cover there is nobody to fade in for
    if (isOpening()) canvas.style.transition = "none";
    canvas.style.opacity = "1";
    // the still picture under it (and the "painting" note) can go once the live one has faded in
    canvas.parentElement?.setAttribute("data-ready", "");
    sceneReady(!!options.standby?.current);
  };
  // a machine that cannot keep up: the page drops its own costly touches too (the frosted glass over the scene,
  // which the browser blurs again for every frame the scene draws), here and on the pages after this one
  const slow = () => {
    if (root.hasAttribute("data-lite")) return;
    lowerTier("mid");
    send({ type: "env", env: { lite: true } });
  };
  // a modest phone that cannot keep up at all: the sharp still comes back, here and on the pages after this one
  const weak = () => {
    lowerTier("low");
    letGo();
    canvas.style.opacity = "0";
    canvas.parentElement?.removeAttribute("data-ready");
    canvas.parentElement?.setAttribute("data-failed", "");
    report("scene", 1);
  };
  // a machine that cannot draw the scene keeps its still picture for good, without the "painting" note
  const hide = () => {
    letGo();
    canvas.style.display = "none";
    canvas.parentElement?.removeAttribute("data-ready");
    canvas.parentElement?.setAttribute("data-failed", "");
    sceneReady(!!options.standby?.current);
  };
  // its graphics are gone: the picture stands in while the scene begins again
  const lost = () => {
    if (!options.onLost?.()) return hide();
    canvas.parentElement?.removeAttribute("data-ready");
  };

  const start = () => {
    if (disposed) return;
    // found too modest since the page began (lib/when-quiet.ts): its still stays
    if (root.hasAttribute("data-still") && !source.always) return hide();
    const env = readEnv();
    const canWork = options.useWorker && typeof Worker === "function" && typeof canvas.transferControlToOffscreen === "function";
    if (canWork) {
      try {
        worker = source.worker();
        const off = canvas.transferControlToOffscreen();
        worker.onmessage = (e: MessageEvent<FromStage>) => {
          if (disposed) return;
          if (e.data.type === "ready") shown();
          else if (e.data.type === "progress") progress(e.data.share);
          else if (e.data.type === "slow") slow();
          else if (e.data.type === "weak") weak();
          else if (e.data.type === "lost") lost();
          else if (e.data.why === "context") options.onWorkerFailed();
          else hide();
        };
        worker.onerror = (e) => {
          if (disposed) return;
          if (process.env.NODE_ENV !== "production") console.warn("[stage] worker failed:", e.message, e.filename, e.lineno);
          options.onWorkerFailed();
        };
        worker.postMessage({ type: "init", canvas: off, env } satisfies ToStage, [off]);
      } catch {
        worker?.terminate();
        worker = null;
        options.onWorkerFailed();
        return;
      }
    } else {
      source
        .local()
        .then((run) => {
          if (!disposed) handle = run(canvas, env, { ready: shown, progress, fail: hide, slow, weak, lost });
        })
        // its code cannot be had (a line that dropped, a page left open over a new publishing of the site)
        .catch(() => !disposed && hide());
    }

    // the pointer is passed on at most once a frame
    let moveTo: { x: number; y: number } | null = null;
    let tick = 0;
    let envDue = false;
    let scrollDue = false;
    const flush = () => {
      tick = 0;
      if (moveTo) send({ type: "move", x: moveTo.x, y: moveTo.y });
      moveTo = null;
      if (envDue) send({ type: "env", env: readEnv() });
      else if (scrollDue) send({ type: "env", env: { scroll: scrollNow(), busy: typing || scrolling } });
      envDue = scrollDue = false;
    };
    const queue = () => {
      if (!tick) tick = requestAnimationFrame(flush);
    };
    // a finger on a row that scrolls sideways (the project cards) is working that row, not touching the scene
    const onRow = (t: EventTarget | null) => t instanceof Element && !!t.closest(".pj-rail, [data-own-touch]");
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && onRow(e.target)) return;
      moveTo = { x: e.clientX, y: e.clientY };
      queue();
    };
    const onTouch = (e: TouchEvent) => {
      if (!e.touches[0] || onRow(e.target)) return;
      moveTo = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      queue();
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!source.anywhere && t && t.closest("a, button, input, textarea, select, label, [role=button], [contenteditable]")) return;
      if (e.pointerType !== "mouse" && onRow(t)) return;
      send({ type: "down", x: e.clientX, y: e.clientY });
    };
    const onLeave = () => send({ type: "leave" });
    const onEnv = () => {
      envDue = true;
      queue();
    };
    let scrollRest = 0;
    const onScroll = () => {
      scrolling = true;
      window.clearTimeout(scrollRest);
      scrollRest = window.setTimeout(() => {
        scrolling = false;
        scrollDue = true;
        queue();
      }, 220);
      scrollDue = true;
      queue();
    };
    const field = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    const onFocusIn = (e: FocusEvent) => {
      if (!field(e.target)) return;
      typing = true;
      onEnv();
    };
    const onFocusOut = () => {
      typing = false;
      onEnv();
    };
    // a hidden tab runs no frames, so this one is sent at once; so is the page going calm or waking
    const onVisibility = () => send({ type: "env", env: { hidden: document.hidden } });
    const onCalm = () => send({ type: "env", env: { calm: root.hasAttribute("data-calm") } });

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("touchmove", onTouch, { passive: true });
    window.addEventListener("blur", onLeave);
    document.documentElement.addEventListener("pointerleave", onLeave);
    window.addEventListener("resize", onEnv);
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("calm", onCalm);
    window.addEventListener("flower", onEnv);
    if (env.opening) cleanups.push(whenOpened(() => send({ type: "env", env: { opening: false } })));
    // a scrollbar appearing or leaving changes the canvas width, and a page growing changes how far "the
    // bottom" is, without any window resize
    const sizeWatch = typeof ResizeObserver === "function" ? new ResizeObserver(onEnv) : null;
    sizeWatch?.observe(canvas);
    sizeWatch?.observe(document.body);
    cleanups.push(() => {
      cancelAnimationFrame(tick);
      sizeWatch?.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("touchmove", onTouch);
      window.removeEventListener("blur", onLeave);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("resize", onEnv);
      window.removeEventListener("scroll", onScroll);
      window.clearTimeout(scrollRest);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("calm", onCalm);
      window.removeEventListener("flower", onEnv);
    });
  };

  // One kept for the other theme is built only while nobody is doing anything, whichever page that is on; if the
  // theme is switched before that, at once.
  let cancel = () => {};
  let begun = false;
  const wanted = () => {
    if (begun || disposed || (options.standby?.current && !root.hasAttribute("data-calm"))) return;
    begun = true;
    window.removeEventListener("calm", wanted);
    // while the page is opening there is nothing to wait for: how the machine did so far is looked at (the
    // timers that ran late while this code arrived first have to say so), and off it goes
    if (isOpening() && !options.standby?.current) {
      const timer = window.setTimeout(() => {
        judge();
        start();
      }, 60);
      cancel = () => window.clearTimeout(timer);
    } else cancel = whenQuiet(start);
  };
  window.addEventListener("calm", wanted);
  wanted();

  return {
    stop: () => {
      disposed = true;
      window.removeEventListener("calm", wanted);
      cancel();
      letGo();
    },
    sync: () => {
      send({ type: "env", env: readEnv() });
      wanted();
    },
  };
}
