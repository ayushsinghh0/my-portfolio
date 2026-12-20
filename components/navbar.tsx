"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { FaGithub, FaLinkedinIn } from "react-icons/fa";
import {
  FiBriefcase,
  FiChevronDown,
  FiChevronRight,
  FiFileText,
  FiFolder,
  FiHome,
  FiMessageSquare,
  FiSend,
  FiUser,
} from "react-icons/fi";
import { SiLeetcode } from "react-icons/si";
import { profile, socialLinks } from "@/data/portfolio";
import { LightToggle } from "./theme-toggle";
import { SceneIcon, setSceneView } from "./scene-view";
import { BrandMark } from "./brand-mark";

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
  { href: "/experience", label: "Experience", hint: "how I work", icon: FiBriefcase, tint: "exp" },
  { href: "/chat", label: "AyushGPT", hint: "ask me anything", icon: FiMessageSquare, tint: "gpt" },
  { href: "/contact", label: "Contact", hint: "say hello", icon: FiSend, tint: "mail" },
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
  const moreRef = useRef<HTMLDivElement | null>(null);
  // the menu remembers the page it was opened on, so going anywhere else shuts it without a second thought
  const [openOn, setOpenOn] = useState<string | null>(null);
  const moreOpen = openOn === pathname;
  const closeMore = () => setOpenOn(null);
  const moreActive = moreLinks.some((link) => link.href === normalizedPath);
  // the phone bar is bare at the top of a page and takes a surface once the page moves under it
  const scrolled = useSyncExternalStore(
    watchScroll,
    () => window.scrollY > 10,
    () => false,
  );

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpenOn(null);
    const onDown = (event: PointerEvent) => {
      if (moreRef.current && !moreRef.current.contains(event.target as Node)) setOpenOn(null);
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
            <BrandMark draw />
            <span className="dock-tip" aria-hidden>
              <b>永</b>eternal
            </span>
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

      {/* phone: a few small words at the top, then the light switch; "more" opens a small menu that hangs from
          its own button. The sound switch lives in the bottom right corner (components/ambient-music.tsx). */}
      <header className="mnav md:hidden" data-solid={scrolled || moreOpen}>
        {/* while the menu is open the page dims a little behind it, and a tap anywhere on it closes the menu */}
        <AnimatePresence>
          {moreOpen ? (
            <motion.div
              key="scrim"
              className="mnav-scrim"
              aria-hidden
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: 0.15 } }}
              transition={{ duration: 0.22 }}
              onClick={closeMore}
            />
          ) : null}
        </AnimatePresence>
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
                onClick={closeMore}
              >
                {isActive ? <motion.span layoutId="mnav-pill" transition={spring} className="mnav-pill" /> : null}
                <span>{link.label}</span>
              </Link>
            );
          })}
          <div ref={moreRef} className="mnav-more">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={moreOpen}
              aria-controls="mnav-menu"
              data-active={moreActive || moreOpen}
              className="mnav-link"
              onClick={() => setOpenOn((at) => (at === pathname ? null : pathname))}
            >
              {moreActive ? <motion.span layoutId="mnav-pill" transition={spring} className="mnav-pill" /> : null}
              <span>more</span>
              <FiChevronDown className="mnav-chevron" aria-hidden />
            </button>

            <AnimatePresence>
              {moreOpen ? (
                <motion.div
                  id="mnav-menu"
                  role="menu"
                  aria-label="More pages"
                  className="mnav-menu"
                  initial={{ opacity: 0, scale: 0.9, y: -6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.94, y: -4, transition: { duration: 0.12, ease: "easeIn" } }}
                  transition={{ duration: 0.2, ease: [0.22, 1.2, 0.36, 1] }}
                >
                  {moreLinks.map((link) => {
                    const isActive = normalizedPath === link.href;

                    return (
                      <Link
                        key={link.href}
                        href={link.href}
                        role="menuitem"
                        className="mnav-item"
                        aria-current={isActive ? "page" : undefined}
                        data-active={isActive}
                        onClick={closeMore}
                      >
                        <span className="mnav-ico" data-tint={link.tint} aria-hidden>
                          <link.icon />
                        </span>
                        <span className="mnav-item-text">
                          <b>{link.label}</b>
                          <small>{isActive ? "you are here" : link.hint}</small>
                        </span>
                        {isActive ? <i aria-hidden /> : <FiChevronRight className="mnav-go" aria-hidden />}
                      </Link>
                    );
                  })}
                  <div className="mnav-menu-foot">
                    <button
                      type="button"
                      role="menuitem"
                      className="mnav-view"
                      onClick={() => {
                        closeMore();
                        setSceneView(true);
                      }}
                    >
                      <SceneIcon />
                      <span>Just the view</span>
                    </button>
                    <span className="mnav-socials">
                      {railLinks.slice(0, 3).map((link) => (
                        <a key={link.label} href={link.href} target="_blank" rel="noopener noreferrer" role="menuitem" aria-label={link.label} className="mnav-social">
                          <link.icon aria-hidden />
                        </a>
                      ))}
                    </span>
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
          <span className="mnav-rule" aria-hidden />
          <LightToggle />
        </nav>
      </header>
    </>
  );
}
