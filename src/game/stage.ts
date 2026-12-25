// The live 3D view behind the page. Every section that has a scene says where it goes with a `data-frame` element, and gets a canvas
// of its own there, which is part of the page and scrolls with it like any picture. All the scenes are drawn by one renderer, on a
// canvas nobody sees, and copied from there.
//
// (The browser scrolls without waiting for us. With one canvas for the whole window, a scene is late or cut off whenever a frame
// takes too long; this way it is always whole and in its place, and all that can be late is how it moves.)
//
// The browser needs the GPU too, to scroll. On a dense, fast screen drawing the scenes can take all of it, so they are drawn no
// bigger and no more often than it takes to look right: see `frame`, and `watch`, which gives up some sharpness if that is not enough.
//
// In the page:
//   <div data-stage>
//     <div class="view"></div> (where the canvases go)
//     <section data-scene="welcome"> ...links to the vehicles: <a data-vehicle="car">... </section>
//     <section data-scene="(a project's id)"> <div data-frame> <a data-open>(over its model)</a> </div> ...text...
//       <button data-lap>(sends its car round)</button> </section>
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
  WebGLRenderTarget,
  WebGLRenderer,
} from "three";
import type { Group, Object3D } from "three";
import { glideEase, stepGlide } from "../lib/glide";
import { heldAt, holdPath } from "../lib/hold";
import { followWheel } from "../lib/wheel";
import { buildCameraTile } from "./omcamera";
import { stepLift } from "./spring";
import type { Lift } from "./spring";
import { SLAB, buildTile } from "./tile";
import type { Tile } from "./tile";
import { VIEW_H, buildWelcome } from "./welcome";
import type { VehicleId, Welcome } from "./welcome";

// (not in every browser yet, nor in TypeScript's own types)
declare const ViewTimeline: new (options: { subject: Element; axis: string }) => AnimationTimeline;

// Colors are authored as plain sRGB hex values; lighting is tuned by eye, so no color management.
ColorManagement.enabled = false;

const deg = (d: number) => (d * Math.PI) / 180;
const TILT = deg(48); // how far above the horizon a scene is seen from
const WELCOME_TILT = deg(40);
/** A scene is seen a little from the right, and turns as its section scrolls through the window. */
const YAW = deg(17);
const YAW_SWEEP = deg(20);
/** How far outside the window (in windows) a scene's frame can be and still be kept moving. */
const REACH = 0.1;
/** How far its canvas goes past its frame, for what reaches out of it: the tallest things above, the tile's near corner and its shadow
 *  below as it turns (in windows), and its other corners at the sides (in widths of the frame). */
const ABOVE = 0.15;
const BELOW = 0.3;
const ASIDE = 0.35;
const CAMERA_FAR = 1500;
/** The light: from up, left and in front (as a direction). */
const SUN = new Vector3(-300, 330, 250).normalize();
const MAX_PIXELS = 4.2e6; // a canvas never has more than this for each window of its height, however big or dense the screen
const MAX_STEP = 1 / 30; // the animations never advance more than this a frame
const FADE = 400; // ms: how long a scene takes to come in that was not ready when its section came into view
const STILL = 120; // ms: how long the page has not scrolled when it counts as standing still
const GLIDE = 500; // ms: how long a model takes from its place on one page to its place on the next
const DRAW_EVERY = 1000 / 60; // ms: a scene is not drawn more often than this, however fast the screen
const FAST = 12; // ms: a screen with less than this between its frames gets one scene drawn in each
/** What the browser does to a model on its way through the window counts as running for this long before and after too (in lengths of that
 *  way): past both ends of the page. If it is made when its model has already gone by, as on the way back from a project further down, it
 *  would be over before it starts. The browser then leaves it to the page, which is late: the model jitters when it is scrolled back to. */
