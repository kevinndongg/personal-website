// One project's scene, standing on a tile of its own: a rounded slab with the scene's ground on top of it, the props, and the
// soft shadow the slab throws on the page. It is built once and drawn by the stage (stage.ts) whenever its section is on screen.
import {
  CanvasTexture,
  ExtrudeGeometry,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  ShadowMaterial,
  Shape,
  ShapeGeometry,
} from "three";
import type { Object3D, Vector3 } from "three";
import { bakeStatic, canJoinAcross, joinAcross } from "./bake";
import { constructionModel } from "./constructionmodels";
import { attachCenterStage } from "./cscycle";
import { attachLap } from "./drive";
import { attachFlight, attachMedic, attachScout, resetDtc } from "./dtcflight";
import { dtcModel } from "./dtcmodels";
import { attachErrand } from "./errand";
import { ftcModel } from "./ftcmodels";
import { paintGround } from "./ground";
import { createModel } from "./models";
import type { AnimCtx } from "./models";
import { attachPowerPlay } from "./ppcycle";
import { attachCycle } from "./robotcycle";
import { buildScene } from "./scenes";
import type { Prop, Scene } from "./scenes";
import { taModel } from "./templeallenmodels";
import { attachUav } from "./uavflight";
import { uavModel } from "./uavmodels";
import { variantOf } from "./world";

/** How thick the slab is, and how round its corners (map px). */
export const SLAB = 9;
const CORNER = 9;
/** Texels to a map px in the ground's texture: enough to stay crisp with the tile filling half a screen. */
const GROUND_SCALE = 5;
/** With the pointer over it, what stands on the tile rises this far (map px) and the ground gets this much brighter (as in the workshop). */
const LIFT = 4;
const GLOW = 0.12;

const VISUAL_SCALE: Record<string, number> = {
  cone: 1.3,
  person: 1.5,
  typist: 1.5,
  walker: 1.5,
  battery: 1.5,
  laptop: 1.6,
  tirestack: 1.4,
  formula: 0.83, // about half the track width, so it sits comfortably inside the bay and the lane
  lidar: 2.0,
  estop: 2.3,
  extinguisher: 2.8,
  grill: 1.2,
  cook: 1.5,
  sit: 1.5,
  cart: 2.0,
};

export interface Tile {
  group: Group;
  /** The ground it stands on, from (0, 0) (map px), and how tall what stands on it is. */
  w: number;
  d: number;
  height: number;
  /** Everything in it that moves, called each frame with its own clock. */
  animators: ((c: AnimCtx) => void)[];
  /** Raises what stands on it off the ground: `amount` 0..1, or more as it bobs. */
  rise?: (amount: number) => void;
  /** Sends the scene's car round its lap, when it has one (false while it is already out). */
  drive?: () => boolean;
  /** Whether it is out on one, or about to be. */
  driving?: () => boolean;
  /** How far down it goes below the ground (the slab, unless it says otherwise), and how steeply it is seen (radians). */
  base?: number;
  tilt?: number;
  /** Parts of it the page puts a button over (`data-part`): the middle of each, and how far round it the button goes. */
  spots?: Record<string, { at: Vector3; r: number }>;
  /** Says that the photo beside it went on (1) or back (-1), and which of its parts the pointer is over. */
  wind?: (direction: number) => void;
  hover?: (part: string | undefined) => void;
}

