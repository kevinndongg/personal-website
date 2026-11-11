// The hover glow for a model that has none of its own (the car has one built into its model, see `formulaModel` in models.ts): the
// model lights up from within and a soft halo comes up on the floor under it, and a box a little bigger than the model is added as the
// place to hover and click, so that a thin arm or wheel is not fiddly to hit. `model.userData.setGlow(amount, t)` draws it, `amount` 0..1;
// whatever drives the model decides when (see robotvisit.ts, which brings it up while a robot is parked and hovered).
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  type Group,
  type Material,
} from "three";
import { canvasOf } from "./models";

interface Lit extends Material {
  emissive: { set(color: string): void };
  emissiveIntensity: number;
  clone(): this;
}

export function addHoverGlow(model: Group, halo: { w: number; d: number }, hit: { w: number; h: number; d: number }) {
  // The model's own copies of its materials (the cached ones are shared with other props, and with the other robots), so that it alone lights up.
  const own = new Map<Material, Lit>();
  model.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh || Array.isArray(m.material) || !("emissive" in m.material)) return;
    let copy = own.get(m.material);
    if (!copy) own.set(m.material, (copy = (m.material as unknown as Lit).clone()));
    m.material = copy as unknown as Material;
  });
  const lit = [...own.values()];

  const [canvas, ctx] = canvasOf(128, 128);
  const fade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, "rgba(255,217,166,1)");
  fade.addColorStop(0.55, "rgba(255,217,166,0.55)");
  fade.addColorStop(1, "rgba(255,217,166,0)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 128, 128);
  const haloMat = new MeshBasicMaterial({ map: new CanvasTexture(canvas), transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
  const glow = new Mesh(new PlaneGeometry(halo.w, halo.d), haloMat);
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = 0.2;
  glow.renderOrder = 1;
  glow.userData.noPick = true; // (never something to click: the hit box is the click area)
  glow.visible = false;
  model.add(glow);

  const box = new Mesh(new BoxGeometry(hit.w, hit.h, hit.d), new MeshBasicMaterial({ visible: false }));
  box.position.y = hit.h / 2;
  model.add(box);

  model.userData.setGlow = (amount: number, t: number) => {
    for (const m of lit) {
      m.emissive.set("#ff9a70");
      m.emissiveIntensity = amount * 0.45;
    }
    haloMat.opacity = amount * (0.55 + 0.15 * Math.sin(t * 4));
    glow.visible = amount > 0.001;
  };
}
