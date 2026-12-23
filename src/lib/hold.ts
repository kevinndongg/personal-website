/** How far a section scrolls (in windows), either side of the middle, while its model holds still there. */
export const HOLD = 0.12;

/**
 * How a model moves against its section so that it seems to settle in the middle of the window: it holds still there while the section
 * scrolls on, and makes up for it on the way in and out. As keyframes over the time a frame `height` tall takes to go through a window
 * `screen` tall, from under it to over it: `offset` is how far along that is (0..1), `y` how far down the model is moved (px).
 * `nudge` is added while it holds, to have it rest on a whole pixel. `leaves`: whether it holds on the way out too.
 */
export function holdPath(height: number, screen: number, nudge: number, leaves: boolean): { offset: number; y: number }[] {
  const far = 0.5 + height / (2 * screen); // how far from the middle it is when it comes in, and when it is gone (in windows)
  const caughtUp = ((far - HOLD) / (1 - HOLD) - far) * screen;
  const at = (off: number, y: number) => ({ offset: 0.5 - off / (2 * far), y });
  const path = [at(far, caughtUp), at(HOLD, nudge - HOLD * screen)];
  if (leaves) path.push(at(-HOLD, nudge + HOLD * screen), at(-far, -caughtUp));
  else path.push(at(0, nudge), at(-far, 0));
  return path;
}
