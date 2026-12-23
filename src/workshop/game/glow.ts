// A box a little bigger than a model, added as the place to hover and press it, so that a thin arm or wheel is not fiddly to hit. It is never
// drawn, but rays still hit it (the formula car has one of its own, built into its model in models.ts).
import { BoxGeometry, Mesh, MeshBasicMaterial, type Group } from "three";

export function addHitBox(model: Group, hit: { w: number; h: number; d: number }) {
  const box = new Mesh(new BoxGeometry(hit.w, hit.h, hit.d), new MeshBasicMaterial({ visible: false }));
  box.position.y = hit.h / 2;
  model.add(box);
}
