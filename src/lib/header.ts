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

/** What the name grows between: the two names, and what is round them (px, with the page at its top). */
export interface NameRoom {
  large: NamePlace;
  small: NamePlace;
  /** How tall the header is. */
  bar: number;
  /** Where the words under the large name start. */
  words: number;
  /** How far down the page is when the name starts to grow. */
  start: number;
}

/** How far from the top the name leaves the header: where the large one would be level with it by itself. */
export const nameTravel = ({ large, small }: NameRoom) => Math.max(1, large.middle - small.middle);

/**
 * The name with the page scrolled down by `y`, while it grows (see `followName`). That goes by where the page is and nothing else. It has
 * a long way for it, so that a fast scroll still shows it growing: first within the header, no taller than that, as the words of the page
 * go by under it. Once they are clear of the header it grows on into the room they leave, and moves with the page to the large one's place.
 */
export function nameAt(y: number, { large, small, bar, words, start }: NameRoom): NamePlace {
  const clear = Math.min(start - 1, Math.max(1, words - bar));
  const fits = Math.min(bar, (large.size + small.size) / 2);
  const at = Math.min(start, Math.max(0, y));
  const size =
    at > clear
      ? small.size + ((fits - small.size) * (start - at)) / (start - clear)
      : fits + ((large.size - fits) * (clear - at)) / clear;
  const k = (large.size - size) / (large.size - small.size || 1);
  return { x: large.x + (small.x - large.x) * k, middle: Math.max(small.middle, large.middle - at), size };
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
