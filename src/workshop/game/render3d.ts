import {
  AdditiveBlending,
  AmbientLight,
  BoxGeometry,
  CanvasTexture,
  Color,
  ColorManagement,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  HalfFloatType,
  HemisphereLight,
  LinearFilter,
  LinearMipmapLinearFilter,
  LinearSRGBColorSpace,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  OrthographicCamera,
  PCFShadowMap,
  PlaneGeometry,
  Plane,
  Raycaster,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  Shape,
  ShadowMaterial,
  Texture,
  UnsignedByteType,
  RGBAFormat,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  WebGLRenderer,
} from "three";
import { bakeStatic, canJoinAcross, joinAcross } from "./bake";
import { attachLap } from "./drive";
import { attachFlight, attachMedic, attachScout } from "./dtcflight";
import { attachErrand } from "./errand";
import { attachUav } from "./uavflight";
import { attachPowerPlay } from "./ppcycle";
import { attachCenterStage } from "./cscycle";
import { attachCycle } from "./robotcycle";
import { attachRobotVisit } from "./robotvisit";
import { addHitBox } from "./glow";
import { FOREST_REACH, buildForest } from "./forest";
import type { Forest, ForestReach } from "./forest";
import { FTC_APRON } from "./ftc";
import { GROUND_MARGIN, buildApron, buildGroundLayer, buildLot } from "./ground";
import type { Lot } from "./ground";
import { createModel, tireModel, woodTexture } from "./models";
import type { AnimCtx } from "./models";
import { sceneryModel } from "./scenery";
import type { PropFocus, Rect } from "./scenes";
import { TILE } from "./world";
import type { World, Zone } from "./world";

// Colors are authored as plain sRGB hex values; lighting is tuned by eye, so no color management.
ColorManagement.enabled = false;

const TILT = (58 * Math.PI) / 180; // camera elevation above the horizon
const YAW = 0;
const CAM_DIST = 2500; // orthographic: distance only has to clear the scene
// How fast the camera eases toward where it is going, per second (an exponential approach: it is 90% there after 2.3 / rate seconds).
const ZOOM_RATE = 6.5; // into a project: about a third of a second
/** The vehicles that drive to the name, in the groups they light up and are pressed in: the car by itself, and the three FTC robots as one. */
const VISITOR_GROUP: Record<string, string> = {
  formula: "car",
  "ftc-robot-pp": "robots",
  "ftc-robot-cs": "robots",
  "ftc-robot-itd": "robots",
};
// The name's card is a timed glide instead, slow to start and slow to finish, into it and out of it: an exponential approach does
// most of its moving at the start, when the formula car is still in the garage, and the view leaves it behind.
const ABOUT_ZOOM_SECONDS = 2.25;
/** Cap on the device pixel ratio we render at (keeps big/hi-dpi screens fast). */
const MAX_RENDER_RATIO = 1.5;

// ------------------------------------------------------------------ "cinematic miniature" post pass
// A muted green/warm grade, vignette and film grain (heavier on the dark surface around the map), plus the focus blur.
const POST_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// The focus blur, a gaussian over both axes (a 5x5 grid of taps, the one-dimensional weights multiplied), so that it is round, not
// a vertical smear. It is drawn on its own at half the size (a quarter of the pixels: it is a blur, so nothing is lost), only while
// it can be seen, and the grade below lays it over the picture.
const BLUR_FS = `
  uniform sampler2D tColor;
  uniform vec2 texel; // of the full-size picture: the radius is in its pixels
  uniform vec4 focusRect;
  uniform float focusAmt;
  uniform vec3 voidCol;
  varying vec2 vUv;

  vec3 scene(vec2 uv) {
    vec4 t = texture2D(tColor, uv);
    return t.rgb + (1.0 - t.a) * voidCol;
  }

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
  }

  void main() {
    float outside = max(max(focusRect.x - vUv.x, vUv.x - focusRect.z), max(focusRect.y - vUv.y, vUv.y - focusRect.w));
    float away = smoothstep(0.0, 0.16, outside) * focusAmt; // 0 inside the focused box, 1 well outside
    float blur = away * 3.2; // radius in pixels
    vec3 c = scene(vUv);
    if (blur > 0.05) {
      float offs[3] = float[3](0.0, 1.3846153846, 3.2307692308);
      float wts[3] = float[3](0.2270270270, 0.3162162162, 0.0702702703);
      c = vec3(0.0);
      for (int j = -2; j <= 2; j++) {
        for (int i = -2; i <= 2; i++) {
          vec2 o = vec2(sign(float(i)) * offs[abs(i)], sign(float(j)) * offs[abs(j)]) * texel * blur;
          c += scene(vUv + o) * (wts[abs(i)] * wts[abs(j)]);
        }
      }
    }
#ifdef DITHER
    // (an 8-bit target rounds a smooth blur into bands, which the grade then brightens: a step of noise hides them)
    c += (hash(gl_FragCoord.xy) + hash(gl_FragCoord.xy + 17.0) - 1.0) / 255.0;
#endif
    gl_FragColor = vec4(c, 1.0);
  }
`;

const POST_FS = `
  uniform sampler2D tColor;
  uniform sampler2D tBlur; // the blurred picture (BLUR_FS), at half the size
  uniform vec2 texel;
  uniform vec2 res;
  uniform vec4 focusRect; // focused project box in screen uv (minX, minY, maxX, maxY)
  uniform float focusAmt;
  uniform float pure; // 0 the graded picture .. 1 the scene's own pixels (zoomed right into a photo)
  uniform float golden; // 0 the usual grade .. 1 an amber cast over it (late afternoon)
  uniform vec3 voidCol;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
  }

  // the scene target is cleared to alpha 0 (premultiplied, so black); lay whatever is not covered over the dark surface
  vec3 scene(vec2 uv) {
    vec4 t = texture2D(tColor, uv);
    return t.rgb + (1.0 - t.a) * voidCol;
  }

  void main() {
    // focus: blur everything outside the chosen project box (nothing is blurred otherwise)
    float outside = max(max(focusRect.x - vUv.x, vUv.x - focusRect.z), max(focusRect.y - vUv.y, vUv.y - focusRect.w));
    float away = smoothstep(0.0, 0.16, outside) * focusAmt; // 0 inside the focused box, 1 well outside
    float blur = away * 3.2; // radius in pixels
    vec4 here = texture2D(tColor, vUv);
    float bg = 1.0 - here.a; // the scene clears to alpha 0, so this is how much of this pixel is the dark surface
    vec3 mid = here.rgb + bg * voidCol; // (this pixel, as scene(vUv) gives it)
    // the blur, from its own pass (below a pixel of radius it is mostly the sharp picture: the half-size copy is a little softer)
    vec3 c = mid;
    if (blur > 0.05) c = mix(mid, texture2D(tBlur, vUv).rgb, clamp(blur / 1.5, 0.0, 1.0));

    // grade: slightly muted, warm highlights, cool green-teal shadows, a little contrast
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(l), c, 0.86);
    c += vec3(0.010, 0.030, 0.026) * (1.0 - l);        // shadows lean green/teal
    c *= mix(vec3(1.0), vec3(1.07, 1.02, 0.90), l);     // highlights lean warm
    c = mix(c, c * vec3(1.05, 0.99, 0.91), golden);     // late afternoon (the forest preview): the whole picture a touch amber
    c = (c - 0.5) * 1.05 + 0.5;
    c *= 1.14; // a little exposure: the scene is lit low and warm, keep it from going muddy

    // focus: everything outside the chosen project quietly drops back
    c = mix(c, vec3(dot(c, vec3(0.299, 0.587, 0.114))), 0.4 * away);
    c *= 1.0 - 0.42 * away;

    // vignette
    float v = smoothstep(1.05, 0.28, length((vUv - 0.5) * vec2(1.25, 1.0)));
    c *= mix(0.78, 1.0, v);

    // photo grain: fixed to the frame (it never moves). One render pixel, bell-shaped (-1..1); a touch stronger on the
    // dark surface around the map (bg = 1) than over the map itself (bg = 0). Subtle from afar, visible up close.
    vec2 px = floor(vUv * res);
    float grain = hash(px) + hash(px + 17.0) - 1.0;
    c += grain * 0.025 * bg;

    // zoomed right into a photo: no grade at all (no muting, tint, exposure, vignette or grain), so the pixels on screen
    // are the photo's own; only the dimming away from it stays, for the margins round it
    vec3 raw = mid * (1.0 - 0.42 * away);
    // A step of dither on the whole picture (a bell-shaped plus or minus one level of the 8-bit screen): the vignette, the dimming
    // and the blur are smooth gradients, which the screen would round into bands. Not on the photo itself when zoomed right
    // into it (its pixels are left as they are), only on the dimmed margins round it.
    float dither = (hash(px + 41.0) + hash(px + 73.0) - 1.0) / 255.0 * (1.0 - pure * (1.0 - away));
    gl_FragColor = vec4(mix(c, raw, pure) + dither, 1.0);
  }
`;

/**
 * How the map ends. "cut": a crisp straight edge with a soft shadow on the dark surface; "slab": the map is a raised
 * wooden board whose front side you can see; "fade": the ground dissolves into the grainy dark.
 */
export type EdgeMode = "cut" | "slab" | "fade";
const SLAB_H = 28; // thickness of the board in "slab" mode
const VOID = "#1d1e24"; // the dark surface the map sits on

/**
 * The forest is its own page (`/forest`): the projects living in a forest clearing, with no square yard under them. The camera
 * backs off by `FOREST_PAD` to take the first trees in, whose tops reach `FOREST_TOP`: the big trees are taller than that, and
 * their tops run off the top and sides of the screen on purpose. Everywhere else, the map is the grey yard.
 */
