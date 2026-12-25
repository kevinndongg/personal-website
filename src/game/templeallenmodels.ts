import {
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from "three";
import type { MeshToonMaterial } from "three";
import { markMoving } from "./bake";
import { DARK, GREY, R, WHITE, nosePane, reshapeNose, tube } from "./dtcmodels";
import { box, cyl, eyes, mesh, toon } from "./models";
import type { AnimCtx } from "./models";
import { CLOTHES, HAIR, SKINS, TROUSERS } from "./people";
import { TA } from "./templeallen";
import { emmaAt, patchRows, workerAt } from "./templeallenwork";

// Models for the Temple Allen area (see templeallen.ts): the airliner's forward fuselage and its cradles, Smart EMMA, the dust unit and its
// hose, a pallet of sanding discs, the worker's tablet cart and the worker, and round them the developers' benches, their wires, the drills
// and the spare parts. Same conventions as models.ts: 1 unit = 1 world px, origin at the
// footprint centre on the ground, +x = front. What moves does so from the clock alone (templeallenwork.ts).

const TAPE = "#3d5fc4";
const PURPLE = "#6b4fa8";
const DULL = new Color("#b4b9c3"); // sanded skin
const CLEAN = new Color(WHITE);
const RED = "#d63b3b";
const STEEL = "#9aa3ab";
const STEEL_DK = "#5c646e";
const STEEL_XD = "#3a4046";
const TEAL = "#2aa6a0";

const deg = Math.PI / 180;

// ---------------------------------------------------------------- the fuselage

const SC = 1.25; // the airliner's nose and glass are built at the DTC fuselage's radius (R = 10); the body is grown by this
const AXIS = TA.fuse.axis - TA.fuse.elev; // the axis's height, with the model standing on its cradles' floor

/**
 * A strip of skin: from `x0` to `x1` along the fuselage and from angle `a0` to `a1` round it (radians from the top toward the south), `r` from
 * the axis, lying on the barrel. Built so that its front is the outside, and normals follow the skin so that it is lit like it.
 */
function skinStrip(x0: number, x1: number, a0: number, a1: number, r: number): BufferGeometry {
  const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / (7 * deg)));
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    for (const x of [x0, x1]) {
      pos.push(x, AXIS + r * Math.cos(a), r * Math.sin(a));
      nor.push(0, Math.cos(a), Math.sin(a));
    }
    if (i < n) {
      const v = 2 * i;
      idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  geo.setIndex(idx);
  return geo;
}

/**
 * The forward fuselage of an airliner on its cradles, nose to the east: white skin, a purple stripe, a row of taped windows, and the two
 * patches (taped off on the lower flank, where EMMA sands) with the matte bands the sanding leaves, which come and go with the round.
 */
