// The movers of the UAV landing area (see uav.ts): one drone over one pad, and one thing at a time crossing it.
//
//   1. the drone takes off and hovers, its camera watching a circle on the ground round the pad (RING);
//   2. it starts to come down. Something crosses (a pedestrian, then a cyclist, then a car): a red box goes round it, the cone of the
//      camera and the ring turn red, and the drone climbs and waits;
//   3. once the way has been clear for a moment it comes down again, lands, rests, and starts over.
//
// The pedestrian comes out of one building and goes into another, through doors that open for them (`doorsOf`); the cyclist and the car ride in from one edge of the block and out at
// the other, cut off at the edges (`clip`), so nothing appears from nowhere. Like drive.ts and errand.ts, the walkers only
// set the prop's x and z (and the heading); the hover lift owns its height. The drone is told how high it is (`userData.setFlight`), a
// walker how far through its stride it is (`userData.pose`), and whether it is flagged (`userData.setAlert`).
import { Mesh, Plane, Vector3 } from "three";
import type { Group, Material } from "three";
import { lapCurve } from "./drive";
import type { AnimCtx } from "./models";
import type { PathDoors, UavActor } from "./scenes";
import { inView } from "./uavworld";
import type { Door, MoverKind, UavWorld, Walker } from "./uavworld";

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
  swing?: number; // 0 standing .. 1 walking (the default)
  t: number;
}

