"use client";

import { useTheme } from "next-themes";
import { FiMoon, FiSun } from "react-icons/fi";
import { switchThemeFrom } from "@/components/ui/theme-reveal";
import { useMounted } from "@/components/ui/use-mounted";

type ThemeToggleProps = {
  className?: string;
};

/*
  The phone bar's light switch: a small bulb. In the light theme it is lit, a soft warm amber; in the dark one
  it is a dim bulb, only just warm. A tap switches the theme with the same reveal as everywhere else.
*/
export function LightToggle({ className = "" }: ThemeToggleProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useMounted();
  const isDark = !mounted || resolvedTheme === "dark";

  return (
    <button
      type="button"
      className={`mnav-light ${className}`}
      aria-label={isDark ? "Switch the lights on" : "Switch the lights off"}
      onClick={(event) => switchThemeFrom(event.currentTarget, () => setTheme(isDark ? "light" : "dark"))}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path className="lt-rays" d="M12 1.6v1.5M4.4 4.6l1.1 1.1M19.6 4.6l-1.1 1.1M2.4 11h1.5M20.1 11h1.5" />
        <path className="lt-glass" d="M9.2 17.4v-1c0-1.1-.6-1.9-1.4-2.7a5.9 5.9 0 1 1 8.4 0c-.8.8-1.4 1.6-1.4 2.7v1Z" />
        <path className="lt-fil" d="M10.6 14.2 12 11.6l1.4 2.6" />
        <path d="M9.6 20.1h4.8M10.4 22.2h3.2" />
      </svg>
    </button>
  );
}

export function ThemeToggle({ className }: ThemeToggleProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useMounted();

  const isDark = mounted && resolvedTheme === "dark";

  return (
    <button
      type="button"
      aria-label="Toggle theme"
      data-premium
      data-premium-variant="button"
      className={
        className ??
        "panel inline-flex h-10 w-10 items-center justify-center rounded-xl text-[var(--foreground)] hover:-translate-y-0.5"
      }
      onClick={(event) => switchThemeFrom(event.currentTarget, () => setTheme(isDark ? "light" : "dark"))}
    >
      {mounted ? (
        isDark ? (
          <FiSun className="h-4 w-4" />
        ) : (
          <FiMoon className="h-4 w-4" />
        )
      ) : (
        <span className="h-4 w-4" />
      )}
    </button>
  );
}
