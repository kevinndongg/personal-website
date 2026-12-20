import { BoxGeometry, Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, SphereGeometry } from "three";
import { markMoving } from "./bake";
import { box, cyl, mesh, toon } from "./models";
import type { AnimCtx } from "./models";
import type { Prop } from "./scenes";
import type { DronePose, WalkPose } from "./uavflight";
import { RING } from "./uavworld";
import type { UavWorld } from "./uavworld";

// Models for the UAV landing area (see uav.ts and uavflight.ts): the drone with the cone of what its camera sees, the pad with its
// keep-out ring, what crosses it (a pedestrian, a cyclist, a car), and the bit of city round them. Same conventions as models.ts: 1 unit = 1
// world px, origin at the footprint centre on the ground, +x = front. Anything that moves is moved by uavflight.ts and animates itself
// through `userData` (`setFlight`, `pose`, `setAlert`).

const RED = "#ff3b30";
const LIME = "#3dff8a";
const DARK = "#2c2f38";

const redMat = new MeshBasicMaterial({ color: RED });

/**
 * The detection box: red corner brackets round a footprint of half sizes (`hx`, `hz`), flat on the ground, the way the drone's camera
 * (looking straight down) draws it. They swell in when the drone flags somebody and shrink away when they are clear.
 */
function detectionBox(parent: Group, hx: number, hz: number, arm: number) {
  const bbox = new Group();
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const cx = sx * hx;
      const cz = sz * hz;
      bbox.add(new Mesh(new BoxGeometry(arm, 0.4, 1.1), redMat).translateX(cx - (sx * arm) / 2 + sx * 0.55).translateZ(cz).translateY(0.3));
      bbox.add(new Mesh(new BoxGeometry(1.1, 0.4, arm), redMat).translateX(cx).translateZ(cz - (sz * arm) / 2 + sz * 0.55).translateY(0.3));
    }
  bbox.visible = false;
  parent.add(bbox);
  const set = (amount: number, t: number) => {
    bbox.visible = amount > 0.03;
    const s = (1 + (1 - amount) * 0.6) * (1 + 0.035 * Math.sin(t * 14));
    bbox.scale.set(s, 1, s);
  };
  return { bbox, set };
}

// ---------------------------------------------------------------- the drone

const DRONE_SCALE = 1.1;

/**
 * A quadcopter with a camera under it, and the cone of what the camera sees, down to the ring on the ground: pale while the way is
 * clear, red while something is in it. `userData.setFlight` flies it.
 */
export function droneModel(): Group {
  const BODY = "#f1f3f7";
  const ORANGE = "#ff7a1a";
  const g = new Group();
  const rig = new Group(); // everything that flies, lifted as one
  rig.scale.setScalar(DRONE_SCALE);
  g.add(rig);

  for (const z of [-3.6, 3.6]) {
    rig.add(box(9, 0.6, 0.8, DARK, 0, 0, z)); // the skids
    for (const x of [-2.8, 2.8]) rig.add(box(0.7, 2.4, 0.7, DARK, x, 0.6, z));
  }
  rig.add(box(7.4, 2.4, 5.4, BODY, 0, 2.8, 0));
  rig.add(box(4.6, 0.6, 4.6, ORANGE, 0, 5.2, 0));
  rig.add(box(2.4, 1.8, 2.4, "#16161d", 0, 1, 0)); // the camera, looking down
  const lensMat = new MeshBasicMaterial({ color: "#7fe8ff" });
  const lens = new Mesh(new BoxGeometry(1.2, 0.4, 1.2), lensMat);
  lens.position.set(0, 0.85, 0);
  rig.add(lens);
  rig.add(box(0.9, 0.8, 0.9, LIME, 3.2, 5.6, 0)); // front light
  rig.add(box(0.9, 0.8, 0.9, RED, -3.2, 5.6, 0)); // rear light
  for (const rot of [Math.PI / 4, -Math.PI / 4]) {
    const arm = box(17, 0.7, 1, "#3d4048", 0, 3.8, 0);
    arm.rotation.y = rot;
    rig.add(arm);
  }
  const pivots: Group[] = [];
  const discs: MeshBasicMaterial[] = [];
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      rig.add(box(1.8, 1.6, 1.8, "#1b1b22", sx * 6, 3.8, sz * 6));
      const pivot = new Group();
      pivot.position.set(sx * 6, 5.6, sz * 6);
      pivot.add(box(8, 0.2, 0.9, "#1b1b22", 0, 0, 0));
      for (const end of [-1, 1]) pivot.add(box(1.8, 0.25, 1.3, ORANGE, end * 3.1, 0, 0));
      const mat = new MeshBasicMaterial({ color: "#16161d", transparent: true, opacity: 0.1, depthWrite: false });
      pivot.add(new Mesh(new CylinderGeometry(4, 4, 0.1, 14), mat));
      rig.add(pivot);
      pivots.push(pivot);
      discs.push(mat);
    }

  // the cone of the camera's view: narrow end up at the camera, as wide as the ring on the ground (it is light, so it casts no shadow)
  const coneMat = new MeshBasicMaterial({ color: "#cdf3ff", transparent: true, opacity: 0, depthWrite: false, side: DoubleSide });
  const cone = new Mesh(new CylinderGeometry(0.8, RING, 1, 40, 1, true), coneMat);
  cone.visible = false;
  g.add(cone);
  const clear = new Color("#cdf3ff");
  const lensClear = new Color("#7fe8ff");
  const red = new Color(RED);

  let spin = 0;
  g.userData.setFlight = ({ alt, power, alert, dt, t }: DronePose) => {
    const y = alt + (alt > 1 ? 0.5 * Math.sin(t * 2.4) : 0);
    rig.position.y = y;
    spin += dt * power * 70;
    pivots.forEach((p, i) => (p.rotation.y = spin * (i % 3 === 0 ? 1 : -1) + i));
    for (const m of discs) m.opacity = 0.08 + 0.22 * power;
    lensMat.color.copy(lensClear).lerp(red, alert);
    const up = Math.min(1, Math.max(0, (alt - 2) / 8));
    cone.visible = up > 0.01;
    const h = y + 0.9 * DRONE_SCALE;
    cone.scale.set(1, h, 1);
    cone.position.y = h / 2;
    coneMat.color.copy(clear).lerp(red, alert);
    coneMat.opacity = up * (0.13 + 0.09 * alert);
  };
  g.userData.setFlight({ alt: 0, power: 0, alert: 0, dt: 0, t: 0 });
  markMoving(g, rig, cone, ...pivots);
  return g;
}

