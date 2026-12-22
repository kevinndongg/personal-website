import type { Decal, Footprint, Prop, Scene } from "./scenes";

// The Temple Allen Industries area: a hangar floor where Smart EMMA, a sensor-guided sanding arm, works on the skin of an airliner's forward
// fuselage, which lies on two cradles. It sands one taped patch (A), row by row, leaving a dull matte band behind the pad and a puff of dust,
// while a worker wipes down the other patch (B) with a cloth; then they swap, and EMMA sands B while the worker wipes A. Nothing is random:
// every mover is a pure function of the clock (templeallenwork.ts), so the models only have to be told the time.
// Positions are relative to the area's top-left corner, then shifted by (ox, oy) into world px. The size is kept in step with
// sceneSize("templeallen") in scenes.ts.

export const W = 208;
export const H = 144;

type Pt = { x: number; y: number };

/**
 * The numbers the scene, the models and the timeline all agree on (area-relative px, y = south). The fuselage lies east-west with its
 * nose to the east; the camera looks from the south, so EMMA works the south skin. Angles on the skin (`a`) are measured round the
 * fuselage's axis from straight up toward the south: 90 deg is the side, past 90 is the lower flank.
 */
export const TA = {
  fuse: {
    x: 96, // the model's origin
    z: 50,
    elev: 3, // how high the cradles hold it
    tubeDx: -12, // the middle of the barrel, from the origin (the nose makes up the rest of the length)
    tubeLen: 90,
    R: 12.5,
    axis: 14.875, // height of the fuselage's axis above the floor
    skin: 0.15, // what lies on the skin stands this far off it
  },
  /** The two taped patches: where each one's middle is along the fuselage. */
  patch: [{ x: 66 }, { x: 102 }],
  /** Rows of the raster: the angle on the skin of the first, the step to the next, how far either way of the patch's middle the pad runs. */
  rows: { count: 3, a0: (92 * Math.PI) / 180, da: (8 * Math.PI) / 180, span: 7, half: (6 * Math.PI) / 180 },
  emma: {
    x: 84,
    z: 79,
    shoulder: 14.2, // height of the shoulder joint
    link1: 18,
    link2: 17,
    tool: 7.1, // from the wrist's pivot to the pad's face
  },
  worker: {
    home: { x: 122, y: 92 } as Pt,
    /** Where the worker stands to wipe each patch, facing north. */
    stand: [
      { x: 66, y: 68 },
      { x: 102, y: 68 },
    ] as Pt[],
    /** The walk from home to each stand (patch A: the long way round, south of EMMA). */
    route: [
      [
        { x: 122, y: 92 },
        { x: 116, y: 99 },
        { x: 88, y: 101 },
        { x: 60, y: 99 },
        { x: 52, y: 90 },
        { x: 54, y: 77 },
        { x: 66, y: 68 },
      ],
      [
        { x: 122, y: 92 },
        { x: 114, y: 85 },
        { x: 106, y: 74 },
        { x: 102, y: 68 },
      ],
    ] as Pt[][],
  },
  dust: { x: 32, y: 86 },
  /** Where the dust hose leaves the dust unit, and where it joins EMMA's base. */
  hose: { from: { x: 38.5, y: 86 } as Pt, to: { x: 77.5, y: 80 } as Pt },
};

const circle = (r: number): Footprint => ({ kind: "circle", r });
const rect = (w: number, h: number): Footprint => ({ kind: "rect", w, h });

export function templeAllenScene(ox: number, oy: number): Scene {
  const at = (x: number, y: number) => ({ x: ox + x, y: oy + y });
  const props: Prop[] = [];

  // ---- the airliner's forward fuselage on its two cradles (with an angle, x/y is the centre of the model)
  props.push(
    { sprite: "ta-cradle", ...at(52, TA.fuse.z), angle: 0 },
    { sprite: "ta-cradle", ...at(116, TA.fuse.z), angle: 0 },
    { sprite: "ta-fuselage", ...at(TA.fuse.x, TA.fuse.z), angle: 0, elevation: TA.fuse.elev, solid: rect(114, 26) }
  );

  // ---- EMMA, on its rolling base, facing north (the fuselage); the dust unit and its hose; the discs; the worker's tablet cart and the worker
  props.push(
    { sprite: "ta-emma", ...at(TA.emma.x, TA.emma.z), angle: -Math.PI / 2, solid: rect(16, 14) },
    { sprite: "ta-dust", ...at(TA.dust.x, TA.dust.y), angle: 0, solid: rect(13, 10) },
    { sprite: "ta-hose", ...at(TA.hose.from.x, TA.hose.from.y), angle: 0 },
    { sprite: "ta-pallet", ...at(24, 108), angle: 0, solid: rect(13, 11) },
    { sprite: "ta-cart", ...at(134, 90), angle: 0, solid: rect(9, 7) },
    { sprite: "ta-worker", ...at(TA.worker.home.x, TA.worker.home.y), angle: 0 }
  );

  // ---- the floor: the hangar's concrete, and the yellow box EMMA's base stands in
  const decals: Decal[] = [
    {
      kind: "pool",
      points: [at(8, 14), at(200, 14), at(200, 132), at(8, 132)],
      fill: "#7e848b",
      border: "#aeb3b9",
      speckle: ["#8a9097", "#737980"],
    },
    { kind: "frame", ...at(TA.emma.x, TA.emma.z), w: 30, h: 28, angle: 0, color: "#f2c230", fill: "#6a7078" },
  ];

  return {
    area: { x: ox, y: oy, w: W, h: H },
    building: { x: ox + 36, y: oy + 36, w: 120, h: 72 },
    labelAt: { x: ox + 100, y: oy + 40 },
    labelHeight: 42, // clear of the fuselage and the arm
    height: 36,
    props,
    decals,
  };
}
