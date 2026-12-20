import type { ReactNode } from "react";

/* The small pieces of the site's type (after jestsee.com); the styles are in app/globals.css under "type". */

/** a hand-drawn stroke under a few words, drawn in when they come into view */
export function Scribble({ children }: { children: ReactNode }) {
  return (
    <span className="jt-scribble">
      {children}
      <svg viewBox="0 0 120 8" preserveAspectRatio="none" aria-hidden>
        <path d="M1.5 6.2C22 4.6 41.5 3 62 2.3c18.6-.6 37.4-.3 56.5.6" pathLength={1} />
      </svg>
    </span>
  );
}

/** a section heading: one word muted, the next in handwriting */
export function Heading({ muted, hand, as: Tag = "h3" }: { muted: string; hand: string; as?: "h2" | "h3" }) {
  return (
    <Tag className="jt-h jt-reveal">
      <span className="jt-mute">{muted}</span> <span className="jt-hand">{hand}</span>
    </Tag>
  );
}
