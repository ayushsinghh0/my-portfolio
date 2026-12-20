"use client";

import { useRef } from "react";
import { FiArrowUpRight, FiDownload } from "react-icons/fi";
import { Heading } from "@/components/ui/jt-type";
import { useReveal } from "@/components/ui/use-reveal";

const RESUME_PATH = "/resume/Ayush-Raj-Resume.pdf";

/* The résumé as one quiet tile (a paper with its corner folded, its name, two ways to get it), and on a wide
   screen a preview of the first page below it. */
export function ResumeSection() {
  const ref = useRef<HTMLElement | null>(null);
  useReveal(ref);

  return (
    <section id="resume" ref={ref} className="exp jt-sheet mx-auto w-full max-w-[44rem]">
      <Heading as="h2" muted="The" hand="résumé" />
      <div className="cv-tile jt-reveal">
        <svg className="cv-doc" viewBox="0 0 34 40" aria-hidden>
          <path className="cv-doc-sheet" d="M4 .75h18.5L33.25 11.5V36A3.25 3.25 0 0 1 30 39.25H4A3.25 3.25 0 0 1 .75 36V4A3.25 3.25 0 0 1 4 .75Z" />
          <path className="cv-doc-fold" d="M22.5.75V8.5a3 3 0 0 0 3 3h7.75" />
          <path className="cv-doc-line" d="M7 19h14M7 24h20M7 29h11" />
        </svg>
        <span className="cv-text">
          <b>Ayush Raj, résumé</b>
          <small>One page · PDF · 2026</small>
        </span>
        <span className="cv-actions">
          <a href={RESUME_PATH} download="Ayush-Raj-Resume.pdf" className="cv-btn">
            <FiDownload aria-hidden />
            Download
          </a>
          <a href={RESUME_PATH} target="_blank" rel="noopener noreferrer" className="cv-link">
            Open
            <FiArrowUpRight aria-hidden />
          </a>
        </span>
      </div>

      <div className="cv-preview jt-reveal">
        <iframe title="Ayush Raj résumé" src={`${RESUME_PATH}#toolbar=0&navpanes=0&scrollbar=1`} loading="lazy" />
      </div>
    </section>
  );
}
