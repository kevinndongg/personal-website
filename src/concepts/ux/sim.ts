// The toy: a car in a parking lot, and the car's own idea of where it is. It is a small, real extended Kalman filter with no drawing in it, so
// it can be stepped in Node. It was written for this page: it is not the racing team's code, and its numbers are not Kevin's results.
//
// The car measures its own motion, slightly wrong (it over-reads distance and its gyro has a bias), so its estimate drifts. When it may look at
// the cones, whose places it knows, it measures how far away and in which direction each is, and corrects itself.

export interface Pose {
  x: number;
  y: number;
  a: number; // heading, radians
}
export interface Cone {
  x: number;
  y: number;
  side: "blue" | "yellow";
}
export type Mood = "found" | "drifting" | "lost" | "unaware" | "confused";

export interface Lot {
  w: number; // metres
  h: number;
  cones: Cone[];
}

const BIAS_DISTANCE = 1.12;
const BIAS_TURN = 0.085; // rad/s, only while moving
const RANGE_NOISE = 0.12;
const BEARING_NOISE = 0.02;
const LOOK_EVERY = 0.1; // seconds
const CONFUSED_FOR = 1.1; // how long it puzzles over cones that make no sense before it works out where it must be

export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A lot of this size, with cones around the edge of it. */
export function makeLot(w: number, h: number): Lot {
  const spots: [number, number, Cone["side"]][] = [
    [0.07, 0.14, "blue"], [0.35, 0.09, "blue"], [0.65, 0.09, "blue"], [0.93, 0.14, "blue"], [0.95, 0.5, "blue"],
    [0.93, 0.86, "yellow"], [0.65, 0.92, "yellow"], [0.35, 0.92, "yellow"], [0.07, 0.86, "yellow"], [0.05, 0.5, "yellow"],
  ];
  return { w, h, cones: spots.map(([x, y, side]) => ({ x: x * w, y: y * h, side })) };
}

