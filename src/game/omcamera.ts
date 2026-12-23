// The photography section's scene: an Olympus OM-1 (the 1970s film SLR) standing on the page with its strap behind it. Its
// advance lever winds on to the next photo and its rewind knob goes back: the page puts a button over each (`spots`), and tells
// the camera which way it went (`wind`).
import {
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  MeshBasicMaterial,
  Mesh,
  PlaneGeometry,
  Shape,
  Vector3,
} from "three";
import type { MeshToonMaterial } from "three";
import { bakeStatic, markMoving } from "./bake";
import { box, mesh, toon } from "./models";
import { shadowCatcher } from "./tile";
import type { Tile } from "./tile";

const SILVER = "#c3c7cf";
const SILVER_DARK = "#9ea3ad";
const BLACK = "#1b1c20";
const LEATHER = "#6b4425";
const AMBER = new Color("#d99a45"); // what the controls light up in

const BODY_X = -6; // the body's centre; the lens sticks out in front of it (toward +x)
const LEVER_REST = -2.1; // the lever's turn at rest, tucked in over the top plate (0: out to the side of the body)
const LEVER_AT = new Vector3(BODY_X - 2, 24.2, 15.5);
const KNOB_AT = new Vector3(BODY_X - 2, 25.4, -17);

// one stroke of the lever, in seconds: out, a moment there, and back
const OUT = 0.2;
const HOLD = 0.27;
const BACK = 0.55;

const smooth = (u: number) => {
  const k = Math.min(1, Math.max(0, u));
  return k * k * (3 - 2 * k);
};

/** A slab with rounded corners, `d` deep (x), `w` wide (z) and `h` tall, standing on y. */
function rounded(d: number, h: number, w: number, r: number, color: string, y: number): Mesh {
  const [a, b] = [d / 2, w / 2];
  const s = new Shape();
  s.moveTo(-a + r, -b);
  s.absarc(a - r, -b + r, r, -Math.PI / 2, 0, false);
  s.absarc(a - r, b - r, r, 0, Math.PI / 2, false);
  s.absarc(-a + r, b - r, r, Math.PI / 2, Math.PI, false);
  s.absarc(-a + r, -b + r, r, Math.PI, Math.PI * 1.5, false);
  const geo = new ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 12 });
  geo.rotateX(-Math.PI / 2);
  return mesh(geo, toon(color), BODY_X, y, 0);
}

/** A ring or barrel of the lens: a cylinder along +x, centred on x. */
function ring(r: number, len: number, color: string, x: number): Mesh {
  const m = mesh(new CylinderGeometry(r, r, len, 72), toon(color), x, 12, 0);
  m.rotation.z = Math.PI / 2;
  return m;
}

function buildCamera() {
  const g = new Group();
  g.add(rounded(16.4, 1.6, 44.4, 4.2, SILVER_DARK, 0));
  g.add(rounded(16, 17.4, 44, 4, BLACK, 1.6));
  g.add(rounded(16.4, 5, 44.4, 4.2, SILVER, 19));
  g.add(box(0.3, 13, 33, "#26272c", BODY_X + 8.05, 3.8, 0)); // the leatherette on the front

  // the prism hump, narrower toward the top, with its name plate
  const hump = new Shape();
  hump.moveTo(-7.6, 0);
  hump.lineTo(7.6, 0);
  hump.lineTo(4.8, 5.4);
  hump.lineTo(-4.8, 5.4);
  const humpGeo = new ExtrudeGeometry(hump, { depth: 14, bevelEnabled: false });
  humpGeo.rotateY(Math.PI / 2);
  g.add(mesh(humpGeo, toon(SILVER), BODY_X - 7, 24, 0));
  g.add(box(0.4, 1.8, 8.4, "#15161a", BODY_X + 7.1, 25.4, 0));

  // the strap: down from a lug on each side, and round behind in a loose loop
  for (const side of [-1, 1]) {
    g.add(box(2.2, 2.4, 1.4, SILVER_DARK, BODY_X, 20, side * 22.7));
    g.add(box(3, 20, 0.7, LEATHER, BODY_X, 0.4, side * 23.4));
  }
  const half = [[-6, -24], [-12, -26.5], [-21, -26], [-29, -20], [-34, -11]];
  const line = [...half, [-36, 0], ...[...half].reverse().map(([x, z]) => [x, -z])];
  const points = new CatmullRomCurve3(line.map(([x, z]) => new Vector3(x, 0, z))).getSpacedPoints(64);
  for (let i = 1; i < points.length; i++) {
    const [p, q] = [points[i - 1], points[i]];
    const piece = box(p.distanceTo(q) + 0.35, 0.6, 3, LEATHER, (p.x + q.x) / 2, 0.1, (p.z + q.z) / 2);
    piece.rotation.y = -Math.atan2(q.z - p.z, q.x - p.x);
    g.add(piece);
  }

  // the lens
  g.add(ring(11, 1.6, SILVER, 2.8)); // mount
  g.add(ring(10.2, 3, "#2a2b30", 5.1)); // shutter speeds
  for (const x of [4.2, 5.1, 6]) g.add(ring(10.5, 0.45, SILVER_DARK, x));
  g.add(ring(9, 9, BLACK, 10.9)); // barrel
  g.add(ring(9.7, 5, "#26272c", 10.5)); // focus
  g.add(ring(9.3, 1.2, SILVER, 15.6)); // front rim
  g.add(ring(8, 0.5, BLACK, 16.1));
  g.add(ring(6.6, 0.5, "#1d3550", 16.3)); // glass
  const glint = new Mesh(new PlaneGeometry(2.2, 7), new MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.22, depthWrite: false }));
  glint.rotation.set(0.5, Math.PI / 2, 0, "YXZ");
  glint.position.set(16.65, 13.6, 2.4);
  g.add(glint);

  // the controls on top: the shutter button, the rewind knob (a dark bar across it shows it turn) and the advance lever
  const lit = (color: string) => toon(color).clone(); // (their own materials: they light up)
  g.add(mesh(new CylinderGeometry(2.1, 2.1, 0.6, 32), toon(SILVER_DARK), BODY_X + 3, 24.2, 11));
  g.add(mesh(new CylinderGeometry(1.4, 1.4, 1.6, 32), toon("#c0392c"), BODY_X + 3, 24.8, 11));
  const knobSilver = lit(SILVER_DARK);
  const knob = new Group();
  knob.position.copy(KNOB_AT);
  knob.add(mesh(new CylinderGeometry(3.4, 3.4, 2.6, 48), knobSilver));
  knob.add(box(1, 0.4, 5.8, "#15161a", 0, 1.2, 0));
  g.add(knob);
  const leverSilver = lit("#dfe2e8");
  const lever = new Group();
  lever.position.copy(LEVER_AT);
  lever.rotation.y = LEVER_REST;
  lever.add(box(2.2, 0.8, 11, leverSilver, 0, 0, 5.5));
  lever.add(box(3.2, 1.4, 3.4, leverSilver, 0, -0.1, 11));
  lever.add(mesh(new CylinderGeometry(1.9, 1.9, 1.4, 32), leverSilver));
  g.add(lever);

  markMoving(g, knob, lever);
  bakeStatic(g);
  return { g, knob, lever, knobSilver, leverSilver };
}

