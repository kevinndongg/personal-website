// The movers of the urban landing area (see uav.ts). A delivery drone brings a parcel to a landing pad in a busy street:
//
//   1. it flies in from the north-east, high above the roofs, and starts to come down over the pad;
//   2. its camera watches the pad's keep-out ring (RING). Whatever walks, rides or drives into it (or is about to) is FLAGGED: a red box
//      goes round it, the ring turns red, and the drone climbs a little and waits until the way has been clear for a moment, then
//      comes down again. The drone's own schedule sends something through the ring on every delivery, so that it is always seen to happen;
//   3. it lands, sets the parcel on the ground beside it, and takes off again, leaving by the way it came;
//   4. as it leaves, the person who ordered the parcel comes out of the door, walks to it, picks it up and takes it indoors. Once they
//      have it, the next drone is on its way.
//
// Like drive.ts and errand.ts, the movers only set the prop's x and z (and the heading); the hover lift owns its height. The drone is
// told how high it is (`userData.setFlight`), a walker how it walks (`userData.pose`); a mover that has been flagged is told so by
// `userData.setAlert`. They share the state in `uav`.
import type { CatmullRomCurve3, Group } from "three";
import { lapCurve } from "./drive";
import type { AnimCtx } from "./models";
import type { UavActor } from "./scenes";

/** The pad's keep-out ring: the drone will not come down while anything is inside it (world px). */
export const RING = 20;

export type MoverKind = "ped" | "cyclist" | "car";

/** What a mover leaves for the drone to see: where it is (world px, z being the world's y), how big, how fast, and when it last said so. */
export interface MoverInfo {
  x: number;
  z: number;
  r: number;
  speed: number;
  t: number;
}

export interface Launcher {
  id: number;
  kind: MoverKind;
  busy(): boolean;
  /** Seconds from setting off to being inside the drone's reach of the pad, going each way (null: it never gets there). */
  lead: { fwd: number | null; rev: number | null };
  launch(at: number, rev: boolean): void;
}

export const uav = {
  pad: { x: 0, z: 0 },
  parcelAt: { x: 0, z: 0 },
  drone: { x: 0, z: 0, alt: 0 },
  /** Where the parcel is: on the drone, sliding out of it, on the ground, in the recipient's hands, or nowhere. */
  parcel: "none" as "none" | "drone" | "sliding" | "pad" | "carried",
  slide: 0, // 0..1, how far the parcel has slid out
  recipientGo: false,
  spawnAt: -1,
  /** The movers the drone has flagged: id -> the time until which the flag stays up. */
  alerts: new Map<number, number>(),
  movers: new Map<number, MoverInfo>(),
  launchers: [] as Launcher[],
};

/** Whether anything is flagged at time `t`. */
export function alertActive(t: number): boolean {
  for (const until of uav.alerts.values()) if (until > t) return true;
  return false;
}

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

/** What the cyclist and the cars are told each frame: how far the wheels have turned. */
export interface RidePose {
  phase: number;
  t: number;
}

const MOVER = {
  ped: { speed: 19, r: 2.6, wheel: 0 },
  cyclist: { speed: 38, r: 4.6, wheel: 2.6 },
  car: { speed: 46, r: 7.6, wheel: 1.7 },
} as const;

/** The drone treats something as in its way this far before it is inside the ring, if it is moving (seconds of travel). */
const FORESEE = 0.5;

// the drone
const CRUISE = 40; // the height it comes in at (px): clear of the roofs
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

let nextId = 1;

function reset(pad: { x: number; y: number }, parcelAt: { x: number; y: number }) {
  uav.pad = { x: pad.x, z: pad.y };
  uav.parcelAt = { x: parcelAt.x, z: parcelAt.y };
  uav.drone.x = pad.x;
  uav.drone.z = pad.y;
  uav.drone.alt = 0;
  uav.parcel = "none";
  uav.slide = 0;
  uav.recipientGo = false;
  uav.spawnAt = -1;
  uav.alerts.clear();
  uav.movers.clear();
  uav.launchers.length = 0;
}

/** Gives `model` the part it plays in the scene. */
export function attachUav(model: Group, a: UavActor) {
  switch (a.kind) {
    case "pad":
      reset(a.pad, a.parcelAt);
      return;
    case "drone":
      attachDrone(model, a);
      return;
    case "parcel":
      attachParcel(model);
      return;
    case "recipient":
      attachRecipient(model, a.route);
      return;
    case "mover":
      attachMover(model, a);
      return;
  }
}

