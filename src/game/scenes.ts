// Free-form project areas. Everything here is positioned in world pixels, not tiles.
import { constructionScene } from "./construction";
import { SLAB, nameRect, nameZone } from "./name";
import type { Visit } from "./visit";
import { slabScene, nameScene } from "./namescenes";
import { ftcScene, H as FTC_H, W as FTC_W } from "./ftc";
import { dtcScene, H as DTC_H, W as DTC_W } from "./dtc";
import { uavScene, H as UAV_H, W as UAV_W } from "./uav";
import type { MoverKind, UavWorld } from "./uavworld";
import { photoDeskScene } from "./photodesk";
import { templeAllenScene, H as TA_H, W as TA_W } from "./templeallen";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Decal =
  | { kind: "checker"; x: number; y: number; w: number; h: number; angle: number } // x,y = center; angle = direction of the width axis
  | { kind: "cable"; points: { x: number; y: number }[] }
  | { kind: "frame"; x: number; y: number; w: number; h: number; angle: number; color: string; fill: string } // painted pit box, x,y = center
  | { kind: "pad"; x: number; y: number; w: number; h: number; color: string }
  /** A filled polygon on the ground (a desk mat, water, a gravel patch) with an optional border and speckle. */
  | { kind: "pool"; points: { x: number; y: number }[]; fill: string; border?: string; speckle?: string[] };

/** Collision shape, anchored at the prop's bottom-center (x, y). */
export type Footprint = { kind: "rect"; w: number; h: number } | { kind: "circle"; r: number };

export interface Prop {
  sprite: string; // key understood by Sprites.get()
  x: number; // bottom-center, px
  y: number;
  solid?: Footprint;
  /** Height (px) the model is raised off the floor, e.g. a car on a lift. */
  elevation?: number;
  /** Rotation about the vertical axis: the direction (radians, world plane, y = south) the model's front (+x) faces.
   *  When set, x/y is the prop's center instead of its bottom-center, and a rect footprint rotates with it. */
  angle?: number;
  ground?: boolean; // flat on the floor: drawn in the ground layer, never y-sorted
  /** Variation for models that differ from one project to the next (a construction site is seeded by its project id). */
  seed?: number;
  /**
   * What the prop does when the camera zooms into its project: it scales about its own centre and moves by (dx, dz)
   * world px, easing in with the zoom and back out again on the map. `tall` replaces it on portrait screens.
   */
  focus?: PropFocus & { tall?: PropFocus };
  /** A lap the prop drives now and then (world px; the first and last points are its parked pose). See drive.ts. */
  drive?: { x: number; y: number }[];
  /** A trip a prop with a `drive` lap makes to the name when the about card opens, and back when it closes. See visit.ts and drive.ts. */
  visit?: Visit;
  /** A trip one of the FTC robots makes to the name when the about card opens, and back to where it was in its loop. See robotvisit.ts. */
  robotVisit?: RobotVisit;
  /** A trip the prop makes now and then, one way (world px, from where it starts out of sight to where it stops). See errand.ts. */
  errand?: { x: number; y: number }[];
  /** A robot that works the field on its own, over and over (the Into the Deep robot). See robotcycle.ts. */
  cycle?: RobotCycle;
  /** A robot that works the Power Play wedge on its own, over and over. See ppcycle.ts. */
  ppCycle?: PowerPlayCycle;
  /** A robot that takes two pixels from the east wall to the backdrop, over and over (the Center Stage robot). See cscycle.ts. */
  csCycle?: CenterStageCycle;
  /** The survey the drone flies, over and over (world px; the first and last points are its pad; a point with a `hold` is a casualty it stops over for that many seconds). See dtcflight.ts. */
  flight?: { x: number; y: number; hold?: number }[];
  /** The robot: parked at its post, it goes to casualties the drone finds, scans them and so sends the medics; it walks the same paths. See dtcflight.ts. */
  scout?: MedicPlan;
  /** A medic: parked at its post, it is sent to casualties the drone and the robot find, and walks the site's paths to them. See dtcflight.ts. */
  medic?: MedicPlan;
  /** What the prop does in the UAV landing area: the pad, the drone, or somebody who crosses under it. See uavflight.ts. */
  uav?: UavActor;
}

/**
 * The movers of the UAV landing area, in world px, all sharing one `world` (see uavworld.ts): a drone that lands on a pad, and whoever
 * crosses it while it is coming down (`walker`, along `path`). A path starts and ends out of sight: inside a building, or past the edges
 * of the block, outside which `clip` (an x range) cuts it off.
 */
