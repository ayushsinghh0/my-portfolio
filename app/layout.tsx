import type { Metadata, Viewport } from "next";
import { DM_Sans, JetBrains_Mono, Kalam, Instrument_Serif, Sacramento } from "next/font/google";
import { HangingThemeToggle } from "@/components/hanging-theme-toggle";
import { AmbientMusic } from "@/components/ambient-music";
import { FaviconSync } from "@/components/brand-mark";
import { TouchHold } from "@/components/touch-hold";
import { SceneView } from "@/components/scene-view";
import { ThemeProvider } from "@/components/providers/theme-provider";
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
      </head>
      <body
        suppressHydrationWarning
        className={`${dmSans.variable} ${kalam.variable} ${signature.variable} ${script.variable} ${jetBrainsMono.variable} bg-background font-sans text-foreground antialiased`}
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          enableColorScheme
          disableTransitionOnChange
          storageKey="theme"
        >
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
