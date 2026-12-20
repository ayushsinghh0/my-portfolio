"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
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
import { MusicToggle } from "./ambient-music";
import { SceneIcon, setSceneView } from "./scene-view";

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

const watchScroll = (changed: () => void) => {
  window.addEventListener("scroll", changed, { passive: true });
  return () => window.removeEventListener("scroll", changed);
};

export function Navbar() {
  const pathname = usePathname();
  const normalizedPath = pathname === "/account" ? "/about" : pathname;
  const [hoveredLink, setHoveredLink] = useState<string | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreActive = moreLinks.some((link) => link.href === normalizedPath);
  // the phone bar is bare at the top of a page and takes a surface once the page moves under it
  const scrolled = useSyncExternalStore(
    watchScroll,
    () => window.scrollY > 10,
    () => false,
  );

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
      {/* laptop, left: where to go on this site. A slim column of icons; the page you are on sits in a
          filled pill, a softer one follows the pointer, and each name slides out beside its icon. */}
      <aside className="side-dock fixed left-4 top-1/2 z-40 hidden -translate-y-1/2 md:block">
        <nav className="dock" aria-label="Pages" onMouseLeave={() => setHoveredLink(null)}>
          <Link href="/" className="dock-mark" aria-label="Ayush Raj, home">
            <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M4.2 23 10.4 8.6 16.6 23" />
              <path d="M6.9 17.6h7" />
              <path d="M20 23V9h3.4a4 4 0 0 1 0 8H20" />
              <path d="m23.6 17 4 6" />
            </svg>
          </Link>
          <span className="dock-rule" aria-hidden />
          <ul className="dock-list">
            {sideLinks.map((link) => {
              const isActive = normalizedPath === link.href;
              return (
                <li
                  key={link.href}
                  className="relative"
                  onMouseEnter={() => setHoveredLink(link.href)}
                  onFocusCapture={() => setHoveredLink(link.href)}
                  onBlurCapture={() => setHoveredLink((current) => (current === link.href ? null : current))}
                >
                  {hoveredLink === link.href && !isActive ? (
                    <motion.span layoutId="side-nav-hover" transition={spring} className="dock-hover" aria-hidden />
                  ) : null}
                  {isActive ? <motion.span layoutId="side-nav-active" transition={spring} className="dock-active" aria-hidden /> : null}
                  <Link
                    href={link.href}
                    aria-label={link.label}
                    aria-current={isActive ? "page" : undefined}
                    className="dock-link"
                    data-active={isActive ? "" : undefined}
                  >
                    <link.icon aria-hidden className="dock-icon" />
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

      {/* phone: a few small words at the top, nothing else */}
      <header ref={headerRef} className="mnav md:hidden" data-solid={scrolled || moreOpen}>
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
            {moreActive ? <motion.span layoutId="mnav-pill" transition={spring} className="mnav-pill" /> : null}
            <span>more</span>
            <FiChevronDown className="mnav-chevron" aria-hidden />
          </button>
          <MusicToggle className="mnav-music" />
        </nav>

        <AnimatePresence>
          {moreOpen ? (
            <motion.div
              id="mnav-panel"
              className="mnav-panel"
              initial={{ opacity: 0, y: -8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.985 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              <ul className="mnav-list">
                {moreLinks.map((link) => {
                  const isActive = normalizedPath === link.href;

                  return (
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        className="mnav-card"
                        aria-current={isActive ? "page" : undefined}
                        data-active={isActive}
                        onClick={() => setMoreOpen(false)}
                      >
                        <span className="mnav-card-icon" aria-hidden>
                          <link.icon />
                        </span>
                        <span className="mnav-card-text">
                          <b>{link.label}</b>
                          <i>{link.note}</i>
                        </span>
                        {isActive ? <em>Here</em> : <FiArrowUpRight className="mnav-card-go" aria-hidden />}
                      </Link>
                    </li>
                  );
                })}
                <li>
                  <button
                    type="button"
                    className="mnav-card"
                    onClick={() => {
                      setMoreOpen(false);
                      setSceneView(true);
                    }}
                  >
                    <span className="mnav-card-icon" aria-hidden>
                      <SceneIcon />
                    </span>
                    <span className="mnav-card-text">
                      <b>Just the view</b>
                      <i>Hide the page and keep the scenery</i>
                    </span>
                  </button>
                </li>
              </ul>
              <div className="mnav-foot">
                <div className="mnav-links">
                  {railLinks.map((link) => (
                    <a key={link.label} href={link.href} target="_blank" rel="noopener noreferrer" aria-label={link.label}>
                      <link.icon aria-hidden />
                    </a>
                  ))}
                </div>
                <ThemeToggle className="mnav-theme" />
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </header>
    </>
  );
}
