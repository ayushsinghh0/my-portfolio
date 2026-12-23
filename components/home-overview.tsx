"use client";

import { type CSSProperties, type FormEvent, type KeyboardEvent, memo, type RefObject, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HomeBento } from "@/components/home-bento";
import type { Contributions } from "@/lib/github";
import { profile, projects } from "@/data/portfolio";
import { useMounted } from "@/components/ui/use-mounted";
import { SwapText } from "@/components/ui/motion";
import { TileFan, type FanCard } from "@/components/tile-fan";
import { FaLinkedinIn } from "react-icons/fa";
import {
  FiActivity,
  FiArrowRight,
  FiArrowUp,
  FiArrowUpRight,
  FiBriefcase,
  FiCpu,
  FiFileText,
  FiFolder,
  FiLayers,
  FiMail,
  FiMic,
  FiSend,
  FiUser,
} from "react-icons/fi";

// small pictures, not drawings: a drawing with gradients makes the browser prepare a whole second set of tools the
// first time a card fans out (a fifth of a second), and a picture of one uses what is already there
const projectLogos = [
  { alt: "Scraaatch", src: "/projects/ic-scraaatch.webp" },
  { alt: "AnAss", src: "/projects/ic-anass.webp" },
  { alt: "Daily Story", src: "/projects/ic-daily-story.webp" },
  { alt: "Zod & JSON Schema Builder", src: "/projects/ic-zod-json.webp" },
];

// the three featured projects, as small cards that fan out of the Projects tile on hover
const fanSurfaces = [
  "linear-gradient(150deg, #dba312 0%, #a8730a 100%)",
  "linear-gradient(150deg, #7c3aed 0%, #4c1d95 100%)",
  "linear-gradient(150deg, #1a9248 0%, #14532d 100%)",
];
const fanCards = projects.slice(0, 3).map((project, index) => ({
  title: project.cardTitle ?? project.title,
  note: project.tech.slice(0, 2).join(" · "),
  logo: project.logoPath ?? "/projects/ic-workwizard.webp",
  surface: fanSurfaces[index % fanSurfaces.length],
}));

// how I work, as the cards that fan out of the Experience tile
const expFan: FanCard[] = [
  { title: "Systems-first", note: "Kafka · secure auth", icon: FiCpu, surface: "linear-gradient(150deg, #3b82f6 0%, #1e3a8a 100%)" },
  { title: "End to end", note: "architecture to UI", icon: FiLayers, surface: "linear-gradient(150deg, #12b886 0%, #065f46 100%)" },
  { title: "Realtime", note: "WebSockets", icon: FiActivity, surface: "linear-gradient(150deg, #f97362 0%, #9f1d35 100%)" },
];

// the three ways to reach me, as the cards that fan out of the Contact tile
const contactFan: FanCard[] = [
  { title: "LinkedIn", note: "let's connect", icon: FaLinkedinIn, surface: "linear-gradient(150deg, #1d7fd6 0%, #0a4f8f 100%)" },
  { title: "Email", note: "say hello", icon: FiMail, surface: "linear-gradient(150deg, #38bdf8 0%, #0369a1 100%)" },
  { title: "Résumé", note: "PDF", icon: FiFileText, surface: "linear-gradient(150deg, #ffffff 0%, #e4def5 100%)", ink: "dark" },
];

// short ways into a conversation: what the chip says, and what it asks
const gptChips = [
  { label: "Who is Ayush?", ask: "Who is Ayush?" },
  { label: "Experience", ask: "How much experience does he have?" },
  { label: "Languages", ask: "Which languages does he use?" },
  { label: "Strengths", ask: "What are his strengths?" },
  { label: "Contact", ask: "How can I contact him?" },
];

// what the AyushGPT bar suggests while it waits
const gptHints = [
  "Ask AyushGPT anything about me…",
  "Which stack does Ayush work with?",
  "What has he built with Kafka?",
  "How can I reach him?",
];

