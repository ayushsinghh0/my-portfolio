import type { ReactNode } from "react";
import { Footer } from "@/components/footer";
import { Navbar } from "@/components/navbar";
import { Starfield } from "@/components/starfield";
import { PremiumMotionController } from "@/components/ui/premium-motion-controller";
import { MeadowBackdrop } from "@/components/meadow-stage";
import { LakeBackdrop } from "@/components/lake-stage";
import { ValleyBackdrop } from "@/components/valley-stage";
import { HillBackdrop } from "@/components/hill-stage";
import { RoadBackdrop } from "@/components/road-stage";
import { PeakBackdrop } from "@/components/peak-stage";

type SiteShellProps = {
  children: ReactNode;
  hideFooter?: boolean;
  maxWidthClass?: string;
  /** "meadow" puts the playable meadow behind the page in light mode instead of the usual scene */
  backdrop?: "scene" | "meadow" | "lake" | "valley" | "hill" | "road" | "peak";
};

export function SiteShell({
  children,
  hideFooter = false,
  maxWidthClass = "max-w-7xl",
  backdrop = "scene",
}: SiteShellProps) {
  return (
    <div className="relative isolate min-h-screen">
      <PremiumMotionController />
      {backdrop === "meadow" ? (
        <MeadowBackdrop />
      ) : backdrop === "lake" ? (
        <LakeBackdrop />
      ) : backdrop === "valley" ? (
        <ValleyBackdrop />
      ) : backdrop === "hill" ? (
        <HillBackdrop />
      ) : backdrop === "road" ? (
        <RoadBackdrop />
      ) : backdrop === "peak" ? (
        <PeakBackdrop />
      ) : (
        <Starfield />
      )}
      <Navbar />
      <main
        className={`relative z-10 mx-auto flex w-full ${maxWidthClass} flex-col px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6 md:pl-24 lg:px-8 lg:pl-[7.5rem] xl:pr-[5.5rem]`}
      >
        {children}
      </main>
      {!hideFooter ? (
        <div className="relative z-10">
          <Footer />
        </div>
      ) : null}
    </div>
  );
}
