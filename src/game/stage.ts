// The live 3D view behind the page. One canvas, as big as the window, stays put (it is `position: sticky`) while the page's sections
// scroll over it; every section that has a scene says where it goes with a `data-frame` element, and the scene is drawn there. Two
// can be on screen at once, one leaving as the next comes in: they are drawn one after the other into the same picture.
//
// In the page:
//   <div data-stage>
//     <div class="view"><canvas data-canvas></div>
//     <section data-scene="welcome"> ...links to the vehicles: <a data-vehicle="car">... </section>
//     <section data-scene="(a project's id)"> <div data-frame></div> ...text... </section>
//     <section data-scene="camera"> <div data-frame> ...buttons over its controls: <button data-part="lever">... </div> ... </section>
//       (it winds when a `wind` event reaches the section, with the direction, 1 or -1, as its `detail`)
import {
  AmbientLight,
  ColorManagement,
  DirectionalLight,
  HemisphereLight,
  LinearSRGBColorSpace,
  Mesh,
  OrthographicCamera,
  PCFShadowMap,
  Scene,
  Texture,
  Vector3,
  WebGLRenderer,
} from "three";
import type { Group } from "three";
import { buildCameraTile } from "./omcamera";
import { SLAB, buildTile } from "./tile";
import type { Tile } from "./tile";
import { VIEW_H, buildWelcome } from "./welcome";
import type { VehicleId, Welcome } from "./welcome";

// Colors are authored as plain sRGB hex values; lighting is tuned by eye, so no color management.
ColorManagement.enabled = false;

const deg = (d: number) => (d * Math.PI) / 180;
const TILT = deg(48); // how far above the horizon a scene is seen from
const WELCOME_TILT = deg(40);
/** A scene is seen a little from the right, and turns as its section scrolls through the window. */
const YAW = deg(17);
const YAW_SWEEP = deg(20);
/** How far a section can scroll (in windows) before its scene starts to move with it. */
const DWELL = 0.12;
const CAMERA_FAR = 1500;
/** The light: from up, left and in front (as a direction). */
const SUN = new Vector3(-300, 330, 250).normalize();
const MAX_PIXELS = 4.2e6; // the canvas never has more than this, however big or dense the screen
const MAX_STEP = 1 / 30; // the animations never advance more than this a frame
const ENTER_SECONDS = 0.8;

/** A scene that has been built. */
interface Built {
  /** (the welcome is one of its own kind) */
  tile?: Tile;
  welcome?: Welcome;
  group: Group;
  /** Its own clock: it only runs while the scene is on screen, so nothing jumps while nobody is looking. */
  time: number;
  /** Done when it can be drawn without a hitch. */
  ready: Promise<void>;
  isReady: boolean;
}

interface Panel {
  id: string;
  el: HTMLElement;
  /** The buttons over parts of its scene. */
  parts: HTMLElement[];
  frame: HTMLElement;
  built?: Built;
  /** 0..1: a scene that was still being built when its section came into view slides in from the left when it is done. */
  enter: number;
}

interface Drawn {
  panel: Panel;
  /** Where the middle of the scene goes, and how big a box it has, in css px on the canvas. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** How far its section is from the middle of the window, in windows (0: right there). */
  off: number;
}

const idle = () =>
  new Promise<void>((resolve) => {
    if (typeof requestIdleCallback === "function") requestIdleCallback(() => resolve(), { timeout: 400 });
    else setTimeout(resolve, 60);
  });

/**
 * What draws, and everything built so far. It outlives the page: going from the home page to a project's, the same canvas is put in
 * the new page and the scene carries on where it was, instead of being built again.
 */
