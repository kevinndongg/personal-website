// The movers of the urban landing area (see uav.ts). A delivery drone brings a parcel to a landing pad in a busy street:
//
//   1. it leaves its hangar on a roof, comes out of the bay door and crosses the street, and starts to come down over the pad;
//   2. its camera watches the pad's keep-out ring (RING). Whatever walks, rides or drives into it (or is about to) is FLAGGED: a red box
//      goes round it, the ring turns red, and the drone climbs a little and waits until the way has been clear for a moment, then
//      comes down again. The drone's own schedule sends something through the ring on every delivery, so that it is always seen to happen;
//   3. it lands, sets the parcel on the ground beside it, and takes off again, going back to its hangar;
//   4. as it leaves, the person who ordered the parcel comes out of the door, walks to it, picks it up and takes it indoors. Once they
//      have it, the next drone is on its way.
//
// Everybody in the street goes from a door to a door (or through one of the buildings across the road): every route starts and ends
// inside a building, where the building's walls hide it, so nobody ever appears from nowhere. Cars stop for whoever is in their way.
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
const HUB_ALT = 25; // the height it sits at in its hangar (px)
const BAY_ALT = 30; // and as it comes out of the bay door
const CRUISE = 36; // the height it comes in over the pad at
const ALERT_ALT = 15; // the height at which the intruder is meant to arrive in the ring
const ARRIVE_SPEED = 32;
const DEPART_SPEED = 30;
const CLIMB = 16; // px/s
const WALK = 20; // px/s, the person collecting the parcel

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
      attachDrone(model, a);
      return;
    case "parcel":
      attachParcel(model, a.world);
      return;
    case "recipient":
      attachRecipient(model, a.world, a.route);
      return;
    case "mover":
      attachMover(model, a);
      return;
  }
}

// ---------------------------------------------------------------- the drone

type Phase = "away" | "launch" | "arrive" | "descend" | "hold" | "landed" | "takeoff" | "depart" | "dock";
const INTRUDERS: MoverKind[] = ["ped", "cyclist", "car", "ped", "cyclist", "ped", "car", "cyclist"];

