import type { Metadata } from "next";
import { profile, projects, skillGroups, socialLinks } from "@/data/portfolio";

/* What search engines, chat previews and assistants are told about each page. Every line repeats something the
   page itself says; nothing is claimed here that a reader cannot find on it. */

export const SITE = "https://ayushraj.site";
export const HOME_TITLE = "Ayush Raj | Backend Engineer & Full Stack Developer";
export const HOME_DESCRIPTION =
  "Portfolio of Ayush Raj, Backend Engineer and Full Stack Developer focused on distributed systems and scalable architectures.";

type Page = { path: string; title?: string; description: string };

export const PAGES: Page[] = [
  { path: "/", description: HOME_DESCRIPTION },
  {
    path: "/projects",
    title: "Projects",
    description:
      "Selected work by Ayush Raj: WorkWizard, an AI-first job platform; AegisID, an OAuth2 and OpenID Connect service; and a real-time collaborative drawing app.",
  },
  {
    path: "/about",
    title: "About",
    description:
      "Ayush Raj is a software engineer in Noida, India, who builds backend systems that stay fast under load. Education, tools and a few proud moments.",
  },
  {
    path: "/experience",
    title: "Experience",
    description:
      "How Ayush Raj works: event-driven microservices, typed contracts and features carried end to end. Open to a first full-time role, with the résumé to read or download.",
  },
  {
    path: "/chat",
    title: "AyushGPT",
    description: "Ask AyushGPT, a small assistant that knows Ayush Raj's work: projects, skills, and how to get in touch.",
  },
  { path: "/contact", title: "Contact", description: "Get in touch with Ayush Raj: copy the email address, or write a postcard and send it from the page." },
];

// what a link to the site shows in a chat or a post: the name over the dark roots, drawn by the site itself
const SHARE = { url: "/brand/share.jpg", width: 1200, height: 630, alt: "Ayush Raj, Backend Engineer and Full Stack Developer: the name in white handwriting over dark roots with fire running along them" };

export function metaFor(page: Page): Metadata {
  const title = page.title ? `${page.title} | Ayush Raj` : HOME_TITLE;
  return {
    title: { absolute: title },
    description: page.description,
    alternates: { canonical: page.path },
    openGraph: { type: "website", siteName: "Ayush Raj", locale: "en_IN", url: page.path, title, description: page.description, images: [SHARE] },
    twitter: { card: "summary_large_image", title, description: page.description, images: [SHARE] },
  };
}

export const metaAt = (path: string) => metaFor(PAGES.find((page) => page.path === path)!);

const person = {
  "@type": "Person",
  "@id": `${SITE}/#ayush`,
  name: "Ayush Raj",
  url: SITE,
  jobTitle: "Software Engineer",
  description: HOME_DESCRIPTION,
  address: { "@type": "PostalAddress", addressLocality: "Noida", addressRegion: "Uttar Pradesh", addressCountry: "IN" },
  sameAs: socialLinks.map((link) => link.href),
  knowsAbout: skillGroups.filter((group) => group.title !== "Languages").flatMap((group) => group.skills),
};

export const homeData = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebSite", "@id": `${SITE}/#site`, url: SITE, name: "Ayush Raj", description: HOME_DESCRIPTION, inLanguage: "en", publisher: { "@id": person["@id"] } },
    { "@type": "ProfilePage", "@id": `${SITE}/#page`, url: SITE, name: HOME_TITLE, isPartOf: { "@id": `${SITE}/#site` }, mainEntity: { "@id": person["@id"] } },
    person,
  ],
};

export function projectData(slug: string) {
  const project = projects.find((item) => item.slug === slug)!;
  const url = `${SITE}/projects/${slug}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SoftwareSourceCode",
        "@id": `${url}#code`,
        name: project.cardTitle ?? project.title,
        description: project.description,
        url,
        codeRepository: project.githubUrl,
        keywords: project.tech.join(", "),
        author: { "@type": "Person", "@id": person["@id"], name: person.name, url: SITE },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: SITE },
          { "@type": "ListItem", position: 2, name: "Projects", item: `${SITE}/projects` },
          { "@type": "ListItem", position: 3, name: project.cardTitle ?? project.title, item: url },
        ],
      },
    ],
  };
}

/** the site in plain words, for assistants that ask for /llms.txt */
export function plainWords() {
  const link = (path: string, name: string, text: string) => `- [${name}](${SITE}${path}): ${text}`;
  return [
    "# Ayush Raj",
    "",
    `> ${HOME_DESCRIPTION}`,
    "",
    `Based in ${profile.city}, India. Open to a first full-time role.`,
    "",
    "## Pages",
    "",
    ...PAGES.filter((page) => page.title).map((page) => link(page.path, page.title!, page.description)),
    "",
    "## Projects",
    "",
    ...projects.map((project) => link(`/projects/${project.slug}`, project.cardTitle ?? project.title, project.description)),
    "",
    "## Elsewhere",
    "",
    ...socialLinks.map((item) => `- [${item.label}](${item.href})`),
    `- [Résumé (PDF)](${SITE}${profile.resumePath})`,
    "",
  ].join("\n");
}
