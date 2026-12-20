"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";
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
import { useMounted } from "@/components/ui/use-mounted";
import { useHydratedReducedMotion } from "@/components/ui/use-hydrated-reduced-motion";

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
  { href: "/experience", label: "Experience", note: "How I work, and what I have built so far" },
  { href: "/chat", label: "AyushGPT", note: "Ask anything about my work and skills" },
  { href: "/contact", label: "Contact", note: "Email, LinkedIn and résumé" },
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
  const reduceMotion = useHydratedReducedMotion();
  const mounted = useMounted();
  const shouldReduceMotion = !mounted || reduceMotion;
  const [hoveredLink, setHoveredLink] = useState<string | null>(null);
  const [pointerMap, setPointerMap] = useState<Record<string, { x: number; y: number }>>({});
  const headerRef = useRef<HTMLElement | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreActive = moreLinks.some((link) => link.href === normalizedPath);
  // the phone bar is bare at the top of a page and takes a surface once the page moves under it
  const scrolled = useSyncExternalStore(
    watchScroll,
    () => window.scrollY > 10,
    () => false,
  );

  const handlePointerMove = (href: string, event: ReactPointerEvent<HTMLAnchorElement>) => {
    if (shouldReduceMotion) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setPointerMap((prev) => ({ ...prev, [href]: { x: event.clientX - rect.left, y: event.clientY - rect.top } }));
  };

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
      <motion.aside
        initial={false}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }}
        className="side-dock fixed left-3 top-1/2 z-40 hidden -translate-y-1/2 md:block"
      >
        <motion.nav
          className="panel-strong relative overflow-hidden rounded-[1.7rem] px-2 py-2.5 backdrop-blur-[2px]"
          animate={
            shouldReduceMotion
              ? undefined
              : {
                  y: [0, -4, 0],
                }
          }
          transition={{
            duration: 11.8,
            ease: "easeInOut",
            repeat: Number.POSITIVE_INFINITY,
          }}
        >
          {!shouldReduceMotion ? (
            <motion.span
              aria-hidden
              className="pointer-events-none absolute -left-6 -top-12 h-20 w-24 bg-gradient-to-b from-white/18 via-white/6 to-transparent blur-md"
              animate={{ x: ["0%", "190%"] }}
              transition={{
                duration: 8.4,
                ease: [0.22, 1, 0.36, 1],
                repeat: Number.POSITIVE_INFINITY,
                repeatDelay: 3.2,
              }}
            />
          ) : null}

          <Link href="/" className="dock-mark" aria-label="Ayush Raj, home">
            <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M4.2 23 10.4 8.6 16.6 23" />
              <path d="M6.9 17.6h7" />
              <path d="M20 23V9h3.4a4 4 0 0 1 0 8H20" />
              <path d="m23.6 17 4 6" />
            </svg>
          </Link>

          <ul className="relative flex flex-col gap-0.5">
            {sideLinks.map((link) => {
              const isActive = normalizedPath === link.href;
              const isHovered = hoveredLink === link.href;
              const pointer = pointerMap[link.href] ?? { x: 24, y: 24 };

              return (
                <motion.li
                  key={link.href}
                  layout
                  className="relative"
                  onHoverStart={() => setHoveredLink(link.href)}
                  onHoverEnd={() =>
                    setHoveredLink((current) =>
                      current === link.href ? null : current,
                    )
                  }
                  onFocusCapture={() => setHoveredLink(link.href)}
                  onBlurCapture={() =>
                    setHoveredLink((current) =>
                      current === link.href ? null : current,
                    )
                  }
                  whileHover={shouldReduceMotion ? undefined : { x: 1.8 }}
                  transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                >
                  {isActive ? (
                    <motion.span
                      layoutId="side-nav-active"
                      transition={{
                        type: "spring",
                        stiffness: 420,
                        damping: 32,
                        mass: 0.65,
                      }}
                      className="absolute inset-0 rounded-full bg-[var(--primary)] shadow-[0_6px_22px_rgba(0,0,0,0.24)]"
                    />
                  ) : null}

                  {!isActive && isHovered ? (
                    <motion.span
                      initial={{ opacity: 0, scale: 0.8 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.8 }}
                      transition={{ duration: 0.56, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute inset-0 rounded-full bg-white/6"
                    />
                  ) : null}

                  {!shouldReduceMotion && (isHovered || isActive) ? (
                    <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-full">
                      <motion.span
                        aria-hidden
                        className="absolute h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--primary)]/35 blur-[17px]"
                        style={{ left: pointer.x, top: pointer.y }}
                        animate={{
                          opacity: isHovered
                            ? [0.25, 0.46, 0.25]
                            : [0.18, 0.34, 0.18],
                        }}
                        transition={{
                          duration: 2.3,
                          repeat: Number.POSITIVE_INFINITY,
                          ease: "easeInOut",
                        }}
                      />
                      {isHovered
                        ? [0, 1, 2].map((particle) => (
                            <motion.span
                              key={`${link.href}-particle-${particle}`}
                              className="absolute size-[3px] rounded-full bg-[var(--primary)]"
                              style={{ left: pointer.x, top: pointer.y }}
                              animate={{
                                x: [0, (particle - 1) * 7, (particle - 1) * 12],
                                y: [
                                  0,
                                  -6 - particle * 1.4,
                                  -11 - particle * 2.2,
                                ],
                                opacity: [0.9, 0.45, 0],
                                scale: [1, 0.85, 0.32],
                              }}
                              transition={{
                                duration: 1.42,
                                repeat: Number.POSITIVE_INFINITY,
                                repeatDelay: 0.1 * particle,
                                ease: "easeOut",
                              }}
                            />
                          ))
                        : null}
                    </div>
                  ) : null}

                  <motion.div
                    whileTap={
                      shouldReduceMotion ? undefined : { y: 2.2, scale: 0.91 }
                    }
                    whileHover={
                      shouldReduceMotion ? undefined : { y: -1.2, scale: 1.03 }
                    }
                    transition={{ duration: 0.52, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <Link
                      href={link.href}
                      aria-label={link.label}
                      onPointerMove={(event) =>
                        handlePointerMove(link.href, event)
                      }
                      data-premium
                      data-premium-variant="button"
                      data-premium-strength="0.09"
                      data-premium-zoom="0.055"
                      data-premium-radius="1.45"
                      className={`relative z-10 inline-flex h-12 w-12 items-center justify-center rounded-full transition-all duration-200 ${
                        isActive
                          ? "text-[var(--primary-foreground)] shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_10px_18px_rgba(0,0,0,0.34)]"
                          : "bg-[color-mix(in_oklab,var(--panel)_82%,transparent)] text-[color-mix(in_oklab,var(--foreground)_74%,transparent)] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_6px_12px_rgba(0,0,0,0.24)] hover:text-[var(--foreground)] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_10px_16px_rgba(0,0,0,0.28)] focus-visible:bg-transparent active:bg-transparent"
                      } premium-nav-button`}
                    >
                      <motion.span
                        data-premium-text
                        animate={
                          shouldReduceMotion
                            ? undefined
                            : isActive
                              ? { scale: [1, 1.06, 1] }
                              : isHovered
                                ? { y: [0, -2, 0], x: [0, 0.8, -0.8, 0] }
                                : { scale: 1, y: 0, x: 0 }
                        }
                        transition={{
                          duration: isActive ? 6.2 : 1.05,
                          ease: "easeInOut",
                          repeat: isActive ? Number.POSITIVE_INFINITY : 0,
                        }}
                        className="inline-flex"
                      >
                        <link.icon className="h-[1.52rem] w-[1.52rem]" />
                      </motion.span>
                    </Link>
                  </motion.div>
                </motion.li>
              );
            })}
          </ul>
        </motion.nav>
      </motion.aside>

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
              {moreLinks.map((link, index) => {
                const isActive = normalizedPath === link.href;

                return (
                  <motion.div
                    key={link.href}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.28, delay: 0.03 + index * 0.045, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <Link href={link.href} className="mnav-card" data-active={isActive} onClick={() => setMoreOpen(false)}>
                      <span className="min-w-0">
                        <b>{link.label}</b>
                        <i>{link.note}</i>
                      </span>
                      {isActive ? <em>Current</em> : <FiArrowUpRight className="mnav-card-go" aria-hidden />}
                    </Link>
                  </motion.div>
                );
              })}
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