type Listener = {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type ListenerMaker = new () => Listener;
const listenerMaker = () => {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { SpeechRecognition?: ListenerMaker; webkitSpeechRecognition?: ListenerMaker };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

const contactBubblePattern = [true, false, true, false, true] as const;

const questionPills = [
  "Who is Ayush?",
  "How much experience does he have?",
  "Which languages does he use?",
  "What are his strengths?",
  "How can I contact him?",
];

type ChatMessage = {
  role: "user" | "assistant";
  text: string;
  suggestion?: {
    title: string;
    description: string;
    href: string;
  };
};

const quickAnswers: Record<string, string> = {
  "Who is Ayush?":
    "Ayush Raj is a Backend Engineer and Full Stack Developer from Noida, focused on distributed systems, microservices, and scalable architectures.",
  "How much experience does he have?":
    "Ayush is currently a fresher with strong project-based experience. He has built multiple production-style systems, including WorkWizard, AegisID, and a real-time collaborative drawing app.",
  "Which languages does he use?":
    "Ayush works with JavaScript, TypeScript, C++, SQL, HTML, and CSS. He also uses Node.js and React/Next.js heavily for backend and full stack work.",
  "What are his strengths?":
    "His strengths are backend architecture, microservices design, API performance optimization, event-driven systems with Kafka, and strong DSA/problem-solving.",
  "How can I contact him?":
    "You can reach Ayush at ayushraj4820@gmail.com. Social links for GitHub, LinkedIn, and LeetCode are available in the contact section.",
};

function getAssistantReply(prompt: string) {
  const text = prompt.trim();
  if (!text) {
    return {
      text: "Please type a question about Ayush's profile, projects, skills, or contact details.",
    };
  }

  const exact = quickAnswers[text];
  if (exact) {
    if (text === "Who is Ayush?") {
      return {
        text: `${exact} Would you like to know more about his background, projects, or experience?`,
        suggestion: {
          title: "About Ayush",
          description: "Learn more about Ayush's background, profile, and technical strengths.",
          href: "/about",
        },
      };
    }

    if (text === "How much experience does he have?") {
      return {
        text: `${exact} He focuses on production-style engineering quality and practical delivery.`,
        suggestion: {
          title: "Experience Highlights",
          description: "See his engineering mindset, delivery approach, and execution depth.",
          href: "/experience",
        },
      };
    }

    if (text === "How can I contact him?") {
      return {
        text: exact,
        suggestion: {
          title: "Contact Ayush",
          description: "Open contact page for direct email and professional profile links.",
          href: "/contact",
        },
      };
    }

    return { text: exact };
  }

  const normalized = text.toLowerCase();

  if (normalized.includes("project")) {
    return {
      text: "Highlighted projects include WorkWizard (intelligent job portal), AegisID centralized auth service, and a real-time collaborative drawing app.",
      suggestion: {
        title: "Project Portfolio",
        description: "Open project cards and detailed case studies for all core builds.",
        href: "/projects",
      },
    };
  }

  if (normalized.includes("skill") || normalized.includes("stack") || normalized.includes("tech")) {
    return {
      text: "Ayush's stack includes Node.js, Express.js, Kafka, WebSockets, PostgreSQL, Redis, Docker, React, Next.js, and TypeScript.",
      suggestion: {
        title: "Skills & Tech Stack",
        description: "Review skills grouped by backend, frontend, databases, and core CS.",
        href: "/about",
      },
    };
  }

  if (normalized.includes("education") || normalized.includes("college")) {
    return {
      text: "Ayush is pursuing B.Tech in Computer Science at Jaypee Institute of Information Technology (2022-2026).",
      suggestion: {
        title: "Education & Specs",
        description: "See education details and profile summary in the About section.",
        href: "/about",
      },
    };
  }

  if (normalized.includes("leetcode") || normalized.includes("achievement")) {
    return {
      text: "Achievements: 400+ LeetCode problems solved, and 95th percentile in JEE Mains among 1M+ candidates.",
      suggestion: {
        title: "Achievements",
        description: "Open About page to view key milestones and competitive outcomes.",
        href: "/about",
      },
    };
  }

  if (normalized.includes("contact") || normalized.includes("email")) {
    return {
      text: "Contact: ayushraj4820@gmail.com. You can also use the social links in the contact section.",
      suggestion: {
        title: "Go to Contact",
        description: "Send a direct message or open social profiles from the contact page.",
        href: "/contact",
      },
    };
  }

  return {
    text: "I can help with Ayush's background, projects, skills, education, achievements, and contact details. Try one of the suggested questions above.",
    suggestion: {
      title: "Explore About Section",
      description: "Start with profile summary, core strengths, and technology stack.",
      href: "/about",
    },
  };
}

function trackTile(event: React.PointerEvent<HTMLElement>) {
  // the wash of colour follows a mouse only; a finger scrolling past must not leave it parked in a card
  if (event.pointerType !== "mouse") return;
  const tile = (event.target as HTMLElement).closest<HTMLElement>(".tile");
  if (!tile) return;
  const rect = tile.getBoundingClientRect();
  tile.style.setProperty("--mx", `${event.clientX - rect.left}px`);
  tile.style.setProperty("--my", `${event.clientY - rect.top}px`);
}

/** a home tile with something that pops out of it (a portrait, a fan of small cards) */
function popTile(target: EventTarget | null) {
  const tile = (target as HTMLElement | null)?.closest<HTMLElement>(".tile");
  return tile && tile.querySelector(":scope > .tile-pop, :scope > .tile-fan, :scope > .proj-fan") ? tile : null;
}

const RESTING: CSSProperties = { opacity: 1, transform: "none" };

/* The logos that run along the Projects card and the bubbles in the Contact one never change and mean nothing to a
   reader or a link, so they are plain markup: React would otherwise go through some two hundred elements before the
   page could be touched. */
const LOGO_STRIP = {
  __html: [...projectLogos, ...projectLogos, ...projectLogos, ...projectLogos]
    .map(
      (logo) =>
        `<div class="self-start flex-shrink-0 size-12 scale-95 transition-transform duration-300 ease-in-out sm:size-16 md:size-20"><img src="${logo.src}" alt="" width="112" height="112" loading="lazy" fetchpriority="low" decoding="async" class="-my-1 block size-20 object-contain sm:-my-2 sm:size-28 md:size-[7.5rem]"></div>`,
    )
    .join(""),
};

const BUBBLES = {
  __html: [...contactBubblePattern, ...contactBubblePattern, ...contactBubblePattern, ...contactBubblePattern]
    .map((green, index) => {
      const dots = [0, 1, 2]
        .map((dot) => `<span class="contact-dot size-1.5 rounded-full bg-white" style="animation-delay:${(index * 0.18 + dot * 0.08).toFixed(2)}s"></span>`)
        .join("");
      return `<div class="flex ${green ? "justify-end" : "justify-start"}"><div class="relative max-w-[85%] rounded-2xl p-2 md:max-w-[75%] md:px-3 md:py-2 ${
        green ? "rounded-tr-sm bg-green-600" : "rounded-tl-sm bg-sky-600"
      } text-white"><div class="flex items-center gap-1 md:gap-1.5">${dots}</div></div></div>`;
    })
    .join(""),
};

/** The cards. Kept apart from the bar below them, so typing in it (or its coming up) does not draw them all again. */
const HomeTiles = memo(function HomeTiles({ contributions }: { contributions: Contributions | null }) {
  const router = useRouter();
  const popRef = useRef({ tile: null as HTMLElement | null, x: 0, y: 0, timer: 0, touch: false });

  /* Phone and tablet: a press on a card pops out what a pointer's hover shows on a laptop (the portrait, the
     small fanned cards), and the page opens a moment later, once they have been seen. A finger that moves
     is scrolling, so they go back at once. */
  const dropPop = () => {
    const p = popRef.current;
    window.clearTimeout(p.timer);
    p.tile?.removeAttribute("data-pop");
    p.tile = null;
  };

  function onGridPointerDown(event: React.PointerEvent<HTMLElement>) {
    const p = popRef.current;
    p.touch = event.pointerType !== "mouse";
    if (!p.touch) return;
    dropPop();
    const tile = popTile(event.target);
    if (!tile) return;
    p.tile = tile;
    p.x = event.clientX;
    p.y = event.clientY;
    p.timer = window.setTimeout(() => tile.setAttribute("data-pop", ""), 60);
  }

  function onGridPointerMove(event: React.PointerEvent<HTMLElement>) {
    trackTile(event);
    const p = popRef.current;
    if (p.tile && event.pointerType !== "mouse" && Math.hypot(event.clientX - p.x, event.clientY - p.y) > 10) dropPop();
  }

  function onGridPointerUp() {
    const p = popRef.current;
    if (!p.tile) return;
    window.clearTimeout(p.timer);
    // a press that does not become a tap (a long press) lets the cards settle back on their own
    p.timer = window.setTimeout(dropPop, 1400);
  }

  function onGridClick(event: React.MouseEvent<HTMLElement>) {
    if (!popRef.current.touch || event.defaultPrevented) return;
    const tile = popTile(event.target);
    const link = (event.target as HTMLElement).closest<HTMLAnchorElement>("a[href]");
    if (!tile || !link || link.parentElement !== tile || link.target === "_blank") return;
    event.preventDefault();
    tile.setAttribute("data-pop", "");
    const href = link.getAttribute("href") ?? "/";
    window.setTimeout(() => router.push(href), 430);
  }

  return (
    <div
      className="home-grid focus-group"
      onPointerDown={onGridPointerDown}
      onPointerMove={onGridPointerMove}
      onPointerUp={onGridPointerUp}
      onPointerCancel={dropPop}
      onClick={onGridClick}
    >
      <div
        style={RESTING}
        className="focus-item tile hg-about"
      >
        <Link
          prefetch={false}
          href="/about"
          data-premium
          data-premium-variant="card"
          data-premium-strength="0.07"
          data-premium-zoom="0.04"
          className="cursor-pointer group relative flex h-full flex-col overflow-hidden rounded-xl bg-[var(--background)] [box-shadow:0_0_0_1px_rgba(0,0,0,.03),0_2px_4px_rgba(0,0,0,.05),0_12px_24px_rgba(0,0,0,.05)] transform-gpu md:justify-between dark:bg-[var(--background)] dark:[border:1px_solid_rgba(255,255,255,.1)] dark:[box-shadow:0_-20px_80px_-20px_#ffffff1f_inset]"
        >
          <div className="home-card-layer group absolute inset-0">
            <div className="absolute inset-0 -bottom-6 flex items-end justify-end overflow-hidden pb-4">
              <div className="relative h-20 w-32 sm:h-28 sm:w-48">
                <Image
                  src="/finalincon.png"
                  alt=""
                  fill
                  fetchPriority="low"
                  sizes="(min-width: 1024px) 12rem, 10rem"
                  className="absolute top-0 h-auto w-full object-contain"
                  style={{ clipPath: "inset(0 0 42% 0)" }}
                />
              </div>
            </div>
          </div>

          <div className="px-4 py-2 lg:py-4">
            <div className="pointer-events-none z-10 flex transform-gpu flex-col gap-1 transition-all duration-300 lg:group-hover:-translate-y-2">
              <div className="flex flex-row items-center gap-2 lg:flex-col lg:items-start lg:gap-1">
                <FiUser className="size-5 origin-left transform-gpu text-neutral-700 transition-all duration-300 ease-in-out group-hover:text-[var(--primary)] dark:text-neutral-300 lg:size-9 lg:group-hover:scale-90" />
                <h3
                  aria-level={2}
                  data-premium-text
                  className="font-serif text-base font-semibold text-neutral-700 dark:text-neutral-300 sm:text-lg lg:text-xl"
                >
                  About
                </h3>
                <div className="ml-auto lg:hidden">
                  <span className="inline-flex size-9 items-center justify-center text-[var(--primary)]">
                    <FiArrowRight className="size-6" />
                  </span>
                </div>
              </div>
              <p className="max-w-lg text-[0.78rem] text-neutral-400 sm:text-xs lg:text-sm">A bit about myself.</p>
            </div>
          </div>
          <div className="pointer-events-none absolute inset-0 transform-gpu transition-all duration-300" />
        </Link>
        <span className="tile-pop" aria-hidden>
          <Image src="/finalincon.png" alt="" width={220} height={220} fetchPriority="low" />
        </span>
      </div>

      <div
        style={RESTING}
        className="focus-item tile hg-exp"
      >
        <Link
          prefetch={false}
          href="/experience"
          data-premium
          data-premium-variant="card"
          data-premium-strength="0.07"
          data-premium-zoom="0.04"
          className="cursor-pointer group relative flex h-full flex-col overflow-hidden rounded-xl bg-[var(--background)] [box-shadow:0_0_0_1px_rgba(0,0,0,.03),0_2px_4px_rgba(0,0,0,.05),0_12px_24px_rgba(0,0,0,.05)] transform-gpu md:justify-between dark:bg-[var(--background)] dark:[border:1px_solid_rgba(255,255,255,.1)] dark:[box-shadow:0_-20px_80px_-20px_#ffffff1f_inset]"
        >
          <div className="home-card-layer group absolute inset-0">
            <div className="absolute inset-0 flex items-start justify-end overflow-hidden">
              <div className="relative h-20 w-32 sm:h-24 sm:w-48">
                <Image
                  src="/finalincon.png"
                  alt=""
                  fill
                  fetchPriority="low"
                  sizes="(min-width: 1024px) 12rem, 10rem"
                  className="absolute bottom-4 h-auto w-full rounded-bl-lg object-contain"
                  style={{ clipPath: "inset(55% 0 0 0)" }}
                />
                {/* plain sRGB fades: Tailwind's gradient utilities blend in oklab, a second kind of gradient the
                    browser must prepare its drawing for on a first visit, for no difference you can see here */}
                <div className="pointer-events-none absolute bottom-4 left-0 right-0 h-12 bg-[linear-gradient(to_top,var(--background),transparent)]" />
                <div className="pointer-events-none absolute bottom-4 left-0 top-0 w-12 bg-[linear-gradient(to_right,var(--background),transparent)]" />
              </div>
            </div>
          </div>

          <div className="px-4 py-2 lg:py-4">
            <div className="pointer-events-none z-10 flex transform-gpu flex-col gap-1 transition-all duration-300 lg:group-hover:-translate-y-2">
              <div className="flex flex-row items-center gap-2 lg:flex-col lg:items-start lg:gap-1">
                <FiBriefcase className="size-5 origin-left transform-gpu text-neutral-700 transition-all duration-300 ease-in-out group-hover:text-[var(--primary)] dark:text-neutral-300 lg:size-9 lg:group-hover:scale-90" />
                <h3
                  aria-level={2}
                  data-premium-text
                  className="font-serif text-base font-semibold text-neutral-700 dark:text-neutral-300 sm:text-lg lg:text-xl"
                >
                  Work Experience
                </h3>
                <div className="ml-auto lg:hidden">
                  <span className="inline-flex size-9 items-center justify-center text-[var(--primary)]">
                    <FiArrowRight className="size-6" />
                  </span>
                </div>
              </div>
              <p className="max-w-lg text-[0.78rem] text-neutral-400 sm:text-xs lg:text-sm">
                My career as a Software Engineer.
              </p>
            </div>
          </div>
          <div className="pointer-events-none absolute inset-0 transform-gpu transition-all duration-300" />
        </Link>
        <TileFan cards={expFan} className="fan-exp" />
      </div>

      <div
        style={RESTING}
        className="focus-item tile hg-proj"
      >
        <Link
          prefetch={false}
          href="/projects"
          data-premium
          data-premium-variant="card"
          data-premium-strength="0.07"
          data-premium-zoom="0.04"
          className="cursor-pointer group relative flex h-full flex-col overflow-hidden rounded-xl bg-[var(--background)] [box-shadow:0_0_0_1px_rgba(0,0,0,.03),0_2px_4px_rgba(0,0,0,.05),0_12px_24px_rgba(0,0,0,.05)] transform-gpu md:justify-between dark:bg-[var(--background)] dark:[border:1px_solid_rgba(255,255,255,.1)] dark:[box-shadow:0_-20px_80px_-20px_#ffffff1f_inset]"
        >
          <div className="home-card-layer group absolute inset-0">
            <div className="logo-strip absolute inset-x-0 top-0 flex h-[52%] items-center overflow-hidden sm:h-[56%]">
              <div className="project-strip-track group-hover:[animation-play-state:paused]" dangerouslySetInnerHTML={LOGO_STRIP} />

              <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-[linear-gradient(to_bottom,var(--background),transparent)] md:inset-y-0 md:inset-x-auto md:left-0 md:h-auto md:w-1/4 md:bg-[linear-gradient(to_right,var(--background),transparent)]" />
              <div className="pointer-events-none absolute inset-x-0 -bottom-4 h-16 bg-[linear-gradient(to_top,var(--background),transparent)] md:inset-y-0 md:inset-x-auto md:right-0 md:h-auto md:w-1/4 md:bg-[linear-gradient(to_left,var(--background),transparent)]" />
            </div>
          </div>

          <div className="relative z-10 flex h-full flex-col justify-end px-4 py-2 lg:py-4">
            <div className="pointer-events-none z-10 flex transform-gpu flex-col gap-1 transition-all duration-300 lg:group-hover:-translate-y-2">
              <div className="flex flex-row items-center gap-2 lg:flex-col lg:items-start lg:gap-1">
                <FiFolder className="size-5 origin-left transform-gpu text-neutral-700 transition-all duration-300 ease-in-out group-hover:text-[var(--primary)] dark:text-neutral-300 lg:size-9 lg:group-hover:scale-90" />
                <h3
                  aria-level={2}
                  data-premium-text
                  className="font-serif text-base font-semibold text-neutral-700 dark:text-neutral-300 sm:text-lg lg:text-xl"
                >
                  Projects
                </h3>
                <div className="ml-auto lg:hidden">
                  <span className="inline-flex size-9 items-center justify-center text-[var(--primary)]">
                    <FiArrowRight className="size-6" />
                  </span>
                </div>
              </div>
              <p className="max-w-lg text-[0.78rem] text-neutral-400 sm:text-xs lg:text-sm">
                Personal projects I&apos;ve been working on.
              </p>
            </div>
          </div>
          <div className="pointer-events-none absolute inset-0 transform-gpu transition-all duration-300" />
        </Link>
        <div className="proj-fan" aria-hidden>
          {fanCards.map((card, index) => (
            <span
              key={card.title}
              className="proj-fan-card"
              style={{ "--n": index, background: card.surface } as CSSProperties}
            >
              <span className="proj-fan-logo">
                <Image src={card.logo} alt="" width={96} height={96} unoptimized />
              </span>
              <b>{card.title}</b>
              <i>{card.note}</i>
            </span>
          ))}
        </div>
      </div>

      <div
        style={RESTING}
        className="focus-item tile hg-contact"
      >
        <Link
          prefetch={false}
          href="/contact"
          data-premium
          data-premium-variant="card"
          data-premium-strength="0.07"
          data-premium-zoom="0.04"
          className="cursor-pointer group relative flex h-full flex-col overflow-hidden rounded-xl bg-[var(--background)] [box-shadow:0_0_0_1px_rgba(0,0,0,.03),0_2px_4px_rgba(0,0,0,.05),0_12px_24px_rgba(0,0,0,.05)] transform-gpu md:justify-between dark:bg-[var(--background)] dark:[border:1px_solid_rgba(255,255,255,.1)] dark:[box-shadow:0_-20px_80px_-20px_#ffffff1f_inset]"
        >
          <div className="home-card-layer group absolute inset-0">
            <div className="absolute inset-x-0 top-0 h-[56%] overflow-hidden">
              <div className="ml-auto mr-3 h-full w-1/2 sm:mr-6 sm:w-1/3 lg:mr-0 lg:w-1/2">
                <div className="relative mx-auto h-full w-full max-w-md overflow-hidden bg-transparent p-4 lg:p-6">
                  <div className="contact-message-track" dangerouslySetInnerHTML={BUBBLES} />
                </div>
              </div>
            </div>
          </div>

          <div className="relative z-10 flex h-full flex-col justify-end px-4 py-2 lg:py-4">
            <div className="pointer-events-none z-10 flex transform-gpu flex-col gap-1 transition-all duration-300 lg:group-hover:-translate-y-2">
              <div className="flex flex-row items-center gap-2 lg:flex-col lg:items-start lg:gap-1">
                <FiSend className="size-5 origin-left transform-gpu text-neutral-700 transition-all duration-300 ease-in-out group-hover:text-[var(--primary)] dark:text-neutral-300 lg:size-9 lg:group-hover:scale-90" />
                <h3
                  aria-level={2}
                  data-premium-text
                  className="font-serif text-base font-semibold text-neutral-700 dark:text-neutral-300 sm:text-lg lg:text-xl"
                >
                  Contact
                </h3>
                <div className="ml-auto lg:hidden">
                  <span className="inline-flex size-9 items-center justify-center text-[var(--primary)]">
                    <FiArrowRight className="size-6" />
                  </span>
                </div>
              </div>
              <p className="max-w-lg text-[0.78rem] text-neutral-400 sm:text-xs lg:text-sm">
                Email, LinkedIn, résumé.
              </p>
            </div>
          </div>
          <div className="pointer-events-none absolute inset-0 transform-gpu transition-all duration-300" />
        </Link>
        <a href={profile.resumePath} target="_blank" rel="noopener noreferrer" className="tile-chip">
          Résumé <FiArrowUpRight aria-hidden />
        </a>
        <TileFan cards={contactFan} className="fan-contact" />
      </div>
      <HomeBento contributions={contributions} />
    </div>
  );
});

/**
 * Phone and tablet: open ground under the last card, so the cards can be scrolled away and the scene touched. The
 * words are the stylesheet's (they differ by theme) and say nothing to a reader. The AyushGPT bar stays out of the
 * way at first and comes up once this ground does: marks on the bar and on <html> do it, and nothing is drawn again.
 */
function HomeRoam({ dockRef }: { dockRef: RefObject<HTMLDivElement | null> }) {
  const roamRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const roam = roamRef.current;
    if (!roam) return;
    const root = document.documentElement;
    // shown once the reader has scrolled and the ground has come up, so on a tall phone where every card fits at
    // once it still waits for a scroll; back at the top it goes away again. The browser watches where the ground
    // is; the page is not measured on every frame of a scroll.
    let near = false;
    let shown = false;
    const check = () => {
      const next = near && window.scrollY > 24;
      if (next === shown) return;
      shown = next;
      dockRef.current?.toggleAttribute("data-shown", shown);
      root.toggleAttribute("data-dock-up", shown);
    };
    const watch = new IntersectionObserver(
      ([entry]) => {
        near = entry.isIntersecting || entry.boundingClientRect.top < 0;
        check();
      },
      { rootMargin: "0px 0px -6% 0px" },
    );
    watch.observe(roam);
    window.addEventListener("scroll", check, { passive: true });
    return () => {
      watch.disconnect();
      window.removeEventListener("scroll", check);
      root.removeAttribute("data-dock-up");
    };
  }, [dockRef]);
  return (
    <div ref={roamRef} className="home-roam" aria-hidden>
      <span className="home-roam-line" />
      <span className="home-roam-words" />
    </div>
  );
}

