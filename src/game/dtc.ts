import type { Decal, Footprint, Prop, Scene } from "./scenes";

// The DARPA Triage Challenge area, which shows the one thing the project does: a drone looks at people from above, and a model says how badly
// each is hurt. A military transport has come down and broken in two; five casualties lie in the open in front of it, each in a grey vest.
// The drone goes from one to the next. Its camera's brackets close round them, the model works for a moment, and their vest and a pin over
// them come up green, yellow or red. When all five are marked it lands, the marks clear, and it goes again (see dtcwork.ts).
// Nothing else moves but the fire. Positions are relative to the area's top-left corner, then shifted by (ox, oy) into world px. The size is
// kept in step with sceneSize("dtc") in scenes.ts.

export const W = 208;
export const H = 144;

/** The numbers the scene, the models and the timeline all agree on (area-relative px, y = south). */
export const DTC = {
  /** The plane is drawn this much bigger than its models are built. */
  plane: 1.3,
  pad: { x: 26, y: 118 },
  alt: 30, // how high the drone flies
  /**
   * In the order the drone comes to them, all south of the wreck, where nothing stands between them and the camera. `tag` is the triage
   * colour (g green: walking wounded, y yellow: can wait, r red: needs help now), `look` what they wear, `angle` the way their head points.
   */
  casualties: [
    { x: 58, y: 84, tag: "y", look: 0, angle: 0.3 },
    { x: 96, y: 99, tag: "r", look: 0, angle: -0.35 },
    { x: 146, y: 91, tag: "g", look: 1, angle: 2.9 }, // (waves)
    { x: 126, y: 118, tag: "y", look: 1, angle: 0.15 },
    { x: 68, y: 121, tag: "r", look: 1, angle: 3.5 },
  ],
};

const rect = (w: number, h: number): Footprint => ({ kind: "rect", w, h });

export function dtcScene(ox: number, oy: number): Scene {
  const at = (x: number, y: number) => ({ x: ox + x, y: oy + y });
  const props: Prop[] = [];

  // ---- the wreck, across the north: it slid in from the west, the tail broke off behind the rest, the south wing came off and lies ahead of
  // it, and an engine went further still, and burns. With an angle, x/y is the centre of the model and a rect footprint turns with it.
  props.push(
    { sprite: "dtc-tail", ...at(36, 32), angle: 0.38, solid: rect(52, 26) },
    { sprite: "dtc-fuselage", ...at(118, 54), angle: 0.2, solid: rect(81, 26) },
    { sprite: "dtc-wing", ...at(184, 109), angle: 0.15, solid: rect(21, 36) },
    { sprite: "dtc-engine", ...at(188, 34), angle: 0.9, solid: rect(14, 10) },
    { sprite: "dtc-fire", ...at(183.5, 28.5), angle: 0 }
  );

  // ---- a little of what fell out of it, clear of the casualties
  const debris = (kind: string, x: number, y: number, angle: number): Prop => ({ sprite: `dtc-debris-${kind}`, ...at(x, y), angle });
  props.push(
    debris("panel-0", 78, 70, 0.6),
    debris("crate-olive", 26, 78, 0.5),
    debris("crate-tan", 35, 84, 1.3),
    debris("panel-2", 98, 130, 0.9),
    debris("seat", 118, 92, 0.7),
    debris("wheel", 158, 128, 0)
  );

  // ---- the casualties, and the drone on its pad in the south-west
  props.push(
    ...DTC.casualties.map((c, i): Prop => ({ sprite: `dtc-casualty-${i}`, ...at(c.x, c.y), angle: c.angle })),
    { sprite: "dtc-drone", ...at(DTC.pad.x, DTC.pad.y), angle: 0 }
  );

  // ---- the ground: the furrow the plane cut as it came in from the west, the burnt field it lies in, and the drone's pad
  const decals: Decal[] = [
    {
      kind: "pool",
      points: [at(30, 40), at(70, 18), at(150, 14), at(198, 20), at(202, 70), at(200, 128), at(150, 134), at(92, 136), at(50, 130), at(44, 96), at(16, 88), at(14, 62)],
      fill: "#2c2a28",
      speckle: ["#38352f", "#211f1d"],
    },
    {
      kind: "pool",
      points: [at(0, 8), at(34, 14), at(74, 28), at(84, 40), at(82, 62), at(60, 62), at(28, 52), at(0, 40)],
      fill: "#4a3a2c",
      speckle: ["#5a4838", "#3a2c20"],
    },
    { kind: "frame", ...at(DTC.pad.x, DTC.pad.y), w: 32, h: 32, angle: 0, color: "#f4f4f4", fill: "#3a3e4a" },
  ];

  return {
    area: { x: ox, y: oy, w: W, h: H },
    height: 56, // the smoke
    props,
    decals,
  };
}
