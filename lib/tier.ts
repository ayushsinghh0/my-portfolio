/*
  How much a machine is asked to do is decided in the page's head, before the first paint (machineScript in
  app/layout.tsx): "high", "mid" (data-lite) or "low" (data-lite and data-still). What a browser says about a
  machine is only a guess, so anything that finds it struggling can lower it, for the rest of the visit. It is
  never raised again: a page that keeps changing its mind is worse than a slightly plainer one.
*/
export type Tier = "high" | "mid" | "low";

const ORDER: Tier[] = ["low", "mid", "high"];

export function lowerTier(to: Exclude<Tier, "high">) {
  const root = document.documentElement;
  const at = (root.dataset.tier as Tier | undefined) ?? "high";
  if (ORDER.indexOf(to) >= ORDER.indexOf(at)) return;
  root.dataset.tier = to;
  root.setAttribute("data-lite", "");
  root.setAttribute("data-poster", "");
  if (to === "low") root.setAttribute("data-still", "");
  try {
    sessionStorage.setItem("ar-tier", to);
  } catch {}
}
