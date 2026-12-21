"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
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
import { Presence, SlidingMark } from "./ui/motion";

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

const scrimIn = { frames: [{ opacity: 0 }, { opacity: 1 }], ms: 220 };
const scrimOut = { frames: [{ opacity: 0 }], ms: 150 };
const menuIn = { frames: [{ opacity: 0, transform: "translateY(-6px) scale(0.9)" }, { opacity: 1, transform: "none" }], ms: 200, ease: "cubic-bezier(0.22, 1.2, 0.36, 1)" };
const menuOut = { frames: [{ opacity: 0, transform: "translateY(-4px) scale(0.94)" }], ms: 120, ease: "ease-in" };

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
          <Link prefetch={false} href="/" className="dock-mark" aria-label="Ayush Raj, home">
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
                    <SlidingMark id="side-nav-hover" className="dock-hover" />
                  ) : null}
                  {isActive ? <SlidingMark id="side-nav-active" className="dock-active" /> : null}
                  <Link
                    prefetch={false}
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
        <Presence open={moreOpen} enter={scrimIn} leave={scrimOut} className="mnav-scrim" aria-hidden onClick={closeMore} />
        <nav className="mnav-bar" aria-label="Primary">
          {barLinks.map((link) => {
            const isActive = normalizedPath === link.href;

            return (
              <Link
                prefetch={false}
                key={link.href}
                href={link.href}
                aria-current={isActive ? "page" : undefined}
                data-active={isActive}
                className="mnav-link"
                onClick={closeMore}
              >
                {isActive ? <SlidingMark id="mnav-pill" className="mnav-pill" /> : null}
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
              {moreActive ? <SlidingMark id="mnav-pill" className="mnav-pill" /> : null}
              <span>more</span>
              <FiChevronDown className="mnav-chevron" aria-hidden />
            </button>

            <Presence open={moreOpen} enter={menuIn} leave={menuOut} id="mnav-menu" role="menu" aria-label="More pages" className="mnav-menu">
              {moreLinks.map((link) => {
                const isActive = normalizedPath === link.href;

                return (
                  <Link
                    prefetch={false}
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
            </Presence>
          </div>
          <span className="mnav-rule" aria-hidden />
          <LightToggle />
        </nav>
      </header>
    </>
  );
}
