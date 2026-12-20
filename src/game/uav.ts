import type { Decal, Footprint, Prop, Scene } from "./scenes";
import { createUavWorld } from "./uavworld";
import type { MoverKind } from "./uavworld";

// The UAV obstacle detection area: a drone landing in a city parking lot, after the flight test in the paper (an orange "H" pad with four
// ArUco markers, a parked white car with somebody beside it) set in the urban surroundings the research is for. It takes off, hovers with
// its camera watching the ground round the pad, and starts to come down; whenever something crosses (a pedestrian, a cyclist, a car, one
// at a time) it draws a red box round it, climbs and waits, then lands once the way is clear (see uavflight.ts). All three are classes the
// model was trained on. They come out of one building and go into the other, so nothing appears from nowhere.
// Positions are relative to the area's top-left corner, then shifted by (ox, oy) into world px. The size is kept in step with
// sceneSize("uav") in scenes.ts.
//
//   y   4 ..  56  parking bays, with the parked car        the cyclist crosses at y = 61, the pedestrian at y = 83, the car at y = 102
//      56 .. 108  the lot, the pad at (80, 80)             (the buildings stand at both ends of all three, x 2..34 and 126..158)
//     108 .. 118  pavement and kerb;  118 .. 140  the street, with a crosswalk

export const W = 160;
export const H = 144;

const circle = (r: number): Footprint => ({ kind: "circle", r });
const rect = (w: number, h: number): Footprint => ({ kind: "rect", w, h });

export function uavScene(ox: number, oy: number): Scene {
  const at = (x: number, y: number) => ({ x: ox + x, y: oy + y });
  const props: Prop[] = [];

  const pad = at(80, 80);
  const world = createUavWorld(pad);
  props.push({ sprite: "uav-pad", ...pad, angle: 0, uav: { kind: "pad", world } });
  props.push({ sprite: "uav-drone", ...pad, angle: 0, uav: { kind: "drone", world } });

  // ---- what crosses: each from inside one building to inside the other, all of them through the ring round the pad
  const lane = (y: number) => [at(18, y), at(142, y)];
  const walkers: [MoverKind, number][] = [
    ["ped", 83],
    ["cyclist", 61],
    ["car", 102],
  ];
  for (const [walker, y] of walkers)
    props.push({ sprite: `uav-${walker}`, ...lane(y)[0], angle: 0, uav: { kind: "walker", world, walker, path: lane(y) } });

  // ---- the city round it (with a rect or circle footprint, x/y is the bottom centre of the model)
  props.push(
    { sprite: "uav-building-w", ...at(18, 106), solid: rect(32, 48) },
    { sprite: "uav-building-e", ...at(142, 106), solid: rect(32, 48) },
    // the flight test's parked car, and the somebody beside it
    { sprite: "uav-parked-white", ...at(108, 42), angle: -Math.PI / 2 },
    { sprite: "uav-bystander", ...at(98, 46), angle: 0.6 },
    { sprite: "uav-parked-blue", ...at(52, 42), angle: Math.PI / 2 },
    // planters with small trees, lamps on the pavement, bollards between it and the lot, a hydrant
    { sprite: "uav-planter", ...at(16, 28), solid: rect(11, 11) },
    { sprite: "uav-planter", ...at(144, 28), solid: rect(11, 11) },
    { sprite: "uav-lamp", ...at(38, 114), solid: circle(1.5) },
    { sprite: "uav-lamp", ...at(122, 114), solid: circle(1.5) },
    { sprite: "uav-hydrant", ...at(58, 115), solid: circle(2) },
    // cars at the kerb
    { sprite: "uav-parked-taxi", ...at(34, 124), angle: 0 },
    { sprite: "uav-parked-red", ...at(130, 134), angle: Math.PI }
  );
  for (let x = 44; x <= 116; x += 12) props.push({ sprite: "uav-bollard", ...at(x, 109), solid: circle(1.2) });

  // ---- the ground: the paved lot, its parking bays, the pavement, the kerb, the street and its crosswalk
  const strip = (x0: number, y0: number, x1: number, y1: number) => [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)];
  const decals: Decal[] = [
    { kind: "pool", points: strip(4, 4, 156, 108), fill: "#777a84", speckle: ["#6b6e78", "#848791"] },
    { kind: "pool", points: strip(4, 108, 156, 116), fill: "#a0a2ac", speckle: ["#92949e", "#adafb8"] },
    { kind: "pool", points: strip(4, 116, 156, 118), fill: "#c4c6ce" },
    { kind: "pool", points: strip(4, 118, 156, 140), fill: "#2b2c33", speckle: ["#24252b", "#383a43"] },
  ];
  for (let x = 40; x <= 124; x += 14) decals.push({ kind: "pool", points: strip(x, 28, x + 1.5, 52), fill: "#e8e8ea" }); // the bays
  for (let x = 8; x < 150; x += 14) if (x < 66 || x > 90) decals.push({ kind: "pool", points: strip(x, 128, x + 7, 130), fill: "#c9a921" }); // the centre line
  for (let x = 68; x < 94; x += 6) decals.push({ kind: "pool", points: strip(x, 119, x + 3, 139), fill: "#f4f4f4" }); // the crosswalk

  return {
    area: { x: ox, y: oy, w: W, h: H },
    building: { x: ox + 10, y: oy + 30, w: 140, h: 90 },
    labelAt: { x: ox + 80, y: oy + 14 },
    labelHeight: 44, // above the hovering drone
    height: 46,
    props,
    decals,
  };
}
