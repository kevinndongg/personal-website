import type { Decal, Footprint, Prop, Scene } from "./scenes";
import { createUavWorld } from "./uavworld";

// The UAV obstacle detection area: a delivery drone shuttles between a depot and a customer on either side of a warehouse complex that has no
// way through. The complex (a long windowless warehouse, an office tower and a storage plant, built end to end) runs the whole height of the
// area, with houses and flats along the south: nobody could carry the parcels across, and the nearest way round is a kilometre, so a drone
// does it. At each stop it sets down what it brought, a person comes out of a door to swap it for the parcel that goes back, and it flies on
// over the roofs. The depot is the pharmacy (the brick building) on the west side, its pad in the yard in front of it; the customer is on the
// east side, across the road from their flat. Each side is a cul-de-sac: its road comes in under a gate house at the edge of the area, goes
// along the yard, turns round at the warehouse and goes out again, so that every car, bus and truck has somewhere to go (a car parks at the
// kerb, a bus stops at its stop, a truck at the warehouse). Coming down onto a pad the drone watches the dashed keep-out ring round it:
// whoever walks, rides or drives into it (or is about to) gets a red box and the drone climbs and waits until the way is clear (see
// uavflight.ts).
//
// Nobody comes from nowhere: everybody goes from a door to a door (the north buildings' fronts face the camera, the south buildings' doors are
// on their far sides, so whoever uses them comes out from behind the roof), and the traffic comes and goes through the gate houses. Every
// route starts and ends inside a building, where its walls hide it.
// Positions are relative to the area's top-left corner, then shifted by (ox, oy) into world px. The size is kept in step with
// sceneSize("uav") in scenes.ts.
//
//   x   0 ..  78  the depot's side                         y   0 ..  20  buildings: the pharmacy (depot) and a kiosk | the shop
//      78 .. 114  the warehouse complex                       20 ..  28  pavement
//     114 .. 192  the customer's side                         28 ..  94  the yard, pad A (30, 80) | pad B (160, 80)
//                                                             94 ..  96  kerb
//                                                             96 .. 130  the road: in-lane y = 106, out-lane y = 118, parking strip y = 125
//                                                            130 .. 132  kerb;  132 .. 142 pavement;  142 .. 160 the houses and flats (south)

export const W = 192;
export const H = 160;

const circle = (r: number): Footprint => ({ kind: "circle", r });
const rect = (w: number, h: number): Footprint => ({ kind: "rect", w, h });

