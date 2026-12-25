// The vehicles round the welcome: where each stands and how it comes in. Only numbers, no 3D: the page lays out their pictures with
// them (pages/index.astro), scripts/render-vehicles.mjs makes those pictures, and the live drone goes by them too (welcome.ts).
//
// Sizes are in units that are the same share of the vehicles in every window: the page's `--unit` (px), which goes by its size.

/** How much of the ground the window shows from top to bottom, in view units: what the sizes are measured against. */
export const VIEW_H = 240;
/** How far above the horizon the welcome is seen from (radians). */
export const WELCOME_TILT = (40 * Math.PI) / 180;
/** The windows that have the narrow layout (kept in step with the page's styles: pages/index.astro). */
export const NARROW = "(max-width: 599px), (max-aspect-ratio: 1/1)";

export type VehicleId = "car" | "drone" | "robots";

/** Where on the screen each stands (0..1, from the top left). */
export const SPOTS: Record<VehicleId, Record<"wide" | "narrow", { u: number; v: number }>> = {
  car: { wide: { u: 0.17, v: 0.76 }, narrow: { u: 0.27, v: 0.86 } },
  drone: { wide: { u: 0.83, v: 0.4 }, narrow: { u: 0.78, v: 0.23 } },
  robots: { wide: { u: 0.85, v: 0.76 }, narrow: { u: 0.75, v: 0.88 } },
};

/** How much bigger the drone is than its model, how high it hovers, and which way it faces. */
export const DRONE = { scale: 3.2, height: 34, yaw: 0.5 };

/** What a click goes by: the middle of each vehicle above its spot, and its half width and height. */
export const LINKS: Record<VehicleId, { up: number; hw: number; hh: number }> = {
  car: { up: 14, hw: 66, hh: 36 },
  drone: { up: DRONE.height + 10, hw: 34, hh: 25 },
  robots: { up: 14, hw: 55, hh: 43 },
};

const CAR_HEADING = 0.42;

/**
 * The pictures, from back to front. `dx` and `dz` are a model's place next to its spot, in its own size; `heading` is which way it faces
 * (radians, 0 is to the right, positive toward the viewer). It comes from `from`, a direction on the ground, `past` view units outside
 * the window, `delay` seconds in, and takes `seconds`.
 */
export const MOVERS = [
  { name: "car", spot: "car", dx: 0, dz: 0, scale: 2.7, heading: CAR_HEADING, from: { x: -Math.cos(CAR_HEADING), z: -Math.sin(CAR_HEADING) }, past: 60, delay: 0.2, seconds: 2 },
  { name: "power-play", spot: "robots", dx: 1, dz: -11, scale: 3, heading: 2.9, from: { x: 1, z: 0 }, past: 60, delay: 1.3, seconds: 1.8 },
  // (at a slant, which keeps it clear of the block on the floor; any less, and it would run into the one above)
  { name: "center-stage", spot: "robots", dx: -9, dz: 4, scale: 3, heading: 1.0, from: { x: 1, z: -0.45 }, past: 60, delay: 1, seconds: 1.8 },
  // (the last one in, with nobody in its way: it then picks up a block, see scripts/render-vehicles.mjs)
  { name: "into-the-deep", spot: "robots", dx: 9, dz: 3, scale: 3, heading: 2.1, from: { x: 1, z: 0 }, past: 60, delay: 1.7, seconds: 1.8 },
  { name: "drone", spot: "drone", dx: 0, dz: 0, scale: DRONE.scale, heading: -DRONE.yaw, from: { x: 1, z: 0 }, past: 80, delay: 0.7, seconds: 2.4 },
] as const;

const ROTOR = { x: 6, y: 5.6, z: 6, length: 8, width: 0.9, scale: 1.1 * DRONE.scale }; // (as in droneModel: uavmodels.ts)

/**
 * The drone's blades, which are not in its picture: the page turns them itself. Each has its middle, from the drone's spot, its size, the
 * angle it starts at (radians, clockwise) and which way it turns (1 is clockwise), all as seen from above.
 */
export const BLADES = [-1, 1]
  .flatMap((sx) => [-1, 1].map((sz) => ({ sx, sz })))
  .map(({ sx, sz }, i) => {
    const x = sx * ROTOR.x * ROTOR.scale;
    const z = sz * ROTOR.z * ROTOR.scale;
    const [cos, sin] = [Math.cos(DRONE.yaw), Math.sin(DRONE.yaw)];
    const up = DRONE.height + ROTOR.y * ROTOR.scale;
    return {
      x: x * cos + z * sin,
      y: (z * cos - x * sin) * Math.sin(WELCOME_TILT) - up * Math.cos(WELCOME_TILT),
      w: ROTOR.length * ROTOR.scale,
      h: ROTOR.width * ROTOR.scale,
      angle: -(DRONE.yaw + i),
      turns: i % 3 === 0 ? -1 : 1,
    };
  });

/** The tracks the car leaves, on the ground: where its rear and front wheels stand along it, how far out from its middle, and how wide they are. */
export const TRACKS = { ends: [-10 * 2.7, 13 * 2.7], z: 8.45 * 2.7, width: 3.4 * 2.7, heading: CAR_HEADING };
