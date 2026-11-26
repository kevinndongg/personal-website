import type { Decal, Footprint, Prop, Scene } from "./scenes";
import { createUavWorld } from "./uavworld";

// The UAV obstacle detection area: a delivery drone brings a parcel to a landing pad at the kerb of a busy street. The pad is on a paved plaza
// between a row of buildings (north, the drone hub on the roof of the shop on the right) and a road with a bike lane, with a row of buildings
// across it (south) and a passage between them to a bike station. A dashed keep-out ring is painted round the pad; it runs over the kerb, into
// the bike lane and the near lane of the road. While the drone comes down its camera watches the ring: whoever walks, rides or drives into it
// (or is about to) gets a red box and the drone climbs and waits until the way is clear (see uavflight.ts). Once it has landed it sets the
// parcel down and goes back to its hangar, and the person who ordered it comes out of the brick building's door, collects it and takes it
// in; then the next drone comes.
//
// The street never stops, and nobody comes from nowhere: everybody goes from a door to a door (the north buildings' fronts face the camera,
// the south buildings' doors are on their far sides, so whoever uses them comes out from behind the roof), and the traffic comes and goes
// through two blocks built over the ends of the road. Every route starts and ends inside a building, where its walls hide the walker.
// Positions are relative to the area's top-left corner, then shifted by (ox, oy) into world px. The size is kept in step with
// sceneSize("uav") in scenes.ts.
//
//   y   0 ..  26  buildings (north)              y  82 ..  116  the road: bike lane 83-89 (y = 86), west lane y = 94,
//      26 ..  38  pavement                                               centre line 101-103, east lane y = 108
//      38 ..  80  the plaza, with the pad (y = 68) y 116 .. 118  kerb;  118 .. 160  pavement, with the buildings across the road
//      80 ..  82  kerb                                          (their fronts, which face the road, on y = 132) and the bike station

export const W = 192;
export const H = 160;

const circle = (r: number): Footprint => ({ kind: "circle", r });
const rect = (w: number, h: number): Footprint => ({ kind: "rect", w, h });

