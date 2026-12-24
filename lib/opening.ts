/*
  The opening: the page stands behind a blur with a count from 1 to 100 until all of it is ready and runs evenly, so
  nothing is ever built, and nothing stutters, under a reader's hand. The count is kept by a small script in the head
  of the page (app/layout.tsx), which works before any of this has arrived; the scenery reports to it through here.

  While it is up nobody can touch the page or see it move. So whatever has to be built then is built as fast as the
  machine can, rather than in the small careful pieces it is cut into once a page is in use.
*/
export type OpeningPart = "scene" | "roots" | "hands";

type Opener = Window & { __opening?: (part: OpeningPart, share: number) => void };

export const isOpening = () => document.documentElement.dataset.opening === "1";

/** how much of a part is ready, 0 to 1 */
export const report = (part: OpeningPart, share: number) => (window as Opener).__opening?.(part, share);

/** Run something once the page has opened (at once, if it is open). Returns a function that calls it off. */
export function whenOpened(run: () => void): () => void {
  if (!isOpening()) {
    run();
    return () => {};
  }
  window.addEventListener("opened", run, { once: true });
  return () => window.removeEventListener("opened", run);
}
