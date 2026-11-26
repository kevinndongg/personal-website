// What the actors of the urban landing area (see uav.ts, uavflight.ts) share. One `UavWorld` is made for each scene that is built and handed
// to every one of its actors, so that two scenes (a hot reload, a second view) never trample each other's state. No three here.

/** The pad's keep-out ring: the drone will not come down while anything is inside it (world px). */
export const RING = 20;

export type MoverKind = "ped" | "cyclist" | "car";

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
  /** Seconds from setting off to being inside the drone's reach of the pad, going each way (null: it never gets there). */
  lead: { fwd: number | null; rev: number | null };
  launch(at: number, rev: boolean): void;
}

export interface UavWorld {
  pad: { x: number; z: number };
  parcelAt: { x: number; z: number };
  drone: { x: number; z: number; alt: number };
  /** Where the parcel is: on the drone, sliding out of it, on the ground, in the recipient's hands, or nowhere. */
  parcel: "none" | "drone" | "sliding" | "pad" | "carried";
  slide: number; // 0..1, how far the parcel has slid out
  recipientGo: boolean;
  spawnAt: number;
  /** The movers the drone has flagged: id -> the time until which the flag stays up. */
  alerts: Map<number, number>;
  movers: Map<number, MoverInfo>;
  launchers: Launcher[];
  nextId: number;
}

export function createUavWorld(pad: { x: number; y: number }, parcelAt: { x: number; y: number }): UavWorld {
  return {
    pad: { x: pad.x, z: pad.y },
    parcelAt: { x: parcelAt.x, z: parcelAt.y },
    drone: { x: pad.x, z: pad.y, alt: 0 },
    parcel: "none",
    slide: 0,
    recipientGo: false,
    spawnAt: -1,
    alerts: new Map(),
    movers: new Map(),
    launchers: [],
    nextId: 1,
  };
}

/** Whether anything is flagged at time `t`. */
export function alertActive(world: UavWorld, t: number): boolean {
  for (const until of world.alerts.values()) if (until > t) return true;
  return false;
}
