import type { Metadata, Viewport } from "next";
import { DM_Sans, JetBrains_Mono, Kalam, Instrument_Serif, Sacramento } from "next/font/google";
import { HangingThemeToggle } from "@/components/hanging-theme-toggle";
import { AmbientMusic } from "@/components/ambient-music";
import { FaviconSync } from "@/components/brand-mark";
import { Opening, openingScript } from "@/components/opening";
import { TouchHold } from "@/components/touch-hold";
import { SceneView } from "@/components/scene-view";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { Shell } from "@/components/shell";
import { PAGE_RULE, PAGE_SCENE } from "@/components/page-name";
import { FLOWER_RULE } from "@/lib/scenes/bloom-lights";
import { HOME_DESCRIPTION, HOME_TITLE, SITE } from "@/lib/site";
import "./globals.css";

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
  display: "swap",
});

const kalam = Kalam({
  variable: "--font-kalam",
  subsets: ["latin"],
  weight: ["300", "400"],
  display: "swap",
  // not needed for the first paint, so it is fetched when used rather than preloaded
  preload: false,
});

const signature = Instrument_Serif({
  variable: "--font-sign",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  display: "swap",
  // not needed for the first paint, so it is fetched when used rather than preloaded
  preload: false,
});

// the name at the top of every page, written like a signature
const script = Sacramento({
  variable: "--font-script",
  subsets: ["latin"],
  weight: "400",
  display: "swap",
});

const jetBrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  display: "swap",
  // not needed for the first paint, so it is fetched when used rather than preloaded
  preload: false,
});

const themeInitScript = `
(() => {
  const storageKey = "theme";
  const root = document.documentElement;
  const classList = root.classList;

  // the tab's 永 icon in the page's theme from the first moment (components/brand-mark.tsx keeps it in step)
  const setIcon = (theme) => {
    try {
      let icon = document.getElementById("theme-icon");
      if (!icon) {
        icon = document.createElement("link");
        icon.id = "theme-icon";
        icon.rel = "icon";
        icon.type = "image/svg+xml";
        document.head.appendChild(icon);
      }
      icon.href = "/brand/mark-" + theme + ".svg";
    } catch {}
  };

  // a phone's address bar in the page's own ground
  const setBar = (theme) => {
    let bar = document.querySelector('meta[name="theme-color"]');
    if (!bar) {
      bar = document.createElement("meta");
      bar.name = "theme-color";
      document.head.appendChild(bar);
    }
    bar.content = theme === "dark" ? "#080808" : "#f9f9f9";
  };

  const applyTheme = (theme) => {
    classList.remove("light", "dark");
    classList.add(theme);
    root.style.colorScheme = theme;
    setIcon(theme);
    setBar(theme);
  };

  try {
    const storedTheme = localStorage.getItem(storageKey);
    if (storedTheme === "light" || storedTheme === "dark") {
      applyTheme(storedTheme);
      return;
    }

    // (dark is what a new visitor sees, whatever the machine is set to; the bulb is the way to the light)
    if (storedTheme) localStorage.removeItem(storageKey);
    applyTheme("dark");
  } catch {
    applyTheme("dark");
  }
})();
`;

// scene view (the page hidden, only the scenery) is remembered for the visit: set before the first paint
const sceneViewScript = `
try { if (sessionStorage.getItem("ar-scene-view")) document.documentElement.classList.add("scene-only"); } catch {}
`;

