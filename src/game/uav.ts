import type { Decal, Footprint, Prop, Scene } from "./scenes";
import { createUavWorld } from "./uavworld";

// The UAV obstacle detection area: a drone landing on a street corner. An orange "H" pad (the paper's flight test) sits on a wide pavement
// in front of a row of buildings, beside a main road and a side street. The drone takes off, hovers with its camera watching the ground
// round the pad, and starts to come down; whenever something comes past (a pedestrian on the pavement, a cyclist in the bike lane, a car in
// its lane, one at a time) it draws a red box round it, climbs and waits, then lands once the way is clear (see uavflight.ts). All three are
// classes the model was trained on. The pedestrian comes out of one door and goes in at another; the cyclist and the car ride in from one
// edge of the block and out at the other.
// Positions are relative to the area's top-left corner, then shifted by (ox, oy) into world px. The size is kept in step with
// sceneSize("uav") in scenes.ts.
//
//   y   4 ..  30  buildings                                  x   4 .. 112  the row of three, and the pavement with the pad (80, 64)
//      30 ..  78  pavement (the pedestrian at y = 46)          112 .. 152  the side street, with its pavements and crossing
//      80 .. 126  main road: bike lane (y = 83.5), westbound   152 .. 172  the corner shop
//                 lane (y = 94), eastbound lane, parking
//     128 .. 140  the far pavement

export const W = 176;
export const H = 144;

const circle = (r: number): Footprint => ({ kind: "circle", r });
const rect = (w: number, h: number): Footprint => ({ kind: "rect", w, h });

