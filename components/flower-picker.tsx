"use client";

import { useEffect, useState, useSyncExternalStore, type CSSProperties } from "react";
import { stillOf } from "@/components/page-name";
import { flowerNow, SPECIES, type Species } from "@/lib/scenes/bloom-lights";

/*
  Which flower stands in the meadow behind the home page: five flowers on a stem at the middle of the right edge.
  Each has its part of the day and stands there by itself while it lasts (lib/scenes/bloom-lights.ts; the head
  script in app/layout.tsx sets the first one before the first paint). One the reader picks stays until the site
  is opened afresh. The choice is a mark on <html>, which the scene is told of (lib/stage-host.ts) and the
  stylesheet reads for the still picture. The night theme has no meadow, so there the stylesheet leaves this out.
*/

type Look = { name: string; time: string; petals: [n: number, shape: string, size: number, turn: number][]; paint: [string, string, string]; heart: [string, string]; stamens: number };

// a petal, from the middle of the flower (0, 0) up
const ROUND = "M0 0C-8.5-2.5-12-13-7-18.5C-4.5-21-2-19.5 0-20.5C2-19.5 4.5-21 7-18.5C12-13 8.5-2.5 0 0Z";
const POINTED = "M0 0C-6-5-6.5-13.5 0-21.5C6.5-13.5 6-5 0 0Z";
const LONG = "M0 0C-2.6-5-4.2-15-2-20C-1-21.8 1-21.8 2-20C4.2-15 2.6-5 0 0Z";
const CUP = "M0 0C-8-1.5-11-9-7.5-16C-5.5-19.5-2.5-21 0-21.5C2.5-21 5.5-19.5 7.5-16C11-9 8-1.5 0 0Z";

const LOOKS: Record<Species, Look> = {
  peony: { name: "Peony", time: "morning", petals: [[7, ROUND, 1, 0], [6, ROUND, 0.76, 0.5], [5, ROUND, 0.52, 0.2]], paint: ["#c81d6e", "#f0689f", "#ffd3e3"], heart: ["#f7b733", "#c9791a"], stamens: 6 },
  lotus: { name: "Lotus", time: "midday", petals: [[9, POINTED, 1, 0], [8, POINTED, 0.82, 0.5], [7, POINTED, 0.6, 0.2]], paint: ["#e2502a", "#ff8f5c", "#ffe0c4"], heart: ["#ffd63f", "#d98a12"], stamens: 8 },
  tulip: { name: "Tulip", time: "afternoon", petals: [[3, CUP, 1, 0], [3, CUP, 0.86, 0.5]], paint: ["#d93a12", "#fb8c1e", "#ffd955"], heart: ["#5a4a12", "#f5e27a"], stamens: 6 },
  anemone: { name: "Anemone", time: "evening", petals: [[6, ROUND, 1, 0], [6, ROUND, 0.8, 0.5]], paint: ["#fff0e6", "#e02b3c", "#ff7468"], heart: ["#1d1020", "#3c2440"], stamens: 14 },
  daisy: { name: "Daisy", time: "night", petals: [[14, LONG, 1, 0], [13, LONG, 0.84, 0.5]], paint: ["#6a2fc0", "#9b62ea", "#e3d0ff"], heart: ["#2a1538", "#f3c34a"], stamens: 12 },
};

function Bloom({ kind }: { kind: Species }) {
  const { petals, paint, heart, stamens } = LOOKS[kind];
  const id = `petal-${kind}`;
  const core = kind === "daisy" ? 5 : kind === "anemone" ? 3.4 : kind === "tulip" ? 2 : 2.6;
  return (
    <svg viewBox="-24 -24 48 48" aria-hidden focusable="false">
      <radialGradient id={id} gradientUnits="userSpaceOnUse" cx="0" cy="0" r="21">
        <stop offset="0.08" stopColor={paint[0]} />
        <stop offset="0.5" stopColor={paint[1]} />
        <stop offset="1" stopColor={paint[2]} />
      </radialGradient>
      {petals.map(([n, shape, size, turn], ring) => (
        <g key={ring} transform={`scale(${size})`} fill={`url(#${id})`} stroke={paint[1]} strokeOpacity="0.55" strokeWidth="0.6">
          {Array.from({ length: n }, (_, i) => (
            <path key={i} d={shape} className="petal" style={{ "--a": `${Math.round(((i + turn) * 3600) / n) / 10}deg`, "--late": `${ring * 0.07 + (i % 3) * 0.02}s` } as CSSProperties} />
          ))}
        </g>
      ))}
      <circle r={core} fill={heart[0]} />
      {Array.from({ length: stamens }, (_, i) => {
        const a = (i * 2 * Math.PI) / stamens;
        const r = core + (kind === "daisy" ? -1 : 1.6 + (i % 2));
        return <circle key={i} cx={(Math.cos(a) * r).toFixed(2)} cy={(Math.sin(a) * r).toFixed(2)} r="0.7" fill={heart[1]} />;
      })}
    </svg>
  );
}