const SPARE = 20;
const RANGE = { rangeStart: `cover ${-100 * SPARE}%`, rangeEnd: `cover ${100 * (SPARE + 1)}%` };
/** Where in all of that something is that is `k` of the way through the window. */
const along = (k: number) => (SPARE + k) / (2 * SPARE + 1);
const LEAST_DETAIL = 0.6; // how much of their sharpness the scenes can lose on a slow computer

/** A scene that has been built. */
interface Built {
  /** (the welcome is one of its own kind) */
  tile?: Tile;
  welcome?: Welcome;
  group: Group;
  /** Its own clock: it only runs while the scene is on screen, so nothing jumps while nobody is looking. */
  time: number;
  /** How far it has risen under the pointer. */
  lift: Lift;
  /** Done when it can be drawn without a hitch. */
  ready: Promise<void>;
  isReady: boolean;
}

interface Panel {
  id: string;
  /** Whether its scene stays as it is while the page scrolls, instead of turning and settling: the camera, which is there to be used. */
  fixed: boolean;
  el: HTMLElement;
  /** The buttons over parts of its scene. */
  parts: HTMLElement[];
  /** The link over its model, and the button that sends its car round a lap. */
  open: HTMLElement | null;
  /** Whether the pointer is over that link, so that its scene is up (see `point`), and whether the mouse is held down on it. */
  raised: boolean;
  pressed: boolean;
  lap: HTMLElement | null;
  frame: HTMLElement;
  /** What the page shows of it: the picture last drawn, which stays there while it is off screen. It is in its
   *  `place`, which the browser moves as it scrolls: see `hold`. */
  picture: CanvasRenderingContext2D;
  place: HTMLElement;
  /** How far down the stage that is (css px). */
  top: number;
  left: number;
  drawnAt: number;
  /** Where its section was then (see `Placed.off`). */
  drawnOff: number;
  built?: Built;
  /** Whether its scene was still being built when its section came into view: it then fades in when it is first drawn. */
  late: boolean;
  /** On its way here from another page: how it was turned there (see `Placed.off`), and when it set off. */
  turning?: { from: number; start?: number };
}

/** A model that goes along to the next page: where in the window its middle was, and how it was turned (see `Placed.off`). */
export interface Carried {
  id: string;
  x: number;
  y: number;
  off: number;
}

export interface Stage {
  /** Stops it. What is built is kept for the next page: see `closeStage`. */
  stop: () => void;
  /** Gets the page ready to be left for one with these scenes: a model that is on both is kept out of the pages' cross-fade. */
  pack: (scenes: string[]) => void;
  /** The model that was packed, if there is one. */
  packed: () => Carried | undefined;
}

/** Where a panel is, in css px. */
interface Placed {
  panel: Panel;
  /** Its canvas: where on the stage it starts, and its size in pixels of its own. */
  top: number;
  left: number;
  pw: number;
  ph: number;
  /** Where on its canvas the middle of the scene goes, and how big a box it has. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** How far its section is from the middle of the window, in windows (0: right there). */
  off: number;
  /** Whether it is on screen, or about to be. */
  seen: boolean;
}

const idle = () =>
  new Promise<void>((resolve) => {
    if (typeof requestIdleCallback === "function") requestIdleCallback(() => resolve(), { timeout: 400 });
    else setTimeout(resolve, 60);
  });

/**
 * What draws, and everything built so far. It outlives the page: going from the home page to a project's, the scene
 * carries on where it was, instead of being built again.
 */
