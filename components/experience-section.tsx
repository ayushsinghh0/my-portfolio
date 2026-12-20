"use client";

import { useRef } from "react";
import { FiActivity, FiCpu, FiGitBranch, FiLayers } from "react-icons/fi";
import { Heading } from "@/components/ui/jt-type";
import { useReveal } from "@/components/ui/use-reveal";

/*
  Experience, set like the About words: a heading with one handwritten word, a short light lead, a quiet
  status pill, then the ways I work as rows on hairlines (a small icon tile, a name, a line about it). With a
  mouse, the row pointed at lifts onto a soft card and the others dim. In the light theme the whole sheet sits
  on a pale plate so it reads over the hill.
*/

const ways = [
  {
    icon: FiCpu,
    title: "Systems first",
    detail: "Event-driven microservices with Kafka, clear auth boundaries, and API speed I can measure.",
    tag: "Kafka · Auth",
  },
  {
    icon: FiLayers,
    title: "End-to-end shipping",
    detail: "Features carried from the architecture to the last pixel, with sturdy APIs and a real deployment.",
    tag: "Full stack",
  },
  {
    icon: FiGitBranch,
    title: "Engineering discipline",
    detail: "Typed contracts, tidy Git history and modular services, so the code stays easy to grow.",
    tag: "TypeScript",
  },
  {
    icon: FiActivity,
    title: "Realtime problem solving",
    detail: "Low-latency collaboration over WebSockets, with conflict-aware edits that keep the feel fluid.",
    tag: "WebSockets",
  },
];

export function ExperienceSection() {
  const ref = useRef<HTMLElement | null>(null);
  useReveal(ref);

  return (
    <section id="experience" ref={ref} className="exp jt-sheet mx-auto w-full max-w-[44rem]">
      <Heading as="h2" muted="Experience," hand="so far" />
      <div className="jt-body">
        <p className="jt-reveal">
          No formal industry role <b>yet</b>, but real work in real project settings. As a fresher I build systems
          that feel <b>production-ready</b>, measurable and useful.
        </p>
      </div>
      <p className="exp-status jt-reveal">
        <span className="exp-dot" aria-hidden />
        Open to a first full-time role
      </p>

      <Heading muted="How I" hand="work" />
      <ul className="exp-ways">
        {ways.map((way) => (
          <li key={way.title} className="exp-way jt-reveal">
            <span className="exp-way-ico" aria-hidden>
              <way.icon />
            </span>
            <span className="exp-way-text">
              <b>{way.title}</b>
              <span>{way.detail}</span>
            </span>
            <span className="exp-way-tag">{way.tag}</span>
          </li>
        ))}
      </ul>

      <Heading muted="Where I'm" hand="headed" />
      <p className="jt-body jt-reveal">
        Turning project depth into a first <b>high-impact role</b>, with engineering quality above what is expected
        of a fresher.
      </p>
    </section>
  );
}
