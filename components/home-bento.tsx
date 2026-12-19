"use client";

import { useEffect, useState } from "react";
import { FiArrowUpRight, FiMinus, FiPlus } from "react-icons/fi";
import { SiLeetcode } from "react-icons/si";
import { profile } from "@/data/portfolio";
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

function CityMap() {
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
    <div className="bento-tile bento-map focus-item group/map">
      <div
        key={zoom}
        className="bento-map-tiles"
        style={{ left: `calc(50% - ${(x - (tx - 1) * TILE).toFixed(1)}px)`, top: `calc(46% - ${(y - (ty - 1) * TILE).toFixed(1)}px)` }}
      >
        {tiles.map((tile) => (
          // Plain <img>: these are third-party map tiles, not assets to optimise.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={`${tile.x}-${tile.y}`}
            src={`https://tile.openstreetmap.org/${zoom}/${tile.x}/${tile.y}.png`}
            alt=""
            width={TILE}
            height={TILE}
            loading="lazy"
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

function ContributionGraph({ data }: { data: Contributions }) {
  const monthLabels = data.weeks.map((week, i) => {
    const month = new Date(`${week[0].date}T00:00:00Z`).getUTCMonth();
    const prev = i > 0 ? new Date(`${data.weeks[i - 1][0].date}T00:00:00Z`).getUTCMonth() : -1;
    return month !== prev && week.length === 7 ? MONTHS[month] : "";
  });
  return (
    <div className="bento-tile bento-graph focus-item">
      <div className="bento-graph-scroll">
        <div className="bento-graph-grid" role="img" aria-label={`${data.total} GitHub contributions in the past year`}>
          {data.weeks.map((week, i) => {
            const label = monthLabels[i];
            return (
              <div key={week[0].date} className="bento-graph-week" style={i === 0 ? { justifyContent: "flex-end" } : undefined}>
                <span className="bento-graph-month">{label}</span>
                {week.map((day) => (
                  <span
                    key={day.date}
                    className="bento-graph-day"
                    data-level={day.level}
                    title={`${day.count} contribution${day.count === 1 ? "" : "s"} on ${day.date}`}
                  />
                ))}
              </div>
            );
          })}
        </div>
      </div>
      <div className="bento-graph-foot">
        <a href={`https://github.com/${profile.githubUser}`} target="_blank" rel="noopener noreferrer">
          <strong>{data.total.toLocaleString("en-US")}</strong> contributions in the past year
        </a>
        <span className="bento-graph-legend" aria-hidden>
          Less
          {[0, 1, 2, 3, 4].map((level) => (
            <span key={level} className="bento-graph-day" data-level={level} />
          ))}
          More
        </span>
      </div>
    </div>
  );
}

export function HomeBento({ contributions }: { contributions: Contributions | null }) {
  return (
    <div className="bento focus-group">
      <CityMap />

      <a href={profile.leetcodeUrl} target="_blank" rel="noopener noreferrer" className="bento-tile bento-stat focus-item">
        <span className="bento-stat-value">
          400<span>+</span>
        </span>
        <span className="bento-stat-label">LeetCode solved</span>
        <span className="bento-stat-more">
          <span>C++</span>
          <span>DSA</span>
          <span>95th %ile JEE</span>
        </span>
        <SiLeetcode className="bento-stat-mark" aria-hidden />
      </a>

      <a href={profile.resumePath} target="_blank" rel="noopener noreferrer" className="bento-tile bento-resume focus-item">
        <span className="bento-resume-title">
          Résumé <FiArrowUpRight aria-hidden />
        </span>
        <span className="bento-resume-sub">B.Tech CSE · JIIT · 2026</span>
      </a>

      {contributions ? <ContributionGraph data={contributions} /> : null}
    </div>
  );
}