// ---------------------------------------------------------------- the pad

/** One ArUco marker lying flat: a white card with a black square on it, and the white cells of its code (`code`: rows of 4). */
function marker(code: string[]): Group {
  const g = new Group();
  g.add(box(8.4, 0.3, 8.4, "#f4f4f4", 0, 0, 0));
  g.add(box(6.6, 0.3, 6.6, "#16161d", 0, 0.1, 0));
  code.forEach((row, j) => [...row].forEach((cell, i) => cell === "1" && g.add(box(1.15, 0.2, 1.15, "#f4f4f4", -1.73 + i * 1.15, 0.3, -1.73 + j * 1.15))));
  return g;
}

const CODES = [
  ["1010", "0110", "1001", "0100"],
  ["0110", "1001", "0010", "1101"],
  ["1100", "0011", "0110", "1000"],
  ["0101", "1110", "0001", "1010"],
];

/**
 * The landing pad of the flight test: an orange disc with an H, four ArUco markers round it, and the ring of dashes that marks what the
 * camera watches. The ring is white while the way is clear, and red while something is in it.
 */
export function padModel(world: UavWorld): Group {
  const g = new Group();
  g.add(cyl(11, 11, 0.4, "#c8402c", 0, 0, 0, 32)); // the rim...
  g.add(cyl(9.6, 9.6, 0.5, "#f26a45", 0, 0, 0, 32)); // ...and the disc
  const H = "#1f2a4a";
  g.add(box(1.8, 0.2, 9, H, -3, 0.5, 0));
  g.add(box(1.8, 0.2, 9, H, 3, 0.5, 0));
  g.add(box(4.2, 0.2, 1.8, H, 0, 0.5, 0));
  const markers = new Group();
  markers.rotation.y = -0.3; // laid out a little askew, as on the day
  [
    [-13, -11],
    [13, -11],
    [-13, 11],
    [13, 11],
  ].forEach(([x, z], i) => {
    const m = marker(CODES[i]);
    m.position.set(x, 0, z);
    markers.add(m);
  });
  g.add(markers);

  const WHITE = "#f4f4f4";
  const ringMat = new MeshBasicMaterial({ color: WHITE });
  const ring = new Group();
  const N = 40;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const dash = new Mesh(new BoxGeometry(2.8, 0.2, 1), ringMat);
    dash.position.set(Math.cos(a) * RING, 0.15, Math.sin(a) * RING);
    dash.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a));
    ring.add(dash);
  }
  g.add(ring);

  const white = new Color(WHITE);
  const red = new Color(RED);
  let amount = 0;
  let last = -1;
  g.userData.animate = ({ t }: AnimCtx) => {
    if (t <= 0) return; // reduced motion: clear
    const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, t - last));
    last = t;
    amount += ((world.alarm ? 1 : 0) - amount) * (1 - Math.exp(-dt * 12));
    const k = amount < 0.01 ? 0 : amount;
    ringMat.color.copy(white).lerp(red, k);
    const s = 1 + 0.025 * k * Math.sin(t * 12);
    ring.scale.set(s, 1, s);
  };
  markMoving(g, ring);
  return g;
}

