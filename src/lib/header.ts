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
  from: number;
}

/** How far from the top the name leaves the header: where the large one would be level with it by itself. */
export const nameTravel = ({ large, small }: NameRoom) => Math.max(1, large.middle - small.middle);

/**
 * The name with the page scrolled down by `y`, while it grows (see `followName`). It has a long way to do that, or a fast scroll would
 * show next to nothing of it: first it grows within the header, no taller than fits, as the words of the page go by under that. Once
 * they are clear of the header it grows on into the room they leave, and then moves with the page to the large one's place.
 */
export function nameAt(y: number, room: NameRoom): NamePlace {
  const { large, small, bar, words, from } = room;
  const clear = Math.min(from - 1, Math.max(1, words - bar));
  const fits = Math.min(0.85 * bar, (large.size + small.size) / 2);
  const at = Math.min(from, Math.max(0, y));
  const size =
    at > clear
      ? small.size + ((fits - small.size) * (from - at)) / (from - clear)
      : fits + ((large.size - fits) * (clear - at)) / clear;
  const k = (large.size - size) / (large.size - small.size || 1);
  return { x: large.x + (small.x - large.x) * k, middle: Math.max(small.middle, large.middle - at), size };
}

const QUICKNESS = 80; // how fast the name follows the page (1/s)

/**
 * Moves the name from `at` toward `to` for `dt` seconds, where both are how far it is from large (0) to small (1). `to` goes by where the
 * page is, and `pace` is how fast that changes (1/s). The name starts and stops gently, so that a scroll that comes in jumps looks
 * smooth, but it does not trail a page that keeps moving: it is there when the page is. It is never larger than there is room for.
 * `speed` is how fast it is already going. Returns where it is then, and how fast it goes.
 */
export function follow(at: number, speed: number, to: number, pace: number, dt: number): { at: number; speed: number } {
  // (a spring that never swings past its end; it would run this far behind, so it aims that much further)
  const aim = to + (Math.min(0, pace) * 2) / QUICKNESS;
  const off = at - aim;
  const push = (speed + QUICKNESS * off) * dt;
  const fade = Math.exp(-QUICKNESS * dt);
  const next = aim + (off + push) * fade;
  if (next <= to + 0.002) return { at: to, speed: Math.min(0, pace) };
  return { at: next, speed: (speed - QUICKNESS * push) * fade };
}

const HURRY = 0.25; // seconds: with less than this for all of its growing, the name would do it in a handful of frames

/**
 * Whether the header's name is to grow into the large one. Going down, the large name just leaves with the page. Only when the header comes
 * back from the projects (`from`: how far down they fill most of the window) does the small one take its place, until the page is at its
 * top. If the page turns round before that, or goes up too fast for the growing to look like anything, the large name comes back by
 * itself, as it left. It is only ever swapped while it is out of sight (further down than `gone`).
 */
export function followName() {
  let was = 0; // where the page was before
  const name = {
    growing: false,
    /** `pace` is how fast the page scrolls (px/s, down is positive). Returns whether it has just given up growing for going too fast. */
    move(y: number, gone: number, from: number, cameBack: boolean, pace: number): boolean {
      const unseen = was >= gone;
      const fast = -pace > from / HURRY || was - y > from / 4;
      was = y;
      if (cameBack && y >= gone) name.growing = y >= from;
      if (name.growing && unseen && y < from && fast) {
        name.growing = false;
        return true;
      }
      if (y <= 0) name.growing = false;
      return false;
    },
  };
  return name;
}