export type UavActor =
  | { kind: "pad"; world: UavWorld }
  | { kind: "drone"; world: UavWorld }
  | { kind: "walker"; world: UavWorld; walker: MoverKind; path: { x: number; y: number }[]; clip?: [number, number] }
  /** Somebody the drone takes no notice of, walking `path` there and back with a while (`gap`, seconds) out of sight between. */
  | { kind: "stroller"; path: { x: number; y: number }[]; stops: StrollStop[]; gap: [number, number]; clip?: [number, number] };

/**
 * Where a stroller stands for a while: at waypoint `at` of their path, for `secs` seconds (a range), turned to `face` (radians), on the way
 * `out`, on the way `back`, or both.
 */
export interface StrollStop {
  at: number;
  secs: [number, number];
  face: number;
  way?: "out" | "back";
}

/**
 * What the Center Stage robot does, in world px: pick the two pixels up off the wall (centres), drive under the Stage Door's gap along the lane
 * at `door.x` (the door lies along the row `door.y`) to the backdrop, and put them on it.
 */
export interface CenterStageCycle {
  yellow: { x: number; y: number };
  white: { x: number; y: number };
  backdrop: { x: number; y: number };
  door: { x: number; y: number };
}

/**
 * An FTC robot's trip when the about card opens (world px). It leaves its loop where it is, joins `path` at the nearest stretch and follows it out of the
 * field through its gate to its parking spot just north of the field; going home it follows the same stretch back to where it left its loop.
 */
export interface RobotVisit {
  /** The way, in order: from inside the field (its lanes), through the gate, to the stop (the last point). */
  path: { x: number; y: number }[];
  /** The way the robot faces when it is parked there (radians, world plane, y = south): toward the viewer, a little angled. */
  heading: number;
  /** The gate in the field wall it goes out by (`ftcGates` in robotvisit.ts) and where that is. */
  gate: { id: number; at: { x: number; y: number } };
  /** How long after the card opens it sets off (s): the three do not all leave at once. */
  delay: number;
}

/** A cone the Power Play robot takes: where it stands on the floor, the height of its base, and the way the robot faces it (radians, world plane). */
export interface PowerPlayPick {
  target: { x: number; y: number };
  base: number;
  heading: number;
}

/**
 * A junction the Power Play robot scores on, with the robot beside it facing `heading` and the pole on its `side` (1 = its right,
 * -1 = its left): the turret turns exactly a quarter turn, so the robot parks where that puts the cone over the pole.
 */
export interface PowerPlayPlace {
  target: { x: number; y: number };
  side: 1 | -1;
  top: "m" | "h";
  heading: number;
}

/**
 * What the Power Play robot does, in world px, forever: take the top cone of the stack to the medium junction, then the human player's
 * cone to the medium junction, then the human player's cone to the high junction, and again. It starts at the stack.
 */
export interface PowerPlayCycle {
  stack: PowerPlayPick;
  human: PowerPlayPick;
  high: PowerPlayPlace;
  /** The medium junction from the lane, facing north (the stack's cone goes here)... */
  medium: PowerPlayPlace;
  /** ...and from the row, facing west like the high one (the ground cone goes here, the pole on the robot's right). */
  mediumRow: PowerPlayPlace;
}

/** What the Into the Deep robot does, all in world px: two jobs it does in turn, forever, and the way between them. */
export interface RobotCycle {
  /** The two jobs, done in turn: the first, then the second, then the first again. */
  jobs: [RobotJob, RobotJob];
  /** Waypoints from the first job's scoring stop to the second job's intake stop, and from the second's back to the first's. */
  between: [{ x: number; y: number }[], { x: number; y: number }[]];
}

/** Pick a sample up off the submersible's floor, take it to a basket and drop it in. */
export interface RobotJob {
  /**
   * Where it stands to pick up, with its front to `target`, the point on the floor the scoop goes to; which of the two samples
   * it takes (`slot`, an index into `ftcField.sample`, see ftcfield.ts) and its colour.
   */
  intake: { at: { x: number; y: number }; target: { x: number; y: number }; slot: number; color: string };
  /** Waypoints from the intake stop to the scoring stop. */
  over: { x: number; y: number }[];
  /**
   * Where it stands to score, with its back to `target`, the bucket it reaches over; the height of that bucket's rim; and which
   * basket it is (`basket`, an index into `ftcField.dropped`).
   */
  score: { at: { x: number; y: number }; target: { x: number; y: number }; rim: number; basket: number };
}

