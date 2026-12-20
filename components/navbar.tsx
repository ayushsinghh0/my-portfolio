"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { FaGithub, FaLinkedinIn } from "react-icons/fa";
import {
  FiArrowUpRight,
  FiBriefcase,
  FiChevronDown,
  FiFileText,
  FiFolder,
  FiHome,
  FiMessageSquare,
  FiSend,
  FiUser,
} from "react-icons/fi";
import { SiLeetcode } from "react-icons/si";
import { profile, socialLinks } from "@/data/portfolio";
import { ThemeToggle } from "./theme-toggle";

const sideLinks = [
  { href: "/projects", label: "Projects", icon: FiFolder },
  { href: "/about", label: "About", icon: FiUser },
  { href: "/", label: "Home", icon: FiHome },
  { href: "/chat", label: "AyushGPT", icon: FiMessageSquare },
  { href: "/experience", label: "Experience", icon: FiBriefcase },
  { href: "/contact", label: "Contact", icon: FiSend },
];

// phone: three places in the bar, the rest one tap away under "more"
const barLinks = [
  { href: "/", label: "home" },
  { href: "/projects", label: "projects" },
  { href: "/about", label: "about" },
];

const moreLinks = [
  { href: "/experience", label: "Experience", note: "How I work, and what I have built so far", icon: FiBriefcase },
  { href: "/chat", label: "AyushGPT", note: "Ask anything about my work and skills", icon: FiMessageSquare },
  { href: "/contact", label: "Contact", note: "Email, LinkedIn and résumé", icon: FiSend },
];

const find = (label: string) => socialLinks.find((link) => link.label === label)?.href ?? "#";

const railLinks = [
  { label: "GitHub", href: find("GitHub"), icon: FaGithub },
  { label: "LinkedIn", href: find("LinkedIn"), icon: FaLinkedinIn },
  { label: "LeetCode", href: profile.leetcodeUrl, icon: SiLeetcode },
  { label: "Résumé", href: profile.resumePath, icon: FiFileText },
];

const spring = { type: "spring", stiffness: 420, damping: 34, mass: 0.7 } as const;

export function Navbar() {
  const pathname = usePathname();
  const normalizedPath = pathname === "/account" ? "/about" : pathname;
  const dockRef = useRef<HTMLUListElement | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreActive = moreLinks.some((link) => link.href === normalizedPath);

  // the dock swells a little under the pointer, the way a row of pebbles would
  const swell = (event: ReactPointerEvent<HTMLUListElement>) => {
    if (event.pointerType !== "mouse") return;
    dockRef.current?.querySelectorAll<HTMLElement>("[data-dock-item]").forEach((item) => {
      const box = item.getBoundingClientRect();
      const away = Math.abs(event.clientY - (box.top + box.height / 2));
      item.style.setProperty("--near", Math.max(0, 1 - away / 104).toFixed(3));
    });
  };
  const settle = () =>
    dockRef.current?.querySelectorAll<HTMLElement>("[data-dock-item]").forEach((item) => item.style.setProperty("--near", "0"));

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setMoreOpen(false);
    const onDown = (event: PointerEvent) => {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) setMoreOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [moreOpen]);

  return (
    <>
      {/* laptop, left: where to go on this site */}
      <aside className="dock hidden md:block">
        <nav className="dock-shell panel-strong" aria-label="Primary">
          <ul ref={dockRef} className="dock-list" onPointerMove={swell} onPointerLeave={settle}>
            {sideLinks.map((link) => {
              const isActive = normalizedPath === link.href;

              return (
                <li key={link.href} className="dock-item" data-dock-item>
                  {isActive ? <motion.span layoutId="dock-active" transition={spring} className="dock-active" /> : null}
                  <Link
                    href={link.href}
                    aria-label={link.label}
                    aria-current={isActive ? "page" : undefined}
                    data-active={isActive}
                    className="dock-link"
                  >
                    <link.icon aria-hidden />
                  </Link>
                  <span className="dock-tip" aria-hidden>
                    {link.label}
                  </span>
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>

      {/* laptop, right: where else to find me */}
      <aside className="rail hidden xl:flex" aria-label="Elsewhere">
        <span className="rail-line" aria-hidden />
        {railLinks.map((link) => (
          <a
            key={link.label}
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={link.label}
            className="rail-link"
          >
            <link.icon aria-hidden />
            <span className="rail-tip" aria-hidden>
              {link.label}
            </span>
          </a>
        ))}
        <span className="rail-line" aria-hidden />
      </aside>

      {/* phone: a small bar of words at the top */}
      <header ref={headerRef} className="mnav md:hidden">
        <nav className="mnav-bar" aria-label="Primary">
          {barLinks.map((link) => {
            const isActive = normalizedPath === link.href;

            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={isActive ? "page" : undefined}
                data-active={isActive}
                className="mnav-link"
                onClick={() => setMoreOpen(false)}
              >
                {isActive ? <motion.span layoutId="mnav-pill" transition={spring} className="mnav-pill" /> : null}
                <span>{link.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            aria-expanded={moreOpen}
            aria-controls="mnav-panel"
            data-active={moreActive || moreOpen}
            className="mnav-link"
            onClick={() => setMoreOpen((open) => !open)}
          >
            {moreActive || moreOpen ? <motion.span layoutId="mnav-pill" transition={spring} className="mnav-pill" /> : null}
            <span>more</span>
            <FiChevronDown className="mnav-chevron" aria-hidden />
          </button>
          <span className="mnav-rule" aria-hidden />
          <ThemeToggle className="mnav-theme" />
        </nav>

        <AnimatePresence>
          {moreOpen ? (
            <motion.div
              id="mnav-panel"
              className="mnav-panel"
              initial={{ opacity: 0, y: -10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            >
              {moreLinks.map((link, index) => {
                const isActive = normalizedPath === link.href;

                return (
                  <motion.div
                    key={link.href}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: 0.04 + index * 0.05, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <Link href={link.href} className="mnav-card" data-active={isActive} onClick={() => setMoreOpen(false)}>
                      <span className="mnav-card-icon">
                        <link.icon aria-hidden />
                      </span>
                      <span className="min-w-0">
                        <b>{link.label}</b>
                        <i>{link.note}</i>
                      </span>
                      {isActive ? <em>Current</em> : <FiArrowUpRight className="mnav-card-go" aria-hidden />}
                    </Link>
                  </motion.div>
                );
              })}
              <div className="mnav-links">
                {railLinks.map((link) => (
                  <a key={link.label} href={link.href} target="_blank" rel="noopener noreferrer" aria-label={link.label}>
                    <link.icon aria-hidden />
                  </a>
                ))}
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </header>
    </>
  );
}
