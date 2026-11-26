import { AdditiveBlending, BoxGeometry, Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, Vector3 } from "three";
import { markMoving } from "./bake";
import { box, cyl, mesh, toon } from "./models";
import { RING, alertActive } from "./uavflight";
import type { DronePose, RidePose, WalkPose } from "./uavflight";
import type { AnimCtx } from "./models";

// Models for the urban landing area (see uav.ts and uavflight.ts): the delivery drone and its parcel, the pad with its keep-out
// ring, the people, the cyclist and the cars of the street, and the buildings and street furniture round them. Same conventions as
// models.ts: 1 unit = 1 world px, origin at the footprint centre on the ground, +x = front. Anything that moves is moved by
// uavflight.ts and animates itself through `userData` (`setFlight`, `pose`, `setAlert`, `setCarry`).

const RED = "#ff3b30";
const LIME = "#3dff8a";
const DARK = "#2c2f38";
const UP = new Vector3(0, 1, 0);

const smooth = (k: number) => {
  const c = Math.min(1, Math.max(0, k));
  return c * c * (3 - 2 * c);
};

const redMat = new MeshBasicMaterial({ color: RED });

/**
 * The detection box: red corner brackets round a footprint of half sizes (`hx`, `hz`), flat on the ground, the way the drone's camera
 * (looking straight down) draws it. They swell in when the drone flags the mover and shrink away when it is clear.
 */