function attachDrone(model: Group, a: Extract<UavActor, { kind: "drone" }>) {
  const w = a.world;
  const setFlight = model.userData.setFlight as (p: DronePose) => void;
  const P = w.pad;
  const HUB = { x: a.hub.x, z: a.hub.y };
  const BAY = { x: a.bay.x, z: a.bay.y };
  const launchDur = 1.8;
  const dockDur = 1.8;
  const arriveDur = (Math.hypot(P.x - BAY.x, P.z - BAY.z) / ARRIVE_SPEED) * 1.3;
  const departDur = (Math.hypot(P.x - BAY.x, P.z - BAY.z) / DEPART_SPEED) * 1.3;

  let phase: Phase = "away";
  let since = 0;
  let alt = HUB_ALT;
  let power = 0;
  let holdTo = 0;
  let clearFor = 0;
  let alertAmt = 0;
  let departAlt = 0;
  let deliveries = 0;
  let last = -1;
  const pos = { x: HUB.x, z: HUB.z };
  const aim = { dx: 0, dz: 0 };

  /** Sends a mover of this kind through the ring so that it gets there when the drone is at about ALERT_ALT. */
  const schedule = (t: number, kind: MoverKind) => {
    // (a car keeps to its lane, so it only goes the one way)
    const free = w.launchers.filter((l) => l.kind === kind && !l.busy() && (kind === "car" ? l.lead.fwd !== null : l.lead.fwd !== null || l.lead.rev !== null));
    if (!free.length) return;
    const l = free[Math.floor(Math.random() * free.length)];
    const rev = kind === "car" ? false : l.lead.fwd === null ? true : l.lead.rev === null ? false : Math.random() < 0.5;
    const lead = (rev ? l.lead.rev : l.lead.fwd) ?? 0;
    l.launch(Math.max(t + 0.15, t + descentTime(alt, ALERT_ALT) - lead), rev);
  };

  /** Looks at the ring: flags every mover that is in it, or will be within a moment if it goes on as it is. Returns how many. */
  const scan = (t: number) => {
    let n = 0;
    for (const [id, m] of w.movers) {
      if (t - m.t > 0.4) continue;
      for (const h of [0, 0.35, 0.7, FORESEE]) {
        if (Math.hypot(m.x + m.vx * h - P.x, m.z + m.vz * h - P.z) < RING + m.r) {
          w.alerts.set(id, t + 0.7);
          n++;
          break;
        }
      }
    }
    return n;
  };

  model.userData.animate = ({ t }: AnimCtx) => {
    if (t <= 0) {
      // reduced motion (and the very first frame, when the clock still reads 0): the drone sits on its pad with the parcel beside it. This must
      // not touch the world: the drone only leaves its hangar while no parcel is waiting, and the first frame must not leave one there.
      model.visible = true;
      model.position.x = P.x;
      model.position.z = P.z;
      setFlight({ alt: 0, power: 0, alert: 0, aim, dt: 0, t: 0 });
      return;
    }
    const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, t - last));
    last = t;
    if (w.spawnAt < 0) w.spawnAt = t + 0.6;
    const e = t - since;
    let alerting = false;

    if (phase === "away") {
      model.visible = false; // (in its hangar)
      power = 0;
      if (t >= w.spawnAt && (w.parcel === "none" || w.parcel === "carried")) {
        phase = "launch";
        since = t;
        model.visible = true;
        w.parcel = "drone";
        w.slide = 0;
        pos.x = HUB.x;
        pos.z = HUB.z;
        alt = HUB_ALT;
      }
    } else if (phase === "launch") {
      // out of the bay door
      const k = smooth(e / launchDur);
      pos.x = lerp(HUB.x, BAY.x, k);
      pos.z = lerp(HUB.z, BAY.z, k);
      alt = lerp(HUB_ALT, BAY_ALT, k);
      power = Math.min(1, e / 0.6);
      if (e >= launchDur) {
        phase = "arrive";
        since = t;
      }
    } else if (phase === "arrive") {
      const u = Math.min(1, e / arriveDur);
      const k = smooth(u);
      pos.x = lerp(BAY.x, P.x, k);
      pos.z = lerp(BAY.z, P.z, k);
      alt = lerp(BAY_ALT, CRUISE, k);
      power = 1;
      if (u >= 1) {
        phase = "descend";
        schedule(t, INTRUDERS[deliveries++ % INTRUDERS.length]);
      }
    } else if (phase === "descend") {
      const n = scan(t);
      if (n > 0 && alt > 2.5) {
        // something is in the way: climb a little and wait
        phase = "hold";
        holdTo = Math.min(CRUISE, alt + 10);
        clearFor = 0;
      } else {
        alt = Math.max(0, alt - (3 + 0.2 * alt) * dt);
        if (alt <= 0.02) {
          alt = 0;
          phase = "landed";
          since = t;
        }
      }
      alerting = n > 0;
    } else if (phase === "hold") {
      const n = scan(t);
      clearFor = n > 0 ? 0 : clearFor + dt;
      alt += Math.min(CLIMB * dt, Math.max(0, holdTo - alt));
      alerting = n > 0 || alertActive(w, t);
      if (clearFor > 0.8 && alt >= holdTo - 0.2) {
        phase = "descend";
        if (Math.random() < 0.35) schedule(t, INTRUDERS[Math.floor(Math.random() * INTRUDERS.length)]); // sometimes another one turns up
      }
    } else if (phase === "landed") {
      power = Math.max(0, 1 - e / 0.9);
      if (e > 0.5 && w.parcel === "drone") w.parcel = "sliding";
      if (w.parcel === "sliding") {
        w.slide = smooth((e - 0.5) / 1.0);
        if (w.slide >= 1) w.parcel = "pad";
      }
      if (e >= 2.4) {
        phase = "takeoff";
        since = t;
      }
    } else if (phase === "takeoff") {
      power = Math.min(1, e / 0.7);
      if (e > 0.6) alt = Math.min(16, alt + CLIMB * 0.9 * dt);
      if (alt >= 15.5) {
        phase = "depart";
        since = t;
        departAlt = alt;
        w.recipientGo = true; // the drone is clear of the pad: the person can come out for their parcel
      }
    } else if (phase === "depart") {
      const u = Math.min(1, e / departDur);
      const k = smooth(u);
      pos.x = lerp(P.x, BAY.x, k);
      pos.z = lerp(P.z, BAY.z, k);
      alt = lerp(departAlt, BAY_ALT, k);
      power = 1;
      if (u >= 1) {
        phase = "dock";
        since = t;
      }
    } else {
      // back in through the bay door
      const k = smooth(e / dockDur);
      pos.x = lerp(BAY.x, HUB.x, k);
      pos.z = lerp(BAY.z, HUB.z, k);
      alt = lerp(BAY_ALT, HUB_ALT, k);
      power = Math.max(0, Math.min(1, (dockDur - e) / 0.6));
      if (e >= dockDur) {
        phase = "away";
        model.visible = false;
        power = 0;
      }
    }

    // the flag: which mover it is looking at (the nearest flagged one), and how far it is locked on
    let best = Infinity;
    for (const [id, until] of w.alerts) {
      const m = w.movers.get(id);
      if (until <= t || !m || t - m.t > 0.4) continue;
      const d = Math.hypot(m.x - pos.x, m.z - pos.z);
      if (d < best) {
        best = d;
        aim.dx = m.x - pos.x;
        aim.dz = m.z - pos.z;
      }
    }
    alertAmt += ((alerting && best < Infinity ? 1 : 0) - alertAmt) * (1 - Math.exp(-dt * 10));

    model.position.x = pos.x;
    model.position.z = pos.z;
    w.drone.x = pos.x;
    w.drone.z = pos.z;
    w.drone.alt = alt;
    setFlight({ alt, power, alert: alertAmt < 0.01 ? 0 : alertAmt, aim, dt, t });
  };
}

