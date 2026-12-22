// The movers of the UAV landing area (see uav.ts): one drone over one pad, and one thing at a time crossing it.
//
//   1. the drone takes off and hovers, its camera watching a circle on the ground round the pad (RING);
//   2. it starts to come down. Something crosses (a pedestrian, then a cyclist, then a car): a red box goes round it, the cone of the
//      camera and the ring turn red, and the drone climbs and waits;
//   3. once the way has been clear for a moment it comes down again, lands, rests, and starts over.
//
// The pedestrian comes out of one building and goes into another; the cyclist and the car ride in from one edge of the block and out at
// the other, cut off at the edges (`clip`), so nothing appears from nowhere. Like drive.ts and errand.ts, the walkers only
// set the prop's x and z (and the heading); the hover lift owns its height. The drone is told how high it is (`userData.setFlight`), a
// walker how far through its stride it is (`userData.pose`), and whether it is flagged (`userData.setAlert`).
import { Mesh, Plane, Vector3 } from "three";
import type { Group, Material } from "three";
import { lapCurve } from "./drive";
import type { AnimCtx } from "./models";
import type { UavActor } from "./scenes";
import { inView } from "./uavworld";
import type { MoverKind, UavWorld, Walker } from "./uavworld";

export interface DronePose {
  alt: number; // height above the pad, px
  power: number; // 0 rotors still .. 1 flying
  alert: number; // 0 .. 1, how far it is on something in its view
  dt: number;
  t: number;
}

/** What a walker is told each frame (`userData.pose`): how far through its stride, or how far its wheels have turned. */
export interface WalkPose {
  phase: number;
  t: number;
}

const MOVER = {
  ped: { speed: 17, r: 3, stride: 0.4 }, // radians of stride per px
  cyclist: { speed: 28, r: 6, stride: 0.33 },
  car: { speed: 24, r: 8, stride: 0.5 },
} as const;

const HOVER = 32; // the height it hovers at (px)
const ALERT_ALT = 15; // the height at which whoever crosses is meant to come into view
const CLIMB = 16; // px/s
const REST = 3; // seconds on the pad between flights
const FIRST_REST = 1.2;
const LOOK = 1.5; // seconds it hovers, at least, before it starts down
const TURNS: MoverKind[] = ["ped", "cyclist", "car"];

/**
 * Cuts `model` off outside `x0`..`x1` (map px), so that what rides in from the edge of the block slides into view. The planes are in the
 * map's own coordinates, and are carried along when the map is scaled: call what this returns every frame.
 */
function clipToBlock(model: Group, [x0, x1]: [number, number]) {
  const local = [new Plane(new Vector3(1, 0, 0), -x0), new Plane(new Vector3(-1, 0, 0), x1)];
  const planes = local.map((p) => p.clone());
  const own = new Map<Material, Material>(); // (the materials are shared with the rest of the map: these get copies of their own)
  model.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const material = o.material as Material;
    let copy = own.get(material);
    if (!copy) {
      copy = material.clone();
      copy.clippingPlanes = planes;
      copy.clipShadows = true;
      own.set(material, copy);
    }
    o.material = copy;
  });
  return () => {
    if (model.parent) planes.forEach((p, i) => p.copy(local[i]).applyMatrix4(model.parent!.matrixWorld));
  };
}

/** Seconds to come down from `from` to `to` (it slows as it nears the ground: speed = 3 + 0.2 * height px/s). */
const descentTime = (from: number, to: number) => (from <= to ? 0 : Math.log((3 + 0.2 * from) / (3 + 0.2 * to)) / 0.2);

/** Gives `model` the part it plays in the scene. */
export function attachUav(model: Group, a: UavActor) {
  if (a.kind === "drone") attachDrone(model, a.world);
  else if (a.kind === "walker") attachWalker(model, a.world, a.walker, a.path, a.clip);
  else if (a.kind === "stroller") attachStroller(model, a.path, a.gap, a.clip);
  // (the pad only reads the world: see padModel)
}

