import type { CSSProperties } from "react";
import { SceneCanvas } from "@/components/scene-canvas";

const LEAF_COUNT = 12;

const leaves = Array.from({ length: LEAF_COUNT }, (_, index) => {
  const x = -12 + ((index * 17 + (index % 4) * 13) % 122);
  const y = -22 - (index % 6) * 12;
  const size = 8 + (index % 5) * 2.4;
  const delay = ((index * 7) % 36) / 3;
  const duration = 17 + (index % 6) * 2.1;
  const driftX = (index % 2 === 0 ? 1 : -1) * (42 + (index % 5) * 17);
  const driftY = 370 + (index % 5) * 44;
  const spin = (index % 2 === 0 ? 1 : -1) * (56 + (index % 3) * 19);
  const opacity = 0.09 + (index % 4) * 0.05;
  const blur = (index % 3) * 0.55;

  return { x, y, size, delay, duration, driftX, driftY, spin, opacity, blur };
});

/** onlyDark: the page has a light scene of its own, so this is shown in the dark theme only (the stylesheet
 *  hides it in the light one). standby: kept ready for the dark theme while the light one is on show. */
export function Starfield({ onlyDark = false, standby = false }: { onlyDark?: boolean; standby?: boolean }) {
  return (
    <div className="starfield pointer-events-none fixed inset-0 z-0 overflow-hidden" data-only-dark={onlyDark || undefined}>
      <SceneCanvas onlyDark={onlyDark} standby={standby} />
      <div className="scene-veil" />

      {/* the leaves drift in this sky's light theme only: a page with a light scene of its own never shows them */}
      {(onlyDark ? [] : leaves).map((leaf, index) => {
        const style = {
          left: `${leaf.x}%`,
          top: `${leaf.y}%`,
          width: `${leaf.size}px`,
          height: `${Math.max(4.6, leaf.size * 0.72)}px`,
          opacity: leaf.opacity,
          filter: `blur(${leaf.blur}px)`,
          animationDelay: `${leaf.delay}s`,
          animationDuration: `${leaf.duration}s`,
          "--leaf-drift-x": `${leaf.driftX}px`,
          "--leaf-drift-y": `${leaf.driftY}px`,
          "--leaf-spin": `${leaf.spin}deg`,
          "--leaf-opacity": `${leaf.opacity}`,
        } as CSSProperties;

        return <span key={`leaf-${index}`} className="aot-leaf dark:hidden" style={style} />;
      })}
    </div>
  );
}
