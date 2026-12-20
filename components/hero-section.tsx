"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useScroll, useSpring, useTransform } from "framer-motion";
import { useHydratedReducedMotion } from "@/components/ui/use-hydrated-reduced-motion";

const easeOut = [0.22, 1, 0.36, 1] as const;
const rotatingRoles = ["Software Engineer", "Full Stack Engineer", "Backend Developer"] as const;

type HeroSectionProps = {
  chatMode?: boolean;
};

export function HeroSection({ chatMode = false }: HeroSectionProps) {
  const reduceMotion = useHydratedReducedMotion();
  const [roleIndex, setRoleIndex] = useState(0);
  const { scrollY } = useScroll();
  const headingDepthRaw = useTransform(scrollY, [0, 900], [0, 18]);
  const subtitleDepthRaw = useTransform(scrollY, [0, 900], [0, 36]);
  const headingDepth = useSpring(headingDepthRaw, { stiffness: 102, damping: 24, mass: 0.72 });
  const subtitleDepth = useSpring(subtitleDepthRaw, { stiffness: 96, damping: 25, mass: 0.76 });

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

  const displayedRole = rotatingRoles[chatMode ? 0 : roleIndex];
  const roleTransitionDuration = reduceMotion ? 0.25 : 0.45;

  return (
    <section id="hero" className={chatMode ? "pt-7 md:pt-9" : "pt-3 md:pt-4"}>
      <div className="mx-auto w-fit max-w-5xl text-center">
        <motion.h1
          initial={false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1.3, ease: easeOut }}
          className="signature"
          style={{ y: reduceMotion ? 0 : headingDepth }}
        >
          <span className="signature-ink">Ayush Raj</span>
        </motion.h1>

        <motion.div
          style={{ y: reduceMotion ? 0 : subtitleDepth }}
          className="mt-1.5 flex items-center justify-center text-[clamp(1.02rem,1.2vw,1.4rem)]"
        >
          <AnimatePresence mode="wait" initial={!reduceMotion}>
            <motion.span
              key={displayedRole}
              initial={reduceMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: -10 }}
              transition={{ duration: roleTransitionDuration, ease: easeOut }}
              className="hero-role page-sub relative inline-block whitespace-nowrap"
            >
              {displayedRole}
            </motion.span>
          </AnimatePresence>
        </motion.div>
      </div>
    </section>
  );
}
