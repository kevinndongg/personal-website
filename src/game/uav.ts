import type { Decal, Footprint, Prop, Scene } from "./scenes";
import { createUavWorld } from "./uavworld";
import type { MoverKind } from "./uavworld";

// The UAV obstacle detection area: a drone landing in a little park. It takes off, hovers with its camera watching the ground round the
// pad, and starts to come down; whenever somebody crosses (a person, a cyclist, a dog, one at a time) it draws a red box round them,
// climbs and waits, then lands once the way is clear (see uavflight.ts). They come out of one cottage and go into the other, so nobody
// appears from nowhere. A pond with ducks, a reader on a bench, flower beds, trees, a windsock by the pad.
// Positions are relative to the area's top-left corner, then shifted by (ox, oy) into world px. The size is kept in step with
// sceneSize("uav") in scenes.ts.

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

  // ---- who crosses: along the path, over the pad, from inside one cottage to inside the other
  const path = [at(15, 80), at(38, 80), at(58, 83), at(80, 80), at(102, 77), at(122, 80), at(145, 80)];
  const walkers: MoverKind[] = ["ped", "cyclist", "dog"];
  for (const walker of walkers) props.push({ sprite: `uav-${walker}`, ...path[0], angle: 0, uav: { kind: "walker", world, walker, path } });

  // ---- the park (with a rect or circle footprint, x/y is the bottom centre of the model)
  props.push(
    { sprite: "uav-cottage-w", ...at(17, 96), solid: rect(28, 32) },
    { sprite: "uav-cottage-e", ...at(143, 96), solid: rect(28, 32) },
    { sprite: "uav-tree-a", ...at(18, 30), solid: circle(3) },
    { sprite: "uav-tree-b", ...at(34, 20), solid: circle(3) },
    { sprite: "uav-tree-c", ...at(76, 18), solid: circle(3) },
    { sprite: "uav-tree-b", ...at(146, 24), solid: circle(3) },
    { sprite: "uav-tree-a", ...at(20, 130), solid: circle(3) },
    { sprite: "uav-tree-c", ...at(144, 128), solid: circle(3) },
    { sprite: "uav-bush", ...at(46, 108), solid: circle(3) },
    { sprite: "uav-bush", ...at(148, 118), solid: circle(3) },
    { sprite: "uav-bench", ...at(52, 34), solid: rect(13, 4) },
    { sprite: "uav-lamp", ...at(34, 62), solid: circle(1.5) },
    { sprite: "uav-lamp", ...at(126, 100), solid: circle(1.5) },
    { sprite: "uav-flowers", ...at(54, 120), solid: rect(17, 8) },
    { sprite: "uav-flowers", ...at(106, 120), solid: rect(17, 8) },
    { sprite: "uav-windsock", ...at(108, 56), solid: circle(1) },
    { sprite: "uav-duck", ...at(114, 34), angle: 0.4 },
    { sprite: "uav-duck", ...at(126, 40), angle: 2.7 },
    { sprite: "uav-fence", ...at(48, 137), solid: rect(40, 2) },
    { sprite: "uav-fence", ...at(112, 137), solid: rect(40, 2) }
  );

  // ---- the ground: the lawn, the path through it, the pond, and the pad
  const poly = (...pts: [number, number][]) => pts.map(([x, y]) => at(x, y));
  const decals: Decal[] = [
    { kind: "pool", points: poly([4, 4], [156, 4], [156, 140], [4, 140]), fill: "#5f9a4c", speckle: ["#528a42", "#6ea956"] },
    {
      kind: "pool",
      points: poly([17, 73], [40, 73], [60, 76], [80, 73], [100, 70], [120, 73], [143, 73], [143, 87], [122, 87], [102, 84], [80, 87], [58, 90], [38, 87], [17, 87]),
      fill: "#c9b48a",
      speckle: ["#bda67c", "#d6c49c"],
    },
    // the path on to the front gate
    { kind: "pool", points: poly([74, 86], [86, 84], [86, 140], [74, 140]), fill: "#c9b48a", speckle: ["#bda67c", "#d6c49c"] },
    {
      kind: "pool",
      points: poly([104, 22], [120, 18], [134, 24], [140, 36], [132, 48], [116, 50], [102, 42], [99, 30]),
      fill: "#4a8fc0",
      border: "#cbbf9a",
      speckle: ["#5ca0d0", "#4080ae"],
    },
    { kind: "frame", ...pad, w: 24, h: 24, angle: 0, color: "#f4f4f4", fill: "#3a3e4a" },
  ];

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
