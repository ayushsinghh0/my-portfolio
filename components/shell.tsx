"use client";

import { useEffect, useInsertionEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Navbar } from "@/components/navbar";
import { SceneBackdrop } from "@/components/scene-backdrop";
import { PremiumMotionController } from "@/components/ui/premium-motion-controller";
import { PAGE_SCENE, pageOf, stillOf } from "@/components/page-name";

/*
  What every page shares: the navigation and the scenery behind the words. It sits in the layout, once, so going
  from page to page neither builds them again (the night scenery keeps burning, a phone is spared a second or two
  of work) nor downloads their code again with every page.
*/

const PAGES = ["/", "/projects", "/about", "/experience", "/chat", "/contact"];

/*
  The other pages, fetched ahead so they open at once. Next would start on them the moment their links are on
  screen, which on a phone is while the first page is still arriving: here they wait until the page is open and
  quiet, then come one at a time. A link that is touched (or pointed at) is fetched at once. A reader saving data,
  or on a very slow line, is sent only what they ask for.
*/
function useFetchAhead(pathname: string) {
  const router = useRouter();
  useEffect(() => {
    const seen = new Set<string>([pathname]);
    const fetchPage = (href: string) => {
      if (seen.has(href)) return;
      seen.add(href);
      router.prefetch(href);
    };
    const onPoint = (event: Event) => {
      const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>("a[href^='/']");
      const href = link?.getAttribute("href");
      if (href && link?.target !== "_blank" && !/\.\w+$/.test(href)) fetchPage(href);
    };
    window.addEventListener("pointerdown", onPoint, { passive: true });
    window.addEventListener("pointerover", onPoint, { passive: true });

    const line = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    const sparing = !!line?.saveData || /2g/.test(line?.effectiveType ?? "");
    let timer = 0;
    const waiting = sparing ? [] : PAGES.filter((page) => page !== pathname);
    const next = () => {
      const page = waiting.shift();
      if (!page) return;
      const go = () => {
        fetchPage(page);
        timer = window.setTimeout(next, 350);
      };
      if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(go, { timeout: 2000 });
      else go();
    };
    const begin = () => {
      timer = window.setTimeout(() => {
        // the picture of this page's light scene too, so switching to the light theme shows it at once
        const root = document.documentElement;
        if (!sparing && root.hasAttribute("data-poster") && root.classList.contains("dark")) new Image().src = stillOf(pageOf(pathname));
        next();
      }, 1600);
    };
    const loading = document.documentElement.hasAttribute("data-loading");
    if (loading) window.addEventListener("warm-done", begin, { once: true });
    else if (document.readyState === "complete") begin();
    else window.addEventListener("load", begin, { once: true });
    return () => {
      waiting.length = 0;
      window.clearTimeout(timer);
      window.removeEventListener("warm-done", begin);
      window.removeEventListener("load", begin);
      window.removeEventListener("pointerdown", onPoint);
      window.removeEventListener("pointerover", onPoint);
    };
  }, [pathname, router]);
}

export function Shell() {
  const pathname = usePathname();
  const page = pageOf(pathname);
  // the stylesheet asks which page is open through this mark (the head script sets it for the first one). Set
  // before anything measures the new page, so the page is styled once and not twice.
  useInsertionEffect(() => {
    document.documentElement.dataset.page = page;
  }, [page]);
  useFetchAhead(pathname);

  return (
    <>
      <PremiumMotionController />
      <SceneBackdrop kind={PAGE_SCENE[page]} />
      <Navbar />
    </>
  );
}