export function fuselageModel(): Group {
  const g = new Group();
  const L = TA.fuse.tubeLen / SC;
  const cx = TA.fuse.tubeDx / SC;
  const y0 = R - 0.5;
  const body = new Group();
  body.scale.setScalar(SC);
  g.add(body);
  body.add(tube(R, R, L, WHITE, cx, y0, 0, 28));
  body.add(mesh(reshapeNose(new SphereGeometry(R, 44, 30, Math.PI / 2, Math.PI)), toon(WHITE), cx + L / 2, y0, 0));
  for (const side of [-1, 1] as const) {
    nosePane(body, cx + L / 2, y0, side, 3, 28, 40, 62);
    nosePane(body, cx + L / 2, y0, side, 32, 52, 40, 62);
    nosePane(body, cx + L / 2, y0, side, 56, 74, 40, 62);
  }
  // the cut end to the west: a shipping bulkhead
  body.add(tube(R, R, 1.2, GREY, cx - L / 2 - 0.1, y0, 0, 28));
  body.add(tube(R - 1.4, R - 1.4, 1.6, STEEL_DK, cx - L / 2 - 0.35, y0, 0, 20));

  // everything on the skin is in px of the grown body
  const RO = TA.fuse.R;
  const west = TA.fuse.tubeDx - TA.fuse.tubeLen / 2;
  const east = TA.fuse.tubeDx + TA.fuse.tubeLen / 2;
  const skin = TA.fuse.skin;
  g.add(mesh(skinStrip(west + 2, east, 40 * deg, 47 * deg, RO + skin), toon(PURPLE))); // the stripe
  // the windows: a dark pane in a frame of blue tape, in a row along the side
  const aw = 69.5 * deg;
  for (let x = west + 9; x <= east - 6; x += 6.9) {
    g.add(mesh(skinStrip(x - 1.8, x + 1.8, aw - 0.16, aw + 0.16, RO + skin * 0.6), toon(TAPE)));
    g.add(mesh(skinStrip(x - 1.1, x + 1.1, aw - 0.1, aw + 0.1, RO + skin), toon(DARK)));
  }

  // the two patches: tape round each, and three bands inside (one per row of the raster) that the pad lays down and the cloth takes away
  const { count, a0, da, half, span } = TA.rows;
  const reach = span + 1.8; // a band runs a little past where the pad turns round
  const bands: { pivot: Group; mat: MeshToonMaterial; dir: 1 | -1 }[][] = [];
  TA.patch.forEach((p, i) => {
    const xc = p.x - TA.fuse.x;
    const top = a0 - half - 3 * deg;
    const bottom = a0 + da * (count - 1) + half + 3 * deg;
    const tape = toon(TAPE);
    g.add(mesh(skinStrip(xc - reach - 1.4, xc + reach + 1.4, top, top + 3 * deg, RO + skin * 0.8), tape));
    g.add(mesh(skinStrip(xc - reach - 1.4, xc + reach + 1.4, bottom - 3 * deg, bottom, RO + skin * 0.8), tape));
    for (const s of [-1, 1]) g.add(mesh(skinStrip(xc + s * (reach + 0.7), xc + s * (reach + 1.4), top, bottom, RO + skin * 0.8), tape));
    const rows: { pivot: Group; mat: MeshToonMaterial; dir: 1 | -1 }[] = [];
    for (let r = 0; r < count; r++) {
      const a = a0 + da * r;
      const dir: 1 | -1 = r % 2 === 0 ? 1 : -1;
      const mat = toon("#b4b9c3").clone();
      mat.side = DoubleSide;
      const band = mesh(skinStrip(0, 2 * reach, a - half, a + half, RO + skin * 1.6 + r * 0.01), mat);
      const pivot = new Group();
      pivot.position.x = xc + (dir === 1 ? -reach : reach); // the band grows from where the row starts, the way the pad goes
      pivot.add(band);
      pivot.visible = false;
      g.add(pivot);
      rows.push({ pivot, mat, dir });
    }
    bands[i] = rows;
  });

  const apply = (t: number) => {
    TA.patch.forEach((_, i) => {
      const state = patchRows(i as 0 | 1, t);
      bands[i].forEach((b, r) => {
        const { q, wipe } = state[r];
        b.pivot.visible = q > 0.002 && wipe < 0.999;
        b.pivot.scale.x = b.dir * Math.max(0.001, q);
        b.mat.color.copy(DULL).lerp(CLEAN, wipe);
      });
    });
  };
  apply(0);
  g.userData.animate = ({ t }: AnimCtx) => apply(t);
  markMoving(g, ...bands.flat().map((b) => b.pivot));
  return g;
}

/** One of the two cradles the fuselage lies in: a low beam across and two padded saddles. */
export function cradleModel(): Group {
  const g = new Group();
  g.add(box(8, 1.2, 28, "#4d555c", 0, 0, 0));
  for (const z of [-8.4, 8.4]) {
    g.add(box(6, 4.6, 3.2, "#2f3238", 0, 1.2, z));
    g.add(box(6.4, 0.6, 3.6, "#c8742c", 0, 5.8, z)); // the padding the skin rests on
  }
  return g;
}

// ---------------------------------------------------------------- EMMA

/** A cylinder with its axis along z (a joint's pin), centred on the origin. */
function pin(r: number, len: number, color: string): Mesh {
  const m = mesh(new CylinderGeometry(r, r, len, 14), toon(color));
  m.rotation.x = Math.PI / 2;
  return m;
}

/** A cylinder with its axis along x, centred at x. */
function disc(r: number, len: number, color: string, x: number): Mesh {
  const m = mesh(new CylinderGeometry(r, r, len, 14), toon(color), x);
  m.rotation.z = Math.PI / 2;
  return m;
}

/** One link of the arm, along +x from the joint at its origin: a ribbed grey boom with a teal air line and a black cable along each side. */
function boom(len: number, thick: number): Group {
  const g = new Group();
  g.add(box(len, thick, thick, STEEL, len / 2, -thick / 2, 0));
  const ribs = Math.floor(len / 3);
  for (let i = 1; i <= ribs; i++) g.add(box(0.7, thick + 1, thick + 1, "#7c858d", (i * len) / (ribs + 1), -(thick + 1) / 2, 0));
  for (const s of [-1, 1]) {
    g.add(box(len - 2, 0.7, 0.7, TEAL, len / 2, 0.2, s * (thick / 2 + 0.5)));
    g.add(box(len - 2, 0.7, 0.7, "#1b1f23", len / 2, -1.1, s * (thick / 2 + 0.5)));
  }
  return g;
}

/**
 * Smart EMMA: a grey base on casters, a column, a turret and a two-link ribbed arm, and a wrist carrying a black-and-white marker tag and a
 * red sanding pad. It faces +x; `animate` poses the joints from the clock (see `emmaAt`), the pad spins and puffs of dust come off it.
 */
