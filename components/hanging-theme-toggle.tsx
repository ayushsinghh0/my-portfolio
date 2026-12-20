"use client";

import { motion } from "framer-motion";
import { useTheme } from "next-themes";
import { switchThemeFrom } from "@/components/ui/theme-reveal";
import { useMounted } from "@/components/ui/use-mounted";

/** A hanging light bulb: lit in the light theme, dark in the dark one. Pull to switch. */
export function HangingThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useMounted();
  const isDark = !mounted || resolvedTheme === "dark";

  return (
    <motion.button
      type="button"
      aria-label={isDark ? "Switch the lights on" : "Switch the lights off"}
      onClick={(event) => switchThemeFrom(event.currentTarget, () => setTheme(isDark ? "light" : "dark"))}
      whileTap={{ y: 12 }}
      transition={{ type: "spring", stiffness: 420, damping: 16 }}
      className="bulb-toggle group fixed top-0 right-6 z-[120] hidden select-none md:block md:right-24"
      data-on={!isDark}
    >
      <span className="bulb-swing">
        <span className="bulb-cord" />
        <svg className="bulb-svg" viewBox="0 0 44 62" width="44" height="62" aria-hidden>
          <defs>
            <radialGradient id="bulb-fill" cx="50%" cy="62%" r="60%">
              <stop offset="0%" stopColor="#fffbe6" />
              <stop offset="55%" stopColor="#ffd45e" />
              <stop offset="100%" stopColor="#f59e0b" />
            </radialGradient>
          </defs>
          <rect className="bulb-socket" x="14.5" y="0" width="15" height="13" rx="2.5" />
          <path className="bulb-thread" d="M14.5 4.5h15M14.5 8.5h15" />
          <path className="bulb-glass" d="M15.5 13c0 7-10 11-10 25a16.5 16.5 0 0 0 33 0c0-14-10-18-10-25Z" />
          <path className="bulb-filament" d="M19 13l-2 17q2.5-8 5 0t5 0l-2-17" />
          <path className="bulb-shine" d="M11 36a11 11 0 0 1 5-9" />
        </svg>
        <span className="bulb-halo" />
      </span>
      <span className="bulb-hint">{isDark ? "lights on?" : "lights off?"}</span>
    </motion.button>
  );
}
