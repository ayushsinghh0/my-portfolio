/*
  The dark theme's roots, one living network drawn on two canvases: the wood on one, the fire that runs through it
  on the other. It knows nothing of the page (no window, no document), so it runs in a worker
  (lib/roots.worker.ts), or on the page where a worker cannot draw; components/roots.tsx tells it what happens.

  How it grows, which is how roots do:
  1. The great roots. They enter at the edges and reach for points scattered over the whole screen ("space
     colonization", the way leaf veins and roots are usually modelled): every root turns toward the open ground
     nearest to it and forks where two patches pull it apart. So nothing is ever placed on its own in the middle;
     everything there has grown out of something thicker.
  2. Where the roots of two systems meet, a tip bends over and fuses with the other, until all of it is one network.
  3. Each root is as thick as what hangs from it asks: the thickness of a parent is made up of its children's.
  4. The hair: a fine tuft at the end of every root, small shoots along them, and at the edges the dense trees. The
     screen is watched in small squares while it grows: a full one takes no more, and one left thin at the end is
     given shoots of its own from the nearest root, so it is equally dense everywhere.

  Touch it and fire runs out from that spot, equally fast every way: into every twig joined to it, out to the last
  tip, back toward the edge, across the places where two roots have fused, and from a twig to those that touch it.
  Nothing it reaches is passed over.
*/
import { keepPace } from "@/lib/pace";

export type RootsState = {
  w: number;
  h: number;
  dpr: number;
  /** the dark theme is on show; in the light one nothing is drawn */
  dark: boolean;
  hidden: boolean;
  /** a touch screen: fewer, and denser down the sides */
  coarse: boolean;
  /** a modest or busy machine: about 30 frames a second */
  lite: boolean;
  /** how much of the full number of twigs this machine is given, 0 to 1 */
  power: number;
  /** the hanging lamp: nothing grows over it */
  lamp: { x: number; y: number; r: number };
  /** the pointer rests on a card: fire keeps catching under it */
  card: boolean;
  /** the page is still behind its opening (lib/opening.ts): grow as fast as the machine can */
  opening?: boolean;
};

export type ToRoots =
  | { type: "init"; base: OffscreenCanvas; glow: OffscreenCanvas; state: RootsState }
  | { type: "state"; state: Partial<RootsState> }
  | { type: "move"; x: number; y: number }
  | { type: "down"; x: number; y: number }
  | { type: "scroll" };

export type FromRoots = { type: "grown"; share: number } | { type: "fail" };

export type RootsHandle = {
  update: (next: Partial<RootsState>) => void;
  move: (x: number, y: number) => void;
  down: (x: number, y: number) => void;
  scroll: () => void;
  dispose: () => void;
  /** for tests: how many twigs, how many of them cannot be reached from the first, how many roots end in nothing */
  stats: () => { twigs: number; roots: number; apart: number; bare: number; used: number[]; room: number[]; growing: boolean };
};

type Surface = HTMLCanvasElement | OffscreenCanvas;
type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

// a point of the great roots, before it is drawn
type Node = {
  x: number;
  y: number;
  /** its heading */
  a: number;
  parent: number;
  kids: number[];
  /** the round it appears in */
  born: number;
  system: number;
  /** how much hangs from it */
  load: number;
  /** nodes since the last fork */
  since: number;
  drift: number;
  /** nodes from the edge it came in at */
  far: number;
  /** the point it fuses with */
  joins: number;
  twig: number;
};
type Foot = { x: number; y: number; a: number; wait: number };
// a clump of hair, and one growing tip of it
type Tuft = { kind: number; n: number; open: number; fine: number; cap: number; least: number; tries: number; x: number; y: number; a: number; from: number };
type Tip = { x: number; y: number; a: number; age: number; from: number; tuft: Tuft };
/** the fire about to catch in a twig: which, the twig it comes from, how far it has come and how far it may go (pixels) */
type Front = { id: number; from: number; gone: number; reach: number };
type Ember = { x: number; y: number; vx: number; vy: number; life: number; span: number };

const TAU = Math.PI * 2;
const wrap = (a: number) => a - TAU * Math.round(a / TAU);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// what a clump of hair is: a tree at the edge, the tuft a root ends in, a shoot along a root
const EDGE = 0;
const END = 1;
const SHOOT = 2;

// the length of one piece of a great root
const STRIDE = 5.5;
const R15 = Math.PI / 12;

// Everything about the fire (its run, its flicker, its fading, its embers) plays at this share of full speed
const SPEED = 0.5;
// The fire: how many steps it takes in a second and how far each one is (about 350 pixels a second at full speed),
// and how far along the roots it runs from the pointer, from a click or tap, and from a card or a scroll
const PACE = 210;
const STEP = 1.68;
const FROM_POINTER = 175;
const FROM_CLICK = 360;
const FROM_CARD = 165;
// how near a twig must be to one that burns to catch from it without being joined to it
const TOUCH = 9;
// the steps to come, by how soon they are due
const RING = 8;
// Its colours by heat, from white-hot at the front down to the last dull red: close enough together that a root
// shades from one into the next without a break. [least heat, colour, width]
const HEATS: [number, string, number][] = [
  [0.84, "255,247,206", 1.6],
  [0.68, "255,224,112", 1.5],
  [0.54, "255,192,34", 1.4],
  [0.41, "255,152,8", 1.3],
  [0.29, "255,110,0", 1.2],
  [0.19, "240,72,2", 1.1],
  [0.11, "206,44,4", 1],
  [0, "150,28,4", 0.9],
];