export function emmaModel(): Group {
  const g = new Group();
  const e = TA.emma;
  // the base: casters, a platform, the body with a red band, a status light, and the column
  for (const x of [-6.2, 6.2])
    for (const z of [-5.2, 5.2]) g.add(box(1.8, 1.2, 1.8, "#1a1a20", x, 0, z));
  g.add(box(16, 2.2, 14, "#4d555c", 0, 1.2, 0));
  g.add(box(12, 5, 11, "#8b949c", 0, 3.4, 0));
  g.add(box(12.2, 0.8, 11.2, RED, 0, 5.6, 0));
  g.add(box(0.6, 1, 1, "#3fbf9a", 6.1, 6.6, 3));
  g.add(box(13, 0.8, 12, "#6f7882", 0, 8.4, 0));
  g.add(box(5, e.shoulder - 9, 5, "#a2abb3", 0, 9.2, 0));

  const turret = new Group();
  turret.position.y = e.shoulder;
  turret.add(box(6.6, 2, 6.6, STEEL_DK, 0, -2.2, 0));
  turret.add(pin(2.6, 5.8, "#4d555c"));
  g.add(turret);
  const shoulder = new Group();
  shoulder.add(boom(e.link1, 3.6));
  turret.add(shoulder);
  const elbow = new Group();
  elbow.position.x = e.link1;
  elbow.add(pin(2.4, 5, "#4d555c"));
  elbow.add(boom(e.link2, 3.2));
  shoulder.add(elbow);

  const wrist = new Group();
  wrist.position.x = e.link2;
  wrist.rotation.order = "YZX"; // swivels, then pitches (see `aimAt`)
  elbow.add(pin(1.7, 4.6, "#4d555c").translateX(e.link2));
  wrist.add(box(3.4, 4, 4, STEEL_DK, 0.3, -2, 0));
  for (const s of [-1, 1]) {
    // the marker tag on each side of the wrist: a white square with a few black cells
    wrist.add(box(2.4, 2.4, 0.3, "#f4f4f4", 0.8, -1.2, s * 2.15));
    wrist.add(box(0.9, 0.9, 0.35, "#111114", 0.2, -0.6, s * 2.18));
    wrist.add(box(0.9, 0.9, 0.35, "#111114", 1.4, -1.8, s * 2.18));
    wrist.add(box(0.9, 0.9, 0.35, "#111114", 1.4, -0.6, s * 2.18));
  }
  wrist.add(box(2.2, 1.8, 1.8, STEEL_XD, 4.5, -0.9, 0));
  wrist.add(disc(2.5, 1.2, "#2a2d34", 5.9)); // the backing plate
  const spin = new Group(); // the pad, which turns about the tool's axis
  spin.position.x = 6.8;
  const pad = disc(2.1, 0.6, RED, 0);
  spin.add(pad);
  spin.add(box(0.5, 0.5, 0.9, "#f4f4f4", 0, -0.25, 1.75)); // a mark on its rim, to show it turns
  wrist.add(spin);
  elbow.add(wrist);

  // dust thrown off the pad while it works
  const dustMat = new MeshBasicMaterial({ color: "#dcdfe5", transparent: true, opacity: 0, depthWrite: false });
  const puffs = Array.from({ length: 5 }, (_, i) => {
    const m = new Mesh(new SphereGeometry(0.9, 6, 5), dustMat.clone());
    m.visible = false;
    wrist.add(m);
    return { m, ph: i / 5, ang: i * 2.1 + 0.4 };
  });

  const apply = (t: number) => {
    const s = emmaAt(t);
    turret.rotation.y = s.yaw;
    shoulder.rotation.z = s.shoulder;
    elbow.rotation.z = s.elbow;
    wrist.rotation.set(0, s.swivel, s.wrist);
    spin.rotation.x = s.sanding > 0.01 ? s.spin : 0;
    for (const p of puffs) {
      const u = (t * 1.1 + p.ph) % 1;
      const o = s.sanding * (1 - u) * 0.6;
      p.m.visible = o > 0.02;
      if (!p.m.visible) continue;
      p.m.position.set(7.2 - u * 1.6, Math.sin(p.ang) * u * 4.2, Math.cos(p.ang) * u * 4.2);
      p.m.scale.setScalar(0.7 + u * 1.5);
      (p.m.material as MeshBasicMaterial).opacity = o;
    }
  };
  apply(0);
  g.userData.animate = ({ t }: AnimCtx) => apply(t);
  markMoving(g, turret, shoulder, elbow, wrist, spin, ...puffs.map((p) => p.m));
  return g;
}

// ---------------------------------------------------------------- the worker

/**
 * The worker: blue coveralls, a yellow hard hat, a dust mask, facing +x. `animate` walks them along the timeline (see `workerAt`); they look at a
 * tablet at the cart, and wipe the skin with a cloth. The model's origin is where they start, which the animation measures from.
 */