function createView() {
  const canvas = document.createElement("canvas");
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.localClippingEnabled = true; // (what rides through a scene is cut off at the edges of its tile)
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 1, CAMERA_FAR * 2);
  scene.add(new HemisphereLight("#e6edff", "#a89c88", 1.15), new AmbientLight("#ffffff", 0.3));
  const sun = new DirectionalLight("#ffe7c6", 2.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 3.2;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.6;
  scene.add(sun, sun.target);
  // (three would work out where everything is in every scene, hidden ones too, each time one is drawn: see `render`)
  scene.updateMatrixWorld(true);
  scene.matrixWorldAutoUpdate = false;

  const scenes = new Map<string, Built>();

  /** Makes the canvas big enough for a picture `pw` by `ph`, and has it drawn in the top left corner. */
  function fit(pw: number, ph: number) {
    if (canvas.width < pw || canvas.height < ph) renderer.setSize(Math.max(pw, canvas.width), Math.max(ph, canvas.height), false);
    renderer.setViewport(0, canvas.height - ph, pw, ph);
  }

  /** Makes it smaller again when it is much bigger than `pw` by `ph`: every picture costs as much as all of it. */
  function trim(pw: number, ph: number) {
    if (canvas.width * canvas.height > 1.3 * pw * ph) renderer.setSize(pw, ph, false);
  }

  /** Draws one of the scenes, and nothing of the others. */
  function render(group: Group) {
    for (const b of scenes.values()) b.group.visible = b.group === group;
    group.updateMatrixWorld();
    sun.updateMatrixWorld();
    sun.target.updateMatrixWorld();
    renderer.render(scene, camera);
  }

  /** Draws all of a scene once where nobody sees it, so that its textures and shapes are on the GPU before it scrolls into view. */
  function warm(group: Group) {
    const culled: Object3D[] = [];
    group.traverse((o) => {
      if (o.frustumCulled) culled.push(o);
      o.frustumCulled = false;
    });
    const target = new WebGLRenderTarget(1, 1);
    renderer.setRenderTarget(target);
    render(group);
    renderer.setRenderTarget(null);
    target.dispose();
    for (const o of culled) o.frustumCulled = true;
  }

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
    const built: Built = { tile, welcome, group, time: 0, lift: { at: 0, speed: 0 }, ready: compiled, isReady: false };
    built.ready = compiled.then(() => {
      if (renderer.getContext().isContextLost()) return; // (the stage was closed meanwhile)
      warm(group);
      built.isReady = true;
    });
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

  return { canvas, camera, sun, scenes, build, fit, trim, render, dispose, detail: 1 };
}

let view: ReturnType<typeof createView> | undefined;

/** Lets go of everything: for a page that has no stage. */
export function closeStage(): void {
  view?.dispose();
  view = undefined;
}

/**
 * Starts the stage in `root`, and draws what is already built at once. A model `carried` from the page before moves from its place
 * there to its place here during `transition`. Throws when there is no WebGL.
 */
