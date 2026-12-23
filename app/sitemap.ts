import type { MetadataRoute } from "next";
import { projects } from "@/data/portfolio";
import { PAGES, SITE } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [...PAGES.map((page) => page.path), ...projects.map((project) => `/projects/${project.slug}`)].map((path) => ({
    url: path === "/" ? SITE : `${SITE}${path}`,
  }));
}
