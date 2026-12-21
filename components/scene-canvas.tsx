"use client";

import { type RefObject, useEffect, useRef, useState } from "react";
import { whenQuiet } from "@/lib/when-quiet";
import { sceneReady } from "@/lib/stage-host";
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
 * hair of a root, then sit still. Thin runner roots leave each tree, wander
 * across the open middle and join a neighbour, so the whole thing is one
 * network. Touch a twig with the pointer and fire runs along it from that
 * spot, in small flickering strips that throw off embers, out to the tips,
 * back toward the stem and across the runners into the next tree, once.
 */
function useBranches(baseRef: RefObject<HTMLCanvasElement | null>, glowRef: RefObject<HTMLCanvasElement | null>) {
  useEffect(() => {
    const base = baseRef.current;
    const glow = glowRef.current;
    const bctx = base?.getContext("2d");
    const gctx = glow?.getContext("2d");
    if (!base || !glow || !bctx || !gctx) return;

    // what a twig belongs to: a tree at the edge, a faint bush behind the cards, or a sprig on a runner
    const EDGE = 0;
    const BUSH = 1;
    const SPRIG = 2;
    type Tree = {
      id: number;
      kind: number;
      n: number;
      pending: number;
      tries: number;
      tuft: number;
      cap: number;
      least: number;
      root: number;
      fresh: boolean;
      picks: number[];
      ax: number;
      ay: number;
      replant: () => void;
    };
    type Job = { a: Tree; b: Tree; via: [number, number] | null; tries: number };
    type Runner = {
      job: Job;
      x: number;
      y: number;
      rad: number;
      from: number;
      av: number;
      n: number;
      limit: number;
      via: [number, number] | null;
      target: number;
      sprig: number;
      phase: number;
      go: () => void;
    };
    type Spark = { heads: number[]; up: number; from: number; gone: number; reach: number; via: number; hops: number };
    type Ember = { x: number; y: number; vx: number; vy: number; life: number; span: number };

    const root = document.documentElement;
    // a phone or tablet gets a smaller canvas and far fewer twigs than a desktop
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const cores = navigator.hardwareConcurrency || 4;
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
    const power = cores <= 2 || memory <= 2 ? 0.6 : cores <= 4 || memory <= 4 ? 0.8 : 1;
    const CELL = 80;
    const MAX = coarse ? 36000 : 100000;
    const TREE_MAX = 3000;
    const R15 = Math.PI / 12;
    // hair-thin lines: the stems a little firmer than the tufts they end in
    const STEM = { width: 0.62, edge: "rgba(255, 255, 255, 0.2)", middle: "rgba(255, 255, 255, 0.085)" };
    const TUFT = { width: 0.45, edge: "rgba(255, 255, 255, 0.17)", middle: "rgba(255, 255, 255, 0.07)" };
    // the runners that tie the trees together, and the sprigs along them: finer and fainter than the stems
    const RUN = { edge: "rgba(255, 255, 255, 0.17)", middle: "rgba(255, 255, 255, 0.115)" };
    const SPRIG_STEM = { width: 0.5, edge: "rgba(255, 255, 255, 0.15)", middle: "rgba(255, 255, 255, 0.095)" };
    const SPRIG_TUFT = { width: 0.42, edge: "rgba(255, 255, 255, 0.13)", middle: "rgba(255, 255, 255, 0.07)" };
    // the bushes behind the cards: all but invisible until fire runs through them
    const INNER = "rgba(255, 255, 255, 0.045)";
    // a phone has no hover to wake them, and its middle would be bare: there they show, as a quiet lace
    const INNER_PHONE = "rgba(255, 255, 255, 0.085)";
    let inner = INNER;

    let w = 0;
    let h = 0;
    let cols = 1;
    let count = 0;
    // how many twigs each kind has put out (the last is the runners themselves), and how many it may
    const used = [0, 0, 0, 0];
    const room = [0, 0, 0];
    let tuftScale = 1;
    // every twig, and how the twigs join up: that is what lets fire follow the wood. A twig has a parent and up
    // to three children (the third is a runner or a regrown stem leaving it); a runner's last twig and the twig
    // it lands on are each other's mate.
    const segs = new Float32Array(MAX * 4);
    const parent = new Int32Array(MAX);
    const kidA = new Int32Array(MAX);
    const kidB = new Int32Array(MAX);
    const kidC = new Int32Array(MAX);
    const mate = new Int32Array(MAX);
    const depth = new Int32Array(MAX);
    const heat = new Float32Array(MAX);
    const lit = new Uint8Array(MAX);
    let hot: number[] = [];
    let sparks: Spark[] = [];
    let embers: Ember[] = [];
    let buckets = new Map<number, number[]>();
    let steps: Array<() => void> = [];
    // the trees and bushes, the runners still to be grown between them, and which trees are joined so far
    let trees: Tree[] = [];
    let jobs: Job[] = [];
    let group: number[] = [];
    let running = 0;
    let rescues = 0;
    let settled = true;
    let joins: number[] = [];
    let raf = 0;
    let lastGrow = 0;
    let lastFrame = 0;
    let grownFor = "";
    let stepDebt = 0;
    let growDebt = 0;
    let drawn = false;
    let ink = "";
    let pen = 0;
    let seen = false;
    let worst = 0;
    let worstGrow = 0;
    let worstStart = 0;
    let worstAt = 0;
    // On a touch screen the scenery is as tall as the screen can be (100lvh, in the stylesheet) and stays so. The
    // window's own height changes each time the address bar slides away under a scrolling finger, and when the
    // keyboard opens: growing the whole network again for that, in the middle of a scroll, was the heaviest
    // thing a phone was ever asked to do here. Only a new width (the phone turned over) grows it again.
    const tall = () => (coarse ? Math.max(base.clientHeight, window.innerHeight) : window.innerHeight);
    const size = () => (coarse ? String(window.innerWidth) : window.innerWidth + "x" + window.innerHeight);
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
    const find = (i: number) => {
      while (group[i] !== i) i = group[i] = group[group[i]];
      return i;
    };

    /** Draw one twig and file it: where it is, what it grew from, which cell of the screen it is in. */
    const add = (x: number, y: number, nx: number, ny: number, from: number, want: string, width: number) => {
      if (want !== ink) {
        ink = want;
        bctx.strokeStyle = want;
      }
      if (width !== pen) {
        pen = width;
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
      kidC[id] = -1;
      mate[id] = -1;
      depth[id] = from < 0 ? 0 : depth[from] + 1;
      if (from >= 0) {
        if (kidA[from] < 0) kidA[from] = id;
        else if (kidB[from] < 0) kidB[from] = id;
        else kidC[from] = id;
      }
      const mx = (x + nx) / 2;
      const my = (y + ny) / 2;
      seen = mx >= 0 && my >= 0 && mx < w && my < h;
      if (seen) {
        const key = Math.floor(my / CELL) * cols + Math.floor(mx / CELL);
        let bucket = buckets.get(key);
        if (!bucket) buckets.set(key, (bucket = []));
        bucket.push(id);
      }
      return id;
    };

    const step = (x: number, y: number, rad: number, tree: Tree, from: number) => {
      tree.pending -= 1;
      const age = from < 0 ? 0 : depth[from] + 1;
      // far enough from its stem, a twig breaks into a tuft: shorter, finer and much busier
      const tuft = age > tree.tuft;
      const len = Math.random() * (tuft ? 3.6 : 6);
      const nx = x + len * Math.cos(rad);
      const ny = y + len * Math.sin(rad);
      const sort = tree.kind;
      if (count < MAX && used[sort] < room[sort] && !nearLamp(nx, ny)) {
        tree.n += 1;
        used[sort] += 1;
        const middle = inMiddle((x + nx) / 2, (y + ny) / 2);
        const kind = sort === SPRIG ? (tuft ? SPRIG_TUFT : SPRIG_STEM) : tuft ? TUFT : STEM;
        const id = add(x, y, nx, ny, from, sort === BUSH ? inner : middle ? kind.middle : kind.edge, kind.width);
        if (tree.fresh) {
          tree.fresh = false;
          tree.root = id;
        }
        // a few twigs of each tree are remembered as places a runner may leave from or land on
        if (seen && sort !== SPRIG && (tree.picks.length === 0 || tree.n % 8 === 0)) {
          if (tree.picks.length < 72) tree.picks.push(id);
          else if (Math.random() < 0.35) tree.picks[Math.floor(Math.random() * 72)] = id;
        }
        if (nx > -100 && nx < w + 100 && ny > -100 && ny < h + 100) {
          // young trees branch freely; a tuft branches hard for a short way and then gives out;
          // behind the content, and once a tree is large, growth thins
          const rate =
            sort === BUSH ? (tree.n > tree.cap ? 0.1 : 0.6)
            : sort === SPRIG ?
              tree.n <= 5 ? 0.62
              : tree.n > tree.cap ? 0.12
              : age > tree.tuft + 14 ? 0.18
              : tuft ? 0.55
              : 0.47
            : tree.n <= 30 ? 0.8
            : tree.n > tree.cap ? 0.3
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
      // a tree that withers young grows again from its foot, so its corner is never left bare
      if (tree.pending === 0 && tree.n < tree.least && tree.tries < 7 && count < MAX && used[sort] < room[sort]) {
        tree.tries += 1;
        tree.replant();
      }
    };

    const plant = (sx: () => number, sy: () => number, dir: () => number, kind = EDGE) => {
      const lean = dir();
      const tree: Tree = {
        id: trees.length,
        kind,
        n: 0,
        pending: 0,
        tries: 0,
        tuft: 0,
        cap: TREE_MAX,
        least: 260,
        root: -1,
        fresh: false,
        picks: [],
        // roughly where it will stand, for choosing which trees to tie together
        ax: Math.max(0, Math.min(w, sx() + Math.cos(lean) * 110)),
        ay: Math.max(0, Math.min(h, sy() + Math.sin(lean) * 110)),
        replant: () => {},
      };
      tree.replant = () => {
        tree.n = 0;
        tree.fresh = true;
        tree.tuft = (46 + Math.random() * 34) * tuftScale;
        tree.pending += 1;
        const foot = tree.root;
        if (foot >= 0) steps.push(() => step(segs[foot * 4 + 2], segs[foot * 4 + 3], dir(), tree, foot));
        else steps.push(() => step(sx(), sy(), dir(), tree, -1));
      };
      trees.push(tree);
      tree.replant();
    };

    /** A small side shoot on a runner: a short fork that sometimes ends in a tuft of its own. */
    const sprout = (x: number, y: number, rad: number, from: number) => {
      const tree: Tree = {
        id: -1,
        kind: SPRIG,
        n: 0,
        pending: 1,
        tries: 7,
        tuft: depth[from] + 7 + Math.random() * 15,
        cap: 130,
        least: 0,
        root: -1,
        fresh: false,
        picks: [],
        ax: 0,
        ay: 0,
        replant: () => {},
      };
      steps.push(() => step(x, y, rad, tree, from));
    };

    const closest = (tree: Tree, x: number, y: number) => {
      let best = -1;
      let bestD = Infinity;
      for (const id of tree.picks) {
        const dx = segs[id * 4 + 2] - x;
        const dy = segs[id * 4 + 3] - y;
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          best = id;
        }
      }
      return best;
    };

    const done = (r: Runner, landed: number) => {
      running -= 1;
      if (landed >= 0) {
        joins.push(landed);
        group[find(r.job.a.id)] = find(r.job.b.id);
        return;
      }
      // a runner that gives up does not stop dead in the open: it frays into a small tuft, as a root does
      if (r.n > 0 && count < MAX - 40) {
        sprout(r.x, r.y, r.rad - 0.35 - Math.random() * 0.3, r.from);
        sprout(r.x, r.y, r.rad + 0.35 + Math.random() * 0.3, r.from);
      }
      if (++r.job.tries < 3) jobs.push(r.job);
    };

    /**
     * One more twig of a runner. It wanders: its heading drifts by a slowly changing amount, and is pulled only
     * gently toward where it is going (a point in the open first, for the long ones, then a twig of the other
     * tree), harder as it gets close, so it arrives along a curve and joins that twig.
     */
    const creep = (r: Runner) => {
      if (count >= MAX - 1 || r.n > r.limit * 2.5) return done(r, -1);
      if (!r.via && (r.n & 15) === 0) r.target = closest(r.job.b, r.x, r.y);
      let tx = r.via ? r.via[0] : segs[r.target * 4 + 2];
      let ty = r.via ? r.via[1] : segs[r.target * 4 + 3];
      let dist = Math.hypot(tx - r.x, ty - r.y);
      if (r.via && dist < 60) {
        r.via = null;
        r.target = closest(r.job.b, r.x, r.y);
        tx = segs[r.target * 4 + 2];
        ty = segs[r.target * 4 + 3];
        dist = Math.hypot(tx - r.x, ty - r.y);
      }
      const middle = inMiddle(r.x, r.y);
      // slight swelling and thinning along its length
      const width = 0.46 + 0.05 * Math.round(2.4 + 2.4 * Math.sin(r.n * 0.09 + r.phase));
      const want = middle ? RUN.middle : RUN.edge;
      if (!r.via && dist < 9) {
        // landed: the last twig runs onto the other tree's, and the two become mates
        let to = r.target;
        for (let k = 0; k < 6 && mate[to] >= 0 && parent[to] >= 0; k++) to = parent[to];
        const id = add(r.x, r.y, segs[to * 4 + 2], segs[to * 4 + 3], r.from, want, width);
        used[3] += 1;
        mate[id] = to;
        if (mate[to] < 0) mate[to] = id;
        return done(r, id);
      }
      const forced = r.n > r.limit;
      const near = !r.via && dist < 70;
      let diff = Math.atan2(ty - r.y, tx - r.x) - r.rad;
      diff -= Math.PI * 2 * Math.round(diff / (Math.PI * 2));
      r.av = r.av * 0.9 + (Math.random() - 0.5) * 0.085;
      const pull = forced ? 1 : near ? 0.4 : 0.05 + 0.1 * Math.min(1, r.n / r.limit);
      const most = forced || near ? 0.5 : 0.11;
      r.rad += Math.max(-most, Math.min(most, diff * pull)) + (forced ? 0 : near ? r.av * 0.35 : r.av);
      const len = near ? 2 + Math.random() * 2.5 : 3.5 + Math.random() * 4;
      let nx = r.x + len * Math.cos(r.rad);
      let ny = r.y + len * Math.sin(r.rad);
      // it bends away from the lamp rather than crossing it
      for (let k = 0; k < 5 && dist > 40 && nearLamp(nx, ny); k++) {
        const side = Math.cos(r.rad) * (lamp.y - r.y) - Math.sin(r.rad) * (lamp.x - r.x) > 0 ? -1 : 1;
        r.rad += side * 0.45;
        nx = r.x + len * Math.cos(r.rad);
        ny = r.y + len * Math.sin(r.rad);
      }
      if (dist > 40 && nearLamp(nx, ny)) return done(r, -1);
      const id = add(r.x, r.y, nx, ny, r.from, want, width);
      used[3] += 1;
      r.x = nx;
      r.y = ny;
      r.from = id;
      r.n += 1;
      if (--r.sprig <= 0 && !near) {
        r.sprig = 12 + Math.random() * 24;
        sprout(nx, ny, r.rad + (Math.random() < 0.5 ? 1 : -1) * (0.45 + Math.random() * 0.6), id);
      }
      steps.push(r.go);
    };

    /** Start a runner from tree a to tree b, leaving from the twig of a that is nearest where it is going. */
    const launch = (job: Job) => {
      const { a, b, via } = job;
      let from = -1;
      let target = -1;
      let span = 0;
      if (via) {
        from = closest(a, via[0], via[1]);
        target = closest(b, via[0], via[1]);
        span =
          Math.hypot(segs[from * 4 + 2] - via[0], segs[from * 4 + 3] - via[1]) +
          Math.hypot(segs[target * 4 + 2] - via[0], segs[target * 4 + 3] - via[1]);
      } else {
        let bestD = Infinity;
        for (const p of a.picks) {
          const q = closest(b, segs[p * 4 + 2], segs[p * 4 + 3]);
          const d = Math.hypot(segs[q * 4 + 2] - segs[p * 4 + 2], segs[q * 4 + 3] - segs[p * 4 + 3]);
          if (d < bestD) {
            bestD = d;
            from = p;
            target = q;
          }
        }
        span = bestD;
      }
      // a twig carries three shoots at most: if this one is full, leave from the one below it
      for (let k = 0; k < 8 && kidA[from] >= 0 && kidB[from] >= 0 && kidC[from] >= 0; k++) from = parent[from] >= 0 ? parent[from] : kidA[from];
      const i = from * 4;
      const r: Runner = {
        job,
        x: segs[i + 2],
        y: segs[i + 3],
        rad: Math.atan2(segs[i + 3] - segs[i + 1], segs[i + 2] - segs[i]),
        from,
        av: 0,
        n: 0,
        limit: (span / 5.5) * 1.6 + 40,
        via,
        target,
        sprig: 5 + Math.random() * 20,
        phase: Math.random() * 6.3,
        go: () => creep(r),
      };
      running += 1;
      steps.push(r.go);
    };

    /**
     * Tie the trees together. A runner is started as soon as the two trees it joins have grown enough, a few
     * at a time. When everything has stopped growing, any tree still apart from the rest gets a runner to its
     * nearest joined neighbour, until there is one network.
     */
    const tend = () => {
      if (jobs.length) {
        if (running >= (coarse ? 3 : 6)) return;
        for (let i = 0; i < jobs.length; i++) {
          const { a, b } = jobs[i];
          const gone = (a.pending === 0 && !a.picks.length) || (b.pending === 0 && !b.picks.length);
          const ready =
            a.picks.length > 0 && b.picks.length > 0 && (a.n >= 120 || a.pending === 0) && (b.n >= 120 || b.pending === 0);
          if (!gone && !ready) continue;
          const job = jobs[i];
          jobs.splice(i, 1);
          if (ready && !gone) launch(job);
          return;
        }
        return;
      }
      if (steps.length || running) return;
      const alive = trees.filter((t) => t.picks.length > 0);
      const home = alive.length ? find(alive[0].id) : -1;
      let pair: Job | null = null;
      let bestD = Infinity;
      for (const u of alive) {
        if (find(u.id) === home) continue;
        const ux = segs[u.picks[0] * 4];
        const uy = segs[u.picks[0] * 4 + 1];
        for (const t of alive) {
          if (find(t.id) !== home) continue;
          const d = Math.hypot(segs[t.picks[0] * 4] - ux, segs[t.picks[0] * 4 + 1] - uy);
          if (d < bestD) {
            bestD = d;
            pair = { a: t, b: u, via: null, tries: 0 };
          }
        }
      }
      if (pair && rescues++ < 30) jobs.push(pair);
      else settled = true;
    };

    // one round of growth: about half the open tips put out a twig. A round that runs past the frame's time
    // budget hands its untouched tips on to the next frame, so the growth never stalls the page.
    const advance = (deadline: number) => {
      const prev = steps;
      steps = [];
      for (let i = 0; i < prev.length; i++) {
        if ((i & 7) === 7 && performance.now() > deadline) {
          for (; i < prev.length; i++) steps.push(prev[i]);
          break;
        }
        const fn = prev[i];
        if (Math.random() < 0.5) steps.push(fn);
        else fn();
      }
    };

    const start = () => {
      // a touch screen's canvas is kept a little smaller, but sharp enough that the hair-thin lines stay thin
      // (a canvas stretched much further would blur them thicker); a weak phone keeps the smaller one
      const dpr = Math.min(window.devicePixelRatio || 1, coarse ? (memory >= 6 && cores >= 6 ? 2 : 1.5) : 2);
      w = window.innerWidth;
      h = tall();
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
      used.fill(0);
      hot = [];
      sparks = [];
      embers = [];
      heat.fill(0);
      lit.fill(0);
      buckets = new Map();
      steps = [];
      trees = [];
      jobs = [];
      joins = [];
      running = 0;
      rescues = 0;
      settled = false;

      // how many twigs this screen may have: by its area, less on a touch device, less again on a weak one
      const area = (w * h) / 1296000;
      const within = (v: number, lo: number, hi: number) => Math.round(Math.max(lo, Math.min(hi, v)) * power);
      room[EDGE] = coarse ? within(26000 * area, 9000, 20000) : within(44000 * area, 26000, 62000);
      room[BUSH] = coarse ? within(12000 * area, 3600, 8000) : within(16000 * area, 9000, 20000);
      inner = w < 640 ? INNER_PHONE : INNER;
      room[SPRIG] = coarse ? within(5000 * area, 2200, 4500) : within(7000 * area, 4000, 10000);
      // on a narrow screen the trees are smaller, and there are more of them; on a very wide one a little larger
      tuftScale = Math.max(0.7, Math.min(1, w / 560)) * Math.max(1, Math.min(1.15, w / 1650));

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
        // a few more, to fill the gaps along the bottom and the right
        plant(between(w * 0.28, w * 0.38), at(h + 5), up);
        plant(between(w * 0.62, w * 0.72), at(h + 5), up);
        plant(at(w + 5), between(h * 0.2, h * 0.32), left);
        // behind the cards, a loose grid of faint bushes for the fire to run along when one is hovered
        for (let i = 0; i < 6; i++) {
          for (let j = 0; j < 3; j++) {
            plant(between(w * (0.2 + i * 0.1), w * (0.28 + i * 0.1)), between(h * (0.3 + j * 0.2), h * (0.42 + j * 0.2)), turn, BUSH);
          }
        }
      } else {
        // a phone: trees all the way down both sides, staggered, and along the top and the bottom
        const rows = Math.max(3, Math.min(6, Math.round(h / 200)));
        const band = 0.9 / rows;
        for (let j = 0; j < rows; j++) {
          const y = 0.05 + j * band;
          plant(at(-5), between(h * y, h * (y + band * 0.55)), right);
          plant(at(w + 5), between(h * (y + band * 0.45), h * (y + band)), left);
        }
        plant(between(w * 0.05, w * 0.4), at(-5), down);
        plant(between(w * 0.6, w * 0.95), at(-5), down);
        plant(between(w * 0.05, w * 0.3), at(h + 5), up);
        plant(between(w * 0.38, w * 0.62), at(h + 5), up);
        plant(between(w * 0.7, w * 0.95), at(h + 5), up);
        for (let i = 0; i < 2; i++) {
          for (let j = 0; j < rows; j++) {
            const y = 0.12 + j * (0.8 / rows);
            plant(between(w * (0.15 + i * 0.38), w * (0.47 + i * 0.38)), between(h * y, h * (y + 0.56 / rows)), turn, BUSH);
          }
        }
      }
      // the budget is shared out, so no tree starves the ones that start growing after it
      const edge = trees.filter((t) => t.kind === EDGE);
      for (const t of trees) {
        t.cap =
          t.kind === EDGE ?
            Math.min(TREE_MAX * tuftScale, (room[EDGE] / edge.length) * 1.5)
          : Math.min(1000, (room[BUSH] / (trees.length - edge.length)) * 1.3);
        t.least = Math.min(260, t.cap * 0.3);
      }

      // which trees to tie: each to a near neighbour, by the shortest set of links that reaches them all...
      group = trees.map((t) => t.id);
      const far = trees.map(() => Infinity);
      const link = trees.map(() => 0);
      const tied = trees.map(() => false);
      for (let k = 0, cur = 0; k < trees.length; k++) {
        tied[cur] = true;
        if (k > 0) jobs.push({ a: trees[link[cur]], b: trees[cur], via: null, tries: 0 });
        let next = -1;
        for (let i = 0; i < trees.length; i++) {
          if (tied[i]) continue;
          const d = Math.hypot(trees[i].ax - trees[cur].ax, trees[i].ay - trees[cur].ay);
          if (d < far[i]) {
            far[i] = d;
            link[i] = cur;
          }
          if (next < 0 || far[i] < far[next]) next = i;
        }
        cur = next;
      }
      // ...and a few long runners between trees on far sides of the screen, by way of the open middle
      // (a phone gets more of them for its size: its middle is where the eye is while it scrolls)
      const long = Math.round((coarse ? 7 : 9) * Math.max(0.75, Math.min(1.3, Math.sqrt(area))) * power);
      for (let k = 0; k < long; k++) {
        const a = edge[Math.floor(Math.random() * edge.length)];
        let b = a;
        let most = 0;
        for (let i = 0; i < 4; i++) {
          const c = edge[Math.floor(Math.random() * edge.length)];
          const d = Math.hypot(c.ax - a.ax, c.ay - a.ay);
          if (d > most) {
            most = d;
            b = c;
          }
        }
        const vx = Math.max(w * 0.14, Math.min(w * 0.86, (a.ax + b.ax) * 0.25 + w * 0.25 + (Math.random() - 0.5) * w * 0.4));
        const vy = Math.max(h * 0.1, Math.min(h * 0.92, (a.ay + b.ay) * 0.25 + h * 0.25 + (Math.random() - 0.5) * h * 0.4));
        if (b !== a && !nearLamp(vx, vy)) jobs.push({ a, b, via: [vx, vy], tries: 0 });
      }
      grownFor = size();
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
      sparks.push({ heads: [id], up: parent[id], from: id, gone: 0, reach, via: -1, hops: 0 });
      if (sparks.length > 30) sparks.shift();
      return true;
    };

    /**
     * Fire passing a twig that a runner leaves from, or that a runner has joined, starts a fire of its own in
     * the runner or in the tree beyond: that is how it gets from one tree to the next. After a few crossings
     * it stops crossing.
     */
    const cross = (s: Spark, to: number, up: number, via: number, born: Spark[]) => {
      if (s.hops < 3) born.push({ heads: [to], up, from: to, gone: s.gone * 0.85, reach: s.reach, via, hops: s.hops + 1 });
    };

    let hovered: Element | null = null;
    let hoverAmt = 0;
    let lastBlaze = 0;
    let hoverBox = { left: 0, top: 0, right: 0, bottom: 0 };

    const tick = (now: number) => {
      let dt = Math.min((now - lastFrame) / 1000, 0.05);
      lastFrame = now;
      // while developing, the fire can be slowed right down so a single frame of it can be studied
      if (process.env.NODE_ENV !== "production") dt *= (window as unknown as { __sceneSlow?: number }).__sceneSlow ?? 1;
      if (grownFor !== size() && now - lastGrow > 400) {
        lastGrow = now;
        const t1 = performance.now();
        start();
        if (process.env.NODE_ENV !== "production") worstStart = Math.max(worstStart, performance.now() - t1);
      }
      // growth keeps the same pace whatever the screen's refresh rate, starts once the page has loaded (the
      // loading panel covers it until then) and spends at most a few milliseconds of each frame, fewer on a phone
      if ((steps.length || !settled) && document.readyState === "complete") {
        const began = performance.now();
        const deadline = began + (coarse ? 3 : 5);
        tend();
        growDebt += dt / 0.011;
        let turns = Math.min(Math.floor(growDebt), 6);
        growDebt -= Math.floor(growDebt);
        if (process.env.NODE_ENV !== "production" && (window as unknown as { __sceneFast?: boolean }).__sceneFast) turns = 5000;
        for (; turns > 0 && steps.length && performance.now() < deadline; turns--) advance(deadline);
        if (process.env.NODE_ENV !== "production") worstGrow = Math.max(worstGrow, performance.now() - began);
      }

      // a finger does not hover: after a tap the browser leaves the card "hovered", which burned on for good
      const card = coarse ? null : document.querySelector(".tile:hover");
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
      const born: Spark[] = [];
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
            if (kidC[id] >= 0) cross(s, kidC[id], -1, id, born);
            const m = mate[id];
            if (m >= 0 && m !== s.via) cross(s, m, parent[m], id, born);
          }
          if (s.up >= 0) {
            ignite(s.up, v * 0.85);
            // now and then it spills into a side branch on the way
            const other = kidA[s.up] === s.from ? kidB[s.up] : kidA[s.up];
            if (other >= 0 && other !== s.from && Math.random() < 0.3) next.push(other);
            const shoot = kidC[s.up];
            if (shoot >= 0 && shoot !== s.from) cross(s, shoot, -1, s.up, born);
            const m = mate[s.up];
            if (m >= 0 && m !== s.via) cross(s, m, parent[m], s.up, born);
            s.from = s.up;
            s.up = parent[s.up];
          }
          if (next.length > 9) next.length = 9;
          s.heads = next;
          s.gone += 1;
        }
      }
      for (const s of born) if (sparks.length < 30) sparks.push(s);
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
    // The loop runs only while there is something to draw: branches growing, fire in them, a card lit by the
    // pointer. The rest of the time it is stopped, and whatever starts a fire (or a new size, or the theme) wakes
    // it. A touch screen or a modest machine draws it every other frame, which fire hides well.
    const every = coarse || root.hasAttribute("data-lite") ? 30 : 0;
    const alive = () =>
      root.classList.contains("dark") &&
      !document.hidden &&
      (grownFor !== size() || steps.length > 0 || !settled || drawn || sparks.length > 0 || hot.length > 0 || embers.length > 0 || hovered !== null || hoverAmt >= 0.01);
    const wake = () => {
      if (raf || document.hidden || !root.classList.contains("dark")) return;
      lastFrame = performance.now() - 16;
      raf = requestAnimationFrame(frame);
    };
    const frame = (now: number) => {
      raf = 0;
      if (!root.classList.contains("dark") || document.hidden) return;
      if (every && now - lastFrame < every) {
        raf = requestAnimationFrame(frame);
        return;
      }
      draw(now);
      if (alive()) raf = requestAnimationFrame(frame);
    };
    const draw = (now: number) => {
      if (process.env.NODE_ENV === "production") return tick(now);
      // while developing, the longest a frame of this has taken is kept, to be read from the console
      const t0 = performance.now();
      tick(now);
      if (performance.now() - t0 > worst) {
        worst = performance.now() - t0;
        worstAt = Math.round(t0);
      }
    };

    let lastX = -1e4;
    let lastY = -1e4;
    let lastStrike = 0;
    const onMove = (e: PointerEvent) => {
      if (!root.classList.contains("dark")) return;
      // a mouse may have come over a card, whose light the loop draws
      if (!coarse) wake();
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
      if (fired) {
        lastStrike = now;
        wake();
      }
    };
    // a click or tap reaches further and sends the fire further
    const onDown = (e: PointerEvent) => {
      if (!root.classList.contains("dark")) return;
      lastX = e.clientX;
      lastY = e.clientY;
      if (strike(e.clientX, e.clientY, 70, 420)) {
        lastStrike = performance.now();
        wake();
      }
    };

    // a phone, while it scrolls: now and then a little fire runs through the roots in the middle of the
    // screen, behind the words, so the open middle is alive under a moving page
    let lastScrollFire = 0;
    const onScroll = () => {
      if (!coarse || w >= 640 || !root.classList.contains("dark") || document.hidden) return;
      const now = performance.now();
      if (now - lastScrollFire < 1100) return;
      for (let k = 0; k < 4; k++) {
        if (strike(w * (0.2 + 0.6 * Math.random()), h * (0.22 + 0.56 * Math.random()), 46, 150)) {
          lastScrollFire = now;
          wake();
          break;
        }
      }
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    if (process.env.NODE_ENV !== "production") {
      const dev = window as unknown as { __twigs?: () => number[]; __twigStats?: () => object };
      dev.__twigs = () => [count, used[BUSH]];
      // how many twigs of each kind, how many runners landed, and how many twigs fire could never reach from the first
      dev.__twigStats = () => {
        const near: number[][] = Array.from({ length: count }, () => []);
        for (let i = 0; i < count; i++) {
          if (parent[i] >= 0) {
            near[i].push(parent[i]);
            near[parent[i]].push(i);
          }
          if (mate[i] >= 0) {
            near[i].push(mate[i]);
            near[mate[i]].push(i);
          }
        }
        const got = new Uint8Array(count);
        const todo = count ? [0] : [];
        got[0] = 1;
        let reached = 0;
        while (todo.length) {
          const i = todo.pop() as number;
          reached++;
          for (const j of near[i]) if (!got[j]) todo.push(((got[j] = 1), j));
        }
        let loose = 0;
        for (let i = 0; i < count; i++) {
          const x = segs[i * 4 + 2];
          const y = segs[i * 4 + 3];
          if (!got[i] && x >= 0 && y >= 0 && x < w && y < h) loose++;
        }
        return {
          count,
          edge: used[EDGE],
          bush: used[BUSH],
          sprig: used[SPRIG],
          runner: used[3],
          room: [...room],
          trees: trees.length,
          joins: joins.map((id) => [Math.round(segs[id * 4]), Math.round(segs[id * 4 + 1])]),
          waiting: jobs.length + running,
          settled,
          apart: count - reached,
          apartOnScreen: loose,
          worstFrame: Math.round(worst * 10) / 10,
          worstAt,
          worstStart: Math.round(worstStart * 10) / 10,
          worstGrow: Math.round(worstGrow * 10) / 10,
          dpr: base.width / w,
          coarse,
        };
      };
    }
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("resize", wake);
    window.addEventListener("load", wake);
    // the theme is a class on <html>: switched to the dark one, the branches wake
    const themeWatch = new MutationObserver(wake);
    themeWatch.observe(root, { attributes: true, attributeFilter: ["class"] });
    wake();

    return () => {
      cancelAnimationFrame(raf);
      themeWatch.disconnect();
      window.removeEventListener("resize", wake);
      window.removeEventListener("load", wake);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [baseRef, glowRef]);
}

/**
 * onlyDark: this sky is only ever shown in the dark theme (the page has a light scene of its own), so it is
 * built dark whatever is on show. standby: it is kept ready for the dark theme while the light one is on show,
 * so it draws its first frame and then waits.
 */
export function SceneCanvas({ onlyDark = false, standby = false }: { onlyDark?: boolean; standby?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const branchRef = useRef<HTMLCanvasElement>(null);
  const glowRef = useRef<HTMLCanvasElement>(null);
  // a canvas handed to a worker cannot be taken back: if the worker cannot draw, a fresh canvas is drawn on here
  const [useWorker, setUseWorker] = useState(true);
  const standbyRef = useRef(standby);
  const syncRef = useRef<(() => void) | null>(null);
  const onlyDarkRef = useRef(onlyDark);
  onlyDarkRef.current = onlyDark;

  useEffect(() => {
    standbyRef.current = standby;
    syncRef.current?.();
  }, [standby]);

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
    const touch = window.matchMedia("(pointer: coarse)").matches;
    const read = (): SkyState => ({
      winW: window.innerWidth,
      // as tall as a phone's screen gets, whatever its address bar is doing (see useBranches)
      winH: touch ? Math.max(canvas.clientHeight, window.innerHeight) : window.innerHeight,
      dpr: window.devicePixelRatio || 1,
      dark: onlyDarkRef.current || root.classList.contains("dark"),
      hidden: document.hidden,
      scrollY: window.scrollY,
      card: { ...card, tint: [...card.tint] },
      calm: root.hasAttribute("data-calm"),
      lite: root.hasAttribute("data-lite"),
      still: root.hasAttribute("data-still"),
      standby: standbyRef.current,
      warming: root.hasAttribute("data-loading"),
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
      if (disposed) return;
      canvas.dataset.ready = "true";
      sceneReady(standbyRef.current);
    };
    const hide = () => {
      canvas.style.display = "none";
      sceneReady(standbyRef.current);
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
      // a finger working a row that scrolls sideways (the project cards) is not touching the roots
      const onRow = (t: EventTarget | null) => t instanceof Element && !!t.closest(".pj-rail, [data-own-touch]");
      const onPointer = (e: PointerEvent) => {
        if (e.pointerType !== "mouse" && onRow(e.target)) return;
        moveTo = { x: e.clientX, y: e.clientY };
        const was = card.on;
        readCard(e.target);
        if (card.on || was) stateDue = true;
        queue();
      };
      const onDown = (e: PointerEvent) => send({ type: "down", x: e.clientX, y: e.clientY });
      const onTouch = (e: TouchEvent) => {
        if (!e.touches[0] || onRow(e.target)) return;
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
      const onCalm = () => send({ type: "state", state: { calm: root.hasAttribute("data-calm") } });
      syncRef.current = onState;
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
      window.addEventListener("calm", onCalm);
      window.addEventListener("warm-done", onState);
      cleanups.push(() => {
        cancelAnimationFrame(tick);
        syncRef.current = null;
        window.removeEventListener("calm", onCalm);
        window.removeEventListener("warm-done", onState);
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

    const cancel = whenQuiet(start, { modest: root.hasAttribute("data-still") });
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
