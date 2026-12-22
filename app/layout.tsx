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
import { Shell } from "@/components/shell";
import { PAGE_RULE, PAGE_SCENE } from "@/components/page-name";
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
  A phone's is short: it has no hovers to prepare, so its page is drawn beneath the screen from the first moment,
  as it arrives, and the screen lifts as soon as that page is whole and answers a finger.
  lost: how late timers have run so far, added up: the machine's own speed, as the tier's second opinion. Timers,
  and not frames, as frames also wait for the stylesheet, and a quick phone on a slow line is not a slow phone.
  A computer's screen lifts when the page beneath is truly drawn (LONGEST at the latest), as a busy one takes a
  second or two longer over that than its scripts can tell.
  tone: the screen keeps the colours it started in while the warm-up switches the theme beneath it.
*/
const loaderScript = `
(() => {
  const root = document.documentElement;
  try { if (sessionStorage.getItem("ar-warm")) return; } catch (e) { return; }
  root.setAttribute("data-loading", "");
  root.setAttribute("data-tone", root.classList.contains("dark") ? "dark" : "light");
  const touch = matchMedia("(pointer: coarse)").matches;
  const SHORTEST = touch ? 900 : 1500, LONGEST = touch ? 3500 : 3950;
  const W = (window.__warm = { goal: 0, soft: touch ? 40 : 14, since: 0, ready: false, done: false, scenes: false, touch, lost: 0 });
  if (touch) root.setAttribute("data-warm", "frame page");
  let el = null, step = null;
  W.at = (goal, soft, label) => {
    W.goal = Math.max(W.goal, goal);
    W.soft = Math.max(W.soft, soft);
    W.since = performance.now();
    step = step || document.querySelector("#loader .loader-step");
    if (label && step) step.textContent = label;
  };
  W.finish = () => { W.ready = true; };
  // only the wheels that turn are touched; a phone turns them a dozen times a second at most, as every turn is
  // time taken from the page starting up beneath
  let wheels = null, line = null, drawn = -1, drawnAt = 0;
  const at = [0, 0, 0];
  const show = (v, now) => {
    if (!line) {
      el = el || document.getElementById("loader");
      line = el && el.querySelector(".loader-line");
      if (!line) return;
      wheels = el.querySelectorAll(".loader-wheel > span");
    }
    if (v < 100 && (v === drawn || (touch && now - drawnAt < 85))) return;
    drawn = v;
    drawnAt = now;
    const n = Math.floor(v);
    [n >= 100 ? 1 : 0, Math.floor(n / 10) % 10, n % 10].forEach((d, i) => {
      if (at[i] === d) return;
      at[i] = d;
      wheels[i].style.translate = "0 " + d * -1.16 + "em";
    });
    line.style.scale = (v / 100).toFixed(3) + " 1";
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
  // a phone still fetching the page's code waits a little longer for it: lifted without it, the page would not
  // answer a finger
  const last100 = () => (touch && !W.goal ? 4200 : LONGEST);
  let shown = 0, last = 0, full = 0;
  const tick = (now) => {
    if (W.done) return;
    const real = last ? (now - last) / 1000 : 0.016;
    const dt = Math.min(0.1, real);
    last = now;
    if (now >= last100()) W.ready = true;
    const even = (100 * now) / SHORTEST;
    const creep = W.goal + (W.soft - W.goal) * (1 - Math.exp(-(now - W.since) / 800));
    const target = Math.min(even, W.ready ? 100 : Math.min(99, creep));
    // once everything is done it runs out the rest in a moment, however slowly frames come
    if (W.ready && even >= 100) shown = Math.min(100, shown + Math.max((100 - shown) * Math.min(1, real * 9), real * 180));
    else if (target > shown) shown = Math.min(target, shown + Math.max((target - shown) * Math.min(1, dt * 5), dt * 8));
    show(shown, now);
    if (shown >= 100) {
      full = full || now;
      if (now - full > 70) return lift();
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  let due = performance.now() + 50;
  const beat = () => {
    const now = performance.now();
    if (now - due > 40) W.lost += now - due;
    due = now + 50;
    if (!W.done) setTimeout(beat, 50);
  };
  setTimeout(beat, 50);
  // a tab opened in the background draws no frames: its screen still lifts on time, and so does one whose
  // frames come slowly, so the screen and its 0.8 s curtain are gone by five seconds whatever happens
  const check = () => {
    if (W.done) return;
    if (performance.now() >= last100() + (document.hidden ? 0 : 250)) lift();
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
  - high: everything.
  - mid (data-lite): 4 GB of memory or less, or a computer with 4 cores or fewer. The frosted glass is drawn
    without its live blur, the scenes draw 30 times a second with less grass, and rest while a phone is scrolled.
  - low (data-lite and data-still): 2 GB or less, a phone with 2 cores, or a reader saving data (or on a very slow
    line). Each light scene is a sharp still of itself: nothing is drawn live but the quiet night sky.
  The memory a browser reports is rounded (a 6 GB phone says 4, a 3 GB one 2 or 4), and Safari and Firefox do not
  say at all; Safari also gives every iPhone 2 cores, so on a phone the cores count only beside a known memory.
  What a machine says is therefore only the first guess. Behind the loading screen a phone's own speed is
  measured (components/warmup.tsx), a scene that cannot keep its pace says so (lib/stage-host.ts), and either can
  lower the tier for the rest of the visit (lib/tier.ts, kept in sessionStorage).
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
  const low = sparing || kept === "low" || /[?&]still\\b/.test(ask) || (memory && memory <= 2) || (touch && cores && cores <= 2);
  const mid = low || kept === "mid" || /[?&]lite\\b/.test(ask) || (memory && memory <= 4) || (cores && cores <= 4);
  root.dataset.tier = low ? "low" : mid ? "mid" : "high";
  if (mid) root.setAttribute("data-lite", "");
  if (low) root.setAttribute("data-still", "");
  const page = (root.dataset.page = ${PAGE_RULE});
  root.setAttribute("data-poster", "");
  if (!root.classList.contains("dark")) {
    const early = document.createElement("link");
    early.rel = "preload";
    early.as = "image";
    early.href = "/posters/" + ${JSON.stringify(PAGE_SCENE)}[page] + "-still-" + (innerWidth * 4 >= innerHeight * 7 ? "w" : innerWidth * 5 >= innerHeight * 4 ? "l" : "p") + ".webp";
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
          storageKey="theme"
        >
          <Warmup />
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
