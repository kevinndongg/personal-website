import { BoxGeometry, Color, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, Shape, SphereGeometry } from "three";
import { markMoving } from "./bake";
import { box, cyl, mesh, toon } from "./models";
import type { AnimCtx } from "./models";
import type { Prop } from "./scenes";
import type { DronePose, WalkPose } from "./uavflight";
import { RING } from "./uavworld";
import type { UavWorld } from "./uavworld";

// Models for the UAV landing area (see uav.ts and uavflight.ts): the drone with the cone of what its camera sees, the pad with its
// keep-out ring, who crosses it (a person, a cyclist, a dog), and the little park round them. Same conventions as models.ts: 1 unit = 1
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

/**
 * The landing pad: an H, four beacons at its corners, and the ring of dashes round it that marks what the camera watches. The ring and
 * the beacons are white and green while the way is clear, and red (and flashing) while something is in it. The pad itself is painted on
 * the ground (see uav.ts).
 */
export function padModel(world: UavWorld): Group {
  const g = new Group();
  const WHITE = "#f4f4f4";
  g.add(box(1.6, 0.2, 10, WHITE, -3, 0.05, 0));
  g.add(box(1.6, 0.2, 10, WHITE, 3, 0.05, 0));
  g.add(box(4.4, 0.2, 1.6, WHITE, 0, 0.05, 0));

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

  const beaconMat = new MeshBasicMaterial({ color: LIME });
  const beacons: Mesh[] = [];
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const b = new Mesh(new CylinderGeometry(1, 1, 0.8, 8), beaconMat);
      b.position.set(sx * 11, 0.45, sz * 11);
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
    amount += ((world.alarm ? 1 : 0) - amount) * (1 - Math.exp(-dt * 12));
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

// ---------------------------------------------------------------- who crosses

/** A pivot at (x, y, z) with a limb of length `len` hanging from it; `rotation.z` swings it forward (+x). */
function limb(parent: Group, x: number, y: number, z: number, len: number, w: number, color: string): Group {
  const pivot = new Group();
  pivot.position.set(x, y, z);
  pivot.add(box(w, len, w, color, 0, -len, 0));
  parent.add(pivot);
  return pivot;
}

/** Somebody out for a walk, facing +x, with a backpack. */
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

/** A dog off its lead, trotting, facing +x. */
export function dogModel(): Group {
  const FUR = "#c98a45";
  const DARKFUR = "#7a4a22";
  const g = new Group();
  const size = new Group();
  size.scale.setScalar(1.3);
  g.add(size);
  const figure = new Group();
  size.add(figure);
  figure.add(box(6, 3, 3, FUR, 0, 2.6, 0));
  figure.add(box(3, 2.8, 2.8, FUR, 3.6, 4.6, 0)); // the head
  figure.add(box(1.6, 1.4, 1.8, "#e8c89a", 5.7, 4.6, 0)); // the muzzle
  figure.add(box(0.5, 0.6, 0.8, "#16161d", 6.5, 5.2, 0)); // the nose
  for (const z of [-1.5, 1.5]) figure.add(box(1, 2, 0.7, DARKFUR, 3.2, 5.6, z)); // ears
  figure.add(box(0.9, 0.6, 3.1, RED, 2.5, 4.4, 0)); // the collar
  const tail = new Group();
  tail.position.set(-3, 5, 0);
  tail.add(box(0.8, 3, 0.8, DARKFUR, 0, 0, 0));
  tail.rotation.z = 0.7;
  figure.add(tail);
  const legs = [
    [2.2, -1],
    [2.2, 1],
    [-2.2, -1],
    [-2.2, 1],
  ].map(([x, z]) => limb(figure, x, 2.8, z, 2.8, 1, DARKFUR));

  const det = detectionBox(g, 8, 5, 3.6);
  g.userData.setAlert = det.set;
  g.userData.pose = ({ phase, t }: WalkPose) => {
    legs.forEach((leg, i) => (leg.rotation.z = Math.sin(phase + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.6));
    figure.position.y = 0.05 + Math.abs(Math.sin(phase)) * 0.7; // it bounds along
    tail.rotation.x = Math.sin(t * 14) * 0.6;
  };
  g.userData.pose({ phase: 0, t: 0 });
  markMoving(g, figure, tail, ...legs, det.bbox);
  return g;
}

// ---------------------------------------------------------------- the park

/** A pitched roof: a triangular prism, `w` along x, `d` along z, `h` high, its base at `y`. */
function roof(w: number, h: number, d: number, color: string, y: number): Mesh {
  const gable = new Shape();
  gable.moveTo(-d / 2, 0);
  gable.lineTo(d / 2, 0);
  gable.lineTo(0, h);
  gable.closePath();
  const geo = new ExtrudeGeometry(gable, { depth: w, bevelEnabled: false });
  geo.translate(0, 0, -w / 2);
  geo.rotateY(Math.PI / 2); // the ridge runs along x, so that a slope faces the camera
  return mesh(geo, toon(color), 0, y, 0);
}

const COTTAGES: Record<string, { wall: string; roof: string; door: string }> = {
  w: { wall: "#f0e2c4", roof: "#b8483a", door: "#3f6a8a" },
  e: { wall: "#cfe0e8", roof: "#4a6a8a", door: "#a85a43" },
};

/** A cottage `w` wide and `d` deep, with a pitched roof, a chimney, and a door and windows on its front (+z, to the camera). */
export function cottageModel(key: string, w: number, d: number): Group {
  const c = COTTAGES[key] ?? COTTAGES.w;
  const g = new Group();
  const H = 19; // tall enough to hide whoever is inside
  g.add(box(w, H, d, c.wall, 0, 0, 0));
  g.add(box(w + 0.6, 2, d + 0.6, "#8f929c", 0, 0, 0)); // the footing
  g.add(roof(w + 3, 11, d + 4, c.roof, H));
  g.add(box(3, 9, 3, "#9a5a48", w / 4, H + 3, -d / 6)); // the chimney
  g.add(box(3.8, 1, 3.8, "#5a3a34", w / 4, H + 12, -d / 6));
  const front = d / 2 + 0.2;
  g.add(box(6, 10, 0.6, c.door, 0, 0, front));
  for (const x of [-w / 3.2, w / 3.2]) {
    g.add(box(5, 5, 0.5, "#f4f4f4", x, 7, front));
    g.add(box(4, 4, 0.6, "#ffd97a", x, 7.5, front + 0.05)); // lit
    g.add(box(5.4, 1.2, 1.4, "#7a5a38", x, 5.8, front + 0.5)); // a flower box...
    for (const [i, colour] of ["#e0457b", "#f2c230", "#e0457b"].entries()) g.add(box(1.2, 1, 1, colour, x - 1.6 + i * 1.6, 7, front + 0.6));
  }
  return g;
}

/** A round tree (`key` picks its greens and size). */
export function treeModel(key: string): Group {
  const g = new Group();
  const [dark, light, r] = key === "b" ? ["#2f6b3a", "#47894a", 5.4] : key === "c" ? ["#7aa03a", "#9abf4a", 4.6] : ["#3a7d3a", "#5ab455", 6];
  const R = r as number;
  g.add(cyl(1.1, 1.6, 8, "#6a4a2c", 0, 0, 0, 8));
  g.add(mesh(new SphereGeometry(R, 10, 8), toon(dark as string), 0, 8 + R * 0.6, 0));
  g.add(mesh(new SphereGeometry(R * 0.7, 10, 8), toon(light as string), -R * 0.3, 8 + R * 1.25, R * 0.25));
  return g;
}

/** A low round bush. */
export function bushModel(): Group {
  const g = new Group();
  for (const [x, z, r] of [
    [-2.4, 0, 3],
    [1.4, 0.8, 3.4],
    [3.4, -1, 2.4],
  ])
    g.add(mesh(new SphereGeometry(r, 8, 6), toon("#3f8a42"), x, r * 0.6, z));
  return g;
}

/** A bed of flowers, 16 by 8. */
export function flowersModel(): Group {
  const g = new Group();
  g.add(box(17, 0.8, 8, "#6a4a32", 0, 0, 0));
  const colours = ["#e0457b", "#f2c230", "#f4f4f4", "#e8873c", "#8a4fd0"];
  for (let i = 0; i < 18; i++) {
    const x = -7 + (i % 6) * 2.8 + (Math.floor(i / 6) % 2) * 0.9;
    const z = -2.4 + Math.floor(i / 6) * 2.4;
    g.add(box(0.4, 2, 0.4, "#3f8a42", x, 0.8, z));
    g.add(box(1.4, 1, 1.4, colours[(i * 3) % colours.length], x, 2.6, z));
  }
  return g;
}

/** A bench facing the camera, with somebody sitting on it reading. */
export function benchModel(): Group {
  const g = new Group();
  g.add(box(13, 0.8, 3.6, "#8a6238", 0, 3, 0));
  g.add(box(13, 3.6, 0.8, "#8a6238", 0, 4, -1.7));
  for (const x of [-5.4, 5.4]) g.add(box(0.9, 3, 3, "#2a2d36", x, 0, 0));
  g.add(box(3.6, 1.4, 3.6, "#2a3a6a", -2, 3.8, 0.6)); // lap
  for (const x of [-3, -1]) g.add(box(1.2, 3.8, 1.2, "#2a3a6a", x, 0, 2.6)); // shins
  g.add(box(3.8, 5, 2.4, "#8a4fd0", -2, 5, -0.6));
  g.add(box(3, 3, 3, "#c98f68", -2, 10, -0.4));
  g.add(box(3.3, 0.9, 3.3, "#16161d", -2, 12.8, -0.5));
  g.add(box(3.4, 2.4, 0.3, "#f4f4f4", -2, 6.6, 2.2)); // the book
  return g;
}

/** A park lamp. */
export function lampModel(): Group {
  const g = new Group();
  g.add(cyl(1.3, 1.6, 1.4, "#2a2d36", 0, 0, 0, 8));
  g.add(cyl(0.5, 0.7, 17, "#2a2d36", 0, 0, 0, 8));
  g.add(box(3, 3.4, 3, "#ffe9a8", 0, 17, 0));
  g.add(box(4, 0.8, 4, "#2a2d36", 0, 20.4, 0));
  return g;
}

/** A duck, facing +x, sitting on the water. */
export function duckModel(): Group {
  const g = new Group();
  g.add(box(4.6, 2, 3.2, "#f4f4f4", 0, 0.2, 0));
  g.add(box(1.4, 1.6, 2, "#e4e4e4", -2.6, 1.4, 0)); // the tail
  g.add(box(2.2, 2.4, 2.2, "#f4f4f4", 2, 2, 0));
  g.add(box(1.4, 0.7, 1.4, "#f0901c", 3.6, 3, 0));
  for (const z of [-1.15, 1.15]) g.add(box(0.5, 0.5, 0.2, "#16161d", 2.6, 3.5, z));
  return g;
}

/** A run of picket fence `w` long. */
export function fenceModel(w: number): Group {
  const g = new Group();
  for (let x = -w / 2; x <= w / 2; x += 5) g.add(box(1.4, 6, 1, "#f0ead8", x, 0, 0));
  g.add(box(w, 1, 0.6, "#f0ead8", 0, 3.6, 0));
  return g;
}

/** A windsock on its pole, the kind that stands by a landing pad: it flutters. */
export function windsockModel(): Group {
  const g = new Group();
  g.add(cyl(0.6, 0.8, 18, "#c8cad2", 0, 0, 0, 8));
  const sock = new Group();
  sock.position.set(0, 17, 0);
  for (let i = 0; i < 4; i++) {
    const r = 2.4 - i * 0.4;
    const ring = mesh(new CylinderGeometry(r - 0.4, r, 3, 10), toon(i % 2 ? "#f4f4f4" : "#ff7a1a"), 1.8 + i * 3, -i * 0.4, 0);
    ring.rotation.z = -Math.PI / 2;
    sock.add(ring);
  }
  g.add(sock);
  g.userData.animate = ({ t }: AnimCtx) => {
    sock.rotation.y = 0.25 * Math.sin(t * 1.7) + 0.1 * Math.sin(t * 4.3);
    sock.rotation.z = -0.12 + 0.06 * Math.sin(t * 3.1);
  };
  markMoving(g, sock);
  return g;
}

/** Builds the model for a UAV landing area prop id, or null when the id is not one of ours. */
export function uavModel(id: string, w: number, d: number, prop: Prop): Group | null {
  if (!id.startsWith("uav-")) return null;
  const key = id.slice(4);
  if (key.startsWith("cottage-")) return cottageModel(key.slice(8), w, d);
  if (key.startsWith("tree-")) return treeModel(key.slice(5));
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
    case "dog":
      return dogModel();
    case "bush":
      return bushModel();
    case "flowers":
      return flowersModel();
    case "bench":
      return benchModel();
    case "lamp":
      return lampModel();
    case "duck":
      return duckModel();
    case "fence":
      return fenceModel(w);
    case "windsock":
      return windsockModel();
  }
  throw new Error(`Unknown UAV model: ${id}`);
}
