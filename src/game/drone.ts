import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial } from "three";
import { box } from "./models";

// The quadcopter every scene flies (the title page's too): the airframe alone, on the ground, front to +x. What its camera does (the cone
// of light over the UAV pad, the beam the triage drone locks on with) belongs to the scene's own model, which also sets how it is lifted.

const DARK = "#2c2f38";
const BLACK = "#1b1b22";
const ORANGE = "#ff7a1a"; // the plate and the blades' tips: they show over pale ground and pale wreckage alike

/** Where its lens is (its own px, before `scale`): in the middle, under the body. */
export const LENS_Y = 0.85;

export interface Quadcopter {
  /** Everything that flies: lift this. */
  rig: Group;
  /** The four rotors' pivots, which the scene's model has to say move (see bake.ts). */
  pivots: Group[];
  /** The lens under it, which is lit in the colour of what it sees. */
  lens: MeshBasicMaterial;
  /** Turns the rotors for `dt` seconds at `power` (0 .. 1). */
  turn: (dt: number, power: number) => void;
}

/**
 * The airframe, `scale` times its size. Its blades are orange-tipped and fast; with `calmProps` they fade into a soft blur instead, for
 * where it hovers large beside text.
 */
export function quadcopter(scale: number, calmProps = false): Quadcopter {
  const rig = new Group();
  rig.scale.setScalar(scale);

  for (const z of [-3.6, 3.6]) {
    rig.add(box(9, 0.6, 0.8, DARK, 0, 0, z)); // the skids
    for (const x of [-2.8, 2.8]) rig.add(box(0.7, 2.4, 0.7, DARK, x, 0.6, z));
  }
  rig.add(box(7.4, 2.4, 5.4, "#f1f3f7", 0, 2.8, 0));
  rig.add(box(4.6, 0.6, 4.6, ORANGE, 0, 5.2, 0));
  rig.add(box(2.4, 1.8, 2.4, "#16161d", 0, 1, 0)); // the camera, looking down
  const lens = new MeshBasicMaterial({ color: "#7fe8ff" });
  const glass = new Mesh(new BoxGeometry(1.2, 0.4, 1.2), lens);
  glass.position.set(0, LENS_Y, 0);
  rig.add(glass);
  rig.add(box(0.9, 0.8, 0.9, "#3dff8a", 3.2, 5.6, 0)); // front light
  rig.add(box(0.9, 0.8, 0.9, "#ff3b30", -3.2, 5.6, 0)); // rear light
  for (const rot of [Math.PI / 4, -Math.PI / 4]) {
    const arm = box(17, 0.7, 1, "#3d4048", 0, 3.8, 0);
    arm.rotation.y = rot;
    rig.add(arm);
  }
  const pivots: Group[] = [];
  const discs: MeshBasicMaterial[] = [];
  // the calm props: plain dark blades that fade into the blur as they get going. At speed only a faint one is left, turning slowly, so it doesn't flicker
  const bladeMat = new MeshBasicMaterial({ color: BLACK, transparent: true, depthWrite: false });
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      rig.add(box(1.8, 1.6, 1.8, BLACK, sx * 6, 3.8, sz * 6));
      const pivot = new Group();
      pivot.position.set(sx * 6, 5.6, sz * 6);
      if (calmProps) {
        const blade = box(8, 0.2, 0.9, bladeMat, 0, 0, 0);
        blade.castShadow = false; // (a shadow doesn't fade with it)
        pivot.add(blade);
      } else {
        pivot.add(box(8, 0.2, 0.9, BLACK, 0, 0, 0));
        for (const end of [-1, 1]) pivot.add(box(1.8, 0.25, 1.3, ORANGE, end * 3.1, 0, 0));
      }
      const mat = new MeshBasicMaterial({ color: "#16161d", transparent: true, opacity: 0.1, depthWrite: false });
      pivot.add(new Mesh(new CylinderGeometry(4, 4, 0.1, calmProps ? 32 : 14), mat));
      rig.add(pivot);
      pivots.push(pivot);
      discs.push(mat);
    }

  let spin = 0;
  const turn = (dt: number, power: number) => {
    spin += dt * power * (calmProps ? 3.5 : 50);
    pivots.forEach((p, i) => (p.rotation.y = spin * (i % 3 === 0 ? 1 : -1) + i));
    for (const m of discs) m.opacity = 0.08 + (calmProps ? 0.14 : 0.22) * power;
    bladeMat.opacity = 1 - 0.86 * power;
  };
  return { rig, pivots, lens, turn };
}