export function uavScene(ox: number, oy: number): Scene {
  const at = (x: number, y: number) => ({ x: ox + x, y: oy + y });
  const xz = (p: { x: number; y: number }) => ({ x: p.x, z: p.y });
  const route = (...pts: [number, number][]) => pts.map(([x, y]) => at(x, y));
  const props: Prop[] = [];

  // the two stops: the depot's pad in the west yard, with the parcel set down west of it (the worker comes from the north-west), and the
  // customer's in the east yard, with it east of it (they come from the south-east, across the road). Everything shares one world.
  const padA = at(30, 80);
  const padB = at(160, 80);
  const world = createUavWorld([
    { pad: xz(padA), spot: xz(at(19, 80)), spot2: xz(at(19, 86)) },
    { pad: xz(padB), spot: xz(at(171, 80)), spot2: xz(at(171, 86)) },
  ]);
  props.push({ sprite: "uav-pad", ...padA, angle: 0, uav: { kind: "pad", world, index: 0 } });
  props.push({ sprite: "uav-pad", ...padB, angle: 0, uav: { kind: "pad", world, index: 1 } });

  // ---- the buildings. North: the pharmacy (the depot) and a kiosk on the west, the shop on the east (their fronts are the line y = 20). The
  // warehouse complex between them, from the top of the area to the bottom. South: houses and flats (their fronts, which face the pavement,
  // are the line y = 142). And a gate house over each road where it comes in at the edge of the area.
  props.push(
    { sprite: "uav-building-a", ...at(30, 20), solid: rect(60, 20) },
    { sprite: "uav-building-k", ...at(69, 20), solid: rect(18, 20) },
    { sprite: "uav-building-c", ...at(153, 20), solid: rect(78, 20) },
    { sprite: "uav-building-wh", ...at(96, 72), solid: rect(36, 72) }, // the warehouse
    { sprite: "uav-building-of", ...at(96, 112), solid: rect(36, 40) }, // the office tower
    { sprite: "uav-building-st", ...at(96, 160), solid: rect(36, 48) }, // the storage plant
    { sprite: "uav-building-sl1", ...at(19, 160), solid: rect(38, 18) },
    { sprite: "uav-building-sl2", ...at(58, 160), solid: rect(40, 18) },
    { sprite: "uav-building-sr1", ...at(132, 160), solid: rect(36, 18) },
    { sprite: "uav-building-sr2", ...at(171, 160), solid: rect(42, 18) }, // the customer's
    { sprite: "uav-building-gate", ...at(13, 130), solid: rect(26, 34) },
    { sprite: "uav-building-gate", ...at(179, 130), solid: rect(26, 34) }
  );

  // ---- the yards and the roads: furniture, café tables with people at them, signs that say there is no way through, and parked cars
  props.push(
    { sprite: "uav-lamp", ...at(46, 26), solid: circle(1.5) },
    { sprite: "uav-lamp", ...at(150, 26), solid: circle(1.5) },
    { sprite: "uav-lamp", ...at(60, 92), solid: circle(1.5) },
    { sprite: "uav-lamp", ...at(120, 92), solid: circle(1.5) },
    { sprite: "uav-tree", ...at(8, 36), solid: circle(3) },
    { sprite: "uav-tree", ...at(8, 92), solid: circle(3) },
    { sprite: "uav-tree", ...at(70, 88), solid: circle(3) },
    { sprite: "uav-tree", ...at(184, 52), solid: circle(3) },
    { sprite: "uav-tree", ...at(184, 92), solid: circle(3) },
    { sprite: "uav-signpost", ...at(66, 62), solid: circle(1) },
    { sprite: "uav-signpost", ...at(126, 62), solid: circle(1) },
    { sprite: "uav-bench", ...at(134, 91), solid: rect(10, 3.2) }, // the bus stop
    { sprite: "uav-bench", ...at(176, 46), solid: rect(10, 3.2) },
    { sprite: "uav-cafe-a", ...at(126, 38), angle: 0 },
    { sprite: "uav-cafe-b", ...at(142, 42), angle: 0 },
    { sprite: "uav-cafe-c", ...at(158, 38), angle: 0 },
    { sprite: "uav-parked-red", ...at(33, 125.5), angle: 0 },
    { sprite: "uav-parked-blue", ...at(67, 125.5), angle: 0 },
    { sprite: "uav-parked-white", ...at(150, 125.5), angle: 0 },
    { sprite: "uav-bikerack", ...at(100, 146) }
  );

  // ---- the drone, parked on the depot's pad to begin with, and the two parcels (they take turns: one goes out on the drone while the other
  // comes back), and the people who swap them: the depot's worker out of the pharmacy's door, the customer out of their flat's
  props.push({ sprite: "uav-drone", ...padA, angle: 0, uav: { kind: "drone", world } });
  props.push({ sprite: "uav-parcel", ...padA, angle: 0, uav: { kind: "parcel", world, index: 0 } });
  props.push({ sprite: "uav-parcel", ...padA, angle: 0, uav: { kind: "parcel", world, index: 1 } });
  const toDepot = route([30, 15], [30, 24], [24, 36], [14, 50], [11, 66], [12.5, 80]);
  const toCustomer = route([166, 147], [166, 141], [166, 134], [168, 129], [170, 112], [172, 98], [176, 88], [177.5, 80]);
  props.push({ sprite: "uav-person", ...toDepot[0], angle: 0, uav: { kind: "person", world, stop: 0, route: toDepot } });
  props.push({ sprite: "uav-customer", ...toCustomer[0], angle: 0, uav: { kind: "person", world, stop: 1, route: toCustomer } });

  const mover = (
    sprite: string,
    kind: "ped" | "cyclist" | "car",
    path: { x: number; y: number }[],
    role: "intruder" | "ambient",
    extra: { gap?: [number, number]; speed?: number; r?: number; stops?: { at: number; secs: [number, number] }[] } = {}
  ): Prop => ({ sprite, ...path[0], angle: 0, uav: { kind: "mover", world, mover: kind, path, role, ...extra } });

  // ---- the depot's side. The drone's schedule sends the intruders through pad A's ring: two people who go from the pharmacy's door round the
  // east side of the pad to the kiosk, a courier who rides in from the gate to the warehouse's door, and a taxi on the road.
  const stroll = route([30, 15], [30, 24], [42, 34], [50, 48], [50, 64], [50, 80], [56, 68], [62, 46], [66, 28], [69, 22], [69, 15]);
  const courier = route([8, 100], [60, 100], [70, 104], [76, 112], [82, 118]);
  const roadA = route([10, 106], [62, 106], [72, 108], [75, 112], [72, 116], [62, 118], [10, 118]);
  props.push(
    mover("uav-ped-a", "ped", stroll, "intruder"),
    mover("uav-ped-d", "ped", stroll, "intruder"),
    mover("uav-cyclist-a", "cyclist", courier, "intruder"),
    mover("uav-car-taxi", "car", roadA, "intruder"),
    // on their own: along the pavement between the pharmacy and the kiosk, along the pavement in front of the flats...
    mover("uav-ped-b", "ped", route([30, 15], [30, 22], [38, 25], [60, 25], [69, 22], [69, 15]), "ambient", { gap: [5, 10] }),
    mover("uav-ped-c", "ped", route([19, 147], [19, 140], [26, 136], [52, 136], [58, 140], [58, 147]), "ambient", { gap: [6, 12] }),
    // ...a car that parks at the kerb for a good while and goes, and a truck for the warehouse, which stops at its end of the road
    mover("uav-car-blue", "car", route([10, 106], [62, 106], [72, 108], [75, 112], [72, 116], [62, 118], [56, 122], [50, 125.5], [44, 122], [36, 118], [10, 118]), "ambient", {
      gap: [24, 40],
      stops: [{ at: 7, secs: [18, 30] }],
    }),
    mover("uav-truck", "car", route([10, 106], [58, 106], [66, 106], [72, 108], [75, 112], [72, 116], [62, 118], [10, 118]), "ambient", {
      gap: [40, 70],
      speed: 36,
      r: 12,
      stops: [{ at: 2, secs: [10, 16] }],
    })
  );

  // ---- the customer's side: two people who go from the flats across the road and past the west side of pad B to the shop, a courier who rides
  // in from the gate to the warehouse's other door, a taxi on the road, and a bus that stops at its stop
  const crossing = route([132, 147], [132, 141], [142, 136], [147, 132], [147, 98], [143, 90], [142, 76], [142, 62], [146, 44], [152, 30], [159, 22], [159, 15]);
  const courierB = route([184, 100], [124, 100], [118, 106], [112, 114]);
  const roadB = route([182, 106], [130, 106], [122, 108], [119, 112], [122, 116], [130, 118], [182, 118]);
  props.push(
    mover("uav-ped-a", "ped", crossing, "intruder"),
    mover("uav-ped-d", "ped", crossing, "intruder"),
    mover("uav-cyclist-b", "cyclist", courierB, "intruder"),
    mover("uav-car-taxi", "car", roadB, "intruder"),
    mover("uav-ped-e", "ped", route([132, 147], [132, 141], [140, 136], [158, 136], [166, 141], [166, 147]), "ambient", { gap: [6, 12] }),
    mover("uav-cyclist-c", "cyclist", route([184, 150], [184, 140], [176, 136], [124, 136], [118, 130], [112, 126]), "ambient", { gap: [26, 42] }),
    mover("uav-bus", "car", route([182, 106], [140, 106], [134, 103.5], [130, 102.5], [124, 106], [118, 109], [116, 112], [118, 115], [124, 118], [182, 118]), "ambient", {
      gap: [40, 70],
      speed: 32,
      r: 12,
      stops: [{ at: 3, secs: [7, 12] }],
    })
  );

  // ---- the ground: pavements, the yards, the roads, and the pads
  const strip = (x0: number, y0: number, x1: number, y1: number) => [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)];
  const PAVEMENT = { fill: "#8c8e98", speckle: ["#7e808a", "#9a9ca6"] };
  const YARD = { fill: "#7d808b", speckle: ["#6e717b", "#8a8d98"] };
  const ROAD = { fill: "#2b2c33", speckle: ["#24252b", "#383a43"] };
  const KERB = "#b4b6bf";
  const decals: Decal[] = [];
  for (const [x0, x1] of [
    [0, 78],
    [114, W],
  ])
    decals.push(
      { kind: "pool", points: strip(x0, 20, x1, 28), ...PAVEMENT },
      { kind: "pool", points: strip(x0, 28, x1, 94), ...YARD },
      { kind: "pool", points: strip(x0, 94, x1, 96), fill: KERB },
      { kind: "pool", points: strip(x0, 96, x1, 130), ...ROAD },
      { kind: "pool", points: strip(x0, 130, x1, 132), fill: KERB },
      { kind: "pool", points: strip(x0, 132, x1, H), ...PAVEMENT }
    );
  decals.push(
    { kind: "frame", ...padA, w: 24, h: 24, angle: 0, color: "#f4f4f4", fill: "#3a3e4a" },
    { kind: "frame", ...padB, w: 24, h: 24, angle: 0, color: "#f4f4f4", fill: "#3a3e4a" }
  );
  for (const [x0, x1] of [
    [30, 70],
    [124, 160],
  ])
    for (let x = x0; x < x1; x += 12) decals.push({ kind: "pool", points: strip(x, 111, x + 7, 113), fill: "#c9a921" }); // the roads' centre lines
  for (const x of [142, 162])
    for (let y = 98; y < 128; y += 4) decals.push({ kind: "pool", points: strip(x, y, x + (x === 142 ? 10 : 12), y + 2), fill: "#f4f4f4" }); // the zebra crossings

  return {
    area: { x: ox, y: oy, w: W, h: H },
    building: { x: ox + 10, y: oy + 30, w: 172, h: 100 },
    labelAt: { x: ox + 96, y: oy + 10 },
    labelHeight: 42, // above the office tower
    height: 46, // the drone crossing the roofs
    props,
    decals,
  };
}