export function createSim(lot: Lot, random: () => number = Math.random) {
  const gauss = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const range = Math.max(lot.w, lot.h) * 0.62;
  const top = clamp(lot.w * 0.3, 3.4, 6.5); // m/s: crosses the lot in a few seconds, whatever its size

  const car: Pose = { x: lot.w * 0.3, y: lot.h * 0.58, a: -0.25 };
  const ghost: Pose = { ...car };
  let P = [0.01, 0, 0, 0, 0.01, 0, 0, 0, 0.001]; // the covariance, row by row
  let speed = 0;
  let turn = 0;
  let seeCones = false;
  let wander = false;
  let target: { x: number; y: number } | null = null;
  let keys = { drive: 0, steer: 0 };
  let sinceLook = 0;
  let surprise = 0;
  let confused = 0; // seconds left of puzzling
  let kidnapped = false;
  let visible: Cone[] = [];

  const waypoint = () => {
    // somewhere inside the ring of cones, and far enough away to be worth going to
    for (let i = 0; i < 20; i++) {
      const p = { x: lot.w * (0.2 + 0.6 * random()), y: lot.h * (0.24 + 0.52 * random()) };
      if (Math.hypot(p.x - car.x, p.y - car.y) > lot.w * 0.28) return p;
    }
    return { x: lot.w - car.x, y: lot.h - car.y };
  };

  function drive(dt: number) {
    let want = 0;
    let steer = 0;
    if (keys.drive || keys.steer) {
      want = keys.drive * top * 0.75;
      steer = keys.steer * 2.4;
    } else {
      if (wander && !target) target = waypoint();
      if (target) {
        const dx = target.x - car.x;
        const dy = target.y - car.y;
        const left = Math.hypot(dx, dy);
        if (left < (wander ? 0.9 : 0.25)) target = wander ? waypoint() : null;
        else {
          const off = wrap(Math.atan2(dy, dx) - car.a);
          steer = clamp(off * 4, -3.4, 3.4);
          want = Math.min(top * (wander ? 0.6 : 1), left * 2.6) * Math.max(0.12, Math.cos(off));
        }
      }
    }
    speed += (want - speed) * Math.min(1, dt * 7);
    if (Math.abs(speed) < 0.01) speed = 0;
    turn = steer;
    car.a = wrap(car.a + turn * dt);
    const x = clamp(car.x + speed * Math.cos(car.a) * dt, 0.8, lot.w - 0.8);
    const y = clamp(car.y + speed * Math.sin(car.a) * dt, 0.8, lot.h - 0.8);
    const moved = Math.hypot(x - car.x, y - car.y) * Math.sign(speed);
    car.x = x;
    car.y = y;
    return moved;
  }

  function predict(moved: number, dt: number) {
    const moving = moved !== 0 || turn !== 0;
    if (!moving) return;
    const d = moved * BIAS_DISTANCE + gauss() * 0.03 * Math.sqrt(Math.abs(moved));
    const da = turn * dt + (moved ? BIAS_TURN * dt : 0) + gauss() * 0.02 * Math.sqrt(dt);
    ghost.a = wrap(ghost.a + da);
    const c = Math.cos(ghost.a);
    const s = Math.sin(ghost.a);
    ghost.x += d * c;
    ghost.y += d * s;
    // P = F P F' + Q, with F the identity but for how a heading error moves the position
    const fx = -d * s;
    const fy = d * c;
    const [a, b, e, , g, h, , , k] = P;
    const xx = a + 2 * fx * e + fx * fx * k;
    const xy = b + fx * h + fy * e + fx * fy * k;
    const yy = g + 2 * fy * h + fy * fy * k;
    const xa = e + fx * k;
    const ya = h + fy * k;
    const along = 0.07 * Math.abs(d); // generous, since the real error is a steady bias and not noise
    const across = 0.012 * Math.abs(d);
    const n = xy + (along - across) * c * s;
    P = [xx + along * c * c + across * s * s, n, xa, n, yy + along * s * s + across * c * c, ya, xa, ya, k + (moved ? 0.022 : 0.002) * dt + 0.0005 * Math.abs(da)];
  }

  /** One cone's measurement of range and bearing, folded in one number at a time. Returns how surprising it was (about 1 a number if all is well). */
  function correct(cone: Cone, r: number, b: number) {
    let odd = 0;
    for (const kind of ["range", "bearing"] as const) {
      const dx = cone.x - ghost.x;
      const dy = cone.y - ghost.y;
      const q = Math.max(0.05, dx * dx + dy * dy);
      const d = Math.sqrt(q);
      const H = kind === "range" ? [-dx / d, -dy / d, 0] : [dy / q, -dx / q, -1];
      const miss = kind === "range" ? r - d : wrap(b - (Math.atan2(dy, dx) - ghost.a));
      const PH = [0, 1, 2].map((i) => P[i * 3] * H[0] + P[i * 3 + 1] * H[1] + P[i * 3 + 2] * H[2]);
      const S = H[0] * PH[0] + H[1] * PH[1] + H[2] * PH[2] + (kind === "range" ? RANGE_NOISE : BEARING_NOISE) ** 2;
      odd += (miss * miss) / S;
      const K = PH.map((v) => v / S);
      ghost.x += K[0] * miss;
      ghost.y += K[1] * miss;
      ghost.a = wrap(ghost.a + K[2] * miss);
      P = P.map((v, i) => v - K[Math.floor(i / 3)] * PH[i % 3]);
    }
    return odd / 2;
  }

  /** Works out the pose from nothing but the cones in view: the turn and shift that best lay what it sees over where the cones are. */
  function relocate(seen: { cone: Cone; r: number; b: number }[]) {
    const n = seen.length;
    const local = seen.map(({ r, b }) => ({ x: r * Math.cos(b), y: r * Math.sin(b) }));
    const lx = local.reduce((t, p) => t + p.x, 0) / n;
    const ly = local.reduce((t, p) => t + p.y, 0) / n;
    const mx = seen.reduce((t, p) => t + p.cone.x, 0) / n;
    const my = seen.reduce((t, p) => t + p.cone.y, 0) / n;
    let cross = 0;
    let dot = 0;
    seen.forEach(({ cone }, i) => {
      const [ax, ay, bx, by] = [local[i].x - lx, local[i].y - ly, cone.x - mx, cone.y - my];
      cross += ax * by - ay * bx;
      dot += ax * bx + ay * by;
    });
    ghost.a = Math.atan2(cross, dot);
    ghost.x = mx - (lx * Math.cos(ghost.a) - ly * Math.sin(ghost.a));
    ghost.y = my - (lx * Math.sin(ghost.a) + ly * Math.cos(ghost.a));
    P = [0.05, 0, 0, 0, 0.05, 0, 0, 0, 0.005];
  }

  function look(dt: number) {
    visible = seeCones ? lot.cones.filter((c) => Math.hypot(c.x - car.x, c.y - car.y) < range) : [];
    if (!seeCones) {
      confused = 0;
      surprise = 0;
      return;
    }
    sinceLook += dt;
    if (confused > 0) confused = Math.max(1e-6, confused - dt);
    if (sinceLook < LOOK_EVERY) return;
    sinceLook = 0;
    const seen = visible.map((cone) => ({
      cone,
      r: Math.hypot(cone.x - car.x, cone.y - car.y) + gauss() * RANGE_NOISE,
      b: wrap(Math.atan2(cone.y - car.y, cone.x - car.x) - car.a + gauss() * BEARING_NOISE),
    }));
    if (confused > 0) {
      if (confused <= 1e-6 && seen.length >= 2) {
        relocate(seen);
        confused = 0;
        surprise = 0;
        kidnapped = false;
      }
      return;
    }
    // does what it sees fit where it thinks it is? If not by a long way, it stops trusting itself instead of making small corrections
    const before = { ...ghost };
    const held = P;
    let odd = 0;
    for (const s of seen) odd += correct(s.cone, s.r, s.b);
    odd /= Math.max(1, seen.length);
    surprise = Math.max(odd, surprise * 0.5);
    if (surprise > 25) {
      Object.assign(ghost, before);
      const size = (lot.w / 5) ** 2;
      P = held.map((v, i) => (i === 0 || i === 4 ? Math.max(v, size) : i === 8 ? Math.max(v, 1) : 0));
      confused = CONFUSED_FOR;
    } else kidnapped = false;
  }

  const error = () => Math.hypot(ghost.x - car.x, ghost.y - car.y);

  /** The blob: two standard deviations of position, as an ellipse. */
  function blob() {
    const [a, b, , , d] = P;
    const mid = (a + d) / 2;
    const off = Math.hypot((a - d) / 2, b);
    return { x: ghost.x, y: ghost.y, long: 2 * Math.sqrt(mid + off), short: 2 * Math.sqrt(Math.max(1e-4, mid - off)), a: 0.5 * Math.atan2(2 * b, a - d) };
  }

  /** Is the car really inside the blob? */
  function inBlob() {
    const { x, y, long, short, a } = blob();
    const [dx, dy] = [car.x - x, car.y - y];
    return Math.hypot((dx * Math.cos(a) + dy * Math.sin(a)) / long, (dy * Math.cos(a) - dx * Math.sin(a)) / short) <= 1;
  }

  function mood(): Mood {
    if (confused > 0) return "confused";
    if (kidnapped) return "unaware";
    if (error() < 0.45) return "found";
    return error() < 1.2 ? "drifting" : "lost";
  }

  return {
    lot,
    car,
    ghost,
    get visible() {
      return visible;
    },
    get seeCones() {
      return seeCones;
    },
    get wander() {
      return wander;
    },
    get busy() {
      return wander || target !== null || speed !== 0 || keys.drive !== 0 || keys.steer !== 0 || confused > 0 || seeCones;
    },
    error,
    blob,
    inBlob,
    mood,
    setCones(on: boolean) {
      seeCones = on;
      sinceLook = LOOK_EVERY;
    },
    setWander(on: boolean) {
      wander = on;
      target = null;
    },
    goTo(x: number, y: number) {
      wander = false;
      target = { x: clamp(x, 0.8, lot.w - 0.8), y: clamp(y, 0.8, lot.h - 0.8) };
    },
    halt() {
      target = null;
    },
    setKeys(drive_: number, steer: number) {
      keys = { drive: drive_, steer };
      if (drive_ || steer) {
        wander = false;
        target = null;
      }
    },
    /** Picks the car up and puts it down far away, facing another way. Nothing tells the car. */
    kidnap() {
      const from = { ...car };
      let best = { x: car.x, y: car.y };
      for (let i = 0; i < 24; i++) {
        const p = { x: lot.w * (0.16 + 0.68 * random()), y: lot.h * (0.2 + 0.6 * random()) };
        const away = (q: { x: number; y: number }) => Math.min(Math.hypot(q.x - from.x, q.y - from.y), Math.hypot(q.x - ghost.x, q.y - ghost.y));
        if (away(p) > away(best)) best = p;
      }
      car.x = best.x;
      car.y = best.y;
      car.a = wrap(from.a + 1.6 + random() * 2);
      speed = 0;
      target = null;
      confused = 0;
      kidnapped = true;
    },
    step(dt: number) {
      const moved = drive(dt);
      predict(moved, dt);
      look(dt);
    },
  };
}
export type Sim = ReturnType<typeof createSim>;
