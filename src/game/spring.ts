// How a project's scene rises under the pointer: on a spring that takes it a little too far and back, once. It dips while the mouse is
// held down on it, and settles without a bounce when the pointer leaves.

export interface Lift {
  /** How far it has risen (0: on the ground, 1: where it rests under the pointer; a little more on the way there). */
  at: number;
  speed: number;
}

/** How stiff the spring is (radians a second), and how much it is damped (1: just enough that it never goes too far). */
const UP = { stiff: 15, damp: 0.56 };
const DOWN = { stiff: 13, damp: 1 };
const PRESS = { stiff: 32, damp: 1 };
const PRESSED = 0.35; // how far up it is while it is pressed
const STEP = 1 / 240; // the spring is worked out in steps no longer than this (s), so that it is the same at any frame rate

/** Moves `lift` on by `dt` seconds. */
export function stepLift(lift: Lift, hovered: boolean, pressed: boolean, dt: number): void {
  const to = !hovered ? 0 : pressed ? PRESSED : 1;
  const { stiff, damp } = !hovered ? DOWN : pressed ? PRESS : UP;
  const n = Math.ceil(dt / STEP);
  for (let i = 0; i < n; i++) {
    lift.speed += (stiff * stiff * (to - lift.at) - 2 * damp * stiff * lift.speed) * (dt / n);
    lift.at += lift.speed * (dt / n);
  }
  // (never into the ground, and at rest once nobody could tell)
  if (lift.at < 0 || (Math.abs(to - lift.at) < 0.002 && Math.abs(lift.speed) < 0.02)) {
    lift.at = Math.max(0, to);
    lift.speed = 0;
  }
}
