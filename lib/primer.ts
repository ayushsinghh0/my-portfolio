import { isOpening, report } from "@/lib/opening";
import { judge, whenQuiet, whenSomeoneStirs } from "@/lib/when-quiet";

/*
  The first time a browser draws a new kind of thing (a glow under a card, a masked logo, the light theme's
  shadows) its graphics chip has to be prepared for it, a tenth of a second each, and the whole page stands still
  meanwhile: that was a hitch on the first card hovered and half a second on the first switch of the light.

  So once the page is up and the reader's hand rests, a copy of it is drawn where nobody can see it: in a frame of
  the same size over the page, without scripts, all but transparent. Its cards are hovered, its light is switched,
  and then it is thrown away. Nothing of the page itself is touched. A hand that moves puts the next step off.
  It goes one small piece at a time, with frames for the scenery in between: all the cards at once stopped every
  frame on the screen for most of a second.

  On a first visit the page is still behind its opening (lib/opening.ts), and there no copy is needed for the hovers:
  the page itself is hovered under the blur, one of each kind of thing on it, whichever page it is (primeHere). That
  is the surest rehearsal, as a copy is drawn a little differently and leaves some of the preparing undone.

  The other pages have things of their own to be prepared for, and the first click to one of them stood still a sixth of a
  second. So on the very first visit those that take the longest are drawn as well, from their own markup and without
  their scripts or scenery (primeNext).

  Only on a computer with power to spare: a phone has no hovers, and a modest machine is better left alone. What a phone
  does have is the menu at its top and the switch of the light, and both are done once behind the opening (primeMenu, and
  a copy of the page as above; a modest phone only opens the menu). A computer can also be quick
  as the page opens and busy a second later, so it is judged again first, and writing the copy, a few thousandths of a
  second's work, is timed: one that takes long over it is never asked to draw it.
*/
const QUICK = 30;
// behind the opening the copy may take longer to write, but the whole of it no longer than this
const QUICK_UNSEEN = 150;
const LONGEST_UNSEEN = 2500;
// (the pages of primeNext have this much on top of it)
const LONGEST_NEXT = 1500;
// (and a machine that takes longer than this over one of them is not asked for the others)
const SLOW_NEXT = 600;
const NEXT = ["/projects", "/about", "/contact"];
const NEXT_KEY = "ar-primed-next";
const MENU_KEY = "ar-primed-menu";
const HOVER = "primed-hover";
// (each page has things of its own to hover, and is remembered for itself)
const keyOf = () => "ar-primed-" + (document.documentElement.dataset.page ?? "");
// a browser keeps what it has prepared on disk, so once a fortnight is enough
const KEPT = 14 * 864e5;
const STIRS = ["pointermove", "pointerdown", "wheel", "scroll", "keydown"] as const;

/** every :hover rule of the page's stylesheets again, with a class in place of :hover */
function hoverRules() {
  const out: string[] = [];
  const walk = (rules: CSSRuleList, wrap: (css: string) => string) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSStyleRule) {
        if (rule.selectorText.includes(":hover")) out.push(wrap(`${rule.selectorText.replace(/:hover/g, "." + HOVER)}{${rule.style.cssText}}`));
      } else if (rule instanceof CSSMediaRule) walk(rule.cssRules, (css) => wrap(`@media ${rule.conditionText}{${css}}`));
      else if (rule instanceof CSSSupportsRule) walk(rule.cssRules, (css) => wrap(`@supports ${rule.conditionText}{${css}}`));
      else if ("cssRules" in rule) walk((rule as CSSGroupingRule).cssRules, wrap);
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      walk(sheet.cssRules, (css) => css);
    } catch {}
  }
  return out.join("\n");
}

const remember = (key: string) => {
  try {
    localStorage.setItem(key, String(Date.now()));
  } catch {}
};

