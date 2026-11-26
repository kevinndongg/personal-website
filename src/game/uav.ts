import type { Decal, Footprint, Prop, Scene } from "./scenes";
import { createUavWorld } from "./uavworld";

// The UAV obstacle detection area: a delivery drone shuttles between a depot and a customer on the two banks of a river. Nobody could carry
// the parcels across (the bridge at the west end is closed, the way round is long), so a drone does it: at each stop it sets down what it
// brought, a person comes out of a door to swap it for the parcel that goes back, and it flies on across the water. The depot is the
// pharmacy (the brick building) on the north bank, its pad in the yard in front of it, by the road; the customer is across the river, their
// pad on the river walk. Coming down onto a pad the drone watches the dashed keep-out ring round it: whoever walks, rides or drives into it
// (or is about to) gets a red box and the drone climbs and waits until the way is clear (see uavflight.ts).
//
// The street never stops, and nobody comes from nowhere: everybody goes from a door to a door (the north buildings' fronts face the camera,
// the south buildings' doors are on their far sides, so whoever uses them comes out from behind the roof), and the traffic, the boats and the
// cyclists come and go through the blocks built over the east end of the road, the river and the river walk, and the west end of the road
// and the river walk (the river runs under the closed bridge there). Every route starts and ends inside a building, where its walls hide it.
// Positions are relative to the area's top-left corner, then shifted by (ox, oy) into world px. The size is kept in step with
// sceneSize("uav") in scenes.ts.
//
//   y   0 ..  22  buildings (north bank): A the pharmacy depot, B an office, C a shop
//      22 ..  30  pavement                       y 100 .. 102  embankment wall          y 134 .. 142  the river walk (cyclists)
//      30 ..  70  the yard, with pad A (y = 58)  y 102 .. 132  the river                y 142 .. 178  the customer's square, pad B (y = 154)
//      70 ..  72  kerb                           y 132 .. 134  embankment wall          y 178 .. 200  buildings (south bank), doors on their north faces
//      72 .. 100  the road: bike lane 73-78 (y = 75.5), west lane y = 84, centre line y = 90, east lane y = 96

export const W = 192;
export const H = 208;

const circle = (r: number): Footprint => ({ kind: "circle", r });
const rect = (w: number, h: number): Footprint => ({ kind: "rect", w, h });