function createView(canvas: HTMLCanvasElement) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.localClippingEnabled = true; // (what rides through a scene is cut off at the edges of its tile)
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.setClearColor(0x000000, 0);
  renderer.autoClear = false;

  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 1, CAMERA_FAR * 2);
  scene.add(new HemisphereLight("#e6edff", "#a89c88", 1.15), new AmbientLight("#ffffff", 0.3));
  const sun = new DirectionalLight("#ffe7c6", 2.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2560, 2560);
  sun.shadow.radius = 4;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.6;
  scene.add(sun, sun.target);

  const scenes = new Map<string, Built>();
  /** The scene for a section, built the first time it is asked for. */
  function build(id: string): Built {
    const old = scenes.get(id);
    if (old) return old;
    const welcome = id === "welcome" ? buildWelcome() : undefined;
    const tile = welcome ? undefined : id === "camera" ? buildCameraTile() : buildTile(id);
    const group = (welcome ?? tile)!.group;
    group.visible = false;
    scene.add(group);
    // (what it needs is compiled before it is first drawn, off the main thread where the browser can; if that fails, as it is drawn)
    const compiled = renderer.compileAsync(group, camera, scene).then(
      () => {},
      () => {}
    );
    const built: Built = { tile, welcome, group, time: 0, ready: compiled, isReady: false };
    built.ready = compiled.then(() => void (built.isReady = true));
    scenes.set(id, built);
    return built;
  }

  function dispose() {
    // (some geometries and materials are shared between scenes through the models' caches, which is fine: what the GPU holds is
    // per renderer, and the next one uploads them again)
    scene.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      for (const material of Array.isArray(m.material) ? m.material : [m.material]) {
        for (const value of Object.values(material)) if (value instanceof Texture) value.dispose();
        material.dispose();
      }
    });
    sun.shadow.map?.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }

  return { canvas, renderer, scene, camera, sun, scenes, build, dispose };
}

let view: ReturnType<typeof createView> | undefined;

/** Lets go of everything: for a page that has no stage. */
export function closeStage(): void {
  view?.dispose();
  view = undefined;
}

/**
 * Starts the stage in `root`, and draws what is already built at once. Returns a function that stops it (what is built is kept for
 * the next page: see `closeStage`). Throws when there is no WebGL.
 */