/*
  How much the machine can take, decided before the first paint so the page never has to change its look:
  - high: everything.
  - mid (data-lite): 4 GB of memory or less, or a computer with 4 cores or fewer. The frosted glass is drawn
    without its live blur, and the scenes have less grass in them. (How often they are drawn, and how finely, goes by
    what the machine turns out to manage: lib/pace.ts.)
  - low (data-lite and data-still): a computer with 2 GB or less, a phone with 1 GB or 2 cores, or a reader saving data
    (or on a very slow line). Each light scene is a sharp still of itself: nothing is drawn live but the quiet night
    sky. A phone with 2 GB begins as mid, as a scene takes little memory; it comes to this if it opens the page slowly.
  The memory a browser reports is rounded (a 6 GB phone says 4, a 3 GB one 2 or 4), and Safari and Firefox do not
  say at all; Safari also gives every iPhone 2 cores, so on a phone the cores count only beside a known memory.
  What a machine says is therefore only the first guess. How late its timers run while the page opens (__late, in
  ms: Timers and not frames, as frames also wait for the stylesheet) says how fast it really is today, with
  whatever else it is doing; lib/when-quiet.ts reads it before any scene is started. A scene that cannot keep its
  pace says so too (lib/stage-host.ts), and either can lower the tier (lib/tier.ts; what a scene has measured is
  kept for the visit, in sessionStorage).
  - data-first: until the first paint. A browser prepares its graphics for each kind of thing the first time it
    draws one (a blur, an icon, a gradient, a shadow), a tenth of a second or more each, and shows nothing until all
    are done. So the words and cards are painted first, plain (1), then the scenery (2), the bars and the lamp (3),
    and the icons and shadows with the frame after: half a second sooner in a browser that has not been here
    before, and not to be seen in one that has (app/globals.css). A phone shows it all in the second frame.
  - data-flower: which flower stands behind the home page, by the hour (lib/scenes/bloom-lights.ts).
  - data-poster: every page opens on a sharp still of its light scene, fetched here at once in the light theme; the
    live scene, where there is one, fades in over it once the page is open and quiet. Building a scene is the
    heaviest thing the site asks for, and a computer with other work to do should not be asked for it first.
  - data-page: which page is open, for the stylesheet (components/shell.tsx keeps it in step).
  - calm: set while nothing on the page has moved (pointer, key, wheel, scroll, touch) for a few seconds. On a
    phone or a lite machine the scenes then draw less often, and on a lite one the endless decorative loops rest
    too; the first touch wakes everything at once. A capable computer carries on as it was.
  ?lite or ?still in the address shows a page as a modest machine would see it.
*/
const machineScript = `
(() => {
  const root = document.documentElement;
  const nav = navigator;
  const ask = location.search;
  const touch = matchMedia("(pointer: coarse)").matches;
  const memory = nav.deviceMemory || 0;
  const cores = memory || !touch ? nav.hardwareConcurrency || 0 : 0;
  const line = nav.connection || {};
  const sparing = !!line.saveData || /2g/.test(line.effectiveType || "");
  let kept = "";
  try { kept = sessionStorage.getItem("ar-tier") || ""; } catch {}
  const low = sparing || kept === "low" || /[?&]still\\b/.test(ask) || (memory && memory <= (touch ? 1 : 2)) || (touch && cores && cores <= 2);
  const mid = low || kept === "mid" || /[?&]lite\\b/.test(ask) || (memory && memory <= 4) || (cores && cores <= 4);
  root.dataset.tier = low ? "low" : mid ? "mid" : "high";
  if (mid) root.setAttribute("data-lite", "");
  if (low) root.setAttribute("data-still", "");
  const page = (root.dataset.page = ${PAGE_RULE});
  root.setAttribute("data-poster", "");
  const flower = ${FLOWER_RULE};
  root.dataset.flower = flower;
  window.__late = 0;
  let due = performance.now() + 50;
  const beat = () => {
    const now = performance.now();
    if (now - due > 40) window.__late += now - due;
    due = now + 50;
    if (now < 5000) setTimeout(beat, 50);
  };
  setTimeout(beat, 50);
  root.dataset.first = 1;
  let step = 1;
  const rest = () => {
    if (touch || ++step > 3) return root.removeAttribute("data-first");
    root.dataset.first = step;
    requestAnimationFrame(() => requestAnimationFrame(rest));
  };
  try {
    new PerformanceObserver((list, watch) => {
      if (!list.getEntriesByName("first-contentful-paint").length) return;
      watch.disconnect();
      requestAnimationFrame(rest);
    }).observe({ type: "paint", buffered: true });
    addEventListener("load", () => setTimeout(() => step === 1 && rest(), 1200));
  } catch {
    rest();
  }
  if (!root.classList.contains("dark")) {
    const early = document.createElement("link");
    early.rel = "preload";
    early.as = "image";
    early.href = "/posters/" + ${JSON.stringify(PAGE_SCENE)}[page] + (page === "home" && flower ? "-" + flower : "") + "-still-" + (innerWidth * 4 >= innerHeight * 7 ? "w" : innerWidth * 5 >= innerHeight * 4 ? "l" : "p") + ".webp";
    document.head.appendChild(early);
  }
  const QUIET = 6000;
  let last = Date.now();
  let calm = false;
  let timer = 0;
  const check = () => {
    timer = 0;
    const idle = Date.now() - last;
    if (idle < QUIET) {
      timer = setTimeout(check, QUIET - idle + 60);
      return;
    }
    calm = true;
    root.setAttribute("data-calm", "");
    dispatchEvent(new Event("calm"));
  };
  const wake = () => {
    last = Date.now();
    if (calm) {
      calm = false;
      root.removeAttribute("data-calm");
      dispatchEvent(new Event("calm"));
    }
    if (!timer) timer = setTimeout(check, QUIET);
  };
  // (a finger that is dragged soon sends no pointermove any more, only touchmove)
  for (const e of ["pointermove", "pointerdown", "keydown", "wheel", "scroll", "touchstart", "touchmove", "opened"]) addEventListener(e, wake, { passive: true, capture: true });
  wake();
})();
`;