// ---------------------------------------------------------------- what crosses

/** A pivot at (x, y, z) with a limb of length `len` hanging from it; `rotation.z` swings it forward (+x). */
function limb(parent: Group, x: number, y: number, z: number, len: number, w: number, color: string): Group {
  const pivot = new Group();
  pivot.position.set(x, y, z);
  pivot.add(box(w, len, w, color, 0, -len, 0));
  parent.add(pivot);
  return pivot;
}

/** A pedestrian, facing +x, with a backpack. */
export function walkerModel(): Group {
  const g = new Group();
  const size = new Group();
  size.scale.setScalar(1.2);
  g.add(size);
  const figure = new Group(); // everything but the placement, so that the stride's bob can lift it
  size.add(figure);
  const legL = limb(figure, 0, 4.6, -1.1, 4.6, 1.5, "#2a3a6a");
  const legR = limb(figure, 0, 4.6, 1.1, 4.6, 1.5, "#2a3a6a");
  figure.add(box(2.6, 5, 4.2, "#d8322c", 0, 4.6, 0));
  figure.add(box(1.8, 3.4, 3.2, "#f2c230", -2.1, 5.4, 0)); // the backpack
  figure.add(box(3, 3, 3, "#e8b890", 0, 9.6, 0));
  figure.add(box(3.3, 0.9, 3.3, "#3a2a1c", 0, 12.1, 0));
  for (const z of [-0.8, 0.8]) figure.add(box(0.4, 0.5, 0.5, "#16161d", 1.55, 10.9, z)); // eyes: they show which way it faces
  const armL = limb(figure, 0, 9.2, -2.6, 4, 1.1, "#d8322c");
  const armR = limb(figure, 0, 9.2, 2.6, 4, 1.1, "#d8322c");

  const det = detectionBox(g, 6, 6, 3.4);
  g.userData.setAlert = det.set;
  g.userData.pose = ({ phase }: WalkPose) => {
    const step = Math.sin(phase) * 0.6;
    legL.rotation.z = step;
    legR.rotation.z = -step;
    armL.rotation.z = -step * 1.3;
    armR.rotation.z = step * 1.3;
    figure.position.y = 0.05 + Math.abs(Math.sin(phase)) * 0.3;
  };
  g.userData.pose({ phase: 0, t: 0 });
  markMoving(g, figure, legL, legR, armL, armR, det.bbox);
  return g;
}

/** A wheel with its axle along z, and a lighter bar across the hub so that it can be seen to turn. */
function wheelGroup(r: number, w: number): Group {
  const g = new Group();
  const tire = mesh(new CylinderGeometry(r, r, w, 14), toon("#1a1a20"));
  tire.rotation.x = Math.PI / 2;
  g.add(tire);
  g.add(mesh(new BoxGeometry(r * 1.3, 0.4, w + 0.15), toon("#b8bcc4")));
  return g;
}

