// The movers of the urban landing area (see uav.ts). A delivery drone shuttles between a depot and a customer on either side of a warehouse
// complex that has no way through (so nobody could just walk the parcels across), carrying a parcel each way:
//
//   1. at a stop it sits on the pad. The parcel it brought is slid out onto the ground; the person at that stop (the depot's worker, the
//      customer) comes out of a door carrying the parcel that goes back, bends down, puts it on the ground beside the pad and picks up the
//      one the drone brought, and walks away with it;
//   2. the new parcel is slid in under the drone, which takes off and flies over the roofs to the other stop;
//   3. coming down there it watches the pad's keep-out ring (RING). Whatever walks, rides or drives into it (or is about to) is FLAGGED: a red
//      box goes round it, the ring turns red, and the drone climbs a little and waits until the way has been clear for a moment, then
//      comes down again. The drone's own schedule sends something through the ring on every landing, so that it is always seen to happen.
//
// Everybody in the street goes from a door to a door; every route starts and ends inside a building (or under a gate house over the road),
// where the walls hide it, so nobody ever appears from nowhere. Cars stop for whoever is in their way, and a bus or a parking car stops where it
// is going for a while.
//
// Like drive.ts and errand.ts, the movers only set the prop's x and z (and the heading); the hover lift owns its height. The drone is
// told how high it is (`userData.setFlight`), a walker how it walks (`userData.pose`); a mover that has been flagged is told so by
// `userData.setAlert`. They share the state in their `UavWorld` (uavworld.ts).
import type { CatmullRomCurve3, Group } from "three";
import { lapCurve } from "./drive";
import type { AnimCtx } from "./models";
import type { UavActor } from "./scenes";
import { RING, alertActive } from "./uavworld";
import type { MoverKind, UavWorld } from "./uavworld";

export interface DronePose {
  alt: number; // height above its pad, px
  power: number; // 0 rotors still .. 1 flying
  alert: number; // 0 .. 1, how far it is on a flagged mover
  aim: { dx: number; dz: number }; // from the drone to the mover it has flagged (world px)
  dt: number;
  t: number;
}

/** What the people are told each frame (`userData.pose`). */
export interface WalkPose {
  phase: number; // radians through the stride
  swing: number; // 0 standing .. 1 walking
  bend: number; // 0 upright .. 1 bent right over to pick something up
  carry: number; // 0 .. 1, the parcel held in both hands
  t: number;
}

/** What the cyclists and the cars are told each frame: how far the wheels have turned. */
export interface RidePose {
  phase: number;
  t: number;
}

const MOVER = {
  ped: { speed: 19, r: 2.6, wheel: 0 },
  cyclist: { speed: 38, r: 4.6, wheel: 2.6 },
  car: { speed: 46, r: 7.6, wheel: 1.7 },
} as const;

/** The drone flags whatever is in the ring, or will be within this long (seconds, at the speed it is going). */
const FORESEE = 1.0;

// the drone
const CRUISE = 36; // the height it crosses the roofs at (px): clear of the tallest building in the block
const ALERT_ALT = 15; // the height at which the intruder is meant to arrive in the ring
const FLY_SPEED = 32; // px/s between the pads
const CLIMB = 16; // px/s
const WALK = 20; // px/s, the people swapping the parcels

const smooth = (k: number) => {
  const c = Math.min(1, Math.max(0, k));
  return c * c * (3 - 2 * c);
};
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const between = ([a, b]: number[]) => a + Math.random() * (b - a);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** Seconds to come down from `from` to `to` (it slows as it nears the ground: speed = 3 + 0.2 * height px/s). */
const descentTime = (from: number, to: number) => (from <= to ? 0 : Math.log((3 + 0.2 * from) / (3 + 0.2 * to)) / 0.2);

/** Gives `model` the part it plays in the scene. */
export function attachUav(model: Group, a: UavActor) {
  switch (a.kind) {
    case "pad":
      return; // (it only reads the world: see padModel)
    case "drone":
      attachDrone(model, a.world);
      return;
    case "parcel":
      attachParcel(model, a.world, a.index);
      return;
    case "person":
      attachPerson(model, a.world, a.stop, a.route);
      return;
    case "mover":
      attachMover(model, a);
      return;
  }
}

// ---------------------------------------------------------------- the drone

