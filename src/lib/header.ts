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

/** How far from the top the small name starts to turn into the large one: where that one would be level with the header by itself. */
export const nameTravel = (large: NamePlace, small: NamePlace) => Math.max(1, large.middle - small.middle);

/**
 * The name with the page scrolled down by `y`, while it grows (see `followName`). It moves with the page like everything round it, so it
 * never runs into what is under it, and on the way it grows and moves over from the small name's place to the large one's.
 */
export function nameAt(y: number, large: NamePlace, small: NamePlace): NamePlace {
  const k = Math.min(1, Math.max(0, y / nameTravel(large, small)));
  const mix = (a: number, b: number) => a + (b - a) * k;
  return { x: mix(large.x, small.x), middle: mix(large.middle, small.middle), size: mix(large.size, small.size) };
}

/**
 * Whether the header's name is to grow into the large one. Going down, the large name just leaves with the page. Only when the header comes
 * back from the projects (`from`: how far down they fill most of the window) does the small one take its place, until the page is at its
 * top. If the page turns round before that, the large name comes back by itself, as it left. It is only ever swapped while it is out of
 * sight (further down than `gone`).
 */
export function followName() {
  const name = {
    growing: false,
    move(y: number, gone: number, from: number, cameBack: boolean): boolean {
      if (y <= 0) name.growing = false;
      else if (cameBack && y >= gone) name.growing = y >= from;
      return name.growing;
    },
  };
  return name;
}
