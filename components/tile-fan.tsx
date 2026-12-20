import type { CSSProperties } from "react";
import type { IconType } from "react-icons";

export type FanCard = {
  title: string;
  note: string;
  /** the card's own colour */
  surface: string;
  icon?: IconType;
  iconColor?: string;
  /** a large figure in place of the icon */
  big?: string;
  /** dark writing, for a pale card */
  ink?: "dark";
};

/** Small cards that fan out of a home tile while the pointer is over it. Decoration only. */
export function TileFan({ cards, className = "" }: { cards: FanCard[]; className?: string }) {
  return (
    <div className={`tile-fan ${className}`} aria-hidden>
      {cards.map((card, index) => (
        <span
          key={card.title}
          className="fan-card"
          data-ink={card.ink}
          style={{ "--n": index, background: card.surface } as CSSProperties}
        >
          {card.big ? (
            <span className="fan-big">{card.big}</span>
          ) : card.icon ? (
            <span className="fan-icon" style={card.iconColor ? { color: card.iconColor } : undefined}>
              <card.icon />
            </span>
          ) : null}
          <b>{card.title}</b>
          <i>{card.note}</i>
        </span>
      ))}
    </div>
  );
}