// ---------------------------------------------------------------- the drone

type Phase = "away" | "arrive" | "descend" | "hold" | "landed" | "takeoff" | "depart";
const INTRUDERS: MoverKind[] = ["ped", "car", "cyclist", "ped", "cyclist", "car"];

function attachDrone(model: Group, a: Extract<UavActor, { kind: "drone" }>) {
  const setFlight = model.userData.setFlight as (p: DronePose) => void;
  const P = { x: a.pad.x, z: a.pad.y };
  const FROM = { x: a.from.x, z: a.from.y };
  const EXIT = { x: a.exit.x, z: a.exit.y };
  const away = Math.hypot(P.x - FROM.x, P.z - FROM.z);
  const arriveDur = (away / ARRIVE_SPEED) * 1.3;
  const departDur = (Math.hypot(EXIT.x - P.x, EXIT.z - P.z) / DEPART_SPEED) * 1.3;

  let phase: Phase = "away";
  let since = 0;
  let alt = 0;
  let power = 0;
  let holdTo = 0;
  let clearFor = 0;
  let alertAmt = 0;
  let departAlt = 0;
  let deliveries = 0;
  let last = -1;
  const pos = { x: P.x, z: P.z };
  const aim = { dx: 0, dz: 0 };

  /** Sends a mover of this kind through the ring so that it gets there when the drone is at about ALERT_ALT. */
  const schedule = (t: number, kind: MoverKind) => {
    const free = uav.launchers.filter((l) => l.kind === kind && !l.busy() && (l.lead.fwd !== null || l.lead.rev !== null));
    if (!free.length) return;
    const l = free[Math.floor(Math.random() * free.length)];
    const rev = l.lead.fwd === null ? true : l.lead.rev === null ? false : Math.random() < 0.5;
    const lead = (rev ? l.lead.rev : l.lead.fwd) ?? 0;
    l.launch(Math.max(t + 0.15, t + descentTime(alt, ALERT_ALT) - lead), rev);
  };

  /** Looks at the ring: flags every mover that is in it or about to be. Returns how many. */
  const scan = (t: number) => {
    let n = 0;
    for (const [id, m] of uav.movers) {
      if (t - m.t > 0.4) continue;
      if (Math.hypot(m.x - P.x, m.z - P.z) < RING + m.r + m.speed * FORESEE) {
        uav.alerts.set(id, t + 0.7);
        n++;
      }
    }
    return n;
  };

  model.userData.animate = ({ t }: AnimCtx) => {
    if (t <= 0) {
      // reduced motion: the drone sits on its pad with the parcel beside it
      model.visible = true;
      model.position.x = P.x;
      model.position.z = P.z;
      uav.parcel = "pad";
      uav.slide = 1;
      uav.drone.x = P.x;
      uav.drone.z = P.z;
      uav.drone.alt = 0;
      setFlight({ alt: 0, power: 0, alert: 0, aim, dt: 0, t: 0 });
      return;
    }
    const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, t - last));
    last = t;
    if (uav.spawnAt < 0) uav.spawnAt = t + 1.2;
    const e = t - since;
    let alerting = false;

    if (phase === "away") {
      model.visible = false;
      power = 0;
      if (t >= uav.spawnAt && (uav.parcel === "none" || uav.parcel === "carried")) {
        phase = "arrive";
        since = t;
        model.visible = true;
        uav.parcel = "drone";
        uav.slide = 0;
        pos.x = FROM.x;
        pos.z = FROM.z;
        alt = CRUISE + 4;
        power = 1;
      }
    } else if (phase === "arrive") {
      const u = Math.min(1, e / arriveDur);
      const k = smooth(u);
      pos.x = lerp(FROM.x, P.x, k);
      pos.z = lerp(FROM.z, P.z, k);
      alt = CRUISE + 4 * (1 - k);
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
      alerting = n > 0 || alertActive(t);
      if (clearFor > 0.8 && alt >= holdTo - 0.2) {
        phase = "descend";
        if (Math.random() < 0.35) schedule(t, INTRUDERS[Math.floor(Math.random() * INTRUDERS.length)]); // sometimes another one turns up
      }
    } else if (phase === "landed") {
      power = Math.max(0, 1 - e / 0.9);
      if (e > 0.5 && uav.parcel === "drone") uav.parcel = "sliding";
      if (uav.parcel === "sliding") {
        uav.slide = smooth((e - 0.5) / 1.0);
        if (uav.slide >= 1) uav.parcel = "pad";
      }
      if (e >= 2.8) {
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
        uav.recipientGo = true; // the drone is clear of the pad: the person can come out for their parcel
      }
    } else {
      const u = Math.min(1, e / departDur);
      const k = smooth(u);
      pos.x = lerp(P.x, EXIT.x, k);
      pos.z = lerp(P.z, EXIT.z, k);
      alt = lerp(departAlt, CRUISE + 4, k);
      power = 1;
      if (u >= 1) {
        phase = "away";
        model.visible = false;
        power = 0;
      }
    }

    // the flag: which mover it is looking at (the nearest flagged one), and how far it is locked on
    let best = Infinity;
    for (const [id, until] of uav.alerts) {
      const m = uav.movers.get(id);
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
    uav.drone.x = pos.x;
    uav.drone.z = pos.z;
    uav.drone.alt = alt;
    setFlight({ alt, power, alert: alertAmt < 0.01 ? 0 : alertAmt, aim, dt, t });
  };
}

