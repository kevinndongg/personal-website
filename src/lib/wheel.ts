import { scrolling } from "./scrollend";

const SOFT = 28; // how eagerly the page follows a wheel that goes in notches (1/s): each is spread over a few frames
const QUICK = 70; // and a touchpad, which is smooth by itself
const NOTCH = 50; // a turn of the wheel is at least this far (px), what comes from a touchpad mostly less
const LINE = 33; // px: for browsers that count in lines
const ARROW = 40; // px: how far an arrow key goes, as in the browsers
const PAGE = 0.875; // of the window: and a page
/** What does something of its own with those keys. */
const TAKES_KEYS = "input, textarea, select, button, summary, video, audio, iframe, [contenteditable], [role]";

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
 * Has the page scroll with the wheel and the keys only when `step` is called, by as much as it would have by itself. A browser scrolls the page
 * before what is drawn for it is there; this way the two come on screen together. `on` says whether to, or to leave it to the
 * browser; `step` says whether it did.
 */
export function followWheel(on: () => boolean, signal: AbortSignal): { step: (dt: number) => boolean } {
  let way: Way | undefined;
  let eager = SOFT;
  const tall = () => document.documentElement.clientHeight; // (what shows of the page)
  const end = () => document.documentElement.scrollHeight - tall();
  const letGo = () => {
    way = undefined;
    scrolling(signal, false);
  };
  const go = (by: number, how: number) => {
    eager = how;
    way ??= { at: scrollY, speed: 0, goal: scrollY };
    way.goal = Math.min(Math.max(way.goal + by, 0), end());
    scrolling(signal, true);
  };

  addEventListener(
    "wheel",
    (e) => {
      if (e.ctrlKey || e.shiftKey || !e.deltaY || e.defaultPrevented || !e.cancelable || !on()) return;
      e.preventDefault();
      const by = e.deltaY * (e.deltaMode === 1 ? LINE : e.deltaMode === 2 ? tall() : 1);
      go(by, Math.abs(by) < NOTCH ? QUICK : SOFT);
    },
    { signal, passive: false }
  );

  /** How far a key scrolls the page, if it does. */
  function keyed({ key, shiftKey }: KeyboardEvent): number | undefined {
    if (key === " ") return (shiftKey ? -PAGE : PAGE) * tall();
    if (shiftKey) return undefined;
    if (key === "ArrowDown" || key === "ArrowUp") return key === "ArrowUp" ? -ARROW : ARROW;
    if (key === "PageDown" || key === "PageUp") return (key === "PageUp" ? -PAGE : PAGE) * tall();
    if (key === "Home" || key === "End") return (key === "Home" ? -1 : 1) * document.documentElement.scrollHeight;
  }

  addEventListener(
    "keydown",
    (e) => {
      const by = keyed(e);
      if (by === undefined) return;
      if (e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented || !on() || (e.target as Element).closest?.(TAKES_KEYS)) return letGo();
      e.preventDefault();
      go(by, SOFT);
    },
    { signal }
  );
  for (const type of ["pointerdown", "touchstart"]) addEventListener(type, letGo, { signal, passive: true });

  signal.addEventListener("abort", () => scrolling(signal, false, true));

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