const hydrationSanitizerScript = `
(() => {
  const shouldRemove = (name) =>
    name === "bis_register" || name.startsWith("bis_") || name.startsWith("__processed_");

  const cleanNode = (node) => {
    if (!(node instanceof Element)) return;
    for (const attrName of node.getAttributeNames()) {
      if (shouldRemove(attrName)) {
        node.removeAttribute(attrName);
      }
    }
  };

  const cleanTree = (root) => {
    cleanNode(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    while (walker.nextNode()) {
      cleanNode(walker.currentNode);
    }
  };

  cleanTree(document.documentElement);

  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === "attributes" && mutation.attributeName && shouldRemove(mutation.attributeName)) {
        if (mutation.target instanceof Element) {
          mutation.target.removeAttribute(mutation.attributeName);
        }
      }

      if (mutation.type === "childList" && mutation.addedNodes.length) {
        for (const node of mutation.addedNodes) {
          cleanTree(node);
        }
      }
    }
  });

  observer.observe(document.documentElement, {
    attributes: true,
    childList: true,
    subtree: true,
  });

  window.addEventListener("load", () => {
    window.setTimeout(() => observer.disconnect(), 4000);
  });
})();
`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: HOME_TITLE, template: "%s | Ayush Raj" },
  description: HOME_DESCRIPTION,
  // the mark: the .ico for anything that wants one; the sharp drawing, in the page's theme, is added by the
  // theme script in the head and kept in step by components/brand-mark.tsx
  icons: {
    icon: [{ url: "/favicon.ico", sizes: "48x48" }],
    apple: "/brand/apple-touch-icon.png",
  },
};

// Both themes are the site's own, so a phone's "force dark" has nothing to repaint. The page may draw under
// a notch (viewport-fit: cover) and keeps clear of it with safe-area insets in the stylesheet.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "dark light",
  // on Android the keyboard shrinks the page instead of covering it, so the chat field stays above it
  interactiveWidget: "resizes-content",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* A busy computer reads a page in pieces, and would paint one that ends in the middle of a card: the card
            then jumps when the rest is read. The first paint waits for the mark at the end (components/site-shell.tsx);
            the whole page is one small file, so nothing is lost by it. */}
        <link rel="expect" href="#page-end" blocking="render" />
        {/* only the development build compares every attribute with the server's and complains of the extras */}
        {process.env.NODE_ENV === "development" && <script dangerouslySetInnerHTML={{ __html: hydrationSanitizerScript }} />}
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <script dangerouslySetInnerHTML={{ __html: sceneViewScript }} />
        <script dangerouslySetInnerHTML={{ __html: machineScript }} />
        <script dangerouslySetInnerHTML={{ __html: openingScript }} />
      </head>
      <body
        suppressHydrationWarning
        className={`${dmSans.variable} ${kalam.variable} ${signature.variable} ${script.variable} ${jetBrainsMono.variable} bg-background font-sans text-foreground antialiased`}
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem={false}
          enableColorScheme
          storageKey="theme"
        >
          <a className="skip" href="#main">
            Skip to the page
          </a>
          <Opening />
          <FaviconSync />
          <TouchHold />
          <HangingThemeToggle />
          <AmbientMusic />
          <SceneView />
          <Shell />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