// ---------------------------------------------------------------- the parcel

function attachParcel(model: Group) {
  const setCarry = model.userData.setCarry as (y: number) => void;
  model.userData.animate = ({ t }: AnimCtx) => {
    const s = uav.parcel;
    if (t <= 0) {
      model.visible = true;
      model.position.x = uav.parcelAt.x;
      model.position.z = uav.parcelAt.z;
      setCarry(0);
      return;
    }
    model.visible = s === "drone" || s === "sliding" || s === "pad";
    if (!model.visible) return;
    if (s === "drone") {
      model.position.x = uav.drone.x;
      model.position.z = uav.drone.z;
      setCarry(uav.drone.alt + 0.45); // slung between the drone's legs, under its body
    } else if (s === "sliding") {
      model.position.x = lerp(uav.pad.x, uav.parcelAt.x, uav.slide);
      model.position.z = lerp(uav.pad.z, uav.parcelAt.z, uav.slide);
      setCarry(0.45 * (1 - uav.slide));
    } else {
      model.position.x = uav.parcelAt.x;
      model.position.z = uav.parcelAt.z;
      setCarry(0);
    }
  };
}

// ---------------------------------------------------------------- the person who collects it

function attachRecipient(model: Group, route: { x: number; y: number }[]) {
  const id = nextId++;
  const pose = model.userData.pose as (p: WalkPose) => void;
  const curve = lapCurve(route);
  const L = curve.getLength();
  const door = curve.getPointAt(0);
  const goal = curve.getPointAt(1);
  const faceParcel = Math.atan2(uav.parcelAt.z - goal.z, uav.parcelAt.x - goal.x);
  const setAlert = model.userData.setAlert as ((amount: number, t: number) => void) | undefined;

  let mode: "in" | "out" | "pick" | "back" = "in";
  let start = 0;
  let heading = 0;
  let phase = 0;
  let carry = 0;
  let alertAmt = 0;
  let last = -1;
  model.visible = false;

  const publish = (t: number, speed: number) => uav.movers.set(id, { x: model.position.x, z: model.position.z, r: MOVER.ped.r, speed, t });

  model.userData.animate = ({ t }: AnimCtx) => {
    if (t <= 0) return; // reduced motion: nobody comes out
    const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, t - last));
    last = t;
    if (mode === "in") {
      model.visible = false;
      uav.movers.delete(id);
      if (!uav.recipientGo) return;
      uav.recipientGo = false;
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
      swing = Math.min(1, (t - start) / 0.3);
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
      if (k >= 0.7 && uav.parcel === "pad") {
        uav.parcel = "carried"; // the next drone is sent for as soon as the parcel has gone
        uav.spawnAt = t + between([1.2, 2.4]);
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
      swing = Math.min(1, (t - start) / 0.4);
      carry = 1;
      if (s <= 0.01) {
        // through the door
        mode = "in";
        model.visible = false;
        model.position.x = door.x;
        model.position.z = door.z;
        uav.movers.delete(id);
        if (uav.parcel === "carried") uav.parcel = "none";
        return;
      }
    }
    heading += wrap(wantHeading - heading) * (1 - Math.exp(-dt * 10));
    model.rotation.y = -heading;
    phase += dt * 0.4 * WALK * swing;
    pose({ phase, swing, bend, carry, t });
    // (the drone flags them too, if they are still in its ring when it comes down)
    alertAmt += (((uav.alerts.get(id) ?? 0) > t ? 1 : 0) - alertAmt) * (1 - Math.exp(-dt * 10));
    setAlert?.(alertAmt < 0.01 ? 0 : alertAmt, t);
    publish(t, swing * WALK);
  };
}

