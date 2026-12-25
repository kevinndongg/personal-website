// Renders the vehicles round the welcome to the pictures the home page shows (src/assets/vehicles/), from the same models as the 3D
// scenes. Run it again after changing one of those models, or where it stands, its size or its heading in src/game/vehicles.ts:
//
//   node scripts/render-vehicles.mjs [path/to/chrome]
//
// It draws them in a headless Chrome with a profile of its own. Each vehicle has a picture of itself and one of its shadow on the
// ground, so that no shadow lies over the vehicle next to it. boxes.json says where each picture goes, in units from its spot.
//
// The Into the Deep robot is the one that does something once it is there: it picks up a block. It has a picture from before (-ready) and
// one from after, both with its shadow, one of the block on the floor (block), and pickup.webp and .json: what changes in between, frame by frame.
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
const FPS = 30; // of the pickup
const TILE = 32; // pixels: its frames are kept in tiles of this size

const code = `
import * as T from "three";
import { bakeStatic } from "./src/game/bake";
import { csRobotModel } from "./src/game/ftccsrobot";
import { ppRobotModel } from "./src/game/ftcpprobot";
import { ARM, HEAD, STOWED, robotModel } from "./src/game/ftcrobot";
import { PP } from "./src/game/ftcfield";
import { STOW } from "./src/game/ppcycle";
import { box, formulaModel } from "./src/game/models";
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
// ---- the pickup, in the robot's own frame (px: see ftcrobot.ts)
const YELLOW = "#f2c230";
const OUT = 6; // how far the slide is out as it drives in, with the head clear of the bumper to come down...
const REACH = 8.2; // ...and to push the scoop under the block
const WRIST = HEAD.drop + 0.2; // how high the wrist is with the scoop on the floor
const low = (extend) => Math.asin((WRIST - ARM.y) / (ARM.base + extend));
const tip = ARM.x + Math.cos(low(REACH)) * (ARM.base + REACH) + 4.6; // where the middle of a block at the tip of the scoop is
const block = box(1.6, 1.6, 3.8, YELLOW, tip, 0, 0);
const robotAt = MOVERS.findIndex((m) => m.name === "into-the-deep");
const robot = models[robotAt].children[0];
models[robotAt].add(block);
const PICKED = 0.6; // s: when the block is at the tip of the scoop
const SECONDS = 2;
const SHOW = { pitch: 1.05, head: 0.25 }; // how it holds the block up in the end
const smooth = (u) => { const k = Math.min(1, Math.max(0, u)); return k * k * (3 - 2 * k); };
const during = (t, from, to) => smooth((t - from) / (to - from));
function pickup(t) {
  const down = during(t, 0, 0.32) - during(t, 0.9, 1.2);
  const extend = OUT + (REACH - OUT) * during(t, 0.28, PICKED) - REACH * during(t, 1.1, 1.6);
  const carrying = t >= PICKED;
  robot.userData.pose({
    pitch: low(extend) * down + SHOW.pitch * during(t, 1.4, 1.85),
    extend,
    head: STOWED.head * (1 - down) - (STOWED.head - SHOW.head) * during(t, 1.6, SECONDS),
    roll: 0,
    spin: -14 * Math.min(t, 1),
    carrying,
    carryColor: YELLOW,
    slide: during(t, PICKED, 0.92),
  });
  block.visible = !carrying;
  block.position.y = 0.8 + 0.55 * during(t, PICKED - 0.12, PICKED); // (up onto the scoop)
}
pickup(0);
block.visible = false;

setTimeout(() => { // (once the pictures on them have loaded)
  const pictures = {};
  const snap = (name) => { renderer.render(scene, camera); pictures[name] = renderer.domElement.toDataURL(); };
  models.forEach((model, i) => {
    if (i === robotAt) return;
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
  // what is drawn of the pickup: a part of the same picture
  const part = { x: 90 * PX, y: 40 * PX, w: 135 * PX, h: 115 * PX };
  camera.setViewOffset(W * PX, H * PX, part.x, part.y, part.w, part.h);
  renderer.setSize(part.w, part.h, false);
  const holder = models[robotAt];
  holder.visible = true;
  const frames = [];
  for (let n = 0; n <= Math.round(SECONDS * ${FPS}); n++) {
    pickup(n / ${FPS});
    renderer.render(scene, camera);
    frames.push(renderer.domElement.toDataURL());
  }
  pickup(0);
  block.visible = false;
  renderer.render(scene, camera);
  const ready = renderer.domElement.toDataURL();
  for (const o of holder.children) o.visible = o === block;
  renderer.render(scene, camera);
  const lying = renderer.domElement.toDataURL();
  const pre = document.createElement("pre");
  pre.id = "out";
  pre.textContent = JSON.stringify({ W, H, PX, pictures, part, frames, ready, lying });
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

const { W, H, PX, pictures: drawn, part, frames, ready, lying } = JSON.parse(page);
mkdirSync(OUT, { recursive: true });
const boxes = {};
const png = (url) => Buffer.from(url.split(",")[1], "base64");
for (const [name, url] of Object.entries(drawn)) {
  boxes[name] = await save(name, png(url), { x: 0, y: 0 });
}

/** The box of the pixels of a picture that `is` says are in it. */
function bounds(info, is) {
  let [x0, y0, x1, y1] = [info.width, info.height, 0, 0];
  for (let y = 0; y < info.height; y++)
    for (let x = 0; x < info.width; x++)
      if (is(4 * (y * info.width + x))) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x + 1);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y + 1);
      }
  if (x1 <= x0) throw new Error("a picture came out empty");
  if (!x0 || !y0 || x1 === info.width || y1 === info.height) throw new Error("a picture is cut off: draw more round it");
  // (even, to halve well)
  x0 -= x0 % 2;
  y0 -= y0 % 2;
  x1 += x1 % 2;
  y1 += y1 % 2;
  return { left: x0, top: y0, width: x1 - x0, height: y1 - y0 };
}

/** Saves what there is of a picture (or its `crop`), and says where that goes; it starts at `from` in the whole of what is drawn. */
async function save(name, picture, from, crop) {
  if (!crop) {
    const { data, info } = await sharp(picture).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    crop = bounds(info, (i) => data[i + 3]);
  }
  await sharp(picture)
    .extract(crop)
    .resize(crop.width / 2)
    .webp({ quality: 88, alphaQuality: 95, effort: 6 })
    .toFile(join(OUT, `${name}.webp`));
  return { x: (from.x + crop.left) / PX - W / 2, y: (from.y + crop.top) / PX - H / 2, w: crop.width / PX, h: crop.height / PX };
}

// the pickup: every picture of the robot has the same box, and its frames only what changes in that
{
  const pngs = frames.map(png);
  const raws = await Promise.all(pngs.map((p) => sharp(p).ensureAlpha().raw().toBuffer({ resolveWithObject: true })));
  const { info } = raws[0];
  const all = bounds(info, (i) => raws.some(({ data }) => data[i + 3]));
  boxes["into-the-deep"] = await save("into-the-deep", pngs.at(-1), part, all);
  await save("into-the-deep-ready", png(ready), part, all);
  boxes.block = await save("block", png(lying), part);

  // (Of each frame only the tiles that are not as in the picture from before, side by side in one picture: `tiles` has where each goes.)
  const half = (p) => sharp(p).extract(all).resize(all.width / 2).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { data: before, info: size } = await half(png(ready));
  const across = Math.ceil(size.width / TILE);
  const tiles = [];
  const used = [];
  for (const p of pngs) {
    const { data } = await half(p);
    const changed = [];
    for (let k = 0; k < across * Math.ceil(size.height / TILE); k++) {
      const [left, top] = [(k % across) * TILE, Math.floor(k / across) * TILE];
      const tile = Buffer.alloc(TILE * TILE * 4);
      let other = false;
      for (let y = 0; y < Math.min(TILE, size.height - top); y++)
        for (let x = 0; x < Math.min(TILE, size.width - left); x++) {
          const i = 4 * ((top + y) * size.width + left + x);
          data.copy(tile, 4 * (y * TILE + x), i, i + 4);
          for (let c = 0; c < 4; c++) {
            const [a, b] = [data, before].map((d) => (c === 3 ? d[i + 3] : (d[i + c] * d[i + 3]) / 255));
            if (Math.abs(a - b) > 3) other = true;
          }
        }
      if (!other) continue;
      changed.push(k);
      used.push(tile);
    }
    tiles.push(changed);
  }
  const columns = Math.ceil(Math.sqrt(used.length));
  const sheet = { width: columns * TILE, height: Math.ceil(used.length / columns) * TILE, channels: 4 };
  const pixels = Buffer.alloc(sheet.width * sheet.height * 4);
  used.forEach((tile, n) => {
    for (let y = 0; y < TILE; y++) tile.copy(pixels, 4 * ((Math.floor(n / columns) * TILE + y) * sheet.width + (n % columns) * TILE), 4 * y * TILE, 4 * (y + 1) * TILE);
  });
  await sharp(pixels, { raw: sheet }).webp({ quality: 84, alphaQuality: 90, effort: 6 }).toFile(join(OUT, "pickup.webp"));
  console.log("pickup:", used.length, "tiles,", sheet.width, "x", sheet.height);
  writeFileSync(join(OUT, "pickup.json"), JSON.stringify({ fps: FPS, tile: TILE, across, columns, tiles }) + "\n");
}
writeFileSync(join(OUT, "boxes.json"), JSON.stringify(boxes, null, 2) + "\n");
console.log(boxes);
