"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FaGithub } from "react-icons/fa";
import { FiArrowUpRight, FiCode, FiMinus, FiPlus } from "react-icons/fi";
import { SiLeetcode } from "react-icons/si";
import { profile } from "@/data/portfolio";
import { TileFan, type FanCard } from "@/components/tile-fan";
import type { Contributions } from "@/lib/github";

const TILE = 256;
const MIN_ZOOM = 9;
const MAX_ZOOM = 13;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function project(lat: number, lon: number, zoom: number) {
  const n = TILE * 2 ** zoom;
  const rad = (lat * Math.PI) / 180;
  return {
    x: ((lon + 180) / 360) * n,
    y: ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n,
  };
}

// The map as it first shows (this zoom, round the pin) is kept in public/map as one picture for each shape the card
// takes, cut to just what can be seen of it, with the pin at 50% 46%. A dense screen gets the next zoom at half its
// size: the same ground, twice as sharp. The map's own "Noida" is painted out, as the pin carries the name. Zooming fetches tiles from OpenStreetMap.
const KEPT_ZOOM = 11;
const near = (shape: string) => `/map/noida-${shape}.webp 1x, /map/noida-${shape}@2x.webp 2x`;

export function CityMap({ className = "" }: { className?: string }) {
  const [zoom, setZoom] = useState(KEPT_ZOOM);
  const [time, setTime] = useState("");

  useEffect(() => {
    const tick = () =>
      setTime(
        new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: profile.timeZone }).format(
          new Date(),
        ),
      );
    tick();
    const id = window.setInterval(tick, 15_000);
    return () => window.clearInterval(id);
  }, []);

  const { x, y } = project(profile.lat, profile.lon, zoom);
  const tx = Math.floor(x / TILE);
  const ty = Math.floor(y / TILE);
  const tiles = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      tiles.push({ x: tx + dx, y: ty + dy, left: (dx + 2) * TILE, top: (dy + 1) * TILE });
    }
  }

  return (
    <div className={`bento-tile bento-map focus-item tile group/map ${className}`}>
      {zoom === KEPT_ZOOM ? (
        // the largest thing on a phone's first screen, so it comes with the first paint
        <picture className="bento-map-tiles bento-map-near">
          <source media="(max-width: 479.98px)" srcSet={near("s")} />
          <source media="(max-width: 1023.98px)" srcSet={near("w")} />
          <img src="/map/noida-l.webp" srcSet={near("l")} alt="" loading="eager" fetchPriority="high" decoding="sync" draggable={false} />
        </picture>
      ) : (
        <div
          key={zoom}
          className="bento-map-tiles"
          style={{ left: `calc(50% - ${(x - (tx - 2) * TILE).toFixed(1)}px)`, top: `calc(46% - ${(y - (ty - 1) * TILE).toFixed(1)}px)` }}
        >
          {tiles.map((tile) => (
            // Plain <img>: these are small map tiles, already sized and compressed.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={`${tile.x}-${tile.y}`}
              src={`https://tile.openstreetmap.org/${zoom}/${tile.x}/${tile.y}.png`}
              alt=""
              width={TILE}
              height={TILE}
              // the card shows few of them: lazy, the rest are never fetched
              loading={tile.x === tx && tile.y === ty ? "eager" : "lazy"}
              decoding="async"
              draggable={false}
              style={{ left: tile.left, top: tile.top }}
            />
          ))}
        </div>
      )}
      <div className="bento-map-shade" />

      <div className="bento-map-pin" aria-hidden>
        <span />
      </div>
      <p className="bento-map-city">{profile.city}</p>

      <div className="bento-map-foot">
        <p className="bento-map-time group-hover/map:opacity-0 group-focus-within/map:opacity-0" suppressHydrationWarning>
          {time || "--:--"}
        </p>
        <div className="bento-map-zoom">
          <button type="button" aria-label="Zoom out" disabled={zoom <= MIN_ZOOM} onClick={() => setZoom((z) => Math.max(MIN_ZOOM, z - 1))}>
            <FiMinus aria-hidden />
          </button>
          <button type="button" aria-label="Zoom in" disabled={zoom >= MAX_ZOOM} onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z + 1))}>
            <FiPlus aria-hidden />
          </button>
        </div>
        <p className="bento-map-credit">
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
            © OpenStreetMap contributors
          </a>
        </p>
      </div>
    </div>
  );
}

