"use client";

import { useEffect, useId, type CSSProperties } from "react";
import { useTheme } from "next-themes";

/*
  The site's mark: 永 (ei), "eternal", brushed in its five strokes, with a small red seal that carries ア, the
  first sound of Ayush. Ayush means long life; 永 is also the character every calligrapher learns first, as its
  five strokes hold all eight basic brush movements. Light ink on a black tile in the dark theme, black ink on
  paper in the light one (colours from the stylesheet, .bm-*). With `draw` the strokes are brushed in, in
  their real order, and the seal is stamped last. The browser tab's icon is the same drawing (public/brand), in
  the page's theme. The outlines are made by a script: each stroke is a centre line with a brush width along it.
*/

type Stroke = { d: string; line: string; w: number; at: number; t: number };

/** d: the stroke's filled outline; line: its centre line, for the draw-in; w: how wide the draw-in brush is;
 *  at and t: when it starts and how long it takes, in seconds */
export const STROKES: Stroke[] = [
  {
    d: "M44.1 15l.4 .4l.2 .5l.6 2l1 1.5l.9 3l1.6 3l1.1 .9l1.3 .4l1.4-.1l1.2-.7l.9-1.1l.4-1.3l-.2-1.3l-.7-2.8l-.6-1l-.7-.9l-1-1.1l-3-2.3l-.6-.2l-2.5-.2l-1.5-.3l-.3 .2l-.4 .6l.1 .3z",
    line: "M44.5 14.3C47.6 16 50.2 18.7 51.6 23.2",
    w: 12,
    at: 0.1,
    t: 0.14,
  },
  {
    d: "M32.9 37.4l2.6-.9l12.7-2.1l2.8 0l.8-.3l.6-.6l.3-.7l0-.8l-.2-.8l-.6-.5l-.7-.4l-.8 0l-2.7 .7l-12.7 1.8l-2.8 0l-.9 .3l-.6 .6l-.4 .8l0 .9l.3 .9l.6 .6l.8 .4zM46.9 33.1l.3 .5l.3 1.9l.3 .6l3.2 2.9l1.2 .4l1.2-.1l1.1-.5l.8-.9l.4-1.2l0-1.2l-1.7-3.5l-.6-.7l-1.9-.9l-1.2-1.1l-1-.3l-1 0l-.9 .5l-.7 .7l-.3 1l.1 1zM48.8 34.8l.6 12.9l.1 6l-.4 22.7l-.2 4l.3 1.3l.7 1l1.1 .7l1.3 .2l1.2-.3l1.1-.8l.6-1.1l.2-1.2l-.4-5l-.2-13.2l.1-8.2l.5-13.3l-.1-5.9l-.3-1.2l-.7-1.1l-1.1-.6l-1.3-.2l-1.2 .3l-1 .7l-.7 1.1zM49 80.6l.1 .4l.8-.6l.7-.2l.1 .1l-.1 .2l-.7 .2l-1 .1l-1.2-.3l-2.4-.9l-2.5-1.9l-.3 .4l1.8 1.8l4.3 4.7l1.4 .9l1.4 .2l1.5-.4l1.2-1l.9-1.3l.4-1.3l.1-1.7l-.4-1.2l-.8-1l-1.1-.6l-1.2-.2l-1.3 .4l-1 .8l-.6 1.1z",
    line: "M32.6 35.1L50.7 32.3Q52.6 33 52.2 36.4C52.7 50.2 51.6 67.4 52.2 80.3Q52.6 84.3 42.6 77.9",
    w: 12,
    at: 0.29,
    t: 0.36,
  },
  {
    d: "M22.5 51.1l2.6-.7l12-1.2l2.6 0l.8-.2l.5-.5l.4-.7l.1-.7l-.2-.8l-.5-.6l-.7-.3l-.8-.1l-2.5 .6l-12.1 1.1l-2.6-.1l-.8 .2l-.6 .5l-.4 .8l-.1 .8l.2 .8l.6 .7l.7 .4zM36.2 48.1l.7 2.5l2.7 2.5l1.1 .3l1.1 0l1-.5l.8-.9l.4-1.1l-.1-1.1l-1.4-2.9l-.5-.6l-1.6-.7l-1-1l-.9-.3l-1 0l-.8 .5l-.6 .7l-.3 .8l0 1zM37.7 48.6l-1.1 3l-1.5 3l-3.1 5l-2 2.7l-2.4 2.5l-2.8 2.4l-3.6 3.5l-2.6 2.1l-1.9 1.1l.2 .4l8.1-3.4l2.8-1.4l6.6-5.4l2-1.9l1.7-1.9l1.9-2.8l2-3.5l1.4-3.6l.1-1.2l-.3-1.1l-.7-.9l-1.1-.6l-1.1-.1l-1.1 .3l-1 .8z",
    line: "M22.3 49L39.5 47.3Q41.2 48 40.5 50.5C37.8 58.3 30.4 67.2 16.8 74.1",
    w: 11,
    at: 0.7,
    t: 0.3,
  },
  {
    d: "M69.3 38l-1.3 2.1l-4 5.6l-6.1 6.1l-2.4 1.6l.4 .8l5.5-2.2l2.1-1l6-4.2l1.3-1.1l1.2-1.2l2.5-3.1l.4-1.1l0-1.2l-.5-1.1l-.9-.9l-1.1-.4l-1.2 0l-1.1 .5z",
    line: "M71.9 39.7C68.1 45.6 62.7 50.2 55.7 53.8",
    w: 11,
    at: 1.05,
    t: 0.14,
  },
  {
    d: "M54 51.9l1.3 1.9l2.7 5.1l2.4 3.5l4.5 7.5l1.6 2.1l5.2 6l1.9 1.8l1.5 .8l1.7 .1l1.6-.5l1.4-1.1l.7-1.5l.2-1.8l-.5-1.6l-1.1-1.3l-5.1-3.6l-3.5-3.3l-5.8-4.9l-9.6-10.4l-.3-.1l-.6 .2l-.3 .5zM72.6 79.2l1.5 .9l3.2 1.4l1.3 .3l1.8-.1l3.7-.9l1.5-.1l0-.3l-1.1-.4l-1.2-1l-2.1-3.1l-1.2-1.1l-1.7-2.2l-1.5-.9l-1.7-.2l-1.6 .5l-1.4 1.1l-.8 1.4l-.2 1.7l.4 1.7z",
    line: "M54.7 51.4C60.7 59.7 67.9 69.6 76.3 76.3Q80.3 80 85.6 80.6",
    w: 13,
    at: 1.24,
    t: 0.26,
  },
];

