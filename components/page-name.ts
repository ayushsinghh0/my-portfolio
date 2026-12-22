/** the site's pages by name, from the address; PAGE_RULE is the same rule for the head script (app/layout.tsx) */
export type PageName = "home" | "about" | "chat" | "contact" | "experience" | "projects" | "lost";

const NAMES = ["about", "chat", "contact", "experience", "projects"] as const;

export function pageOf(pathname: string): PageName {
  const first = pathname.split("/")[1] ?? "";
  if (!first) return "home";
  if (first === "account") return "about";
  return NAMES.find((name) => name === first) ?? "lost";
}

/** the light scene behind each page */
export const PAGE_SCENE: Record<PageName, "bloom" | "meadow" | "peak" | "road" | "hill" | "valley"> = {
  home: "bloom",
  about: "meadow",
  chat: "peak",
  contact: "road",
  experience: "hill",
  projects: "valley",
  lost: "road",
};

/** a sharp still of a scene, in the shape nearest the window's (the stylesheet shows the same file, and the
    script in app/layout.tsx asks for it early): w for a laptop or desktop window, l sideways, p upright.
    Home has one for each of its flowers (components/flower-picker.tsx). */
export const stillOf = (page: PageName, flower = Number(document.documentElement.dataset.flower) || 0) => {
  const { innerWidth: w, innerHeight: h } = window;
  return `/posters/${PAGE_SCENE[page]}${page === "home" && flower ? `-${flower}` : ""}-still-${w * 4 >= h * 7 ? "w" : w * 5 >= h * 4 ? "l" : "p"}.webp`;
};

export const PAGE_RULE = `((first) => !first ? "home" : first === "account" ? "about" : ${JSON.stringify(NAMES)}.includes(first) ? first : "lost")(location.pathname.split("/")[1])`;