const FOREST_PAD = 3 * TILE;
/** How far past the map the shadow-catching sheet reaches in the forest: the longest shadow (a crane about 80 high at a 24 degree sun) is about 190. */
const FOREST_SHADOW_PAD = 260;
/** The paved lot's sheet lies at this height (over the ground's layers, which reach 0.13); its glow lies this much above it. */
const LOT_Y = 0.14;
const LOT_GLOW_LIFT = 0.25;
const FOREST_TOP = 70;
function inForest(): boolean {
  return typeof location !== "undefined" && /(^|\/)forest\/?$/.test(location.pathname);
}
const SHADOW_PAD = 3 * TILE; // how far the drop shadow's texture reaches past the map

/** Defaults for the hover effect on a project box (a scene can override via `scene.hover`). */
const LIFT = 4; // world px the props rise (scene.hover.lift is in these units now)
const GLOW = 0.12; // how much brighter the ground gets (white overlay opacity)

/** A prop's zoom-in behaviour (`Prop.focus`) with every field filled in. */
interface ResolvedFocus {
  sx: number;
  sy: number;
  sz: number;
  dx: number;
  dz: number;
}

function resolveFocus(f: PropFocus): ResolvedFocus {
  const sy = f.scale ?? 1;
  return { sx: f.sx ?? sy, sy, sz: f.sz ?? sy, dx: f.dx ?? 0, dz: f.dz ?? 0 };
}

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

function dappleTexture(): CanvasTexture {
  // soft dark-green blobs, like light filtering through leaves; tiles seamlessly enough at low opacity
  const size = 256;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  let seed = 7;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 46; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 12 + rand() * 26;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        g.addColorStop(0, "rgba(10,28,16,0.55)");
        g.addColorStop(1, "rgba(10,28,16,0)");
        ctx.fillStyle = g;
        ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(3, 3);
  return t;
}

/** A soft dark blob (for a drop shadow): a blurred rectangle `inner` units wide inside a `total`-unit square. */
function blurredRectTexture(total: number, inner: number, blur: number): CanvasTexture {
  const size = 512;
  const k = size / total;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  // shadowBlur only blurs the shadow, so draw the rectangle far off-canvas and cast its shadow back in
  const far = size * 4;
  ctx.shadowColor = "rgba(0,0,0,0.85)";
  ctx.shadowBlur = blur * k;
  ctx.shadowOffsetX = far;
  const o = ((total - inner) / 2) * k;
  ctx.fillRect(o - far, o, inner * k, inner * k);
  return new CanvasTexture(c);
}

/**
 * A pool of warm light with no edge to speak of (the forest preview's glow: a ring round a rectangle needs a border to sit on,
 * and on the lawn there is none). Brightest in the middle, fading out well before the texture's edge, in a rounded-square shape
 * that follows a project's box without showing its corners. `peak` is how bright it is at its middle (0..1).
 */
function spotlightTexture(peak: number): CanvasTexture {
  const S = 256;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(S, S);
  const P = 2.6; // 2 is an ellipse, higher is squarer
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const u = Math.abs(((i + 0.5) / S) * 2 - 1);
      const v = Math.abs(((j + 0.5) / S) * 2 - 1);
      const r = Math.pow(Math.pow(u, P) + Math.pow(v, P), 1 / P);
      const t = Math.min(1, Math.max(0, (r - 0.25) / 0.75));
      const a = peak * (1 - t * t * (3 - 2 * t));
      const o = (j * S + i) * 4;
      img.data[o] = 255;
      img.data[o + 1] = 226;
      img.data[o + 2] = 168;
      img.data[o + 3] = Math.round(255 * a);
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.minFilter = t.magFilter = LinearFilter;
  t.generateMipmaps = false;
  return t;
}

/** A soft warm halo just outside a rectangle (the glow that invites a click): `w` x `h` units, the rectangle `margin` in from each edge. */
function haloTexture(w: number, h: number, margin: number, radius = 0): CanvasTexture {
  const size = 512;
  const k = size / w;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = Math.max(2, Math.round(h * k));
  const ctx = c.getContext("2d")!;
  // (with a `radius` the outline's corners are rounded, which the forest preview wants: no hard square glowing in it)
  const outline = (x: number, y: number) => {
    ctx.beginPath();
    if (radius > 0) ctx.roundRect(x, y, (w - 2 * margin) * k, (h - 2 * margin) * k, radius * k);
    else ctx.rect(x, y, (w - 2 * margin) * k, (h - 2 * margin) * k);
  };
  // as in blurredRectTexture: only the shadow is wanted, so the outline is drawn far off-canvas and its shadow cast back in
  const far = size * 4;
  ctx.shadowColor = "rgb(255, 243, 214)";
  ctx.shadowBlur = margin * 0.9 * k;
  ctx.shadowOffsetX = far;
  ctx.lineWidth = margin * 0.35 * k;
  ctx.strokeStyle = "#fff";
  outline(margin * k - far, margin * k);
  ctx.stroke();
  ctx.stroke(); // (twice: one pass of a shadow is too faint to read on the dark ground)
  ctx.stroke();
  // the glow is for the outside only: the inside of the outline is cleared, so the area itself stays as it is lit
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.globalCompositeOperation = "destination-out";
  outline(margin * k, margin * k);
  ctx.fill();
  return new CanvasTexture(c);
}

/** Alpha mask for the "fade" mode: opaque over the map, falling to transparent across the margin around it. */
function fadeMaskTexture(total: number, inner: number): CanvasTexture {
  const size = 512;
  const k = size / total;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, size, size);
  const far = size * 4;
  const margin = (total - inner) / 2;
  // a white rectangle reaching halfway into the margin, blurred so it is fully opaque over the map and gone at the end
  const grow = margin * 0.5;
  ctx.shadowColor = "#fff";
  ctx.shadowBlur = margin * 0.6 * k;
  ctx.shadowOffsetX = far;
  const o = (margin - grow) * k;
  const s = (inner + grow * 2) * k;
  ctx.fillRect(o - far, o, s, s);
  const t = new CanvasTexture(c);
  t.minFilter = LinearFilter;
  t.generateMipmaps = false;
  return t;
}

export class Renderer3D {
  readonly scene = new Scene();
  readonly camera = new OrthographicCamera(-1, 1, 1, -1, 1, 6000);
  private renderer: WebGLRenderer;
  private colorTarget: WebGLRenderTarget;
  private blurTarget: WebGLRenderTarget; // half the size of `colorTarget`: the focus blur is drawn into it (see BLUR_FS)
  private blurScene = new Scene();
  private blurQuad: ShaderMaterial;
  private quadScene = new Scene();
  private quadCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: ShaderMaterial;
  private raycaster = new Raycaster();
  private groundPlane = new Plane(new Vector3(0, 1, 0), 0);
  private center: Vector3;
  private pickables: Object3D[] = [];
  private zoneModels = new Map<string, Object3D[]>();
  /** The projects that stand on a lifting lot (the forest preview), and the one the invitation glow belongs to. */
  private lotZones = new Set<string>();
  private inviteZone = "";
  private zoneGlow = new Map<string, Mesh>();
  /** The pulsing halo round the racing area that says "start here" (`on` until the viewer opens something). */
  private invite: { mesh: Mesh; on: boolean; amount: number } | null = null;
  /** The light on the ground in the middle of the three FTC robots when they stand beside the name and the pointer is over them (it eases in and out). */
  private robotsGlow: { mesh: Mesh; amount: number; cx: number; cz: number; rx: number; rz: number; zoneId: string } | null = null;
  /** Per-model animation callbacks (see `userData.animate` in models.ts) grouped by zone. */
  private animators: { fn: (c: AnimCtx) => void; zoneId: string; pauseOnHover: boolean }[] = [];
  /** Props that grow and move while their project is zoomed into (`Prop.focus`), with the placement they start from. */
  private focusProps: {
    model: Object3D;
    zoneId: string;
    wide: ResolvedFocus;
    tall: ResolvedFocus;
    baseScale: number;
    x: number;
    z: number;
  }[] = [];
  private zoneFocus = new Map<string, number>(); // per project, 0..1, eased in step with the camera
  /** A portrait screen: projects that have a stacked layout for it use that when zoomed in (see `Scene.focusAreaTall`). */
  private tall = false;
  /** Everything that is part of the map. It scales up about a project while that project is zoomed into (`Scene.zoom`). */
  private root = new Group();
  private mapZoom = { x: 0, z: 0, scale: 1 };
  private hoverAmount = new Map<string, number>();
  private frozenT = new Map<string, number>();
  private reduceMotion = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  private wpp = 1; // world units per rendered pixel (changes while the camera zooms)
  // camera framing: `base` fits the whole map, `view` is what is on screen, `target` is where it is easing to
  private base = { wpp: 1, left: 0, top: 0 };
  private view = { wpp: 1, left: 0, top: 0 };
  private target = { wpp: 1, left: 0, top: 0 };
  private focused: { zoneId: string; panel: "left" | "right" | "bottom"; frac: number } | null = null;
  private focusAmt = 0; // 0..1, eased: how strongly the rest of the map is dimmed/blurred
  /** The name's card is being glided to or from: when that began (-1: not yet seen by `draw`), and how far along the glide was last frame (0..1). */
  private glide: { start: number; done: number } | null = null;
  /**
   * Zoomed into something on the focused project (world points to frame), rather than the project as a whole. `normal`
   * is the way the points face: the camera looks along it, so what it shows is square-on, not foreshortened.
   */
  private focusPts: { zoneId: string; points: Vector3[]; fill: number; normal: Vector3 } | null = null;
  /** Which way the camera looks from (a unit vector from the map's centre to the camera): the map's tilt, or square-on. */
  private baseDir = new Vector3(0, 1, 0);
  private camDir = new Vector3(0, 1, 0);
  private targetDir = new Vector3(0, 1, 0);
  /** A camera used only to work out view matrices for an orientation the camera has not got to yet. */
  private scratchCam = new OrthographicCamera(-1, 1, 1, -1, 1, 6000);
  private pureAmt = 0; // 0..1, eased: how much of the grade is skipped (it is, zoomed right into a photo)
  private lastTime = 0;
  private focusRect = new Vector4(0, 0, 0, 0);
  private dapple: CanvasTexture;
  private mapSize: number;
  private edge: EdgeMode = "cut";
  private forest = false;
  private forestScene: Forest | null = null;
  private leafMask: CanvasTexture | null = null;
  private groundMesh!: Mesh;
  private catcherMesh!: Mesh;
  private leavesMesh!: Mesh;
  private groundTex!: CanvasTexture;
  private edgeMask!: CanvasTexture;
  private edgeShadow!: Mesh;
  private slab!: Mesh;
  private width = 1;
  private height = 1;
  private sun!: DirectionalLight;
  private disposed = false;
  /** What the last scene draw cost, kept because `renderer.info` is reset by the post pass that follows it (dev only). */
  private drawn = { calls: 0, triangles: 0 };
  /** How many meshes the props had when built, and how many are left once the static ones are joined (see bake.ts). */
  private merged = { from: 0, to: 0 };

