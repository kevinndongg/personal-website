// How a project's scene rises under the pointer: on a loose spring, so it bobs a few times before it rests. It dips while the mouse is
// held down on it, and lands with a small bounce when the pointer leaves.

export interface Lift {
  /** How far it has risen (0: on the ground, 1: where it rests under the pointer; more as it bobs). */
  at: number;
  speed: number;
}

/** How stiff the spring is (radians a second), and how much it is damped (1: just enough that it never goes too far). */
const UP = { stiff: 25, damp: 0.35 };
const DOWN = { stiff: 15, damp: 0.45 };
const PRESS = { stiff: 32, damp: 1 };
const PRESSED = 0.35; // how far up it is while it is pressed
const BOUNCE = 0.5; // how much of its speed it keeps when it lands
const STEP = 1 / 240; // the spring is worked out in steps no longer than this (s), so that it is the same at any frame rate

/** Moves `lift` on by `dt` seconds. */
export function stepLift(lift: Lift, hovered: boolean, pressed: boolean, dt: number): void {
  const to = !hovered ? 0 : pressed ? PRESSED : 1;
  const { stiff, damp } = !hovered ? DOWN : pressed ? PRESS : UP;
  const n = Math.ceil(dt / STEP);
  for (let i = 0; i < n; i++) {
    lift.speed += (stiff * stiff * (to - lift.at) - 2 * damp * stiff * lift.speed) * (dt / n);
    lift.at += lift.speed * (dt / n);
    if (lift.at < 0) {
      lift.at = 0; // (never into the ground)
      lift.speed *= -BOUNCE;
    }
  }
  // (at rest once nobody could tell)
  if (Math.abs(to - lift.at) < 0.004 && Math.abs(lift.speed) < 0.06) {
    lift.at = to;
    lift.speed = 0;
  }
}
