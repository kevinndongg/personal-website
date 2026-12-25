// The DARPA Triage Challenge area's timeline (see dtc.ts). The drone, and what is known of each casualty, are worked out here as a pure
// function of the clock, so that they never disagree and nothing has to be remembered from one frame to the next.
//
// A round: the drone stands on its pad with everybody marked from the round before (which is also what shows when motion is reduced, where
// the clock stays at 0); the marks clear; it climbs, and goes from casualty to casualty. Over each one the camera's brackets close round
// them, a line runs over them while the model works, and the answer comes up: their vest and a pin over them in the triage colour. Then it
// goes home and lands.
import { DTC } from "./dtc";

const REST = 2.4; // seconds on the pad with everybody marked, at the start of a round...
const CLEAR = 0.8; // ...the marks going...
const LIFT = 1.6; // ...the climb (and the landing)...
const AFTER = 2.6; // ...and on the pad again at the end
const SPEED = 27; // px/s between stops, on average
const FRAME = 0.6; // over a casualty: the brackets closing...
const SCAN = 1.4; // ...the model at work...
const POP = 0.35; // ...the answer coming up...
const READ = 1.1; // ...and time to see it
const HOLD = FRAME + SCAN + POP + READ;
const FADE = 0.5; // the brackets going once it has moved on

export const smooth = (k: number) => {
  const c = Math.min(1, Math.max(0, k));
  return c * c * (3 - 2 * c);
};

interface Leg {
  from: { x: number; y: number };
  to: { x: number; y: number };
  t0: number;
  t1: number;
}

/** The legs from the pad round the casualties and back, and when the drone gets to each of them. */
const legs: Leg[] = [];
const arrive: number[] = [];
let clock = REST + CLEAR + LIFT;
const stops = [DTC.pad, ...DTC.casualties, DTC.pad];
for (let i = 1; i < stops.length; i++) {
  const from = stops[i - 1];
  const to = stops[i];
  const t0 = clock;
  clock += Math.max(1, Math.hypot(to.x - from.x, to.y - from.y) / SPEED);
  legs.push({ from, to, t0, t1: clock });
  if (i <= DTC.casualties.length) {
    arrive.push(clock);
    clock += HOLD;
  }
}
const DOWN = clock; // when it is back over its pad
export const ROUND = DOWN + LIFT + AFTER;

const inRound = (t: number) => ((t % ROUND) + ROUND) % ROUND;

export interface DroneState {
  x: number; // area px
  y: number;
  alt: number; // px above the ground
  power: number; // 0 rotors still .. 1 flying
  look: number; // 0 .. 1, its camera on
  focus: number; // 0 looking about .. 1 on a casualty
}

/** The drone at time `t`. */
export function droneAt(t: number): DroneState {
  const tau = inRound(t);
  const up = REST + CLEAR;
  const lift = Math.min(smooth((tau - up) / LIFT), smooth((DOWN + LIFT - tau) / LIFT));
  let { x, y } = DTC.pad;
  for (const leg of legs) {
    if (tau < leg.t0) break;
    const k = smooth((tau - leg.t0) / (leg.t1 - leg.t0));
    x = leg.from.x + (leg.to.x - leg.from.x) * k;
    y = leg.from.y + (leg.to.y - leg.from.y) * k;
  }
  let focus = 0;
  for (const a of arrive) focus = Math.max(focus, Math.min(smooth((tau - a) / FRAME), smooth((a + HOLD - tau) / FADE + 1)));
  return {
    x,
    y,
    alt: lift * DTC.alt,
    power: Math.min(smooth((tau - up + 0.6) / 0.6), smooth((DOWN + LIFT + 0.6 - tau) / 0.6)),
    look: smooth((lift - 0.6) / 0.4),
    focus,
  };
}

export interface CasualtyState {
  /** The brackets round them: 0 not there .. 1 closed. */
  frame: number;
  /** The line over them while the model works: 0 at their feet .. 1 at their head (it runs up and down); -1 when there is none. */
  scan: number;
  /** The answer, in their triage colour: 0 not known .. 1 up. */
  mark: number;
}

/** What is known of casualty `i` at time `t`. */
export function casualtyAt(i: number, t: number): CasualtyState {
  const tau = inRound(t);
  const a = arrive[i];
  const s = tau - a - FRAME; // since the model started on them
  return {
    frame: tau < a ? 0 : Math.min(smooth((tau - a) / FRAME), 1 - smooth((tau - a - HOLD) / FADE)),
    scan: s >= 0 && s < SCAN ? 0.5 - 0.5 * Math.cos((s / SCAN) * Math.PI * 4) : -1,
    mark: tau < a ? 1 - smooth((tau - REST) / CLEAR) : smooth((s - SCAN) / POP),
  };
}
