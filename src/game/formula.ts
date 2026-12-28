// The CMR formula car: a red body with a white stripe down each side, on a grey floor edged in red, with wings of the same grey.
import { BufferAttribute, BufferGeometry, CylinderGeometry, Group, Quaternion, Vector3 } from "three";
import type { Mesh } from "three";
import { box, mesh, toon } from "./models";

const RED = "#d02a2c";
const WHITE = "#f4f4f4";
const GREY = "#3f424c"; // both wings, the floor and the foot of the body: light enough to show on the garage's floor and against the tires
const BLACK = "#1b1b22";
const HUB = "#aab0bc";

type P = [number, number, number];
type XY = [number, number]; // a point in the side view

/** Flat faces in one colour, each a convex outline that runs counterclockwise seen from outside. */
function facets(color: string, faces: P[][]): Mesh {
  const pos: number[] = [];
  for (const f of faces) for (let i = 1; i + 1 < f.length; i++) pos.push(...f[0], ...f[i], ...f[i + 1]);
  const count = pos.length / 3;
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(count * 2), 2));
  g.computeVertexNormals();
  g.setIndex(Array.from({ length: count }, (_, i) => i)); // (indexed like three's own shapes, so that they can be joined)
  return mesh(g, toon(color));
}

/** A plate standing along x: an outline in the side view (counterclockwise), `t` thick across `z`. */
function plate(color: string, outline: XY[], z: number, t: number): Mesh {
  const near = z + t / 2;
  const far = z - t / 2;
  const faces: P[][] = [outline.map(([x, y]): P => [x, y, near]), [...outline].reverse().map(([x, y]): P => [x, y, far])];
  outline.forEach(([x, y], i) => {
    const [u, v] = outline[(i + 1) % outline.length];
    faces.push([
      [x, y, near],
      [x, y, far],
      [u, v, far],
      [u, v, near],
    ]);
  });
  return facets(color, faces);
}

function rod(a: P, b: P, r: number, color: string): Mesh {
  const from = new Vector3(...a);
  const along = new Vector3(...b).sub(from);
  const m = mesh(new CylinderGeometry(r, r, along.length(), 6), toon(color));
  m.position.copy(from).addScaledVector(along, 0.5);
  m.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), along.normalize()));
  return m;
}

/** The body's cross-sections, nose to tail: x, half width at the side and at the top, and the heights at which it goes from its foot
 *  to the red, to the white stripe, to the red over the top, and to the top itself. */
const BODY: { x: number; side: number; top: number; y: [number, number, number, number, number] }[] = [
  { x: 22.6, side: 1.3, top: 0.7, y: [1.6, 2, 2.7, 3, 3.3] },
  { x: 20, side: 2.3, top: 1.3, y: [1.3, 2, 3.6, 4.3, 4.7] },
  { x: 16, side: 2.9, top: 1.6, y: [1.2, 2.2, 4.6, 5.5, 5.9] },
  { x: 11, side: 3.3, top: 1.8, y: [1.2, 2.2, 5.2, 6.3, 6.7] },
  { x: 6, side: 3.6, top: 2.1, y: [1.2, 2.1, 5.2, 6.4, 6.9] },
  { x: 1, side: 3.8, top: 2.7, y: [1.2, 2, 4.7, 5.9, 6.4] },
  { x: -5, side: 3.8, top: 3, y: [1.2, 2, 4.1, 5, 5.4] },
  { x: -9, side: 3, top: 2.4, y: [1.2, 2, 3.6, 4.4, 4.8] },
];

function body(): Mesh[] {
  const rings = BODY.map(({ x, side, top, y }) => {
    const mix = (k: number) => side + (top - side) * k;
    const half = [side * 0.88, side, mix(0.2), mix(0.55), top].map((w, i): XY => [y[i], w]);
    return [...half.map(([h, w]): P => [x, h, w]), ...half.reverse().map(([h, w]): P => [x, h, -w])]; // up the near side, down the far one
  });
  const bands = [GREY, RED, WHITE, RED, RED, RED, WHITE, RED, GREY, GREY]; // (the last is the underside, which closes its shadow)
  const faces = new Map<string, P[][]>();
  const add = (color: string, face: P[]) => faces.set(color, [...(faces.get(color) ?? []), face]);
  for (let i = 0; i + 1 < rings.length; i++) {
    const front = rings[i];
    const back = rings[i + 1];
    bands.forEach((color, k) => {
      const n = (k + 1) % front.length;
      add(color, [front[k], front[n], back[n], back[k]]);
    });
  }
  add(RED, [...rings[0]].reverse());
  add(GREY, rings[rings.length - 1]);
  return [...faces].map(([color, f]) => facets(color, f));
}