function attachDrone(model: Group, w: UavWorld) {
  const setFlight = model.userData.setFlight as (p: DronePose) => void;

  let phase: "landed" | "takeoff" | "hover" | "descend" | "hold" = "landed";
  let since = -1;
  let alt = 0;
  let holdTo = 0;
  let clearFor = 0;
  let descendAt = 0;
  let alertAmt = 0;
  let flights = 0;
  let last = -1;

  model.userData.animate = ({ t }: AnimCtx) => {
    if (t <= 0) {
      // reduced motion (and the very first frame, when the clock still reads 0): it sits on the pad. This must not touch the world.
      setFlight({ alt: 0, power: 0, alert: 0, dt: 0, t: 0 });
      return;
    }
    const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, t - last));
    last = t;
    if (since < 0) since = t;
    const e = t - since;
    const seen = w.walkers.some((m) => inView(w, m));
    let power = 1;

    if (phase === "landed") {
      power = flights === 0 ? 0 : Math.max(0, 1 - e / 0.9);
      if (e >= (flights === 0 ? FIRST_REST : REST)) {
        phase = "takeoff";
        since = t;
      }
    } else if (phase === "takeoff") {
      power = Math.min(1, e / 0.7);
      // up off the pad gently, and slowing into the hover
      if (e > 0.6) alt = Math.min(HOVER, alt + Math.min(CLIMB, 3 + (HOVER - alt) * 1.2) * dt);
      if (alt >= HOVER - 0.1) {
        phase = "hover";
        since = t;
        // who crosses this time, and when they set off so as to come into view as it is on its way down
        const kind = TURNS[flights % TURNS.length];
        const walker = w.walkers.find((m) => m.kind === kind);
        // (a pedestrian comes back the other way next time; the traffic keeps to its lane)
        const reverse = kind === "ped" && Math.floor(flights / TURNS.length) % 2 === 1;
        const down = descentTime(HOVER, ALERT_ALT);
        const lead = walker?.lead(reverse) ?? 0;
        descendAt = t + Math.max(LOOK, lead - down);
        walker?.send(descendAt + down - lead, reverse);
        flights++;
      }
    } else if (phase === "hover") {
      if (t >= descendAt) phase = "descend";
    } else if (phase === "descend") {
      if (seen && alt > 2.5) {
        // something is in the way: climb and wait
        phase = "hold";
        holdTo = Math.min(HOVER, alt + 10);
        clearFor = 0;
      } else {
        alt = Math.max(0, alt - (3 + 0.2 * alt) * dt);
        if (alt <= 0.02) {
          alt = 0;
          phase = "landed";
          since = t;
        }
      }
    } else {
      clearFor = seen ? 0 : clearFor + dt;
      alt += Math.min(CLIMB * dt, Math.max(0, holdTo - alt));
      if (clearFor > 0.6 && alt >= holdTo - 0.2) phase = "descend";
    }

    w.watching = alt > 2.5;
    w.alarm = w.watching && seen;
    alertAmt += ((w.alarm ? 1 : 0) - alertAmt) * (1 - Math.exp(-dt * 10));
    setFlight({ alt, power, alert: alertAmt < 0.01 ? 0 : alertAmt, dt, t });
  };
}

function attachWalker(model: Group, w: UavWorld, kind: MoverKind, path: { x: number; y: number }[], clip?: [number, number]) {
  const cfg = MOVER[kind];
  const followMap = clip && clipToBlock(model, clip);
  const curve = lapCurve(path);
  const L = curve.getLength();
  const pose = model.userData.pose as (p: WalkPose) => void;
  const setAlert = model.userData.setAlert as (amount: number, t: number) => void;

  let when = -1; // when it next sets off (-1: it is not going to)
  let start = -1; // when it did (-1: it is indoors)
  let reverse = false;
  let alertAmt = 0;
  let last = -1;
  model.visible = false;

  const walker: Walker = {
    kind,
    r: cfg.r,
    at: null,
    lead(rev) {
      // how far along the route it first comes into the drone's view
      const n = Math.ceil(L);
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        const p = curve.getPointAt(rev ? 1 - u : u);
        walker.at = { x: p.x, z: p.z };
        const seen = inView(w, walker);
        walker.at = null;
        if (seen) return (u * L) / cfg.speed;
      }
      return 0;
    },
    send(at, rev) {
      when = at;
      reverse = rev;
    },
  };
  w.walkers.push(walker);

  model.userData.animate = ({ t }: AnimCtx) => {
    if (t <= 0) return; // reduced motion: nobody comes out
    const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, t - last));
    last = t;
    if (start < 0) {
      if (when < 0 || t < when) return;
      start = when;
      when = -1;
      model.visible = true;
    }
    const s = (t - start) * cfg.speed;
    if (s >= L) {
      // indoors again
      start = -1;
      walker.at = null;
      model.visible = false;
      return;
    }
    const u = reverse ? 1 - s / L : s / L;
    const p = curve.getPointAt(u);
    const d = curve.getTangentAt(u);
    followMap?.();
    model.position.x = p.x;
    model.position.z = p.z;
    model.rotation.y = -Math.atan2(reverse ? -d.z : d.z, reverse ? -d.x : d.x);
    walker.at = { x: p.x, z: p.z };
    pose({ phase: s * cfg.stride, t });
    alertAmt += ((w.watching && inView(w, walker) ? 1 : 0) - alertAmt) * (1 - Math.exp(-dt * 10));
    setAlert(alertAmt < 0.01 ? 0 : alertAmt, t);
  };
}

/** Somebody the drone takes no notice of: walks `path` to its end, is gone for a while (`gap`, seconds), and walks back. */
function attachStroller(model: Group, path: { x: number; y: number }[], gap: [number, number], clip?: [number, number]) {
  const curve = lapCurve(path);
  const L = curve.getLength();
  const followMap = clip && clipToBlock(model, clip);
  const pose = model.userData.pose as (p: WalkPose) => void;
  const wait = () => gap[0] + Math.random() * (gap[1] - gap[0]);
  let start = -1; // when it set off (-1: it is away)
  let next = -1;
  let reverse = false;
  model.visible = false;

  model.userData.animate = ({ t }: AnimCtx) => {
    if (t <= 0) return; // reduced motion: nobody comes out
    if (next < 0) next = t + wait();
    if (start < 0) {
      if (t < next) return;
      start = t;
      model.visible = true;
    }
    const s = (t - start) * MOVER.ped.speed;
    if (s >= L) {
      start = -1;
      next = t + wait();
      reverse = !reverse;
      model.visible = false;
      return;
    }
    const u = reverse ? 1 - s / L : s / L;
    const p = curve.getPointAt(u);
    const d = curve.getTangentAt(u);
    followMap?.();
    model.position.x = p.x;
    model.position.z = p.z;
    model.rotation.y = -Math.atan2(reverse ? -d.z : d.z, reverse ? -d.x : d.x);
    pose({ phase: s * MOVER.ped.stride, t });
  };
}