// ---------------------------------------------------------------- the parcel

function attachParcel(model: Group, w: UavWorld) {
  const setCarry = model.userData.setCarry as (y: number) => void;
  model.userData.animate = ({ t }: AnimCtx) => {
    const s = w.parcel;
    if (t <= 0) {
      model.visible = true;
      model.position.x = w.parcelAt.x;
      model.position.z = w.parcelAt.z;
      setCarry(0);
      return;
    }
    model.visible = s === "drone" || s === "sliding" || s === "pad";
    if (!model.visible) return;
    if (s === "drone") {
      model.position.x = w.drone.x;
      model.position.z = w.drone.z;
      setCarry(w.drone.alt + 0.45); // slung between the drone's legs, under its body
    } else if (s === "sliding") {
      model.position.x = lerp(w.pad.x, w.parcelAt.x, w.slide);
      model.position.z = lerp(w.pad.z, w.parcelAt.z, w.slide);
      setCarry(0.45 * (1 - w.slide));
    } else {
      model.position.x = w.parcelAt.x;
      model.position.z = w.parcelAt.z;
      setCarry(0);
    }
  };
}

// ---------------------------------------------------------------- the person who collects it

function attachRecipient(model: Group, w: UavWorld, route: { x: number; y: number }[]) {
  const id = w.nextId++;
  const pose = model.userData.pose as (p: WalkPose) => void;
  const curve = lapCurve(route);
  const L = curve.getLength();
  const door = curve.getPointAt(0);
  const goal = curve.getPointAt(1);
  const faceParcel = Math.atan2(w.parcelAt.z - goal.z, w.parcelAt.x - goal.x);
  const setAlert = model.userData.setAlert as ((amount: number, t: number) => void) | undefined;

  let mode: "in" | "out" | "pick" | "back" = "in";
  let start = 0;
  let heading = 0;
  let phase = 0;
  let carry = 0;
  let alertAmt = 0;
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
      if (!w.recipientGo) return;
      w.recipientGo = false;
      mode = "out";
      start = t;
      model.visible = true;
      const d = curve.getTangentAt(0);
      heading = Math.atan2(d.z, d.x);
      carry = 0;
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
      bend = smooth(k / 0.6) * (1 - smooth((k - 0.9) / 0.6));
      if (k >= 0.7 && w.parcel === "pad") {
        w.parcel = "carried"; // the next drone is sent for as soon as the parcel has gone
        w.spawnAt = t + between([1.2, 2.4]);
      }
      if (k >= 0.8) carry = smooth((k - 0.8) / 0.4);
      if (k >= 1.6) {
        mode = "back";
        start = t;
      }
    } else {
      const s = Math.max(0, L - (t - start) * WALK);
      const p = curve.getPointAt(s / L);
      const d = curve.getTangentAt(s / L);
      model.position.x = p.x;
      model.position.z = p.z;
      wantHeading = Math.atan2(-d.z, -d.x);
      swing = 1;
      carry = 1;
      if (s <= 0.01) {
        // through the door
        mode = "in";
        model.visible = false;
        model.position.x = door.x;
        model.position.z = door.z;
        w.movers.delete(id);
        if (w.parcel === "carried") w.parcel = "none";
        return;
      }
    }
    heading += wrap(wantHeading - heading) * (1 - Math.exp(-dt * 10));
    model.rotation.y = -heading;
    phase += dt * 0.4 * WALK * swing;
    pose({ phase, swing, bend, carry, t });
    // (the drone flags them too, if they are still in its ring when it comes down)
    alertAmt += (((w.alerts.get(id) ?? 0) > t ? 1 : 0) - alertAmt) * (1 - Math.exp(-dt * 10));
    setAlert?.(alertAmt < 0.01 ? 0 : alertAmt, t);
    publish(t, swing * WALK);
  };
}

