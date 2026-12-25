import { scrolling } from "./scrollend";

let stop: (() => void) | undefined;
let step: ((now: number) => void) | undefined;

/** Moves a glide on to where it is in the frame at `now`: for what is drawn by where the page is, and has to know before it is.
 *  Says whether there is one. */
export function stepGlide(now: number): boolean {
  if (!step) return false;
  step(now);
  return true;
}

/** How long a glide takes (ms): longer the further it goes, so that what it passes can be seen, but never a wait. */
export const glideTime = (distance: number, screen: number) => Math.min(1000, 400 + 150 * (Math.abs(distance) / screen));

/** Slow at both ends. */
export const glideEase = (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2);

/** Scrolls the page to `top` (px), through everything in between. It lets go as soon as the visitor scrolls, touches or types. */
export function glideTo(top: number): void {
  stop?.();
  const from = scrollY;
  const to = Math.round(Math.min(Math.max(top, 0), document.documentElement.scrollHeight - innerHeight));
  const go = (y: number) => scrollTo({ top: y, behavior: "instant" });
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    go(to);
    return;
  }
  const time = glideTime(to - from, innerHeight);
  const abort = new AbortController();
  const options = { signal: abort.signal, passive: true };
  let raf = 0;
  stop = () => {
    cancelAnimationFrame(raf);
    abort.abort();
    stop = step = undefined;
    scrolling(abort, false);
  };
  for (const type of ["wheel", "touchstart", "pointerdown", "keydown"]) addEventListener(type, () => stop?.(), options);
  const leave = () => {
    scrolling(abort, false, true);
    stop?.();
  };
  document.addEventListener("astro:before-swap", leave, options);

  scrolling(abort, true);
  let start: number | undefined;
  let done = -1; // the frame it was last moved in
  step = (now) => {
    if (now === done) return;
    done = now;
    start ??= now;
    const k = Math.min(1, (now - start) / time);
    go(from + (to - from) * glideEase(k));
    if (k >= 1) stop?.();
  };
  const next = (now: number) => {
    raf = requestAnimationFrame(next);
    step?.(now); // (which may be the end of it)
  };
  raf = requestAnimationFrame(next);
}

/** Makes links to a place on the page they are on glide there, and leaves the address as it is. (Without this they still jump there.) */
export function glideLinks(): void {
  document.addEventListener(
    "click",
    (e) => {
      const a = (e.target as Element).closest?.<HTMLAnchorElement>("a[href]");
      if (!a || !a.hash || a.target || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      if (a.origin !== location.origin || a.pathname !== location.pathname || a.search !== location.search) return;
      const target = document.getElementById(decodeURIComponent(a.hash.slice(1)));
      if (!target) return;
      e.preventDefault();
      // (a page that was opened at a place, as from "All projects", still says so in its address)
      if (location.hash) history.replaceState(history.state, "", location.pathname + location.search);
      glideTo(target.getBoundingClientRect().top + scrollY - (parseFloat(getComputedStyle(target).scrollMarginTop) || 0));
      // the keyboard goes on from there, as after any link
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
    },
    { capture: true } // (before the router, which would take it for a new page)
  );
}
