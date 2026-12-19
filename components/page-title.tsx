"use client";

import { motion, useScroll, useSpring, useTransform } from "framer-motion";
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
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className="font-display text-[clamp(2.6rem,5.4vw,4.1rem)] leading-[0.95] text-[var(--foreground)]"
        style={{ y: reduceMotion ? 0 : headingDepth }}
      >
        <CinematicRevealText className="inline-block" duration={1}>
          Ayush Raj
        </CinematicRevealText>
      </motion.h1>
      <motion.p
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
        className="mt-1.5 text-[0.95rem] font-semibold tracking-[0.02em] text-[color-mix(in_oklab,var(--foreground)_78%,transparent)] sm:text-[1.05rem]"
        style={{ y: reduceMotion ? 0 : subtitleDepth }}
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
