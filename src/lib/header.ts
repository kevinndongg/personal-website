/** Where the header is: at the top of the page (`top`), out of the way (`away`), or back over the page (`back`). */
export type HeaderState = "top" | "away" | "back";

const TOP = 8; // this close to the top of the page (px) counts as at it, unless the page says otherwise
const TURN = 10; // how far the page has to go the other way before the header does anything: less is a trembling finger

/**
 * Follows the page's scrolling: going down sends the header away, coming back up fetches it. Starts at `y`; call the result with each new
 * place the page is at. `end` is as far down as the page goes: past that (or above the top) it is only bouncing. `top` is how far from the
 * top still counts as at it (it can be changed).
 */
export function followScroll(y: number, top = TOP): { state: HeaderState; top: number; move: (y: number, end: number) => HeaderState } {
  const follow = {
    top,
    state: (y <= top ? "top" : "away") as HeaderState,
    move(to: number, end: number): HeaderState {
      const at = Math.min(Math.max(to, 0), Math.max(end, 0));
      if (at <= follow.top) {
        follow.state = "top";
        turn = at;
      } else if (at > turn + (follow.state === "away" ? 0 : TURN)) {
        follow.state = "away";
        turn = at;
      } else if (at < turn - (follow.state === "back" ? 0 : TURN)) {
        // (from the top it only ever goes away, so this is always a way back up)
        follow.state = "back";
        turn = at;
      }
      return follow.state;
    },
  };
  let turn = Math.max(y, 0); // the furthest it has gone the way it is going
  return follow;
}

/** A name on the page: its left edge, the height its middle is at, and the size of its letters (px). */
export interface NamePlace {
  x: number;
  middle: number;
  size: number;
}

/** How far the page scrolls while the large name turns into the small one: until it would have scrolled into the header by itself. */
export const nameTravel = (large: NamePlace, small: NamePlace) => Math.max(1, large.middle - small.middle);

/**
 * The name with the page scrolled down by `y`. It goes up with the page like everything round it, so it never runs into what is under it,
 * and on the way it shrinks and moves over to the small name's place.
 */
export function nameAt(y: number, large: NamePlace, small: NamePlace): NamePlace {
  const k = Math.min(1, Math.max(0, y / nameTravel(large, small)));
  const mix = (a: number, b: number) => a + (b - a) * k;
  return { x: mix(large.x, small.x), middle: mix(large.middle, small.middle), size: mix(large.size, small.size) };
}
