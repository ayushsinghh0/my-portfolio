import type { Metadata, Viewport } from "next";
import { DM_Sans, JetBrains_Mono, Kalam, Instrument_Serif, Sacramento } from "next/font/google";
import { HangingThemeToggle } from "@/components/hanging-theme-toggle";
import { AmbientMusic } from "@/components/ambient-music";
import { FaviconSync } from "@/components/brand-mark";
import { TouchHold } from "@/components/touch-hold";
import { SceneView } from "@/components/scene-view";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { Loader } from "@/components/loader";
import { Warmup } from "@/components/warmup";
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

  const applyTheme = (theme) => {
    classList.remove("light", "dark");
    classList.add(theme);
    root.style.colorScheme = theme;
    setIcon(theme);
  };

  try {
    const storedTheme = localStorage.getItem(storageKey);
    if (storedTheme === "light" || storedTheme === "dark") {
      applyTheme(storedTheme);
      return;
    }

    const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    applyTheme("dark");
  } catch {
    applyTheme("light");
  }
})();
`;

// scene view (the page hidden, only the scenery) is remembered for the visit: set before the first paint
/*
  The loading screen (components/loader.tsx), once a visit: marked before the first paint so it covers the page
  from the first frame, and counted here, from the start, so the count moves before any of the page's scripts
  have arrived. The count climbs evenly (a hundred in no less than SHORTEST ms) but never past the step the
  warm-up has reached (components/warmup.tsx); at LONGEST it finishes whatever is left. Then the screen lifts.
  tone: the screen keeps the colours it started in while the warm-up switches the theme beneath it.
*/
const loaderScript = `
(() => {
  const root = document.documentElement;
  try { if (sessionStorage.getItem("ar-warm")) return; } catch (e) { return; }
  root.setAttribute("data-loading", "");
  root.setAttribute("data-tone", root.classList.contains("dark") ? "dark" : "light");
  const SHORTEST = 2500, LONGEST = 3500;
  const W = (window.__warm = { goal: 0, soft: 14, since: 0, ready: false, done: false, scenes: false });
  let el = null, step = null;
  W.at = (goal, soft, label) => {
    W.goal = Math.max(W.goal, goal);
    W.soft = Math.max(W.soft, soft);
    W.since = performance.now();
    step = step || document.querySelector("#loader .loader-step");
    if (label && step) step.textContent = label;
  };
  W.finish = () => { W.ready = true; };
  const show = (v) => {
    el = el || document.getElementById("loader");
    if (!el) return;
    const n = Math.floor(v);
    el.style.setProperty("--d0", n >= 100 ? "1" : "0");
    el.style.setProperty("--d1", String(Math.floor(n / 10) % 10));
    el.style.setProperty("--d2", String(n % 10));
    el.style.setProperty("--n", (v / 100).toFixed(4));
  };
  const lift = () => {
    if (W.done) return;
    W.done = true;
    show(100);
    el = el || document.getElementById("loader");
    if (el) el.setAttribute("data-leave", "");
    root.removeAttribute("data-loading");
    root.removeAttribute("data-warm");
    root.setAttribute("data-shown", "");
    root.setAttribute("data-lifting", "");
    try { sessionStorage.setItem("ar-warm", "1"); } catch (e) {}
    dispatchEvent(new Event("warm-done"));
    setTimeout(() => {
      if (el) el.setAttribute("data-gone", "");
      root.removeAttribute("data-lifting");
    }, 1000);
  };
  let shown = 0, last = 0, full = 0;
  const tick = (now) => {
    if (W.done) return;
    const real = last ? (now - last) / 1000 : 0.016;
    const dt = Math.min(0.1, real);
    last = now;
    if (now >= LONGEST) W.ready = true;
    const even = (100 * now) / SHORTEST;
    const creep = W.goal + (W.soft - W.goal) * (1 - Math.exp(-(now - W.since) / 800));
    const target = Math.min(even, W.ready ? 100 : Math.min(99, creep));
    // once everything is done it runs out the rest in a quarter of a second, however slowly frames come
    if (W.ready && even >= 100) shown = Math.min(100, shown + Math.max((100 - shown) * Math.min(1, real * 6), real * 60));
    else if (target > shown) shown = Math.min(target, shown + Math.max((target - shown) * Math.min(1, dt * 5), dt * 8));
    show(shown);
    if (shown >= 100) {
      full = full || now;
      if (now - full > 120) return lift();
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  // a tab opened in the background draws no frames: its screen still lifts on time, and so does one whose
  // frames come slowly, so the screen and its 0.8 s curtain are gone by five seconds whatever happens
  const check = () => {
    if (W.done) return;
    if (performance.now() >= LONGEST + (document.hidden ? 0 : 250)) lift();
    else setTimeout(check, 100);
  };
  setTimeout(check, LONGEST);
})();
`;

const sceneViewScript = `
try { if (sessionStorage.getItem("ar-scene-view")) document.documentElement.classList.add("scene-only"); } catch {}
`;

/*
  How much the machine can take, decided before the first paint so the page never has to change its look:
  - lite: a computer or phone with 4 GB of memory or less, or 4 cores or fewer (or one whose scene found it
    struggling earlier in this visit). The frosted glass is drawn without its live blur, the scenes draw 30
    times a second with less grass, and the photograph comes at its smaller size.
  - still: 2 GB or less, or the reader has asked their browser to save data. Each scene is a still picture of
    itself: nothing is drawn live at all.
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
  const mem = nav.deviceMemory || 8;
  const cores = nav.hardwareConcurrency || 8;
  const save = !!(nav.connection && nav.connection.saveData);
  let kept = false;
  try { kept = !!sessionStorage.getItem("ar-lite"); } catch {}
  const still = /[?&]still\\b/.test(ask) || mem <= 2 || save;
  if (still) root.setAttribute("data-still", "");
  if (still || kept || /[?&]lite\\b/.test(ask) || mem <= 4 || cores <= 4) root.setAttribute("data-lite", "");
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
  for (const e of ["pointermove", "pointerdown", "keydown", "wheel", "scroll", "touchstart"]) addEventListener(e, wake, { passive: true, capture: true });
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
  title: "Ayush Raj | Backend Engineer & Full Stack Developer",
  description:
    "Portfolio of Ayush Raj, Backend Engineer and Full Stack Developer focused on distributed systems and scalable architectures.",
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
        <script dangerouslySetInnerHTML={{ __html: hydrationSanitizerScript }} />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <script dangerouslySetInnerHTML={{ __html: sceneViewScript }} />
        <script dangerouslySetInnerHTML={{ __html: machineScript }} />
        <script dangerouslySetInnerHTML={{ __html: loaderScript }} />
      </head>
      <body
        suppressHydrationWarning
        className={`${dmSans.variable} ${kalam.variable} ${signature.variable} ${script.variable} ${jetBrainsMono.variable} bg-background font-sans text-foreground antialiased`}
      >
        <Loader />
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          enableColorScheme
          disableTransitionOnChange
          storageKey="theme"
        >
          <Warmup />
          <FaviconSync />
          <TouchHold />
          <HangingThemeToggle />
          <AmbientMusic />
          <SceneView />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