export function buildCameraTile(): Tile {
  const { g, knob, lever, knobSilver, leverSilver } = buildCamera();
  // the room it is framed in; it stands with its lens to the right, toward the photo
  const w = 54;
  const d = 34;
  const group = new Group();
  const floor = shadowCatcher(new PlaneGeometry(500, 500), 0.24);
  floor.position.set(w / 2, 0, d / 2);
  g.rotation.y = -Math.PI / 2 + (40 * Math.PI) / 180;
  g.position.set(w / 2 + 5, 0, d / 2 + 3); // (off the middle, to make room for the strap behind it)
  group.add(floor, g);

  const controls = {
    lever: { material: leverSilver, base: leverSilver.color.clone(), glow: 0 },
    knob: { material: knobSilver, base: knobSilver.color.clone(), glow: 0 },
  };
  const light = (c: { material: MeshToonMaterial; base: Color }, amount: number) => {
    c.material.color.copy(c.base).lerp(AMBER, amount);
    c.material.emissive.copy(AMBER).multiplyScalar(0.35 * amount);
  };

  let now = 0;
  let strokeAt = -Infinity; // when the lever's last stroke began
  let out = 0; // how far out the lever is, 0..1
  let turns = 0; // how many times round the knob has been asked to go
  let hovered: string | undefined;
  let used = false;

  const animate = ({ t }: { t: number }) => {
    const dt = Math.max(0, t - now);
    now = t;
    const s = t - strokeAt;
    const target = s < HOLD ? smooth(s / OUT) : 1 - smooth((s - HOLD) / (BACK - HOLD));
    out += (target - out) * (1 - Math.exp(-dt * 40)); // (so that a stroke begun in the middle of another does not jump)
    lever.rotation.y = LEVER_REST * (1 - out);
    knob.rotation.y += (-turns * 2 * Math.PI - knob.rotation.y) * (1 - Math.exp(-dt * 9));
    // until one of them has been used, the lever glows now and then, to say that it can be
    const offer = used ? 0 : 0.7 * Math.pow(0.5 - 0.5 * Math.cos(t * 2.4), 2);
    for (const [name, c] of Object.entries(controls)) {
      const lit = Math.max(hovered === name ? 1 : 0, name === "lever" ? offer : 0);
      c.glow = t > 0 ? c.glow + (lit - c.glow) * (1 - Math.exp(-dt * 12)) : lit;
      light(c, c.glow);
    }
  };

  // where the buttons go: over the middle of the lever at rest, and over the knob
  g.updateMatrixWorld(true);
  const along = new Vector3(Math.sin(LEVER_REST), 0, Math.cos(LEVER_REST)).multiplyScalar(6);
  const spots = {
    lever: { at: LEVER_AT.clone().add(along).applyMatrix4(g.matrixWorld), r: 7.5 },
    knob: { at: KNOB_AT.clone().applyMatrix4(g.matrixWorld), r: 5.5 },
  };

  return {
    group,
    w,
    d,
    height: 40,
    base: 0,
    tilt: (40 * Math.PI) / 180,
    animators: [animate],
    spots,
    wind(direction) {
      used = true;
      if (direction > 0) strokeAt = now;
      else turns++;
    },
    hover(name) {
      hovered = name;
    },
  };
}