/** `grown` is told how far the roots are, 0 to 1, while the page is opening */
export function runRoots(base: Surface, glow: Surface, first: RootsState, grown?: (share: number) => void): RootsHandle | null {
  const bctx = base.getContext("2d") as Pen | null;
  const gctx = glow.getContext("2d") as Pen | null;
  if (!bctx || !gctx) return null;

  const state: RootsState = { ...first };
  const MAX = state.coarse ? 56000 : 196000;
  const CELL = 80;

  // every twig, and how they join: a twig has a parent and any number of children (its first, and each child's
  // next sibling); where roots have fused, each of the twigs knows the others
  const segs = new Float32Array(MAX * 4);
  const thick = new Float32Array(MAX);
  const parent = new Int32Array(MAX);
  const kid = new Int32Array(MAX);
  const sib = new Int32Array(MAX);
  let joined = new Map<number, number[]>();
  // the twigs of each small square of the screen, in a chain: the last one filed, and for each the one before it
  let spot = new Int32Array(0);
  const before = new Int32Array(MAX);
  let across = 1;
  // twigs a neighbour's fire is already on its way to
  const taken = new Uint8Array(MAX);
  const depth = new Int32Array(MAX);
  const heat = new Float32Array(MAX);
  const lit = new Uint8Array(MAX);
  let count = 0;
  let rootCount = 0;
  let cols = 1;
  let buckets = new Map<number, number[]>();

  let nodes: Node[] = [];
  let due: number[][] = [];
  let round = 0;
  let tips: Tip[] = [];
  const used = [0, 0, 0];
  const room = [0, 0, 0];
  let fineness = 1;
  // the hair is shared out before anything grows, so the last root to arrive ends in a tuft like the first
  const share = [1, 1, 1];
  const PER_END = 215;
  const PER_NODE = 6.2;
  // how much hair stands in each square of the screen, how much each should have, and how often the thin ones have
  // been seen to
  const PLOT = 48;
  let plots = new Int32Array(0);
  let plotCols = 1;
  let plotRows = 1;
  let full = 1;
  let tended = 0;

  let hot: number[] = [];
  let ring: Front[][] = Array.from({ length: RING }, () => []);
  let slot = 0;
  let fronts = 0;
  let embers: Ember[] = [];

  let w = 0;
  let h = 0;
  let grownFor = "";
  let raf = 0;
  let last = 0;
  let lastGrow = -1e9;
  let roundDebt = 0;
  let hairDebt = 0;
  let stepDebt = 0;
  let drawn = false;

  const size = () => (state.coarse ? String(state.w) : state.w + "x" + state.h);
  const nearLamp = (x: number, y: number, more = 0) => {
    const dx = x - state.lamp.x;
    return (y < state.lamp.y ? Math.abs(dx) : Math.hypot(dx, y - state.lamp.y)) < state.lamp.r + more;
  };
  /** how far into the middle of the page, where the words are: 0 at the edges, 1 in the centre */
  const inner = (x: number, y: number) => {
    const dx = (x - w * 0.5) / (w * 0.44);
    const dy = (y - h * 0.54) / (h * 0.5);
    return clamp(1.55 - 1.55 * (dx * dx + dy * dy), 0, 1);
  };

  // ------------------------------------------------------------------ drawing the wood

  // what a frame adds is gathered by colour and width and drawn in a few strokes, not one for every twig
  let ink = new Map<string, { style: string; width: number; path: Path2D }>();
  const pathFor = (style: string, width: number) => {
    const key = style + width;
    let at = ink.get(key);
    if (!at) ink.set(key, (at = { style, width, path: new Path2D() }));
    return at.path;
  };
  const spill = () => {
    if (!ink.size) return;
    // thick first, so the hair lies over the wood
    for (const { style, width, path } of Array.from(ink.values()).sort((a, b) => b.width - a.width)) {
      bctx.strokeStyle = style;
      bctx.lineWidth = width;
      bctx.stroke(path);
    }
    ink = new Map();
  };

  const plotOf = (x: number, y: number) =>
    clamp(Math.floor((y / h) * plotRows), 0, plotRows - 1) * plotCols + clamp(Math.floor((x / w) * plotCols), 0, plotCols - 1);

  /** File a twig: where it is, what it grew from, how thick it is, which cell of the screen it is in. */
  const file = (x: number, y: number, nx: number, ny: number, from: number, width: number) => {
    const id = count++;
    segs[id * 4] = x;
    segs[id * 4 + 1] = y;
    segs[id * 4 + 2] = nx;
    segs[id * 4 + 3] = ny;
    thick[id] = width;
    parent[id] = from;
    kid[id] = -1;
    sib[id] = -1;
    heat[id] = 0;
    lit[id] = 0;
    taken[id] = 0;
    depth[id] = from < 0 ? 0 : depth[from] + 1;
    if (from >= 0) {
      sib[id] = kid[from];
      kid[from] = id;
    }
    const mx = (x + nx) / 2;
    const my = (y + ny) / 2;
    if (mx >= 0 && my >= 0 && mx < w && my < h) {
      const key = Math.floor(my / CELL) * cols + Math.floor(mx / CELL);
      const bucket = buckets.get(key);
      if (bucket) bucket.push(id);
      else buckets.set(key, [id]);
      const at = Math.floor(my / TOUCH) * across + Math.floor(mx / TOUCH);
      before[id] = spot[at];
      spot[at] = id;
      if (!width) plots[plotOf(mx, my)]++;
    }
    return id;
  };

  /** One piece of a great root: solid greys (a see-through line would show a bead at every joint), and along the
   *  thicker ones a thin light on the upper side, which makes them round. */
  const drawRoot = (n: Node) => {
    const p = nodes[n.parent];
    const width = Math.round(girth(n) * 4) / 4;
    const deep = Math.round(inner(n.x, n.y) * 4) / 4;
    const body = Math.round(mix(70, 66, deep) + Math.min(4, width) * mix(13, 10, deep));
    const path = pathFor(`rgb(${body},${body},${body + 1})`, Math.max(0.85, width));
    path.moveTo(p.x, p.y);
    path.lineTo(n.x, n.y);
    if (width >= 1.25) {
      const light = Math.round(body * 1.62);
      const up = width * 0.2;
      const shine = pathFor(`rgb(${light},${light},${light})`, Math.round(width * 0.36 * 4) / 4);
      shine.moveTo(p.x - up * 0.6, p.y - up);
      shine.lineTo(n.x - up * 0.6, n.y - up);
    }
  };
  const girth = (n: Node) => {
    const most = state.coarse ? 3.4 : 5.4;
    // it swells a little where it comes in, and is never quite even along its length
    const swell = 1 + 0.45 * Math.exp(-n.far / 16) + 0.09 * Math.sin(n.far * 0.31 + n.system * 2.1) + 0.05 * Math.sin(n.far * 0.83);
    return Math.min(most, (state.coarse ? 0.46 : 0.52) * Math.pow(n.load, 0.5) * swell);
  };

  // hair-thin lines: the stems a little firmer than the tufts they end in, all of it a shade fainter behind the words
  const STEM = { width: 0.62, edge: "rgba(255,255,255,0.2)", middle: "rgba(255,255,255,0.19)" };
  const FINE = { width: 0.45, edge: "rgba(255,255,255,0.17)", middle: "rgba(255,255,255,0.16)" };

  // ------------------------------------------------------------------ the great roots

  /** where roots enter: round the whole edge, a few strong ones that start at once and reach furthest */
  const plan = (): Foot[] => {
    const r = (a: number, b: number) => a + Math.random() * (b - a);
    const right = () => r(-0.35, 0.35);
    const left = () => Math.PI + r(-0.35, 0.35);
    const down = () => Math.PI / 2 + r(-0.35, 0.35);
    const up = () => -Math.PI / 2 + r(-0.35, 0.35);
    if (w >= 640) {
      return [
        { x: -6, y: h * r(0.82, 0.94), a: r(-0.5, -0.15), wait: 0 },
        { x: w + 6, y: h * r(0.7, 0.86), a: Math.PI + r(0.1, 0.4), wait: 0 },
        { x: w * r(0.05, 0.1), y: -6, a: r(0.85, 1.2), wait: 4 },
        { x: w * r(0.55, 0.64), y: -6, a: down(), wait: 10 },
        { x: -6, y: h * r(0.26, 0.4), a: right(), wait: 14 },
        { x: w + 6, y: h * r(0.36, 0.5), a: left(), wait: 14 },
        { x: w * r(0.16, 0.24), y: h + 6, a: up(), wait: 22 },
        { x: w * r(0.78, 0.86), y: h + 6, a: up(), wait: 18 },
        { x: w * r(0.26, 0.36), y: -6, a: down(), wait: 26 },
        { x: -6, y: h * r(0.56, 0.68), a: right(), wait: 34 },
        { x: w * r(0.42, 0.56), y: h + 6, a: up(), wait: 34 },
        { x: w + 6, y: h * r(0.94, 1), a: Math.PI + r(0.2, 0.6), wait: 30 },
        { x: w * r(0.32, 0.4), y: h + 6, a: up(), wait: 44 },
        { x: w * r(0.62, 0.72), y: h + 6, a: up(), wait: 44 },
        // the corner by the lamp
        { x: w * r(0.74, 0.82), y: -6, a: down(), wait: 6 },
        { x: w + 6, y: h * r(0.1, 0.2), a: left(), wait: 8 },
      ];
    }
    // a phone: down both sides, staggered, and along the top and the bottom
    const rows = clamp(Math.round(h / 210), 3, 5);
    const feet: Foot[] = [
      { x: w * r(0.08, 0.3), y: -6, a: down(), wait: 0 },
      { x: w * r(0.62, 0.9), y: h + 6, a: up(), wait: 0 },
      { x: w * r(0.68, 0.92), y: -6, a: down(), wait: 20 },
      { x: w * r(0.1, 0.35), y: h + 6, a: up(), wait: 16 },
    ];
    for (let j = 0; j < rows; j++) {
      const y = 0.1 + (j * 0.84) / rows;
      feet.push({ x: -6, y: h * (y + r(0, 0.07)), a: right(), wait: 6 + j * 7 });
      feet.push({ x: w + 6, y: h * (y + r(0.07, 0.14)), a: left(), wait: 10 + j * 6 });
    }
    return feet;
  };

  const put = (x: number, y: number, a: number, from: number, born: number, system: number, drift: number, since: number) => {
    const n: Node = { x, y, a, parent: from, kids: [], born, system, load: 0, since, drift, far: from < 0 ? 0 : nodes[from].far + 1, joins: -1, twig: -1 };
    const id = nodes.push(n) - 1;
    if (from >= 0) nodes[from].kids.push(id);
    return id;
  };

  const lay = () => {
    nodes = [];
    const feet = plan();
    // how far apart the roots run: as close behind the words as at the edges
    const near = state.coarse ? 39 : 43;
    const wide = near;
    const reach = wide * 4.2;
    type Goal = { x: number; y: number; at: number; d: number; stuck: number };
    let goals: Goal[] = [];
    for (let y = -near * 0.3; y < h + near * 0.3; y += near) {
      for (let x = -near * 0.3; x < w + near * 0.3; x += near) {
        const gx = x + (Math.random() - 0.5) * near * 0.95;
        const gy = y + (Math.random() - 0.5) * near * 0.95;
        const gap = mix(near, wide, inner(gx, gy));
        if (Math.random() < (near / gap) ** 2 && !nearLamp(gx, gy, 26)) goals.push({ x: gx, y: gy, at: -1, d: Infinity, stuck: 0 });
      }
    }
    const reached = near * 0.5;
    let fresh: number[] = [];
    let waiting = feet.length;
    for (let it = 0; it < 700; it++) {
      feet.forEach((f, system) => {
        if (f.wait !== it) return;
        waiting--;
        // it comes in a little way before it starts to look around
        let id = put(f.x, f.y, f.a, -1, it, system, 0, 0);
        for (let k = 1; k <= 5; k++) {
          const p = nodes[id];
          const a = p.a + (Math.random() - 0.5) * 0.12;
          id = put(p.x + Math.cos(a) * STRIDE, p.y + Math.sin(a) * STRIDE, a, id, it + k, system, 0, k);
          fresh.push(id);
        }
      });
      for (const g of goals) {
        for (const id of fresh) {
          const d = Math.hypot(nodes[id].x - g.x, nodes[id].y - g.y);
          if (d < g.d) {
            g.d = d;
            g.at = id;
            g.stuck = 0;
          }
        }
      }
      goals = goals.filter((g) => g.d > reached && g.stuck < 26);
      fresh = [];
      const pull = new Map<number, { x: number; y: number }>();
      for (const g of goals) {
        if (g.at < 0 || g.d > reach) continue;
        g.stuck++;
        const n = nodes[g.at];
        const sum = pull.get(g.at) ?? { x: 0, y: 0 };
        sum.x += (g.x - n.x) / g.d;
        sum.y += (g.y - n.y) / g.d;
        pull.set(g.at, sum);
      }
      if (!pull.size && !waiting) break;
      for (const [id, sum] of pull) {
        const n = nodes[id];
        let turn = wrap(Math.atan2(sum.y, sum.x) - n.a);
        let drift = n.drift * 0.86 + (Math.random() - 0.5) * 0.095;
        let since = n.since + 1;
        if (!n.kids.length) {
          // the root goes on: it leans toward where it is drawn, and wanders on the way
          turn = clamp(turn * 0.13, -0.115, 0.115) + drift;
        } else {
          // it forks: only at a clear angle, and not again right after the last one
          if (n.kids.length > 1 || n.since < 5) continue;
          if (Math.abs(wrap(turn + n.a - nodes[n.kids[0]].a)) < 0.42) continue;
          turn = (turn < 0 ? -1 : 1) * clamp(Math.abs(turn), 0.42, 1.0);
          drift = 0;
          since = 0;
        }
        const a = n.a + turn;
        const x = n.x + Math.cos(a) * STRIDE;
        const y = n.y + Math.sin(a) * STRIDE;
        if (nearLamp(x, y)) continue;
        fresh.push(put(x, y, a, id, Math.max(it, n.born + 1), n.system, drift, since));
      }
    }
  };

  /** No pocket is left empty, least of all in the middle, where the roots come last: into the middle of each, the
   *  widest first, a branch grows from the nearest root that has room for one. */
  const fill = () => {
    const least = state.coarse ? 35 : 43;
    const every = 14;
    type Spot = { x: number; y: number; d: number; at: number };
    const spots: Spot[] = [];
    for (let y = every; y < h; y += every) for (let x = every; x < w; x += every) if (!nearLamp(x, y, 26)) spots.push({ x, y, d: Infinity, at: -1 });
    const look = (from: number) => {
      for (const s of spots) {
        for (let i = from; i < nodes.length; i++) {
          const n = nodes[i];
          const d = Math.hypot(n.x - s.x, n.y - s.y);
          if (d < s.d) {
            s.d = d;
            s.at = i;
          }
        }
      }
    };
    look(0);
    for (let k = 0; k < 400; k++) {
      let to: Spot | null = null;
      for (const s of spots) if (s.d > least && (!to || s.d > to.d)) to = s;
      if (!to) break;
      // back along the nearest root to a place that has not forked
      let id = to.at;
      while (id >= 0 && (nodes[id].kids.length !== 1 || nodes[id].parent < 0)) id = nodes[id].parent;
      const known = nodes.length;
      if (id >= 0) {
        let n = nodes[id];
        const side = wrap(Math.atan2(to.y - n.y, to.x - n.x) - n.a);
        let a = n.a + (side < 0 ? -1 : 1) * clamp(Math.abs(side), 0.42, 1.1);
        const most = (Math.hypot(to.x - n.x, to.y - n.y) * 1.5) / STRIDE;
        for (let step = 0; step < most && Math.hypot(to.x - n.x, to.y - n.y) > STRIDE; step++) {
          a += clamp(wrap(Math.atan2(to.y - n.y, to.x - n.x) - a) * 0.22, -0.2, 0.2) + (Math.random() - 0.5) * 0.12;
          const x = n.x + Math.cos(a) * STRIDE;
          const y = n.y + Math.sin(a) * STRIDE;
          if (nearLamp(x, y)) break;
          id = put(x, y, a, id, n.born + 1, n.system, 0, step + 1);
          n = nodes[id];
        }
      }
      to.d = 0;
      look(known);
    }
  };

  /** Fuse the systems into one: tips that are close to another system's root, and roughly heading for it, bend over
   *  and join it. First whatever it takes to connect everything, then a few more, so the network has loops. */
  const fuse = () => {
    const systems = nodes.reduce((m, n) => Math.max(m, n.system), 0) + 1;
    const group = Array.from({ length: systems }, (_, i) => i);
    const find = (i: number): number => (group[i] === i ? i : (group[i] = find(group[i])));
    const far = state.coarse ? 120 : 190;
    const total = nodes.length;
    const ends: number[] = [];
    for (let i = 0; i < total; i++) if (!nodes[i].kids.length) ends.push(i);
    type Pair = { a: number; b: number; cost: number };
    const pairs: Pair[] = [];
    for (const a of ends) {
      const t = nodes[a];
      let best: Pair | null = null;
      for (let b = 0; b < total; b++) {
        const n = nodes[b];
        if (n.system === t.system || n.parent < 0 || n.x < 4 || n.y < 4 || n.x > w - 4 || n.y > h - 4) continue;
        const d = Math.hypot(n.x - t.x, n.y - t.y);
        if (d > far || d < 12) continue;
        const turn = Math.abs(wrap(Math.atan2(n.y - t.y, n.x - t.x) - t.a));
        if (turn > 0.95) continue;
        const cost = d * (1 + turn);
        if (!best || cost < best.cost) best = { a, b, cost };
      }
      if (best) pairs.push(best);
    }
    pairs.sort((p, q) => p.cost - q.cost);
    let spare = Math.round(ends.length * 0.3);
    const bent = new Set<number>();
    const landed: Node[] = [];
    const bend = ({ a, b }: Pair) => {
      bent.add(a);
      const t = nodes[a];
      const n = nodes[b];
      group[find(t.system)] = find(n.system);
      const d = Math.hypot(n.x - t.x, n.y - t.y);
      // it arrives along the other root, as two streams meet, whichever way round is nearer
      const along = Math.cos(n.a) * (n.x - t.x) + Math.sin(n.a) * (n.y - t.y) >= 0 ? n.a : n.a + Math.PI;
      const x1 = t.x + Math.cos(t.a) * d * 0.42;
      const y1 = t.y + Math.sin(t.a) * d * 0.42;
      const x2 = n.x - Math.cos(along) * d * 0.36;
      const y2 = n.y - Math.sin(along) * d * 0.36;
      const steps = Math.max(3, Math.round((d * 1.12) / STRIDE));
      let from = a;
      const start = Math.max(t.born, n.born - steps);
      for (let k = 1; k <= steps; k++) {
        const u = k / steps;
        const v = 1 - u;
        const x = v * v * v * t.x + 3 * v * v * u * x1 + 3 * v * u * u * x2 + u * u * u * n.x;
        const y = v * v * v * t.y + 3 * v * v * u * y1 + 3 * v * u * u * y2 + u * u * u * n.y;
        const p = nodes[from];
        from = put(x, y, Math.atan2(y - p.y, x - p.x), from, start + k, t.system, 0, k);
      }
      nodes[from].joins = b;
      landed.push(n);
    };
    const crowded = (n: Node) => landed.some((l) => Math.hypot(l.x - n.x, l.y - n.y) < 70);
    for (const p of pairs) {
      const apart = find(nodes[p.a].system) !== find(nodes[p.b].system);
      if (apart) bend(p);
      else if (spare > 0 && !crowded(nodes[p.b]) && Math.random() < 0.7) {
        spare--;
        bend(p);
      }
    }
    // anything still on its own takes the shortest way across, however far
    for (let guard = 0; guard < systems; guard++) {
      const home = find(0);
      let best: Pair | null = null;
      for (const a of ends) {
        if (bent.has(a) || find(nodes[a].system) === home) continue;
        for (let b = 0; b < total; b += 2) {
          if (find(nodes[b].system) !== home || nodes[b].parent < 0) continue;
          const cost = Math.hypot(nodes[a].x - nodes[b].x, nodes[a].y - nodes[b].y);
          if (!best || cost < best.cost) best = { a, b, cost };
        }
      }
      if (!best) break;
      bend(best);
    }
  };

  const start = () => {
    w = state.w;
    h = state.h;
    cols = Math.ceil(w / CELL) + 1;
    // a touch screen's canvas is kept a little smaller, but sharp enough that the hair-thin lines stay thin
    const dpr = state.dpr;
    for (const canvas of [base, glow]) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    for (const pen of [bctx, gctx]) {
      pen.setTransform(dpr, 0, 0, dpr, 0, 0);
      pen.lineCap = "round";
    }
    count = 0;
    rootCount = 0;
    used.fill(0);
    hot = [];
    ring = Array.from({ length: RING }, () => []);
    fronts = 0;
    joined = new Map();
    embers = [];
    buckets = new Map();
    across = Math.ceil(w / TOUCH) + 1;
    spot = new Int32Array(across * (Math.ceil(h / TOUCH) + 1)).fill(-1);
    plotCols = Math.max(1, Math.round(w / PLOT));
    plotRows = Math.max(1, Math.round(h / PLOT));
    plots = new Int32Array(plotCols * plotRows);
    tended = 0;
    tips = [];
    ink = new Map();
    round = 0;
    roundDebt = 0;
    hairDebt = 0;

    lay();
    fill();
    fuse();
    // what hangs from each point, from the tips back (a point always comes after its parent)
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      // a little for its own length too, so a root thins steadily between its forks
      n.load += n.kids.length ? 0.03 : 0.9;
      if (n.parent >= 0) nodes[n.parent].load += n.load;
    }
    due = [];
    nodes.forEach((n, i) => (due[n.born] ??= []).push(i));

    // how many twigs of hair this screen may have: by its area, less on a touch device, less again on a weak one
    const area = (w * h) / 1296000;
    const within = (v: number, lo: number, hi: number) => Math.round(clamp(v, lo, hi) * state.power);
    const hair = state.coarse ? within(84500 * area, 24500, 47000) : within(123000 * area, 73000, 163000);
    full = hair / plots.length;
    // each kind may take its share and a little over: the squares decide where it ends
    room[EDGE] = Math.round(hair * 0.24);
    room[END] = Math.round(hair * 0.62);
    room[SHOOT] = Math.round(hair * 0.6);
    fineness = Math.max(0.7, Math.min(1, w / 560)) * Math.max(1, Math.min(1.15, w / 1650));
    // Shared out so that the last to grow, in the middle of the screen, get as much as the first at its edges: a
    // clump stops at its size (grow, above its cap), and one of the size asked for comes to about this many
    const ends = nodes.filter((n) => !n.kids.length && n.joins < 0).length;
    share[END] = Math.min(1.25, room[END] / (ends * PER_END + 1));
    share[SHOOT] = Math.min(1.25, room[SHOOT] / (nodes.length * PER_NODE + 1));
    grownFor = size();
  };

  // ------------------------------------------------------------------ the hair

  const sprout = (kind: number, x: number, y: number, a: number, from: number, fine: number, cap: number, least = 0) => {
    const tuft: Tuft = { kind, n: 0, open: 1, fine, cap, least, tries: 0, x, y, a, from };
    tips.push({ x, y, a, age: 0, from, tuft });
  };

  const grow = (tip: Tip) => {
    const { tuft, x, y, from, age } = tip;
    tuft.open--;
    // far enough from its stem, a twig breaks into a tuft: shorter, finer and much busier
    const fine = age > tuft.fine;
    const len = Math.random() * (fine ? 3.6 : 6);
    const nx = x + len * Math.cos(tip.a);
    const ny = y + len * Math.sin(tip.a);
    const sort = tuft.kind;
    if (count < MAX && used[sort] < room[sort] && !nearLamp(nx, ny, Math.random() * 34)) {
      tuft.n++;
      used[sort]++;
      const middle = inner(nx, ny) > 0.35;
      const kind = fine ? FINE : STEM;
      const path = pathFor(middle ? kind.middle : kind.edge, kind.width);
      path.moveTo(x, y);
      path.lineTo(nx, ny);
      const id = file(x, y, nx, ny, from, 0);
      // a square that has its hair takes little more
      const held = nx >= 0 && ny >= 0 && nx < w && ny < h ? plots[plotOf(nx, ny)] / full : 0;
      const ease = held < 0.9 ? 1 : held > 1.25 ? 0.25 : mix(1, 0.62, (held - 0.9) / 0.35);
      if (nx > -100 && nx < w + 100 && ny > -100 && ny < h + 100) {
        // a young clump branches freely; its tufts branch hard for a short way and then give out; once a clump is
        // large, growth thins
        const rate =
          sort === SHOOT ?
            tuft.n <= 5 ? 0.62
            : tuft.n > tuft.cap ? 0
            : age > tuft.fine + 14 ? 0.18
            : fine ? 0.55
            : 0.47
          : tuft.n > tuft.cap ? (sort === END ? 0 : 0.3)
          : tuft.n <= 30 ? 0.8
          : age > tuft.fine + 18 ? 0.2
          : fine ? 0.56
          : sort === END ? 0.52
          : 0.515;
        const spread = fine ? R15 * 1.5 : R15;
        for (const side of [1, -1]) {
          if (Math.random() >= rate * ease) continue;
          tuft.open++;
          tips.push({ x: nx, y: ny, a: tip.a + side * Math.random() * spread, age: age + 1, from: id, tuft });
        }
      }
    }
    // a clump that withers young grows again from its foot, so no corner and no root's end is left bare
    if (tuft.open === 0 && tuft.n < tuft.least && tuft.tries < 7 && count < MAX && used[sort] < room[sort]) {
      tuft.tries++;
      tuft.n = 0;
      tuft.open = 1;
      tips.push({ x: tuft.x, y: tuft.y, a: tuft.a + (Math.random() - 0.5) * 0.5, age: 0, from: tuft.from, tuft });
    }
  };

  /** a round of the great roots: every piece that is due appears, and starts the hair that grows from it */
  const extend = () => {
    const list = due[round++];
    if (!list) return;
    for (const i of list) {
      const n = nodes[i];
      if (n.parent < 0 || count >= MAX) continue;
      const p = nodes[n.parent];
      drawRoot(n);
      n.twig = file(p.x, p.y, n.x, n.y, p.twig, Math.max(0.7, girth(n)));
      rootCount++;
      if (n.joins >= 0) {
        const other = nodes[n.joins].twig;
        if (other >= 0) {
          joined.set(n.twig, [...(joined.get(n.twig) ?? []), other]);
          joined.set(other, [...(joined.get(other) ?? []), n.twig]);
        }
        continue;
      }
      const deep = inner(n.x, n.y);
      if (p.parent < 0) {
        // where a root enters the screen, the dense tree that stands round its foot
        const cap = Math.min(3000 * fineness, (room[EDGE] / 14) * 1.5);
        sprout(EDGE, p.x, p.y, n.a + (Math.random() - 0.5) * 0.6, n.twig, (46 + Math.random() * 34) * fineness, cap, Math.min(260, cap * 0.3));
      }
      if (!n.kids.length) {
        // where it ends, a tuft
        const cap = mix(190, 170, deep) * (0.6 + Math.random() * 0.7) * share[END];
        sprout(END, n.x, n.y, n.a, n.twig, 4 + Math.random() * mix(20, 12, deep), cap, 26);
      } else if (n.since > 2 && Math.random() < mix(0.25, 0.27, deep)) {
        // and along it, small shoots to either side
        const side = Math.random() < 0.5 ? 1 : -1;
        sprout(SHOOT, n.x, n.y, n.a + side * (0.5 + Math.random() * 0.6), n.twig, 5 + Math.random() * mix(13, 17, deep), mix(96, 84, deep) * (0.2 + Math.random() * 0.8) * share[SHOOT], 6);
      }
    }
  };

  /** a round of the hair: about half the open tips put out a twig. A round that runs past the frame's time hands
   *  the tips it has not reached on to the next frame. */
  const comb = (deadline: number) => {
    const open = tips;
    tips = [];
    for (let i = 0; i < open.length; i++) {
      if ((i & 15) === 15 && performance.now() > deadline) {
        for (; i < open.length; i++) tips.push(open[i]);
        break;
      }
      if (Math.random() < 0.5) tips.push(open[i]);
      else grow(open[i]);
    }
  };

  /** When all else has grown, the squares that are still thin get shoots from the nearest roots. False once there
   *  is nothing left to do. */
  const tend = () => {
    if (tended >= 5) return false;
    tended++;
    const wood: number[][] = plots.length ? Array.from({ length: plots.length }, () => []) : [];
    nodes.forEach((n, i) => {
      if (n.twig >= 0 && n.x >= 0 && n.y >= 0 && n.x < w && n.y < h) wood[plotOf(n.x, n.y)].push(i);
    });
    for (let row = 0; row < plotRows; row++) {
      for (let col = 0; col < plotCols; col++) {
        const at = row * plotCols + col;
        const lack = full - plots[at];
        const cx = ((col + 0.5) * w) / plotCols;
        const cy = ((row + 0.5) * h) / plotRows;
        if (lack < full * 0.14 || nearLamp(cx, cy, 14)) continue;
        // the roots in the square, and where there is none those beside it
        let from = wood[at];
        if (!from.length) {
          from = [];
          for (let y = Math.max(0, row - 1); y <= Math.min(plotRows - 1, row + 1); y++) for (let x = Math.max(0, col - 1); x <= Math.min(plotCols - 1, col + 1); x++) from = from.concat(wood[y * plotCols + x]);
        }
        if (!from.length) continue;
        const shoots = clamp(Math.ceil(lack / 70), 1, 4);
        for (let k = 0; k < shoots; k++) {
          const n = nodes[from[Math.floor(Math.random() * from.length)]];
          // toward the middle of the square, but always away from the root's own line
          const side = wrap(Math.atan2(cy - n.y, cx - n.x) - n.a) < 0 ? -1 : 1;
          const a = n.a + side * (0.5 + Math.random() * 0.8);
          sprout(SHOOT, n.x, n.y, a, n.twig, 4 + Math.random() * 8, lack / shoots, Math.min(24, lack / shoots / 2));
        }
      }
    }
    return tips.length > 0;
  };

  const growing = () => round < due.length || tips.length > 0 || tended < 5;

  // ------------------------------------------------------------------ the fire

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
  /** now and then a burning twig throws off an ember */
  const shed = (id: number) => {
    if (embers.length > 220 || Math.random() > 0.07) return;
    const i = id * 4;
    const span = 0.35 + Math.random() * 0.75;
    embers.push({ x: segs[i + 2], y: segs[i + 3], vx: (Math.random() - 0.5) * 90, vy: (Math.random() - 0.5) * 90 - 22, life: span, span });
  };
  const spanOf = (id: number) => Math.hypot(segs[id * 4 + 2] - segs[id * 4], segs[id * 4 + 3] - segs[id * 4 + 1]);
  /** fire will catch in this twig once it has run the length of the one it comes from */
  const later = (id: number, from: number, gone: number, reach: number, run: number) => {
    ring[(slot + clamp(Math.round(run / STEP), 1, RING - 1)) % RING].push({ id, from, gone, reach });
    fronts++;
  };
  const strike = (x: number, y: number, touch: number, reach: number) => {
    const id = nearest(x, y, touch);
    if (id < 0) return false;
    later(id, -1, 0, reach, 0);
    return true;
  };

  /** The twigs that touch a burning one catch too, a little later than those joined to it: that is what leaves no
   *  grey ones standing in the fire because their own root comes from somewhere else. */
  const catchOn = (id: number, gone: number, reach: number) => {
    const x = (segs[id * 4] + segs[id * 4 + 2]) / 2;
    const y = (segs[id * 4 + 1] + segs[id * 4 + 3]) / 2;
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const col = Math.floor(x / TOUCH);
    const row = Math.floor(y / TOUCH);
    for (let r = Math.max(0, row - 1); r <= row + 1; r++) {
      for (let c = Math.max(0, col - 1); c <= col + 1; c++) {
        for (let k = spot[r * across + c] ?? -1; k >= 0; k = before[k]) {
          if (lit[k] || taken[k]) continue;
          const d = Math.hypot((segs[k * 4] + segs[k * 4 + 2]) / 2 - x, (segs[k * 4 + 1] + segs[k * 4 + 3]) / 2 - y);
          if (d > TOUCH) continue;
          taken[k] = 1;
          later(k, id, gone + d, reach, d + 2);
        }
      }
    }
  };

  /** One step of the fire. It passes from a twig to all that is joined to it: what grows from it, what it grows
   *  from, and the roots fused with it. Where the wood is still burning it does not catch again, so it never runs
   *  back, and two fires that meet go out against each other. */
  const burn = () => {
    slot = (slot + 1) % RING;
    const list = ring[slot];
    if (!list.length) return;
    ring[slot] = [];
    fronts -= list.length;
    for (const { id, from, gone, reach } of list) {
      // white-hot all the way out, and only over the last of its reach does it give out
      const v = Math.min(1, (1 - gone / reach) * 2.4);
      taken[id] = 0;
      if (v <= 0.05 || (lit[id] && heat[id] > v * 0.5)) continue;
      ignite(id, v);
      if (v > 0.25) shed(id);
      const run = spanOf(id);
      const next = gone + run;
      for (let k = kid[id]; k >= 0; k = sib[k]) if (k !== from) later(k, id, next, reach, run);
      if (parent[id] >= 0 && parent[id] !== from) later(parent[id], id, next, reach, run);
      const others = joined.get(id);
      if (others) for (const o of others) if (o !== from) later(o, id, next, reach, run);
      catchOn(id, next, reach);
    }
  };

  const flames = (clock: number, passed: number) => {
    const now = clock * SPEED;
    const dt = passed * SPEED;
    gctx.clearRect(0, 0, w, h);
    stepDebt += dt * PACE;
    let run = Math.min(Math.floor(stepDebt), 12);
    stepDebt -= Math.floor(stepDebt);
    for (; run > 0; run--) burn();

    gctx.globalCompositeOperation = "lighter";
    // White-hot where the fire is now, then yellow, orange and red behind it. Every twig that burns is drawn for as
    // long as it is hot, so a root is one unbroken line down to its last hair. What makes it dance is a slow wave of
    // heat that travels along the wood, brighter here and darker there, never a piece left out.
    if (hot.length) {
      const cool = Math.pow(0.5, dt / 0.28);
      const sway = now * 0.011;
      // the hair, the fine roots and the thick ones, each by heat
      const sets = [0, 1, 2].map(() => HEATS.map(() => new Path2D()));
      const some = sets.map((set) => set.map(() => false));
      const keep: number[] = [];
      for (const id of hot) {
        const v = heat[id];
        const i = id * 4;
        const kind = thick[id] > 1.2 ? 2 : thick[id] > 0 ? 1 : 0;
        const far = depth[id];
        const felt = v * (1 + 0.13 * Math.sin(far * 0.16 - sway) + 0.08 * Math.sin(far * 0.057 + sway * 0.63));
        let at = 0;
        while (felt < HEATS[at][0]) at++;
        const path = sets[kind][at];
        some[kind][at] = true;
        path.moveTo(segs[i], segs[i + 1]);
        path.lineTo(segs[i + 2], segs[i + 3]);
        const left = v * cool;
        if (left < 0.05) {
          heat[id] = 0;
          lit[id] = 0;
        } else {
          heat[id] = left;
          keep.push(id);
        }
      }
      hot = keep;
      // the glow round the hottest wood, then the hair, then the wood over it
      gctx.strokeStyle = "rgba(255,84,8,0.1)";
      for (const kind of [1, 2]) {
        gctx.lineWidth = 4 + kind;
        for (let at = 0; at < 4; at++) if (some[kind][at]) gctx.stroke(sets[kind][at]);
      }
      for (const kind of [0, 1, 2]) {
        HEATS.forEach(([, colour, width], at) => {
          if (!some[kind][at]) return;
          const last = at === HEATS.length - 1 ? 0.5 : 1;
          gctx.lineWidth = kind === 0 ? width * 0.62 : kind === 1 ? width : width + 0.95;
          // the hair is too thin for white: it would only look grey
          gctx.strokeStyle = kind === 0 ? `rgba(${at === 0 ? "255,232,146" : colour},${0.68 * last})` : `rgba(${colour},${0.95 * last})`;
          gctx.stroke(sets[kind][at]);
        });
      }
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
      gctx.strokeStyle = "rgba(255,232,150,0.95)";
      gctx.stroke(paths[0]);
      gctx.lineWidth = 1.15;
      gctx.strokeStyle = "rgba(255,128,10,0.85)";
      gctx.stroke(paths[1]);
      gctx.lineWidth = 1;
      gctx.strokeStyle = "rgba(226,40,4,0.6)";
      gctx.stroke(paths[2]);
    }
    gctx.globalCompositeOperation = "source-over";
  };

  // The first fire of a visit made the browser prepare its drawing for it, a tenth of a second with nothing moving,
  // just as the first card was touched. So as the roots start to grow, two small fires are drawn too faint to be
  // seen, and wiped with the next frame. They have to be drawn just as a real one is, on a canvas wiped first, and
  // one with few strokes and one with many: the browser draws those in two different ways.
  let rehearsals = 2;
  const rehearse = () => {
    const x = w * 0.5;
    const y = h * 0.5;
    const strokes = new Path2D();
    for (let i = 0; i < (rehearsals === 2 ? 1 : 12); i++) {
      strokes.moveTo(x + i * 5, y);
      strokes.lineTo(x + i * 5 + 3, y + 8);
    }
    gctx.clearRect(0, 0, w, h);
    gctx.globalCompositeOperation = "lighter";
    gctx.strokeStyle = "rgba(255,84,8,0.004)";
    for (const width of [0.9, 5]) {
      gctx.lineWidth = width;
      gctx.stroke(strokes);
    }
    gctx.globalCompositeOperation = "source-over";
    rehearsals--;
    if (!rehearsals) drawn = true;
  };

  // ------------------------------------------------------------------ the loop

  let lastBlaze = 0;
  let lastStrike = 0;
  // the opening's count takes the roots in: the wood is about a third of the work, the hair the rest
  let said = 0;
  const say = () => {
    const hair = (used[0] + used[1] + used[2]) / Math.max(1, room[0] + room[1] + room[2]);
    const share = growing() || rehearsals ? Math.min(0.97, 0.3 * Math.min(1, round / Math.max(1, due.length)) + 0.67 * hair) : 1;
    if (share < said + (share === 1 ? 0.001 : 0.02)) return;
    said = share;
    grown?.(share);
  };
  // where the pointer is
  let atX = -1e4;
  let atY = -1e4;
  const tick = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (grownFor !== size() && now - lastGrow > 400) {
      lastGrow = now;
      start();
    }
    if (growing()) {
      // the same pace whatever the screen's refresh rate, and only a few milliseconds of each frame
      const pace = state.opening ? 12 : 1;
      const deadline = performance.now() + (state.opening ? 40 : state.coarse || state.lite ? 4 : 6);
      roundDebt += dt * 96 * pace;
      for (; roundDebt >= 1; roundDebt--) extend();
      hairDebt += (dt / 0.011) * pace;
      let turns = Math.min(Math.floor(hairDebt), 6 * pace);
      hairDebt -= Math.floor(hairDebt);
      for (; turns > 0 && tips.length && performance.now() < deadline; turns--) comb(deadline);
      if (round >= due.length && tips.length < 150) tend();
      spill();
    }
    if (state.opening) say();
    // while the pointer rests on a card, fire keeps catching under it, always from where the pointer is
    if (state.card && now - Math.max(lastBlaze, lastStrike) > 900 / SPEED) {
      lastBlaze = now;
      strike(atX, atY, 60, FROM_CARD);
    }
    if (fronts || hot.length || embers.length) {
      drawn = true;
      flames(now, dt);
    } else if (drawn) {
      drawn = false;
      gctx.clearRect(0, 0, w, h);
    } else if (rehearsals) rehearse();
  };

  // the fire follows a hand, so it is drawn as often as the screen shows it (lib/pace.ts)
  const keep = keepPace(state);
  // The loop runs only while there is something to draw; the rest of the time it is stopped, and whatever starts a
  // fire (or a new size, or the theme) wakes it.
  const able = () => state.dark && !state.hidden;
  const alive = () => able() && (grownFor !== size() || growing() || drawn || fronts > 0 || hot.length > 0 || embers.length > 0 || state.card);
  const wake = () => {
    if (raf || !able()) return;
    last = performance.now() - 16;
    keep.pause();
    raf = requestAnimationFrame(frame);
  };
  const frame = (now: number) => {
    raf = 0;
    if (!able()) return;
    keep.offer(now);
    if (!keep.due(now, last)) {
      raf = requestAnimationFrame(frame);
      return;
    }
    tick(now);
    if (!state.opening && !growing()) keep.judge(now);
    if (alive()) raf = requestAnimationFrame(frame);
  };

  let lastX = -1e4;
  let lastY = -1e4;
  let lastScroll = 0;
  wake();

  return {
    update: (next) => {
      Object.assign(state, next);
      wake();
    },
    move: (x, y) => {
      if (!able()) return;
      atX = x;
      atY = y;
      const now = performance.now();
      const moved = Math.hypot(x - lastX, y - lastY);
      if (moved < 12 || now - lastStrike < 60) return;
      // look along the path the pointer just took, so a fast sweep still touches what it crossed
      const hops = moved > 400 ? 1 : Math.min(6, Math.ceil(moved / 28));
      let fired = false;
      for (let k = hops; k >= 1 && !fired; k--) fired = strike(mix(lastX, x, k / hops), mix(lastY, y, k / hops), 15, FROM_POINTER);
      lastX = x;
      lastY = y;
      if (!fired) return;
      lastStrike = now;
      wake();
    },
    // a click or tap reaches further and sends the fire further
    down: (x, y) => {
      if (!able()) return;
      lastX = x;
      lastY = y;
      atX = x;
      atY = y;
      if (!strike(x, y, 70, state.coarse ? FROM_CLICK * 0.75 : FROM_CLICK)) return;
      lastStrike = performance.now();
      wake();
    },
    // a phone, while it scrolls: now and then a little fire runs through the roots in the middle of the screen,
    // behind the words, so the open middle is alive under a moving page
    scroll: () => {
      const now = performance.now();
      if (!able() || !state.coarse || w >= 640 || now - lastScroll < 1100) return;
      for (let k = 0; k < 4; k++) {
        if (!strike(w * (0.2 + 0.6 * Math.random()), h * (0.22 + 0.56 * Math.random()), 46, FROM_CARD * 0.8)) continue;
        lastScroll = now;
        wake();
        break;
      }
    },
    dispose: () => {
      cancelAnimationFrame(raf);
      state.dark = false;
    },
    stats: () => {
      const got = new Uint8Array(count);
      const todo = count ? [0] : [];
      if (count) got[0] = 1;
      let reached = 0;
      while (todo.length) {
        const i = todo.pop() as number;
        reached++;
        const next = [parent[i], ...(joined.get(i) ?? [])];
        // the pieces that leave a foot together have no parent, only each other
        for (let k = kid[i]; k >= 0; k = sib[k]) next.push(k);
        for (const j of next) if (j >= 0 && !got[j]) todo.push(((got[j] = 1), j));
      }
      // roots that simply stop: no tuft at the end, no join
      const bare = nodes.filter((n) => n.twig >= 0 && !n.kids.length && n.joins < 0 && kid[n.twig] < 0 && n.x > 0 && n.y > 0 && n.x < w && n.y < h && !nearLamp(n.x, n.y, 20)).length;
      return { twigs: count, used: [...used], room: [...room], roots: rootCount, apart: count - reached, bare, growing: growing() };
    },
  };
}