/** Something in the walkers' way: a rectangle (centre, size, turned `angle` radians) or a circle. World px. */
export type NavShape = { kind: "rect"; x: number; y: number; w: number; h: number; angle?: number } | { kind: "circle"; x: number; y: number; r: number };

/**
 * What the robot and the medics know of the site: the ground they can walk and what stands in the way (`obstacles`: the wreck, the tent,
 * the cones), some named points (their posts, and where each stands beside a casualty), the node each is parked at, and the casualties
 * they can be sent to: where each lies (`at`) and how (`angle`), where the medic kneels (`node`, facing `face`) and where the robot stands
 * to scan them (`spot`). They find their own way between the points, round the obstacles and the casualties' bodies. See dtcflight.ts.
 */
export interface MedicPlan {
  home: string;
  nodes: Record<string, { x: number; y: number }>;
  area: { x: number; y: number; w: number; h: number };
  obstacles: NavShape[];
  calls: { at: { x: number; y: number }; angle: number; node: string; face: number; spot?: { node: string; face: number } }[];
}

export interface PropFocus {
  /** Uniform scale at full zoom (default 1). */
  scale?: number;
  /** Per-axis scale along the ground, for flat props such as a mat that has to cover a bigger area (default `scale`). */
  sx?: number;
  sz?: number;
  dx?: number;
  dz?: number;
}

export interface Scene {
  area: Rect; // the project box: hovering it lifts the props; clicking it opens the project
  /** The world rect to frame (and keep sharp) when zoomed in, for props that grow beyond `area`. Defaults to `area`. */
  focusArea?: Rect;
  /** The world rect that stays sharp (the rest is dimmed and blurred) when zoomed in, if it is not the framed one: the name's car parks beside it. */
  sharpArea?: Rect;
  /** Like `focusArea` but for portrait screens, where the props are laid out stacked rather than side by side. */
  focusAreaTall?: Rect;
  /** How much of the free part of the screen the framed area fills when zoomed in (0..1). Defaults to 0.82. */
  focusFill?: number;
  /**
   * When this project is zoomed into, the whole map (ground, neighbours, everything) scales up by `scale` about the
   * point `about`, so what grows stays in proportion with what is around it. Props then describe their own `focus`
   * relative to that, and `focusArea` is the framing after the map has grown. `tall` is the scale on portrait screens.
   */
  zoom?: { about: { x: number; y: number }; scale: number; tall?: number };
  building: Rect;
  labelAt: { x: number; y: number };
  labelHeight: number; // how high above the ground the HTML label hovers (3D px)
  /** Tallest prop (world units), used when the camera frames the whole box. Defaults to 26. */
  height?: number;
  /** Optional per-scene tuning of the hover effect (defaults live in render3d.ts). */
  hover?: { lift?: number; glow?: number }; // lift is in rendered pixels
  /** Animations default to running all the time; a scene can freeze them while its box is hovered. */
  animation?: { pauseOnHover?: boolean };
  props: Prop[];
  decals: Decal[];
}

export type ZoneVariant = "garage" | "building" | "office" | "photodesk" | "name" | "slab" | "construction" | "ftc" | "dtc" | "uav" | "templeallen";

export const GARAGE_W = 150; // roofed workshop + a 66 px open bay big enough for the formula car
export const GARAGE_H = 56;
/** The side door in the garage's south wall (the one facing the tent): its centre (x from the garage centre), width and height. */
export const GARAGE_DOOR = { x: -52, w: 9, h: 19 };

const BUILDING = { building: { w: 128, h: 80 }, office: { w: 96, h: 80 } } as const;

/** Area size (px, tile multiples) for a variant. */
export function sceneSize(variant: ZoneVariant): { w: number; h: number } {
  if (variant === "garage") return { w: 224, h: 256 };
  if (variant === "photodesk") return { w: 256, h: 144 };
  if (variant === "name") return { w: nameZone().w, h: nameZone().h };
  if (variant === "slab") return { w: SLAB.w, h: SLAB.areaH };
  if (variant === "construction") return { w: 160, h: 144 }; // the same footprint as the generic building
  if (variant === "ftc") return { w: FTC_W, h: FTC_H };
  if (variant === "dtc") return { w: DTC_W, h: DTC_H };
  if (variant === "templeallen") return { w: TA_W, h: TA_H };
  if (variant === "uav") return { w: UAV_W, h: UAV_H };
  return { w: BUILDING[variant].w + 32, h: 144 };
}

