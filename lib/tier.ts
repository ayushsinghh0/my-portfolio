/*
  How much a machine is asked to do is decided in the page's head, before the first paint (machineScript in
  app/layout.tsx): "high", "mid" (data-lite) or "low" (data-lite and data-still). What a browser says about a
  machine is only a guess, so anything that finds it struggling can lower it. It is not raised again while the page is
  open: one that keeps changing its mind is worse than a slightly plainer one. What a scene has measured is remembered
  for the visit; that the first seconds were slow is not, as the machine may only have been busy (keep).
*/
export type Tier = "high" | "mid" | "low";

const ORDER: Tier[] = ["low", "mid", "high"];

/** a computer that opened the page with time to spare (lib/when-quiet.ts); remembered for the visit */
export function markRoom() {
  try {
    sessionStorage.setItem("ar-room", "1");
  } catch {}
}

export function hasRoom() {
  try {
    return sessionStorage.getItem("ar-room") === "1" && !document.documentElement.hasAttribute("data-lite");
  } catch {
    return false;
  }
}

export function lowerTier(to: Exclude<Tier, "high">, keep = true) {
  const root = document.documentElement;
  const at = (root.dataset.tier as Tier | undefined) ?? "high";
  if (ORDER.indexOf(to) >= ORDER.indexOf(at)) return;
  root.dataset.tier = to;
  root.setAttribute("data-lite", "");
  root.setAttribute("data-poster", "");
  if (to === "low") root.setAttribute("data-still", "");
  if (!keep) return;
  try {
    sessionStorage.setItem("ar-tier", to);
  } catch {}
}