function detectionBox(parent: Group, hx: number, hz: number, arm = 3.4) {
  const bbox = new Group();
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const cx = sx * hx;
      const cz = sz * hz;
      bbox.add(new Mesh(new BoxGeometry(arm, 0.4, 0.9), redMat).translateX(cx - (sx * arm) / 2 + sx * 0.45).translateZ(cz).translateY(0.3));
      bbox.add(new Mesh(new BoxGeometry(0.9, 0.4, arm), redMat).translateX(cx).translateZ(cz - (sz * arm) / 2 + sz * 0.45).translateY(0.3));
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

/** A wheel with its axle along z, and a lighter bar across the hub so that it can be seen to turn. */
function wheelGroup(r: number, w: number): Group {
  const g = new Group();
  const tire = mesh(new CylinderGeometry(r, r, w, 14), toon("#1a1a20"));
  tire.rotation.x = Math.PI / 2;
  g.add(tire);
  g.add(mesh(new BoxGeometry(r * 1.3, 0.4, w + 0.15), toon("#b8bcc4")));
  return g;
}

// ---------------------------------------------------------------- the drone and its parcel

/**
 * The delivery drone: white with orange trim, four rotors, long legs for a parcel to hang between, and a camera under its nose that
 * looks down at the pad. When it flags something the lens turns red and a thin red beam runs down to it. See `attachUav`.
 */
export function droneModel(): Group {
  const BODY = "#f1f3f7";
  const ORANGE = "#ff7a1a";
  const BLUE = "#2f74e0";
  const g = new Group();
  const rig = new Group(); // everything that flies, lifted as one
  g.add(rig);

  // landing gear: two skids on four legs, tall enough for the parcel to hang between them
  for (const z of [-4.2, 4.2]) {
    rig.add(box(10, 0.6, 0.8, DARK, 0, 0, z));
    for (const x of [-3.4, 3.4]) rig.add(box(0.7, 3.7, 0.7, DARK, x, 0.6, z));
  }
  rig.add(box(8, 2.6, 5.8, BODY, 0, 4.3, 0));
  rig.add(box(5, 0.5, 5, ORANGE, 0, 6.9, 0));
  for (const z of [-2.6, 2.6]) rig.add(box(5.4, 0.5, 0.5, "#3d4048", 0, 3.9, z)); // the rails the parcel rests on
  rig.add(box(1.8, 1.6, 2.6, "#16161d", 4.4, 4.6, 0)); // the camera
  const lensMat = new MeshBasicMaterial({ color: "#7fe8ff" });
  const lens = new Mesh(new BoxGeometry(0.5, 0.9, 1.0), lensMat);
  lens.position.set(5.4, 4.9, 0);
  rig.add(lens);
  rig.add(box(0.8, 0.7, 0.8, LIME, 3.4, 7.4, 0)); // front light
  rig.add(box(0.8, 0.7, 0.8, RED, -3.4, 7.4, 0)); // rear light
  // the arms and the rotors at their ends
  for (const rot of [Math.PI / 4, -Math.PI / 4]) {
    const arm = box(17, 0.7, 1, "#3d4048", 0, 5.9, 0);
    arm.rotation.y = rot;
    rig.add(arm);
  }
  const pivots: Group[] = [];
  const discs: MeshBasicMaterial[] = [];
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      rig.add(box(1.8, 1.4, 1.8, "#1b1b22", sx * 6, 5.9, sz * 6));
      const pivot = new Group();
      pivot.position.set(sx * 6, 7.5, sz * 6);
      pivot.add(box(8, 0.2, 0.8, "#1b1b22", 0, 0, 0));
      for (const end of [-1, 1]) pivot.add(box(1.8, 0.25, 1.2, BLUE, end * 3.1, 0, 0));
      const mat = new MeshBasicMaterial({ color: "#16161d", transparent: true, opacity: 0.1, depthWrite: false });
      pivot.add(new Mesh(new CylinderGeometry(4, 4, 0.1, 14), mat));
      rig.add(pivot);
      pivots.push(pivot);
      discs.push(mat);
    }

  // the red beam: from the camera to whatever it has flagged (light, so no shadows)
  const beamMat = new MeshBasicMaterial({ color: RED, transparent: true, opacity: 0, depthWrite: false, side: DoubleSide, blending: AdditiveBlending });
  const beam = new Mesh(new CylinderGeometry(0.35, 1.7, 1, 12, 1, true), beamMat); // narrow end up, at the camera
  beam.visible = false;
  g.add(beam);
  const lensOff = new Color("#7fe8ff");
  const lensOn = new Color(RED);
  const camera = new Vector3(5.4, 0, 0);
  const target = new Vector3();
  const along = new Vector3();

  let spin = 0;
  g.userData.setFlight = ({ alt, power, alert, aim, dt, t }: DronePose) => {
    rig.position.y = alt + (alt > 1 ? 0.5 * Math.sin(t * 2.4) : 0);
    spin += dt * power * 70;
    pivots.forEach((p, i) => (p.rotation.y = spin * (i % 3 === 0 ? 1 : -1) + i));
    for (const m of discs) m.opacity = 0.08 + 0.22 * power;
    lensMat.color.copy(lensOff).lerp(lensOn, alert);
    beam.visible = alert > 0.02;
    if (beam.visible) {
      camera.y = rig.position.y + 4.9;
      target.set(aim.dx, 0.4, aim.dz);
      along.subVectors(camera, target);
      const len = along.length();
      beam.position.copy(target).addScaledVector(along, 0.5);
      beam.scale.set(1, len, 1);
      beam.quaternion.setFromUnitVectors(UP, along.divideScalar(len));
      beamMat.opacity = 0.32 * alert * (0.8 + 0.2 * Math.sin(t * 38));
    }
  };
  g.userData.setFlight({ alt: 0, power: 0, alert: 0, aim: { dx: 0, dz: 0 }, dt: 0, t: 0 });
  markMoving(g, rig, beam, ...pivots);
  return g;
}

/** The parcel: a small cardboard box with tape and a label. `userData.setCarry` lifts it off the ground (it hangs between the drone's legs). */
export function parcelModel(): Group {
  const g = new Group();
  const item = new Group();
  g.add(item);
  item.add(box(4.6, 3.8, 4.4, "#b98a56", 0, 0, 0));
  item.add(box(1, 0.25, 4.5, "#e6cf9e", 0, 3.7, 0)); // the tape
  item.add(box(1.8, 1.3, 0.2, "#f4f4f4", 0.9, 1.2, 2.25)); // the label
  g.userData.setCarry = (y: number) => {
    item.position.y = y;
  };
  markMoving(g, item);
  return g;
}

// ---------------------------------------------------------------- the pad

/**
 * The landing pad: an H, four beacons at its corners, and the keep-out ring of dashes round it. The ring and the beacons are white
 * and green while the way is clear, and red (and flashing) while the drone has flagged something in it. The pad itself is painted
 * on the ground (see uav.ts).
 */