const frames = (n: number) =>
  new Promise<void>((resolve) => {
    // a few frames in a row on time: what was just shown has been drawn
    let last = 0;
    let even = 0;
    const began = performance.now();
    const tick = (now: number) => {
      if (last) even = now - last < 40 ? even + 1 : 0;
      last = now;
      if (even >= n || now - began > 2500) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

/** Behind the opening: one of each thing on this page that answers to a pointer, hovered in turn for a frame or two, the
 *  cards first. */
async function primeHere(late: () => boolean, done: (share: number) => void) {
  const rules = hoverRules();
  const seen = (el: Element) => {
    const box = el.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && box.bottom > 0 && box.right > 0 && box.top < window.innerHeight && box.left < window.innerWidth;
  };
  const kinds = new Set<Element>(document.querySelectorAll("main .home-grid > *"));
  // what stands before each .primed-hover in the rules is what has to be hovered for it
  for (const [, before] of rules.matchAll(/(?:^|[{},])\s*([^{},()]+)\.primed-hover/g)) {
    try {
      const el = Array.from(document.querySelectorAll(before.trim())).find(seen);
      if (el) kinds.add(el);
    } catch {}
  }
  const list = Array.from(kinds).filter((el) => seen(el) && !el.closest("#opening"));
  const style = document.createElement("style");
  // nothing eases in or waits its turn: what a hover brings has to be there in the frame it is given
  style.textContent = rules + "\nmain *,main *::before,main *::after,.gpt-dock *{transition:none!important;animation-delay:0s!important}[data-nudged]{translate:.4px .3px!important}";
  document.head.append(style);
  const hover = (el: Element, on: boolean) => {
    for (let up: Element | null = el; up; up = up.parentElement) up.classList.toggle(HOVER, on);
    if (el.matches(".premium-interactive")) el.toggleAttribute("data-near", on);
  };
  const nudged = new Set<Element>();
  try {
    for (const [i, el] of list.entries()) {
      if (late()) return;
      hover(el, true);
      await painted();
      // a card moves as it is hovered, and what lies between two pixels is drawn another way than what stands still
      const card = el.closest(".home-grid > *, .pj-card:first-child");
      if (card && !nudged.has(card)) {
        nudged.add(card);
        card.toggleAttribute("data-nudged", true);
        await painted();
        card.toggleAttribute("data-nudged", false);
      }
      hover(el, false);
      done(i / list.length);
    }
    await painted();
  } finally {
    style.remove();
  }
}

/** the markup of the other pages, asked for early: it comes in while the scenery is built. Over a slow line it is done
 *  without, as nobody should wait for it. */
const fetchNext = () =>
  NEXT.filter((path) => path !== location.pathname).map((path) =>
    fetch(path, { priority: "low", headers: { accept: "text/html" }, signal: AbortSignal.timeout?.(LONGEST_UNSEEN) })
      .then((answer) => (answer.ok ? answer.text() : ""))
      .then((html) => ({ path, html }))
      .catch(() => ({ path, html: "" })),
  );

/** Behind the opening: each of those pages laid out and drawn once in a frame of the page's size, all but transparent. */
async function primeNext(pages: ReturnType<typeof fetchNext>, late: () => boolean, done: (share: number) => void) {
  const root = document.documentElement;
  for (const [i, page] of pages.entries()) {
    const { path, html } = await page;
    if (late()) return;
    if (!html) continue;
    const began = performance.now();
    const copy = new DOMParser().parseFromString(html, "text/html");
    copy.querySelectorAll("script, noscript, iframe, canvas, link[rel*=preload], .stage, .starfield, #opening").forEach((el) => el.remove());
    for (const { name, value } of Array.from(root.attributes)) if (!/^data-(first|opening|page)$/.test(name)) copy.documentElement.setAttribute(name, value);
    copy.documentElement.dataset.page = path.slice(1);
    const still = copy.createElement("style");
    still.textContent = "*,*::before,*::after{animation:none!important;transition:none!important}.jt-reveal.jt-reveal,[data-reveal]{opacity:1!important}";
    copy.head.append(still);
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0;opacity:.004;pointer-events:none;z-index:1";
    const loaded = new Promise((resolve) => {
      frame.onload = resolve;
      window.setTimeout(resolve, 1200);
    });
    frame.srcdoc = "<!doctype html>" + copy.documentElement.outerHTML;
    document.body.append(frame);
    await loaded;
    await painted();
    // what lies just below is drawn in advance once the page is really opened, so it is wanted as well
    frame.contentWindow?.scrollTo(0, window.innerHeight * 0.7);
    await painted();
    await painted();
    frame.remove();
    done((i + 1) / pages.length);
    if (performance.now() - began > SLOW_NEXT) break;
  }
  if (!late()) remember(NEXT_KEY);
}

/** what was just shown is on its way to the screen */
const painted = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

async function prime(rested: () => Promise<void>, stopped: () => boolean) {
  const root = document.documentElement;
  const key = keyOf();
  const began = performance.now();
  const copy = root.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("script, noscript, iframe, canvas, link[rel=preload], next-route-announcer").forEach((el) => el.remove());
  copy.removeAttribute("data-first");
  copy.removeAttribute("data-opening");
  const still = document.createElement("style");
  still.textContent = "*,*::before,*::after{animation:none!important;transition:none!important}" + hoverRules();
  copy.querySelector("head")?.append(still);
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0;opacity:.004;pointer-events:none;z-index:2147483000";
  frame.srcdoc = "<!doctype html>" + copy.outerHTML;
  if (performance.now() - began > (isOpening() ? QUICK_UNSEEN : QUICK)) return;
  const loaded = new Promise((resolve) => {
    frame.onload = resolve;
    window.setTimeout(resolve, 3000);
  });
  document.body.append(frame);
  try {
    await loaded;
    const doc = frame.contentDocument;
    if (!doc) return;
    const page = doc.documentElement;
    const all = (selector: string) => Array.from(doc.querySelectorAll<HTMLElement>(selector));
    // each card, and one of everything that comes in rows
    const cards = [...all("main .home-grid > *"), ...[".dock a", ".rail a", ".bulb-toggle", ".gpt-dock", ".flower-pick"].flatMap((one) => all(one).slice(0, 1))];
    const set = (els: Iterable<Element>, on: boolean) => {
      for (const el of els) el.classList.toggle(HOVER, on);
    };
    const above = (el: Element) => {
      const out: Element[] = [];
      for (let up = el.parentElement; up; up = up.parentElement) out.push(up);
      return out;
    };
    const blocks = [...new Set([...cards, ...all(".intro, .side-dock, .rail, .view-dock, .music-dock, .stage")])];
    const hide = (els: HTMLElement[], on: boolean) => els.forEach((el) => (el.style.visibility = on ? "hidden" : ""));
    // a card under the pointer with only itself on show, then what is in it, a part at a time; the cards round it
    // step back last
    const touch = (card: HTMLElement) => {
      const parts = Array.from(card.querySelectorAll<HTMLElement>(card.children.length > 1 ? ":scope > *" : ":scope > * > *")).filter((el) => !el.parentElement?.closest("svg"));
      return [
        () => {
          hide(blocks, true);
          hide(parts, true);
          card.style.visibility = "visible";
          set([card, ...above(card), ...card.querySelectorAll("*")], true);
        },
        ...parts.map((el) => () => (el.style.visibility = "visible")),
        () => hide(blocks, false),
        () => {
          hide(parts, false);
          set([card, ...above(card), ...card.querySelectorAll("*")], false);
        },
      ];
    };
    const light = () => {
      const dark = !page.classList.contains("dark");
      page.classList.toggle("dark", dark);
      page.classList.toggle("light", !dark);
      page.style.colorScheme = dark ? "dark" : "light";
    };
    // behind the opening the page itself has just been hovered (primeHere): only the light is left, in one go
    const unseen = isOpening();
    const steps: (() => void)[] = unseen
      ? [light]
      : [
          ...cards.flatMap(touch),
          () => {
            hide(blocks, true);
            light();
          },
          ...blocks.map((el) => () => (el.style.visibility = "")),
        ];
    await (unseen ? painted() : frames(4));
    for (const step of steps) {
      await rested();
      if (stopped()) return;
      step();
      await (unseen ? painted() : frames(1));
    }
    remember(key);
  } finally {
    frame.remove();
  }
}

/** The one thing under every first touch, a card's or the lamp's: the soft round wash of colour, whose shading takes a
 *  tenth of a second or two to prepare. A thumbnail of it is drawn in a corner, too faint to be seen, as soon as the
 *  page is quiet; small enough not to wait for a sign of a hand, as the rehearsal does. With it the ways a layer is laid on the
 *  screen while it moves or tilts, which are not the ways of one that stands straight, and each has to be prepared as
 *  well: half there, cut to round corners, and a group of layers so. What is next to nothing is left out by the browser, so
 *  behind the opening they are drawn in earnest, under its cover. Returns a function that takes it away. */
function drawWash() {
  const unseen = isOpening();
  const corner = `position:fixed;left:0;bottom:0;width:24px;height:24px;border-radius:8px;pointer-events:none;z-index:${unseen ? 1 : 2147483000};`;
  const grey = `rgba(127,127,127,${unseen ? 0.3 : 0.012})`;
  const cut = corner + "overflow:hidden;";
  const tilted = "position:absolute;inset:2px;transform:rotate(3deg);will-change:transform;";
  const layer = (css: string, inside = "") => `<i style="${css}">${inside}</i>`;
  const faint = layer(tilted + `background:radial-gradient(circle at 40% 40%,${grey},transparent 74%)`);
  const wash = document.createElement("i");
  wash.setAttribute("aria-hidden", "true");
  // (these two on the move: only then are they laid on the screen as they are)
  const larger = `<i class="wash-moves" style="position:absolute;width:60px;height:50px;background:${grey}">.</i>`;
  const plain = `<i class="wash-moves" style="position:absolute;inset:0;background:${grey}"></i>`;
  wash.innerHTML = [
    layer(corner + "opacity:.004;will-change:opacity;background:radial-gradient(circle at 40% 40%,rgba(255,255,255,.5),transparent 74%)"),
    // half there: a group, and a single layer in a frame
    layer(corner + "transform:rotate(3deg);will-change:opacity,transform;opacity:.5;background:" + grey, "."),
    layer(corner + "border-radius:0;overflow:hidden;opacity:.5;will-change:opacity", larger),
    // cut to round corners: the same two, and the group half there
    layer(cut, faint),
    layer(cut, larger),
    layer(cut, plain),
    layer(cut, layer("position:absolute;inset:0;transform:translate(.4px,.3px);opacity:.5;will-change:opacity,transform;background:" + grey, ".")),
    // a thin frost, and a shadow that follows a shape
    layer(corner + "backdrop-filter:blur(2px)"),
    layer(corner + "filter:drop-shadow(0 1px 1px rgba(0,0,0,.2));will-change:filter;background:" + grey, "."),
  ].join("");
  document.body.append(wash);
  for (const el of wash.querySelectorAll(".wash-moves"))
    el.animate([{ transform: "scale(1)" }, { transform: "translate(4.3px,2.7px) scale(1.1)" }], { duration: 2000, iterations: Infinity, direction: "alternate" });
  const away = () => wash.remove();
  if (!unseen) window.setTimeout(away, 700);
  return away;
}

/** Behind the opening of a phone: its menu, which is already there but hidden (Presence in components/ui/motion.tsx),
 *  comes in as it does under a finger. */
async function primeMenu() {
  const bar = document.querySelector<HTMLElement>(".mnav");
  const parts = [document.querySelector(".mnav-scrim"), document.getElementById("mnav-menu")];
  if (!bar || parts.some((el) => !el)) return;
  const solid = bar.dataset.solid;
  bar.dataset.solid = "true";
  // (it goes as it came when the movement is over, whatever happens meanwhile)
  const runs = parts.map((el) =>
    el!.animate([{ visibility: "visible", opacity: 0.2, transform: "scale(0.94)" }, { visibility: "visible", opacity: 1, transform: "none", offset: 0.6 }, { visibility: "visible", opacity: 1, transform: "none" }], 110),
  );
  await Promise.all(runs.map((run) => run.finished)).catch(() => {});
  if (solid) bar.dataset.solid = solid;
}

/** Do it once in a browser: behind the opening, or else when the page has settled and a mouse has moved on it, as until
 *  then no hover is coming. Returns a function that calls it off. */
export function primeWhenQuiet() {
  const root = document.documentElement;
  const ready = () => report("hands", 1);
  const isKept = (key: string) => {
    try {
      return Date.now() - Number(localStorage.getItem(key)) < KEPT;
    } catch {
      return false;
    }
  };
  if (isOpening() && window.matchMedia("(max-width: 767px) and (pointer: coarse)").matches && !isKept(MENU_KEY)) {
    let gone = false;
    const timer = window.setTimeout(() => {
      judge();
      const began = performance.now();
      const late = () => gone || !isOpening() || performance.now() - began > LONGEST_UNSEEN;
      void primeMenu()
        .then(() => {
          remember(MENU_KEY);
          report("hands", 0.4);
          if (!late() && !root.hasAttribute("data-lite")) return prime(() => Promise.resolve(), late);
        })
        .catch(() => {})
        .then(ready);
    }, 120);
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
  }
  if (isKept(keyOf()) || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    ready();
    return () => {};
  }
  let off = false;
  if (isOpening()) {
    const timer = window.setTimeout(() => {
      judge();
      if (off || root.hasAttribute("data-lite")) return ready();
      const away = drawWash();
      // a page that has opened meanwhile (it took too long) is not to be worked on under the reader's hand
      const began = performance.now();
      const key = keyOf();
      const gone = () => off || !isOpening();
      const late = () => gone() || performance.now() - began > LONGEST_UNSEEN;
      const next = isKept(NEXT_KEY) ? null : fetchNext();
      void primeHere(late, (share) => report("hands", share * (next ? 0.55 : 0.8)))
        .then(() => (late() ? undefined : prime(() => Promise.resolve(), late)))
        .then(() => next && primeNext(next, () => gone() || performance.now() - began > LONGEST_UNSEEN + LONGEST_NEXT, (share) => report("hands", 0.6 + share * 0.35)))
        // what there was no time for is not worth holding up every visit again
        .then(() => gone() || remember(key))
        .catch(() => {})
        .then(() => {
          away();
          ready();
        });
    }, 60);
    return () => {
      off = true;
      window.clearTimeout(timer);
    };
  }
  let last = performance.now();
  let timer = 0;
  const onStir = () => {
    last = performance.now();
  };
  STIRS.forEach((type) => window.addEventListener(type, onStir, { capture: true, passive: true }));
  const rested = () =>
    new Promise<void>((resolve) => {
      const look = () => {
        if (off || (performance.now() - last > 700 && !document.hidden)) resolve();
        else timer = window.setTimeout(look, 200);
      };
      look();
    });
  const end = () => STIRS.forEach((type) => window.removeEventListener(type, onStir, true));
  let settle = () => {};
  const wash = whenQuiet(drawWash, { light: true });
  const cancel = whenSomeoneStirs(() => (settle = whenQuiet(() => {
    // the scenery starts at the same moment: let it have its first second
    timer = window.setTimeout(() => {
      void rested()
        .then(() => {
          judge();
          if (!off && !root.hasAttribute("data-lite")) return prime(rested, () => off);
        })
        .catch(() => {})
        .then(end);
    }, 1600);
  })));
  return () => {
    off = true;
    wash();
    cancel();
    settle();
    window.clearTimeout(timer);
    end();
  };
}
