"use client";

import { useCallback, useEffect, useState } from "react";
import { FaGithub, FaLinkedinIn } from "react-icons/fa";
import { FiFileText, FiMail } from "react-icons/fi";
import { SiLeetcode } from "react-icons/si";
import { profile, socialLinks } from "@/data/portfolio";

const github = socialLinks.find((link) => link.label === "GitHub")?.href ?? "#";
const linkedin = socialLinks.find((link) => link.label === "LinkedIn")?.href ?? "#";

const links = [
  { label: "GitHub", href: github, icon: FaGithub },
  { label: "LinkedIn", href: linkedin, icon: FaLinkedinIn },
  { label: "LeetCode", href: profile.leetcodeUrl, icon: SiLeetcode },
  { label: "Résumé", href: profile.resumePath, icon: FiFileText },
];

export function HomeIntro() {
  return (
    <section className="intro mx-auto mt-2.5 w-full max-w-3xl px-1 text-center">
      <p className="intro-lead">
        I build <span className="intro-strong">backend systems</span> that stay fast under load, and{" "}
        <span className="intro-hand">
          <span className="intro-hand-ink">ship them.</span>
          <svg className="intro-underline" viewBox="0 0 120 14" aria-hidden focusable="false">
            <defs>
              <linearGradient id="ship-ink" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="120" y2="0">
                <stop offset="0" className="ink-a" />
                <stop offset="0.52" className="ink-b" />
                <stop offset="1" className="ink-c" />
              </linearGradient>
              <linearGradient id="ship-ink-light" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="120" y2="0">
                <stop offset="0" className="ink-a" stopOpacity={0.6} />
                <stop offset="0.52" className="ink-b" stopOpacity={0.6} />
                <stop offset="1" className="ink-c" stopOpacity={0.6} />
              </linearGradient>
            </defs>
            <path d="M2.5 8.6C21 5.4 43.5 3.6 66 3.5c17.6-.1 35 .9 51.5 2.2" pathLength={1} />
            <path d="M40 11.8c16.6-1.8 36.6-2.4 60.5-1.5" pathLength={1} />
          </svg>
          <svg className="intro-spark" viewBox="0 0 24 24" aria-hidden focusable="false">
            <path d="M12 1.5c.9 6 3.6 8.7 9.6 9.6-6 .9-8.7 3.6-9.6 9.6-.9-6-3.6-8.7-9.6-9.6 6-.9 8.7-3.6 9.6-9.6Z" />
          </svg>
        </span>
      </p>
      <span className="intro-status mt-2.5">
        <span className="intro-dot" aria-hidden />
        Available for work
      </span>
    </section>
  );
}

/** Social links, résumé and copy-email. Lives on the About page. */
export function ProfileLinks() {
  const [copied, setCopied] = useState(false);

  const copyEmail = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(profile.email);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      window.location.href = `mailto:${profile.email}`;
    }
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "e" || event.metaKey || event.ctrlKey || event.altKey) return;
      const el = event.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      copyEmail();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [copyEmail]);

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="intro-icons">
        {links.map((link) => (
          <a
            key={link.label}
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={link.label}
            title={link.label}
            className="intro-icon"
          >
            <link.icon aria-hidden />
          </a>
        ))}
        <button type="button" onClick={copyEmail} aria-label="Copy email address" title={profile.email} className="intro-icon">
          <FiMail aria-hidden />
        </button>
      </div>
      <span className="intro-status">
        <span className="intro-dot" aria-hidden />
        Available for work
      </span>
      <p className="intro-hint" aria-live="polite">
        {copied ? "email copied!" : <>press <kbd>E</kbd> to copy my email</>}
      </p>
    </div>
  );
}