export function padModel(): Group {
  const g = new Group();
  const WHITE = "#f4f4f4";
  g.add(box(1.6, 0.2, 9, WHITE, -2.8, 0.05, 0));
  g.add(box(1.6, 0.2, 9, WHITE, 2.8, 0.05, 0));
  g.add(box(4, 0.2, 1.6, WHITE, 0, 0.05, 0));

  const ringMat = new MeshBasicMaterial({ color: WHITE });
  const ring = new Group();
  const N = 36;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const dash = new Mesh(new BoxGeometry(2.7, 0.2, 0.9), ringMat);
    dash.position.set(Math.cos(a) * RING, 0.15, Math.sin(a) * RING);
    dash.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a));
    ring.add(dash);
  }
  g.add(ring);

  const beaconMat = new MeshBasicMaterial({ color: LIME });
  const beacons: Mesh[] = [];
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const b = new Mesh(new CylinderGeometry(0.9, 0.9, 0.7, 8), beaconMat);
      b.position.set(sx * 10, 0.4, sz * 10);
      g.add(b);
      beacons.push(b);
    }

  const white = new Color(WHITE);
  const red = new Color(RED);
  const lime = new Color(LIME);
  let amount = 0;
  let last = -1;
  g.userData.animate = ({ t }: AnimCtx) => {
    if (t <= 0) return; // reduced motion: clear
    const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, t - last));
    last = t;
    amount += ((alertActive(t) ? 1 : 0) - amount) * (1 - Math.exp(-dt * 12));
    const k = amount < 0.01 ? 0 : amount;
    ringMat.color.copy(white).lerp(red, k);
    beaconMat.color.copy(lime).lerp(red, k);
    const s = 1 + 0.025 * k * Math.sin(t * 12);
    ring.scale.set(s, 1, s);
    for (const b of beacons) b.visible = k < 0.5 || Math.sin(t * 14) > -0.2;
  };
  markMoving(g, ring, ...beacons);
  return g;
}

// ---------------------------------------------------------------- the people

const PEDS: Record<string, { shirt: string; pants: string; skin: string; hair: string }> = {
  a: { shirt: "#d8322c", pants: "#2a3a6a", skin: "#e8b890", hair: "#3a2a1c" },
  b: { shirt: "#2f74e0", pants: "#3a3a44", skin: "#c98f68", hair: "#16161d" },
  c: { shirt: "#8a4fd0", pants: "#24262e", skin: "#8d5a3b", hair: "#16161d" },
  d: { shirt: "#e8a317", pants: "#2a3a6a", skin: "#f0c8a0", hair: "#7a4a22" },
  recipient: { shirt: "#2fa84f", pants: "#2a2d36", skin: "#e8b890", hair: "#5a3a22" },
};

/**
 * A person walking, facing +x. `userData.pose` sets the stride, how far they have bent over (to pick up the parcel) and how far both
 * hands hold it. `userData.setAlert` shows or hides the detection box.
 */
export function pedModel(key: string): Group {
  const c = PEDS[key] ?? PEDS.a;
  const g = new Group();
  const figure = new Group(); // everything but the placement, so that the stride's bob can lift it
  g.add(figure);
  const limb = (parent: Group, z: number, y: number, len: number, color: string, w: number) => {
    const pivot = new Group(); // rotation.z swings it forward (+x)
    pivot.position.set(0, y, z);
    pivot.add(box(w, len, w, color, 0, -len, 0));
    parent.add(pivot);
    return pivot;
  };
  const legL = limb(figure, -1.1, 4.6, 4.6, c.pants, 1.5);
  const legR = limb(figure, 1.1, 4.6, 4.6, c.pants, 1.5);
  const upper = new Group(); // hips up: it bends forward to pick the parcel up
  upper.position.set(0, 4.6, 0);
  figure.add(upper);
  upper.add(box(2.6, 5, 4.2, c.shirt, 0, 0, 0));
  upper.add(box(3, 3, 3, c.skin, 0, 5, 0));
  upper.add(box(3.3, 0.9, 3.3, c.hair, 0, 7.5, 0));
  for (const z of [-0.8, 0.8]) upper.add(box(0.4, 0.5, 0.5, "#16161d", 1.55, 6.3, z)); // eyes: they show which way it faces
  const armL = limb(upper, -2.6, 4.6, 4, c.shirt, 1.1);
  const armR = limb(upper, 2.6, 4.6, 4, c.shirt, 1.1);
  const held = new Group(); // the parcel in both hands
  held.position.set(3.6, 0.6, 0);
  held.add(box(4.6, 3.8, 4.4, "#b98a56", 0, 0, 0));
  held.add(box(1, 0.25, 4.5, "#e6cf9e", 0, 3.7, 0));
  held.visible = false;
  upper.add(held);

  const det = detectionBox(g, 4.6, 4.6, 2.6);
  g.userData.setAlert = det.set;
  g.userData.pose = ({ phase, swing, bend, carry }: WalkPose) => {
    const step = Math.sin(phase) * 0.6 * swing;
    legL.rotation.z = step + bend * 0.25;
    legR.rotation.z = -step + bend * 0.25;
    figure.position.y = 0.05 + Math.abs(Math.sin(phase)) * 0.25 * swing;
    upper.rotation.z = -bend * 0.95;
    armL.rotation.z = -step * 1.3 * (1 - carry) + carry * 1.35 + bend * 1.0;
    armR.rotation.z = step * 1.3 * (1 - carry) + carry * 1.35 + bend * 1.0;
    held.visible = carry > 0.3;
  };
  g.userData.pose({ phase: 0, swing: 0, bend: 0, carry: 0, t: 0 });
  markMoving(g, figure, legL, legR, upper, armL, armR, held, det.bbox);
  return g;
}