  constructor(
    private canvas: HTMLCanvasElement,
    private world: World
  ) {
    this.mapSize = world.w * TILE;
    this.center = new Vector3(this.mapSize / 2, 0, this.mapSize / 2);

    this.renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false });
    this.renderer.outputColorSpace = LinearSRGBColorSpace;
    // a material may carry its own clipping planes (the light table's film is cut off at the plate while it slides)
    this.renderer.localClippingEnabled = true;
    this.renderer.shadowMap.enabled = true;
    // (three has dropped PCFSoftShadowMap and draws PCFShadowMap in its place, with a console warning: this is what it drew)
    this.renderer.shadowMap.type = PCFShadowMap;
    // alpha 0 marks "nothing drawn here" in the scene target; the post pass uses it to grain the surface around the map
    this.renderer.setClearColor(new Color(VOID), 0);

    this.colorTarget = new WebGLRenderTarget(1, 1, {
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      format: RGBAFormat,
      type: UnsignedByteType,
      depthBuffer: true,
      samples: 4, // multisampled, so edges are smooth rather than pixelated
    });

    // 16 bits a channel where the GPU can draw into them (a smooth blur keeps its steps small; the 8-bit scene target it reads
    // is already rounded, but this one would round it again before the grade brightens it), else 8 bits and a dither
    const deep = this.renderer.extensions.has("EXT_color_buffer_float") || this.renderer.extensions.has("EXT_color_buffer_half_float");
    this.blurTarget = new WebGLRenderTarget(1, 1, {
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      format: RGBAFormat,
      type: deep ? HalfFloatType : UnsignedByteType,
      depthBuffer: false,
    });

    this.quad = new ShaderMaterial({
      vertexShader: POST_VS,
      fragmentShader: POST_FS,
      uniforms: {
        tColor: { value: this.colorTarget.texture },
        tBlur: { value: this.blurTarget.texture },
        texel: { value: new Vector2(1, 1) },
        res: { value: new Vector2(1, 1) },
        focusRect: { value: new Vector4(0, 0, 0, 0) },
        focusAmt: { value: 0 },
        pure: { value: 0 },
        golden: { value: 0 },
        voidCol: { value: new Color(VOID) },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.quadScene.add(new Mesh(new PlaneGeometry(2, 2), this.quad));
    // the blur pass reads the same numbers as the grade (the uniforms are shared, so they are set once a frame)
    const { tColor, texel, focusRect, focusAmt, voidCol } = this.quad.uniforms;
    this.blurQuad = new ShaderMaterial({
      vertexShader: POST_VS,
      fragmentShader: BLUR_FS,
      defines: deep ? {} : { DITHER: 1 },
      uniforms: { tColor, texel, focusRect, focusAmt, voidCol },
      depthTest: false,
      depthWrite: false,
    });
    this.blurScene.add(new Mesh(new PlaneGeometry(2, 2), this.blurQuad));

    this.dapple = dappleTexture();
    this.forest = inForest();
    this.quad.uniforms.golden.value = this.forest ? 1 : 0;
    this.buildScene();
    const q = typeof location !== "undefined" ? new URLSearchParams(location.search).get("edge") : null;
    // (the forest's floor runs right up to the yard, so the board's side and the fade have no place in it)
    this.setEdge(!this.forest && (q === "slab" || q === "fade") ? q : "cut");
  }

  private buildScene() {
    const { scene, world, mapSize } = this;

    // low warm sun from the front-left (long soft shadows toward the back-right) plus a cool sky fill. In the forest preview it
    // is late afternoon: the sun is lower (24 degrees, not 28: the shadow map's bounds below hold at that, they only grow looser),
    // deeper in color, and a little stronger, as the lower it is the less it lights what faces up.
    const late = !!this.forest;
    scene.add(new HemisphereLight(late ? "#c9d4ef" : "#d8e4ff", late ? "#807660" : "#8d826f", late ? 0.85 : 0.95));
    scene.add(new AmbientLight("#ffffff", 0.22));
    const sun = (this.sun = new DirectionalLight(late ? "#ffc994" : "#ffd9a6", late ? 2.7 : 2.4));
    sun.position.set(mapSize / 2 - 420, late ? 252 : 300, mapSize / 2 + 380);
    sun.target.position.copy(this.center);
    sun.castShadow = true;
    sun.shadow.radius = 4;
    // The shadow map is fitted to what can cast a shadow onto what is seen, in the sun's own view (x across, y up it). The
    // map is 768 across and tall, and the sun looks at it from the front-left, 28 degrees up, so the map's footprint there
    // is 1084 x 630 (heights up to 260 added: the cranes are 78, and a zoomed project's props grow). The photography page,
    // zoomed, shows the region round the table, which reaches a little past the map to the right. The numbers below are
    // that, with a margin, and the map has the same 3 texels a unit as the square 1360 x 1360 one it replaced, in about half
    // the texels. (If the map, the sun or the tallest prop changes, work these out again: project the corners of the map's
    // box onto the sun's right and up axes.)
    const cam = sun.shadow.camera;
    cam.left = -590;
    cam.right = 630;
    cam.top = 490;
    cam.bottom = -300;
    sun.shadow.mapSize.set(3664, 2384); // (3 texels a unit across the 1220 x 790 window)
    cam.near = 50;
    cam.far = 1700;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.6;
    scene.add(sun, sun.target);

    // everything below belongs to the map and goes in `map`, which is what scales when a project is zoomed into
    const map = this.root;
    scene.add(map);

    // ground: the 2D floor drawing as a smooth texture, a shadow-catching overlay and drifting leaf-shade
    // (the texture also holds a margin of plain asphalt past the map, which only "fade" mode reveals)
    // (in the forest preview it holds only what is painted on the ground, on a clear sheet over the forest floor: see setEdge)
    const tex = new CanvasTexture(buildGroundLayer(world, !!this.forest));
    tex.minFilter = LinearMipmapLinearFilter;
    tex.magFilter = LinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 8;
    tex.premultiplyAlpha = !!this.forest; // (so the clear parts do not darken the edges of what is painted)
    this.groundTex = tex;
    const ground = new Mesh(new PlaneGeometry(mapSize, mapSize), new MeshBasicMaterial({ map: tex, premultipliedAlpha: !!this.forest }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.copy(this.center);
    ground.renderOrder = -1;
    map.add(ground);
    this.groundMesh = ground;
    // (in the forest the catcher reaches well past the map, to the north and east where the shadows of the cranes and the garage
    // fall, which are the way the sun throws them: over the forest floor, not off the edge of a square. The shadow map already
    // covers that ground: see the frustum above)
    const catcherSize = this.forest ? mapSize + 2 * FOREST_SHADOW_PAD : mapSize;
    const shadowCatcher = new Mesh(new PlaneGeometry(catcherSize, catcherSize), new ShadowMaterial({ color: "#0b1220", opacity: 0.4 }));
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.set(this.center.x, 0.05, this.center.z);
    shadowCatcher.receiveShadow = true;
    map.add(shadowCatcher);
    this.catcherMesh = shadowCatcher;
    // (in the forest the leaf shade is not a square: it reaches past the map, with the same blobs in the same places as on the map)
    const leafSize = this.forest ? mapSize + 2 * FOREST_PAD * 2 : mapSize;
    const leafGeo = new PlaneGeometry(leafSize, leafSize);
    if (this.forest) {
      const uv = leafGeo.attributes.uv;
      // (the plane's own 0..1 coordinates are kept as a second set, for the mask that says where the shade is: see below)
      leafGeo.setAttribute("uv1", uv.clone());
      for (let i = 0; i < uv.count; i++) {
        const x = this.center.x + leafGeo.attributes.position.getX(i);
        const z = this.center.z - leafGeo.attributes.position.getY(i);
        uv.setXY(i, x / mapSize, 1 - z / mapSize);
      }
    }
    const leaves = new Mesh(leafGeo, new MeshBasicMaterial({ map: this.dapple, transparent: true, opacity: 0.34, depthWrite: false }));
    leaves.rotation.x = -Math.PI / 2;
    leaves.position.set(this.center.x, 0.08, this.center.z);
    leaves.renderOrder = 0.5;
    map.add(leaves);
    this.leavesMesh = leaves;

    // scene props
    for (const zone of world.zones) {
      const still: { model: Object3D; matrix: Matrix4 }[] = []; // props that stand still, to be joined into one group (below)
      let stillMeshes = 0;
      for (const p of zone.scene.props) {
        const fp = p.solid;
        const model = sceneryModel(p.sprite, fp, p, world.zones) ?? createModel(p.sprite, fp, world.zones);
        // the meshes of one material that move together are joined (a prop that moves says which of its parts do: see bake.ts)
        const baked = bakeStatic(model);
        this.merged.from += baked.from;
        this.merged.to += baked.to;
        const cx = p.x;
        let cz = p.y - 2;
        if (p.angle !== undefined) cz = p.y;
        else if (fp?.kind === "rect") cz = p.y - fp.h / 2;
        else if (fp?.kind === "circle") cz = p.y - fp.r;
        model.position.set(cx, p.elevation ?? 0, cz);
        model.userData.baseY = p.elevation ?? 0;
        if (p.angle !== undefined) model.rotation.y = -p.angle;
        model.scale.setScalar(VISUAL_SCALE[p.sprite.split("-")[0]] ?? 1);
        // a prop that never changes, and is not moved by anything else, is not added on its own: its meshes are joined with those of
        // the others of its zone (they rise together on hover, so one group does for all)
        if (!p.focus && !p.drive && !p.errand && !p.cycle && !p.ppCycle && !p.csCycle && !p.flight && !p.scout && !p.medic && !p.uav && canJoinAcross(model)) {
          model.updateMatrix();
          still.push({ model, matrix: model.matrix.clone() });
          stillMeshes += baked.to;
          continue;
        }
        if (p.focus) {
          const wide = resolveFocus(p.focus);
          this.focusProps.push({
            model,
            zoneId: zone.id,
            wide,
            tall: p.focus.tall ? resolveFocus(p.focus.tall) : wide,
            baseScale: model.scale.x,
            x: model.position.x,
            z: model.position.z,
          });
        }
        model.userData.zoneId = zone.id;
        model.userData.sprite = p.sprite;
        if (model.userData.liftOverlay) this.addLiftOverlay(model, model.userData.liftOverlay);
        if (p.drive) attachLap(model, p.drive, p.visit);
        if (p.errand) attachErrand(model, p.errand, Math.PI / 2); // (he stops facing south, toward the grill)
        if (p.cycle) attachCycle(model, p.cycle);
        if (p.ppCycle) attachPowerPlay(model, p.ppCycle);
        if (p.csCycle) attachCenterStage(model, p.csCycle);
        if (p.flight) attachFlight(model, p.flight);
        if (p.scout) attachScout(model, p.scout);
        if (p.medic) attachMedic(model, p.medic);
        if (p.uav) attachUav(model, p.uav);
        if (p.robotVisit) attachRobotVisit(model, p.robotVisit); // (after its cycle: it wraps that)
        if (VISITOR_GROUP[p.sprite]) model.userData.visitGroup = VISITOR_GROUP[p.sprite];
        // (the robots light up when hovered, parked beside the name: the car has its glow built into its model)
        if (VISITOR_GROUP[p.sprite] === "robots") addHitBox(model, { w: 16, h: 18, d: 16 });
        model.traverse((o) => {
          if (typeof o.userData.animate === "function") {
            this.animators.push({ fn: o.userData.animate, zoneId: zone.id, pauseOnHover: !!zone.scene.animation?.pauseOnHover });
          }
        });
        map.add(model);
        this.pickables.push(model);
        let list = this.zoneModels.get(zone.id);
        if (!list) this.zoneModels.set(zone.id, (list = []));
        list.push(model);
      }
      // (the forest: a project with a car stands on a paved lot, which rises with it on hover)
      // (and the FTC project's stacks and driver station on a patch of gravel under them, the field itself on the grass)
      const lots: Lot[] = [];
      const carLot = this.forest ? buildLot(zone.scene.props) : null;
      if (carLot) {
        lots.push(carLot);
        this.lotZones.add(zone.id); // (its glows ride up with it)
      }
      if (this.forest && zone.variant === "ftc") {
        const a = zone.scene.area;
        lots.push(buildApron({ x: a.x + FTC_APRON.x, y: a.y + FTC_APRON.y, w: FTC_APRON.w, h: FTC_APRON.h }));
      }
      for (const lot of lots) {
        const model = this.lotModel(lot);
        model.userData.baseY = 0;
        model.userData.zoneId = zone.id;
        map.add(model);
        let list = this.zoneModels.get(zone.id);
        if (!list) this.zoneModels.set(zone.id, (list = []));
        list.push(model);
      }
      if (still.length) {
        const joined = joinAcross(still);
        this.merged.to += joined.to - stillMeshes;
        joined.group.userData.baseY = 0;
        joined.group.userData.zoneId = zone.id;
        joined.group.userData.sprite = "static"; // (what a click on one of them hits: the zone, which is all `pick` is used for)
        map.add(joined.group);
        this.pickables.push(joined.group);
        let list = this.zoneModels.get(zone.id);
        if (!list) this.zoneModels.set(zone.id, (list = []));
        list.push(joined.group);
      }
    }

    // hover glow: one brightening overlay per project box, hidden until hovered
    for (const zone of world.zones) {
      const a = zone.scene.area;
      // (in the forest the glow is a soft pool of light that reaches a little past the box, with no edge: see `spotlightTexture`)
      const glow = new Mesh(
        this.forest ? new PlaneGeometry(a.w * 1.3, a.h * 1.3) : new PlaneGeometry(a.w - 2, a.h - 2),
        new MeshBasicMaterial({
          color: this.forest ? "#ffffff" : "#fff3d6",
          map: this.forest ? spotlightTexture(1) : null,
          ...(this.forest ? { blending: AdditiveBlending } : {}),
          transparent: true,
          opacity: 0,
          depthWrite: false,
        })
      );
      glow.rotation.x = -Math.PI / 2;
      glow.position.set(a.x + a.w / 2, 0.12 + (this.lotZones.has(zone.id) ? LOT_GLOW_LIFT : 0), a.y + a.h / 2);
      glow.renderOrder = 1;
      glow.visible = false;
      map.add(glow);
      this.zoneGlow.set(zone.id, glow);
    }

    // the robots' glow: one soft warm pool of light on the ground under the middle of the three, where they park (see `visitor` in ftc.ts)
    {
      const stops: { x: number; y: number }[] = [];
      for (const zone of world.zones) for (const p of zone.scene.props) if (p.robotVisit) stops.push(p.robotVisit.path[p.robotVisit.path.length - 1]);
      if (stops.length) {
        const cx = stops.reduce((s, p) => s + p.x, 0) / stops.length;
        const cz = stops.reduce((s, p) => s + p.y, 0) / stops.length;
        const spanX = Math.max(...stops.map((p) => p.x)) - Math.min(...stops.map((p) => p.x));
        const spanZ = Math.max(...stops.map((p) => p.y)) - Math.min(...stops.map((p) => p.y));
        const c = document.createElement("canvas");
        c.width = c.height = 128;
        const x = c.getContext("2d")!;
        const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
        g.addColorStop(0, "rgba(255,217,166,1)");
        g.addColorStop(0.55, "rgba(255,217,166,0.55)");
        g.addColorStop(1, "rgba(255,217,166,0)");
        x.fillStyle = g;
        x.fillRect(0, 0, 128, 128);
        const mesh = new Mesh(
          new PlaneGeometry(spanX + 56, spanZ + 52),
          new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false })
        );
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(cx, 0.2, cz);
        mesh.renderOrder = 1;
        mesh.userData.noPick = true;
        mesh.visible = false;
        map.add(mesh);
        const zoneId = world.zones.find((z) => z.scene.props.some((p) => p.robotVisit))!.id;
        // (the ellipse the pool of light fills, a little inside its soft edge: that is where the robots can be hovered and pressed, however empty it is between them)
        this.robotsGlow = { mesh, amount: 0, cx, cz, rx: ((spanX + 56) / 2) * 0.85, rz: ((spanZ + 52) / 2) * 0.85, zoneId };
      }
    }

    // the invitation: a halo round the racing area, pulsing until something is opened (see `setInvite`)
    const racing = world.zones.find((z) => z.variant === "garage");
    if (racing) {
      const a = racing.scene.area;
      const margin = TILE;
      // (in the forest: a pool of light spreading well past the box instead of a ring along its edge, which has nothing to sit on)
      const w = this.forest ? a.w * 1.5 : a.w + 2 * margin;
      const h = this.forest ? a.h * 1.5 : a.h + 2 * margin;
      const mesh = new Mesh(
        new PlaneGeometry(w, h),
        this.forest
          ? new MeshBasicMaterial({ map: spotlightTexture(0.55), blending: AdditiveBlending, transparent: true, opacity: 0, depthWrite: false })
          : new MeshBasicMaterial({ map: haloTexture(w, h, margin, 0), transparent: true, opacity: 0, depthWrite: false })
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(a.x + a.w / 2, 0.13, a.y + a.h / 2);
      mesh.renderOrder = 1;
      mesh.visible = false;
      map.add(mesh);
      this.invite = { mesh, on: false, amount: 0 };
      this.inviteZone = racing.id;
      if (this.lotZones.has(racing.id)) mesh.position.y += LOT_GLOW_LIFT; // (over the lot, which sits above the ground's layers)
    }

    // yard tire piles (not in the forest, where there is no yard)
    for (const item of this.forest ? [] : world.items) {
      const t = tireModel();
      t.position.set(item.tx * TILE + TILE / 2, 0, item.ty * TILE + TILE / 2);
      map.add(t);
    }

    // everything that is solid casts and receives soft shadows
    scene.traverse((o) => {
      const m = o as Mesh;
      if (m.isMesh && !(m.material instanceof ShadowMaterial) && m !== ground && m !== leaves) {
        if (m.castShadow === undefined) m.castShadow = true;
      }
    });

    // ---- the edge of the board: drop shadow, wooden slab, fade mask (setEdge picks which are used)
    const total = mapSize + 2 * SHADOW_PAD;
    const shadow = new Mesh(
      new PlaneGeometry(total, total),
      new MeshBasicMaterial({ map: blurredRectTexture(total, mapSize, 26), transparent: true, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.renderOrder = -2;
    shadow.castShadow = false;
    map.add(shadow);
    this.edgeShadow = shadow;

    const wood = woodTexture();
    wood.wrapS = RepeatWrapping;
    wood.repeat.set(3, 1);
    const side = new MeshLambertMaterial({ map: wood });
    const slab = new Mesh(new BoxGeometry(mapSize, SLAB_H, mapSize), side);
    slab.position.set(this.center.x, -SLAB_H / 2 - 0.05, this.center.z);
    slab.castShadow = false;
    map.add(slab);
    this.slab = slab;

    this.edgeMask = fadeMaskTexture(mapSize + 2 * GROUND_MARGIN, mapSize);

    // the preview forest goes in last, after the shadow flags above: it casts none and takes none
    if (this.forest) {
      this.forestScene = buildForest(
        mapSize,
        world.zones.map((z) => ({
          kind: z.kind,
          area: z.scene.area,
          route: z.scene.props.find((p) => p.drive)?.drive?.map((p) => ({ x: p.x, z: p.y })),
          door: z.variant === "ftc" ? z.scene.building : undefined,
        })),
        sun.position.clone().sub(this.center).normalize(),
        this.forestReach(mapSize)
      );
      map.add(this.forestScene.group);
      // the leaf shade is mostly under the trees: a mask thins it out toward the middle of the clearing
      this.leafMask = this.forestScene.canopyMask(leafSize);
    }
  }

  /**
   * A floor that rises with its project (a model with `userData.liftOverlay = { w, d, y }`) cannot use the ground's shadow
   * catcher and leaf shade, which lie only a few hundredths above the ground: once it has risen it covers them, and while it is
   * landing it passes through their height, where the two surfaces are too close to tell apart in depth and the shadows
   * flicker. So the floor sheet rests above all of the ground's layers (at height `y` on the model, over the hover glow at
   * 0.12 too), which can then never show through, and carries a catcher and a leaf shade of its own, covering the same patch
   * of the map, at every height. They sit just above the sheet, so shadows and dapple stay on it, rising or at rest.
   */
  private addLiftOverlay(model: Object3D, { w, d, y }: { w: number; d: number; y: number }, withLeaves = true) {
    const { mapSize } = this;
    const catcher = new Mesh(new PlaneGeometry(w, d), new ShadowMaterial({ color: "#0b1220", opacity: 0.4 }));
    catcher.rotation.x = -Math.PI / 2;
    catcher.position.y = y + 0.02;
    catcher.receiveShadow = true;
    // the leaf shade takes the texture coordinates of this patch of the ground's, so it carries on from it
    const geo = new PlaneGeometry(w, d);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const x = model.position.x + (uv.getX(i) - 0.5) * w;
      const z = model.position.z - (uv.getY(i) - 0.5) * d;
      uv.setXY(i, x / mapSize, 1 - z / mapSize);
    }
    const leaves = new Mesh(geo, new MeshBasicMaterial({ map: this.dapple, transparent: true, opacity: 0.34, depthWrite: false }));
    leaves.rotation.x = -Math.PI / 2;
    leaves.position.y = y + 0.05;
    leaves.renderOrder = 0.5;
    model.add(catcher);
    if (withLeaves) model.add(leaves);
  }

  /**
   * The paved lot of the forest preview as an object that rises with its project: a sheet of its own (see `buildLot`) lying over
   * all the ground's layers (the car's lot, or the FTC project's carpet), with its own shadow catcher (see `addLiftOverlay`; the leaf shade is left off, the clearing has
   * hardly any) and a thin dark wall under it that only shows once the lot has risen, so that it reads as a slab. The sheet is cut
   * out at its edge (not blended), so that it hides the ground's layers under the lot and only there.
   */
  private lotModel(lot: Lot) {
    const g = new Group();
    g.position.set(lot.x + lot.w / 2, 0, lot.y + lot.h / 2);
    const tex = new CanvasTexture(lot.canvas);
    tex.minFilter = LinearMipmapLinearFilter;
    tex.magFilter = LinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 8;
    const sheet = new Mesh(new PlaneGeometry(lot.w, lot.h), new MeshBasicMaterial({ map: tex, alphaTest: 0.4 }));
    sheet.rotation.x = -Math.PI / 2;
    sheet.position.y = LOT_Y;
    sheet.castShadow = false;
    g.add(sheet);

    // the wall: the lot's outline, a little inside it, 6 deep (it is under the floor at rest)
    const hw = lot.hw - lot.inset;
    const hh = lot.hh - lot.inset;
    const r = lot.r - lot.inset;
    const outline = new Shape();
    outline.moveTo(-hw + r, -hh);
    outline.lineTo(hw - r, -hh);
    outline.absarc(hw - r, -hh + r, r, -Math.PI / 2, 0, false);
    outline.lineTo(hw, hh - r);
    outline.absarc(hw - r, hh - r, r, 0, Math.PI / 2, false);
    outline.lineTo(-hw + r, hh);
    outline.absarc(-hw + r, hh - r, r, Math.PI / 2, Math.PI, false);
    outline.lineTo(-hw, -hh + r);
    outline.absarc(-hw + r, -hh + r, r, Math.PI, Math.PI * 1.5, false);
    const geo = new ExtrudeGeometry(outline, { depth: 6, bevelEnabled: false, curveSegments: 10 });
    geo.rotateX(Math.PI / 2); // (the outline's y becomes the map's z, and the depth runs down)
    const wall = new Mesh(geo, new MeshBasicMaterial({ color: lot.wall }));
    wall.position.set(lot.cx - (lot.x + lot.w / 2), LOT_Y - 0.03, lot.cy - (lot.y + lot.h / 2));
    wall.castShadow = false;
    g.add(wall);

    this.addLiftOverlay(g, { w: lot.w, d: lot.h, y: LOT_Y }, false);
    return g;
  }

  /** Switch how the map ends (see EdgeMode). Safe to call at any time. */
  setEdge(mode: EdgeMode) {
    this.edge = mode;
    const { mapSize } = this;
    const fade = mode === "fade";
    const total = mapSize + 2 * GROUND_MARGIN;

    // ground, shadow catcher and leaf shade: exactly the map, or the map plus its fade margin
    const k = fade ? total / mapSize : 1;
    for (const m of [this.groundMesh, this.catcherMesh, this.leavesMesh]) m.scale.set(k, k, 1);
    this.groundTex.repeat.setScalar(fade ? 1 : mapSize / total);
    this.groundTex.offset.setScalar(fade ? 0 : GROUND_MARGIN / total);
    for (const m of [this.groundMesh, this.leavesMesh]) {
      const mat = m.material as MeshBasicMaterial;
      mat.alphaMap = fade ? this.edgeMask : m === this.leavesMesh ? this.leafMask : null;
      mat.transparent = fade || m === this.leavesMesh || !!this.forest; // (the forest's ground sheet is clear where nothing is painted)
      mat.needsUpdate = true;
    }

    this.edgeShadow.visible = !fade && !this.forest; // (a square drop shadow would show the map's corners)
    // the light is front-left, so the shadow falls a little toward the back-right
    this.edgeShadow.position.set(this.center.x + 7, mode === "slab" ? -SLAB_H - 0.1 : -0.2, this.center.z - 7);
    this.slab.visible = mode === "slab";
    this.fitCamera();
  }

  resize(innerW: number, innerH: number) {
    const ratio = Math.min(window.devicePixelRatio || 1, MAX_RENDER_RATIO);
    this.width = Math.max(2, Math.round(innerW * ratio));
    this.height = Math.max(2, Math.round(innerH * ratio));
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(this.width, this.height, false);
    this.canvas.style.width = "100%";
    this.canvas.style.height = "100%";
    this.colorTarget.setSize(this.width, this.height);
    this.blurTarget.setSize(Math.max(1, Math.round(this.width / 2)), Math.max(1, Math.round(this.height / 2)));
    this.quad.uniforms.texel.value.set(1 / this.width, 1 / this.height);
    this.quad.uniforms.res.value.set(this.width, this.height);
    this.tall = this.width < this.height * 0.9;
    this.fitCamera();
  }

  /**
   * How far past the map the forest has to go to fill this window: the camera fits the map in the window (see `fitCamera`) and
   * shows whatever is left over, sideways on a wide screen and up and down on a tall one. Worked out from the window as it is now
   * (at least a 16:9 one, so that a window made wider later still has trees); the trees thin out at the very end of it.
   */
  private forestReach(mapSize: number): ForestReach {
    const aspect = Math.min(3.2, Math.max(16 / 9, typeof window === "undefined" ? 2 : window.innerWidth / Math.max(1, window.innerHeight)));
    const portrait = typeof window !== "undefined" && window.innerWidth < window.innerHeight;
    const a = portrait ? window.innerWidth / Math.max(1, window.innerHeight) : aspect;
    // what the fit takes in on each axis, in view px (the map's depth is foreshortened by the tilt, its trees stand up)
    const w0 = (mapSize + 2 * FOREST_PAD) / 0.98;
    const h0 = ((mapSize + 2 * FOREST_PAD) * Math.sin(TILT) + FOREST_TOP * Math.cos(TILT)) / 0.98;
    const viewW = Math.max(w0, h0 * a);
    const viewH = viewW / a;
    const margin = 130; // (the end of the reach thins out over its last 110, and the camera also swings a little)
    return {
      x: Math.min(640, Math.max(FOREST_REACH, (viewW - mapSize) / 2 + margin)),
      z: Math.min(640, Math.max(FOREST_REACH, (viewH / Math.sin(TILT) - mapSize) / 2 + margin)),
    };
  }

  /** Orthographic camera at a fixed tilt, scaled so the whole map fits and centered on it. */
  private fitCamera() {
    const { camera, center, mapSize } = this;
    this.baseDir.set(Math.sin(YAW) * Math.cos(TILT), Math.sin(TILT), Math.cos(YAW) * Math.cos(TILT));
    const inv = this.viewInverse(this.baseDir);
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    // room around the map for whatever the edge adds: the fade margin, the board's side, the drop shadow
    const pad = this.forest ? FOREST_PAD : this.edge === "fade" ? GROUND_MARGIN : TILE * 1.25;
    for (const y of [this.edge === "slab" ? -SLAB_H : 0, this.forest ? FOREST_TOP : 45]) {
      for (const x of [-pad, mapSize + pad]) {
        for (const z of [-pad, mapSize + pad]) {
          const v = new Vector3(x, y, z).applyMatrix4(inv);
          minX = Math.min(minX, v.x);
          maxX = Math.max(maxX, v.x);
          minY = Math.min(minY, v.y);
          maxY = Math.max(maxY, v.y);
        }
      }
    }
    this.wpp = Math.max((maxX - minX) / (this.width * 0.98), (maxY - minY) / (this.height * 0.98));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    camera.left = cx - (this.width * this.wpp) / 2;
    camera.right = cx + (this.width * this.wpp) / 2;
    camera.top = cy + (this.height * this.wpp) / 2;
    camera.bottom = cy - (this.height * this.wpp) / 2;
    camera.updateProjectionMatrix();
    this.base = { wpp: this.wpp, left: camera.left, top: camera.top };
    this.camDir.copy(this.baseDir);
    this.targetDir.copy(this.baseDir);
    this.orient();
    this.retarget(true);
  }

  /** The world-to-view matrix of a camera looking at the map's centre from direction `dir` (without moving the camera). */
  private viewInverse(dir: Vector3) {
    const c = this.scratchCam;
    c.position.copy(this.center).addScaledVector(dir, CAM_DIST);
    c.lookAt(this.center);
    c.updateMatrixWorld(true);
    return c.matrixWorldInverse;
  }

  /** Points the camera along `camDir` (it always looks at the map's centre; the view window is what zooms and pans). */
  private orient() {
    const c = this.camera;
    c.position.copy(this.center).addScaledVector(this.camDir, CAM_DIST);
    c.lookAt(this.center);
    c.updateMatrixWorld(true);
  }

  /**
   * Zoom the camera onto a project box (or back out with null). `panel` is where the info panel sits and `frac` how much
   * of the screen it covers (0..1 of the width for left/right; the sheet's height for bottom).
   */
  focus(zoneId: string | null, panel: "left" | "right" | "bottom" = "right", frac = 0.4) {
    // the name's card is a slow glide (the formula car drives across the map to it as the camera comes in, and home as it goes
    // out): the pace is the name's both ways; every other project keeps the quick one
    const kindOf = (id: string | undefined) => this.world.zones.find((z) => z.id === id)?.kind;
    this.glide = kindOf(zoneId ?? this.focused?.zoneId) === "about" && !this.reduceMotion ? { start: -1, done: 0 } : null;
    this.focused = zoneId ? { zoneId, panel, frac } : null;
    this.focusPts = null; // back to framing the whole project
    this.retarget(false);
  }

  /**
   * Frames these world points (a photo on the light table, say) as tightly as `fill` of the screen allows, while the
   * project is open; `null` goes back to framing the whole project. The camera eases there like it does for the project.
   */
  focusPoints(zoneId: string, points: Vector3[] | null, fill = 0.95) {
    if (!points || points.length < 4) {
      this.focusPts = null;
    } else {
      // the way the points face (the first corner, then the two next to it, span their plane): the camera will look along it
      const normal = points[1].clone().sub(points[0]).cross(points[3].clone().sub(points[0])).normalize();
      if (normal.y < 0) normal.negate();
      const ok = Number.isFinite(normal.x + normal.y + normal.z) && normal.lengthSq() > 0.5;
      this.focusPts = { zoneId, points, fill, normal: ok ? normal : this.baseDir.clone() };
    }
    this.retarget(false);
  }

  private retarget(snapNow: boolean) {
    const f = this.focused;
    // the direction the camera should end up looking from: the map's tilt, or square-on to what is being zoomed into
    this.targetDir.copy(f && this.focusPts && this.focusPts.zoneId === f.zoneId ? this.focusPts.normal : this.baseDir);
    if (!f) {
      this.target = { ...this.base };
    } else {
      const zone = this.world.zones.find((z) => z.id === f.zoneId);
      if (zone) {
        const a = this.focusFrame(zone);
        const pts = this.focusPts && this.focusPts.zoneId === f.zoneId ? this.focusPts : null;
        // framing is worked out for the camera's destination orientation, not the one it has now
        const inv = this.viewInverse(this.targetDir);
        let minX = Infinity,
          maxX = -Infinity,
          minY = Infinity,
          maxY = -Infinity;
        const take = (v: Vector3) => {
          minX = Math.min(minX, v.x);
          maxX = Math.max(maxX, v.x);
          minY = Math.min(minY, v.y);
          maxY = Math.max(maxY, v.y);
        };
        if (pts) {
          for (const p of pts.points) take(p.clone().applyMatrix4(inv));
        } else {
          for (const y of [0, zone.scene.height ?? 26]) {
            for (const [x, z] of [
              [a.x, a.y],
              [a.x + a.w, a.y],
              [a.x, a.y + a.h],
              [a.x + a.w, a.y + a.h],
            ]) {
              take(new Vector3(x, y, z).applyMatrix4(inv));
            }
          }
        }
        // the part of the screen left over for the 3D view once the panel is open (a bottom sheet is nudged a little
        // down from the middle of what is left; with no sheet there is nothing to nudge for, and the framed area is
        // centred, so there is as much room above it as below)
        const free = 1 - f.frac;
        const region =
          f.panel === "bottom"
            ? { cx: 0.5, cy: free / 2 + (f.frac > 0 ? 0.02 : 0), w: 1, h: free }
            : f.panel === "right"
              ? { cx: free / 2, cy: 0.5, w: free, h: 1 }
              : { cx: 1 - free / 2, cy: 0.5, w: free, h: 1 };
        const fill = pts?.fill ?? zone.scene.focusFill ?? 0.82;
        const wpp = Math.min(
          this.base.wpp,
          Math.max((maxX - minX) / (this.width * region.w * fill), (maxY - minY) / (this.height * region.h * fill))
        );
        const vx = (minX + maxX) / 2;
        const vy = (minY + maxY) / 2;
        this.target = { wpp, left: vx - region.cx * this.width * wpp, top: vy + region.cy * this.height * wpp };
      }
    }
    if (snapNow) {
      this.view = { ...this.target };
      this.camDir.copy(this.targetDir);
      this.orient();
    }
    this.applyView();
  }

  private applyView() {
    const c = this.camera;
    this.wpp = this.view.wpp;
    c.left = this.view.left;
    c.right = this.view.left + this.width * this.view.wpp;
    c.top = this.view.top;
    c.bottom = this.view.top - this.height * this.view.wpp;
    c.updateProjectionMatrix();
  }

  /** Render-pixel coordinates (float) of a map point (the map may be scaled up: see `Scene.zoom`). */
  toPixel(x: number, y: number, z: number): { px: number; py: number } {
    const v = this.mapToWorld(new Vector3(x, y, z)).applyMatrix4(this.camera.matrixWorldInverse);
    return { px: (v.x - this.camera.left) / this.wpp, py: (this.camera.top - v.y) / this.wpp };
  }

  /** Dev probe: the numbers that drive the zoom (camera view, map scale, dim), to look for stalls and jumps in them. */
  debugView() {
    return { wpp: this.view.wpp, left: this.view.left, top: this.view.top, mapScale: this.mapZoom.scale, focus: this.focusAmt };
  }

  /** A project's whole-map zoom for this screen's shape, at full zoom: the point it grows about, and by how much. */
  private zoomOf(zone: Zone): { x: number; z: number; scale: number } {
    const zm = zone.scene.zoom;
    if (!zm) return { x: 0, z: 0, scale: 1 };
    return { x: zm.about.x, z: zm.about.y, scale: (this.tall ? zm.tall : undefined) ?? zm.scale };
  }

  /** Where a point of the map is in the world right now, with the map scaled up about the project being opened. */
  private mapToWorld(p: Vector3): Vector3 {
    const { x, z, scale } = this.mapZoom;
    p.x = x + (p.x - x) * scale;
    p.y *= scale;
    p.z = z + (p.z - z) * scale;
    return p;
  }

  /**
   * The rect the camera frames when zoomed into a project, for this screen's shape. It is in world coordinates once the
   * map has grown (a project with a `zoom` describes its zoomed-in layout that way).
   */
  private focusFrame(zone: Zone): Rect {
    const s = zone.scene;
    return (this.tall ? s.focusAreaTall : undefined) ?? s.focusArea ?? s.area;
  }

  /**
   * The same rect in map coordinates (what `pick` returns and what the project's own props are laid out in), which is
   * the zoomed framing shrunk back by the project's map zoom.
   */
  focusBox(zone: Zone): Rect {
    const r = this.focusFrame(zone);
    const { x, z, scale } = this.zoomOf(zone);
    if (scale === 1) return r;
    return { x: x + (r.x - x) / scale, y: z + (r.y - z) / scale, w: r.w / scale, h: r.h / scale };
  }

  /** Sends the zone's car round its lap. False when it is already out, or there is none (or motion is reduced). */
  driveCar(zoneId: string): boolean {
    if (this.reduceMotion) return false;
    for (const m of this.zoneModels.get(zoneId) ?? []) {
      if (typeof m.userData.drive === "function" && m.userData.drive()) return true;
    }
    return false;
  }

  /** The about card is open: the car drives to the name (it has to be there, in sight, whichever zone it belongs to). */
  sendCarToName() {
    if (this.reduceMotion) return;
    for (const list of this.zoneModels.values()) {
      for (const m of list) if (typeof m.userData.sendOut === "function") m.userData.sendOut();
    }
  }

  /** The about card is closed (or another opened): the car drives home. */
  recallCar() {
    for (const list of this.zoneModels.values()) {
      for (const m of list) if (typeof m.userData.recall === "function") m.userData.recall();
    }
  }

  /** Tells the zone's car whether the pointer is over it (it glows while it is parked and could be sent out). */
  hoverCar(on: boolean) {
    this.hoverVisitor(on ? "car" : null);
  }

  /** The FTC project's id, when the point of the map (px) is within the ellipse under the three robots and they are all standing there (else null). */
  overRobots(x: number, z: number): string | null {
    const rg = this.robotsGlow;
    if (!rg || !this.robotsParked()) return null;
    return ((x - rg.cx) / rg.rx) ** 2 + ((z - rg.cz) / rg.rz) ** 2 <= 1 ? rg.zoneId : null;
  }

  /** Whether every vehicle of a group ("car", "robots") that drives to the name is standing at its place there: until then it cannot be hovered or pressed. */
  visitorReady(group: string): boolean {
    let n = 0;
    for (const list of this.zoneModels.values()) {
      for (const m of list) {
        if (m.userData.visitGroup !== group) continue;
        n++;
        if (typeof m.userData.visitParked !== "function" || !m.userData.visitParked()) return false;
      }
    }
    return n > 0;
  }

  private robotsParked(): boolean {
    let n = 0;
    for (const list of this.zoneModels.values()) {
      for (const m of list) {
        if (m.userData.visitGroup !== "robots") continue;
        n++;
        if (typeof m.userData.visitParked !== "function" || !m.userData.visitParked()) return false;
      }
    }
    return n > 0;
  }

  /** Tells the vehicles that drive to the name which group the pointer is over ("car", "robots", or none): the whole group lights up. */
  hoverVisitor(group: string | null) {
    for (const list of this.zoneModels.values()) {
      for (const m of list) if (m.userData.visitGroup) m.userData.hovered = m.userData.visitGroup === group;
    }
  }

  private pulseNow = 0.5;
  private scratch = new Vector3(); // (for the per-frame work in `draw`, which should not allocate)

  /** Where the halo is in its pulse, 0 (dimmest) to 1 (brightest): the note beside it breathes with this, so the two stay in step. */
  get invitePulse(): number {
    return this.pulseNow;
  }

  /** Turns the pulsing halo round the racing area on or off (it eases in and out). */
  setInvite(on: boolean) {
    if (this.invite) this.invite.on = on;
  }

  /** Hover effect for one project box, `amount` 0..1: its props rise and its ground brightens. Works for any zone. */
  setHover(zoneId: string, amount: number) {
    this.hoverAmount.set(zoneId, amount);
    const cfg = this.world.zones.find((z) => z.id === zoneId)?.scene.hover;
    const lift = (cfg?.lift ?? LIFT / 2) * 2; // scene overrides were written in "pixels" (~2 world px each)
    for (const m of this.zoneModels.get(zoneId) ?? []) {
      if (m.userData.flat) continue; // a mat lying on the ground does not rise with the rest
      m.position.y = (m.userData.baseY ?? 0) + amount * lift;
    }
    // (what stands on a lifting lot has its glow ride up with it, or the lot would hide it)
    const onLot = this.lotZones.has(zoneId);
    const glow = this.zoneGlow.get(zoneId);
    if (glow && onLot) glow.position.y = 0.12 + LOT_GLOW_LIFT + amount * lift;
    if (onLot && this.invite && zoneId === this.inviteZone) this.invite.mesh.position.y = 0.13 + LOT_GLOW_LIFT + amount * lift;
    if (glow) {
      glow.visible = amount > 0.001;
      (glow.material as MeshBasicMaterial).opacity = amount * (cfg?.glow ?? GLOW);
    }
  }

  /**
   * Where a click lands: the map position (px), and the zone and prop (sprite id) whose model was hit, if any, and the
   * named part of the prop (`userData.part`, e.g. a button on it) when the hit was on one.
   */
  pick(
    clientX: number,
    clientY: number
  ): {
    x: number;
    y: number;
    zoneId?: string;
    propId?: string;
    partId?: string;
    slot?: number;
    uv?: { x: number; y: number };
  } | null {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const point = new Vector3();
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, point)) return null;
    // three.js raycasts straight through `visible = false`, so a hidden or purely decorative mesh (a glow plane, a hover
    // ring) would otherwise be what the pointer "hits" and block the real thing under it
    const hit = this.raycaster.intersectObjects(this.pickables, true).find((h) => {
      if (h.object.userData.noPick) return false;
      for (let o: Object3D | null = h.object; o; o = o.parent) if (!o.visible) return false;
      return true;
    });
    let zoneId: string | undefined;
    let propId: string | undefined;
    let partId: string | undefined;
    let slot: number | undefined;
    for (let o: Object3D | null = hit?.object ?? null; o; o = o.parent) {
      if (!partId && o.userData.part) partId = o.userData.part;
      if (slot === undefined && typeof o.userData.slot === "number") slot = o.userData.slot;
      if (o.userData.zoneId) {
        zoneId = o.userData.zoneId;
        propId = o.userData.sprite;
        break;
      }
    }
    // the ground point is in the world; hand it back in map coordinates, so it can be tested against the project boxes
    const { x: zx, z: zz, scale } = this.mapZoom;
    // `slot` is which numbered place on the prop was hit (e.g. which photo of the light table's page)
    return {
      x: zx + (point.x - zx) / scale,
      y: zz + (point.z - zz) / scale,
      zoneId,
      propId,
      partId,
      slot,
      uv: hit?.uv ? { x: hit.uv.x, y: hit.uv.y } : undefined,
    };
  }

  /**
   * Screen position (css px) of a point on a named part of a zone's prop (`userData.part`, as `pick` reads it: the camera's lever
   * and rewind knob), `local` being the point in the part's own space (its origin by default), or null when there is no such
   * part. By default as the part is now, mid-stroke and mid-zoom included. With `restYaw`, as the part would be turned to that
   * yaw instead (the lever parked, say): the point then stays where it is however the part swings, and moves only with the view.
   */
  partScreen(
    zoneId: string,
    part: string,
    local: [number, number, number] = [0, 0, 0],
    restYaw?: number
  ): { x: number; y: number } | null {
    for (const model of this.zoneModels.get(zoneId) ?? []) {
      let found: Object3D | undefined;
      model.traverse((o) => {
        if (!found && o.userData.part === part) found = o;
      });
      if (!found) continue;
      const v = new Vector3(...local);
      if (restYaw === undefined || !found.parent) {
        found.updateWorldMatrix(true, false);
        found.localToWorld(v);
      } else {
        // the part's own turn is the only thing left out: its place and the rest of the chain above it are as they are
        found.parent.updateWorldMatrix(true, false);
        found.parent.localToWorld(v.applyAxisAngle(new Vector3(0, 1, 0), restYaw).add(found.position));
      }
      return this.toScreen(v);
    }
    return null;
  }

  /** Screen position (css px) of a point in world space (not map space: the view's zoom is already in it). */
  projectWorld(point: Vector3): { x: number; y: number } {
    return this.toScreen(point.clone());
  }

  private toScreen(world: Vector3): { x: number; y: number } {
    const v = world.project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
  }

  /** Screen position (css px) of a map point at the given height. */
  project(x: number, height: number, z: number): { x: number; y: number } {
    const v = this.mapToWorld(new Vector3(x, height, z)).project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
  }

  draw(time: number) {
    if (this.disposed) return;
    const { renderer } = this;

    // ease the camera toward its target (a gentle exponential approach: quick start, soft landing)
    const dt = Math.min(1 / 30, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    const kQuick = 1 - Math.exp(-dt * ZOOM_RATE);
    let k = kQuick;
    const g = this.glide;
    if (g) {
      // A timed glide through the same chase: each frame closes the share of the gap that the ease-in-out curve says it should,
      // so the view follows that curve exactly (the gap left is (1 - ease) of what it was when the glide began).
      if (g.start < 0) g.start = time;
      const u = Math.min(1, (time - g.start) / ABOUT_ZOOM_SECONDS);
      const ease = u * u * (3 - 2 * u);
      k = g.done >= 1 ? 1 : (ease - g.done) / (1 - g.done);
      g.done = ease;
    }
    const t = this.target;
    this.view.wpp += (t.wpp - this.view.wpp) * k;
    this.view.left += (t.left - this.view.left) * k;
    this.view.top += (t.top - this.view.top) * k;
    this.focusAmt += ((this.focused ? 1 : 0) - this.focusAmt) * k;
    // the camera turns to look square-on at what it is zoomed into (and back), at the same pace as it zooms
    this.camDir.lerp(this.targetDir, k).normalize();
    this.orient();
    this.pureAmt += ((this.focused && this.focusPts ? 1 : 0) - this.pureAmt) * k;
    this.applyView();

    // the invitation's halo: a slow pulse (steady when motion is reduced), eased in and out as it is turned on and off
    const invite = this.invite;
    if (invite) {
      invite.amount += ((invite.on ? 1 : 0) - invite.amount) * kQuick;
      if (!invite.on && invite.amount < 0.002) invite.amount = 0;
      const pulse = this.reduceMotion ? 0.6 : 0.6 + 0.4 * Math.sin((time * Math.PI * 2) / 2.4);
      this.pulseNow = (pulse - 0.2) / 0.8;
      invite.mesh.visible = invite.amount > 0;
      (invite.mesh.material as MeshBasicMaterial).opacity = invite.amount * pulse * 0.85;
    }

    // drifting leaf-shade (a slow breeze across the yard)
    if (!this.reduceMotion) {
      this.dapple.offset.set((time * 0.004) % 1, (time * 0.0022) % 1);
    }

    // (the forest preview's campfire; it holds still when motion is reduced)
    this.forestScene?.update(this.reduceMotion ? 0 : time);

    // how far into each project the camera is, per project (so one that is being left eases back while another opens)
    for (const zone of this.world.zones) {
      const cur = this.zoneFocus.get(zone.id) ?? 0;
      const goal = this.focused?.zoneId === zone.id ? 1 : 0;
      const next = cur + (goal - cur) * k;
      this.zoneFocus.set(zone.id, Math.abs(goal - next) < 0.001 ? goal : next);
    }
    // the whole map grows about the project being opened (the one furthest in, if two are easing past each other)
    let zoom = { x: 0, z: 0, scale: 1 };
    let furthest = 0;
    for (const zone of this.world.zones) {
      const full = this.zoomOf(zone);
      const amount = this.zoneFocus.get(zone.id) ?? 0;
      if (full.scale !== 1 && amount > furthest) {
        furthest = amount;
        zoom = { x: full.x, z: full.z, scale: 1 + (full.scale - 1) * amount };
      }
    }
    this.mapZoom = zoom;
    this.root.scale.setScalar(zoom.scale);
    this.root.position.set(zoom.x * (1 - zoom.scale), 0, zoom.z * (1 - zoom.scale));

    // props that grow with the zoom
    for (const f of this.focusProps) {
      const amount = this.zoneFocus.get(f.zoneId) ?? 0;
      const fx = this.tall ? f.tall : f.wide;
      f.model.scale.set(
        f.baseScale * (1 + (fx.sx - 1) * amount),
        f.baseScale * (1 + (fx.sy - 1) * amount),
        f.baseScale * (1 + (fx.sz - 1) * amount)
      );
      f.model.position.x = f.x + fx.dx * amount;
      f.model.position.z = f.z + fx.dz * amount;
    }
    // the hover glow grows from the project's box to the zoomed-in framing, so it still lies under everything
    for (const zone of this.world.zones) {
      const glow = this.zoneGlow.get(zone.id);
      if (!glow) continue;
      const a = zone.scene.area;
      // never smaller than the box itself: on a wide screen everything fits inside it and the glow just grows with the map
      const f = this.focusBox(zone);
      const x0 = Math.min(a.x, f.x);
      const y0 = Math.min(a.y, f.y);
      const b = { x: x0, y: y0, w: Math.max(a.x + a.w, f.x + f.w) - x0, h: Math.max(a.y + a.h, f.y + f.h) - y0 };
      const amount = this.zoneFocus.get(zone.id) ?? 0;
      glow.scale.set(1 + ((b.w - 2) / (a.w - 2) - 1) * amount, 1 + ((b.h - 2) / (a.h - 2) - 1) * amount, 1);
      glow.position.x = a.x + a.w / 2 + (b.x + b.w / 2 - (a.x + a.w / 2)) * amount;
      glow.position.z = a.y + a.h / 2 + (b.y + b.h / 2 - (a.y + a.h / 2)) * amount;
    }

    // animations
    const pixel = 0.7; // motion in the models is continuous now; this is just a small unit
    // The vehicles beside the name rise when the pointer is over them (the robots together), and the robots' pool of light comes up on the ground
    // once all three are standing there and hovered. (A vehicle that is on the move, or away from its spot, is neither.)
    let robots = 0;
    let robotsUp = 0;
    for (const list of this.zoneModels.values()) {
      for (const m of list) {
        if (!m.userData.visitGroup) continue;
        const up = m.userData.hovered === true && typeof m.userData.inviting === "function" && m.userData.inviting() ? 1 : 0;
        const cur: number = m.userData.visitLift ?? 0;
        const next = cur + (up - cur) * (1 - Math.exp(-dt * 10));
        m.userData.visitLift = Math.abs(up - next) < 0.002 ? up : next;
        // (the zone's own hover lift and this one add: the car's project may be hovered as well)
        const cfg = this.world.zones.find((z) => z.id === m.userData.zoneId)?.scene.hover;
        const zoneLift = (this.hoverAmount.get(m.userData.zoneId) ?? 0) * (cfg?.lift ?? LIFT / 2) * 2;
        m.position.y = (m.userData.baseY ?? 0) + zoneLift + m.userData.visitLift * LIFT;
        if (m.userData.visitGroup === "robots") {
          robots++;
          robotsUp += up;
        }
      }
    }
    const rg = this.robotsGlow;
    if (rg) {
      const goal = robots > 0 && robotsUp === robots ? 1 : 0;
      rg.amount += (goal - rg.amount) * (1 - Math.exp(-dt * 8));
      if (Math.abs(goal - rg.amount) < 0.002) rg.amount = goal;
      rg.mesh.visible = rg.amount > 0.001;
      (rg.mesh.material as MeshBasicMaterial).opacity = rg.amount * (0.55 + 0.12 * Math.sin(time * 4));
    }

    for (const a of this.animators) {
      const hover = this.hoverAmount.get(a.zoneId) ?? 0;
      const focus = this.zoneFocus.get(a.zoneId) ?? 0;
      const pause = a.pauseOnHover && hover > 0.5;
      if (!pause) this.frozenT.set(a.zoneId, time);
      a.fn({ t: this.reduceMotion ? 0 : (this.frozenT.get(a.zoneId) ?? time), hover, focus, pixel, view: this.camDir });
    }

    // where the focused project box sits on screen (uv), for the dim/blur outside it
    if (this.focused) {
      const zone = this.world.zones.find((z) => z.id === this.focused!.zoneId);
      if (zone) {
        const a = zone.scene.sharpArea ?? this.focusFrame(zone);
        const pts = this.focusPts && this.focusPts.zoneId === zone.id ? this.focusPts.points : null;
        let u0 = 1,
          v0 = 1,
          u1 = 0,
          v1 = 0;
        const take = (p: Vector3) => {
          const u = (p.x + 1) / 2;
          const v = (p.y + 1) / 2;
          u0 = Math.min(u0, u);
          v0 = Math.min(v0, v);
          u1 = Math.max(u1, u);
          v1 = Math.max(v1, v);
        };
        if (pts) {
          // zoomed into one thing on the project (a photo on the table): keep that sharp, and let the rest fall back
          for (const p of pts) take(this.scratch.copy(p).project(this.camera));
        } else {
          for (const y of [0, zone.scene.height ?? 26]) {
            for (const [x, z] of [
              [a.x, a.y],
              [a.x + a.w, a.y],
              [a.x, a.y + a.h],
              [a.x + a.w, a.y + a.h],
            ]) {
              take(this.scratch.set(x, y, z).project(this.camera));
            }
          }
        }
        this.focusRect.set(u0 - 0.01, v0 - 0.01, u1 + 0.01, v1 + 0.01);
      }
    }
    this.quad.uniforms.focusRect.value.copy(this.focusRect);
    this.quad.uniforms.focusAmt.value = this.focusAmt;
    // (snapped at the ends, so "none of the grade" really is none, not 99.9%)
    this.quad.uniforms.pure.value = this.pureAmt < 0.002 ? 0 : this.pureAmt > 0.998 ? 1 : this.pureAmt;

    // scene -> multisampled target, then the grade / grain pass to the screen
    renderer.setRenderTarget(this.colorTarget);
    renderer.render(this.scene, this.camera);
    if (import.meta.env.DEV) this.drawn = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    // the blur is only there while a project is open, and not seen once the view is right up to a photo (the grade is skipped then)
    if (this.focusAmt > 0.002 && this.quad.uniforms.pure.value < 1) {
      renderer.setRenderTarget(this.blurTarget);
      renderer.render(this.blurScene, this.quadCamera);
    }
    renderer.setRenderTarget(null);
    renderer.render(this.quadScene, this.quadCamera);
  }

  /** Dev probe: draw calls (the shadow pass counts) and triangles of the last scene draw, and what the GPU is holding. */
  stats() {
    const { memory } = this.renderer.info;
    return { ...this.drawn, geometries: memory.geometries, textures: memory.textures, meshes: { ...this.merged } };
  }

  /** Puts a texture on the GPU now, instead of in the first frame that draws with it. */
  upload(texture: Texture) {
    this.renderer.initTexture(texture);
  }

  /**
   * Compiles the scene's shaders (in parallel, off the main thread, where the browser can) and then draws a frame, so that
   * the first one the viewer sees does not have to. Asynchronous: the page keeps painting while it compiles.
   */
  async warm() {
    if (this.disposed) return;
    try {
      await this.renderer.compileAsync(this.scene, this.camera);
    } catch {
      this.renderer.compile(this.scene, this.camera);
    }
    // (a frame between the compile and the first draw: the draw allocates the shadow map and the render targets)
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => resolve());
      setTimeout(resolve, 60);
    });
    this.draw(this.lastTime);
    // (the blur pass is drawn once as well: its shader compiled and its target made now, not the first time a project opens)
    this.renderer.setRenderTarget(this.blurTarget);
    this.renderer.render(this.blurScene, this.quadCamera);
    this.renderer.setRenderTarget(null);
  }

  /**
   * Lets go of everything the scene put on the GPU, and the context itself: a new scene is built (with a context of its
   * own) every time the page is visited, and a browser only allows so many at once.
   */
  dispose() {
    this.disposed = true;
    // (the geometries, materials and textures of the models; some are shared between scenes through the model caches, which
    // is fine: what the GPU holds is per renderer, and the next scene uploads them again)
    this.scene.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      for (const material of Array.isArray(m.material) ? m.material : [m.material]) {
        for (const value of Object.values(material)) if ((value as Texture | null)?.isTexture) (value as Texture).dispose();
        material.dispose();
      }
    });
    this.forestScene?.dispose();
    for (const texture of [this.groundTex, this.edgeMask, this.dapple]) texture.dispose();
    this.sun.shadow.map?.dispose();
    this.quad.dispose();
    this.blurQuad.dispose();
    for (const scene of [this.quadScene, this.blurScene]) scene.traverse((o) => (o as Mesh).geometry?.dispose());
    this.colorTarget.dispose();
    this.blurTarget.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