type HomeOverviewProps = {
  chatMode?: boolean;
  initialQuestion?: string;
  contributions?: Contributions | null;
};

/**
 * The bar's hint, cycling through a few things worth asking. It keeps its own clock: were the clock kept by the
 * whole overview, every tick would draw all the tiles again, a long pause on a phone every few seconds.
 */
function GptHint({ listening, cycle }: { listening: boolean; cycle: boolean }) {
  const [hint, setHint] = useState(0);
  useEffect(() => {
    if (!cycle) return;
    const id = window.setInterval(() => setHint((at) => (at + 1) % gptHints.length), 3800);
    return () => window.clearInterval(id);
  }, [cycle]);
  return (
    <span className="gpt-hint" aria-hidden>
      <SwapText text={listening ? "Listening…" : gptHints[hint]} rise={9} ms={320} />
    </span>
  );
}

export function HomeOverview({ chatMode = false, initialQuestion, contributions = null }: HomeOverviewProps) {
  const router = useRouter();
  const [prompt, setPrompt] = useState("");
  const mounted = useMounted();
  const canListen = mounted && Boolean(listenerMaker());
  const [listening, setListening] = useState(false);
  const fieldRef = useRef<HTMLTextAreaElement | null>(null);
  const chatFieldRef = useRef<HTMLTextAreaElement | null>(null);
  // the chat page: a short "typing" moment before each answer, so it reads as a reply and not a swap
  const [thinking, setThinking] = useState(false);
  const replyTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(replyTimer.current), []);
  const listenerRef = useRef<Listener | null>(null);
  const dockRef = useRef<HTMLDivElement | null>(null);

  // the bar cycles through a few things worth asking, and "/" jumps straight into it
  useEffect(() => {
    if (chatMode) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const el = event.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      event.preventDefault();
      fieldRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      listenerRef.current?.stop();
    };
  }, [chatMode]);

  /** The microphone writes what it hears into the bar. */
  function toggleListening() {
    if (listening) {
      listenerRef.current?.stop();
      return;
    }
    const Maker = listenerMaker();
    if (!Maker) return;
    const listener = new Maker();
    listener.lang = "en-US";
    listener.interimResults = true;
    listener.onresult = (event) =>
      setPrompt(
        Array.from(event.results)
          .map((result) => result[0].transcript)
          .join(""),
      );
    listener.onend = () => setListening(false);
    listener.onerror = () => setListening(false);
    listenerRef.current = listener;
    setListening(true);
    listener.start();
  }

  function handleFieldKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    sendToChat(prompt);
  }

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const baseMessages: ChatMessage[] = [
      {
        role: "assistant",
        text: "Ask me anything about Ayush's profile, projects, skills, or contact details.",
      },
    ];

    if (!chatMode || !initialQuestion?.trim()) {
      return baseMessages;
    }

    const cleanPrompt = initialQuestion.trim();
    const assistantReply = getAssistantReply(cleanPrompt);
    return [
      ...baseMessages,
      { role: "user", text: cleanPrompt },
      { role: "assistant", text: assistantReply.text, suggestion: assistantReply.suggestion },
    ];
  });

  function sendToChat(rawPrompt: string) {
    const cleanPrompt = rawPrompt.trim();
    if (!cleanPrompt) {
      return;
    }

    router.push(`/chat?q=${encodeURIComponent(cleanPrompt)}`);
    setPrompt("");
  }

  function submitQuestion(rawPrompt: string) {
    const cleanPrompt = rawPrompt.trim();
    if (!cleanPrompt) {
      return;
    }

    if (thinking) return;
    listenerRef.current?.stop();
    const assistantReply = getAssistantReply(cleanPrompt);
    setMessages((prev) => [...prev.slice(-5), { role: "user", text: cleanPrompt }]);
    setPrompt("");
    setThinking(true);
    const wait = 520 + Math.min(700, assistantReply.text.length * 4);
    replyTimer.current = window.setTimeout(() => {
      setThinking(false);
      setMessages((prev) => [...prev, { role: "assistant", text: assistantReply.text, suggestion: assistantReply.suggestion }]);
    }, wait);
  }

  function handleChatKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submitQuestion(prompt);
  }

  // the chat field grows with what is typed, up to a few lines, then scrolls
  useEffect(() => {
    const field = chatFieldRef.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = `${Math.min(field.scrollHeight, 136)}px`;
  }, [prompt]);

  // each new message is brought into view, above the field
  useEffect(() => {
    if (!chatMode) return;
    const log = document.querySelector(".chat-log");
    const last = log?.lastElementChild as HTMLElement | null;
    if (last && messages.length > 1) last.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [chatMode, messages, thinking]);

  function handleQuestionClick(question: string) {
    if (chatMode) {
      submitQuestion(question);
      return;
    }

    sendToChat(question);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (chatMode) {
      submitQuestion(prompt);
      return;
    }

    sendToChat(prompt);
  }

  return (
    <section
      className={
        chatMode
          ? "pt-6 sm:pt-8"
          : "pb-6 pt-3 lg:pb-0"
      }
    >
      {!chatMode ? (
        <div className="mx-auto w-full max-w-full px-1 sm:px-3">
          <HomeTiles contributions={contributions} />
          <HomeRoam dockRef={dockRef} />
        </div>
      ) : null}

      {!chatMode ? (
        <div
          ref={dockRef}
          className="gpt-dock fixed bottom-0 left-0 right-0 z-40 w-full pb-[calc(env(safe-area-inset-bottom)+0.5rem)]"
        >
          <div className="gpt-bar relative mx-auto w-full max-w-3xl px-2 sm:px-2 md:px-4 md:pl-[calc(6rem+0.75rem)] lg:px-8 lg:pl-[calc(7.5rem+1rem)]">
            <form onSubmit={handleSubmit} className="gpt-shell" data-listening={listening} data-filled={prompt.length > 0}>
              <div className="gpt-more">
                <div>
                  <div className="gpt-tray">
                    <span className="gpt-tray-label">Try</span>
                    <div className="gpt-chips">
                      {gptChips.map((chip, index) => (
                        <button
                          key={chip.label}
                          type="button"
                          className="gpt-chip"
                          style={{ "--n": index } as CSSProperties}
                          onClick={() => handleQuestionClick(chip.ask)}
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="gpt-field">
                <span className="gpt-who" aria-hidden>
                  <span className="gpt-face">
                    <Image src="/finalincon.png" alt="" width={72} height={72} />
                  </span>
                  <span className="gpt-live" />
                  <b>AyushGPT</b>
                </span>
                <div className="gpt-entry">
                  <textarea
                    ref={fieldRef}
                    rows={1}
                    aria-label="Ask AyushGPT anything about me"
                    value={prompt}
                    onChange={(event) => setPrompt(event.target.value)}
                    onKeyDown={handleFieldKey}
                    className="gpt-input"
                  />
                  {prompt.length === 0 ? (
                    <GptHint listening={listening} cycle={!chatMode} />
                  ) : null}
                </div>
                <kbd className="gpt-key" aria-hidden>
                  /
                </kbd>
                {canListen ? (
                  <button
                    type="button"
                    aria-label={listening ? "Stop listening" : "Ask by voice"}
                    aria-pressed={listening}
                    onClick={toggleListening}
                    className="gpt-btn gpt-mic"
                  >
                    <FiMic aria-hidden />
                  </button>
                ) : null}
                <button type="submit" aria-label="Ask AyushGPT" className="gpt-btn gpt-send">
                  <FiArrowUp aria-hidden />
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : (
        <div className="chat mx-auto flex w-full max-w-[40rem] flex-col">
          <header className="chat-head">
            <span className="chat-avatar chat-avatar-lg" aria-hidden>
              <Image src="/finalincon.png" alt="" width={96} height={96} loading="eager" />
            </span>
            <h2 className="chat-title">
              <span className="jt-mute">Ask</span> <span className="jt-hand">AyushGPT</span>
            </h2>
            <p className="chat-sub">A small assistant that knows my work: projects, skills, and how to reach me.</p>
          </header>

          <div className="chat-pills" role="group" aria-label="Questions to try">
            {questionPills.map((pill) => (
              <button key={pill} type="button" className="chat-pill" onClick={() => handleQuestionClick(pill)}>
                {pill}
              </button>
            ))}
          </div>

          <div className="chat-log" aria-live="polite">
            {messages.slice(-6).map((message, index) => (
              <div key={`${message.role}-${index}-${message.text.slice(0, 30)}`} className="chat-turn" data-role={message.role}>
                {message.role === "assistant" ? (
                  <span className="chat-avatar" aria-hidden>
                    <Image src="/finalincon.png" alt="" width={56} height={56} />
                  </span>
                ) : null}
                <div className="chat-stack">
                  <p className="chat-bubble">{message.text}</p>
                  {message.role === "assistant" && message.suggestion ? (
                    <Link prefetch={false} href={message.suggestion.href} className="chat-card">
                      <span className="chat-card-text">
                        <b>{message.suggestion.title}</b>
                        <small>{message.suggestion.description}</small>
                      </span>
                      <span className="chat-card-go">
                        Visit
                        <FiArrowUpRight aria-hidden />
                      </span>
                    </Link>
                  ) : null}
                </div>
              </div>
            ))}
            {thinking ? (
              <div className="chat-turn" data-role="assistant">
                <span className="chat-avatar" aria-hidden>
                  <Image src="/finalincon.png" alt="" width={56} height={56} />
                </span>
                <p className="chat-bubble chat-typing" aria-label="AyushGPT is typing">
                  <i />
                  <i />
                  <i />
                </p>
              </div>
            ) : null}
          </div>

          <form onSubmit={handleSubmit} className="chat-compose" data-listening={listening || undefined}>
            <textarea
              ref={chatFieldRef}
              rows={1}
              enterKeyHint="send"
              autoComplete="off"
              placeholder={listening ? "Listening…" : "Ask about Ayush…"}
              aria-label="Ask AyushGPT a question"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              onKeyDown={handleChatKey}
              className="chat-input"
            />
            {canListen ? (
              <button
                type="button"
                aria-label={listening ? "Stop listening" : "Ask by voice"}
                aria-pressed={listening}
                onClick={toggleListening}
                className="chat-btn chat-mic"
              >
                <FiMic aria-hidden />
              </button>
            ) : null}
            <button type="submit" aria-label="Send question" className="chat-btn chat-send" disabled={!prompt.trim() || thinking}>
              <FiArrowUp aria-hidden />
            </button>
          </form>
          <p className="chat-note">Answers come from what is on this site. Enter sends, Shift + Enter adds a line.</p>
        </div>
      )}
    </section>
  );
}
