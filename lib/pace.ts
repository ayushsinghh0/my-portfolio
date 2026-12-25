/*
  Frames first, beauty second: the one rule every moving picture here keeps.

  A picture that moves unevenly, or only every other frame, reads as lag however fine it is; one a little softer is
  not noticed. So everything is drawn as often as the screen shows a picture, and a machine that cannot keep up gives
  up something of the picture instead, a step at a time (the scene says what: `steps`). Only when there is nothing
  left to give are the frames halved, evenly. The page itself comes before all of that: a frame may not cost the
  graphics chip more than leaves room for the words and cards, and none is begun while the one before the last is still being drawn.

  Most of it is settled before the picture is shown at all, behind the opening (lib/opening.ts) or its own still, from
  what its first frames cost (lib/gpu-meter.ts), so nobody watches it finding its feet. It works both ways: a machine
  with room to spare is given a finer picture there and then, as fine as it can draw and still have most of its time
  left for the page. What a machine says of itself never decides that, only what it does. On a phone's dense screen a
  picture of too few dots looks soft however evenly it moves, so until it is fine enough to look sharp more of the chip
  may go into it (CRISP).

  A phone's chip slows itself down until it is kept busy, to spare the battery, and the same frame then takes it longer:
  a little under a finger, two or three times as long while nobody touches the page. So what a picture costs there is the
  least it has been seen to cost, and whether it has become too much is mostly told by its frames coming late.

  And none of it is for good: a computer that was busy with something else gets its frames back a few seconds after it
  is free, and its finer picture once nobody's hand is on the page. If that turns out too much again, it waits three
  times as long before the next try. A browser that offers fewer frames of its own accord, to spare the battery, is not
  a machine that cannot keep up: nothing is given up for that.
*/
import type { Meter } from "@/lib/gpu-meter";