const circle = (r: number): Footprint => ({ kind: "circle", r });
const rect = (w: number, h: number): Footprint => ({ kind: "rect", w, h });

/** Carnegie Mellon Racing: garage angled 37 deg south of east, the formula car parked in its open bay, a curved cone track to a finish line. */
function racingScene(ox: number, oy: number): Scene {
  const { w, h } = sceneSize("garage");
  const at = (x: number, y: number) => ({ x: ox + x, y: oy + y });
  const ANGLE = (37 * Math.PI) / 180;
  const f = { x: Math.cos(ANGLE), y: Math.sin(ANGLE) }; // facing direction (opening side)
  const s = { x: -Math.sin(ANGLE), y: Math.cos(ANGLE) }; // local +z side
  /** Point `a` along the facing direction and `b` along the side, from p. */
  const along = (p: { x: number; y: number }, a: number, b: number) => ({
    x: p.x + f.x * a + s.x * b,
    y: p.y + f.y * a + s.y * b,
  });

  const C = at(78, 69); // garage center; its left corner sits against the map edge
  const M = along(C, 75, 0); // mouth of the bay (its open east end)
  const bay = along(C, 42, 0); // center of the bay: the car parks here
  const building = { x: C.x - 77, y: C.y - 68, w: 154, h: 136 }; // bounding box of the rotated garage

  const laptopAt = along(M, 24, 36);
  const props: Prop[] = [
    { sprite: "garage", ...C, angle: ANGLE, solid: rect(GARAGE_W, GARAGE_H) },
    // parked inside the bay, nose toward the opening (the garage footprint already blocks the space)
    { sprite: "formula", ...bay, angle: ANGLE, elevation: 1 }, // on the bay floor
    // just outside the mouth: batteries plugged in, crew, a tire stack against the garage's south wall
    { sprite: "battery", ...along(M, 6, -34), angle: ANGLE, solid: rect(8, 5) },
    { sprite: "battery", ...along(M, 18, -34), angle: ANGLE, solid: rect(8, 5) },
    { sprite: "tirestack", ...along(C, -10, 36), solid: circle(4.5) },
    { sprite: "extinguisher", ...along(C, 0, 29.4), elevation: 3 }, // mounted on the wall, on the bay side of the tire stack
    { sprite: "typist", ...along(M, 14, 42), solid: circle(3) }, // at the laptop; watches the car when it drives
    { sprite: "person-w", ...along(M, 10, -50), solid: circle(3) },
    { sprite: "person-b", ...along(M, -8, -46), solid: circle(3) },
    // turned toward the typist, who stands to its west (0: screen faces south, PI / 2: faces him square-on, which turns
    // the lid edge-on to the camera). A prop with an angle is placed by its centre, 2 px further down than one without.
    { sprite: "laptop", x: laptopAt.x, y: laptopAt.y - 2, angle: Math.PI / 4 },
  ];

  // team dressing around the garage (all positions area-relative, bottom-center anchors)
  props.push(
    { sprite: "lidar", ...at(204, 44), solid: circle(5) },
    { sprite: "estop", ...at(184, 48), solid: rect(10, 8) },
    { sprite: "cart", ...at(160, 44), solid: rect(18, 12) },
    { sprite: "trailer", ...at(39, 246), solid: rect(58, 28) }, // box truck, no trailer
    { sprite: "tent", ...at(58, 176), solid: rect(28, 28) },
    { sprite: "grill", ...at(26, 176), solid: rect(22, 12) }, // left of the tent
    { sprite: "cook", ...at(14, 176), angle: 0, solid: circle(3.5) },
    { sprite: "sit-r", ...at(42, 190), angle: 0.5, solid: circle(3.5) },
    { sprite: "sit-w", ...at(56, 193), angle: 0.9, solid: circle(3.5) },
    { sprite: "sit-b", ...at(70, 190), angle: 0.3, solid: circle(3.5) },
    { sprite: "toolchest", ...at(22, 208), solid: rect(18, 12) },
  );

  // slalom: starts right at the bay mouth, straight ahead of the car, then curves south as it weaves.
  // Constant width (28), cones evenly spaced along each boundary: left side blue, right side yellow.
  const half = 18; // half the track width (the formula car is half this wide)
  const GAP = 18; // target spacing between neighbouring cones on a boundary
  const WEAVE = 6; // sideways swing of the centerline (kept gentle so the inside boundary never folds over itself)
  const PERIOD = 110; // length of one weave
  const STEP = 0.5;
  const base: { x: number; y: number; s: number }[] = [];
  let pos = { x: M.x, y: M.y };
  let heading = ANGLE;
  let travelled = 0;
  const advance = (length: number, turn: number) => {
    // turn = total heading change (radians, clockwise on screen) spread evenly over `length`
    for (let d = 0; d < length; d += STEP) {
      base.push({ ...pos, s: travelled });
      heading += (turn * STEP) / length;
      pos = { x: pos.x + Math.cos(heading) * STEP, y: pos.y + Math.sin(heading) * STEP };
      travelled += STEP;
    }
  };
  advance(24, 0); // straight out of the bay
  advance(49, (40 * Math.PI) / 180); // swing toward the south
  advance(48, 0);
  base.push({ ...pos, s: travelled });
  const center = base.map((p, i) => {
    const q = base[Math.min(i + 1, base.length - 1)];
    const o = base[Math.max(i - 1, 0)];
    const len = Math.hypot(q.x - o.x, q.y - o.y) || 1;
    const t = { x: (q.x - o.x) / len, y: (q.y - o.y) / len };
    const ramp = Math.min(1, p.s / 30); // no sideways swing at the start so the first gate lines up with the car
    const w = WEAVE * ramp * Math.sin((2 * Math.PI * p.s) / PERIOD);
    return { x: p.x - t.y * w, y: p.y + t.x * w };
  });

  const offset = (side: number) =>
    center.map((p, i) => {
      const q = center[Math.min(i + 1, center.length - 1)];
      const o = center[Math.max(i - 1, 0)];
      const len = Math.hypot(q.x - o.x, q.y - o.y) || 1;
      const t = { x: (q.x - o.x) / len, y: (q.y - o.y) / len };
      return { x: p.x - t.y * side, y: p.y + t.x * side }; // normal = (-t.y, t.x)
    });
  const evenly = (pts: { x: number; y: number }[], gap: number) => {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    const total = cum[cum.length - 1];
    const n = Math.max(2, Math.round(total / gap) + 1);
    const out: { x: number; y: number }[] = [];
    let j = 0;
    for (let i = 0; i < n; i++) {
      const target = (total * i) / (n - 1);
      while (j < cum.length - 2 && cum[j + 1] < target) j++;
      const span = cum[j + 1] - cum[j] || 1;
      const t = (target - cum[j]) / span;
      out.push({ x: pts[j].x + (pts[j + 1].x - pts[j].x) * t, y: pts[j].y + (pts[j + 1].y - pts[j].y) * t });
    }
    return out;
  };
  for (const p of evenly(offset(half), GAP)) props.push({ sprite: "cone-b", ...p, solid: circle(3) });
  for (const p of evenly(offset(-half), GAP)) props.push({ sprite: "cone-y", ...p, solid: circle(3) });

  const finish = center[center.length - 1];

  // The car's lap: out of the bay and down the track, a loop past the finish and back up between the tent and the person
  // with the laptop, in over the gap in the garage's south curb (models.ts), and a right turn to park facing out again.
  // The lap ends in a clockwise arc that finishes exactly at the parking spot, heading ANGLE; the lane up to it is the
  // vertical line `lane` (tent's right edge x = 88, the person at x ~ 140).
  const R = 14; // turning radius of that last arc
  const arcCenter = { x: bay.x - R * Math.sin(ANGLE), y: bay.y + R * Math.cos(ANGLE) };
  const lane = arcCenter.x - R;
  const arc = [];
  for (let k = 0; k <= 6; k++) {
    const h = -Math.PI / 2 + ((ANGLE + Math.PI / 2) * k) / 6; // heading: north at the start, ANGLE at the end
    arc.push({ x: arcCenter.x + R * Math.sin(h), y: arcCenter.y - R * Math.cos(h) });
  }
  const lap = [
    bay,
    M,
    ...center.filter((_, i) => i % 20 === 0 && i > 0 && i < center.length - 10),
    finish,
    at(185, 240),
    at(164, 243),
    { x: lane + 40, y: 230 },
    { x: lane + 30, y: 205 },
    { x: lane + 14, y: 170 },
    { x: lane, y: 140 },
    ...arc,
  ];
  const car = props.find((p) => p.sprite === "formula")!;
  car.drive = lap;

  // The car's trip to the name (when the about card opens): the cone track out of the bay, then on past the finish and down the
  // left of the map to a stop beside the name (the name is in the middle of the map, so these are world points, from its footprint).
  // It pulls up in the margin to the name's left, heading south, with room to the west for the U it pulls away in; the way home is
  // straight back up to the lane, which it shares with the lap.
  const finishAt = lap.indexOf(finish);
  const name = nameRect();
  const stop = { x: name.x - 64, y: name.y + name.h * 0.35 };
  const join = lap[finishAt + 3]; // where the lane starts (the lap's "lane + 40, 230")
  car.visit = {
    track: lap.slice(0, finishAt + 1),
    toStop: [
      { x: finish.x + 1, y: finish.y + 34 },
      { x: stop.x + 42, y: stop.y - 74 },
      { x: stop.x + 22, y: stop.y - 44 },
      { x: stop.x + 8, y: stop.y - 18 },
      stop,
    ],
    lapRest: lap.slice(finishAt + 1),
    join,
    laneTail: lap.slice(finishAt + 3),
  };

  // The burger run: out of the garage's side door (the long wall facing the tent, at its back end), down to the grill's
  // side table. Clear of the tent and of the car's lane.
  const doorX = GARAGE_DOOR.x;
  const errand = [
    along(C, doorX, 22), // just inside the door
    along(C, doorX, 31), // the doorstep
    along(C, doorX + 4, 40),
    at(17, 84),
    at(24, 124),
    at(37, 158), // beside the side table, north of the grill (it faces south, toward it)
  ];
  props.push({ sprite: "walker", ...errand[0], errand });
  const prev = center[center.length - 3];
  const endT = { x: finish.x - prev.x, y: finish.y - prev.y };
  const endLen = Math.hypot(endT.x, endT.y) || 1;
  const finishAngle = Math.atan2(endT.x / endLen, -endT.y / endLen); // direction across the track
  const decals: Decal[] = [
    { kind: "checker", x: finish.x, y: finish.y, w: 2 * half - 6, h: 8, angle: finishAngle },
    { kind: "cable", points: [along(M, 6, -32), along(M, 2, -26), along(M, -1, -21)] },
  ];

  return {
    area: { x: ox, y: oy, w, h },
    building,
    labelAt: { x: C.x - 6, y: C.y - 30 }, // just above the garage roof
    labelHeight: 26,
    props,
    decals,
  };
}

