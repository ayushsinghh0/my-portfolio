"use client";

import { type RefObject, useEffect, useRef, useState } from "react";
import { whenQuiet } from "@/lib/when-quiet";
import type { FromSky, SkyHandle, SkyState, ToSky } from "@/lib/sky";

/**
 * Full-screen backdrop.
 * Dark theme: near-black sky with a few stars, under a canvas of fine branches.
 * Light theme: a mountain sunset drawn entirely here, frame by frame, from
 * arithmetic. No photo and no video file: the ranges stand still while cloud
 * streams over them, mist pours through the valleys and birds cross the sky.
 *
 * The scene keeps its slow drift even when the system asks for reduced motion:
 * it is ambient, never flashes, and the page would otherwise look broken on the
 * many Windows machines that ship with animation effects switched off.
 */

/**
 * Dark theme: fine twigs grow in from the edges, thick at the sides of the
 * screen and faint behind the content, each ending in a dense tuft like the
 * hair of a root, then sit still. Touch one with the pointer and fire runs
 * along it from that spot, in small flickering strips that throw off embers,
 * out to the tips and back toward the stem, once.
 */
function useBranches(baseRef: RefObject<HTMLCanvasElement | null>, glowRef: RefObject<HTMLCanvasElement | null>) {
  useEffect(() => {
    const base = baseRef.current;
    const glow = glowRef.current;
    const bctx = base?.getContext("2d");
    const gctx = glow?.getContext("2d");
    if (!base || !glow || !bctx || !gctx) return;

    type Tree = { n: number; pending: number; tries: number; tuft: number; inner: boolean; replant: () => void };
    type Spark = { heads: number[]; up: number; from: number; gone: number; reach: number };
    type Ember = { x: number; y: number; vx: number; vy: number; life: number; span: number };

    const root = document.documentElement;
    const CELL = 80;
    const MAX = 56000;
    const TREE_MAX = 3000;
    const R15 = Math.PI / 12;
    // hair-thin lines: the stems a little firmer than the tufts they end in
    const STEM = { width: 0.62, edge: "rgba(255, 255, 255, 0.2)", middle: "rgba(255, 255, 255, 0.085)" };
    const TUFT = { width: 0.45, edge: "rgba(255, 255, 255, 0.17)", middle: "rgba(255, 255, 255, 0.07)" };
    // the bushes behind the cards: all but invisible until fire runs through them
    const INNER = "rgba(255, 255, 255, 0.045)";

    let w = 0;
    let h = 0;
    let cols = 1;
    let count = 0;
    // the twigs at the edges keep the budget they always had; the bushes behind the cards get their own
    let innerCount = 0;
    const EDGE_MAX = 40000;
    const INNER_MAX = 16000;
    // every twig, and how the twigs join up: that is what lets fire follow the wood
    const segs = new Float32Array(MAX * 4);
    const parent = new Int32Array(MAX);
    const kidA = new Int32Array(MAX);
    const kidB = new Int32Array(MAX);
    const depth = new Int32Array(MAX);
    const heat = new Float32Array(MAX);
    const lit = new Uint8Array(MAX);
    let hot: number[] = [];
    let sparks: Spark[] = [];
    let embers: Ember[] = [];
    let buckets = new Map<number, number[]>();
    let steps: Array<() => void> = [];
    let raf = 0;
    let lastGrow = 0;
    let lastFrame = 0;
    let grownFor = "";
    let stepDebt = 0;
    let growDebt = 0;
    let drawn = false;
    let ink = "";
    let pen = 0;
    // the theme switch hangs here: nothing grows over it
    const lamp = { x: -1e4, y: -1e4, r: 0 };

    const nearLamp = (x: number, y: number) => {
      const dx = x - lamp.x;
      return (y < lamp.y ? Math.abs(dx) : Math.hypot(dx, y - lamp.y)) < lamp.r;
    };
    // the middle of the page, where the content sits: twigs thin out and fade here
    const inMiddle = (x: number, y: number) => {
      const dx = (x - w * 0.5) / (w * 0.37);
      const dy = (y - h * 0.56) / (h * 0.43);
      return dx * dx + dy * dy < 1;
    };

    const step = (x: number, y: number, rad: number, tree: Tree, from: number) => {
      tree.pending -= 1;
      const age = from < 0 ? 0 : depth[from] + 1;
      // far enough from its stem, a twig breaks into a tuft: shorter, finer and much busier
      const tuft = age > tree.tuft;
      const len = Math.random() * (tuft ? 3.6 : 6);
      const nx = x + len * Math.cos(rad);
      const ny = y + len * Math.sin(rad);
      if (count < MAX && (tree.inner ? innerCount < INNER_MAX : count - innerCount < EDGE_MAX) && !nearLamp(nx, ny)) {
        tree.n += 1;
        if (tree.inner) innerCount += 1;
        const mx = (x + nx) / 2;
        const my = (y + ny) / 2;
        const middle = inMiddle(mx, my);
        const kind = tuft ? TUFT : STEM;
        const want = tree.inner ? INNER : middle ? kind.middle : kind.edge;
        if (want !== ink) {
          ink = want;
          bctx.strokeStyle = want;
        }
        if (kind.width !== pen) {
          pen = kind.width;
          bctx.lineWidth = pen;
        }
        bctx.beginPath();
        bctx.moveTo(x, y);
        bctx.lineTo(nx, ny);
        bctx.stroke();
        const id = count++;
        segs[id * 4] = x;
        segs[id * 4 + 1] = y;
        segs[id * 4 + 2] = nx;
        segs[id * 4 + 3] = ny;
        parent[id] = from;
        kidA[id] = -1;
        kidB[id] = -1;
        depth[id] = age;
        if (from >= 0) {
          if (kidA[from] < 0) kidA[from] = id;
          else kidB[from] = id;
        }
        if (mx >= 0 && my >= 0 && mx < w && my < h) {
          const key = Math.floor(my / CELL) * cols + Math.floor(mx / CELL);
          let bucket = buckets.get(key);
          if (!bucket) buckets.set(key, (bucket = []));
          bucket.push(id);
        }
        if (nx > -100 && nx < w + 100 && ny > -100 && ny < h + 100) {
          // young trees branch freely; a tuft branches hard for a short way and then gives out;
          // behind the content, and once a tree is large, growth thins
          const rate =
            tree.inner ? (tree.n > 1000 ? 0.1 : 0.6)
            : tree.n <= 30 ? 0.8
            : tree.n > TREE_MAX ? 0.3
            : age > tree.tuft + 18 ? 0.2
            : tuft ? 0.56
            : middle ? 0.45
            : 0.515;
          const spread = tuft ? R15 * 1.5 : R15;
          for (const side of [1, -1]) {
            if (Math.random() >= rate) continue;
            const next = rad + side * Math.random() * spread;
            tree.pending += 1;
            steps.push(() => step(nx, ny, next, tree, id));
          }
        }
      }
      // a tree that withers young is planted again, so its corner is never left bare
      if (tree.pending === 0 && tree.n < 260 && tree.tries < 7 && count < MAX) {
        tree.tries += 1;
        tree.replant();
      }
    };

    const plant = (sx: () => number, sy: () => number, dir: () => number, inner = false) => {
      const tree: Tree = { n: 0, pending: 0, tries: 0, tuft: 0, inner, replant: () => {} };
      tree.replant = () => {
        tree.n = 0;
        tree.tuft = 46 + Math.random() * 34;
        tree.pending += 1;
        steps.push(() => step(sx(), sy(), dir(), tree, -1));
      };
      tree.replant();
    };

    // one round of growth: about half the open tips put out a twig. A round that runs past the frame's time
    // budget hands its untouched tips on to the next frame, so the growth never stalls the page.
    const advance = (deadline: number) => {
      const prev = steps;
      steps = [];
      for (let i = 0; i < prev.length; i++) {
        if ((i & 15) === 15 && performance.now() > deadline) {
          for (; i < prev.length; i++) steps.push(prev[i]);
          break;
        }
        const fn = prev[i];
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
      ink = "";
      pen = 0;
      count = 0;
      innerCount = 0;
      hot = [];
      sparks = [];
      embers = [];
      heat.fill(0);
      lit.fill(0);
      buckets = new Map();
      steps = [];

      const lampBox = document.querySelector(".bulb-toggle")?.getBoundingClientRect();
      if (lampBox && lampBox.width > 0) {
        lamp.x = lampBox.left + lampBox.width / 2;
        lamp.y = lampBox.top + lampBox.height / 2;
        lamp.r = Math.max(lampBox.width, lampBox.height) / 2 + 95;
      } else {
        lamp.x = -1e4;
        lamp.y = -1e4;
        lamp.r = 0;
      }

      const at = (v: number) => () => v;
      const between = (a: number, b: number) => () => a + Math.random() * (b - a);
      const turn = between(0, Math.PI * 2);
      const down = between(Math.PI / 2 - 0.35, Math.PI / 2 + 0.35);
      const up = between(-Math.PI / 2 - 0.35, -Math.PI / 2 + 0.35);
      const right = between(-0.35, 0.35);
      const left = between(Math.PI - 0.35, Math.PI + 0.35);
      if (w >= 640) {
        // thick down the left side and the right, nothing near the lamp, little behind the cards
        plant(at(-5), between(h * 0.06, h * 0.22), right);
        plant(at(-5), between(h * 0.28, h * 0.44), right);
        plant(at(-5), between(h * 0.5, h * 0.66), right);
        plant(at(-5), between(h * 0.72, h * 0.94), right);
        plant(between(w * 0.02, w * 0.1), at(-5), down);
        plant(between(w * 0.12, w * 0.2), at(-5), down);
        plant(between(w * 0.02, w * 0.12), at(h + 5), up);
        plant(between(w * 0.14, w * 0.26), at(h + 5), up);
        plant(at(w + 5), between(h * 0.36, h * 0.54), left);
        plant(at(w + 5), between(h * 0.6, h * 0.78), left);
        plant(at(w + 5), between(h * 0.82, h * 0.96), left);
        plant(between(w * 0.88, w * 0.98), at(h + 5), up);
        plant(between(w * 0.74, w * 0.86), at(h + 5), up);
        plant(between(w * 0.24, w * 0.38), at(-5), down);
        plant(between(w * 0.56, w * 0.7), at(-5), down);
        plant(between(w * 0.4, w * 0.6), at(h + 5), up);
        plant(between(w * 0.22, w * 0.3), at(h * 0.2), turn);
        // behind the cards, a loose grid of faint bushes for the fire to run along when one is hovered
        for (let i = 0; i < 6; i++) {
          for (let j = 0; j < 3; j++) {
            plant(between(w * (0.2 + i * 0.1), w * (0.28 + i * 0.1)), between(h * (0.3 + j * 0.2), h * (0.42 + j * 0.2)), turn, true);
          }
        }
      } else {
        plant(between(w * 0.05, w * 0.5), at(-5), down);
        plant(at(-5), between(h * 0.3, h * 0.7), right);
        plant(at(w + 5), between(h * 0.45, h * 0.85), left);
        plant(between(w * 0.1, w * 0.9), at(h + 5), up);
        plant(between(w * 0.1, w * 0.9), at(h + 5), up);
      }
      grownFor = w + "x" + h;
    };

    const nearest = (x: number, y: number, reach: number) => {
      let best = -1;
      let bestD = reach * reach;
      const c0 = Math.max(0, Math.floor((x - reach) / CELL));
      const c1 = Math.min(cols - 1, Math.floor((x + reach) / CELL));
      const r0 = Math.max(0, Math.floor((y - reach) / CELL));
      const r1 = Math.floor((y + reach) / CELL);
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const bucket = buckets.get(r * cols + c);
          if (!bucket) continue;
          for (const id of bucket) {
            const i = id * 4;
            const dx = (segs[i] + segs[i + 2]) / 2 - x;
            const dy = (segs[i + 1] + segs[i + 3]) / 2 - y;
            const d = dx * dx + dy * dy;
            if (d < bestD) {
              bestD = d;
              best = id;
            }
          }
        }
      }
      return best;
    };

    const ignite = (id: number, v: number) => {
      if (v > heat[id]) heat[id] = v;
      if (!lit[id]) {
        lit[id] = 1;
        hot.push(id);
      }
    };

    /** The burning front throws off an ember now and then: a tiny streak that jitters, rises and dies. */
    const shed = (id: number) => {
      if (embers.length > 150 || Math.random() > 0.17) return;
      const i = id * 4;
      const dx = segs[i + 2] - segs[i];
      const dy = segs[i + 3] - segs[i + 1];
      const len = Math.hypot(dx, dy) || 1;
      const side = Math.random() < 0.5 ? 1 : -1;
      const speed = 40 + Math.random() * 120;
      const span = 0.22 + Math.random() * 0.45;
      embers.push({
        x: segs[i + 2],
        y: segs[i + 3],
        vx: ((-dy / len) * side * 0.85 + (dx / len) * 0.4) * speed,
        vy: ((dx / len) * side * 0.85 + (dy / len) * 0.4) * speed - 25,
        life: span,
        span,
      });
    };

    /** Start a fire at the twig nearest this point, if the pointer is actually touching one. */
    const strike = (x: number, y: number, touch: number, reach: number) => {
      const id = nearest(x, y, touch);
      if (id < 0) return false;
      sparks.push({ heads: [id], up: parent[id], from: id, gone: 0, reach });
      if (sparks.length > 20) sparks.shift();
      return true;
    };

    let hovered: Element | null = null;
    let hoverAmt = 0;
    let lastBlaze = 0;
    let hoverBox = { left: 0, top: 0, right: 0, bottom: 0 };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!root.classList.contains("dark")) return;
      let dt = Math.min((now - lastFrame) / 1000, 0.05);
      lastFrame = now;
      // while developing, the fire can be slowed right down so a single frame of it can be studied
      if (process.env.NODE_ENV !== "production") dt *= (window as unknown as { __sceneSlow?: number }).__sceneSlow ?? 1;
      if (grownFor !== window.innerWidth + "x" + window.innerHeight && now - lastGrow > 400) {
        lastGrow = now;
        start();
      }
      // growth keeps the same pace whatever the screen's refresh rate, starts once the page has loaded (the
      // loading panel covers it until then) and spends at most a few milliseconds of each frame
      if (steps.length && document.readyState === "complete") {
        const deadline = performance.now() + 5;
        growDebt += dt / 0.011;
        let turns = Math.min(Math.floor(growDebt), 6);
        growDebt -= Math.floor(growDebt);
        if (process.env.NODE_ENV !== "production" && (window as unknown as { __sceneFast?: boolean }).__sceneFast) turns = 5000;
        for (; turns > 0 && steps.length && performance.now() < deadline; turns--) advance(deadline);
      }

      const card = document.querySelector(".tile:hover");
      if (card !== hovered) {
        hovered = card;
        lastBlaze = 0;
      }
      if (hovered) hoverBox = hovered.getBoundingClientRect();
      hoverAmt += ((hovered ? 1 : 0) - hoverAmt) * Math.min(1, dt * 7);
      // while a card is hovered, fire keeps catching in the twigs behind it
      if (hovered && now - lastBlaze > 450) {
        lastBlaze = now;
        const bw = hoverBox.right - hoverBox.left;
        const bh = hoverBox.bottom - hoverBox.top;
        for (let k = 0; k < 4; k++) {
          strike(hoverBox.left + (0.08 + 0.84 * Math.random()) * bw, hoverBox.top + (0.1 + 0.8 * Math.random()) * bh, 90, 190);
        }
      }

      if (!sparks.length && !hot.length && !embers.length && hoverAmt < 0.01) {
        if (drawn) gctx.clearRect(0, 0, w, h);
        drawn = false;
        return;
      }
      drawn = true;
      gctx.clearRect(0, 0, w, h);
      gctx.lineCap = "round";

      // each fire moves on a few twigs, out toward the tips and back toward the root
      stepDebt += dt * 105;
      let run = Math.min(Math.floor(stepDebt), 14);
      stepDebt -= Math.floor(stepDebt);
      for (; run > 0; run--) {
        for (const s of sparks) {
          const v = 1 - s.gone / s.reach;
          if (v <= 0.05) {
            s.heads = [];
            s.up = -1;
            continue;
          }
          const next: number[] = [];
          for (const id of s.heads) {
            ignite(id, v);
            if (v > 0.25) shed(id);
            if (kidA[id] >= 0) next.push(kidA[id]);
            if (kidB[id] >= 0) next.push(kidB[id]);
          }
          if (s.up >= 0) {
            ignite(s.up, v * 0.85);
            // now and then it spills into a side branch on the way
            const other = kidA[s.up] === s.from ? kidB[s.up] : kidA[s.up];
            if (other >= 0 && Math.random() < 0.3) next.push(other);
            s.from = s.up;
            s.up = parent[s.up];
          }
          if (next.length > 9) next.length = 9;
          s.heads = next;
          s.gone += 1;
        }
      }
      sparks = sparks.filter((s) => s.heads.length > 0 || s.up >= 0);

      gctx.globalCompositeOperation = "lighter";

      // White-hot where the fire is now, then yellow, orange and red behind it. Behind the
      // front only some strips show at any moment, and which ones changes many times a
      // second: that is what makes it dance instead of glow.
      if (hot.length) {
        const cool = Math.pow(0.5, dt / 0.28);
        const beat = Math.floor(now / 70);
        const tiers = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
        const keep: number[] = [];
        for (const id of hot) {
          const v = heat[id];
          const dance = (Math.imul((depth[id] >> 1) * 31 + (id >> 3) + beat * 7919, 0x9e3779b1) >>> 24) / 255;
          if (v > 0.78 || dance > 0.45) {
            const tier = tiers[v > 0.62 ? 0 : v > 0.36 ? 1 : v > 0.18 ? 2 : 3];
            const i = id * 4;
            tier.moveTo(segs[i], segs[i + 1]);
            tier.lineTo(segs[i + 2], segs[i + 3]);
          }
          const left = v * cool;
          if (left < 0.06) {
            heat[id] = 0;
            lit[id] = 0;
          } else {
            heat[id] = left;
            keep.push(id);
          }
        }
        hot = keep;
        gctx.lineWidth = 5;
        gctx.strokeStyle = "rgba(255, 84, 8, 0.11)";
        gctx.stroke(tiers[0]);
        gctx.stroke(tiers[1]);
        gctx.lineWidth = 1;
        gctx.strokeStyle = "rgba(226, 44, 4, 0.7)";
        gctx.stroke(tiers[3]);
        gctx.lineWidth = 1.15;
        gctx.strokeStyle = "rgba(255, 110, 0, 0.88)";
        gctx.stroke(tiers[2]);
        gctx.lineWidth = 1.35;
        gctx.strokeStyle = "rgba(255, 196, 26, 0.97)";
        gctx.stroke(tiers[1]);
        gctx.lineWidth = 1.6;
        gctx.strokeStyle = "rgba(255, 248, 208, 1)";
        gctx.stroke(tiers[0]);
      }

      // embers: yellow when they leave the wood, orange, then red as they die
      if (embers.length) {
        const paths = [new Path2D(), new Path2D(), new Path2D()];
        for (const e of embers) {
          e.life -= dt;
          e.vx += (Math.random() - 0.5) * 1000 * dt;
          e.vy += (Math.random() - 0.5) * 1000 * dt - 70 * dt;
          e.vx *= 1 - 2.4 * dt;
          e.vy *= 1 - 2.4 * dt;
          e.x += e.vx * dt;
          e.y += e.vy * dt;
          const k = e.life / e.span;
          const path = paths[k > 0.6 ? 0 : k > 0.3 ? 1 : 2];
          path.moveTo(e.x, e.y);
          path.lineTo(e.x - e.vx * 0.03, e.y - e.vy * 0.03);
        }
        embers = embers.filter((e) => e.life > 0);
        gctx.lineWidth = 1.3;
        gctx.strokeStyle = "rgba(255, 232, 150, 0.95)";
        gctx.stroke(paths[0]);
        gctx.lineWidth = 1.15;
        gctx.strokeStyle = "rgba(255, 128, 10, 0.85)";
        gctx.stroke(paths[1]);
        gctx.lineWidth = 1;
        gctx.strokeStyle = "rgba(226, 40, 4, 0.6)";
        gctx.stroke(paths[2]);
      }
      gctx.globalCompositeOperation = "source-over";
    };

    let lastX = -1e4;
    let lastY = -1e4;
    let lastStrike = 0;
    const onMove = (e: PointerEvent) => {
      if (!root.classList.contains("dark")) return;
      const now = performance.now();
      const moved = Math.hypot(e.clientX - lastX, e.clientY - lastY);
      if (moved < 12 || now - lastStrike < 60) return;
      // look along the path the pointer just took, so a fast sweep still touches what it crossed
      const hops = moved > 400 ? 1 : Math.min(6, Math.ceil(moved / 28));
      let fired = 0;
      for (let k = 1; k <= hops && fired < 2; k++) {
        const f = k / hops;
        if (strike(lastX + (e.clientX - lastX) * f, lastY + (e.clientY - lastY) * f, 15, 240)) fired++;
      }
      lastX = e.clientX;
      lastY = e.clientY;
      if (fired) lastStrike = now;
    };
    // a click or tap reaches further and sends the fire further
    const onDown = (e: PointerEvent) => {
      if (!root.classList.contains("dark")) return;
      lastX = e.clientX;
      lastY = e.clientY;
      if (strike(e.clientX, e.clientY, 70, 420)) lastStrike = performance.now();
    };
    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) raf = requestAnimationFrame(frame);
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    if (process.env.NODE_ENV !== "production") (window as unknown as { __twigs?: () => number[] }).__twigs = () => [count, innerCount];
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

