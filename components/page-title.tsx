"use client";

import { motion, useScroll, useSpring, useTransform, type MotionStyle } from "framer-motion";
import { useHydratedReducedMotion } from "@/components/ui/use-hydrated-reduced-motion";
import { CinematicRevealText } from "@/components/ui/cinematic-text";

type PageTitleProps = {
  subtitle?: string;
};

export function PageTitle({ subtitle = "Backend Engineer" }: PageTitleProps) {
  const reduceMotion = useHydratedReducedMotion();
  const { scrollY } = useScroll();
  const headingDepthRaw = useTransform(scrollY, [0, 900], [0, 16]);
  const subtitleDepthRaw = useTransform(scrollY, [0, 900], [0, 34]);
  const headingDepth = useSpring(headingDepthRaw, {
    stiffness: 120,
    damping: 22,
    mass: 0.65,
  });
  const subtitleDepth = useSpring(subtitleDepthRaw, {
    stiffness: 110,
    damping: 24,
    mass: 0.68,
  });

  return (
    <section className="pt-5 text-center md:pt-7">
      <motion.h1
        className="rise signature text-[var(--foreground)]"
        style={{ y: reduceMotion ? 0 : headingDepth, "--rise": "20px" } as MotionStyle}
      >
        <CinematicRevealText className="inline-block" duration={1}>
          Ayush Raj
        </CinematicRevealText>
      </motion.h1>
      <motion.p
        className="rise mt-1.5 text-[0.95rem] font-semibold tracking-[0.02em] text-[color-mix(in_oklab,var(--foreground)_78%,transparent)] sm:text-[1.05rem]"
        style={{ y: reduceMotion ? 0 : subtitleDepth, "--rise": "12px", "--rise-delay": "0.14s" } as MotionStyle}
      >
        <CinematicRevealText
          className="inline-block"
          delay={0.08}
          duration={1}
        >
          {subtitle}
        </CinematicRevealText>
      </motion.p>
    </section>
  );
}