type Phase = "landed" | "takeoff" | "cruise" | "descend" | "hold";
/** What is sent through a pad's ring as the drone comes down onto it, in turn. */
const INTRUDERS: MoverKind[][] = [
  ["ped", "car", "cyclist", "ped", "cyclist", "car"], // the depot, by its road
  ["ped", "cyclist", "car", "ped", "cyclist"], // the customer, by theirs
];

function attachDrone(model: Group, w: UavWorld) {
  const setFlight = model.userData.setFlight as (p: DronePose) => void;

  let phase: Phase = "landed";
  let since = 0;
  let alt = 0;
  let power = 0;
  let holdTo = 0;
  let clearFor = 0;
  let alertAmt = 0;
  let last = -1;
  let first = true; // the first visit: it has brought nothing, and was parked here from the start
  let target: 0 | 1 = 0; // the stop it is flying to or coming down onto
  let flightFrom = { x: 0, z: 0 };
  let flightDur = 1;
  const visits = [0, 0]; // how many times it has come down on each pad, for the order the intruders come in
  // what it does while it sits on the pad
  let slidOut = -1; // when the parcel it brought began to slide out
  let loadAt = -1; // when the one that goes back began to slide in
  let loadedAt = -1; // ... and when it was in
  const pos = { x: w.stops[0].pad.x, z: w.stops[0].pad.z };
  const aim = { dx: 0, dz: 0 };

  /** Sends a mover of this kind through this pad's ring so that it gets there when the drone is at about ALERT_ALT. */
  const schedule = (t: number, kind: MoverKind, pad: number) => {
    // (a car keeps to its lane, so it only goes the one way)
    const ok = (l: { fwd: (number | null)[]; rev: (number | null)[] }) => (kind === "car" ? l.fwd[pad] != null : l.fwd[pad] != null || l.rev[pad] != null);
    const free = w.launchers.filter((l) => l.kind === kind && !l.busy() && ok(l.lead));
    if (!free.length) return;
    const l = free[Math.floor(Math.random() * free.length)];
    const f = l.lead.fwd[pad];
    const r = l.lead.rev[pad];
    const rev = kind === "car" ? false : f == null ? true : r == null ? false : Math.random() < 0.5;
    const lead = (rev ? r : f) ?? 0;
    l.launch(Math.max(t + 0.15, t + descentTime(alt, ALERT_ALT) - lead), rev);
  };

  /** Looks at the ring of the pad it is coming down onto: flags every mover that is in it, or will be within a moment. Returns how many. */
  const scan = (t: number) => {
    const P = w.stops[target].pad;
    let n = 0;
    for (const [id, m] of w.movers) {
      if (t - m.t > 0.4) continue;
      for (const h of [0, 0.35, 0.7, FORESEE]) {
        if (Math.hypot(m.x + m.vx * h - P.x, m.z + m.vz * h - P.z) < RING + m.r) {
          w.alerts.set(id, { until: t + 0.7, pad: target });
          n++;
          break;
        }
      }
    }
    return n;
  };

  const beginVisit = (t: number, stop: 0 | 1) => {
    phase = "landed";
    since = t;
    w.at = stop;
    w.personGo[stop] = false;
    w.swapped[stop] = 0;
    slidOut = -1;
    loadAt = -1;
    loadedAt = -1;
  };

  model.userData.animate = ({ t }: AnimCtx) => {
    if (t <= 0) {
      // reduced motion (and the very first frame, when the clock still reads 0): the drone sits on the first pad. This must not touch the
      // world: the visit's own bookkeeping starts when the clock has started.
      model.visible = true;
      model.position.x = pos.x;
      model.position.z = pos.z;
      setFlight({ alt: 0, power: 0, alert: 0, aim, dt: 0, t: 0 });
      return;
    }
    const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, t - last));
    last = t;
    if (first && since === 0) since = t;
    const e = t - since;
    const s = w.at;
    let alerting = false;

    if (phase === "landed") {
      power = first ? 0 : Math.max(0, 1 - e / 0.9);
      // somebody comes out for the parcel (at the start, with the drone just parked, a little later)
      if (!w.personGo[s] && e >= (first ? 1.2 : 0.4)) {
        w.out = w.cargo === null ? 0 : ((1 - w.cargo) as 0 | 1);
        w.personGo[s] = true;
      }
      // what it brought is slid out onto the ground
      if (w.cargo !== null && slidOut < 0 && e > 0.5) {
        slidOut = t;
        const p = w.parcels[w.cargo];
        p.state = "slide";
        p.from = { ...w.stops[s].pad };
        p.to = { ...w.stops[s].spot };
        p.k = 0;
        p.under = "from";
      }
      if (w.cargo !== null && slidOut >= 0) {
        const p = w.parcels[w.cargo];
        if (p.state === "slide") {
          p.k = smooth((t - slidOut) / 1.0);
          if (p.k >= 1) {
            p.state = "ground";
            p.x = p.to.x;
            p.z = p.to.z;
          }
        }
      }
      // the person has put theirs down and gone: it is slid in under the drone, and the drone is off
      if (loadAt < 0 && w.swapped[s] > 0 && t >= w.swapped[s] + 0.8) {
        loadAt = t;
        const p = w.parcels[w.out];
        p.state = "slide";
        p.from = { ...w.stops[s].spot2 };
        p.to = { ...w.stops[s].pad };
        p.k = 0;
        p.under = "to";
      }
      if (loadAt >= 0 && loadedAt < 0) {
        const p = w.parcels[w.out];
        p.k = smooth((t - loadAt) / 1.0);
        if (p.k >= 1) {
          p.state = "drone";
          loadedAt = t;
        }
      }
      if (loadedAt >= 0 && t >= loadedAt + 0.6) {
        w.cargo = w.out;
        phase = "takeoff";
        since = t;
        first = false;
      }
    } else if (phase === "takeoff") {
      power = Math.min(1, e / 0.7);
      if (e > 0.6) alt = Math.min(16, alt + CLIMB * 0.9 * dt);
      if (alt >= 15.5) {
        target = (1 - s) as 0 | 1;
        w.at = target;
        phase = "cruise";
        since = t;
        flightFrom = { x: pos.x, z: pos.z };
        const to = w.stops[target].pad;
        flightDur = (Math.hypot(to.x - flightFrom.x, to.z - flightFrom.z) / FLY_SPEED) * 1.3;
      }
    } else if (phase === "cruise") {
      const to = w.stops[target].pad;
      const u = Math.min(1, e / flightDur);
      const k = smooth(u);
      pos.x = lerp(flightFrom.x, to.x, k);
      pos.z = lerp(flightFrom.z, to.z, k);
      alt = lerp(16, CRUISE, smooth(u / 0.3));
      power = 1;
      if (u >= 1) {
        phase = "descend";
        const order = INTRUDERS[target];
        schedule(t, order[visits[target]++ % order.length], target);
      }
    } else if (phase === "descend") {
      const n = scan(t);
      if (n > 0 && alt > 2.5) {
        // something is in the way: climb a little and wait
        phase = "hold";
        holdTo = Math.min(CRUISE, alt + 7);
        clearFor = 0;
      } else {
        alt = Math.max(0, alt - (3 + 0.2 * alt) * dt);
        if (alt <= 0.02) {
          alt = 0;
          beginVisit(t, target);
        }
      }
      alerting = n > 0;
    } else {
      const n = scan(t);
      clearFor = n > 0 ? 0 : clearFor + dt;
      alt += Math.min(CLIMB * dt, Math.max(0, holdTo - alt));
      alerting = n > 0 || alertActive(w, t, target);
      if (clearFor > 0.6 && alt >= holdTo - 0.2) {
        phase = "descend";
        if (Math.random() < 0.2) {
          const order = INTRUDERS[target];
          schedule(t, order[Math.floor(Math.random() * order.length)], target); // sometimes another one turns up
        }
      }
    }

    // the flag: which mover it is looking at (the nearest flagged one), and how far it is locked on
    let best = Infinity;
    for (const [id, f] of w.alerts) {
      const m = w.movers.get(id);
      if (f.until <= t || f.pad !== target || !m || t - m.t > 0.4) continue;
      const d = Math.hypot(m.x - pos.x, m.z - pos.z);
      if (d < best) {
        best = d;
        aim.dx = m.x - pos.x;
        aim.dz = m.z - pos.z;
      }
    }
    alertAmt += ((alerting && best < Infinity ? 1 : 0) - alertAmt) * (1 - Math.exp(-dt * 10));

    // (on the ground it sits exactly on its pad)
    if (phase === "landed" || phase === "takeoff") {
      const P = w.stops[s].pad;
      pos.x = P.x;
      pos.z = P.z;
    }
    model.position.x = pos.x;
    model.position.z = pos.z;
    w.drone.x = pos.x;
    w.drone.z = pos.z;
    w.drone.alt = alt;
    setFlight({ alt, power, alert: alertAmt < 0.01 ? 0 : alertAmt, aim, dt, t });
  };
}