const MOVER = {
  ped: { speed: 15, r: 3, stride: 0.55 }, // radians of stride per px
  cyclist: { speed: 28, r: 6, stride: 0.37 },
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
  else if (a.kind === "walker") attachWalker(model, a.world, a.walker, a.path, a.doors, a.clip);
  else if (a.kind === "stroller") attachStroller(model, a);
  // (the pad only reads the world, and a building its door: see padModel and buildingModel)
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

/** When somebody uses the doors at the ends of their path, in px along it: a path starts and ends 15 px inside the front of the building. */
const DOOR = {
  clear: 30, // on the way out it is let go once they are this far along, clear of the leaf as it swings shut
  near: 36, // on the way in it is opened with this far to go, so that it is open before they are in its way
  inside: 10, // and let go with this far to go, when it can shut behind them
};

/** Opens the doors at the ends of a path of length `L` for whoever walks it: call `at` every frame, and `leave` when they are gone. */
function doorsOf(doors: PathDoors | undefined, L: number) {
  const who = {};
  const use = (door: Door | null | undefined, on: boolean) => (on ? door?.users.add(who) : door?.users.delete(who));
  return {
    /** They have come `s` along it, from the far end if `reverse`; `busy`: they have something to do before they go in. */
    at(s: number, reverse: boolean, busy = false) {
      const left = L - s;
      use(doors?.[reverse ? 1 : 0], s < DOOR.clear);
      use(doors?.[reverse ? 0 : 1], left < DOOR.near && left > DOOR.inside && !busy);
    },
    leave() {
      doors?.forEach((door) => use(door, false));
    },
  };
}

function attachWalker(model: Group, w: UavWorld, kind: MoverKind, path: { x: number; y: number }[], doors?: PathDoors, clip?: [number, number]) {
  const cfg = MOVER[kind];
  const followMap = clip && clipToBlock(model, clip);
  const curve = lapCurve(path);
  const L = curve.getLength();
  const door = doorsOf(doors, L);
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
    ahead(secs) {
      if (start < 0) return null;
      const u = Math.min(1, (last + secs - start) * (cfg.speed / L));
      return curve.getPointAt(reverse ? 1 - u : u);
    },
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
      door.leave();
      return;
    }
    door.at(s, reverse);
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

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const between = ([a, b]: [number, number]) => a + Math.random() * (b - a);

/** Whether the pedestrian will brush past somebody within the next moments, who will be at `where(secs)` in `secs` seconds. */
function meetsPed(w: UavWorld, where: (secs: number) => { x: number; z: number }): boolean {
  const ped = w.walkers.find((m) => m.kind === "ped");
  if (!ped?.at) return false;
  for (let secs = 0; secs <= 2; secs += 0.2) {
    const p = ped.ahead(secs);
    const q = where(secs);
    if (p && Math.hypot(p.x - q.x, p.z - q.z) < 8) return true;
  }
  return false;
}

/**
 * Somebody the drone takes no notice of: walks `path` to its end at a pace that differs from trip to trip, easing to a stop at each of
 * their `stops` to stand and look about, turning smoothly, and giving way to the pedestrian where their paths cross; then is gone for a while (`gap`, seconds) and walks back.
 */
function attachStroller(model: Group, a: Extract<UavActor, { kind: "stroller" }>) {
  const curve = lapCurve(a.path);
  const L = curve.getLength();
  const door = doorsOf(a.doors, L);
  const lengths = curve.getLengths(); // how far along the route each step of the curve is
  const stops = a.stops.map((st) => ({ ...st, s: lengths[Math.round((st.at / (a.path.length - 1)) * (lengths.length - 1))] }));
  const followMap = a.clip && clipToBlock(model, a.clip);
  const pose = model.userData.pose as (p: WalkPose) => void;

  let away = true;
  let next = -1;
  let reverse = false;
  let s = 0; // how far they have come this trip
  let v = 0;
  let pace = 0;
  let phase = 0;
  let heading = 0;
  let waitUntil = 0;
  let todo: { s: number; secs: [number, number]; face: number }[] = []; // the stops still ahead, nearest first
  let facing = 0; // the way the stop they are at turns them
  let last = -1;
  model.visible = false;

  model.userData.animate = ({ t }: AnimCtx) => {
    if (t <= 0) return; // reduced motion: nobody comes out
    const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, t - last));
    last = t;
    if (next < 0) next = t + between(a.gap);
    if (away) {
      if (t < next) return;
      away = false;
      model.visible = true;
      s = 0;
      waitUntil = 0;
      pace = MOVER.ped.speed * between([0.65, 0.95]);
      v = pace;
      todo = stops
        .filter((st) => !st.way || st.way === (reverse ? "back" : "out"))
        .map((st) => ({ s: reverse ? L - st.s : st.s, secs: st.secs, face: st.face }))
        .sort((x, y) => x.s - y.s);
      const d = curve.getTangentAt(reverse ? 1 : 0);
      heading = Math.atan2(reverse ? -d.z : d.z, reverse ? -d.x : d.x);
    }
    const standing = t < waitUntil;
    let want = standing ? 0 : pace;
    if (!standing && todo.length) {
      const left = todo[0].s - s;
      if (left < 0.4) {
        facing = todo[0].face;
        waitUntil = t + between(todo[0].secs);
        todo.shift();
        want = 0;
      } else want = Math.min(pace, 1.5 + left * 2); // slowing into it
    }
    // if walking on would bring them up against the pedestrian they wait, unless they would be in the way where they are
    const at = (dist: number) => curve.getPointAt(reverse ? 1 - Math.min(1, dist / L) : Math.min(1, dist / L));
    if (want > 0 && meetsPed(a.world, (secs) => at(s + pace * secs)) && !meetsPed(a.world, () => at(s))) want = 0;
    v += (want - v) * (1 - Math.exp(-dt * 6));
    s += v * dt;
    if (s >= L) {
      away = true;
      next = t + between(a.gap);
      reverse = !reverse;
      model.visible = false;
      door.leave();
      return;
    }
    door.at(s, reverse, t < waitUntil || todo.length > 0);
    const u = reverse ? 1 - s / L : s / L;
    const p = curve.getPointAt(u);
    const d = curve.getTangentAt(u);
    const along = Math.atan2(reverse ? -d.z : d.z, reverse ? -d.x : d.x);
    const look = t < waitUntil ? facing + 0.35 * Math.sin(t * 1.7) : along; // standing, they look about a little
    heading += wrap(look - heading) * (1 - Math.exp(-dt * 4.5));
    followMap?.();
    model.position.x = p.x;
    model.position.z = p.z;
    model.rotation.y = -heading;
    phase += v * dt * MOVER.ped.stride;
    pose({ phase, swing: Math.min(1, v / 8), t });
  };
}