export function SceneCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const branchRef = useRef<HTMLCanvasElement>(null);
  const glowRef = useRef<HTMLCanvasElement>(null);
  // a canvas handed to a worker cannot be taken back: if the worker cannot draw, a fresh canvas is drawn on here
  const [useWorker, setUseWorker] = useState(true);

  useBranches(branchRef, glowRef);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const root = document.documentElement;
    let disposed = false;
    let worker: Worker | null = null;
    let handle: SkyHandle | null = null;
    const cleanups: (() => void)[] = [];

    const card: SkyState["card"] = { on: false, x: 0, y: 0, hw: 0, hh: 0, tint: [1, 1, 1] };
    const read = (): SkyState => ({
      winW: window.innerWidth,
      winH: window.innerHeight,
      dpr: window.devicePixelRatio || 1,
      dark: root.classList.contains("dark"),
      hidden: document.hidden,
      scrollY: window.scrollY,
      card: { ...card, tint: [...card.tint] },
    });
    const send = (m: ToSky) => {
      if (worker) worker.postMessage(m);
      else if (!handle || m.type === "init") return;
      else if (m.type === "state") handle.update(m.state);
      else if (m.type === "move") handle.move(m.x, m.y);
      else if (m.type === "down") handle.down(m.x, m.y);
      else handle.gone();
    };
    const shown = () => {
      if (!disposed) canvas.dataset.ready = "true";
    };
    const hide = () => {
      canvas.style.display = "none";
    };

    // The sky is decoration: it is set up only once the page has loaded and gone quiet, and it is drawn in a
    // worker, so the words and cards never wait for it. (On a light page with its own scene this canvas is
    // gone before then.)
    const start = () => {
      if (disposed) return;
      if (useWorker && typeof Worker === "function" && typeof canvas.transferControlToOffscreen === "function") {
        try {
          worker = new Worker(new URL("../lib/sky.worker.ts", import.meta.url));
          const off = canvas.transferControlToOffscreen();
          worker.onmessage = (e: MessageEvent<FromSky>) => {
            if (e.data.type === "ready") shown();
            else if (e.data.why === "context") setUseWorker(false);
            else hide();
          };
          worker.onerror = () => setUseWorker(false);
          worker.postMessage({ type: "init", canvas: off, state: read() } satisfies ToSky, [off]);
        } catch {
          worker?.terminate();
          worker = null;
          setUseWorker(false);
          return;
        }
      } else {
        import("@/lib/sky").then(({ runSky }) => {
          if (!disposed) handle = runSky(canvas, read(), { ready: shown, fail: hide });
        });
      }

      // the card under the pointer, so the light theme's mist can thin around it and take its colour
      let cardEl: Element | null = null;
      const readCard = (target: EventTarget | null) => {
        if (root.classList.contains("dark")) return;
        const el = target instanceof Element ? target.closest(".tile") : null;
        if (el && el !== cardEl) {
          const hex = getComputedStyle(el).getPropertyValue("--tint").trim().replace("#", "");
          if (hex.length === 6) [0, 2, 4].forEach((at, i) => (card.tint[i] = parseInt(hex.slice(at, at + 2), 16) / 255));
        }
        cardEl = el;
        card.on = !!el;
        if (el) {
          const box = el.getBoundingClientRect();
          const unit = Math.max(window.innerHeight, 1);
          card.x = (box.left + box.width / 2) / unit;
          card.y = 1 - (box.top + box.height / 2) / unit;
          card.hw = box.width / 2 / unit;
          card.hh = box.height / 2 / unit;
        }
      };

      // the pointer and the page's state are passed on at most once a frame
      let moveTo: { x: number; y: number } | null = null;
      let stateDue = false;
      let tick = 0;
      const flush = () => {
        tick = 0;
        if (moveTo) send({ type: "move", x: moveTo.x, y: moveTo.y });
        moveTo = null;
        if (stateDue) send({ type: "state", state: read() });
        stateDue = false;
      };
      const queue = () => {
        if (!tick) tick = requestAnimationFrame(flush);
      };
      const onPointer = (e: PointerEvent) => {
        moveTo = { x: e.clientX, y: e.clientY };
        const was = card.on;
        readCard(e.target);
        if (card.on || was) stateDue = true;
        queue();
      };
      const onDown = (e: PointerEvent) => send({ type: "down", x: e.clientX, y: e.clientY });
      const onTouch = (e: TouchEvent) => {
        if (!e.touches[0]) return;
        moveTo = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        queue();
      };
      const onGone = () => {
        card.on = false;
        cardEl = null;
        send({ type: "gone" });
        onState();
      };
      const onUp = (e: PointerEvent) => e.pointerType !== "mouse" && onGone();
      const onState = () => {
        stateDue = true;
        queue();
      };
      const onScroll = () => {
        if (cardEl) readCard(cardEl);
        onState();
      };
      // a hidden tab runs no frames, so this one is sent at once
      const onVisibility = () => send({ type: "state", state: { hidden: document.hidden } });
      const themeObserver = new MutationObserver(onState);
      themeObserver.observe(root, { attributes: true, attributeFilter: ["class"] });

      window.addEventListener("pointermove", onPointer, { passive: true });
      window.addEventListener("pointerdown", onDown, { passive: true });
      window.addEventListener("touchmove", onTouch, { passive: true });
      window.addEventListener("pointerup", onUp, { passive: true });
      window.addEventListener("blur", onGone);
      root.addEventListener("pointerleave", onGone);
      window.addEventListener("resize", onState);
      window.addEventListener("scroll", onScroll, { passive: true });
      document.addEventListener("visibilitychange", onVisibility);
      cleanups.push(() => {
        cancelAnimationFrame(tick);
        themeObserver.disconnect();
        window.removeEventListener("pointermove", onPointer);
        window.removeEventListener("pointerdown", onDown);
        window.removeEventListener("touchmove", onTouch);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("blur", onGone);
        root.removeEventListener("pointerleave", onGone);
        window.removeEventListener("resize", onState);
        window.removeEventListener("scroll", onScroll);
        document.removeEventListener("visibilitychange", onVisibility);
      });
    };

    const cancel = whenQuiet(start);
    return () => {
      disposed = true;
      cancel();
      cleanups.forEach((c) => c());
      worker?.terminate();
      handle?.dispose();
    };
  }, [useWorker]);

  return (
    <>
      <canvas key={useWorker ? "worker" : "page"} ref={canvasRef} className="scene-canvas" aria-hidden="true" />
      <canvas ref={branchRef} className="scene-branches" aria-hidden="true" />
      <canvas ref={glowRef} className="scene-branches scene-branches-glow" aria-hidden="true" />
    </>
  );
}
