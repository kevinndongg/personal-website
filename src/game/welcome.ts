// The live part of the welcome at the top of the page: the delivery drone, hovering over the page itself (there is no ground, only
// its shadow). It and the other vehicles come in as pictures, which the page moves by itself (pages/index.astro); this one then takes
// the place of the drone's, in the same pose. The others stand still, and stay pictures.
import { Group, PlaneGeometry } from "three";
import { bakeStatic } from "./bake";
import { shadowCatcher } from "./tile";
import { droneModel } from "./uavmodels";
import type { DronePose } from "./uavflight";
import { DRONE, NARROW, SPOTS, VIEW_H } from "./vehicles";

const SETTLE = 2; // s: how long it takes to go from the pose it has in its picture to drifting about

export interface Welcome {
  group: Group;
  /** Places it for a window `viewW` view units across; `depth` is how many units on the ground one up the screen is. */
  layout: (viewW: number, depth: number) => void;
  /** Moves it to where it is `t` seconds in (`still`: as in its picture). */
  update: (t: number, dt: number, still: boolean) => void;
}

export function buildWelcome(): Welcome {
  const group = new Group();
  group.add(shadowCatcher(new PlaneGeometry(1600, 1600), 0.2));
  const model = droneModel({ calmProps: true });
  bakeStatic(model);
  const drone = new Group();
  drone.add(model);
  group.add(drone);
  const setFlight = model.userData.setFlight as (p: DronePose) => void;

  const narrow = matchMedia(NARROW);
  let k = 1; // it is smaller on a small window (as `--unit` has it in pages/index.astro)
  let x = 0;
  let z = 0;

  return {
    group,
    layout(viewW, depth) {
      k = Math.min(1.1, Math.max(0.42, viewW / 430));
      const { u, v } = SPOTS.drone[narrow.matches ? "narrow" : "wide"];
      x = (u - 0.5) * viewW;
      z = (v - 0.5) * VIEW_H * depth;
    },
    update(t, dt, still) {
      const u = still ? 0 : Math.min(1, t / SETTLE);
      const drift = u * u * (3 - 2 * u);
      drone.position.set(x + drift * 3 * Math.sin(t * 0.6), DRONE.height * k + drift * 2 * Math.sin(t * 1.3), z + drift * 2 * Math.cos(t * 0.45));
      drone.rotation.y = DRONE.yaw + drift * 0.12 * Math.sin(t * 0.4);
      drone.scale.setScalar(DRONE.scale * k);
      setFlight({ alt: 0, power: 1, alert: 0, dt: still ? 0 : dt, t }); // (on the ground as far as it knows: no camera cone under it)
    },
  };
}
