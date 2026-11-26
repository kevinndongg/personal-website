import type { Decal, Footprint, Prop, Scene } from "./scenes";

// The UAV obstacle detection area: a delivery drone brings a parcel to a landing pad in a busy street. The pad is a paved plaza between a
// row of buildings (north) and the road (south), with a dashed keep-out ring painted round it. While the drone comes down its camera
// watches the ring: whoever walks, rides or drives into it gets a red box and the drone climbs and waits until the way is clear (see
// uavflight.ts). Once it has landed it sets the parcel down and leaves, and the person who ordered it comes out of the brick building's
// door, collects it and takes it in; then the next drone comes. The traffic never stops: a taxi on the near lane, a cyclist cutting across
// the plaza, people on the pavements, a few more cars on the far lane.
// Positions are relative to the area's top-left corner, then shifted by (ox, oy) into world px. The size is kept in step with
// sceneSize("uav") in scenes.ts.

export const W = 192;
export const H = 144;

const circle = (r: number): Footprint => ({ kind: "circle", r });
const rect = (w: number, h: number): Footprint => ({ kind: "rect", w, h });

export function uavScene(ox: number, oy: number): Scene {
  const at = (x: number, y: number) => ({ x: ox + x, y: oy + y });
  const props: Prop[] = [];

  // ---- the pad comes first: it resets what the movers share. The parcel is set down just west of it, on the side the recipient comes from.
  const pad = at(100, 64);
  const parcelAt = at(89, 64);
  props.push({ sprite: "uav-pad", ...pad, angle: 0, uav: { kind: "pad", pad, parcelAt } });

  // ---- the buildings along the north edge (their fronts are the line y = 28), and the street furniture
  props.push(
    { sprite: "uav-building-a", ...at(30, 28), solid: rect(52, 22) }, // brick, with the front door
    { sprite: "uav-building-b", ...at(98, 28), solid: rect(44, 22) }, // the office
    { sprite: "uav-building-c", ...at(162, 28), solid: rect(50, 22) }, // the shop
    { sprite: "uav-lamp", ...at(44, 75), solid: circle(1.5) },
    { sprite: "uav-lamp", ...at(160, 75), solid: circle(1.5) },
    { sprite: "uav-tree", ...at(22, 56), solid: circle(3) },
    { sprite: "uav-tree", ...at(166, 46), solid: circle(3) },
    { sprite: "uav-bench", ...at(140, 66), solid: rect(10, 3.2) },
    { sprite: "uav-signal", ...at(181, 87), solid: circle(1) },
    // across the road
    { sprite: "uav-tree", ...at(24, 132), solid: circle(3) },
    { sprite: "uav-tree", ...at(150, 132), solid: circle(3) },
    { sprite: "uav-lamp", ...at(112, 127), angle: Math.PI, solid: circle(1.5) },
    { sprite: "uav-bench", ...at(78, 134), angle: Math.PI, solid: rect(10, 3.2) }
  );

  // ---- the drone: it comes in over the roofs from the north-east, comes down onto the pad with the parcel slung under it, and leaves
  // by the same way (the first and last points of its trip are out of sight)
  const hub = at(196, 16);
  props.push({ sprite: "uav-drone", ...pad, angle: 0, uav: { kind: "drone", pad, from: hub, exit: hub } });
  props.push({ sprite: "uav-parcel", ...parcelAt, angle: 0, uav: { kind: "parcel" } });

  // ---- the person who ordered the parcel: out of the brick building's door, across the plaza to the parcel, and back with it
  const door = at(30, 31);
  props.push({
    sprite: "uav-recipient",
    ...door,
    angle: 0,
    uav: { kind: "recipient", route: [door, at(30, 42), at(52, 50), at(70, 57), at(84.5, 64)] },
  });

  // ---- what the drone's schedule sends through the ring while it comes down: whoever is chosen sets off so as to be in it at about the
  // time the drone is 15 px up. Two people on the roadside pavement (y = 79, which runs through the ring), the taxi on the near lane
  // (y = 95), and a cyclist cutting across the plaza north of the pad.
  const walkway = [at(-4, 79), at(60, 79), at(130, 79), at(196, 79)];
  props.push(
    { sprite: "uav-ped-a", ...walkway[0], angle: 0, uav: { kind: "mover", mover: "ped", path: walkway, role: "intruder" } },
    { sprite: "uav-ped-d", ...walkway[0], angle: 0, uav: { kind: "mover", mover: "ped", path: walkway, role: "intruder" } }
  );
  const ride = [at(-4, 47), at(40, 47), at(84, 48), at(104, 48), at(130, 50), at(176, 56), at(196, 62)];
  props.push({ sprite: "uav-cyclist", ...ride[0], angle: 0, uav: { kind: "mover", mover: "cyclist", path: ride, role: "intruder" } });
  const westbound = [at(196, 95), at(-6, 95)];
  props.push({ sprite: "uav-car-taxi", ...westbound[0], angle: 0, uav: { kind: "mover", mover: "car", path: westbound, role: "intruder" } });

  // ---- the rest of the street, which goes on whatever the drone is doing: someone on the far end of the north pavement, someone on the
  // kerb side of the roadside one (clear of the ring), and cars on the far lane
  const north = [at(56, 36), at(196, 36)];
  const kerb = [at(196, 84), at(136, 84)];
  const eastbound = [at(-6, 113), at(196, 113)];
  props.push(
    { sprite: "uav-ped-b", ...north[0], angle: 0, uav: { kind: "mover", mover: "ped", path: north, role: "ambient", gap: [4, 10] } },
    { sprite: "uav-ped-c", ...kerb[0], angle: 0, uav: { kind: "mover", mover: "ped", path: kerb, role: "ambient", gap: [6, 14] } },
    { sprite: "uav-car-blue", ...eastbound[0], angle: 0, uav: { kind: "mover", mover: "car", path: eastbound, role: "ambient", gap: [7, 14] } }
  );

  // ---- the ground: pavements, the plaza, the road with its centre line and a zebra crossing, and the pad
  const strip = (x0: number, y0: number, x1: number, y1: number) => [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)];
  const PAVEMENT = { fill: "#8c8e98", speckle: ["#7e808a", "#9a9ca6"] };
  const KERB = "#b4b6bf";
  const decals: Decal[] = [
    { kind: "pool", points: strip(0, 28, W, 42), ...PAVEMENT },
    { kind: "pool", points: strip(10, 42, 182, 76), fill: "#7d808b", speckle: ["#6e717b", "#8a8d98"] }, // the plaza
    { kind: "pool", points: strip(0, 76, W, 86), ...PAVEMENT },
    { kind: "pool", points: strip(0, 86, W, 88), fill: KERB },
    { kind: "pool", points: strip(0, 88, W, 122), fill: "#2b2c33", speckle: ["#24252b", "#383a43"] }, // the road
    { kind: "pool", points: strip(0, 122, W, 124), fill: KERB },
    { kind: "pool", points: strip(0, 124, W, 142), ...PAVEMENT },
    { kind: "frame", ...pad, w: 24, h: 24, angle: 0, color: "#f4f4f4", fill: "#3a3e4a" },
  ];
  for (let x = 4; x < W - 6; x += 16) decals.push({ kind: "pool", points: strip(x, 103, x + 8, 105), fill: "#c9a921" }); // the centre line
  for (let y = 91; y < 121; y += 4) decals.push({ kind: "pool", points: strip(160, y, 176, y + 2), fill: "#f4f4f4" }); // the zebra crossing

  return {
    area: { x: ox, y: oy, w: W, h: H },
    building: { x: ox + 10, y: oy + 30, w: 172, h: 90 },
    labelAt: { x: ox + 98, y: oy + 8 },
    labelHeight: 44, // above the office
    height: 48, // the drone, in from the roofs
    props,
    decals,
  };
}
