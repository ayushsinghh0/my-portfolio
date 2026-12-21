"use client";

import { type CSSProperties, useEffect, useState } from "react";
import { useHydratedReducedMotion } from "@/components/ui/use-hydrated-reduced-motion";
import { SwapText } from "@/components/ui/motion";

const rotatingRoles = ["Software Engineer", "Full Stack Engineer", "Backend Developer"] as const;

type HeroSectionProps = {
  chatMode?: boolean;
};

export function HeroSection({ chatMode = false }: HeroSectionProps) {
  const reduceMotion = useHydratedReducedMotion();
  const [roleIndex, setRoleIndex] = useState(0);

  useEffect(() => {
    if (chatMode) {
      return;
    }

    const intervalId = window.setInterval(() => {
      setRoleIndex((prev) => (prev + 1) % rotatingRoles.length);
    }, 3000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [chatMode]);

  return (
    <section id="hero" className={chatMode ? "pt-7 md:pt-9" : "pt-3 md:pt-4"}>
      <div className="mx-auto w-fit max-w-5xl text-center">
        <h1 className="signature drift" style={{ "--drift": "18px" } as CSSProperties}>
          <span className="signature-ink">Ayush Raj</span>
        </h1>

        <div className="drift mt-1.5 flex items-center justify-center text-[clamp(1.02rem,1.2vw,1.4rem)]" style={{ "--drift": "36px" } as CSSProperties}>
          <SwapText
            text={rotatingRoles[chatMode ? 0 : roleIndex]}
            rise={reduceMotion ? 0 : 10}
            ms={reduceMotion ? 250 : 450}
            className="hero-role page-sub relative inline-block whitespace-nowrap"
          />
        </div>
      </div>
    </section>
  );
}