export function workerModel(): Group {
  const SUIT = CLOTHES.blue;
  const g = new Group();
  const figure = new Group();
  g.add(figure);
  const limb = (z: number, y: number, len: number, color: string, w: number) => {
    const pivot = new Group(); // rotation.z swings it forward (+x)
    pivot.position.set(0, y, z);
    pivot.add(box(w, len, w, color, 0, -len, 0));
    figure.add(pivot);
    return pivot;
  };
  const legL = limb(-1.1, 4.5, 4.5, TROUSERS, 1.5);
  const legR = limb(1.1, 4.5, 4.5, TROUSERS, 1.5);
  const armL = limb(-2.7, 9.2, 4, SUIT, 1.2);
  const armR = limb(2.7, 9.2, 4, SUIT, 1.2);
  figure.add(box(2.6, 5, 4.4, SUIT, 0, 4.5, 0));
  figure.add(box(3.2, 3, 3.2, SKINS[1], 0, 9.5, 0));
  eyes(figure, 1.6, 11);
  figure.add(box(1, 1.2, 2.6, "#f3f3f3", 1.7, 9.6, 0)); // the mask
  figure.add(box(3.6, 1.3, 3.6, "#f2c230", 0, 12, 0)); // the hard hat
  figure.add(box(1.6, 0.4, 3.2, "#f2c230", 2.4, 12, 0)); // its brim: shows which way they face
  const tablet = new Group();
  tablet.position.set(2.6, 5.8, 0);
  tablet.rotation.z = -0.5;
  tablet.add(box(0.5, 2.4, 3.2, "#1b1b22", 0, -1.2, 0));
  tablet.add(box(0.2, 1.8, 2.6, "#7fe8ff", 0.3, -0.9, 0));
  figure.add(tablet);
  const cloth = box(1.6, 0.6, 1.8, "#ff8a3c", 0, -4.6, 0); // in the right hand
  armR.add(cloth);

  const pose = (phase: number, swing: number, look: number, wipe: number, t: number) => {
    const step = Math.sin(phase) * 0.6 * swing;
    legL.rotation.z = step;
    legR.rotation.z = -step;
    figure.position.y = 0.05 + Math.abs(Math.sin(phase)) * 0.25 * swing;
    const press = Math.sin(t * 6) * 0.2; // the cloth working to and fro
    armL.rotation.z = -step * 1.3 + look * 1.0 + wipe * 0.5;
    armR.rotation.z = step * 1.3 + look * 1.0 + wipe * (1.4 + press);
    tablet.visible = look > 0.4;
    cloth.visible = wipe > 0.2;
  };
  pose(0, 0, 1, 0, 0);

  let origin: { x: number; z: number } | null = null; // where the model was put: the area's corner, from which the timeline's positions are measured
  g.userData.animate = ({ t }: AnimCtx) => {
    if (!origin) origin = { x: g.position.x - TA.worker.home.x, z: g.position.z - TA.worker.home.y };
    const s = workerAt(t);
    g.position.x = origin.x + s.x;
    g.position.z = origin.z + s.y;
    g.rotation.y = -s.heading;
    pose(s.phase, s.swing, s.look, s.wipe, t);
  };
  markMoving(g, figure, legL, legR, armL, armR, tablet, cloth);
  return g;
}

// ---------------------------------------------------------------- what stands round them

/** The worker's cart: a table on casters with a big tablet on a stand, turned to the south-west: to the worker (west) and to whoever looks on. */
export function cartModel(): Group {
  const g = new Group();
  for (const x of [-3, 3])
    for (const z of [-2, 2]) g.add(box(0.8, 4.6, 0.8, "#4d555c", x, 0.4, z));
  g.add(box(8, 0.8, 5.4, "#c8ccd2", 0, 5, 0));
  const tab = new Group(); // its screen is toward its own +z
  tab.position.set(0.4, 5.8, -0.2);
  tab.rotation.order = "YXZ"; // turned, then leant back
  tab.rotation.set(-0.4, -Math.PI / 4, 0);
  tab.add(box(3, 0.5, 2, STEEL_XD, 0, 0, 0));
  tab.add(box(7.4, 5.4, 0.6, "#1b1b22", 0, 0.3, 0));
  tab.add(box(6.6, 4.6, 0.2, "#7fe8ff", 0, 0.7, 0.3));
  // the job: the two patches on the fuselage, and how far along it is
  tab.add(box(5.6, 1.8, 0.2, "#f4f4f4", 0, 2.8, 0.4));
  for (const x of [-1.4, 1.4]) tab.add(box(1.5, 1, 0.2, TAPE, x, 3.2, 0.5));
  tab.add(box(5.6, 0.7, 0.2, "#22405c", 0, 1.4, 0.4));
  tab.add(box(3.4, 0.7, 0.2, "#3fbf9a", -1.1, 1.4, 0.5));
  g.add(tab);
  return g;
}