// ---------------------------------------------------------------- the street

/** Seconds from setting off, along `curve` (length L) at `speed`, until the mover is within the drone's reach of the pad, going each way. */
function leads(curve: CatmullRomCurve3, L: number, speed: number, r: number) {
  const N = Math.max(2, Math.round(L));
  const reach = RING + r + speed * FORESEE;
  let first = -1;
  let last = -1;
  for (let i = 0; i <= N; i++) {
    const p = curve.getPointAt(i / N);
    if (Math.hypot(p.x - uav.pad.x, p.z - uav.pad.z) < reach) {
      if (first < 0) first = i;
      last = i;
    }
  }
  if (first < 0) return { fwd: null, rev: null };
  return { fwd: ((first / N) * L) / speed, rev: (((N - last) / N) * L) / speed };
}

function attachMover(model: Group, a: Extract<UavActor, { kind: "mover" }>) {
  const id = nextId++;
  const cfg = MOVER[a.mover];
  const speed = a.speed ?? cfg.speed;
  const curve = lapCurve(a.path);
  const L = curve.getLength();
  const pose = model.userData.pose as ((p: WalkPose & RidePose) => void) | undefined;
  const setAlert = model.userData.setAlert as ((amount: number, t: number) => void) | undefined;
  const ambient = a.role === "ambient";
  const gap = a.gap ?? [10, 20];

  let active = false;
  let rev = false;
  let start = 0;
  let next = -1;
  let pending: { at: number; rev: boolean } | null = null;
  let phase = 0;
  let alertAmt = 0;
  let last = -1;
  model.visible = false;

  if (!ambient) {
    uav.launchers.push({
      id,
      kind: a.mover,
      busy: () => active || pending !== null,
      lead: leads(curve, L, speed, cfg.r),
      launch: (at, r) => {
        pending = { at, rev: r };
      },
    });
  }

  model.userData.animate = ({ t }: AnimCtx) => {
    if (t <= 0) return; // reduced motion: the street is empty
    const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, t - last));
    last = t;
    if (!active) {
      if (ambient) {
        if (next < 0) next = t + between([1, gap[1]]);
        if (t >= next) {
          active = true;
          start = t;
        }
      } else if (pending && t >= pending.at) {
        active = true;
        start = t;
        rev = pending.rev;
        pending = null;
      }
      if (!active) {
        model.visible = false;
        uav.movers.delete(id);
        return;
      }
      model.visible = true;
    }
    const s = (t - start) * speed;
    if (s >= L) {
      active = false;
      model.visible = false;
      uav.movers.delete(id);
      if (ambient) {
        next = t + between(gap);
        if (a.mover === "ped") rev = !rev; // (a person goes back the other way next time; the traffic keeps to its lane)
      }
      return;
    }
    const u = rev ? 1 - s / L : s / L;
    const p = curve.getPointAt(u);
    const d = curve.getTangentAt(u);
    model.position.x = p.x;
    model.position.z = p.z;
    model.rotation.y = -(rev ? Math.atan2(-d.z, -d.x) : Math.atan2(d.z, d.x));
    // it comes and goes at the edges of the street, so it grows in and out of nothing
    model.scale.setScalar(Math.max(0.001, Math.min(1, s / 6, (L - s) / 6)));
    phase += a.mover === "ped" ? dt * 0.4 * speed : (dt * speed) / (cfg.wheel || 1);
    pose?.({ phase, swing: 1, bend: 0, carry: 0, t });
    const flagged = (uav.alerts.get(id) ?? 0) > t;
    alertAmt += ((flagged ? 1 : 0) - alertAmt) * (1 - Math.exp(-dt * 10));
    setAlert?.(alertAmt < 0.01 ? 0 : alertAmt, t);
    uav.movers.set(id, { x: p.x, z: p.z, r: cfg.r, speed, t });
  };
}
