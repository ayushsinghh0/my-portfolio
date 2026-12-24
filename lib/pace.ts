/*
  Frames first, beauty second: the one rule every moving picture here keeps.

  A picture that moves unevenly, or only every other frame, reads as lag however fine it is; one a little softer is
  not noticed. So everything is drawn as often as the screen shows a picture, and a machine that cannot keep up gives
  up something of the picture instead, a step at a time (the scene says what: `steps`). Only when there is nothing
  left to give are the frames halved, evenly. The page itself comes before all of that: a frame may not cost the
  graphics chip more than leaves room for the words and cards, and none is begun while the one before the last is still being drawn.

  Most of it is settled before the picture is shown at all, behind the opening (lib/opening.ts) or its own still, from
  what its first frames cost (lib/gpu-meter.ts), so nobody watches it finding its feet. And none of it is for good: a computer that was busy with
  something else gets its frames back a few seconds after it is free, and its finer picture once nobody's hand is on
  the page. If that turns out too much again, it waits three times as long before the next try.
*/
import type { Meter } from "@/lib/gpu-meter";

export type Step = {
  /** give something up */
  less: () => void;
  /** and take it back; left out, it is given up for the visit */
  more?: () => void;
};

type Page = { coarse?: boolean; lite?: boolean; busy?: boolean; calm?: boolean };

// ms between drawn frames, at the least: every frame of a screen that shows up to 96 a second, every second one of a
// quicker screen (so 60 of 120, 72 of 144), and an even 30
const FULL = 10.4;
const HALF = 1000 / 30 - 4;
// ms of the graphics chip a frame may take of the 16.7 there are, and what it must come under for more to be tried
const DEAR = 9;
const EASY = 5.5;
// what a phone can spare while the page moves under a finger
const SPARE = 3.5;
// frames looked at before anything is decided (or this many ms: the slower a machine, the sooner it needs help), and
// how many of them may come late
const ROUND = 45;
const ROUND_MS = 1200;
const LATE = 24;
// where only the chip's falling behind can be seen, and not what a frame costs, fewer of those say as much
const BEHIND = 14;
// rounds in a row that even half the frames were too much
const GONE = 4;
// and before the picture is shown, where a browser does not say what a frame costs
const UNSEEN = 10;

export function keepPace(page: Page, steps: Step[] = [], beaten?: () => void, meter?: Meter) {
  let offered = 0;
  let pace = 16.7;
  // how often the browser would offer one on a free machine: the quickest it has managed
  let quickest = 100;
  let given = 0;
  let halved = false;
  let seen = 0;
  let late = 0;
  let began = 0;
  // it has shown that it keeps up: then the picture may go on moving under a finger that scrolls the page
  let proven = false;
  let freeSince = 0;
  let patience = 8000;
  let raisedAt = -1e9;
  let scrolled = false;
  let goes = false;
  let settled = !meter;
  let lost = 0;

  const lower = (now: number) => {
    proven = false;
    freeSince = now;
    if (now - raisedAt < 10000) patience = Math.min(patience * 3, 240000);
    const step = steps[given];
    if (step) {
      if (step.more) given++;
      else steps.splice(given, 1);
      step.less();
    } else if (!halved) halved = true;
    else {
      // Giving the picture up is for good, so it takes several rounds in a row, and where the cost is known, that even
      // the least of it is too much: a chip busy with something else for a moment is no reason.
      if (!meter?.timed || meter.least() > DEAR * 2) lost++;
      else lost = 0;
      if (lost >= GONE) beaten?.();
      return;
    }
    meter?.reset();
  };
  const raise = (now: number) => {
    raisedAt = freeSince = now;
    if (halved) halved = false;
    else steps[--given].more?.();
    meter?.reset();
  };
  // half the frames leave twice the time for each
  const dear = () => (meter?.cost() ?? 0) > DEAR * (halved ? 2 : 1);

  return {
    /** the browser offers a frame: told of every one, drawn or not */
    offer: (now: number) => {
      if (offered) {
        const gap = now - offered;
        pace += (Math.min(gap, 250) - pace) * 0.08;
        if (gap > 4) quickest = Math.min(quickest, gap);
      }
      offered = now;
    },
    /** whether this frame is to be drawn, the last one having been drawn at `last` */
    due: (now: number, last: number) => {
      // On a touch screen the page itself moves then, and comes first. (Elsewhere the picture is drawn off the page's
      // thread, and slowing it only made what sways judder against the page.)
      const under = !!page.busy && !!page.coarse;
      if (under) {
        const cost = meter?.cost() ?? 0;
        // settled as the scroll begins and kept to its end: a picture that stops and goes is worse than one that waits
        if (!scrolled) goes = proven && cost <= SPARE;
        else if (cost > SPARE * 2) goes = false;
      }
      if (under !== scrolled) seen = late = began = 0;
      scrolled = under;
      if (under && !goes) return false;
      // nobody's hand is on it: a phone's battery is spared, evenly
      const rest = !!page.calm && (!!page.coarse || !!page.lite);
      if (now - last < (halved || under || rest ? HALF : FULL)) return false;
      if (!meter?.behind()) return true;
      seen++;
      late++;
      return false;
    },
    /** a frame was drawn before the picture is shown. Only what it costs the graphics chip counts then, as everything
     *  else on the page is being built at the same time */
    settle: (now: number) => {
      // (nothing is left but to give the picture up, and that is not decided while the page is being built)
      if (halved || !meter) settled = true;
      if (settled || !meter) return;
      if (meter.timed) {
        const least = meter.least();
        if (!least) return;
        if (least <= DEAR) settled = true;
        else {
          // far too much: two steps at once
          if (least > DEAR * 2.2) lower(now);
          if (!halved) lower(now);
        }
      } else if (++seen >= UNSEEN) {
        if (late > seen / 3) lower(now);
        else settled = true;
      } else return;
      seen = late = 0;
    },
    settled: () => settled,
    /** a frame was drawn that says something about the machine: not while it is building or hidden */
    judge: (now: number) => {
      const heavy = dear();
      if (!freeSince || heavy || pace > Math.max(quickest * 1.12, 18.5)) freeSince = now;
      if (heavy || pace > Math.max(quickest * 1.3, 20.5)) late++;
      if (!began) began = now;
      if (++seen >= ROUND || (seen >= 8 && now - began > ROUND_MS)) {
        if (late > ((meter && !meter.timed ? BEHIND : LATE) / ROUND) * seen) lower(now);
        else {
          lost = 0;
          if (!late) proven = !halved;
        }
        seen = late = began = 0;
      }
      if ((halved || (given > 0 && page.calm)) && now - freeSince > patience && (meter?.cost() ?? 0) < EASY * (halved ? 1.5 : 1)) raise(now);
    },
    /** the loop stopped for a while: the gap says nothing */
    pause: () => {
      offered = seen = late = began = 0;
    },
    state: () => ({ pace, quickest, given, halved, proven, cost: meter?.cost() ?? 0 }),
  };
}
