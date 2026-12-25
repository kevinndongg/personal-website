const SOFT = 28; // how eagerly the page follows a wheel that goes in notches (1/s): each is spread over a few frames
const QUICK = 70; // and a touchpad, which is smooth by itself
const NOTCH = 50; // a turn of the wheel is at least this far (px), what comes from a touchpad mostly less
const LINE = 33; // px: for browsers that count in lines

/** Where a page is on its way to `goal`, and how fast it goes (px/s). */
export interface Way {
  at: number;
  speed: number;
  goal: number;
}

/** Moves on for `dt` seconds: it sets off and arrives softly and never goes past the goal, however long or short the steps. */
export function stepWay(way: Way, eager: number, dt: number): void {
  const left = way.at - way.goal;
  const push = way.speed + eager * left;
  const fade = Math.exp(-eager * dt);
  way.at = way.goal + (left + push * dt) * fade;
  way.speed = (way.speed - eager * push * dt) * fade;
}

/**
 * Has the page scroll with the wheel only when `step` is called, by as much as it would have by itself. A browser scrolls the page
 * before what is drawn for it is there; this way the two come on screen together. `on` says whether to, or to leave it to the
 * browser; `step` says whether it did.
 */
export function followWheel(on: () => boolean, signal: AbortSignal): { step: (dt: number) => boolean } {
  let way: Way | undefined;
  let eager = SOFT;
  const end = () => document.documentElement.scrollHeight - innerHeight;
  const letGo = () => (way = undefined);

  addEventListener(
    "wheel",
    (e) => {
      if (e.ctrlKey || e.shiftKey || !e.deltaY || e.defaultPrevented || !e.cancelable || !on()) return;
      e.preventDefault();
      const by = e.deltaY * (e.deltaMode === 1 ? LINE : e.deltaMode === 2 ? innerHeight : 1);
      eager = Math.abs(by) < NOTCH ? QUICK : SOFT;
      way ??= { at: scrollY, speed: 0, goal: scrollY };
      way.goal = Math.min(Math.max(way.goal + by, 0), end());
    },
    { signal, passive: false }
  );
  for (const type of ["pointerdown", "touchstart", "keydown"]) addEventListener(type, letGo, { signal, passive: true });

  let put = 0; // where it was put last
  return {
    step(dt) {
      if (!way) return false;
      // (something else moved the page: a link, the scrollbar, the browser's search)
      if (way.at !== way.goal && way.speed && Math.abs(scrollY - put) > 2) {
        letGo();
        return false;
      }
      stepWay(way, eager, dt);
      const there = Math.abs(way.at - way.goal) < 0.3 && Math.abs(way.speed) < 20;
      if (there) way.at = way.goal;
      scrollTo({ top: way.at, behavior: "instant" });
      put = scrollY;
      if (there) letGo();
      return true;
    },
  };
}