/** The tall rear wing: three planes stepping up toward the back between two big plates, with a red sweep up the plates' lower edges. */
function rearWing(): Group {
  const g = new Group();
  const Z = 8.4;
  const foot: XY[] = [[-21, 13.4], [-18, 10.8], [-14.5, 9], [-11, 8.2], [-7.6, 8.1]]; // the plates' lower edge
  for (const s of [-1, 1]) {
    g.add(plate(GREY, [...foot, [-8.2, 15.4], [-21.4, 16]], s * Z, 0.7));
    const tall = [1.5, 2.1, 2.1, 2.1, 2.1]; // how tall the red is at each point of that edge
    for (let i = 0; i + 1 < foot.length; i++) {
      const [ax, ay] = foot[i];
      const [bx, by] = foot[i + 1];
      const outline: XY[] = [[ax, ay + 0.9], [bx, by + 0.9], [bx, by + 0.9 + tall[i + 1]], [ax, ay + 0.9 + tall[i]]];
      g.add(plate(RED, outline, s * (Z + 0.36), 0.2));
    }
  }
  const plane = (chord: number, x: number, y: number, pitch: number) => {
    const p = new Group();
    p.position.set(x, y, 0);
    p.rotation.z = -pitch;
    p.add(box(chord, 0.6, 2 * Z - 0.7, GREY, 0, 0, 0));
    g.add(p);
    return p;
  };
  plane(6, -11.6, 10, 0.12);
  plane(4, -16, 11.8, 0.5);
  plane(3, -19, 14.2, 0.8).add(box(2.2, 0.7, 2 * Z - 0.72, RED, -0.42, 0, 0));
  for (const z of [-1.8, 1.8]) g.add(rod([-12, 3.8, z], [-12, 10, z], 0.4, BLACK)); // its posts
  const SIZE = 0.85; // smaller than the real one, so that it does not outweigh the body; it shrinks toward the tops of the rear tires
  g.scale.setScalar(SIZE);
  g.position.set(-10 * (1 - SIZE), 8.1 * (1 - SIZE), 0);
  return g;
}

/** The car, nose to +x. */
export function formulaModel(): Group {
  const car = new Group();
  car.add(...body(), rearWing());

  const cockpit = box(6.6, 0.5, 4.4, "#0c0c10", -1.6, 5.75, 0);
  cockpit.rotation.z = 0.165; // (lies along the body's top, which falls toward the back)
  car.add(cockpit);
  car.add(box(7, 3.6, 5, BLACK, -11.6, 1.2, 0)); // behind the body

  // roll hoop
  for (const s of [-1, 1]) car.add(rod([-5.4, 5, s * 2.5], [-5.4, 12, s * 1.3], 0.5, BLACK));
  car.add(rod([-5.4, 12, -1.7], [-5.4, 12, 1.7], 0.5, BLACK));

  // front wing: from just ahead of the tires to just past the tip of the nose, which it lies under
  car.add(box(6.4, 0.6, 18.6, GREY, 20.2, 0.7, 0));
  for (const s of [-1, 1]) car.add(box(6.6, 2.4, 0.8, RED, 20.2, 0.6, s * 9.3));

  for (const s of [-1, 1]) {
    car.add(box(14.4, 0.7, 4.8, GREY, 1.9, 0.8, s * 5.7)); // floor between the wheels, and its red edge
    car.add(box(14.4, 0.8, 1.1, RED, 1.9, 0.8, s * 7.6));
    for (const [x, r, w, z, hub] of [
      [13, 3.3, 3.4, 8.3, 1.5],
      [-10, 3.9, 4.6, 8.6, 1.8],
    ]) {
      const round = (radius: number, width: number, color: string, at: number, sides: number) => {
        const m = mesh(new CylinderGeometry(radius, radius, width, sides), toon(color), x, r, s * at);
        m.rotation.x = Math.PI / 2;
        car.add(m);
      };
      round(r, w, "#1a1a20", z, 14);
      round(hub, 0.4, HUB, z + w / 2 + 0.1, 10);
      car.add(box(1, 0.6, 5, BLACK, x, r - 0.4, s * 4.6)); // axle
    }
  }

  car.position.x = -3; // center the whole model on its footprint
  const g = new Group();
  g.add(car);
  return g;
}
