"use client";

import { useEffect, useState } from "react";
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

// The map as it first shows (the default zoom around the pin) is kept in public/map, so the picture does not
// wait on another server. Zooming fetches from OpenStreetMap as before, and so does any tile not kept here.
const KEPT_ZOOM = 11;
const KEPT = new Set(["1463-853", "1463-854", "1463-855", "1464-853", "1464-854", "1464-855", "1465-853", "1465-854", "1465-855"]);
const tileSrc = (zoom: number, x: number, y: number) =>
  zoom === KEPT_ZOOM && KEPT.has(`${x}-${y}`) ? `/map/${zoom}/${x}-${y}.webp` : `https://tile.openstreetmap.org/${zoom}/${x}/${y}.png`;

export function CityMap({ className = "" }: { className?: string }) {
  const [zoom, setZoom] = useState(11);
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
    for (let dx = -1; dx <= 1; dx++) {
      tiles.push({ x: tx + dx, y: ty + dy, left: (dx + 1) * TILE, top: (dy + 1) * TILE });
    }
  }

  return (
    <div className={`bento-tile bento-map focus-item tile group/map ${className}`}>
      <div
        key={zoom}
        className="bento-map-tiles"
        style={{ left: `calc(50% - ${(x - (tx - 1) * TILE).toFixed(1)}px)`, top: `calc(46% - ${(y - (ty - 1) * TILE).toFixed(1)}px)` }}
      >
        {tiles.map((tile) => (
          // Plain <img>: these are small map tiles, already sized and compressed.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={`${tile.x}-${tile.y}`}
            src={tileSrc(zoom, tile.x, tile.y)}
            alt=""
            width={TILE}
            height={TILE}
            // The row through the pin is the largest thing on a phone's first screen, so it comes with the first
            // paint. The card is short and clips the rows above and below, mostly away: lazy, they load only
            // when the card is tall enough to show them. Tiles from the map server wait too, all but the pin's.
            loading={(zoom === KEPT_ZOOM && tile.top === TILE) || (tile.left === TILE && tile.top === TILE) ? "eager" : "lazy"}
            fetchPriority={zoom === KEPT_ZOOM && tile.top === TILE ? "high" : "auto"}
            decoding={zoom === KEPT_ZOOM ? "sync" : "async"}
            draggable={false}
            style={{ left: tile.left, top: tile.top }}
          />
        ))}
      </div>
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
        <p className="bento-map-credit">© OpenStreetMap contributors</p>
      </div>
    </div>
  );
}

const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function ContributionGraph({ data, className = "" }: { data: Contributions; className?: string }) {
  const [active, setActive] = useState<{ count: number; date: string } | null>(null);
  const monthLabels = data.weeks.map((week, i) => {
    const month = new Date(`${week[0].date}T00:00:00Z`).getUTCMonth();
    const prev = i > 0 ? new Date(`${data.weeks[i - 1][0].date}T00:00:00Z`).getUTCMonth() : -1;
    return month !== prev && week.length === 7 ? MONTHS[month] : "";
  });

  const pick = (event: React.MouseEvent<HTMLElement>) => {
    const day = (event.target as HTMLElement).closest<HTMLElement>("[data-date]");
    if (day) setActive({ count: Number(day.dataset.count), date: day.dataset.date ?? "" });
  };

  return (
    <a
      href={`https://github.com/${profile.githubUser}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${data.total} GitHub contributions in the past year. Open GitHub profile`}
      className={`bento-tile bento-graph focus-item tile ${className}`}
      onMouseOver={pick}
      onMouseLeave={() => setActive(null)}
    >
      <div className="bento-graph-scroll">
        <div className="bento-graph-grid" aria-hidden>
          {data.weeks.map((week, i) => (
            <div key={week[0].date} className="bento-graph-week" style={i === 0 ? { justifyContent: "flex-end" } : undefined}>
              <span className="bento-graph-month">{monthLabels[i]}</span>
              {week.map((day) => (
                <span key={day.date} className="bento-graph-day" data-level={day.level} data-count={day.count} data-date={day.date} />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="bento-graph-foot">
        <span className="bento-graph-read">
          <FaGithub aria-hidden />
          {active ? (
            <>
              <strong>{active.count}</strong> contribution{active.count === 1 ? "" : "s"} on{" "}
              {dayFormat.format(new Date(`${active.date}T00:00:00Z`))}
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
          {[0, 1, 2, 3, 4].map((level) => (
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
