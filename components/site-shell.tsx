import type { ReactNode } from "react";
import { Footer } from "@/components/footer";
import { Navbar } from "@/components/navbar";
import { Starfield } from "@/components/starfield";
import { PremiumMotionController } from "@/components/ui/premium-motion-controller";
import { SceneBackdrop, type SceneKind } from "@/components/scene-backdrop";

type SiteShellProps = {
  children: ReactNode;
  hideFooter?: boolean;
  maxWidthClass?: string;
  /** A light-mode scene to put behind the page; "scene" keeps the usual sky in both themes. */
  backdrop?: "scene" | SceneKind;
};

export function SiteShell({
  children,
  hideFooter = false,
  maxWidthClass = "max-w-7xl",
  backdrop = "scene",
}: SiteShellProps) {
  return (
    <div className="relative isolate min-h-svh">
      <PremiumMotionController />
      {backdrop === "scene" ? <Starfield /> : <SceneBackdrop kind={backdrop} />}
      <Navbar />
      <main
        className={`site-main relative z-10 mx-auto flex w-full ${maxWidthClass} flex-col px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6 md:pl-24 lg:px-8 lg:pl-[7.5rem] xl:pr-[5.5rem]`}
      >
        {children}
      </main>
      {!hideFooter ? (
        <div className="site-foot relative z-10">
          <Footer />
        </div>
      ) : null}
    </div>
  );
}