export function startStage(root: HTMLElement, carried?: Carried, transition?: ViewTransition): Stage {
  const mine = (view ??= createView());
  const { canvas, camera, sun, scenes, build, fit, trim, render } = mine;
  const holder = root.querySelector<HTMLElement>(".view")!;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const stacked = matchMedia("(max-width: 860px)"); // (the page puts each scene above its text: see global.css)
  const abort = new AbortController();
  const { signal } = abort;

  /** A place in the page for a picture. */
  function hang() {
    const place = holder.appendChild(document.createElement("div"));
    return { place, picture: place.appendChild(document.createElement("canvas")).getContext("2d")! };
  }

  const panels: Panel[] = [...root.querySelectorAll<HTMLElement>("[data-scene]")].map((el) => ({
    id: el.dataset.scene!,
    fixed: el.dataset.scene === "camera",
    el,
    parts: [...el.querySelectorAll<HTMLElement>("[data-part]")],
    open: el.querySelector<HTMLElement>("[data-open]"),
    raised: false,
    pressed: false,
    lap: el.querySelector<HTMLElement>("[data-lap]"),
    frame: el.querySelector<HTMLElement>("[data-frame]") ?? el,
    ...hang(),
    top: -1,
    left: -1,
    drawnAt: 0,
    drawnOff: NaN,
    late: false,
  }));
  const vehicleLinks = [...root.querySelectorAll<HTMLElement>("[data-vehicle]")];

  let width = 1; // the stage, in css px
  let tall = 1; // the window, without its scrollbar
  let screen = 1; // how tall the window is
  let ratio = 1; // pixels of a canvas to a css px

  // ---- the camera and the light

  const right = new Vector3();
  const up = new Vector3();
  const toCamera = new Vector3();
  const corner = new Vector3();

  /** Points the camera at `center` from `yaw` and `tilt`, showing it at (x, y) css px on a canvas `width` by `height`, at `upp` map units a px. */
  function aim(center: Vector3, yaw: number, tilt: number, upp: number, x: number, y: number, width: number, height: number) {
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

  function drawWelcome(d: Placed, welcome: Welcome, time: number, dt: number) {
    welcome.update(time, dt, reduceMotion);
    if (reduceMotion || time >= welcome.arrived) d.panel.el.dataset.arrived = ""; // (the page then shows its arrow)
    const upp = VIEW_H / d.h;
    center.set(0, 0, 0);
    aim(center, 0, WELCOME_TILT, upp, d.x, d.y, d.pw / ratio, d.ph / ratio);
    light(center, Math.hypot(d.w * upp, VIEW_H / Math.sin(WELCOME_TILT)) / 2 + 40);
    render(welcome.group);
  }

  /** How far a scene is turned (-1..1): it goes by where its section is, but for one that is still on its way from another page. */
  function turned({ panel, off }: Placed): number {
    const here = Math.max(-1, Math.min(1, off));
    const { turning } = panel;
    if (!turning) return here;
    const k = turning.start === undefined ? 0 : Math.max(0, (performance.now() - turning.start) / GLIDE);
    if (k >= 1) panel.turning = undefined;
    return turning.from + (here - turning.from) * glideEase(Math.min(1, k));
  }

  /** Whether the browser can move the pictures itself as it scrolls. */
  const live = () => !reduceMotion && !stacked.matches && "ViewTimeline" in window;

  /** Has a scene rise while the pointer is over its link, and settle after (also on the page the link goes to). */
  function rise({ raised, pressed }: Panel, { lift, tile }: Built, dt: number) {
    if (reduceMotion) Object.assign(lift, { at: raised ? 1 : 0, speed: 0 });
    else stepLift(lift, raised, pressed, dt);
    tile?.rise?.(lift.at);
  }

  function drawTile(d: Placed, tile: Tile, time: number) {
    const t = reduceMotion ? 0 : time;
    const tilt = tile.tilt ?? TILT;
    // (the framing is worked out at the angle it rests at, so the scene does not breathe in size as it turns)
    const box = extent(tile, YAW, tilt);
    const upp = Math.max((box.x1 - box.x0) / d.w, (box.y1 - box.y0) / d.h);
    const yaw = reduceMotion || d.panel.fixed ? YAW : YAW + YAW_SWEEP * turned(d);
    center.set(tile.w / 2, 0, tile.d / 2);
    aim(center, yaw, tilt, upp, d.x - (box.x0 + box.x1) / 2 / upp, d.y + (box.y0 + box.y1) / 2 / upp, d.pw / ratio, d.ph / ratio);
    for (const animate of tile.animators) animate({ t, pixel: 0.7 });
    if (tile.spots) placeParts(d, tile.spots, upp);
    const { open, lap } = d.panel;
    if (open) {
      // (as big as the model is at rest, in the middle of the frame like it)
      const w = `${Math.round((box.x1 - box.x0) / upp)}px`;
      const h = `${Math.round((box.y1 - box.y0) / upp)}px`;
      if (open.style.width !== w) open.style.width = w;
      if (open.style.height !== h) open.style.height = h;
    }
    if (lap) {
      const out = String(tile.driving?.() ?? false);
      if (lap.getAttribute("aria-disabled") !== out) lap.setAttribute("aria-disabled", out);
    }
    light(center, Math.hypot(tile.w, tile.d) / 2 + tile.height * 0.5);
    render(tile.group);
  }

  /** Keeps the page's buttons over the parts of the scene they stand for. */
  function placeParts(d: Placed, spots: NonNullable<Tile["spots"]>, upp: number) {
    for (const el of d.panel.parts) {
      const spot = spots[el.dataset.part!];
      if (!spot) continue;
      corner.copy(spot.at).project(camera);
      const x = ((corner.x + 1) / 2) * (d.pw / ratio) - (d.x - d.w / 2);
      const y = ((1 - corner.y) / 2) * (d.ph / ratio) - (d.y - d.h / 2);
      const size = Math.max(44, (2 * spot.r) / upp);
      el.hidden = false;
      el.style.width = el.style.height = `${size.toFixed(1)}px`;
      el.style.transform = `translate(${(x - size / 2).toFixed(1)}px, ${(y - size / 2).toFixed(1)}px)`;
    }
  }

  const snap = (v: number) => Math.round(v * devicePixelRatio) / devicePixelRatio; // (on a whole pixel, to stay sharp)

  /** Where every section is now. */
  function measure(): Placed[] {
    const stage = root.getBoundingClientRect();
    return panels.map((panel) => {
      const r = panel.frame.getBoundingClientRect();
      // (rounded so that it comes out the same wherever the page is scrolled to)
      const x = Math.round((r.left - stage.left) * 64) / 64;
      const y = Math.round((r.top - stage.top) * 64) / 64;
      const top = snap(Math.max(0, y - ABOVE * screen));
      const left = snap(Math.max(0, x - ASIDE * r.width));
      const bottom = y + r.height + (panel.id === "welcome" ? ABOVE : BELOW) * screen;
      const right = Math.min(width, x + (1 + ASIDE) * r.width);
      return {
        panel,
        top,
        left,
        pw: Math.max(1, Math.round((right - left) * ratio)),
        ph: Math.max(1, Math.round((bottom - top) * ratio)),
        x: x + r.width / 2 - left,
        y: y + r.height / 2 - top,
        w: r.width,
        h: r.height,
        off: (r.top + r.height / 2 - screen / 2) / screen,
        seen: r.width > 0 && r.bottom > -REACH * screen && r.top < (1 + REACH) * screen,
      };
    });
  }

  /** Whether a section has no picture yet, or one that no longer fits. */
  function stale({ panel, pw, ph, top, left }: Placed): boolean {
    const { width, height } = panel.picture.canvas;
    return width !== pw || height !== ph || panel.top !== top || panel.left !== left;
  }

  /** Whether a scene has turned since it was drawn, by the page having scrolled. */
  function hasTurned({ panel, off }: Placed): boolean {
    if (reduceMotion || panel.fixed || panel.built?.welcome) return false;
    const at = (o: number) => Math.max(-1, Math.min(1, o));
    return at(off) !== at(panel.drawnOff);
  }

  /** Draws a section's scene `dt` seconds on, and puts it in the page. */
  function draw(d: Placed, dt: number) {
    const { panel, pw, ph } = d;
    const built = panel.built!;
    fit(pw, ph);
    if (built.welcome) drawWelcome(d, built.welcome, built.time, dt);
    else {
      rise(panel, built, dt);
      drawTile(d, built.tile!, built.time);
    }
    if (!("held" in panel.el.dataset)) built.time += dt; // (the vehicles wait for the words: see pages/index.astro)
    panel.drawnOff = d.off;

    const to = panel.picture.canvas;
    if (to.width !== pw || to.height !== ph) {
      to.width = pw;
      to.height = ph;
      to.style.width = `${pw / ratio}px`;
      to.style.height = `${ph / ratio}px`;
    }
    if (panel.top !== d.top) panel.place.style.top = `${(panel.top = d.top)}px`;
    if (panel.left !== d.left) panel.place.style.left = `${(panel.left = d.left)}px`;
    // (in its place, and by the browser: the other scenes are still being built, and anything moved from here would stutter)
    if (panel.late) to.animate({ opacity: [0, 1] }, { duration: FADE, easing: "ease-out" });
    panel.late = false;
    panel.picture.globalCompositeOperation = "copy"; // (in place of what was there)
    panel.picture.drawImage(canvas, 0, 0, pw, ph, 0, 0, pw, ph);
  }

  // (Only where scenes turn beside their text. On a phone there is no wheel, and nobody who asked for less motion sees them turn.)
  const turning = panels.some((p) => !p.fixed && p.id !== "welcome");
  const wheel = followWheel(() => turning && !reduceMotion && !stacked.matches, signal);

  let last = performance.now();
  let raf = 0;
  let pointer: { x: number; y: number } | undefined; // where it is in the window (not a finger, which does not hover)
  let pointed = false; // whether it has moved, or something under it has, since the last frame
  let scrolled = scrollY; // how far down the page was in the last frame
  let scrolledAt = -Infinity; // when it last moved
  let allBuilt = false;
  let gaps: number[] = []; // between the latest frames (ms)

  /** Makes the scenes a bit less sharp when many frames come late. */
  function watch(gap: number) {
    if (!allBuilt || gap <= 0 || gap > 100 || mine.detail <= LEAST_DETAIL) return;
    if (gaps.push(gap) < 90) return;
    gaps.sort((a, b) => a - b);
    const late = gaps[45] > 1.4 * gaps[9]; // (against the quickest of them: that is how fast the screen is)
    gaps = [];
    if (!late) return;
    mine.detail = Math.max(LEAST_DETAIL, mine.detail * 0.8);
    resize();
  }

  /** Raises the scene whose link is under the pointer, and lets the others down. */
  function point() {
    const under = pointer && document.elementFromPoint(pointer.x, pointer.y)?.closest("[data-open]");
    for (const panel of panels) {
      const on = !!under && panel.open === under;
      if (on === panel.raised) continue;
      panel.raised = on;
      if (!on) panel.pressed = false;
      panel.open?.toggleAttribute("data-raised", on); // (the page then shows its label)
    }
  }

  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const gap = now - last;
    last = now;
    // The page is scrolled from here, right before the scenes are drawn as it has them turned: so the two are always in step.
    const glides = stepGlide(now);
    const wheels = wheel.step(Math.min(gap, 50) / 1000);
    if (glides || wheels) drivenAt = now;
    const all = measure();
    if (drivenAt === now) drive(all);
    else if (driven && now - drivenAt >= STILL) letGo();
    const placed = all.filter((d) => d.panel.built && d.w > 0);
    const seen = placed.filter((d) => d.seen);

    // (Looked up here as the page scrolls: a browser says late, or only once it stands still, that something has come under the pointer.)
    if (scrollY !== scrolled) scrolledAt = now;
    scrolled = scrollY;
    if (pointed || now - scrolledAt < STILL) point();
    pointed = false;

    if (seen.length) {
      watch(gap);
      trim(Math.max(...seen.map((d) => d.pw)), Math.max(...seen.map((d) => d.ph)));
    }

    // What is on screen without a picture that fits comes first, and what the page has turned by scrolling. The scenes off screen have one ready too, for when the page gets
    // there before we do: they are made one a frame. Then whichever scene on screen has waited longest, or all if there is time.
    const fast = gap < FAST;
    const todo = seen.filter((d) => stale(d) || hasTurned(d));
    const missing = placed.find((d) => !d.seen && stale(d));
    const due = seen
      .filter((d) => !todo.includes(d) && now - d.panel.drawnAt >= DRAW_EVERY - gap / 2)
      .sort((a, b) => a.panel.drawnAt - b.panel.drawnAt);
    if (!fast) todo.push(...due);
    else if (!missing) todo.push(...due.slice(0, 1));

    for (const d of todo) {
      const { panel } = d;
      const dt = Math.min(MAX_STEP, Math.max(0, (now - panel.drawnAt) / 1000));
      panel.drawnAt = now;
      draw(d, dt);
    }
    if (missing && !(fast && todo.length)) {
      missing.panel.late = false;
      draw(missing, 0);
    }
  }

  let holds: Animation[] = [];
  let held = ""; // what they were made for
  let driven = false; // whether the models are put in their places from here instead
  let drivenAt = -Infinity; // when the page was last scrolled from here

  /** The models that settle. (Not the last one: it goes with its section, or it would lie over what comes after the stage.) */
  const settling = (all: Placed[]) =>
    live() ? all.filter(({ panel, w }) => panel.id !== "welcome" && !panel.fixed && panel !== panels[panels.length - 1] && w > 0) : [];

  /** How far a model is from its place in its section, as that settles (css px). */
  function shift({ y, h, off }: Placed): number {
    const rest = tall / 2 - y; // where its canvas starts in the window while it holds
    const far = 0.5 + h / (2 * tall);
    return snap(rest) - rest + (Math.abs(off) < far ? heldAt(off, far) - off : 0) * tall;
  }

  function put(d: Placed) {
    for (const el of [d.panel.place, d.panel.open]) if (el) el.style.translate = `0 ${shift(d)}px`;
  }

  /** Puts the models where they settle while the page is scrolled from here. The browser would now and then be a frame late with it. */
  function drive(all: Placed[]) {
    settling(all).forEach(put);
    if (driven) return;
    driven = true;
    for (const h of holds) h.cancel();
    holds = [];
  }

  /** Leaves that to the browser again. */
  function letGo() {
    driven = false;
    held = "";
    hold();
  }

  /**
   * Has each project's model settle in the middle of the window for a moment (see lib/hold.ts). The browser moves the pictures itself
   * as it scrolls, so this costs no drawing and is never late. Where it cannot, the models just stay with their sections. The link
   * over a model goes with it.
   */
  function hold() {
    if (driven) return;
    const which = settling(measure());
    // (made again only if they would come out different: a model can jump as its animation is replaced)
    const now = JSON.stringify([tall, ...which.map(({ panel, y, h }) => [panel.id, y, h])]);
    if (now === held) return;
    held = now;
    for (const h of holds) h.cancel();
    for (const { place, open } of panels) for (const el of [place, open]) if (el) el.style.translate = "";
    holds = which.flatMap((d) => {
      const { panel, y, h } = d;
      const rest = tall / 2 - y; // where its canvas starts in the window while it holds
      const frames = holdPath(h, tall, snap(rest) - rest).map((k) => ({
        offset: along(k.offset),
        translate: `0 ${k.y}px`,
      }));
      const timeline = new ViewTimeline({ subject: panel.frame, axis: "block" });
      // (The browser only starts on this in a later frame. Until then they are put where it will have them, or they would jump there,
      // and one that comes from another page would be sent to the wrong place: see `unpack`.)
      put(d);
      return [panel.place, panel.open].flatMap((el) => {
        if (!el) return [];
        return el.animate(frames, { timeline, fill: "both", ...RANGE });
      });
    });
  }

  // ---- the page

  function resize() {
    width = holder.clientWidth || 1;
    tall = document.documentElement.clientHeight;
    screen = parseFloat(getComputedStyle(holder).minHeight) || innerHeight; // (100vh: see global.css)
    const full = Math.min(devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / (width * screen)));
    ratio = Math.max(Math.min(1, full), full * mine.detail);
    placeVehicles();
    hold();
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
  observer.observe(holder);

  /** Puts a scene that can be drawn in its section. */
  function settle(panel: Panel, built: Built) {
    panel.built = built;
    if (built.welcome) placeVehicles();
    const { tile } = built;
    if (!tile) return;
    if (panel.lap && tile.drive && !reduceMotion) {
      panel.lap.addEventListener("click", () => tile.drive?.(), { signal });
      panel.lap.dataset.ready = ""; // (the page then shows it)
    }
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

  for (const panel of panels) {
    panel.open?.addEventListener("pointerdown", (e) => (panel.pressed = e.button === 0), { signal });
    for (const type of ["pointerup", "pointercancel"]) panel.open?.addEventListener(type, () => (panel.pressed = false), { signal });
  }

  // (a finger does not hover: a tap goes straight to the project)
  const track = (e: PointerEvent) => {
    pointer = e.pointerType === "touch" ? undefined : { x: e.clientX, y: e.clientY };
    pointed = true;
  };
  // ("over" also comes when it is something under the pointer that has moved, or a new page)
  for (const type of ["pointermove", "pointerover"] as const) addEventListener(type, track, { signal, passive: true });
  document.documentElement.addEventListener(
    "pointerleave",
    () => {
      pointer = undefined;
      pointed = true;
    },
    { signal }
  );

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
      const r = panel.frame.getBoundingClientRect();
      if (built.tile) panel.late = r.bottom > 0 && r.top < innerHeight && !reduceMotion;
      settle(panel, built);
      await idle();
      if (signal.aborted) return;
    }
    allBuilt = true;
  })().catch((error) => {
    if (!signal.aborted) console.error(error);
  });

  // ---- from page to page

  /** Where a panel is, if some of its frame is in the window. */
  const inWindow = (panel: Panel) => {
    const r = panel.frame.getBoundingClientRect();
    return panel.built && r.width > 0 && r.bottom > 0 && r.top < innerHeight ? measure().find((d) => d.panel === panel) : undefined;
  };

  /** Where in the window the middle of its model is (with what `hold` moves it by). */
  function middle({ panel, x, y }: Placed) {
    const r = panel.place.getBoundingClientRect();
    return { x: r.left + x, y: r.top + y };
  }

  // (the name is what takes a picture out of the cross-fade: see global.css)
  const name = (panel: Panel, on: boolean) => panel.place.style.setProperty("view-transition-name", on ? "model" : "none");

  let leaving: Panel | undefined;

  function pack(ids: string[]) {
    if (leaving) name(leaving, false);
    leaving = reduceMotion ? undefined : panels.find((p) => p.id !== "welcome" && !p.fixed && ids.includes(p.id) && inWindow(p));
    if (leaving) name(leaving, true);
  }

  function packed(): Carried | undefined {
    const d = leaving && inWindow(leaving);
    return d && { id: d.panel.id, ...middle(d), off: turned(d) };
  }

  /** Has the model that came along set off from where it was on the page before. The browser moves its picture, which stays live. */
  function unpack({ id, x, y, off }: Carried, transition: ViewTransition) {
    const panel = panels.find((p) => p.id === id);
    const d = panel && inWindow(panel);
    if (!d) return; // (its place here is out of sight: then it just fades with the page)
    const { panel: arriving } = d;
    name(arriving, true);
    arriving.turning = { from: off };
    transition.ready.then(
      () => {
        const to = middle(d);
        document.documentElement.animate(
          { translate: [`${x - to.x}px ${y - to.y}px`, "0px 0px"] },
          { duration: GLIDE, easing: "cubic-bezier(0.65, 0, 0.35, 1)", pseudoElement: "::view-transition-new(model)" }
        );
        arriving.turning = { from: off, start: performance.now() };
      },
      () => (arriving.turning = undefined) // (skipped)
    );
    const done = () => {
      if (arriving !== leaving) name(arriving, false);
    };
    transition.finished.then(done, done);
  }

  resize();
  if (carried && transition && !reduceMotion) unpack(carried, transition);
  frame(performance.now()); // (now, not in the next frame: the page may be about to be shown)

  function stop() {
    abort.abort();
    cancelAnimationFrame(raf);
    observer.disconnect();
    for (const h of holds) h.cancel();
    for (const { picture } of panels) picture.canvas.width = 0; // (lets go of its memory now, not whenever the page is collected)
  }

  return { stop, pack, packed };
}