/** The dust extraction unit: a yellow cabinet with a canister on top, its hose port to the east. */
export function dustModel(): Group {
  const g = new Group();
  g.add(box(11, 7, 8, "#e8a720", 0, 1, 0));
  g.add(box(11.4, 0.8, 8.4, STEEL_DK, 0, 8, 0));
  g.add(mesh(new CylinderGeometry(2.6, 2.6, 4.6, 12), toon(GREY), -2, 8.8 + 2.3, 0));
  g.add(box(1.4, 1.4, 1.4, "#1a1a20", -4.6, 0, -3));
  g.add(box(1.4, 1.4, 1.4, "#1a1a20", -4.6, 0, 3));
  g.add(box(1.4, 1.4, 1.4, "#1a1a20", 4.6, 0, -3));
  g.add(box(1.4, 1.4, 1.4, "#1a1a20", 4.6, 0, 3));
  g.add(box(1.4, 2.2, 2.2, "#2a2d34", 6, 3.4, 0)); // the port
  return g;
}

/** The dust hose lying on the floor from the dust unit's port (this model's origin) to EMMA's base, in a loose curve. */
export function hoseModel(): Group {
  const g = new Group();
  const dx = TA.hose.to.x - TA.hose.from.x;
  const dz = TA.hose.to.y - TA.hose.from.y;
  const curve = new CatmullRomCurve3(
    [
      new Vector3(0, 3.4, 0),
      new Vector3(dx * 0.18, 0.9, dz * 0.2 + 3.5),
      new Vector3(dx * 0.5, 0.9, dz * 0.45 - 2),
      new Vector3(dx * 0.82, 0.9, dz * 0.85 + 0.6),
      new Vector3(dx, 3.8, dz),
    ],
    false,
    "centripetal"
  );
  g.add(mesh(new TubeGeometry(curve, 28, 0.9, 6), toon("#8b949c")));
  return g;
}

/** A pallet of spare sanding discs for EMMA: round piles of them, red like the pad on its arm. */
export function palletModel(): Group {
  const g = new Group();
  g.add(box(13, 1.4, 11, "#9a7a4e", 0, 0, 0));
  const piles: [number, number, number][] = [
    [-3.2, -2.7, 6],
    [3.2, -2.7, 8],
    [-3.2, 2.7, 3],
    [3.2, 2.7, 5],
  ];
  for (const [x, z, n] of piles) {
    // (every other disc is a little smaller and darker, so that a pile shows it is made of discs)
    for (let i = 0; i < n; i++) g.add(cyl(i % 2 ? 2.3 : 2.5, i % 2 ? 2.3 : 2.5, 0.6, i % 2 ? "#8f2626" : RED, x, 1.4 + i * 0.6, z, 18));
    const top = 1.4 + n * 0.6;
    g.add(cyl(2.5, 2.5, 0.3, RED, x, top, z, 18), cyl(0.7, 0.7, 0.2, "#2a2d34", x, top + 0.3, z, 12)); // the hole in the middle
  }
  return g;
}

// ---------------------------------------------------------------- the benches, the wires and the developers

const TOP = TA.bench.top;

/** A monitor standing on a bench at (x, z), its screen toward the south. `draw` puts what it shows on it, from its middle. */
function monitor(x: number, z: number, turn: number, draw: (screen: Group) => void): Group {
  const g = new Group();
  g.position.set(x, TOP, z);
  g.rotation.y = turn;
  g.add(box(3, 0.3, 2, STEEL_XD, 0, 0, 0));
  g.add(box(0.8, 1.6, 0.6, STEEL_XD, 0, 0.3, -0.4));
  g.add(box(8, 5, 0.7, "#1b1b22", 0, 1.4, 0));
  const screen = new Group();
  screen.position.set(0, 3.9, 0.4);
  screen.add(box(7.2, 4.2, 0.2, "#22405c", 0, -2.1, 0));
  draw(screen);
  g.add(screen);
  return g;
}

/** The camera calibration tool: a checkerboard as the camera sees it, and how well it fits beside it. */
function calibrationScreen(s: Group): void {
  s.add(box(4.4, 3.4, 0.2, "#f4f4f4", -1, -1.7, 0.1));
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 5; c++) if ((r + c) % 2 === 0) s.add(box(0.8, 0.8, 0.2, "#111114", -2.6 + c * 0.8, -1.6 + r * 0.8, 0.2));
  [1.4, 0.9, 1.7].forEach((w, i) => s.add(box(w, 0.5, 0.2, "#3fbf9a", 1.6 + w / 2, 0.8 - i * 1.1, 0.1)));
}

/** The vision tuning tool: a column of sliders. */
function slidersScreen(s: Group): void {
  [-1.6, 0.8, 2, -0.4].forEach((x, i) => {
    const y = 1.2 - i * 0.95;
    s.add(box(5.8, 0.25, 0.2, "#7fa6c4", 0, y, 0.1));
    s.add(box(0.7, 0.7, 0.2, "#ff8a3c", x, y - 0.22, 0.2));
  });
}

