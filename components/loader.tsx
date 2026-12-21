import { BrandMark } from "@/components/brand-mark";

/*
  The loading screen, shown on the first page of a visit. The head script in app/layout.tsx marks the page as
  loading before anything is drawn (so this covers it from the first frame) and counts it up to a hundred:
  never faster than an even climb of a second or so, never past the step the warm-up (components/warmup.tsx) has
  reached, and lifting by about four seconds. Then it rises away like a curtain, gone within five. Its background is all but opaque rather than opaque: the browser then draws the page
  beneath it too, which is the point of waiting.
*/

const DIGITS = Array.from({ length: 10 }, (_, i) => i);

export function Loader() {
  return (
    <div id="loader" className="loader" aria-hidden="true" suppressHydrationWarning>
      <div className="loader-top">
        <span className="loader-note">Portfolio · 2026</span>
        <span className="loader-note">Noida, India</span>
      </div>
      <div className="loader-center">
        <BrandMark className="loader-mark" draw />
        <span className="loader-meaning">
          <b>永</b> ei, eternal
        </span>
      </div>
      <div className="loader-foot">
        <div>
          <div className="loader-name">Ayush Raj</div>
          <div className="loader-note loader-step" suppressHydrationWarning>
            Getting everything ready
          </div>
        </div>
        <div className="loader-count">
          {[0, 1, 2].map((i) => (
            <span key={i} className="loader-wheel">
              <span suppressHydrationWarning>
                {DIGITS.map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </span>
            </span>
          ))}
          <span className="loader-pct">%</span>
        </div>
      </div>
      <span className="loader-line" suppressHydrationWarning />
    </div>
  );
}
