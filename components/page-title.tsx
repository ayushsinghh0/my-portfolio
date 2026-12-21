import type { CSSProperties } from "react";

type PageTitleProps = {
  subtitle?: string;
};

const vary = (vars: Record<string, string>) => vars as CSSProperties;

/** A page's heading. Both lines rise in and take the light once, then drift a little as the page scrolls: all of it
 *  the stylesheet's work ("rise", "gleam" and "drift" in app/globals.css), so it is there from the first paint. */
export function PageTitle({ subtitle = "Backend Engineer" }: PageTitleProps) {
  return (
    <section className="pt-5 text-center md:pt-7">
      <div className="drift" style={vary({ "--drift": "16px" })}>
        <h1 className="rise signature text-[var(--foreground)]" style={vary({ "--rise": "20px" })}>
          <span className="gleam" data-text="Ayush Raj">
            Ayush Raj
          </span>
        </h1>
      </div>
      <div className="drift" style={vary({ "--drift": "34px" })}>
        <p className="page-sub rise mt-1.5" style={vary({ "--rise": "12px", "--rise-delay": "0.14s" })}>
          <span className="gleam" data-text={subtitle}>
            {subtitle}
          </span>
        </p>
      </div>
    </section>
  );
}