// ---------------------------------------------------------------- the cyclist

/** A cyclist in a yellow jacket and a blue helmet, facing +x. `userData.pose` turns the wheels and the pedalling legs. */
export function cyclistModel(): Group {
  const FRAME = "#2f74e0";
  const g = new Group();
  const wheelF = wheelGroup(2.7, 0.9);
  wheelF.position.set(4.4, 2.7, 0);
  const wheelR = wheelGroup(2.7, 0.9);
  wheelR.position.set(-4.4, 2.7, 0);
  g.add(wheelF, wheelR);
  g.add(box(7.2, 0.6, 0.6, FRAME, -0.4, 5.2, 0)); // the frame
  g.add(box(4, 0.5, 0.5, FRAME, -2.4, 2.5, 0));
  g.add(box(0.6, 3.2, 0.6, FRAME, -0.8, 2.5, 0));
  g.add(box(0.6, 3.6, 0.6, "#3d4048", 4.1, 2.5, 0)); // the fork
  g.add(box(0.6, 1.2, 0.6, "#3d4048", 3.7, 5.2, 0));
  g.add(box(0.6, 0.6, 3.6, "#16161d", 3.5, 6.3, 0)); // the handlebars
  g.add(box(2, 0.6, 1.2, "#16161d", -1.4, 5.8, 0)); // the saddle

  const upper = new Group(); // the rider's body, leaning into the wind
  upper.position.set(-1.2, 6, 0);
  upper.rotation.z = -0.75;
  upper.add(box(2.2, 4.6, 3.6, "#d8f23c", 0, 0, 0));
  upper.add(box(2.8, 2.6, 2.8, "#e8b890", 0, 4.6, 0));
  upper.add(box(3.3, 1.5, 3.3, "#2f74e0", 0, 6.8, 0));
  g.add(upper);
  for (const z of [-1.8, 1.8]) {
    const arm = new Group();
    arm.position.set(1.66, 9.07, z);
    arm.rotation.z = 0.57; // from the shoulder to the handlebars
    arm.add(box(1, 3.4, 1, "#d8f23c", 0, -3.4, 0));
    g.add(arm);
  }
  const legs = [-1.1, 1.1].map((z) => {
    const pivot = new Group();
    pivot.position.set(-1.2, 6, z);
    pivot.add(box(1.2, 5.2, 1.2, "#24262e", 0, -5.2, 0));
    g.add(pivot);
    return pivot;
  });

  const det = detectionBox(g, 7.4, 4.4, 3);
  g.userData.setAlert = det.set;
  g.userData.pose = ({ phase }: RidePose) => {
    wheelF.rotation.z = -phase;
    wheelR.rotation.z = -phase;
    legs.forEach((leg, i) => (leg.rotation.z = Math.sin(phase * 0.9 + i * Math.PI) * 0.55 + 0.3));
  };
  g.userData.pose({ phase: 0, t: 0 });
  markMoving(g, wheelF, wheelR, ...legs, det.bbox);
  return g;
}

// ---------------------------------------------------------------- the cars

