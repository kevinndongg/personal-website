// The road down the page, and the ghost that follows the reader along it. Only numbers here: `page.ts` draws it.

export interface Leg {
  x: number; // the road's middle
  top: number;
  bottom: number;
}

/** The road's path: straight down beside each section, and a sweep across the empty gap to the next one. */
export function roadPath(legs: Leg[], start: { x: number; y: number }, end: { x: number; y: number }): string {
  let d = `M${start.x} ${start.y}`;
  let at = start;
  const sweep = (x: number, y: number) => {
    const mid = (at.y + y) / 2;
    d += x === at.x ? ` L${x} ${y}` : ` C${at.x} ${mid} ${x} ${mid} ${x} ${y}`;
    at = { x, y };
  };
  for (const leg of legs) {
    sweep(leg.x, leg.top);
    d += ` L${leg.x} ${leg.bottom}`;
    at = { x: leg.x, y: leg.bottom };
  }
  sweep(end.x, end.y);
  return d;
}

const smooth = (t: number) => {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
};

export const SURE = 150; // px either side of a set of cones where the ghost knows where it is
const SNAP = 90; // px over which it comes back

/**
 * How wrong the ghost is at `y` down the page, 0 (it knows) to 1 (as lost as it gets): it grows from one set of cones to the next, and goes
 * within a few pixels of scrolling once the next cones are in sight.
 */
export function drift(y: number, fixes: number[]): number {
  let last = -Infinity;
  let next = Infinity;
  for (const f of fixes) {
    if (f <= y) last = f;
    else {
      next = f;
      break;
    }
  }
  if (last === -Infinity) return 0;
  const from = last + SURE;
  if (y <= from) return 0;
  const grown = smooth((y - from) / 1100);
  const back = next === Infinity ? 1 : 1 - smooth((y - (next - SURE - SNAP)) / SNAP);
  return grown * back;
}

/** The nearest section at `y`, and whether the reader is really in it or on the way to the next. */
export function whereabouts(y: number, legs: Leg[]): { index: number; roughly: boolean } {
  let index = -1;
  legs.forEach((leg, i) => {
    if (y >= leg.top - 40) index = i;
  });
  return { index, roughly: index >= 0 && y > legs[index].bottom };
}
