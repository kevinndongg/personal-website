// What the actors of the UAV landing area (see uav.ts, uavflight.ts) share. One `UavWorld` is made for each scene that is built and handed
// to every one of its actors, so that two scenes (a hot reload, a second view) never trample each other's state. No three here.

/** The radius of what the drone's camera watches on the ground: the pad's keep-out ring (world px). */
export const RING = 26;

export type MoverKind = "ped" | "cyclist" | "car";

/** Something that now and then crosses the pad. */
export interface Walker {
  kind: MoverKind;
  /** How big it is (px, a radius). */
  r: number;
  /** Where it is while it is out (world px, z being the world's y); null while it is indoors. */
  at: { x: number; z: number } | null;
  /** Where it will be in `secs` seconds; null if it is indoors now. */
  ahead(secs: number): { x: number; z: number } | null;
  /** Seconds from setting off until it is in the drone's view, going each way. */
  lead(reverse: boolean): number;
  /** Sets off at time `when` (seconds), from the far end if `reverse`. */
  send(when: number, reverse: boolean): void;
}

/** A building's door: it opens for as long as somebody is using it (each of them adds themselves, and leaves again once through). */
export interface Door {
  users: Set<object>;
}

export const createDoor = (): Door => ({ users: new Set() });

export interface UavWorld {
  pad: { x: number; z: number };
  walkers: Walker[];
  /** Whether the drone is up and looking. */
  watching: boolean;
  /** Whether it has something in its view. */
  alarm: boolean;
}

export function createUavWorld(pad: { x: number; y: number }): UavWorld {
  return { pad: { x: pad.x, z: pad.y }, walkers: [], watching: false, alarm: false };
}

/** Whether `walker` is in the drone's view. */
export function inView(world: UavWorld, walker: Walker): boolean {
  return walker.at !== null && Math.hypot(walker.at.x - world.pad.x, walker.at.z - world.pad.z) < RING + walker.r;
}