export function startStage(root: HTMLElement): () => void {
  const place = root.querySelector<HTMLCanvasElement>("[data-canvas]")!;
  const { canvas, renderer, scene, camera, sun, scenes, build } = (view ??= createView(place));
  if (canvas !== place) place.replaceWith(canvas);
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const stacked = matchMedia("(max-width: 860px)"); // (the page puts each scene above its text: see global.css)
  const abort = new AbortController();
  const { signal } = abort;

  const panels: Panel[] = [...root.querySelectorAll<HTMLElement>("[data-scene]")].map((el) => ({
    id: el.dataset.scene!,
    el,
    parts: [...el.querySelectorAll<HTMLElement>("[data-part]")],
    frame: el.querySelector<HTMLElement>("[data-frame]") ?? el,
    enter: 1,
  }));
  const vehicleLinks = [...root.querySelectorAll<HTMLElement>("[data-vehicle]")];

  let width = 1; // css px
  let height = 1;

  // ---- the camera and the light

  const right = new Vector3();
  const up = new Vector3();
  const toCamera = new Vector3();
  const corner = new Vector3();

  /** Points the camera at `center` from `yaw` and `tilt`, showing it at (x, y) css px on the canvas, at `upp` map units a px. */
  function aim(center: Vector3, yaw: number, tilt: number, upp: number, x: number, y: number) {
    toCamera.set(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt));
    camera.position.copy(center).addScaledVector(toCamera, CAMERA_FAR);
    camera.lookAt(center);
    camera.left = -x * upp;
    camera.right = (width - x) * upp;
    camera.top = y * upp;
    camera.bottom = (y - height) * upp;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }

  /** Fits the light's shadows round something `radius` across the middle. */
  function light(center: Vector3, radius: number) {
    sun.target.position.copy(center);
    sun.position.copy(center).addScaledVector(SUN, radius + 400);
    const c = sun.shadow.camera;
    c.left = c.bottom = -radius;
    c.right = c.top = radius;
    c.near = 100;
    c.far = 2 * radius + 800;
    c.updateProjectionMatrix();
    sun.shadow.normalBias = Math.min(0.6, radius / 280); // (less for something small seen close up: its details are small too)
  }

  /** The box a tile takes up on the screen, in map units from its middle, at `yaw`. */
  function extent(tile: Tile, yaw: number, tilt: number) {
    right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    up.set(-Math.sin(yaw) * Math.sin(tilt), Math.cos(tilt), -Math.cos(yaw) * Math.sin(tilt));
    const box = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    for (const cx of [-tile.w / 2, tile.w / 2])
      for (const cz of [-tile.d / 2, tile.d / 2])
        for (const cy of [-(tile.base ?? SLAB), tile.height * 0.6]) { // (what is tallest seldom stands right at a corner)
          corner.set(cx, cy, cz);
          const x = corner.dot(right);
          const y = corner.dot(up);
          box.x0 = Math.min(box.x0, x);
          box.x1 = Math.max(box.x1, x);
          box.y0 = Math.min(box.y0, y);
          box.y1 = Math.max(box.y1, y);
        }
    return box;
  }

  // ---- drawing

  const center = new Vector3();

  function show(group: Group) {
    for (const b of scenes.values()) b.group.visible = b.group === group;
  }

  function drawWelcome(d: Drawn, welcome: Welcome, time: number, dt: number) {
    welcome.update(time, dt, reduceMotion);
    if (reduceMotion || time >= welcome.arrived) d.panel.el.dataset.arrived = ""; // (the page then shows its arrow)
    show(welcome.group);
    const upp = VIEW_H / d.h;
    center.set(0, 0, 0);
    aim(center, 0, WELCOME_TILT, upp, d.x, d.y);
    light(center, Math.hypot(d.w * upp, VIEW_H / Math.sin(WELCOME_TILT)) / 2 + 40);
    renderer.clearDepth();
    renderer.render(scene, camera);
  }

  function drawTile(d: Drawn, tile: Tile, time: number) {
    const { panel } = d;
    const t = reduceMotion ? 0 : time;
    const tilt = tile.tilt ?? TILT;
    // (the framing is worked out at the angle it rests at, so the scene does not breathe in size as it turns)
    const box = extent(tile, YAW, tilt);
    const upp = Math.max((box.x1 - box.x0) / d.w, (box.y1 - box.y0) / d.h);
    const yaw = reduceMotion ? YAW : YAW + YAW_SWEEP * Math.max(-1, Math.min(1, d.off));
    center.set(tile.w / 2, 0, tile.d / 2);
    const late = Math.pow(1 - panel.enter, 3) * (d.x + d.w * 0.75); // (still sliding in: see `enter`)
    aim(center, yaw, tilt, upp, d.x - (box.x0 + box.x1) / 2 / upp - late, d.y + (box.y0 + box.y1) / 2 / upp);
    for (const animate of tile.animators) animate({ t, pixel: 0.7 });
    if (tile.spots) placeParts(panel, tile.spots, upp);
    show(tile.group);
    light(center, Math.hypot(tile.w, tile.d) / 2 + tile.height * 0.5);
    renderer.clearDepth();
    renderer.render(scene, camera);
  }

  /** Keeps the page's buttons over the parts of the scene they stand for. */
  function placeParts(panel: Panel, spots: NonNullable<Tile["spots"]>, upp: number) {
    const from = canvas.getBoundingClientRect();
    const to = panel.frame.getBoundingClientRect();
    for (const el of panel.parts) {
      const spot = spots[el.dataset.part!];
      if (!spot) continue;
      corner.copy(spot.at).project(camera);
      const x = ((corner.x + 1) / 2) * width + from.left - to.left;
      const y = ((1 - corner.y) / 2) * height + from.top - to.top;
      const size = Math.max(44, (2 * spot.r) / upp);
      el.hidden = false;
      el.style.width = el.style.height = `${size.toFixed(1)}px`;
      el.style.transform = `translate(${(x - size / 2).toFixed(1)}px, ${(y - size / 2).toFixed(1)}px)`;
    }
  }

  /** Which sections are on screen, and where their scenes go. */
  function onScreen(): Drawn[] {
    const c = canvas.getBoundingClientRect();
    if (c.bottom <= 0 || c.top >= innerHeight) return [];
    // side by side, a scene holds still for a moment as its section passes the middle; stacked, it moves with its text
    const dwell = stacked.matches ? 0 : DWELL;
    const drawn: Drawn[] = [];
    for (const panel of panels) {
      const r = panel.frame.getBoundingClientRect();
      if (r.bottom < -height * 0.35 || r.top > height * 1.35 || r.width === 0) continue;
      const off = (r.top + r.height / 2 - height / 2) / height;
      const hold = panel.id === "welcome" ? 0 : dwell;
      const eased = (Math.sign(off) * Math.max(0, Math.abs(off) - hold)) / (1 - hold);
      let y = height / 2 + eased * height - c.top;
      // (at the end of the page's 3D part the canvas scrolls away with the last section: the scene goes with it, no lower)
      if (c.top < 0 && hold) y = Math.min(y, height / 2);
      drawn.push({ panel, x: r.left + r.width / 2 - c.left, y, w: r.width, h: r.height, off });
    }
    return drawn;
  }

  let last = performance.now();
  let raf = 0;
  let front: Panel | undefined; // the section nearest the middle of the window

  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(MAX_STEP, Math.max(0, (now - last) / 1000));
    last = now;
    const drawn = onScreen();
    if (!drawn.length) return;

    front = drawn.reduce((a, b) => (Math.abs(b.off) < Math.abs(a.off) ? b : a)).panel;
    const cursor = front.built?.tile?.drive && !reduceMotion ? "pointer" : "";
    if (root.style.cursor !== cursor) root.style.cursor = cursor;

    renderer.clear();
    for (const d of drawn) {
      const { built } = d.panel;
      if (!built) continue;
      d.panel.enter = Math.min(1, d.panel.enter + dt / ENTER_SECONDS);
      if (built.welcome) drawWelcome(d, built.welcome, built.time, dt);
      else drawTile(d, built.tile!, built.time);
      built.time += dt;
    }
  }

  // ---- the page

  function resize() {
    width = canvas.clientWidth || 1;
    height = canvas.clientHeight || 1;
    const ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / (width * height)));
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    placeVehicles();
  }

  /** Lays the welcome out for this window, and puts the page's links over the vehicles. */
  function placeVehicles() {
    const panel = panels.find((p) => p.id === "welcome");
    const welcome = panel?.built?.welcome;
    if (!welcome) return;
    const w = panel.frame.clientWidth;
    const h = panel.frame.clientHeight;
    const ppu = h / VIEW_H; // css px a view unit
    const sin = Math.sin(WELCOME_TILT);
    welcome.layout(w / ppu, 1 / sin);
    const spots = welcome.links();
    for (const el of vehicleLinks) {
      const s = spots[el.dataset.vehicle as VehicleId];
      if (!s) continue;
      Object.assign(el.style, {
        left: `${w / 2 + (s.x - s.hw) * ppu}px`,
        top: `${h / 2 + (s.z * sin - s.y * Math.cos(WELCOME_TILT) - s.hh) * ppu}px`,
        width: `${2 * s.hw * ppu}px`,
        height: `${2 * s.hh * ppu}px`,
      });
      el.hidden = false;
    }
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  // (the canvas lets clicks through, since it can lie over the page's text: what is clicked is the stage itself, wherever there is
  // nothing of the page's own)
  root.addEventListener(
    "click",
    (e) => {
      if (reduceMotion || (e.target as Element).closest("a, button, .copy")) return;
      front?.built?.tile?.drive?.();
    },
    { signal }
  );

  /** Puts a scene that can be drawn in its section. */
  function settle(panel: Panel, built: Built) {
    panel.built = built;
    if (built.welcome) placeVehicles();
    const { tile } = built;
    if (!tile) return;
    panel.el.addEventListener("wind", (e) => tile.wind?.((e as CustomEvent<number>).detail), { signal });
    for (const el of panel.parts) {
      el.addEventListener("pointerenter", () => tile.hover?.(el.dataset.part), { signal });
      el.addEventListener("pointerleave", () => tile.hover?.(undefined), { signal });
    }
  }

  for (const panel of panels) {
    const built = scenes.get(panel.id);
    if (built?.isReady) settle(panel, built);
  }

  // The rest are built one at a time, with a rest between them, so that the page stays quick: the one on screen first.
  void (async () => {
    const distance = (p: Panel) => {
      const r = p.frame.getBoundingClientRect();
      return Math.abs(r.top + r.height / 2 - innerHeight / 2);
    };
    const waiting = panels.filter((p) => !p.built);
    while (waiting.length) {
      waiting.sort((a, b) => distance(a) - distance(b));
      const panel = waiting.shift()!;
      const built = build(panel.id);
      await built.ready;
      if (signal.aborted) return;
      if (built.tile) panel.enter = distance(panel) < innerHeight && !reduceMotion ? 0 : 1;
      settle(panel, built);
      await idle();
      if (signal.aborted) return;
    }
  })().catch((error) => {
    if (!signal.aborted) console.error(error);
  });

  resize();
  frame(performance.now()); // (now, not in the next frame: the page may be about to be shown)

  return () => {
    abort.abort();
    cancelAnimationFrame(raf);
    observer.disconnect();
  };
}