/** A cyclist, facing +x. */
export function cyclistModel(): Group {
  const JACKET = "#d8f23c";
  const FRAME = "#2f74e0";
  const g = new Group();
  const size = new Group();
  size.scale.setScalar(1.15);
  g.add(size);
  const wheelF = wheelGroup(2.7, 0.9);
  wheelF.position.set(4.4, 2.7, 0);
  const wheelR = wheelGroup(2.7, 0.9);
  wheelR.position.set(-4.4, 2.7, 0);
  size.add(wheelF, wheelR);
  size.add(box(7.2, 0.6, 0.6, FRAME, -0.4, 5.2, 0)); // the frame
  size.add(box(4, 0.5, 0.5, FRAME, -2.4, 2.5, 0));
  size.add(box(0.6, 3.2, 0.6, FRAME, -0.8, 2.5, 0));
  size.add(box(0.6, 3.6, 0.6, "#3d4048", 4.1, 2.5, 0)); // the fork
  size.add(box(0.6, 1.2, 0.6, "#3d4048", 3.7, 5.2, 0));
  size.add(box(0.6, 0.6, 3.6, "#16161d", 3.5, 6.3, 0)); // the handlebars
  size.add(box(2, 0.6, 1.2, "#16161d", -1.4, 5.8, 0)); // the saddle

  const upper = new Group(); // the rider's body, leaning into the wind
  upper.position.set(-1.2, 6, 0);
  upper.rotation.z = -0.75;
  upper.add(box(2.2, 4.6, 3.6, JACKET, 0, 0, 0));
  upper.add(box(2.8, 2.6, 2.8, "#e8b890", 0, 4.6, 0));
  upper.add(box(3.3, 1.5, 3.3, "#d8322c", 0, 6.8, 0)); // the helmet
  size.add(upper);
  for (const z of [-1.8, 1.8]) {
    const arm = new Group();
    arm.position.set(1.66, 9.07, z);
    arm.rotation.z = 0.57; // from the shoulder to the handlebars
    arm.add(box(1, 3.4, 1, JACKET, 0, -3.4, 0));
    size.add(arm);
  }
  const legs = [-1.1, 1.1].map((z) => limb(size, -1.2, 6, z, 5.2, 1.2, "#24262e"));

  const det = detectionBox(g, 9, 5.5, 4);
  g.userData.setAlert = det.set;
  g.userData.pose = ({ phase }: WalkPose) => {
    wheelF.rotation.z = -phase;
    wheelR.rotation.z = -phase;
    legs.forEach((leg, i) => (leg.rotation.z = Math.sin(phase * 0.9 + i * Math.PI) * 0.55 + 0.3));
  };
  g.userData.pose({ phase: 0, t: 0 });
  markMoving(g, wheelF, wheelR, ...legs, det.bbox);
  return g;
}

const CARS: Record<string, string> = { grey: "#b8bcc4", white: "#e9ecf2", blue: "#2f74e0", red: "#d8322c", taxi: "#f2c230" };

/**
 * A car facing +x. One that drives (`moving`) carries the detection box and turns its wheels (`userData.pose`, `userData.setAlert`); a
 * parked one is plain.
 */
export function carModel(key: string, moving: boolean): Group {
  const body = CARS[key] ?? CARS.grey;
  const g = new Group();
  const size = new Group();
  size.scale.setScalar(1.15);
  g.add(size);
  size.add(box(15, 2.6, 7, body, 0, 1, 0));
  size.add(box(7.4, 2.6, 6, body, -0.8, 3.6, 0));
  size.add(box(6.6, 1.5, 6.3, "#1b2a4a", -0.8, 3.9, 0)); // the glass at the sides
  size.add(box(0.3, 1.6, 5.4, "#1b2a4a", 3.0, 3.9, 0)); // the windscreen...
  size.add(box(0.3, 1.6, 5.4, "#1b2a4a", -4.6, 3.9, 0)); // ...and the rear window
  size.add(box(6.8, 0.4, 5.8, body, -0.8, 6.2, 0));
  for (const z of [-2.3, 2.3]) {
    size.add(box(0.3, 0.7, 1.2, "#fff6c8", 7.55, 1.9, z)); // the lights
    size.add(box(0.3, 0.7, 1.2, "#ff5a4a", -7.55, 1.9, z));
  }
  if (key === "taxi") size.add(box(2.2, 0.9, 1.6, "#f4f4f4", -0.8, 6.6, 0)); // the sign on the roof
  const wheels: Group[] = [];
  for (const x of [-4.6, 4.6])
    for (const z of [-3.3, 3.3]) {
      const w = wheelGroup(1.7, 1.2);
      w.position.set(x, 1.7, z);
      size.add(w);
      wheels.push(w);
    }
  if (moving) {
    const det = detectionBox(g, 11, 6.5, 4.4);
    g.userData.setAlert = det.set;
    g.userData.pose = ({ phase }: WalkPose) => {
      for (const w of wheels) w.rotation.z = -phase;
    };
    markMoving(g, ...wheels, det.bbox);
  }
  return g;
}

// ---------------------------------------------------------------- the city

/**
 * A low city building `w` wide and `d` deep with a flat roof, its front (+z) to the camera. `w`: brick flats; `e`: an office with a shop
 * under it. Tall enough to hide whatever is inside.
 */
