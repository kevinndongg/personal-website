// Renders the vehicles round the welcome to the pictures the home page shows (src/assets/vehicles/), from the same models as the 3D
// scenes. Run it again after changing one of those models, or where it stands, its size or its heading in src/game/vehicles.ts:
//
//   node scripts/render-vehicles.mjs [path/to/chrome]
//
// It draws them in a headless Chrome with a profile of its own. Each vehicle has a picture of itself and one of its shadow on the
// ground, so that no shadow lies over the vehicle next to it. boxes.json says where each picture goes, in units from its spot.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import sharp from "sharp";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "src/assets/vehicles");
const CHROME = process.argv[2] ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const SHARP = 8; // pixels a unit in the pictures (they are drawn at twice that)

const code = `
import * as T from "three";
import { bakeStatic } from "./src/game/bake";
import { csRobotModel } from "./src/game/ftccsrobot";
import { ppRobotModel } from "./src/game/ftcpprobot";
import { robotModel } from "./src/game/ftcrobot";
import { PP } from "./src/game/ftcfield";
import { STOW } from "./src/game/ppcycle";
import { formulaModel } from "./src/game/models";
import { shadowCatcher } from "./src/game/tile";
import { droneModel } from "./src/game/uavmodels";
import { DRONE, MOVERS, WELCOME_TILT } from "./src/game/vehicles";
T.ColorManagement.enabled = false;
const make = { car: formulaModel, "power-play": ppRobotModel, "into-the-deep": robotModel, "center-stage": csRobotModel, drone: () => droneModel({ calmProps: true }) };
const W = 240, H = 200, PX = ${2 * SHARP}; // what is drawn round a spot, in units
// (the camera, the light and the renderer are as in src/game/stage.ts)
const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.outputColorSpace = T.LinearSRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
renderer.setClearColor(0, 0);
renderer.setSize(W * PX, H * PX, false);
const scene = new T.Scene();
const sun = new T.DirectionalLight("#ffe7c6", 2.5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.radius = 3.2;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.6;
const R = 325; // (that of a common window, so the shadows are as soft as the live drone's)
sun.position.set(-300, 330, 250).normalize().multiplyScalar(R + 400);
Object.assign(sun.shadow.camera, { left: -R, bottom: -R, right: R, top: R, near: 100, far: 2 * R + 800 });
sun.shadow.camera.updateProjectionMatrix();
const floor = shadowCatcher(new T.PlaneGeometry(1600, 1600), 0.2);
scene.add(new T.HemisphereLight("#e6edff", "#a89c88", 1.15), new T.AmbientLight("#ffffff", 0.3), sun, sun.target, floor);
const camera = new T.OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, 1, 3000);
camera.position.set(0, Math.sin(WELCOME_TILT), Math.cos(WELCOME_TILT)).multiplyScalar(1500);
camera.lookAt(0, 0, 0);
const models = MOVERS.map((m) => {
  const model = make[m.name]();
  bakeStatic(model);
  const holder = new T.Group();
  holder.add(model);
  holder.position.set(m.dx * m.scale, m.name === "drone" ? DRONE.height : 0, m.dz * m.scale);
  holder.rotation.y = -m.heading;
  holder.scale.setScalar(m.scale);
  holder.visible = false;
  // (its arm put away with a cone, as it drives with one in its own scene)
  if (m.name === "power-play") model.userData.pose({ lift: STOW, yaw: 0, tilt: PP.tilt, twist: 0, claw: 0, carrying: true });
  if (m.name === "drone") {
    model.userData.setFlight({ alt: 0, power: 1, alert: 0, dt: 0, t: 0 });
    // (its blades are not in the picture: the page turns them. They are what is see-through in their color.)
    let blades = 0;
    model.traverse((o) => { if (o.isMesh && o.material.transparent && o.material.color.getHexString() === "1b1b22") { o.visible = false; blades++; } });
    if (blades !== 4) throw new Error("the drone has " + blades + " blades");
  }
  scene.add(holder);
  return holder;
});
setTimeout(() => { // (once the pictures on them have loaded)
  const pictures = {};
  const snap = (name) => { renderer.render(scene, camera); pictures[name] = renderer.domElement.toDataURL(); };
  models.forEach((model, i) => {
    model.visible = true;
    floor.visible = false;
    snap(MOVERS[i].name);
    floor.visible = true;
    model.traverse((o) => { for (const mat of [o.material ?? []].flat()) if (o.isMesh) mat.userData.was = [mat.colorWrite, mat.depthWrite]; });
    model.traverse((o) => { for (const mat of [o.material ?? []].flat()) if (o.isMesh) mat.colorWrite = mat.depthWrite = false; });
    snap(MOVERS[i].name + "-shadow");
    model.traverse((o) => { for (const mat of [o.material ?? []].flat()) if (o.isMesh) [mat.colorWrite, mat.depthWrite] = mat.userData.was; });
    model.visible = false;
  });
  const pre = document.createElement("pre");
  pre.id = "out";
  pre.textContent = JSON.stringify({ W, H, PX, pictures });
  document.body.replaceChildren(pre);
}, 1500);
`;

