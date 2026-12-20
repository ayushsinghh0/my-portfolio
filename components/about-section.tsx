"use client";

import { useRef } from "react";
import { achievements, skillGroups } from "@/data/portfolio";
import { useReveal } from "@/components/ui/use-reveal";
import { Heading, Mark, Ring, Scribble } from "@/components/ui/jt-type";

/*
  The words under the About cards, set the quiet way: small light text, a few words in full ink, headings with
  one word muted and one written by hand, and lists as rows on hairlines. Each block rises softly into place
  the first time it scrolls in; a single hand-drawn stroke draws itself under the one figure worth underlining.
  Nothing is hidden until the script has run, so the words are always there to read.
*/

const specs = [
  { label: "Location", value: "Noida, Uttar Pradesh, India" },
  { label: "Education", value: "B.Tech Computer Science, JIIT Noida · 2022–2026" },
  { label: "Core focus", value: "Backend engineering, microservices, system design" },
];

export function AboutSection() {
  const ref = useRef<HTMLElement | null>(null);

  useReveal(ref);

  return (
    <section id="about" ref={ref} className="about-text jt-sheet mx-auto w-full max-w-[48rem]">
      <Heading as="h2" muted="A little" hand="about me" />
      <div className="jt-body about-copy">
        <p className="jt-reveal">
          I&apos;m Ayush, a software engineer in <b>Noida, India</b>. I build <Ring><b>backend systems</b></Ring> that stay fast under
          load, and I care about the small details that make them dependable.
        </p>
        <p className="jt-reveal">
          I enjoy designing <Mark><b>distributed architectures</b></Mark>, tuning APIs until they are quick, and shipping features
          that make real workflows simpler.
        </p>
        <p className="jt-reveal">
          On <b>WorkWizard</b> I reworked the queries behind the API, and its responses came back{" "}
          <span className="whitespace-nowrap">
            <Scribble>about 35% faster</Scribble>.
          </span>
        </p>
      </div>

      <Heading muted="The" hand="specs" />
      <ul className="jt-rows">
        {specs.map((spec) => (
          <li key={spec.label} className="jt-reveal">
            <span className="jt-row-label">{spec.label}</span>
            <span className="jt-row-value">{spec.value}</span>
          </li>
        ))}
      </ul>

      <Heading muted="Tech I" hand="work with" />
      <ul className="jt-rows jt-rows-stack">
        {skillGroups.map((group) => (
          <li key={group.title} className="jt-reveal">
            <span className="jt-row-label">{group.title}</span>
            <span className="jt-row-value">{group.skills.join(" · ")}</span>
          </li>
        ))}
      </ul>

      <Heading muted="Proud" hand="moments" />
      <ul className="jt-rows jt-rows-wins">
        {achievements.map((item, index) => (
          <li key={item} className="jt-reveal">
            <span className="jt-row-num">{String(index + 1).padStart(2, "0")}</span>
            <span className="jt-row-value">{item}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