export function buildingModel(key: string, w: number, d: number): Group {
  const brick = key === "w";
  const h = brick ? 22 : 28;
  const g = new Group();
  g.add(box(w, h, d, brick ? "#a85a43" : "#6f7f94", 0, 0, 0));
  g.add(box(w + 1.6, 1.4, d + 1.6, brick ? "#4a3a34" : "#3a4250", 0, h, 0)); // the roof's edge
  g.add(box(w + 0.6, 1.6, d + 0.6, "#c8cad2", 0, 0, 0)); // the footing
  const front = d / 2 + 0.2;
  const rows = brick ? [11] : [11, 18];
  rows.forEach((y, row) => {
    for (let i = 0; i < 3; i++) g.add(box(5, 4, 0.4, (i + row) % 3 === 0 ? "#f3d98a" : "#27344d", -w / 3.2 + i * (w / 3.2), y, front));
  });
  if (brick) {
    g.add(box(6, 9, 0.6, "#3b2a1e", -6, 0, front)); // the door
    g.add(box(8, 5, 0.5, "#27344d", 7, 2.6, front));
    g.add(box(8, 3, 6, "#9aa0ab", -4, h + 1.4, -8)); // air conditioning on the roof
    g.add(box(5, 2.4, 5, "#9aa0ab", 6, h + 1.4, 6));
  } else {
    g.add(box(w - 10, 6, 0.5, "#9fd4e8", 0, 1.6, front)); // the shop window...
    for (let i = 0; i < 6; i++) g.add(box((w - 6) / 6, 0.7, 3.2, i % 2 ? "#f4f4f4" : "#2fa84f", -(w - 6) / 2 + ((w - 6) / 6) * (i + 0.5), 8.4, front + 1.4)); // ...and awning
    g.add(cyl(4, 4, 6, "#7a5a3a", 5, h + 1.4, -9, 12)); // a water tank
    g.add(box(7, 2.6, 6, "#9aa0ab", -5, h + 1.4, 8));
  }
  return g;
}

/** A square planter with a small street tree. */
export function planterModel(): Group {
  const g = new Group();
  g.add(box(11, 2.6, 11, "#9aa0ab", 0, 0, 0));
  g.add(box(9, 0.4, 9, "#5a4030", 0, 2.6, 0));
  g.add(cyl(0.9, 1.2, 7, "#6a4a2c", 0, 2.6, 0, 8));
  g.add(mesh(new SphereGeometry(5.2, 10, 8), toon("#3a7d3a"), 0, 12.6, 0));
  g.add(mesh(new SphereGeometry(3.6, 10, 8), toon("#5ab455"), -1.6, 15.6, 1.4));
  return g;
}

/** A street lamp with its arm over the street (+z). */
export function lampModel(): Group {
  const g = new Group();
  g.add(cyl(1.3, 1.5, 1.4, "#2a2d36", 0, 0, 0, 8));
  g.add(cyl(0.5, 0.7, 19, "#2a2d36", 0, 0, 0, 8));
  g.add(box(0.7, 0.7, 4.6, "#2a2d36", 0, 19, 2.3));
  g.add(box(1.8, 0.7, 3, "#f0ecd0", 0, 18.3, 4.2));
  return g;
}

/** A short post that keeps cars off the pavement. */
export function bollardModel(): Group {
  const g = new Group();
  g.add(cyl(0.9, 1, 4, "#2a2d36", 0, 0, 0, 8));
  g.add(cyl(1, 1, 0.8, "#f2c230", 0, 3, 0, 8));
  return g;
}

/** A fire hydrant. */
export function hydrantModel(): Group {
  const g = new Group();
  g.add(cyl(1.5, 1.8, 4, "#d8322c", 0, 0, 0, 10));
  g.add(cyl(0.6, 1.6, 1.4, "#d8322c", 0, 4, 0, 10));
  g.add(box(4.6, 1.2, 1.2, "#b8bcc4", 0, 2.2, 0));
  return g;
}

/** Builds the model for a UAV landing area prop id, or null when the id is not one of ours. */
export function uavModel(id: string, w: number, d: number, prop: Prop): Group | null {
  if (!id.startsWith("uav-")) return null;
  const key = id.slice(4);
  if (key.startsWith("building-")) return buildingModel(key.slice(9), w, d);
  if (key.startsWith("parked-")) return carModel(key.slice(7), false);
  switch (key) {
    case "drone":
      return droneModel();
    case "pad":
      if (prop.uav?.kind !== "pad") throw new Error("The landing pad needs its world");
      return padModel(prop.uav.world);
    case "ped":
      return walkerModel();
    case "cyclist":
      return cyclistModel();
    case "car":
      return carModel("grey", true);
    case "bystander":
      return walkerModel();
    case "planter":
      return planterModel();
    case "lamp":
      return lampModel();
    case "bollard":
      return bollardModel();
    case "hydrant":
      return hydrantModel();
  }
  throw new Error(`Unknown UAV model: ${id}`);
}