// ---------------------------------------------------------------- the parcels

function attachParcel(model: Group, w: UavWorld, index: 0 | 1) {
  const setCarry = model.userData.setCarry as (y: number) => void;
  const p = w.parcels[index];
  model.visible = false;
  model.userData.animate = ({ t }: AnimCtx) => {
    if (t <= 0) return; // reduced motion: nothing is being delivered
    model.visible = p.state === "ground" || p.state === "slide" || p.state === "drone";
    if (!model.visible) return;
    if (p.state === "drone") {
      model.position.x = w.drone.x;
      model.position.z = w.drone.z;
      setCarry(w.drone.alt + 0.45); // slung between the drone's legs, under its body
    } else if (p.state === "slide") {
      model.position.x = lerp(p.from.x, p.to.x, p.k);
      model.position.z = lerp(p.from.z, p.to.z, p.k);
      setCarry(0.45 * (p.under === "from" ? 1 - p.k : p.k)); // (it is a hair up while it is under the drone)
    } else {
      model.position.x = p.x;
      model.position.z = p.z;
      setCarry(0);
    }
  };
}

// ---------------------------------------------------------------- the people who swap the parcels

function attachPerson(model: Group, w: UavWorld, stop: 0 | 1, route: { x: number; y: number }[]) {
  const id = w.nextId++;
  const pose = model.userData.pose as (p: WalkPose) => void;
  const curve = lapCurve(route);
  const L = curve.getLength();
  const door = curve.getPointAt(0);
  const goal = curve.getPointAt(1);
  const spot = w.stops[stop].spot;
  const faceParcel = Math.atan2(spot.z - goal.z, spot.x - goal.x);
  const setAlert = model.userData.setAlert as ((amount: number, t: number) => void) | undefined;

  let mode: "in" | "out" | "pick" | "back" = "in";
  let start = 0;
  let heading = 0;
  let phase = 0;
  let carry = 0;
  let alertAmt = 0;
  let out: 0 | 1 = 0; // the parcel they bring
  let got: 0 | 1 | null = null; // the one the drone brought, which they take
  let placed = false;
  let picked = false;
  let last = -1;
  model.visible = false;

  const publish = (t: number, speed: number) =>
    w.movers.set(id, {
      kind: "ped",
      x: model.position.x,
      z: model.position.z,
      r: MOVER.ped.r,
      speed,
      vx: Math.cos(heading) * speed,
      vz: Math.sin(heading) * speed,
      t,
    });

  model.userData.animate = ({ t }: AnimCtx) => {
    if (t <= 0) return; // reduced motion: nobody comes out
    const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, t - last));
    last = t;
    if (mode === "in") {
      model.visible = false;
      w.movers.delete(id);
      if (!w.personGo[stop]) return;
      w.personGo[stop] = false;
      mode = "out";
      start = t;
      model.visible = true;
      out = w.out;
      got = w.cargo;
      placed = false;
      picked = false;
      w.parcels[out].state = "held";
      const d = curve.getTangentAt(0);
      heading = Math.atan2(d.z, d.x);
      carry = 1; // the parcel that goes back, in both hands
    }

    let swing = 0;
    let bend = 0;
    let wantHeading = heading;
    if (mode === "out") {
      const s = Math.min(L, (t - start) * WALK);
      const p = curve.getPointAt(s / L);
      const d = curve.getTangentAt(s / L);
      model.position.x = p.x;
      model.position.z = p.z;
      wantHeading = Math.atan2(d.z, d.x);
      swing = 1;
      if (s >= L) {
        mode = "pick";
        start = t;
      }
    } else if (mode === "pick") {
      const k = t - start;
      model.position.x = goal.x;
      model.position.z = goal.z;
      wantHeading = faceParcel;
      bend = smooth(k / 0.6) * (1 - smooth((k - 1.8) / 0.6));
      if (k >= 0.6 && !placed) {
        // theirs goes down on the ground beside the pad
        placed = true;
        const p = w.parcels[out];
        p.state = "ground";
        p.x = w.stops[stop].spot2.x;
        p.z = w.stops[stop].spot2.z;
      }
      if (got !== null && k >= 1.3 && !picked) {
        // and the one the drone brought is picked up
        picked = true;
        w.parcels[got].state = "held";
      }
      // (their own is in both hands until it goes down; then, if there is one to take, the other comes up into them)
      if (!placed) carry = 1;
      else if (got !== null && k >= 1.3) carry = smooth((k - 1.3) / 0.4);
      else carry = 1 - smooth((k - 0.6) / 0.3);
      if (k >= 2.4) {
        mode = "back";
        start = t;
        w.swapped[stop] = t; // the drone may take theirs now
      }
    } else {
      const s = Math.max(0, L - (t - start) * WALK);
      const p = curve.getPointAt(s / L);
      const d = curve.getTangentAt(s / L);
      model.position.x = p.x;
      model.position.z = p.z;
      wantHeading = Math.atan2(-d.z, -d.x);
      swing = 1;
      carry = picked ? 1 : 0;
      if (s <= 0.01) {
        // through the door, and the parcel with them
        mode = "in";
        model.visible = false;
        model.position.x = door.x;
        model.position.z = door.z;
        w.movers.delete(id);
        if (picked && got !== null) w.parcels[got].state = "idle";
        return;
      }
    }
    heading += wrap(wantHeading - heading) * (1 - Math.exp(-dt * 10));
    model.rotation.y = -heading;
    phase += dt * 0.4 * WALK * swing;
    pose({ phase, swing, bend, carry, t });
    // (the drone flags them too, if they are still in its ring when it comes down)
    alertAmt += (((w.alerts.get(id)?.until ?? 0) > t ? 1 : 0) - alertAmt) * (1 - Math.exp(-dt * 10));
    setAlert?.(alertAmt < 0.01 ? 0 : alertAmt, t);
    publish(t, swing * WALK);
  };
}

