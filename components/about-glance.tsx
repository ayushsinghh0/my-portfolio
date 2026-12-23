"use client";

import { CityMap, ContributionGraph } from "@/components/home-bento";
import { ProfileLinks } from "@/components/home-intro";
import type { Contributions } from "@/lib/github";

const stats = [
  { value: "400", mark: "+", label: "LeetCode problems solved, mostly in C++", tint: "#ffa116", ink: "#b45309" },
  { value: "95", mark: "th", label: "percentile in JEE Mains, among 1M+ candidates", tint: "#a78bfa", ink: "#7c3aed" },
  { value: "35", mark: "%", label: "faster API responses on WorkWizard", tint: "#34d399", ink: "#047857" },
  { value: "2026", mark: "", label: "B.Tech Computer Science, JIIT Noida", tint: "#38bdf8", ink: "#0369a1" },
];

function track(event: React.PointerEvent<HTMLElement>) {
  const tile = (event.target as HTMLElement).closest<HTMLElement>(".tile");
  if (!tile) return;
  const rect = tile.getBoundingClientRect();
  tile.style.setProperty("--mx", `${event.clientX - rect.left}px`);
  tile.style.setProperty("--my", `${event.clientY - rect.top}px`);
}

/** Links, numbers, map and GitHub activity at the top of the About page. */
export function AboutGlance({ contributions }: { contributions: Contributions | null }) {
  return (
    <section className="mx-auto w-full max-w-[48rem] pt-8 md:pt-10">
      <ProfileLinks />
      <div className="about-grid focus-group" onPointerMove={track}>
        {stats.map((stat, i) => (
          <div
            key={stat.label}
            className="bento-tile about-stat focus-item tile"
            style={{ "--tint": stat.tint, "--ink": stat.ink, "--i": i } as React.CSSProperties}
          >
            <b>
              {stat.value}
              <i>{stat.mark}</i>
            </b>
            <span>{stat.label}</span>
          </div>
        ))}
        <CityMap />
        {contributions ? <ContributionGraph data={contributions} /> : null}
      </div>
    </section>
  );
}
