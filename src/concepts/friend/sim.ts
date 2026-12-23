// "You vs. Nobody": the toy driving game's rules, with no drawing in it (see render.ts) so that it can be stepped in Node.
// A figure eight of two touching circles, driven right circle first and then the left one. Metres, seconds, radians; +y is up.
// The second car is not clever: it is placed along the middle of the lane. That is why it never hits anything, and the page says so.

export const R = 9; // the middle of the lane, from each circle's centre
export const HALF_LANE = 2.5;
export const LAP = 4 * Math.PI * R;
export const CAR = { length: 2.5, width: 1.4 };
export const CONE_R = 0.24;
export const EXTENT = { x: 2 * R + HALF_LANE + 1, y: R + HALF_LANE + 1 };

const SPEED = 6.8;
const TURN = 1.25; // rad/s at full lock
const STEER_RATE = 9; // how fast the wheel follows the thumb, 1/s
const GRIP = 9; // how fast the car's path follows its nose, 1/s: a little slide, not ice
const HELP = 0.45; // the share of the lane's own bend the car takes by itself, so that a thumb on a button is enough
const LOST = 4.6; // this far from the lane's middle, the car is put back
const COUNTDOWN = 1.8;
const PUT_BACK = 0.7;
const TIME_LIMIT = 75;
const NOBODY_SPEED = 15; // quick: people have waited long enough by then

export interface Pose { x: number; y: number; a: number }
export interface Cone { x: number; y: number; side: "blue" | "yellow"; hit: boolean; vx: number; vy: number; spin: number; a: number; homeX: number; homeY: number }
export type Phase = "ready" | "countdown" | "you" | "back" | "nobody" | "done";
export interface Sim {
  phase: Phase;
  t: number; // seconds in this phase
  lapTime: number;
  car: Pose;
  heading: number; // which way it is really moving
  speed: number;
  steer: number;
  progress: number; // metres along the lap
  cones: Cone[];
  hits: number;
  trail: { x: number; y: number; gap: boolean }[];
}

/** The middle of the lane, `s` metres into the lap. */
export function lane(s: number): Pose {
  const half = LAP / 2;
  const c = Math.min(Math.max(s, 0), LAP);
  if (c <= half) {
    const th = Math.PI - c / R; // clockwise round (R, 0), from its left side
    return { x: R + R * Math.cos(th), y: R * Math.sin(th), a: th - Math.PI / 2 };
  }
  const th = (c - half) / R; // anticlockwise round (-R, 0), from its right side
  return { x: -R + R * Math.cos(th), y: R * Math.sin(th), a: th + Math.PI / 2 };
}

const offLane = (x: number, y: number) => Math.min(Math.abs(Math.hypot(x - R, y) - R), Math.abs(Math.hypot(x + R, y) - R));

/** Blue on the car's left and yellow on its right, as on a driverless course; none where the two circles share the road. */
export function buildCones(): Cone[] {
  const cones: Cone[] = [];
  for (const [cx, inner, outer] of [[R, "yellow", "blue"], [-R, "blue", "yellow"]] as const) {
    for (const [radius, side] of [[R - HALF_LANE, inner], [R + HALF_LANE, outer]] as const) {
      const n = Math.round((2 * Math.PI * radius) / 2.3);
      for (let i = 0; i < n; i++) {
        const th = ((i + 0.5) / n) * 2 * Math.PI;
        const x = cx + radius * Math.cos(th);
        const y = radius * Math.sin(th);
        if (offLane(x, y) < HALF_LANE - 0.05) continue;
        if (cones.some((c) => Math.hypot(c.x - x, c.y - y) < 1.1)) continue;
        cones.push({ x, y, side, hit: false, vx: 0, vy: 0, spin: 0, a: 0, homeX: x, homeY: y });
      }
    }
  }
  return cones;
}

export function createSim(): Sim {
  const start = lane(0);
  return { phase: "ready", t: 0, lapTime: 0, car: start, heading: start.a, speed: 0, steer: 0, progress: 0, cones: buildCones(), hits: 0, trail: [] };
}

export function start(sim: Sim) {
  Object.assign(sim, createSim(), { phase: "countdown" });
}

/** Straight to the score, whatever the empty car was doing. */
export function skip(sim: Sim) {
  if (sim.phase === "nobody") enter(sim, "done");
}

function enter(sim: Sim, phase: Phase) {
  sim.phase = phase;
  sim.t = 0;
}

function place(sim: Sim, s: number) {
  sim.car = lane(s);
  sim.heading = sim.car.a;
  sim.steer = 0;
}