export type Step = {
  /** no finer than it takes to look sharp (CRISP) */
  crisp?: boolean;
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
// ms a frame may take of the chip once the picture has been made finer: on a phone little enough for it to go on moving
// while the page is scrolled (SPARE)
const ROOM = { touch: 3, desk: 4 };
// Dots for each CSS pixel on a phone: with fewer than `enough` it looks soft, and with `most` its edges are clean. To get
// there a frame may cost up to `room`, the most that still comes in time beside the page. A picture that dear rests while
// the page is scrolled (SPARE), which leaves the scrolling the whole chip.
export const CRISP = { enough: 1.25, most: 1.5, room: 6 };
// how much longer the same frame may take a phone's chip that has slowed itself down, in use and at rest
const EASED = 1.25;
const IDLE = 2.5;
// how many times it is made finer, each time by what the last one turned out to cost
const TIMES = 4;
// the first frames of a new size are always dear, as the chip makes room for it, and so is everything while it still
// has other things to prepare: before anything is turned down or given up unseen it is measured this many times more
const AGAIN = 2;
// rounds in a row that a computer's frames may be dear while each of them still comes in time: something else is using
// the chip for a moment, and nobody sees that. (A phone's page needs the room at once.)
const BEARABLE = 3;
// a machine that has given nothing up need not wait as long to be asked for more as one that has (ms sooner)
const SOONER = 5000;
// frames in a row that come evenly, only further apart, from a browser that is holding back
const STEADY = 20;

/** Draw the picture `by` times finer each way than it is now, or as much of that as there is any use in (`crisp`: no more
 *  than it takes to look sharp, and nothing if it does). The step from there back towards what the machine began with, or
 *  nothing if it was not worth it. */
export type Finer = (by: number, crisp: boolean) => Step | null;

export function keepPace(page: Page, steps: Step[] = [], beaten?: () => void, meter?: Meter, finer?: Finer) {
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
  // the step to a finer picture, once it has been taken (always the first there is to give up), the one it was before
  // that, whether it has been looked at since, and how many times more it may be tried
  let extra: Step | null = null;
  let former: Step | null = null;
  let looked = true;
  // what a frame may cost at the size it has been given
  let bound = 0;
  let times = finer ? TIMES : 0;
  let again = AGAIN;
  // frames of this round that came late, not only dear, and the rounds that were dear and nothing else
  let missed = 0;
  let borne = 0;
  // for how many frames the gap between them has been the same, and when the chip last fell behind
  let steady = 0;
  let before = 0;
  let stuck = -1e9;
  // nobody's hand is on it, and it is drawn at half the frames to spare the battery
  const resting = () => !!page.calm && (!!page.coarse || !!page.lite);
  let rested = false;
  const eased = () => (resting() ? IDLE : page.coarse && settled ? EASED : 1);
  // the least this picture has cost since it was given its size
  let floor = 0;
  const know = () => {
    const cost = meter?.cost() ?? 0;
    if (cost && (!floor || cost < floor)) floor = cost;
  };
  const changed = () => {
    floor = 0;
    meter?.reset();
  };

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
      if (!meter?.timed || meter.least() > DEAR * 2 * eased()) lost++;
      else lost = 0;
      if (lost >= GONE) beaten?.();
      return;
    }
    changed();
  };
  const room = page.coarse ? ROOM.touch : ROOM.desk;
  const doubt = () => {
    if (!again) return false;
    again--;
    meter?.reset();
    return true;
  };
  // Finer, where there is room for it. Twice as fine each way is four times as much to paint, but what stands in the
  // picture costs the same, so it mostly turns out cheaper than that, and is tried again from there.
  const grow = (least: number) => {
    if (!times || given || halved || !least) return false;
    const most = page.coarse ? CRISP.room : room;
    if (least >= most) return least < most * 2 && doubt();
    const next = (least < room ? finer?.(Math.sqrt(room / least), false) : null) ?? (page.coarse ? finer?.(Math.sqrt(most / least), true) : null);
    if (!next) return false;
    bound = page.coarse && next.crisp ? most : room;
    times--;
    if (extra) steps.shift();
    steps.unshift(next);
    former = extra;
    extra = next;
    looked = false;
    again = AGAIN;
    changed();
    return true;
  };
  // and as it turned out: too much after all, and it goes back to what it was
  const look = () => {
    const least = meter?.least() ?? 0;
    if (looked || !extra || !least) return;
    const dearer = !given && least > bound * 1.15 * eased();
    if (dearer && doubt()) return;
    looked = true;
    if (!dearer) return;
    times = 0;
    steps.shift();
    if (former) {
      steps.unshift(former);
      former.more?.();
    } else extra.less();
    extra = former;
    changed();
  };
  const raise = (now: number) => {
    raisedAt = freeSince = now;
    if (halved) halved = false;
    else steps[--given].more?.();
    changed();
  };
  // half the frames leave twice the time for each
  const slack = () => (resting() ? IDLE : eased() * (halved ? 2 : 1));
  const dear = () => !!meter?.timed && meter.cost() > DEAR * slack();
  // the picture itself is no trouble to the machine
  const light = (now: number) => (meter?.timed ? meter.cost() > 0 && meter.cost() < EASY * slack() : !!meter && now - stuck > 1000);

  return {
    /** the browser offers a frame: told of every one, drawn or not */
    offer: (now: number) => {
      if (offered) {
        const gap = now - offered;
        pace += (Math.min(gap, 250) - pace) * 0.08;
        if (gap > 4) {
          quickest = Math.min(quickest, gap);
          steady = Math.abs(gap - before) < before * 0.15 ? steady + 1 : 0;
          before = gap;
          if (steady >= STEADY && gap > quickest * 1.12 && light(now)) {
            quickest = pace = gap;
            steady = seen = late = missed = began = 0;
          }
        }
      }
      offered = now;
    },
    /** whether this frame is to be drawn, the last one having been drawn at `last` */
    due: (now: number, last: number) => {
      // On a touch screen the page itself moves then, and comes first. (Elsewhere the picture is drawn off the page's
      // thread, and slowing it only made what sways judder against the page.)
      const under = !!page.busy && !!page.coarse;
      if (under) {
        // settled as the scroll begins and kept to its end: a picture that stops and goes is worse than one that waits
        if (!scrolled) {
          goes = proven && floor <= SPARE;
          if (meter?.timed) meter.reset();
        } else if ((meter?.cost() ?? 0) > SPARE * 2) goes = false;
      }
      if (under !== scrolled) seen = late = missed = began = 0;
      scrolled = under;
      if (under && !goes) return false;
      // nobody's hand is on it: a phone's battery is spared, evenly
      if (now - last < (halved || under || resting() ? HALF : FULL)) return false;
      if (!meter?.behind()) return true;
      stuck = now;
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
      const least = meter.least();
      if (least) {
        know();
        look();
        if (!looked) return;
        if (times < TIMES || least <= DEAR) settled = !grow(least);
        else if (given || !doubt()) {
          // far too much: two steps at once
          if (least > DEAR * 2.2) lower(now);
          if (!halved) lower(now);
        }
      } else if (meter.timed) return;
      else if (++seen >= UNSEEN) {
        if (late > seen / 3) lower(now);
        else settled = true;
      } else return;
      seen = late = 0;
    },
    settled: () => settled,
    /** a frame was drawn that says something about the machine: not while it is building or hidden */
    judge: (now: number) => {
      // what was measured while the chip took its time says nothing about it at work, nor the other way round
      if (resting() !== rested) {
        rested = !rested;
        if (meter?.timed) meter.reset();
        seen = late = missed = began = 0;
      }
      know();
      look();
      const heavy = dear();
      if (!freeSince || heavy || pace > Math.max(quickest * 1.12, 18.5)) freeSince = now;
      const slow = pace > Math.max(quickest * 1.3, 20.5);
      if (slow) missed++;
      if (heavy || slow) late++;
      if (!began) began = now;
      if (++seen >= ROUND || (seen >= 8 && now - began > ROUND_MS)) {
        if (late > ((meter && !meter.timed ? BEHIND : LATE) / ROUND) * seen) {
          if (page.coarse || !meter?.timed || halved || missed > seen / 4 || ++borne >= BEARABLE) {
            borne = 0;
            lower(now);
          }
        } else {
          lost = borne = 0;
          if (!late) proven = !halved;
        }
        seen = late = missed = began = 0;
      }
      if ((halved || (given > 0 && page.calm)) && now - freeSince > patience && (meter?.cost() ?? 0) < EASY * (resting() ? 2 : halved ? 1.5 : 1)) raise(now);
      // it had its hands full while it opened, and has not now
      else if (!given && !halved && page.calm && now - freeSince > patience - SOONER) grow(floor);
    },
    /** the loop stopped for a while: the gap says nothing */
    pause: () => {
      offered = seen = late = missed = began = steady = 0;
    },
    state: () => ({ pace, quickest, given, halved, proven, cost: meter?.cost() ?? 0 }),
  };
}