const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const DAY = 86_400_000;
const LEVELS = [0, 1, 2, 3, 4];

/*
  A year of days, drawn as one path for each of the five shades: a box for every day would be a third of all the
  elements on the page. Twice, as the days are dots on a phone and rounded squares wherever there is more room
  (the stylesheet shows one of the two). Both are sized by the card; UNIT is one day and the gap after it.
*/
const UNIT = 20;
const SQUARE = 16.5;
const ROUND = 3.6;
const SIDE = SQUARE - ROUND * 2;
const DOT = 0.65;

export function ContributionGraph({ data, className = "" }: { data: Contributions; className?: string }) {
  const [active, setActive] = useState<number | null>(null);
  const { cols, months, dots, squares } = useMemo(() => {
    const cols = Math.ceil((data.lead + data.levels.length) / 7);
    const start = Date.parse(`${data.first}T00:00:00Z`);
    const monthOf = (day: number) => new Date(start + Math.max(0, day) * DAY).getUTCMonth();
    // a month is named over the first whole week that begins in it
    const months: { at: number; name: string }[] = [];
    for (let at = 0; at < cols; at++) {
      const from = at * 7 - data.lead;
      const whole = from >= 0 && from + 7 <= data.levels.length;
      if (whole && (at === 0 || monthOf(from) !== monthOf(from - 7))) months.push({ at, name: MONTHS[monthOf(from)] });
    }
    const dots = LEVELS.map(() => "");
    const squares = LEVELS.map(() => "");
    for (let day = 0; day < data.levels.length; day++) {
      const level = Number(data.levels[day]);
      const col = Math.floor((data.lead + day) / 7);
      const row = (data.lead + day) % 7;
      dots[level] += `M${col} ${row}h0`;
      squares[level] += `M${col * UNIT} ${row * UNIT}h${SIDE.toFixed(1)}v${SIDE.toFixed(1)}h-${SIDE.toFixed(1)}z`;
    }
    return { cols, months, dots, squares };
  }, [data]);

  const box = useRef<{ at: number; rect: DOMRect } | null>(null);
  const pick = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.pointerType !== "mouse") return;
    // measured now and then, not for every move: the card rises a little as it is touched
    if (!box.current || event.timeStamp - box.current.at > 250) box.current = { at: event.timeStamp, rect: event.currentTarget.getBoundingClientRect() };
    const { rect } = box.current;
    const col = Math.floor(((event.clientX - rect.left) / rect.width) * cols);
    const row = Math.floor(((event.clientY - rect.top) / rect.height) * 7);
    const day = col * 7 + row - data.lead;
    if (row >= 0 && row < 7 && day >= 0 && day < data.counts.length) setActive(day);
  };
  const cell = active === null ? null : { col: Math.floor((data.lead + active) / 7), row: (data.lead + active) % 7 };

  return (
    <a
      href={`https://github.com/${profile.githubUser}`}
      target="_blank"
      rel="noopener noreferrer"
      className={`bento-tile bento-graph focus-item tile ${className}`}
      onPointerLeave={() => setActive(null)}
    >
      <div className="bento-graph-scroll">
        <div className="bento-graph-grid" aria-hidden>
          <div className="bento-graph-months">
            {months.map((month) => (
              <span key={month.at} className="bento-graph-month" data-first={month.at === 0 || undefined} style={{ left: `min(${((month.at / cols) * 100).toFixed(2)}%, 100% - 2em)` }}>
                {month.name}
              </span>
            ))}
          </div>
          <svg className="bento-graph-dots" viewBox={`0 0 ${cols - 1 + DOT} ${6 + DOT}`} strokeWidth={DOT} strokeLinecap="round">
            <g transform={`translate(${DOT / 2} ${DOT / 2})`}>
              {dots.map((d, level) => (d ? <path key={level} data-level={level} d={d} /> : null))}
            </g>
          </svg>
          <svg
            className="bento-graph-squares"
            viewBox={`0 0 ${cols * UNIT - UNIT + SQUARE} ${6 * UNIT + SQUARE}`}
            strokeWidth={ROUND * 2}
            strokeLinejoin="round"
            onPointerMove={pick}
          >
            <g transform={`translate(${ROUND} ${ROUND})`}>
              {squares.map((d, level) => (d ? <path key={level} data-level={level} d={d} /> : null))}
            </g>
            {cell && active !== null ? (
              <rect
                key={active}
                className="bento-graph-at"
                data-level={data.levels[active]}
                x={cell.col * UNIT}
                y={cell.row * UNIT}
                width={SQUARE}
                height={SQUARE}
                rx={ROUND}
              />
            ) : null}
          </svg>
        </div>
      </div>
      <div className="bento-graph-foot">
        <span className="bento-graph-read">
          <FaGithub aria-hidden />
          {active !== null ? (
            <>
              <strong>{data.counts[active]}</strong> contribution{data.counts[active] === 1 ? "" : "s"} on{" "}
              {dayFormat.format(Date.parse(`${data.first}T00:00:00Z`) + active * DAY)}
            </>
          ) : (
            <>
              <strong>{data.total.toLocaleString("en-US")}</strong> contributions in the past year
            </>
          )}
        </span>
        <span className="bento-graph-open">
          Open GitHub <FiArrowUpRight aria-hidden />
        </span>
        <span className="bento-graph-legend" aria-hidden>
          Less
          {LEVELS.map((level) => (
            <span key={level} className="bento-graph-day" data-level={level} />
          ))}
          More
        </span>
      </div>
    </a>
  );
}