export function uavScene(ox: number, oy: number): Scene {
  const at = (x: number, y: number) => ({ x: ox + x, y: oy + y });
  const route = (...pts: [number, number][]) => pts.map(([x, y]) => at(x, y));
  const props: Prop[] = [];

  const pad = at(80, 64);
  const world = createUavWorld(pad);
  props.push({ sprite: "uav-pad", ...pad, angle: 0, uav: { kind: "pad", world } });
  props.push({ sprite: "uav-drone", ...pad, angle: 0, uav: { kind: "drone", world } });

  // ---- what comes past, all of it through the ring round the pad. The road's two go west (the near lane's way), from past the east edge
  // of the block to past the west one.
  const stroll = route([24, 18], [24, 36], [40, 45], [80, 46], [90, 44], [96, 36], [96, 18]); // from door to door
  const bikeLane = route([190, 83.5], [-14, 83.5]);
  const carLane = route([192, 94], [-16, 94]);
  const edges: [number, number] = [ox + 4, ox + W - 4];
  props.push(
    { sprite: "uav-ped", ...stroll[0], angle: 0, uav: { kind: "walker", world, walker: "ped", path: stroll } },
    { sprite: "uav-cyclist", ...bikeLane[0], angle: 0, uav: { kind: "walker", world, walker: "cyclist", path: bikeLane, clip: edges } },
    { sprite: "uav-car", ...carLane[0], angle: 0, uav: { kind: "walker", world, walker: "car", path: carLane, clip: edges } }
  );

  // ---- the buildings (with a rect or circle footprint, x/y is the bottom centre of the model)
  props.push(
    { sprite: "uav-building-a", ...at(24, 30), solid: rect(40, 26) },
    { sprite: "uav-building-b", ...at(62, 30), solid: rect(36, 26) },
    { sprite: "uav-building-c", ...at(96, 30), solid: rect(32, 26) },
    { sprite: "uav-building-d", ...at(162, 30), solid: rect(20, 26) }
  );

  // ---- the street furniture, and the cars that stand still: parked along the far side (the white one is the flight test's), and one
  // waiting at the side street's stop line
  props.push(
    { sprite: "uav-tree", ...at(14, 72), solid: circle(3) },
    { sprite: "uav-tree", ...at(40, 72), solid: circle(3) },
    { sprite: "uav-tree", ...at(20, 140), solid: circle(3) },
    { sprite: "uav-tree", ...at(154, 140), solid: circle(3) },
    { sprite: "uav-lamp", ...at(27, 78), solid: circle(1.5) },
    { sprite: "uav-lamp", ...at(150, 78), solid: circle(1.5) },
    { sprite: "uav-lamp", ...at(72, 131), angle: Math.PI, solid: circle(1.5) },
    { sprite: "uav-signal", ...at(117, 78), solid: circle(1) },
    { sprite: "uav-signal", ...at(105, 131), solid: circle(1) },
    { sprite: "uav-hydrant", ...at(52, 77), solid: circle(2) },
    { sprite: "uav-parked-taxi", ...at(30, 120.5), angle: 0 },
    { sprite: "uav-parked-white", ...at(72, 120.5), angle: 0 },
    { sprite: "uav-parked-red", ...at(148, 120.5), angle: 0 },
    { sprite: "uav-parked-blue", ...at(128, 45), angle: Math.PI / 2 }
  );

  // ---- the ground
  const strip = (x0: number, y0: number, x1: number, y1: number) => [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)];
  const decals: Decal[] = [];
  const fill = (x0: number, y0: number, x1: number, y1: number, colour: string, speckle?: string[]) =>
    decals.push({ kind: "pool", points: strip(x0, y0, x1, y1), fill: colour, speckle });
  const PAVING = "#a0a2ac";
  const JOINT = "#8b8d97";
  const KERB = "#c4c6ce";
  const PAINT = "#e8e8ea";
  const YELLOW = "#d9b32a";
  const ASPHALT = "#2b2c33";
  const GRIT = ["#24252b", "#383a43"];

  // the pavements, with the joints between their slabs
  fill(4, 30, 120, 78, PAVING);
  fill(148, 30, 172, 78, PAVING);
  fill(112, 4, 120, 30, PAVING);
  fill(148, 4, 152, 30, PAVING);
  fill(4, 128, 172, 140, PAVING);
  for (let x = 14; x < 118; x += 12) fill(x, 30, x + 0.8, 78, JOINT);
  for (let y = 42; y < 78; y += 12) fill(4, y, 120, y + 0.8, JOINT);
  for (let x = 14; x < 170; x += 12) fill(x, 128, x + 0.8, 140, JOINT);
  // the roads and their kerbs
  fill(4, 80, 172, 126, ASPHALT, GRIT);
  fill(122, 4, 146, 80, ASPHALT, GRIT);
  fill(4, 78, 122, 80, KERB);
  fill(146, 78, 172, 80, KERB);
  fill(120, 4, 122, 80, KERB);
  fill(146, 4, 148, 80, KERB);
  fill(4, 126, 172, 128, KERB);
  // the main road's markings: the bike lane, the double line down the middle, the parking bays
  fill(4, 80, 172, 87, "#2f6f4a", ["#285f40", "#38805a"]);
  fill(4, 87, 172, 88, PAINT);
  fill(4, 101, 105, 102, YELLOW);
  fill(4, 103, 105, 104, YELLOW);
  fill(122, 101, 172, 102, YELLOW);
  fill(122, 103, 172, 104, YELLOW);
  for (const x of [10, 50, 92, 126, 168]) fill(x, 116, x + 1, 126, PAINT);
  // the crossing over the main road, and each lane's stop line before it
  for (let y = 89; y < 125; y += 6) fill(107, y, 120, y + 3, PAINT);
  fill(123, 88, 125, 101, PAINT);
  fill(102, 104, 104, 116, PAINT);
  // the side street: its centre line, the crossing over its mouth and the stop line before it
  for (let y = 6; y < 50; y += 10) fill(133.5, y, 134.5, y + 5, YELLOW);
  for (let x = 124; x < 144; x += 6) fill(x, 66, x + 3, 77, PAINT);
  fill(122, 61, 134, 63, PAINT);

  return {
    area: { x: ox, y: oy, w: W, h: H },
    building: { x: ox + 10, y: oy + 30, w: 156, h: 90 },
    labelAt: { x: ox + 80, y: oy + 8 },
    labelHeight: 48, // above the offices
    height: 46,
    props,
    decals,
  };
}