const CARS: Record<string, { body: string; roof?: string }> = {
  taxi: { body: "#f2c230", roof: "#f6d02a" },
  blue: { body: "#2f74e0" },
  red: { body: "#d8322c" },
  white: { body: "#e9ecf2" },
};

/**
 * A small car facing +x. With `alertable` it carries the detection box and turns its wheels when it is told (`userData.pose`,
 * `userData.setAlert`); a parked one is plain and can be joined with the rest of the street.
 */
export function carModel(key: string, alertable = true): Group {
  const c = CARS[key] ?? CARS.blue;
  const g = new Group();
  g.add(box(15, 2.6, 7, c.body, 0, 1, 0));
  g.add(box(7.4, 2.6, 6, c.body, -0.8, 3.6, 0));
  g.add(box(6.6, 1.5, 6.3, "#1b2a4a", -0.8, 3.9, 0)); // the glass: it shows at the sides
  g.add(box(0.3, 1.6, 5.4, "#1b2a4a", 3.0, 3.9, 0)); // the windscreen...
  g.add(box(0.3, 1.6, 5.4, "#1b2a4a", -4.6, 3.9, 0)); // ...and the rear window
  g.add(box(6.8, 0.4, 5.8, c.roof ?? c.body, -0.8, 6.2, 0));
  g.add(box(15.1, 0.5, 7.1, "#16161d", 0, 2.2, 0)); // a dark band along the sills
  for (const z of [-2.3, 2.3]) {
    g.add(box(0.3, 0.7, 1.2, "#fff6c8", 7.55, 1.9, z)); // the lights
    g.add(box(0.3, 0.7, 1.2, "#ff5a4a", -7.55, 1.9, z));
  }
  if (key === "taxi") g.add(box(2.2, 0.9, 1.6, "#f4f4f4", -0.8, 6.6, 0)); // the sign on the roof
  const wheels: Group[] = [];
  for (const x of [-4.6, 4.6])
    for (const z of [-3.3, 3.3]) {
      const w = wheelGroup(1.7, 1.2);
      w.position.set(x, 1.7, z);
      g.add(w);
      wheels.push(w);
    }
  if (alertable) {
    const det = detectionBox(g, 9.6, 5.6, 3.8);
    g.userData.setAlert = det.set;
    g.userData.pose = ({ phase }: RidePose) => {
      for (const w of wheels) w.rotation.z = -phase;
    };
    markMoving(g, ...wheels, det.bbox);
  }
  return g;
}

// ---------------------------------------------------------------- the buildings and the street

const BUILDINGS: Record<string, { color: string; roof: string; trim: string; h: number }> = {
  a: { color: "#a85a43", roof: "#4a3a34", trim: "#d8c8b0", h: 24 }, // brick, with the front door the parcel is taken in at
  b: { color: "#6f7f94", roof: "#3a4250", trim: "#c4ccd8", h: 32 }, // an office, the tallest
  c: { color: "#cdb98e", roof: "#6a5a44", trim: "#f0e6cc", h: 20 }, // a shop with a striped awning
};

/** A block of the street, `w` wide and `d` deep, its front (+z, the south) to the street. */
export function buildingModel(key: string, w: number, d: number): Group {
  const c = BUILDINGS[key] ?? BUILDINGS.a;
  const g = new Group();
  g.add(box(w, c.h, d, c.color, 0, 0, 0));
  g.add(box(w + 1.6, 1.4, d + 1.6, c.roof, 0, c.h, 0));
  g.add(box(w + 0.6, 1.6, d + 0.6, c.trim, 0, 0, 0));

  // windows in rows, a few of them lit
  const cols = Math.max(2, Math.floor((w - 6) / 8));
  const step = (w - 6) / cols;
  const y0 = key === "c" ? 12 : key === "b" ? 9 : 11;
  for (let row = 0; y0 + row * 7 + 3.6 <= c.h - 2; row++)
    for (let i = 0; i < cols; i++) {
      const lit = (i * 7 + row * 13 + key.charCodeAt(0)) % 5 === 0;
      g.add(box(4.4, 3.6, 0.4, lit ? "#f3d98a" : "#27344d", -w / 2 + 3 + step * (i + 0.5), y0 + row * 7, d / 2 + 0.2));
    }

  if (key === "a") {
    g.add(box(6, 9, 0.6, "#3b2a1e", 0, 0, d / 2 + 0.2)); // the door
    g.add(box(9, 0.7, 3.4, "#d8322c", 0, 9.4, d / 2 + 1.5)); // its awning
    g.add(box(8, 0.6, 3, c.trim, 0, 0, d / 2 + 1.7)); // and step
    g.add(box(5, 3, 4, "#9aa0ab", w / 4, c.h + 1.4, 0)); // an air conditioner on the roof
  } else if (key === "b") {
    g.add(box(w - 10, 6, 0.5, "#8fc9dc", 0, 1.6, d / 2 + 0.2)); // the lobby glass
    g.add(cyl(3, 3, 5, "#7a5a3a", w / 4, c.h + 1.4, 0, 12)); // a water tank
  } else {
    g.add(box(w - 12, 6, 0.5, "#9fd4e8", 0, 1.6, d / 2 + 0.2)); // the shop window
    const n = 6;
    for (let i = 0; i < n; i++) g.add(box((w - 10) / n, 0.7, 3.2, i % 2 ? "#f4f4f4" : "#d8322c", -(w - 10) / 2 + ((w - 10) / n) * (i + 0.5), 8.5, d / 2 + 1.6));
  }
  return g;
}