/** The slab's outline, in the plane's own coordinates (y is the map's y, negated). */
function outline(w: number, d: number): Shape {
  const s = new Shape();
  const r = CORNER;
  s.moveTo(r, -d);
  s.lineTo(w - r, -d);
  s.absarc(w - r, -d + r, r, -Math.PI / 2, 0, false);
  s.lineTo(w, -r);
  s.absarc(w - r, -r, r, 0, Math.PI / 2, false);
  s.lineTo(r, 0);
  s.absarc(r, -r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(0, -d + r);
  s.absarc(r, -d + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

/** A sheet lying on the ground that shows only the shadows falling on it. */
export function shadowCatcher(geometry: PlaneGeometry | ShapeGeometry, opacity: number): Mesh {
  const m = new Mesh(geometry, new ShadowMaterial({ color: "#0b1220", opacity }));
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true;
  return m;
}

/** The slab's own shadow on the page: a blurred rectangle, a little lower and to the right of it (the light is up and to the left). */
function pageShadow(w: number, d: number): Mesh {
  const pad = 40;
  const k = 1.5;
  const c = document.createElement("canvas");
  c.width = Math.round((w + 2 * pad) * k);
  c.height = Math.round((d + 2 * pad) * k);
  const ctx = c.getContext("2d")!;
  // shadowBlur only blurs the shadow, so the rectangle is drawn far off the canvas and its shadow cast back in
  const far = c.width * 3;
  ctx.shadowColor = "rgba(30, 24, 18, 0.55)";
  ctx.shadowBlur = 26 * k;
  ctx.shadowOffsetX = far;
  ctx.fillRect(pad * k - far, pad * k, w * k, d * k);
  const m = new Mesh(new PlaneGeometry(w + 2 * pad, d + 2 * pad), new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(w / 2 + 6, -SLAB - 1, d / 2 + 6);
  m.renderOrder = -2;
  return m;
}

/** Adds the slab and the ground on it. Returns the light that comes up on the ground as the scene rises. */
function addGround(group: Group, scene: Scene) {
  const { w, h: d } = scene.area;
  const shape = outline(w, d);

  const slab = new Mesh(
    new ExtrudeGeometry(shape, { depth: SLAB, bevelEnabled: false, curveSegments: 10 }),
    new MeshLambertMaterial({ color: "#d8d2c6" })
  );
  slab.rotation.x = -Math.PI / 2;
  slab.position.y = -SLAB - 0.4; // (its top is just under the ground)
  group.add(slab);

  const tex = new CanvasTexture(paintGround(scene, GROUND_SCALE));
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.anisotropy = 8;
  const flat = new ShapeGeometry(shape, 10);
  const { position, uv } = flat.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) / w, 1 + position.getY(i) / d);
  const ground = new Mesh(flat, new MeshBasicMaterial({ map: tex }));
  ground.rotation.x = -Math.PI / 2;
  group.add(ground);

  const catcher = shadowCatcher(flat.clone(), 0.38);
  catcher.position.y = 0.05;
  const glow = new Mesh(flat.clone(), new MeshBasicMaterial({ color: "#fff3d6", transparent: true, opacity: 0, depthWrite: false }));
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = 0.1; // (over the catcher, and under a floor sheet: see `shadowSheet`)
  glow.renderOrder = 1;
  group.add(catcher, glow, pageShadow(w, d));
  return glow;
}

function modelOf(p: Prop): Group {
  const id = p.sprite;
  const w = p.solid?.kind === "rect" ? p.solid.w : 0;
  const d = p.solid?.kind === "rect" ? p.solid.h : 0;
  return constructionModel(id, w, d, p) ?? ftcModel(id, w, d) ?? dtcModel(id) ?? taModel(id) ?? uavModel(id, w, d, p) ?? createModel(id, p.solid);
}

/** Gives the model the part it plays in its scene, if it has one. Returns whether it does. */
function attach(model: Group, p: Prop): boolean {
  if (p.drive) attachLap(model, p.drive);
  else if (p.errand) attachErrand(model, p.errand, Math.PI / 2); // (he stops facing south, toward the grill)
  else if (p.cycle) attachCycle(model, p.cycle);
  else if (p.ppCycle) attachPowerPlay(model, p.ppCycle);
  else if (p.csCycle) attachCenterStage(model, p.csCycle);
  else if (p.flight) attachFlight(model, p.flight);
  else if (p.scout) attachScout(model, p.scout);
  else if (p.medic) attachMedic(model, p.medic);
  else if (p.uav) attachUav(model, p.uav);
  else return false;
  return true;
}

export function buildTile(projectId: string): Tile {
  if (variantOf(projectId) === "dtc") resetDtc();
  const scene = buildScene(projectId, variantOf(projectId), 0, 0);
  const group = new Group();
  const tile: Tile = { group, w: scene.area.w, d: scene.area.h, height: scene.height ?? 40, animators: [] };
  const glow = addGround(group, scene);
  const standing: { model: Object3D; y: number }[] = []; // all that rises, and how high it is at rest

  const still: { model: Object3D; matrix: Matrix4 }[] = []; // props that never change, to be joined into one group (below)
  for (const p of scene.props) {
    const model = modelOf(p);
    bakeStatic(model);
    // x, y is a prop's bottom centre; with an angle it is its centre
    let z = p.y - 2;
    if (p.angle !== undefined) z = p.y;
    else if (p.solid?.kind === "rect") z = p.y - p.solid.h / 2;
    else if (p.solid?.kind === "circle") z = p.y - p.solid.r;
    model.position.set(p.x, p.elevation ?? 0, z);
    if (p.angle !== undefined) model.rotation.y = -p.angle;
    model.scale.setScalar(VISUAL_SCALE[p.sprite.split("-")[0]] ?? 1);

    if (!attach(model, p) && canJoinAcross(model)) {
      model.updateMatrix();
      still.push({ model, matrix: model.matrix.clone() });
      continue;
    }
    // (a floor sheet over the ground hides the ground's catcher, so it carries its own)
    const sheet = model.userData.shadowSheet as { w: number; d: number; y: number } | undefined;
    if (sheet) {
      const catcher = shadowCatcher(new PlaneGeometry(sheet.w, sheet.d), 0.38);
      catcher.position.y = sheet.y + 0.02;
      model.add(catcher);
    }
    if (typeof model.userData.drive === "function") {
      tile.drive = model.userData.drive;
      tile.driving = model.userData.driving;
    }
    model.traverse((o) => {
      if (typeof o.userData.animate === "function") tile.animators.push(o.userData.animate);
    });
    group.add(model);
    standing.push({ model, y: model.position.y });
  }
  if (still.length) {
    const joined = joinAcross(still).group;
    group.add(joined);
    standing.push({ model: joined, y: 0 });
  }
  tile.rise = (amount) => {
    for (const { model, y } of standing) model.position.y = y + amount * LIFT;
    glow.visible = amount > 0;
    glow.material.opacity = Math.min(1, amount) * GLOW;
  };
  return tile;
}
