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

/** a rough loop of ink drawn round a word or two, as if circled with a pen, when they come into view */
export function Ring({ children }: { children: ReactNode }) {
  return (
    <span className="jt-ring">
      {children}
      <svg viewBox="0 0 200 60" preserveAspectRatio="none" aria-hidden>
        <path d="M171 10.5C134 1.5 57 1.8 22.5 13.5 3.5 20 1.8 40.5 25 49.5c35 13 119 12.5 153-.5 20.5-8 22.5-27.5 3-36.5C161 3.5 117 2.8 88 5.6" pathLength={1} />
      </svg>
    </span>
  );
}

/** a swipe of highlighter behind a few words, laid on left to right when they come into view */
export function Mark({ children }: { children: ReactNode }) {
  return <mark className="jt-mark">{children}</mark>;
}

/** a section heading: one word muted, the next in handwriting */
export function Heading({ muted, hand, as: Tag = "h3" }: { muted: string; hand: string; as?: "h2" | "h3" }) {
  return (
    <Tag className="jt-h jt-reveal">
      <span className="jt-mute">{muted}</span> <span className="jt-hand">{hand}</span>
    </Tag>
  );
}