export function uavScene(ox: number, oy: number): Scene {
  const at = (x: number, y: number) => ({ x: ox + x, y: oy + y });
  const xz = (p: { x: number; y: number }) => ({ x: p.x, z: p.y });
  const route = (...pts: [number, number][]) => pts.map(([x, y]) => at(x, y));
  const props: Prop[] = [];

  // the two stops: the depot's pad in the yard, with the parcel set down west of it (the worker comes from the west), and the customer's on
  // the river walk's square, with it east of it. Everything shares one world.
  const padA = at(52, 58);
  const padB = at(132, 154);
  const world = createUavWorld([
    { pad: xz(padA), spot: xz(at(41, 58)), spot2: xz(at(41, 64)) },
    { pad: xz(padB), spot: xz(at(143, 154)), spot2: xz(at(143, 160)) },
  ]);
  props.push({ sprite: "uav-pad", ...padA, angle: 0, uav: { kind: "pad", world, index: 0 } });
  props.push({ sprite: "uav-pad", ...padB, angle: 0, uav: { kind: "pad", world, index: 1 } });

  // ---- the buildings: three along the north (their fronts are the line y = 22), three along the south (22 deep; their fronts, which face the
  // river walk, are the line y = 178), and the blocks over the ends of the road, the river and the river walk
  props.push(
    { sprite: "uav-building-a", ...at(28, 22), solid: rect(56, 20) }, // the pharmacy depot: brick, with its cross and the door the parcels come out of
    { sprite: "uav-building-b", ...at(91, 22), solid: rect(70, 20) }, // the office
    { sprite: "uav-building-c", ...at(159, 22), solid: rect(66, 20) }, // the shop
    { sprite: "uav-building-sl", ...at(32, 200), solid: rect(64, 22) },
    { sprite: "uav-building-sm", ...at(96, 200), solid: rect(64, 22) },
    { sprite: "uav-building-sr", ...at(160, 200), solid: rect(64, 22) }, // the customer's
    { sprite: "uav-building-e", ...at(181, 142), solid: rect(22, 70) }, // east: over the road, the river and the river walk
    { sprite: "uav-building-e", ...at(11, 100), solid: rect(22, 28) }, // west: over the road...
    { sprite: "uav-bridge", ...at(11, 134), solid: rect(22, 34) }, // ...the closed bridge, with the river running under it...
    { sprite: "uav-building-ew", ...at(11, 142), solid: rect(22, 8) } // ...and over the river walk
  );

  // ---- the street furniture
  props.push(
    { sprite: "uav-lamp", ...at(20, 68), solid: circle(1.5) },
    { sprite: "uav-lamp", ...at(96, 68), solid: circle(1.5) },
    { sprite: "uav-lamp", ...at(150, 68), solid: circle(1.5) },
    { sprite: "uav-tree", ...at(14, 48), solid: circle(3) },
    { sprite: "uav-tree", ...at(172, 50), solid: circle(3) },
    { sprite: "uav-bench", ...at(112, 58), solid: rect(10, 3.2) },
    { sprite: "uav-signpost", ...at(30, 68), solid: circle(1) }, // the bridge is closed, and the way round is long
    { sprite: "uav-lamp", ...at(100, 139), angle: Math.PI, solid: circle(1.5) },
    { sprite: "uav-lamp", ...at(164, 139), angle: Math.PI, solid: circle(1.5) },
    { sprite: "uav-tree", ...at(24, 162), solid: circle(3) },
    { sprite: "uav-tree", ...at(174, 162), solid: circle(3) },
    { sprite: "uav-bench", ...at(80, 166), solid: rect(10, 3.2) },
    { sprite: "uav-bikerack", ...at(100, 172) }
  );

  // ---- the river: foam that drifts east, and two boats, a barge that goes east and a small motor boat that goes west (each comes out from
  // under the bridge or the block and goes in under the other)
  props.push({ sprite: "uav-ripples", ...at(96, 117), angle: 0, uav: { kind: "ripples" } });
  const mover = (
    sprite: string,
    kind: "ped" | "cyclist" | "car" | "boat",
    path: { x: number; y: number }[],
    role: "intruder" | "ambient",
    extra: { gap?: [number, number]; speed?: number; r?: number } = {}
  ): Prop => ({ sprite, ...path[0], angle: 0, uav: { kind: "mover", world, mover: kind, path, role, ...extra } });
  props.push(
    mover("uav-boat-barge", "boat", route([11, 110], [181, 110]), "ambient", { gap: [12, 22], speed: 12, r: 11 }),
    mover("uav-boat-small", "boat", route([181, 124], [11, 124]), "ambient", { gap: [9, 18], speed: 20, r: 7 })
  );

  // ---- the drone, parked on the depot's pad to begin with, and the two parcels (they take turns: one goes out on the drone while the other
  // comes back), and the people who swap them: the depot's worker out of the pharmacy's door, the customer out of theirs
  props.push({ sprite: "uav-drone", ...padA, angle: 0, uav: { kind: "drone", world } });
  props.push({ sprite: "uav-parcel", ...padA, angle: 0, uav: { kind: "parcel", world, index: 0 } });
  props.push({ sprite: "uav-parcel", ...padA, angle: 0, uav: { kind: "parcel", world, index: 1 } });
  const toDepot = route([28, 17], [28, 25], [30, 36], [32, 50], [34.5, 58]);
  const toCustomer = route([152, 183], [152, 176], [158, 166], [153, 157], [149.5, 154]);
  props.push({ sprite: "uav-person", ...toDepot[0], angle: 0, uav: { kind: "person", world, stop: 0, route: toDepot } });
  props.push({ sprite: "uav-customer", ...toCustomer[0], angle: 0, uav: { kind: "person", world, stop: 1, route: toCustomer } });

  // ---- the people and cyclists on the north bank, from door to door (each goes both ways). The drone's schedule sends the intruders through
  // the depot's ring: two people who go between the office or the shop and the pharmacy by way of the yard, round the north of the pad, and a
  // cyclist who rides that way too.
  const officeToDepot = route([91, 17], [91, 25], [84, 34], [70, 38], [58, 40], [46, 40], [34, 36], [28, 28], [28, 17]);
  const shopToDepot = route([159, 17], [159, 25], [148, 34], [118, 38], [90, 38], [70, 38], [58, 40], [46, 40], [34, 36], [28, 28], [28, 17]);
  const shopRide = route([159, 17], [159, 25], [146, 34], [110, 40], [80, 42], [52, 41], [36, 36], [28, 28], [28, 17]);
  props.push(
    mover("uav-ped-a", "ped", officeToDepot, "intruder"),
    mover("uav-ped-d", "ped", shopToDepot, "intruder"),
    mover("uav-cyclist-a", "cyclist", shopRide, "intruder"),
    // the pavement along the buildings' fronts, clear of the ring
    mover("uav-ped-b", "ped", route([159, 17], [159, 25], [150, 26], [100, 26], [91, 25], [91, 17]), "ambient", { gap: [4, 9] }),
    mover("uav-ped-c", "ped", route([91, 17], [91, 25], [82, 28], [36, 28], [28, 25], [28, 17]), "ambient", { gap: [5, 11] }),
    // the bike lane along the road's north edge, in and out of the blocks over the road's ends: it runs through the depot's ring
    mover("uav-cyclist-c", "cyclist", route([8, 75.5], [184, 75.5]), "ambient", { gap: [22, 36] })
  );

  // ---- the traffic on the road: a taxi that the schedule sends through the depot's ring on the near lane (westbound, y = 84), and the rest,
  // which keeps to the lanes whatever the drone is doing. Cars stop for whoever is in their way (a queue).
  const west = route([181, 84], [11, 84]);
  const east = route([11, 96], [181, 96]);
  props.push(
    mover("uav-car-taxi", "car", west, "intruder"),
    mover("uav-van", "car", west, "ambient", { gap: [26, 42], speed: 40, r: 9.5 }),
    mover("uav-car-blue", "car", east, "ambient", { gap: [6, 12] }),
    mover("uav-car-white", "car", east, "ambient", { gap: [9, 17] })
  );

  // ---- the people and cyclists on the south bank (the customer's): two people who go between the buildings on the river walk's square, by way of
  // the walk, across the customer's ring, and two cyclists, one along the walk and one who comes out of a door and joins it
  const acrossSquare = route([32, 183], [32, 176], [44, 152], [64, 146], [86, 142], [106, 140], [124, 139], [150, 139], [160, 146], [160, 164], [152, 176], [152, 183]);
  props.push(
    mover("uav-ped-a", "ped", acrossSquare, "intruder"),
    mover("uav-ped-d", "ped", acrossSquare, "intruder"),
    mover("uav-cyclist-b", "cyclist", route([182, 137], [10, 137]), "intruder"),
    mover("uav-cyclist-a", "cyclist", route([32, 183], [32, 176], [50, 160], [88, 148], [112, 140], [140, 137], [182, 137]), "intruder"),
    // and on their own, clear of the ring
    mover("uav-ped-c", "ped", route([32, 183], [32, 176], [44, 152], [64, 146], [86, 150], [96, 162], [96, 172], [96, 183]), "ambient", { gap: [6, 13] }),
    mover("uav-cyclist-c", "cyclist", route([10, 137], [182, 137]), "ambient", { gap: [26, 42] })
  );

  // ---- the ground: pavements, the yard, the road with its bike lane and centre line, the embankment walls, the river, the river walk and the square
  const strip = (x0: number, y0: number, x1: number, y1: number) => [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)];
  const PAVEMENT = { fill: "#8c8e98", speckle: ["#7e808a", "#9a9ca6"] };
  const PLAZA = { fill: "#7d808b", speckle: ["#6e717b", "#8a8d98"] };
  const KERB = "#b4b6bf";
  const decals: Decal[] = [
    { kind: "pool", points: strip(0, 22, W, 30), ...PAVEMENT },
    { kind: "pool", points: strip(10, 30, 182, 70), ...PLAZA }, // the yard
    { kind: "pool", points: strip(0, 70, W, 72), fill: KERB },
    { kind: "pool", points: strip(0, 72, W, 100), fill: "#2b2c33", speckle: ["#24252b", "#383a43"] }, // the road
    { kind: "pool", points: strip(0, 73, W, 78), fill: "#2f6f4a", speckle: ["#285f40", "#38805a"] }, // the bike lane
    { kind: "pool", points: strip(0, 100, W, 102), fill: KERB },
    { kind: "pool", points: strip(0, 102, W, 132), fill: "#2f6f9f", speckle: ["#3a80b4", "#295f8c"] }, // the river
    { kind: "pool", points: strip(0, 132, W, 134), fill: KERB },
    { kind: "pool", points: strip(0, 134, W, 142), ...PAVEMENT }, // the river walk
    { kind: "pool", points: strip(10, 142, 182, 178), ...PLAZA }, // the customer's square
    { kind: "pool", points: strip(0, 178, W, H), ...PAVEMENT },
    { kind: "frame", ...padA, w: 24, h: 24, angle: 0, color: "#f4f4f4", fill: "#3a3e4a" },
    { kind: "frame", ...padB, w: 24, h: 24, angle: 0, color: "#f4f4f4", fill: "#3a3e4a" },
  ];
  for (let x = 24; x < W - 24; x += 16) decals.push({ kind: "pool", points: strip(x, 89, x + 8, 91), fill: "#c9a921" }); // the road's centre line

  return {
    area: { x: ox, y: oy, w: W, h: H },
    building: { x: ox + 10, y: oy + 30, w: 172, h: 150 },
    labelAt: { x: ox + 91, y: oy + 8 },
    labelHeight: 44, // above the office
    height: 46, // the drone crossing the river
    props,
    decals,
  };
}