export function uavScene(ox: number, oy: number): Scene {
  const at = (x: number, y: number) => ({ x: ox + x, y: oy + y });
  const route = (...pts: [number, number][]) => pts.map(([x, y]) => at(x, y));
  const props: Prop[] = [];

  // the pad, and the parcel set down just west of it, on the side the recipient comes from. Everything shares one world.
  const pad = at(100, 68);
  const parcelAt = at(89, 68);
  const world = createUavWorld(pad, parcelAt);
  props.push({ sprite: "uav-pad", ...pad, angle: 0, uav: { kind: "pad", world } });

  // ---- the buildings: three along the north (their fronts are the line y = 26), two across the road (22 deep), the bike station at the end
  // of the passage between them, and a block over each end of the road
  props.push(
    { sprite: "uav-building-a", ...at(28, 26), solid: rect(56, 22) }, // brick, with the front door the parcel is taken in at
    { sprite: "uav-building-b", ...at(91, 26), solid: rect(70, 22) }, // the office
    { sprite: "uav-building-c", ...at(159, 26), solid: rect(66, 22) }, // the shop, with the drone hub on its roof
    { sprite: "uav-building-sl", ...at(35, 154), solid: rect(70, 22) },
    { sprite: "uav-building-sr", ...at(152, 154), solid: rect(80, 22) },
    { sprite: "uav-building-d", ...at(91, 160), solid: rect(28, 14) },
    { sprite: "uav-building-e", ...at(11, 116), solid: rect(22, 34) },
    { sprite: "uav-building-e", ...at(181, 116), solid: rect(22, 34) }
  );

  // ---- the street furniture
  props.push(
    { sprite: "uav-lamp", ...at(44, 78), solid: circle(1.5) },
    { sprite: "uav-lamp", ...at(160, 78), solid: circle(1.5) },
    { sprite: "uav-lamp", ...at(100, 119), angle: Math.PI, solid: circle(1.5) },
    { sprite: "uav-tree", ...at(22, 50), solid: circle(3) },
    { sprite: "uav-tree", ...at(168, 46), solid: circle(3) },
    { sprite: "uav-tree", ...at(30, 119), solid: circle(3) },
    { sprite: "uav-tree", ...at(166, 119), solid: circle(3) },
    { sprite: "uav-bench", ...at(158, 66), solid: rect(10, 3.2) },
    { sprite: "uav-signal", ...at(143, 81), solid: circle(1) },
    { sprite: "uav-signal", ...at(49, 81), solid: circle(1) },
    { sprite: "uav-bikerack", ...at(82, 140) },
    { sprite: "uav-bikerack", ...at(100, 140) }
  );

  // ---- the drone: it leaves its hangar on the roof of the shop, comes out of the bay door, crosses the street and comes down onto the pad
  // with the parcel slung under it, and goes back the same way
  props.push({ sprite: "uav-drone", ...pad, angle: 0, uav: { kind: "drone", world, hub: at(166, 14), bay: at(166, 31) } });
  props.push({ sprite: "uav-parcel", ...parcelAt, angle: 0, uav: { kind: "parcel", world } });

  // ---- the person who ordered the parcel: out of the brick building's door, across the plaza to the parcel, and back with it
  const toParcel = route([28, 22], [28, 30], [28, 42], [52, 52], [70, 60], [84.5, 68]);
  props.push({ sprite: "uav-recipient", ...toParcel[0], angle: 0, uav: { kind: "recipient", world, route: toParcel } });

  // ---- the people, on routes from door to door (each goes both ways). The drone's schedule sends the intruders through the ring: the two
  // who go from the office to the buildings across the road by the crossings either side of the pad, and the two cyclists, one cutting across
  // the plaza north of the pad, the other coming up from the bike station by the east crossing and past the pad's east side.
  const mover = (
    sprite: string,
    kind: "ped" | "cyclist" | "car",
    path: { x: number; y: number }[],
    role: "intruder" | "ambient",
    extra: { gap?: [number, number]; speed?: number; r?: number } = {}
  ): Prop => ({ sprite, ...path[0], angle: 0, uav: { kind: "mover", world, mover: kind, path, role, ...extra } });

  const officeToEast = route([91, 23], [91, 30], [104, 38], [118, 52], [124, 68], [130, 80], [132, 82], [132, 116], [134, 121], [146, 123], [150, 129], [150, 136]);
  const officeToWest = route([91, 23], [91, 30], [84, 38], [76, 52], [70, 68], [64, 80], [60, 82], [60, 116], [56, 120], [40, 124], [35, 129], [35, 136]);
  const shopToBrick = route([159, 23], [159, 31], [150, 33], [36, 33], [28, 31], [28, 23]);
  const acrossThe = route([35, 136], [35, 129], [44, 120], [142, 120], [150, 129], [150, 136]);
  const shopToStation = route([159, 23], [159, 31], [150, 40], [142, 56], [136, 72], [132, 82], [132, 116], [126, 122], [108, 126], [94, 134], [91, 140], [91, 150]);
  const stationToBrick = route([91, 150], [91, 140], [78, 128], [64, 122], [60, 116], [60, 82], [58, 76], [48, 56], [34, 40], [28, 31], [28, 23]);
  const plazaRide = route([159, 23], [159, 31], [150, 42], [130, 48], [104, 50], [80, 50], [52, 44], [34, 36], [28, 31], [28, 23]);
  const stationRide = route([91, 150], [91, 140], [100, 130], [122, 122], [130, 114], [132, 82], [126, 76], [120, 66], [114, 54], [104, 40], [94, 30], [91, 23]);
  props.push(
    mover("uav-ped-a", "ped", officeToEast, "intruder"),
    mover("uav-ped-d", "ped", officeToWest, "intruder"),
    mover("uav-cyclist-a", "cyclist", plazaRide, "intruder"),
    mover("uav-cyclist-b", "cyclist", stationRide, "intruder"),
    mover("uav-ped-b", "ped", shopToBrick, "ambient", { gap: [4, 9] }),
    mover("uav-ped-c", "ped", acrossThe, "ambient", { gap: [5, 11] }),
    mover("uav-ped-e", "ped", shopToStation, "ambient", { gap: [8, 16] }),
    mover("uav-ped-c", "ped", stationToBrick, "ambient", { gap: [9, 18] }),
    // the bike lane along the road's north edge, in and out of the blocks over the road's ends: it runs through the pad's ring
    mover("uav-cyclist-c", "cyclist", route([8, 86], [184, 86]), "ambient", { gap: [12, 22] })
  );

  // ---- the traffic: a taxi that the schedule sends through the ring on the near lane (westbound, y = 94), and the rest, which keeps to
  // the lanes whatever the drone is doing. Cars stop for whoever is in their way (the crossings, a queue).
  const west = route([181, 94], [11, 94]);
  const east = route([11, 108], [181, 108]);
  props.push(
    mover("uav-car-taxi", "car", west, "intruder"),
    mover("uav-van", "car", west, "ambient", { gap: [14, 24], speed: 40, r: 9.5 }),
    mover("uav-car-blue", "car", east, "ambient", { gap: [6, 12] }),
    mover("uav-car-white", "car", east, "ambient", { gap: [9, 17] })
  );

  // ---- the ground: pavements, the plaza, the road with its bike lane, centre line and two zebra crossings, and the pad
  const strip = (x0: number, y0: number, x1: number, y1: number) => [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)];
  const PAVEMENT = { fill: "#8c8e98", speckle: ["#7e808a", "#9a9ca6"] };
  const KERB = "#b4b6bf";
  const decals: Decal[] = [
    { kind: "pool", points: strip(0, 26, W, 38), ...PAVEMENT },
    { kind: "pool", points: strip(10, 38, 182, 80), fill: "#7d808b", speckle: ["#6e717b", "#8a8d98"] }, // the plaza
    { kind: "pool", points: strip(0, 80, W, 82), fill: KERB },
    { kind: "pool", points: strip(0, 82, W, 116), fill: "#2b2c33", speckle: ["#24252b", "#383a43"] }, // the road
    { kind: "pool", points: strip(0, 83, W, 89), fill: "#2f6f4a", speckle: ["#285f40", "#38805a"] }, // the bike lane
    { kind: "pool", points: strip(0, 116, W, 118), fill: KERB },
    { kind: "pool", points: strip(0, 118, W, H), ...PAVEMENT },
    { kind: "frame", ...pad, w: 24, h: 24, angle: 0, color: "#f4f4f4", fill: "#3a3e4a" },
  ];
  for (let x = 24; x < W - 24; x += 16) decals.push({ kind: "pool", points: strip(x, 101, x + 8, 103), fill: "#c9a921" }); // the centre line
  for (const x of [52, 124])
    for (let y = 84; y < 114; y += 4) decals.push({ kind: "pool", points: strip(x, y, x + 16, y + 2), fill: "#f4f4f4" }); // the zebra crossings

  return {
    area: { x: ox, y: oy, w: W, h: H },
    building: { x: ox + 10, y: oy + 30, w: 172, h: 100 },
    labelAt: { x: ox + 91, y: oy + 8 },
    labelHeight: 44, // above the office
    height: 46, // the drone hub and the drone
    props,
    decals,
  };
}