/** A terminal: lines of text. */
function textScreen(s: Group): void {
  [3.6, 5, 2.4, 4.4].forEach((w, i) => s.add(box(w, 0.4, 0.2, i === 2 ? "#ffd166" : "#7fe8ff", -3 + w / 2, 1.1 - i * 0.9, 0.1)));
}

/** A cordless drill standing on its battery, the bit toward +x. */
function drill(color: string, x = 0, y = 0, z = 0, turn = 0): Group {
  const g = new Group();
  g.position.set(x, y, z);
  g.rotation.y = turn;
  g.add(box(2.6, 1, 1.7, "#1f2227", 0, 0, 0));
  g.add(box(1.1, 1.8, 1.1, color, 0, 1, 0));
  g.add(disc(0.95, 3.2, color, 0.2));
  g.add(disc(0.55, 1, "#1f2227", 2.3));
  g.add(disc(0.2, 1.5, "#d5dae0", 3.5));
  for (const m of g.children.slice(2)) m.position.y = 3.5; // the barrel, the chuck and the bit
  return g;
}

/** A bench: a pale top on steel legs, with what the developers have on it. Its long side runs along x; they sit to the south. */
export function benchModel(kind: string): Group {
  const g = new Group();
  const { w, d } = TA.bench;
  for (const x of [-1, 1]) for (const z of [-1, 1]) g.add(box(1, TOP - 0.8, 1, "#4d555c", x * (w / 2 - 1), 0, z * (d / 2 - 1)));
  g.add(box(w - 2, 0.5, 0.5, "#4d555c", 0, 1.6, -(d / 2 - 1)));
  g.add(box(w, 0.8, d, kind === "drills" ? "#b98a55" : "#d3d7dc", 0, TOP - 0.8, 0));
  const keys = () => {
    g.add(box(5, 0.4, 1.7, "#2a2d34", 0, TOP, 2.8));
    g.add(box(0.9, 0.4, 1.2, "#2a2d34", 4, TOP, 2.8));
  };
  switch (kind) {
    case "calibrate": {
      const lens = pin(0.9, 1, "#7fe8ff");
      g.add(monitor(-4.6, -1.8, 0.15, calibrationScreen), monitor(4.6, -1.8, -0.15, textScreen));
      keys();
      g.add(cyl(0.7, 0.6, 1.4, RED, -8, TOP, 2.6)); // a mug
      g.add(box(3, 2, 3, STEEL_XD, 11.5, TOP, -0.5)); // a camera waiting for its turn
      g.add(lens);
      lens.position.set(11.5, TOP + 1, 1.4);
      break;
    }
    case "tune":
      g.add(monitor(0, -1.8, 0, slidersScreen));
      keys();
      g.add(box(6, 3, 5, "#8b949c", -10, TOP, -0.5)); // the computer the wires run from
      g.add(box(5, 0.5, 0.2, TEAL, -10, TOP + 1.8, 2.05));
      g.add(box(3, 1.4, 1.8, STEEL_XD, 7, TOP, -2.4)); // a junction box, for the other wire
      g.add(box(4, 0.5, 3, "#f4f4f4", 9.5, TOP, 1)); // notes
      break;
    case "control":
      g.add(box(8, 6, 5, "#5c646e", -9, TOP, -0.8)); // EMMA's control box, open on the bench
      g.add(box(6.8, 4.8, 0.2, "#24282e", -9, TOP + 0.6, 1.75));
      ["#3fbf9a", "#f2c230", RED].forEach((c, i) => g.add(box(1, 1, 0.3, c, -11 + i * 2, TOP + 3.6, 1.9)));
      g.add(box(5.4, 1, 0.3, "#c8ccd2", -9, TOP + 1.4, 1.9));
      g.add(box(5, 0.4, 3.6, "#9aa3ab", 1.5, TOP, 1)); // a laptop
      g.add(box(4.2, 0.1, 1.8, "#2a2d34", 1.5, TOP + 0.4, 0.6));
      {
        const lid = new Group();
        lid.position.set(1.5, TOP + 0.4, -0.8);
        lid.rotation.x = -0.25;
        lid.add(box(5, 3.4, 0.3, "#9aa3ab", 0, 0, 0), box(4.4, 2.8, 0.2, "#7fe8ff", 0, 0.3, 0.15));
        g.add(lid);
      }
      g.add(box(4, 0.4, 3, "#2f8f57", 9.5, TOP, 1)); // a circuit board
      g.add(box(1.2, 0.4, 1.2, "#1b1b22", 9, TOP + 0.4, 1), box(0.6, 0.4, 2, "#c8ccd2", 10.7, TOP + 0.4, 1));
      break;
    case "drills":
      g.add(box(4.4, 5, 2, STEEL, -10.7, TOP, 1.2)); // the bracket being drilled, in its vice
      g.add(box(6, 1.2, 3.4, "#2f58a8", -10.7, TOP, 1.2));
      g.add(drill("#f2c230", -3.5, TOP, -1.6), drill(TEAL, 3.4, TOP, 0.4, -0.4), drill(RED, 10, TOP, -1.8, 0.3));
      g.add(box(4.6, 0.7, 2.6, "#1f2227", -3.6, TOP, 2.4)); // a case of bits
      for (let i = 0; i < 5; i++) g.add(box(0.35, 0.3, 1.8, "#d5dae0", -5.2 + i * 0.8, TOP + 0.7, 2.4));
      g.add(cyl(1.5, 1.5, 0.6, RED, 9, TOP, 2.6, 14), cyl(1.5, 1.5, 0.6, "#f4f4f4", 12.4, TOP, 2.4, 14)); // spare pads
      break;
    default:
      throw new Error(`Unknown Temple Allen bench: ${kind}`);
  }
  return g;
}