export const touches = (car: Pose, c: { x: number; y: number }) => {
  const dx = c.x - car.x;
  const dy = c.y - car.y;
  const along = dx * Math.cos(car.a) + dy * Math.sin(car.a);
  const across = -dx * Math.sin(car.a) + dy * Math.cos(car.a);
  return Math.abs(along) < CAR.length / 2 + CONE_R && Math.abs(across) < CAR.width / 2 + CONE_R;
};

function rollCones(sim: Sim, dt: number) {
  for (const c of sim.cones) {
    if (!c.hit) continue;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.a += c.spin * dt;
    const drag = Math.exp(-3.2 * dt);
    c.vx *= drag;
    c.vy *= drag;
    c.spin *= drag;
  }
}

/** `input`: -1 is left, 1 is right. Call with a small fixed dt. */
export function step(sim: Sim, input: number, dt: number) {
  sim.t += dt;
  rollCones(sim, dt);

  if (sim.phase === "countdown") {
    if (sim.t >= COUNTDOWN) enter(sim, "you");
    return;
  }
  if (sim.phase === "back") {
    sim.lapTime += dt;
    if (sim.t >= PUT_BACK) enter(sim, "you");
    return;
  }
  if (sim.phase === "nobody") {
    const ease = Math.min(1, sim.t / 0.6);
    sim.progress = Math.min(LAP, sim.progress + NOBODY_SPEED * ease * dt);
    place(sim, sim.progress);
    if (sim.progress >= LAP) enter(sim, "done");
    return;
  }
  if (sim.phase !== "you") return;

  sim.lapTime += dt;
  sim.steer += (Math.max(-1, Math.min(1, input)) - sim.steer) * (1 - Math.exp(-STEER_RATE * dt));
  sim.speed += (SPEED - sim.speed) * (1 - Math.exp(-2.5 * dt));
  const { car } = sim;
  const bend = sim.progress < LAP / 2 ? 1 : -1; // right, then left
  car.a -= (sim.steer * TURN + (bend * HELP * SPEED) / R) * (sim.speed / SPEED) * dt;
  sim.heading += (car.a - sim.heading) * (1 - Math.exp(-GRIP * dt));
  car.x += Math.cos(sim.heading) * sim.speed * dt;
  car.y += Math.sin(sim.heading) * sim.speed * dt;

  const last = sim.trail[sim.trail.length - 1];
  if (!last || Math.hypot(last.x - car.x, last.y - car.y) > 0.35) {
    sim.trail.push({ x: car.x, y: car.y, gap: !last || Math.hypot(last.x - car.x, last.y - car.y) > 1.5 });
  }

  for (const c of sim.cones) {
    if (c.hit || !touches(car, c)) continue;
    c.hit = true;
    sim.hits++;
    const away = Math.atan2(c.y - car.y, c.x - car.x);
    c.vx = Math.cos(sim.heading) * sim.speed * 0.8 + Math.cos(away) * 3;
    c.vy = Math.sin(sim.heading) * sim.speed * 0.8 + Math.sin(away) * 3;
    c.spin = c.side === "blue" ? 11 : -11;
    sim.speed *= 0.82;
  }

  // progress is looked for only just ahead of where it was, so that the crossing cannot be mistaken for the other circle
  let best = Infinity;
  let bestS = sim.progress;
  for (let s = Math.max(0, sim.progress - 1); s <= Math.min(LAP, sim.progress + 3); s += 0.1) {
    const p = lane(s);
    const d = Math.hypot(p.x - car.x, p.y - car.y);
    if (d < best) [best, bestS] = [d, s];
  }
  sim.progress = Math.max(sim.progress, bestS);

  if (sim.progress >= LAP - 0.3 || sim.lapTime > TIME_LIMIT) {
    // the cones stand up again for the other car
    for (const c of sim.cones) Object.assign(c, { x: c.homeX, y: c.homeY, a: 0, hit: false, vx: 0, vy: 0, spin: 0 });
    sim.progress = 0;
    sim.trail = [];
    place(sim, 0);
    enter(sim, "nobody");
  } else if (best > LOST) {
    place(sim, sim.progress);
    sim.speed = 0;
    enter(sim, "back");
  }
}

export function verdict(hits: number): string {
  if (hits === 0) return "You tied with Nobody. Say that out loud.";
  if (hits <= 3) return "Nobody beat you. Barely.";
  if (hits <= 12) return "Nobody is better at this than you.";
  return "Those cones were just standing there.";
}