const SEAL = { x: 13.5, y: 13.5, size: 13.2, r: 2, cut: "M16.9 17.5H23.5Q23.9 17.7 23.5 18.3L21.9 20.4M20.4 19.3Q20.5 23.3 17.2 24.6" };

export function BrandMark({ className = "", draw = false }: { className?: string; draw?: boolean }) {
  const id = "bm" + useId().replace(/[^a-zA-Z0-9]/g, "");
  return (
    <svg className={`brand-mark ${className}`} viewBox="0 0 100 100" aria-hidden data-draw={draw ? "" : undefined}>
      <rect className="bm-tile" x="1.5" y="1.5" width="97" height="97" rx="24" />
      {draw ? (
        <defs>
          {STROKES.map((stroke, i) => (
            <mask key={i} id={`${id}-${i}`} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
              <path
                className="bm-draw"
                d={stroke.line}
                pathLength={1}
                strokeWidth={stroke.w}
                style={{ "--at": `${stroke.at}s`, "--t": `${stroke.t}s` } as CSSProperties}
              />
            </mask>
          ))}
        </defs>
      ) : null}
      {STROKES.map((stroke, i) => (
        <path key={i} className="bm-ink" d={stroke.d} mask={draw ? `url(#${id}-${i})` : undefined} />
      ))}
      <g className="bm-seal" transform="rotate(-4 20.1 20.1)" style={draw ? ({ "--at": "1.52s" } as CSSProperties) : undefined}>
        <rect className="bm-seal-box" x={SEAL.x} y={SEAL.y} width={SEAL.size} height={SEAL.size} rx={SEAL.r} />
        <path className="bm-seal-cut" d={SEAL.cut} />
      </g>
    </svg>
  );
}

/** keeps the browser tab's icon in the site's theme, not the computer's */
export function FaviconSync() {
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    if (resolvedTheme !== "dark" && resolvedTheme !== "light") return;
    const href = `/brand/mark-${resolvedTheme}.svg`;
    // the icon the theme script in the head made (its own, not React's), made here if it is missing
    let icon = document.getElementById("theme-icon") as HTMLLinkElement | null;
    if (!icon) {
      icon = document.createElement("link");
      icon.id = "theme-icon";
      icon.rel = "icon";
      icon.type = "image/svg+xml";
      document.head.appendChild(icon);
    }
    if (icon.getAttribute("href") !== href) icon.setAttribute("href", href);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", resolvedTheme === "dark" ? "#080808" : "#f9f9f9");
  }, [resolvedTheme]);
  return null;
}