/** Placeholder scene for every other zone: one building, a pad in front of the door. */
function defaultScene(ox: number, oy: number, id: string, variant: "building" | "office"): Scene {
  const { w, h } = sceneSize(variant);
  const b = BUILDING[variant];
  const building = { x: ox + 16, y: oy + 8, w: b.w, h: b.h };
  const pad = { x: building.x + b.w / 2, y: building.y + b.h + 16 }; // painted pad in front of the door
  return {
    area: { x: ox, y: oy, w, h },
    building,
    labelAt: { x: building.x + b.w / 2, y: building.y + 6 },
    labelHeight: 40,
    props: [
      { sprite: `bld:${id}`, x: building.x + b.w / 2, y: building.y + b.h, solid: rect(b.w, b.h) },
      { sprite: "cone-o", x: pad.x - 44, y: pad.y + 10, solid: circle(3) },
      { sprite: "cone-o", x: pad.x + 44, y: pad.y + 10, solid: circle(3) },
    ],
    decals: [{ kind: "pad", x: pad.x - 32, y: pad.y - 16, w: 64, h: 32, color: "" }],
  };
}

export function buildScene(id: string, variant: ZoneVariant, ox: number, oy: number): Scene {
  if (variant === "garage") return racingScene(ox, oy);
  if (variant === "photodesk") return photoDeskScene(ox, oy);
  if (variant === "name") return nameScene(ox, oy);
  if (variant === "slab") return slabScene(ox, oy, id);
  if (variant === "construction") return constructionScene(ox, oy, id);
  if (variant === "ftc") return ftcScene(ox, oy);
  if (variant === "dtc") return dtcScene(ox, oy);
  if (variant === "templeallen") return templeAllenScene(ox, oy);
  if (variant === "uav") return uavScene(ox, oy);
  return defaultScene(ox, oy, id, variant);
}