/** The wires from the benches to the back of EMMA's base, lying on the floor between (this model's origin is EMMA's). */
export function wiresModel(): Group {
  const g = new Group();
  const e = TA.emma;
  const back = 6; // the back of the body, and of the platform below it, from EMMA's middle
  const ledge = 8;
  const edge = TA.bench.y - TA.bench.d / 2 - e.z;
  for (const w of TA.wires) {
    const x0 = w.from - e.x;
    const x1 = w.to - e.x;
    const lie = 0.4;
    const curve = new CatmullRomCurve3(
      [
        new Vector3(x0, TOP + 0.35, edge + 2.2),
        new Vector3(x0, TOP + 0.35, edge - 0.3),
        new Vector3(x0, TOP - 1.2, edge - 0.8),
        new Vector3(x0, 1.2, edge - 0.9),
        new Vector3(x0, lie, edge - 1.8),
        ...w.via.map((p) => new Vector3(p.x - e.x, lie, p.y - e.z)),
        new Vector3(x1, lie, ledge + 3),
        new Vector3(x1, 1.4, ledge + 0.9),
        new Vector3(x1, 3.9, ledge + 0.2),
        new Vector3(x1, 4.6, back),
      ],
      false,
      "centripetal"
    );
    g.add(mesh(new TubeGeometry(curve, 64, 0.36, 5), toon(w.color)));
    g.add(box(1.3, 1.3, 0.8, "#1a1a20", x1, 3.95, back + 0.4)); // its plug
  }
  return g;
}

/** What a developer has on, and the parts of them that move. */
function developer(shirt: string, skin: string, hair: string) {
  const figure = new Group();
  figure.add(box(2.6, 5, 4.2, shirt, 0, 4.4, 0));
  figure.add(box(3.2, 3, 3.2, skin, 0, 9.4, 0));
  eyes(figure, 1.6, 10.8);
  figure.add(box(3.6, 1, 3.6, hair, -0.1, 12, 0));
  figure.add(box(0.7, 2.2, 3.6, hair, -1.6, 10, 0));
  const arm = (z: number) => {
    const pivot = new Group(); // rotation.z swings it forward (+x)
    pivot.position.set(0, 8.9, z);
    pivot.add(box(1.2, 3, 1.2, shirt, 0, -3, 0), box(1.1, 1.2, 1.1, skin, 0, -4.2, 0));
    figure.add(pivot);
    return pivot;
  };
  return { figure, armL: arm(-2.7), armR: arm(2.7) };
}

/** A developer on a stool at a bench, facing +x, typing in bursts. */
export function devModel(key: string): Group {
  const second = key === "b";
  const g = new Group();
  const { figure, armL, armR } = second ? developer(CLOTHES.orange, SKINS[2], HAIR.black) : developer(CLOTHES.green, SKINS[0], HAIR.brown);
  g.add(figure);
  g.add(cyl(1.9, 1.9, 0.7, "#1f2227", -0.2, 3, 0, 14), cyl(0.5, 0.5, 2.6, STEEL_DK, -0.2, 0.4, 0), cyl(1.8, 2, 0.4, STEEL_DK, -0.2, 0, 0, 14));
  for (const z of [-1.1, 1.1]) {
    g.add(box(4.4, 1.4, 1.5, TROUSERS, 1.5, 3.7, z));
    g.add(box(1.3, 3.8, 1.3, TROUSERS, 3, 0, z));
  }
  const ph = second ? 2.4 : 0;
  g.userData.animate = ({ t }: AnimCtx) => {
    const busy = Math.max(0, Math.min(1, Math.sin(t * 0.9 + ph) * 2 + 1)); // types, then stops to read
    armL.rotation.z = 1.1 + Math.sin(t * 13 + ph) * 0.07 * busy;
    armR.rotation.z = 1.1 + Math.sin(t * 11 + ph + 1.6) * 0.07 * busy;
  };
  g.userData.animate({ t: 0, pixel: 1 });
  markMoving(g, armL, armR);
  return g;
}

