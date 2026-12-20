"use client";

import { useEffect } from "react";
import { useTheme } from "next-themes";

/*
  The site's mark: a guitar pick with the two initials cut in sharp, a spike on the A and the A running into
  the R, and a thin lightning bolt across them. Black with bone letters in the dark theme, the other way round
  in the light one. Its colours come from the stylesheet (--bm-*), so it turns with the theme at once. The same
  drawing is the browser tab's icon (public/brand), which follows the theme too.
*/

export const PICK = "M32 61.5C26.6 57.2 5.5 37.5 5.5 20.6 5.5 9.3 16.8 3.5 32 3.5s26.5 5.8 26.5 17.1C58.5 37.5 37.4 57.2 32 61.5Z";
export const LETTERS =
  "M13 39.5 20.6 12 23 7.4 25.4 12 33 39.5h-4.8l-1.3-5h-7.8l-1.3 5ZM20.4 29.8h5.2L23 19.6ZM31.5 12H43l4.5 4.5v6l-4 4h-2l8 13h-5.3l-7.6-12.5H36v12.5h-4.5ZM36 16.2v6.6h5.6l1.4-1.4v-3.8l-1.4-1.4Z";
export const BOLT = "M9.5 31 29.5 25.6 27.6 29.2 54.5 21.5 34.2 32.8 36.3 29Z";

export function BrandMark({ className = "" }: { className?: string }) {
  return (
    <svg className={`brand-mark ${className}`} viewBox="0 0 64 64" aria-hidden>
      <path className="bm-pick" d={PICK} />
      <path className="bm-ink" d={LETTERS} fillRule="evenodd" />
      <path className="bm-bolt" d={BOLT} />
    </svg>
  );
}

/** keeps the browser tab's icon in the site's theme, not the computer's */
export function FaviconSync() {
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    if (resolvedTheme !== "dark" && resolvedTheme !== "light") return;
    const href = `/brand/mark-${resolvedTheme}.svg`;
    // the icon the theme script in the head made (its own, not React's), made here if it is missing
    let icon = document.getElementById("theme-icon") as HTMLLinkElement | null;
    if (!icon) {
      icon = document.createElement("link");
      icon.id = "theme-icon";
      icon.rel = "icon";
      icon.type = "image/svg+xml";
      document.head.appendChild(icon);
    }
    if (icon.getAttribute("href") !== href) icon.setAttribute("href", href);
  }, [resolvedTheme]);
  return null;
}
