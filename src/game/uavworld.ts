// What the actors of the urban landing area (see uav.ts, uavflight.ts) share. One `UavWorld` is made for each scene that is built and handed
// to every one of its actors, so that two scenes (a hot reload, a second view) never trample each other's state. No three here.

/** The pads' keep-out ring: the drone will not come down while anything is inside it (world px). */
export const RING = 20;

export type MoverKind = "ped" | "cyclist" | "car" | "boat";

/** What a mover leaves for the others to see: where it is (world px, z being the world's y), how big, which way and how fast, and when it last said so. */
export interface MoverInfo {
  kind: MoverKind;
  x: number;
  z: number;
  r: number;
  speed: number;
  /** How fast it is going, along x and z (px/s): the drone looks a moment ahead. */
  vx: number;
  vz: number;
  t: number;
}

export interface Launcher {
  id: number;
  kind: MoverKind;
  busy(): boolean;
  /** Seconds from setting off to being flagged by the drone while it comes down onto each pad (null: it never gets there), going each way. */
  lead: { fwd: (number | null)[]; rev: (number | null)[] };
  launch(at: number, rev: boolean): void;
}

/** A place the drone lands: the pad, where a parcel is set down beside it (`spot`) and where the person who comes for it puts theirs (`spot2`). */
export interface Stop {
  pad: { x: number; z: number };
  spot: { x: number; z: number };
  spot2: { x: number; z: number };
}

/**
 * One of the two parcels. They take turns: one goes out on the drone while the other comes back. `idle`: not in the scene; `held`: in somebody's
 * hands; `ground`: lying at (x, z); `slide`: moving along the ground from `from` to `to` (`k`, 0..1), under the drone's body at the end that is
 * `under`; `drone`: slung under the drone.
 */
export interface Parcel {
  state: "idle" | "held" | "ground" | "slide" | "drone";
  x: number;
  z: number;
  from: { x: number; z: number };
  to: { x: number; z: number };
  k: number;
  under: "from" | "to";
}

export interface UavWorld {
  stops: [Stop, Stop];
  parcels: [Parcel, Parcel];
  drone: { x: number; z: number; alt: number };
  /** The stop the drone is at, or on its way to. */
  at: 0 | 1;
  /** The parcel the drone has just brought to the stop it is at (null at the start: it brought nothing), and the one the person there brings out to send on. */
  cargo: 0 | 1 | null;
  out: 0 | 1;
  /** Which stop's person has been sent for, and when each person has put their parcel down and is on the way back (seconds; 0: not yet). */
  personGo: [boolean, boolean];
  swapped: [number, number];
  /** The movers the drone has flagged: id -> the time until which the flag stays up, and the pad it was looking at. */
  alerts: Map<number, { until: number; pad: number }>;
  movers: Map<number, MoverInfo>;
  launchers: Launcher[];
  nextId: number;
}

const parcel = (): Parcel => ({ state: "idle", x: 0, z: 0, from: { x: 0, z: 0 }, to: { x: 0, z: 0 }, k: 0, under: "from" });

export function createUavWorld(stops: [Stop, Stop]): UavWorld {
  return {
    stops,
    parcels: [parcel(), parcel()],
    drone: { x: stops[0].pad.x, z: stops[0].pad.z, alt: 0 },
    at: 0,
    cargo: null,
    out: 0,
    personGo: [false, false],
    swapped: [0, 0],
    alerts: new Map(),
    movers: new Map(),
    launchers: [],
    nextId: 1,
  };
}

/** Whether anything is flagged at time `t` while the drone looks at pad `pad`. */
export function alertActive(world: UavWorld, t: number, pad: number): boolean {
  for (const a of world.alerts.values()) if (a.until > t && a.pad === pad) return true;
  return false;
}
