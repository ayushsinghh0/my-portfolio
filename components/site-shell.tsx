import type { ReactNode } from "react";
import { Footer } from "@/components/footer";

type SiteShellProps = {
  children: ReactNode;
  hideFooter?: boolean;
  maxWidthClass?: string;
};

/** A page's own part: its words, and the footer. The navigation and the scenery are the layout's (components/shell.tsx). */
export function SiteShell({ children, hideFooter = false, maxWidthClass = "max-w-7xl" }: SiteShellProps) {
  return (
    <div className="relative isolate min-h-svh">
      <main
        id="main"
        tabIndex={-1}
        className={`site-main relative z-10 mx-auto flex w-full ${maxWidthClass} flex-col px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6 md:pl-24 lg:px-8 lg:pl-[7.5rem] xl:pr-[5.5rem]`}
      >
        {children}
      </main>
      {!hideFooter ? (
        <div className="site-foot relative z-10">
          <Footer />
        </div>
      ) : null}
      {/* the head of the page asks the browser to paint nothing before it has read this far (app/layout.tsx) */}
      <i id="page-end" hidden />
    </div>
  );
}