/** A street lamp with its arm over the road (+z). */
export function lampModel(): Group {
  const g = new Group();
  g.add(cyl(1.3, 1.5, 1.4, "#2a2d36", 0, 0, 0, 8));
  g.add(cyl(0.5, 0.7, 19, "#2a2d36", 0, 0, 0, 8));
  g.add(box(0.7, 0.7, 4.6, "#2a2d36", 0, 19, 2.3));
  g.add(box(1.8, 0.7, 3, "#f0ecd0", 0, 18.3, 4.2));
  return g;
}

/** A tree: a trunk and three blocks of leaves. */
export function treeModel(): Group {
  const g = new Group();
  g.add(cyl(1.1, 1.5, 7, "#6a4a2c", 0, 0, 0, 8));
  g.add(box(9, 5, 9, "#3a7d3a", 0, 6, 0));
  g.add(box(7, 4, 7, "#4a9a48", 0, 10.5, 0));
  g.add(box(4.6, 3, 4.6, "#5ab455", 0, 14, 0));
  return g;
}

/** A bench, its back to the north (-z), for sitting facing the street. */
export function benchModel(): Group {
  const g = new Group();
  g.add(box(10, 0.8, 3.2, "#7a5a38", 0, 2.2, 0));
  g.add(box(10, 3, 0.7, "#7a5a38", 0, 3, -1.4));
  for (const x of [-4, 4]) g.add(box(0.8, 2.2, 2.8, "#2a2d36", x, 0, 0));
  return g;
}

/** A traffic signal on a pole at the crossing, facing the street (+z). */
export function signalModel(): Group {
  const g = new Group();
  g.add(cyl(0.5, 0.6, 13, "#2a2d36", 0, 0, 0, 8));
  g.add(box(2.4, 6, 2.4, "#1b1b22", 0, 12, 0));
  g.add(box(1.2, 1.2, 0.4, RED, 0, 16, 1.3));
  g.add(box(1.2, 1.2, 0.4, "#6a5a1c", 0, 14.6, 1.3));
  g.add(box(1.2, 1.2, 0.4, "#1c4a2c", 0, 13.2, 1.3));
  return g;
}

/** Builds the model for an urban landing area prop id, or null when the id is not one of ours. */
export function uavModel(id: string, w: number, d: number): Group | null {
  if (!id.startsWith("uav-")) return null;
  const key = id.slice(4);
  if (key.startsWith("building-")) return buildingModel(key.slice(9), w, d);
  if (key.startsWith("ped-")) return pedModel(key.slice(4));
  if (key.startsWith("car-")) return carModel(key.slice(4));
  if (key.startsWith("parked-")) return carModel(key.slice(7), false);
  switch (key) {
    case "drone":
      return droneModel();
    case "parcel":
      return parcelModel();
    case "pad":
      return padModel();
    case "recipient":
      return pedModel("recipient");
    case "cyclist":
      return cyclistModel();
    case "lamp":
      return lampModel();
    case "tree":
      return treeModel();
    case "bench":
      return benchModel();
    case "signal":
      return signalModel();
  }
  throw new Error(`Unknown urban landing model: ${id}`);
}
