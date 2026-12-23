"use client";

import { useEffect, useRef, useState } from "react";
import { FiCheck, FiCopy, FiMail } from "react-icons/fi";
import { profile, socialLinks } from "@/data/portfolio";
import { Heading } from "@/components/ui/jt-type";
import { useReveal } from "@/components/ui/use-reveal";
import { Postcard } from "@/components/postcard";

/*
  Contact, in the site's quiet type. The address sits on one tile with a copy button (and with a keyboard,
  "E" copies it, a note in handwriting says so); the profiles are small rounded squares beside an "available"
  pill; the note is a postcard (components/postcard.tsx) with a stamp, a few ruled lines and a signature.
*/

export function ContactSection() {
  const ref = useRef<HTMLElement | null>(null);
  useReveal(ref);

  const [copied, setCopied] = useState(false);
  const copyTimer = useRef(0);

  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText(profile.email);
    } catch {
      return;
    }
    setCopied(true);
    window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied(false), 1800);
  };

  // with a keyboard, E copies the address (never while typing in a field)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "e" || event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      const el = event.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      void copyEmail();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.clearTimeout(copyTimer.current);
    };
  }, []);

  return (
    <section id="contact" ref={ref} className="ct jt-sheet mx-auto w-full max-w-[36rem]">
      <Heading as="h2" muted="Get in" hand="touch" />
      <p className="jt-body jt-reveal">
        Open to <b>backend and full-stack roles</b>. Write to me directly, or leave a note below and I will get back
        to you.
      </p>

      <div className="ct-mail jt-reveal">
        <span className="ct-mail-ico" aria-hidden>
          <FiMail aria-hidden />
        </span>
        <a href={`mailto:${profile.email}`} className="ct-mail-addr">
          <small>Email</small>
          <b>{profile.email}</b>
        </a>
        <button type="button" className="ct-copy" onClick={copyEmail} aria-label={copied ? "Email copied" : "Copy email address"}>
          {copied ? <FiCheck aria-hidden /> : <FiCopy aria-hidden />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
        <span className="ct-hint" aria-hidden>
          <svg viewBox="0 0 40 28" fill="none">
            <path d="M36 4C28 3 15 6 9 18" />
            <path d="M5.5 12.5 8.6 19.4l6.8-2.6" />
          </svg>
          {copied ? "copied!" : "press E to copy"}
        </span>
      </div>

      <div className="ct-social jt-reveal">
        {socialLinks.map((link) => (
          <a key={link.label} href={link.href} target="_blank" rel="noopener noreferrer" className="ct-icon" aria-label={link.label} title={link.label}>
            <link.icon aria-hidden />
          </a>
        ))}
        <span className="ct-avail">
          <span className="exp-dot" aria-hidden />
          Available for work
        </span>
      </div>

      <Heading muted="Leave a" hand="note" />
      <Postcard />
    </section>
  );
}