// ---------------------------------------------------------------- the street

/** Seconds from setting off, along `curve` (length L) at `speed`, until the drone flags the mover at each pad (it is in the ring, or will be within FORESEE), going each way. */
function leads(w: UavWorld, curve: CatmullRomCurve3, L: number, speed: number, r: number) {
  const N = Math.max(2, Math.round(L));
  const ahead = Math.round(speed * FORESEE);
  const pts = Array.from({ length: N + 1 }, (_, i) => curve.getPointAt(i / N));
  const fwd: (number | null)[] = [];
  const rev: (number | null)[] = [];
  for (const stop of w.stops) {
    const inRing = (i: number) => Math.hypot(pts[i].x - stop.pad.x, pts[i].z - stop.pad.z) < RING + r;
    let first = -1;
    let last = -1;
    for (let i = 0; i <= N; i++) {
      if (first < 0 && (inRing(i) || inRing(Math.min(N, i + ahead)))) first = i; // going forward
      if (inRing(i) || inRing(Math.max(0, i - ahead))) last = i; // going back
    }
    fwd.push(first < 0 ? null : ((first / N) * L) / speed);
    rev.push(first < 0 ? null : (((N - last) / N) * L) / speed);
  }
  return { fwd, rev };
}

function attachMover(model: Group, a: Extract<UavActor, { kind: "mover" }>) {
  const w = a.world;
  const id = w.nextId++;
  const cfg = MOVER[a.mover];
  const speed = a.speed ?? cfg.speed;
  const r = a.r ?? cfg.r;
  const curve = lapCurve(a.path);
  const L = curve.getLength();
  const pose = model.userData.pose as ((p: WalkPose & RidePose) => void) | undefined;
  const setAlert = model.userData.setAlert as ((amount: number, t: number) => void) | undefined;
  const ambient = a.role === "ambient";
  const gap = a.gap ?? [10, 20];
  // where it stops for a while (a bus at its stop, a car parking): how far along the route that is, and for how long
  const lengths = curve.getLengths();
  const stops = (a.stops ?? []).map((st) => ({
    s: lengths[Math.round((st.at / (a.path.length - 1)) * (lengths.length - 1))],
    secs: st.secs,
    until: 0,
    done: false,
  }));

  let active = false;
  let rev = false;
  let s = 0; // how far along its route (px), whichever way it goes
  let v = 0; // how fast it is going now (px/s): a car that stops for somebody is not at its speed
  let next = -1;
  let pending: { at: number; rev: boolean } | null = null;
  let phase = 0;
  let alertAmt = 0;
  let last = -1;
  model.visible = false;

  if (!ambient) {
    w.launchers.push({
      id,
      kind: a.mover,
      busy: () => active || pending !== null,
      lead: leads(w, curve, L, speed, r),
      launch: (at, rv) => {
        pending = { at, rev: rv };
      },
    });
  }

  model.userData.animate = ({ t }: AnimCtx) => {
    if (t <= 0) return; // reduced motion: the street is empty
    const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, t - last));
    last = t;
    if (!active) {
      // nobody leaves while somebody is still in the way at the start of the route (two cars in a lane, two people at a door)
      const clear = () => {
        const q = curve.getPointAt((pending ? pending.rev : rev) ? 1 : 0);
        const room = a.mover === "car" ? r + 6 : r + 3;
        for (const [oid, o] of w.movers) {
          if (oid !== id && t - o.t < 0.4 && Math.hypot(o.x - q.x, o.z - q.z) < room + o.r) return false;
        }
        return true;
      };
      if (ambient) {
        if (next < 0) next = t + between([0.5, gap[1]]);
        if (t >= next) {
          if (clear()) {
            active = true;
            s = 0;
            v = speed;
            for (const st of stops) {
              st.done = false;
              st.until = 0;
            }
          } else next = t + 0.4;
        }
      } else if (pending && t >= pending.at && !clear()) {
        pending.at = t + 0.4;
      } else if (pending && t >= pending.at) {
        active = true;
        s = 0;
        v = speed;
        rev = pending.rev;
        pending = null;
        for (const st of stops) {
          st.done = false;
          st.until = 0;
        }
      }
      if (!active) {
        model.visible = false;
        w.movers.delete(id);
        return;
      }
      model.visible = true;
    }
    if (s >= L) {
      // it has gone in at the other end, behind a wall
      active = false;
      model.visible = false;
      w.movers.delete(id);
      if (ambient) {
        next = t + between(gap);
        if (a.mover !== "car") rev = !rev; // (a person or a cyclist comes back the other way next time; the traffic keeps to its lane)
      }
      return;
    }
    const u = rev ? 1 - s / L : s / L;
    const p = curve.getPointAt(u);
    const d = curve.getTangentAt(u);
    const hx = rev ? -d.x : d.x;
    const hz = rev ? -d.z : d.z;

    // it slows into the place it is going to stop at, waits there, and goes on
    let want = speed;
    if (!rev) {
      const st = stops.find((x) => !x.done);
      if (st) {
        const toStop = st.s - s;
        if (st.until > 0 && t < st.until) want = 0;
        else if (st.until > 0) st.done = true;
        else if (toStop < 0.8) st.until = t + between(st.secs);
        else want = Math.min(want, toStop * 2.2);
      }
    }
    // a car stops for whoever (or whatever) is in its way
    if (a.mover === "car") {
      for (const [oid, o] of w.movers) {
        if (oid === id || t - o.t > 0.4) continue;
        const dx = o.x - p.x;
        const dz = o.z - p.z;
        const ahead = dx * hx + dz * hz;
        const aside = Math.abs(-dx * hz + dz * hx);
        if (ahead > 0 && ahead < r + o.r + 5 + v * 0.4 && aside < 3.5 + o.r * 0.7) {
          want = 0;
          break;
        }
      }
    }
    v += (want - v) * (1 - Math.exp(-dt * (want < v ? 7 : 3)));
    s += v * dt;

    model.position.x = p.x;
    model.position.z = p.z;
    model.rotation.y = -Math.atan2(hz, hx);
    phase += a.mover === "ped" ? dt * 0.4 * v : (dt * v) / (cfg.wheel || 1);
    pose?.({ phase, swing: Math.min(1, v / speed), bend: 0, carry: 0, t });
    const flagged = (w.alerts.get(id)?.until ?? 0) > t;
    alertAmt += ((flagged ? 1 : 0) - alertAmt) * (1 - Math.exp(-dt * 10));
    setAlert?.(alertAmt < 0.01 ? 0 : alertAmt, t);
    w.movers.set(id, { kind: a.mover, x: p.x, z: p.z, r, speed: v, vx: hx * v, vz: hz * v, t });
  };
}