/** A developer standing at the drill bench, facing +x, leaning a drill into the bracket and easing off. */
export function drillerModel(): Group {
  const g = new Group();
  const { figure, armL, armR } = developer(CLOTHES.purple, SKINS[3], HAIR.dark);
  g.add(figure);
  for (const z of [-1.1, 1.1]) g.add(box(1.5, 4.4, 1.5, TROUSERS, 0, 0, z));
  figure.add(box(0.5, 0.4, 3.4, "#f2c230", 1.7, 11.4, 0)); // safety glasses, pushed up
  const tool = drill("#f2c230", 4, TOP, 2.7);
  figure.add(tool);
  armL.rotation.z = 0.95; // steadying themself on the bench
  g.userData.animate = ({ t }: AnimCtx) => {
    const press = 0.5 - 0.5 * Math.cos(t * 0.8);
    tool.position.x = 3.7 + press * 0.7;
    armR.rotation.z = 1.2 + press * 0.12;
  };
  g.userData.animate({ t: 0, pixel: 1 });
  markMoving(g, armR, tool);
  return g;
}

// ---------------------------------------------------------------- the spare parts

/** Shelves of spare parts, open to the south: bins, discs, a spare motor or two. */
export function shelfModel(): Group {
  const g = new Group();
  for (const x of [-14.4, 14.4]) for (const z of [-3.4, 3.4]) g.add(box(1, 18, 1, "#2f58a8", x, 0, z));
  const boards = [1.4, 7.4, 13.4];
  for (const y of boards) g.add(box(29, 0.7, 7.6, "#c8742c", 0, y, 0));
  const bins = [RED, TEAL, "#f2c230", "#2f74e0"];
  for (let i = 0; i < 4; i++) {
    const x = -10.6 + i * 7;
    g.add(box(5.6, 3, 6, bins[i], x, boards[1] + 0.7, 0));
    g.add(box(4.8, 0.3, 5.2, "#2a2d34", x, boards[1] + 3.5, 0)); // full of small parts
  }
  g.add(box(8, 4, 6, "#b98a55", -9, boards[0] + 0.7, 0), box(6, 3, 6, "#b98a55", 0, boards[0] + 0.7, 0));
  for (const x of [7, 11.4]) g.add(cyl(1.9, 1.9, 3.4, STEEL, x, boards[0] + 0.7, 0.6, 14), cyl(0.6, 0.6, 1, STEEL_XD, x, boards[0] + 4.1, 0.6));
  for (let i = 0; i < 3; i++) g.add(cyl(2.4, 2.4, 1.6 + i * 0.8, i % 2 ? "#f4f4f4" : RED, -11 + i * 5.6, boards[2] + 0.7, 0, 16));
  g.add(box(9, 3.6, 5.6, "#8b949c", 8.4, boards[2] + 0.7, 0));
  return g;
}

/** A pallet with a spare link for EMMA's arm on blocks, two joints and a crate. */
export function sparesModel(): Group {
  const g = new Group();
  g.add(box(26, 1.4, 14, "#9a7a4e", 0, 0, 0));
  for (const x of [-7, 5]) g.add(box(2, 1.2, 5, "#6f5536", x, 1.4, 3));
  const link = boom(18, 3.2);
  link.position.set(-10, 4.7, 3);
  g.add(link);
  g.add(cyl(2.4, 2.4, 4, "#4d555c", -9, 1.4, -3.4, 14), cyl(1.8, 1.8, 3.2, STEEL_DK, -3.4, 1.4, -3.8, 14));
  g.add(box(9, 5, 5.4, "#b98a55", 6.4, 1.4, -3.6), box(9.3, 0.6, 5.7, "#8f673b", 6.4, 6.4, -3.6));
  return g;
}

/** Builds the model for a Temple Allen area prop id, or null when the id is not one of ours. */
export function taModel(id: string): Group | null {
  if (!id.startsWith("ta-")) return null;
  if (id.startsWith("ta-bench-")) return benchModel(id.slice(9));
  if (id.startsWith("ta-dev-")) return devModel(id.slice(7));
  switch (id.slice(3)) {
    case "wires":
      return wiresModel();
    case "driller":
      return drillerModel();
    case "shelf":
      return shelfModel();
    case "spares":
      return sparesModel();
    case "fuselage":
      return fuselageModel();
    case "cradle":
      return cradleModel();
    case "emma":
      return emmaModel();
    case "worker":
      return workerModel();
    case "cart":
      return cartModel();
    case "dust":
      return dustModel();
    case "hose":
      return hoseModel();
    case "pallet":
      return palletModel();
  }
  throw new Error(`Unknown Temple Allen model: ${id}`);
}