// ---------------------------------------------------------------- the street

/** Seconds from setting off, along `curve` (length L) at `speed`, until the drone flags the mover (it is in the ring, or will be within FORESEE), going each way. */
function leads(w: UavWorld, curve: CatmullRomCurve3, L: number, speed: number, r: number) {
  const N = Math.max(2, Math.round(L));
  const ahead = Math.round(speed * FORESEE);
  const pts = Array.from({ length: N + 1 }, (_, i) => curve.getPointAt(i / N));
  const inRing = (i: number) => Math.hypot(pts[i].x - w.pad.x, pts[i].z - w.pad.z) < RING + r;
  let first = -1;
  let last = -1;
  for (let i = 0; i <= N; i++) {
    if (inRing(i) || inRing(Math.min(N, i + ahead))) {
      if (first < 0) first = i; // going forward
    }
    if (inRing(i) || inRing(Math.max(0, i - ahead))) last = i; // going back
  }
  if (first < 0) return { fwd: null, rev: null };
  return { fwd: ((first / N) * L) / speed, rev: (((N - last) / N) * L) / speed };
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

    // a car stops for whoever (or whatever) is in its way
    let want = speed;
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
    const flagged = (w.alerts.get(id) ?? 0) > t;
    alertAmt += ((flagged ? 1 : 0) - alertAmt) * (1 - Math.exp(-dt * 10));
    setAlert?.(alertAmt < 0.01 ? 0 : alertAmt, t);
    w.movers.set(id, { kind: a.mover, x: p.x, z: p.z, r, speed: v, vx: hx * v, vz: hz * v, t });
  };
}