// kept outside the component, so the choice is still there when the reader comes back from another page
let wanted = -1;
let picked = false;
const watchers = new Set<() => void>();
const subscribe = (changed: () => void) => {
  watchers.add(changed);
  return () => void watchers.delete(changed);
};
const current = () => (wanted < 0 ? Number(document.documentElement.dataset.flower) || 0 : wanted);

function show(i: number) {
  if (i === current()) return;
  wanted = i;
  watchers.forEach((changed) => changed());
  const now = () => {
    if (wanted !== i) return;
    document.documentElement.dataset.flower = String(i);
    window.dispatchEvent(new Event("flower"));
  };
  if (document.querySelector(".stage[data-ready]")) return now();
  // no live scene (yet, or on this machine): the still is fetched first, so the old one stands until it is here
  const still = new Image();
  still.onload = still.onerror = now;
  still.src = stillOf("home", i);
}

export function FlowerPicker() {
  // the page is made on the server, which cannot know the reader's hour: there none is marked
  const at = useSyncExternalStore(subscribe, current, () => -1);
  const [fall, setFall] = useState({ of: -1, n: 0 });

  // the day goes on while the page is open
  useEffect(() => {
    const turn = () => {
      if (!picked && !document.hidden) show(flowerNow());
    };
    const timer = window.setInterval(turn, 60_000);
    document.addEventListener("visibilitychange", turn);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", turn);
    };
  }, []);

  return (
    <div className="flower-picker" role="group" aria-label="The flowers behind the page">
      <svg className="flower-stem" viewBox="0 0 76 400" preserveAspectRatio="none" aria-hidden focusable="false">
        <path pathLength="1" d="M34 400C52 366 20 340 40 300C58 264 22 238 38 198C54 160 22 138 38 98C50 66 34 40 42 4" />
        <path className="stem-leaf" d="M36 316C20 316 12 306 8 294C22 292 34 302 36 316Z" style={{ "--at": "0.7s", "--foot": "100% 100%" } as CSSProperties} />
        <path className="stem-leaf" d="M44 238C58 236 66 226 70 214C56 214 45 224 44 238Z" style={{ "--at": "1s" } as CSSProperties} />
        <path className="stem-leaf" d="M34 158C20 156 12 146 8 134C22 134 33 144 34 158Z" style={{ "--at": "1.3s", "--foot": "100% 100%" } as CSSProperties} />
        <path className="stem-leaf" d="M42 74C56 72 63 62 66 50C53 51 43 60 42 74Z" style={{ "--at": "1.6s" } as CSSProperties} />
      </svg>
      {SPECIES.map((kind, i) => (
        <button
          key={kind}
          type="button"
          className="flower-pick"
          aria-label={`${LOOKS[kind].name}, the ${LOOKS[kind].time}'s flower`}
          aria-pressed={i === at}
          style={{ "--n": i, "--petal": LOOKS[kind].paint[1], "--spin": `${360 / LOOKS[kind].petals[0][0]}deg` } as CSSProperties}
          onClick={() => {
            picked = true;
            show(i);
            setFall((f) => ({ of: i, n: f.n + 1 }));
          }}
        >
          <span className="flower-sway">
            <Bloom kind={kind} />
          </span>
          {fall.of === i ? (
            <span key={fall.n} className="flower-fall" aria-hidden>
              {Array.from({ length: 9 }, (_, k) => (
                <i key={k} style={{ "--a": `${k * 40 + 12}deg`, "--late": `${(k % 3) * 0.05}s`, "--down": `${1 + (k % 4) * 0.7}rem` } as CSSProperties} />
              ))}
            </span>
          ) : null}
          <span className="flower-tip" aria-hidden>
            {LOOKS[kind].name}
            <small>{LOOKS[kind].time}</small>
          </span>
        </button>
      ))}
    </div>
  );
}
