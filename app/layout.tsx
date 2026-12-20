import type { Metadata, Viewport } from "next";
import { DM_Sans, Fraunces, JetBrains_Mono, Kalam, Instrument_Serif, Sacramento, Unbounded } from "next/font/google";
import { HangingThemeToggle } from "@/components/hanging-theme-toggle";
import { AmbientMusic } from "@/components/ambient-music";
import { Preloader } from "@/components/preloader";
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

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const unbounded = Unbounded({
  variable: "--font-unbounded",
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

  const applyTheme = (theme) => {
    classList.remove("light", "dark");
    classList.add(theme);
    root.style.colorScheme = theme;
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

// the loading counter shows once a visit: mark the page before it paints, so it never flashes
const preloadScript = `
try { if (!sessionStorage.getItem("ar-loaded")) document.documentElement.setAttribute("data-preload", ""); } catch {}
try { if (sessionStorage.getItem("ar-scene-view")) document.documentElement.classList.add("scene-only"); } catch {}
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
};

// Both themes are the site's own, so a phone's "force dark" has nothing to repaint. The page may draw under
// a notch (viewport-fit: cover) and keeps clear of it with safe-area insets in the stylesheet.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "dark light",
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
        <script dangerouslySetInnerHTML={{ __html: preloadScript }} />
      </head>
      <body
        suppressHydrationWarning
        className={`${dmSans.variable} ${kalam.variable} ${signature.variable} ${script.variable} ${jetBrainsMono.variable} ${fraunces.variable} ${unbounded.variable} bg-background font-sans text-foreground antialiased`}
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          enableColorScheme
          disableTransitionOnChange
          storageKey="theme"
        >
          <Preloader />
          <HangingThemeToggle />
          <AmbientMusic />
          <SceneView />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
