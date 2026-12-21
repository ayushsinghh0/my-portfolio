import type { Metadata } from "next";
import Link from "next/link";
import { GoBack } from "@/components/go-back";
import { SiteShell } from "@/components/site-shell";

export const metadata: Metadata = {
  title: "Page not found | Ayush Raj",
};

/* Any address the site does not have. Same shell and scenery as the rest, one line, two ways out. */
export default function NotFound() {
  return (
    <SiteShell hideFooter>
      <section className="nf">
        <p className="nf-code rise">404</p>
        <h1 className="nf-title rise" style={{ "--rise-delay": "0.06s" } as React.CSSProperties}>
          Wrong turn.
        </h1>
        <p className="nf-line rise" style={{ "--rise-delay": "0.14s" } as React.CSSProperties}>
          I build things that stay up, but this page was never one of them. The road back is short.
        </p>
        <div className="nf-actions rise" style={{ "--rise-delay": "0.22s" } as React.CSSProperties}>
          <GoBack className="nf-btn" />
          <Link prefetch={false} href="/" className="nf-btn nf-btn-main">
            Take me home
          </Link>
        </div>
      </section>
    </SiteShell>
  );
}
