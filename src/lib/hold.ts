/** How far a section scrolls (in windows), either side of the middle, while its model holds quite still there. */
export const HOLD = 0.04;
/** How gently it comes to rest and sets off again (in windows). With hardly any of this a fast scroll looks as if it stuttered: the
 *  model stops dead for a few frames, and is back at full speed in the next. */
export const EASE = 0.2;

/** Where a model is when its section is `off` from the middle of the window (both in windows), if the two are level again at `far`. */
export function heldAt(off: number, far: number): number {
  const curve = (x: number) => x ** 3 / (EASE ** 2 + x ** 2); // (flat at first, then nearly straight)
  return (Math.sign(off) * far * curve(Math.max(0, Math.abs(off) - HOLD))) / curve(far - HOLD);
}

const STEPS = 80; // from the edge of the window to where it holds

/**
 * How a model moves against its section so that it seems to settle in the middle of the window, as keyframes over the time a frame
 * `height` tall takes to go through a window `screen` tall, from under it to over it: `offset` is how far along that is (0..1), `y`
 * how far down the model is moved (px). `nudge` is added to that, to have it rest on a whole pixel.
 */
export function holdPath(height: number, screen: number, nudge: number): { offset: number; y: number }[] {
  const far = 0.5 + height / (2 * screen); // how far from the middle it is when it comes in, and when it is gone (in windows)
  const offs = Array.from({ length: STEPS + 1 }, (_, i) => far + ((HOLD - far) * i) / STEPS);
  return [...offs, ...offs.map((off) => -off).reverse()].map((off) => ({
    offset: Math.min(1, Math.max(0, 0.5 - off / (2 * far))),
    y: nudge + (heldAt(off, far) - off) * screen,
  }));
}
