// The vehicles round the welcome at the top of the page: the racecar, the delivery drone and the three FTC robots, standing on
// the page itself (there is no ground, only their shadows). They come in from outside the window, one after another, and stay.
import { Group, PlaneGeometry } from "three";
import type { Object3D } from "three";
import { bakeStatic } from "./bake";
import { csRobotModel } from "./ftccsrobot";
import { ppRobotModel } from "./ftcpprobot";
import { robotModel } from "./ftcrobot";
import { coneModel, formulaModel } from "./models";
import { shadowCatcher } from "./tile";
import { droneModel } from "./uavmodels";
import type { DronePose } from "./uavflight";

/** How much of the ground the window shows from top to bottom, in view units: what the sizes below are measured against. */
export const VIEW_H = 240;

/** The names the page's links to the vehicles go by (`data-vehicle`). */
export type VehicleId = "car" | "drone" | "robots";

interface Spot {
  /** Where on the screen it stands (0..1, from the top left). */
  u: number;
  v: number;
}

interface Mover {
  model: Object3D;
  spot: Spot;
  /** Its place within its group, in its own units (scaled with it). */
  dx: number;
  dz: number;
  scale: number;
  /** Which way it faces (radians, 0 is to the right, positive toward the viewer). */
  heading: number;
  /** Where it comes from: a direction on the ground, away from its spot. */
  from: { x: number; z: number };
  delay: number;
  seconds: number;
}

const easeOut = (u: number) => 1 - Math.pow(1 - u, 3);

export interface Welcome {
  group: Group;
  /** Places everything for a window `viewW` view units across; `depth` is how many units on the ground one up the screen is. */
  layout: (viewW: number, depth: number) => void;
  /** Moves everything to where it is `t` seconds in (`still`: straight to its place). */
  update: (t: number, dt: number, still: boolean) => void;
  /** Where each vehicle's link goes: the middle of it on the ground, its height off it, and its half width and height, in view units. */
  links: () => Record<VehicleId, { x: number; y: number; z: number; hw: number; hh: number }>;
}

export function buildWelcome(): Welcome {
  const group = new Group();
  const floor = shadowCatcher(new PlaneGeometry(1600, 1600), 0.2);
  group.add(floor);

  const add = (model: Group) => {
    bakeStatic(model);
    const holder = new Group();
    holder.add(model);
    group.add(holder);
    return holder;
  };

  const spots: Record<VehicleId, Spot> = { car: { u: 0, v: 0 }, drone: { u: 0, v: 0 }, robots: { u: 0, v: 0 } };
  const CAR_HEADING = 0.42;
  const along = { x: Math.cos(CAR_HEADING), z: Math.sin(CAR_HEADING) };

  const movers: Mover[] = [
    { model: add(formulaModel()), spot: spots.car, dx: 0, dz: 0, scale: 2.7, heading: CAR_HEADING, from: { x: -along.x, z: -along.z }, delay: 0.2, seconds: 2 },
    { model: add(robotModel()), spot: spots.robots, dx: -9, dz: 3, scale: 3, heading: 1.0, from: { x: 1, z: 0 }, delay: 1.5, seconds: 1.8 },
    { model: add(csRobotModel()), spot: spots.robots, dx: 9, dz: 4, scale: 3, heading: 2.1, from: { x: 1, z: 0 }, delay: 1.2, seconds: 1.8 },
    { model: add(ppRobotModel()), spot: spots.robots, dx: 1, dz: -11, scale: 3, heading: 1.6, from: { x: 1, z: 0 }, delay: 1.8, seconds: 1.8 },
  ];
  // a few cones down either side of the car's way in, which stand there from the start
  const cones = [-34, -10, 14].flatMap((a) =>
    (["b", "y"] as const).map((colour) => {
      const side = colour === "b" ? -17 : 17;
      return { model: add(coneModel(colour)), dx: along.x * a - along.z * side, dz: along.z * a + along.x * side };
    })
  );
  const drone = add(droneModel());
  const setFlight = drone.children[0].userData.setFlight as (p: DronePose) => void;

  let k = 1; // everything is smaller on a small window
  let width = 1;
  let deep = 1;
  const place = (s: Spot) => ({ x: (s.u - 0.5) * width, z: (s.v - 0.5) * VIEW_H * deep });
  const HOVER = 34;
  let droneHeight = HOVER;

  return {
    group,
    layout(viewW, depth) {
      width = viewW;
      deep = depth;
      k = Math.min(1.1, Math.max(0.42, viewW / 430));
      const narrow = viewW < VIEW_H;
      Object.assign(spots.car, narrow ? { u: 0.27, v: 0.86 } : { u: 0.17, v: 0.72 });
      Object.assign(spots.robots, narrow ? { u: 0.75, v: 0.88 } : { u: 0.85, v: 0.76 });
      Object.assign(spots.drone, narrow ? { u: 0.78, v: 0.23 } : { u: 0.83, v: 0.4 });
      droneHeight = HOVER * k;
      for (const c of cones) {
        const p = place(spots.car);
        c.model.position.set(p.x + c.dx * 2.7 * k, 0, p.z + c.dz * 2.7 * k);
        c.model.scale.setScalar(2.4 * k);
      }
    },
    update(t, dt, still) {
      for (const m of movers) {
        const u = still ? 1 : Math.min(1, Math.max(0, (t - m.delay) / m.seconds));
        const away = (1 - easeOut(u)) * (width * 0.5 + 60); // (from past the edge of the window, wherever its spot is)
        const p = place(m.spot);
        m.model.position.set(p.x + m.dx * m.scale * k + m.from.x * away, 0, p.z + m.dz * m.scale * k + m.from.z * away);
        m.model.rotation.y = -m.heading;
        m.model.scale.setScalar(m.scale * k);
      }
      const u = still ? 1 : easeOut(Math.min(1, Math.max(0, (t - 0.7) / 2.4)));
      const p = place(spots.drone);
      const drift = still ? 0 : 1;
      drone.position.set(
        p.x + (1 - u) * (width * 0.5 + 80) + drift * 3 * Math.sin(t * 0.6),
        droneHeight + drift * 2 * Math.sin(t * 1.3),
        p.z + drift * 2 * Math.cos(t * 0.45)
      );
      drone.rotation.y = 0.5 + drift * 0.12 * Math.sin(t * 0.4);
      drone.scale.setScalar(3.2 * k);
      setFlight({ alt: 0, power: still ? 0 : 1, alert: 0, dt, t }); // (on the ground as far as it knows: no camera cone under it)
    },
    links() {
      const at = (s: Spot, y: number, hw: number, hh: number) => ({ ...place(s), y, hw: hw * k, hh: hh * k });
      return { car: at(spots.car, 14 * k, 66, 36), drone: at(spots.drone, droneHeight + 10 * k, 34, 25), robots: at(spots.robots, 14 * k, 55, 43) };
    },
  };
}
