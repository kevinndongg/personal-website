import type { Decal, Footprint, PathDoors, Prop, Scene, StrollStop } from "./scenes";
import { createDoor, createUavWorld } from "./uavworld";

// The UAV obstacle detection area: a drone landing on a street corner. An orange "H" pad (the paper's flight test) sits on a wide pavement
// in front of a row of buildings, at a T junction of a main road and a side street. The drone takes off, hovers with its camera watching
// the ground round the pad, and starts to come down; whenever something comes past (a pedestrian on the pavement, a cyclist in the bike
// lane, a car in its lane, one at a time) it draws a red box round it, climbs and waits, then lands once the way is clear (see
// uavflight.ts). All three are classes the model was trained on. A few other people stroll by, clear of the camera's ring.
// Positions are relative to the area's top-left corner, then shifted by (ox, oy) into world px. The size is kept in step with
// sceneSize("uav") in scenes.ts.
//
// The camera looks down from the south, so anything tall is drawn further north than it stands (by 0.62 of its height). The buildings are
// set back and kept low enough for their roofs to stay inside the area.
//
//   y  19 ..  37  buildings                                  x   0 .. 122  the row of three, and the pavement with the pad (80, 64)
//      37 ..  80  pavement (the pedestrian at y = 50)          122 .. 146  the side street
//      80 .. 124  main road: bike lane (y = 83.5), westbound   146 .. 176  the corner shop and its pavement
//                 lane (y = 94), eastbound lane, parking
//     126 .. 144  the far pavement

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

  // the buildings' doors, each opened by whoever goes through it. A path that ends indoors runs straight in, to where the floor above hides
  // whoever is on it (y = 22); the offices' door is wide enough for two abreast, so the two paths that end there each have a half of it
  const doors = { a: createDoor(), b: createDoor(), c: createDoor(), d: createDoor() };

  // ---- what comes past, all of it through the ring round the pad. The road's two go west (the near lane's way), from past the east edge
  // of the block to past the west one.
  const stroll = route([24, 22], [24, 38], [26, 45], [40, 51], [80, 50], [88, 46], [92.5, 39], [92.5, 22]); // from door to door
  const bikeLane = route([190, 83.5], [-14, 83.5]);
  const carLane = route([192, 94], [-16, 94]);
  const edges: [number, number] = [ox, ox + W];
  props.push(
    { sprite: "uav-ped", ...stroll[0], angle: 0, uav: { kind: "walker", world, walker: "ped", path: stroll, doors: [doors.a, doors.c] } },
    { sprite: "uav-cyclist", ...bikeLane[0], angle: 0, uav: { kind: "walker", world, walker: "cyclist", path: bikeLane, clip: edges } },
    { sprite: "uav-car", ...carLane[0], angle: 0, uav: { kind: "walker", world, walker: "car", path: carLane, clip: edges } }
  );

  // ---- people about their own business, never inside the ring: one from the corner shop over the side street's crossing to the offices
  // (waiting at the kerb before crossing), one along the far pavement (who stops for a look at the white car), and one from the west along
  // the pavement to the cafe (who stops at its window)
  const WEST = Math.PI;
  const NORTH = -Math.PI / 2;
  const errand = route([162, 22], [162, 47], [155, 64], [149, 73], [124, 73], [115, 69], [108, 52], [99.5, 39], [99.5, 22]);
  const farSide = route([-10, 136], [40, 135], [72, 133], [120, 137], [186, 136]);
  const toCafe = route([-10, 62], [20, 61], [34, 56], [44, 46], [52, 42.5], [62, 38], [62, 22]);
  const stroller = (key: string, path: typeof errand, stops: StrollStop[], ends: PathDoors, clip?: [number, number]): Prop => ({
    sprite: `uav-stroller-${key}`,
    ...path[0],
    angle: 0,
    uav: { kind: "stroller", world, path, stops, gap: [0.5, 3], doors: ends, clip },
  });
  props.push(
    stroller("b", errand, [
      { at: 3, secs: [1.2, 2.6], face: WEST, way: "out" },
      { at: 4, secs: [1.2, 2.6], face: 0, way: "back" },
    ], [doors.d, doors.c]),
    stroller("c", farSide, [{ at: 2, secs: [2, 4], face: NORTH }], [null, null], edges),
    stroller("d", toCafe, [{ at: 4, secs: [2, 4], face: NORTH }], [null, doors.b], edges)
  );

  // ---- the buildings (with a rect or circle footprint, x/y is the bottom centre of the model)
  props.push(
    { sprite: "uav-building-a", ...at(24, 37), solid: rect(40, 18), uav: { kind: "building", door: doors.a } },
    { sprite: "uav-building-b", ...at(62, 37), solid: rect(36, 18), uav: { kind: "building", door: doors.b } },
    { sprite: "uav-building-c", ...at(96, 37), solid: rect(32, 18), uav: { kind: "building", door: doors.c } },
    { sprite: "uav-building-d", ...at(162, 37), solid: rect(20, 18), uav: { kind: "building", door: doors.d } }
  );

  // ---- the street furniture, and the cars that stand still: parked along the far side (the white one is the flight test's), and one
  // waiting at the side street's stop line
  props.push(
    { sprite: "uav-tree", ...at(14, 74), solid: circle(3) },
    { sprite: "uav-tree", ...at(42, 74), solid: circle(3) },
    { sprite: "uav-lamp", ...at(28, 78), solid: circle(1.5) },
    { sprite: "uav-lamp", ...at(164, 78), solid: circle(1.5) },
    { sprite: "uav-lamp", ...at(52, 129), angle: Math.PI, solid: circle(1.5) },
    { sprite: "uav-signal", ...at(118, 76), solid: circle(1) },
    { sprite: "uav-signal", ...at(151, 76), solid: circle(1) },
    { sprite: "uav-signal", ...at(102, 129), solid: circle(1) },
    { sprite: "uav-hydrant", ...at(53, 77), solid: circle(2) },
    { sprite: "uav-parked-taxi", ...at(30, 119.5), angle: 0 },
    { sprite: "uav-parked-white", ...at(72, 119.5), angle: 0 },
    { sprite: "uav-parked-red", ...at(163, 119.5), angle: 0 },
    { sprite: "uav-parked-blue", ...at(128, 51), angle: Math.PI / 2 }
  );

  // ---- the ground: the asphalt every scene has is the road; the pavements go on it, out to the edges, each with its kerb, rounded at the corners of the junction
  const decals: Decal[] = [];
  const poly = (colour: string, pts: [number, number][], speckle?: string[]) =>
    decals.push({ kind: "pool", points: pts.map(([x, y]) => at(x, y)), fill: colour, speckle });
  const fill = (x0: number, y0: number, x1: number, y1: number, colour: string, speckle?: string[]) =>
    poly(colour, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], speckle);
  /** A quarter circle's points from angle `a0` to `a1` (degrees; 0 is east, 90 south). */
  const arc = (cx: number, cy: number, r: number, a0: number, a1: number): [number, number][] =>
    Array.from({ length: 7 }, (_, i) => {
      const a = ((a0 + ((a1 - a0) * i) / 6) * Math.PI) / 180;
      return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    });
  const PAVING = "#a0a2ac";
  const JOINT = "#8b8d97";
  const KERB = "#c4c6ce";
  const PAINT = "#e8e8ea";
  const YELLOW = "#d9b32a";
  const BIKE = "#2f6f4a";

  // the near pavements: the kerb first, the paving on it
  poly(KERB, [[0, 0], [122, 0], ...arc(114, 72, 8, 0, 90), [0, 80]]);
  poly(PAVING, [[0, 0], [120, 0], ...arc(114, 72, 6, 0, 90), [0, 78]]);
  poly(KERB, [[W, 0], [146, 0], ...arc(154, 72, 8, 180, 90), [W, 80]]);
  poly(PAVING, [[W, 0], [148, 0], ...arc(154, 72, 6, 180, 90), [W, 78]]);
  // the far pavement
  fill(0, 124, W, 126, KERB);
  fill(0, 126, W, H, PAVING);
  // the joints between the paving slabs
  for (let x = 14; x < 112; x += 12) fill(x, 36, x + 0.8, 78, JOINT);
  for (let y = 48; y < 78; y += 12) fill(0, y, 119, y + 0.8, JOINT);
  for (let x = 14; x < W; x += 12) fill(x, 126, x + 0.8, H, JOINT);

  // the main road: the bike lane (broken where it runs across the side street's mouth), the double line down the middle, the parking bays (none opposite the side street)
  fill(0, 80, 122, 87, BIKE, ["#285f40", "#38805a"]);
  fill(146, 80, W, 87, BIKE, ["#285f40", "#38805a"]);
  for (let x = 124; x < 146; x += 8) fill(x, 80, x + 4, 87, BIKE);
  fill(0, 87, 122, 88, PAINT);
  fill(146, 87, W, 88, PAINT);
  for (let x = 124; x < 146; x += 8) fill(x, 87, x + 4, 88, PAINT);
  for (const [x0, x1] of [
    [0, 101],
    [150, W],
  ]) {
    fill(x0, 101, x1, 102, YELLOW);
    fill(x0, 103, x1, 104, YELLOW);
  }
  for (const x of [10, 50, 92, 150]) fill(x, 115, x + 1, 124, PAINT);
  // the side street: the double line down its middle
  fill(132.5, 0, 133.5, 63, YELLOW);
  fill(134.5, 0, 135.5, 63, YELLOW);
  // the two crossings, each from pavement to pavement: over the side street's mouth, and over the main road beside it
  for (let x = 124; x < 144; x += 5) fill(x, 68, x + 2.6, 79, PAINT);
  for (let y = 82; y < 123; y += 5) fill(106, y, 119, y + 2.6, PAINT);
  // a stop line on each way into the junction, across the lane that comes up to it (the westbound one is east of the side street's mouth)
  fill(122, 64, 132.5, 66, PAINT);
  fill(148, 88, 150, 101, PAINT);
  fill(101, 104, 103, 115, PAINT);

  return {
    area: { x: ox, y: oy, w: W, h: H },
    height: 34,
    props,
    decals,
  };
}