const pictures = {
  name: "pictures",
  setup: (b) =>
    b.onLoad({ filter: /\.(png|jpg)$/ }, ({ path }) => ({
      contents: `export default { src: "data:image/png;base64,${readFileSync(path).toString("base64")}" }`,
    })),
};
const bundle = await build({ stdin: { contents: code, resolveDir: ROOT, loader: "ts" }, bundle: true, write: false, format: "iife", plugins: [pictures] });

const tmp = mkdtempSync(join(tmpdir(), "vehicles-"));
let page;
try {
  writeFileSync(join(tmp, "page.html"), `<!doctype html><meta charset="utf-8"><body><script src="page.js"></script>`);
  writeFileSync(join(tmp, "page.js"), bundle.outputFiles[0].text);
  const run = spawnSync(
    CHROME,
    ["--headless=new", `--user-data-dir=${join(tmp, "profile")}`, "--no-first-run", "--enable-unsafe-swiftshader", "--virtual-time-budget=8000", "--dump-dom", pathToFileURL(join(tmp, "page.html")).href],
    { encoding: "utf8", maxBuffer: 1 << 29, timeout: 90_000 }
  );
  page = run.stdout?.match(/<pre id="out">(.*?)<\/pre>/s)?.[1];
  if (!page) throw new Error(`nothing was drawn: ${run.error ?? run.stderr}`);
} finally {
  rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}

const { W, H, PX, pictures: drawn } = JSON.parse(page);
mkdirSync(OUT, { recursive: true });
const boxes = {};
for (const [name, url] of Object.entries(drawn)) {
  const png = Buffer.from(url.split(",")[1], "base64");
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let [x0, y0, x1, y1] = [info.width, info.height, 0, 0];
  for (let y = 0; y < info.height; y++)
    for (let x = 0; x < info.width; x++)
      if (data[4 * (y * info.width + x) + 3]) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x + 1);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y + 1);
      }
  if (x1 <= x0) throw new Error(`${name} came out empty`);
  if (!x0 || !y0 || x1 === info.width || y1 === info.height) throw new Error(`${name} is cut off: draw more round it`);
  // (even, to halve well)
  x0 -= x0 % 2;
  y0 -= y0 % 2;
  x1 += x1 % 2;
  y1 += y1 % 2;
  await sharp(png)
    .extract({ left: x0, top: y0, width: x1 - x0, height: y1 - y0 })
    .resize((x1 - x0) / 2)
    .webp({ quality: 88, alphaQuality: 95, effort: 6 })
    .toFile(join(OUT, `${name}.webp`));
  boxes[name] = { x: x0 / PX - W / 2, y: y0 / PX - H / 2, w: (x1 - x0) / PX, h: (y1 - y0) / PX };
}
writeFileSync(join(OUT, "boxes.json"), JSON.stringify(boxes, null, 2) + "\n");
console.log(boxes);