export function LeetCodeTile({ className = "" }: { className?: string }) {
  return (
    <a href={profile.leetcodeUrl} target="_blank" rel="noopener noreferrer" className={`bento-tile bento-stat focus-item tile ${className}`}>
      <span className="bento-stat-top">
        <span className="bento-stat-value">
          400<span>+</span>
        </span>
        <span className="bento-stat-label">LeetCode solved</span>
      </span>
      <span className="bento-stat-more">
        <span>C++</span>
        <span>DSA</span>
        <span>95th %ile JEE</span>
      </span>
      <SiLeetcode className="bento-stat-mark" aria-hidden />
    </a>
  );
}

const leetFan: FanCard[] = [
  {
    title: "LeetCode",
    note: `@${profile.leetcodeUrl.split("/").filter(Boolean).pop()}`,
    icon: SiLeetcode,
    iconColor: "#ffa116",
    surface: "linear-gradient(150deg, #303034 0%, #151517 100%)",
  },
  { title: "solved", note: "and counting", big: "400+", surface: "linear-gradient(150deg, #ffb53d 0%, #dc7600 100%)" },
  { title: "C++", note: "data structures", icon: FiCode, surface: "linear-gradient(150deg, #6366f1 0%, #3730a3 100%)" },
];

export function HomeBento({ contributions }: { contributions: Contributions | null }) {
  return (
    <>
      <CityMap className="hg-map" />
      <LeetCodeTile className="hg-leet" />
      <div className="fan-slot fan-slot-leet">
        <TileFan cards={leetFan} className="fan-leet" />
      </div>
      {contributions ? <ContributionGraph data={contributions} className="hg-graph" /> : null}
    </>
  );
}
