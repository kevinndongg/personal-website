// The Temple Allen area's timeline (see templeallen.ts). Everything that moves there, EMMA, the worker and the matte bands on the fuselage,
// is worked out here as a pure function of the clock, so the three never disagree and nothing has to be remembered from one frame to the
// next (which also makes reduced motion, where the clock stays at 0, simply the first frame).
//
// The round is two phases of PHASE seconds. In phase 0 EMMA sands patch A and the worker wipes patch B down; in phase 1 they swap. In
// a phase, EMMA unfolds from its stowed pose to the patch's first row, runs three rows to and fro (the pad stepping to the next row at the end
// of each), lifts off and folds away again. The worker, at the same time, looks at the tablet, walks to the other patch, wipes it (row by
// row, the matte bands going as the cloth passes), walks home and looks at the tablet again. A patch is sanded in one phase and wiped
// in the next, so it ends each round as it began it: clean.
import { TA } from "./templeallen";

export const PHASE = 22; // seconds per phase

const ROW_T = 3.4; // one row, end to end
const STEP_T = 0.7; // stepping to the next row
const DEPLOY = 1.6; // unfolding from the stow to the first row
const FOLD = 1.6; // folding away again
const LIFT_IN = 0.6; // the pad coming down onto the skin (after 1.0 s of the deploy)
const LIFT_OUT = 0.4; // and coming off it
const START_AT = [DEPLOY, DEPLOY + ROW_T + STEP_T, DEPLOY + 2 * (ROW_T + STEP_T)]; // when each row starts
const ROWS_END = START_AT[2] + ROW_T; // 13.2
const WIPE_T = 5; // the worker wiping one patch
const WALK = 22; // the worker's speed, px/s
const STRIDE = 0.95; // radians of the worker's stride per px walked
const LOOK_T = 0.9; // at the tablet before setting off
const TURN_T = 0.5; // turning to the patch, and away from it

export const smooth = (k: number) => {
  const c = Math.min(1, Math.max(0, k));
  return c * c * (3 - 2 * c);
};
const clamp01 = (k: number) => Math.min(1, Math.max(0, k));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Which phase the clock is in (0: EMMA on patch A, 1: on patch B) and how many seconds into it. */
export function phaseOf(t: number): { idx: 0 | 1; tau: number } {
  const round = 2 * PHASE;
  const c = ((t % round) + round) % round;
  const idx = c < PHASE ? 0 : 1;
  return { idx, tau: c - idx * PHASE };
}

// ---------------------------------------------------------------- EMMA

/**
 * EMMA's joints: the turret's turn, the shoulder's and elbow's pitch (radians, up is positive), and the wrist's swivel (sideways) and pitch,
 * both relative to the forearm. The wrist swivels first, then pitches (Euler order "YZX").
 */
export interface Joints {
  yaw: number;
  shoulder: number;
  elbow: number;
  swivel: number;
  wrist: number;
}

/** Folded away: the boom up and back, the forearm tucked down in front, the pad pointing out of the way. */
export const STOW: Joints = { yaw: 0, shoulder: 1.3, elbow: -2.7, swivel: 0, wrist: 0.9 };

/** A point on the fuselage's south skin, at `x` along it (area px) and `a` round it (radians, from the top), in area px and height. */
export function skinPoint(x: number, a: number, off = 0): { x: number; y: number; z: number } {
  const f = TA.fuse;
  return { x, y: f.axis + (f.R + off) * Math.cos(a), z: f.z + (f.R + off) * Math.sin(a) };
}

/** Where on the patch the pad is `tau` seconds into a phase: along it (from the middle), the angle round the skin, and whether it is moving. */
function padOn(tau: number): { dx: number; a: number } {
  const { a0, da, span } = TA.rows;
  const edge = (r: number, u: number) => (r % 2 === 0 ? -span + 2 * span * u : span - 2 * span * u);
  for (let r = 0; r < 3; r++) {
    if (tau < START_AT[r]) return { dx: edge(r, 0), a: a0 + da * r };
    if (tau < START_AT[r] + ROW_T) return { dx: edge(r, (tau - START_AT[r]) / ROW_T), a: a0 + da * r };
    if (r < 2 && tau < START_AT[r + 1]) return { dx: edge(r, 1), a: lerp(a0 + da * r, a0 + da * (r + 1), smooth((tau - START_AT[r] - ROW_T) / STEP_T)) };
  }
  return { dx: edge(2, 1), a: a0 + da * 2 };
}

/** A point, or a direction, in area px and height (x east, y up, z south). */
interface V3 {
  x: number;
  y: number;
  z: number;
}

/**
 * The joints that put the wrist's pivot at `w` with the tool pointing along `d` (unit): the turret turns to the pivot, the shoulder and elbow
 * (a two-link arm, elbow up) reach it, and the wrist swivels and pitches the tool round to `d`.
 */
function solve(w: V3, d: V3): Joints {
  const e = TA.emma;
  const dx = w.x - e.x;
  const dz = w.z - e.z; // (negative: the fuselage is to the north)
  const yaw = Math.atan2(-dx, -dz);
  const wr = Math.hypot(dx, dz);
  const wh = w.y - e.shoulder;
  const maxD = e.link1 + e.link2 - 0.05;
  const reach = Math.min(maxD, Math.max(Math.abs(e.link1 - e.link2) + 0.2, Math.hypot(wr, wh)));
  const beta = Math.atan2(wh, wr);
  const gamma = Math.acos(Math.min(1, Math.max(-1, (e.link1 * e.link1 + reach * reach - e.link2 * e.link2) / (2 * e.link1 * reach))));
  const inner = Math.acos(Math.min(1, Math.max(-1, (e.link1 * e.link1 + e.link2 * e.link2 - reach * reach) / (2 * e.link1 * e.link2))));
  const shoulder = beta + gamma;
  const elbow = -(Math.PI - inner);
  // the tool's direction seen from the turret (forward, up, side), then from the forearm
  const fwd = -d.x * Math.sin(yaw) - d.z * Math.cos(yaw);
  const side = d.x * Math.cos(yaw) - d.z * Math.sin(yaw);
  const pitch = shoulder + elbow;
  const tx = fwd * Math.cos(pitch) + d.y * Math.sin(pitch);
  const ty = d.y * Math.cos(pitch) - fwd * Math.sin(pitch);
  return { yaw, shoulder, elbow, swivel: Math.atan2(-side, tx), wrist: Math.asin(Math.min(1, Math.max(-1, ty))) };
}

/** Where the wrist's pivot is, and which way the tool points, in the stowed pose. */
const stowed = (() => {
  const e = TA.emma;
  const fore = STOW.shoulder + STOW.elbow;
  const tool = fore + STOW.wrist;
  const r = e.link1 * Math.cos(STOW.shoulder) + e.link2 * Math.cos(fore);
  const h = e.shoulder + e.link1 * Math.sin(STOW.shoulder) + e.link2 * Math.sin(fore);
  return { pivot: { x: e.x, y: h, z: e.z - r }, dir: { x: 0, y: Math.sin(tool), z: -Math.cos(tool) } };
})();

/**
 * The joints `work` of the way from the stow (0) to the pad's face on the skin at (`x`, `a`), `standoff` px off it (1), the pad square to the
 * skin. The wrist's pivot goes out from that point along the skin's normal. On the way there it is the pivot that travels in a straight line,
 * and the tool that turns with it, rather than each joint on its own: that would swing the pad through the fuselage.
 */
export function aimAt(x: number, a: number, standoff: number, work = 1): Joints {
  const w = skinPoint(x, a, TA.emma.tool + standoff);
  const d = { x: 0, y: -Math.cos(a), z: -Math.sin(a) };
  const { pivot, dir } = stowed;
  const way = { x: lerp(dir.x, d.x, work), y: lerp(dir.y, d.y, work), z: lerp(dir.z, d.z, work) };
  const len = Math.hypot(way.x, way.y, way.z) || 1;
  return solve(
    { x: lerp(pivot.x, w.x, work), y: lerp(pivot.y, w.y, work), z: lerp(pivot.z, w.z, work) },
    { x: way.x / len, y: way.y / len, z: way.z / len }
  );
}

export interface EmmaState extends Joints {
  /** 1 while the pad is on the skin and moving over it. */
  sanding: number;
  /** The pad's spin (radians). */
  spin: number;
}

/** EMMA at time `t`. */
export function emmaAt(t: number): EmmaState {
  const { idx, tau } = phaseOf(t);
  const { dx, a } = padOn(tau);
  const patchX = TA.patch[idx].x;
  // how far it is from its stow: unfolding, at work, folding away
  const work = tau < ROWS_END ? smooth(tau / DEPLOY) : 1 - smooth((tau - ROWS_END) / FOLD);
  // the pad comes down onto the skin once the arm is nearly there, and comes off it before the arm folds
  const down = tau < ROWS_END ? smooth((tau - (DEPLOY - LIFT_IN)) / LIFT_IN) : 1 - smooth((tau - ROWS_END) / LIFT_OUT);
  const j = aimAt(patchX + dx, a, 3.2 * (1 - down), work);
  const moving = tau >= START_AT[0] && tau < ROWS_END ? 1 : 0;
  return {
    ...j,
    sanding: moving * down,
    spin: t * 38,
  };
}

// ---------------------------------------------------------------- the patches

/** One row of a patch: how far the pad has been along it (0..1) and how far the cloth has been (0 dull .. 1 clean again). */
export interface RowState {
  q: number;
  wipe: number;
}

/** The three rows of patch `patch` at time `t`: being sanded, or dull and waiting to be wiped, or being wiped. */
export function patchRows(patch: 0 | 1, t: number): RowState[] {
  const { idx, tau } = phaseOf(t);
  if (idx === patch) return START_AT.map((s) => ({ q: clamp01((tau - s) / ROW_T), wipe: 0 }));
  const k = wiping(patch, tau).wipe;
  return START_AT.map((_, r) => ({ q: 1, wipe: clamp01(k * 3 - r) }));
}

// ---------------------------------------------------------------- the worker

const lengths = TA.worker.route.map((pts) => {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  return cum;
});

/** The point `s` px along patch `patch`'s route (from home), and the way the walk goes there. */
function along(patch: number, s: number): { x: number; y: number; h: number } {
  const pts = TA.worker.route[patch];
  const cum = lengths[patch];
  const total = cum[cum.length - 1];
  const c = Math.min(total, Math.max(0, s));
  let i = 1;
  while (i < pts.length - 1 && cum[i] < c) i++;
  const u = (c - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
  const a = pts[i - 1];
  const b = pts[i];
  return { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), h: Math.atan2(b.y - a.y, b.x - a.x) };
}

/**
 * Like `along`, with the route's corners rounded off: the place is the average of three points a little either side (nothing to average at
 * either end, so the walk still starts and stops exactly where the route does), and the heading is the way from a few px behind to a few px
 * ahead, so that it turns through a corner instead of snapping round it.
 */
function walkAlong(patch: number, s: number): { x: number; y: number; h: number } {
  const cum = lengths[patch];
  const total = cum[cum.length - 1];
  const d = 3 * Math.min(1, s / 3, (total - s) / 3);
  const a = along(patch, s - d);
  const b = along(patch, s);
  const c = along(patch, s + d);
  const back = along(patch, s - 4);
  const ahead = along(patch, s + 4);
  const h = Math.atan2(ahead.y - back.y, ahead.x - back.x);
  return { x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3, h: Math.hypot(ahead.x - back.x, ahead.y - back.y) > 0.01 ? h : b.h };
}

/** The worker's own times for patch `patch`, seconds into a phase. */
function plan(patch: number) {
  const total = lengths[patch][lengths[patch].length - 1];
  const walk = total / WALK;
  const arrive = LOOK_T + walk;
  const wipe0 = arrive + TURN_T;
  const wipe1 = wipe0 + WIPE_T;
  const leave = wipe1 + 0.15;
  const back = leave + TURN_T;
  const home = back + walk;
  return { total, walk, arrive, wipe0, wipe1, leave, back, home };
}

/** How far the wiping has got (0..1), `tau` seconds into the phase in which patch `patch` is the worker's. */
function wiping(patch: number, tau: number): { wipe: number } {
  const p = plan(patch);
  return { wipe: clamp01((tau - p.wipe0) / WIPE_T) };
}

export interface WorkerState {
  x: number; // area px
  y: number;
  heading: number; // radians, world plane (y = south)
  phase: number; // radians through the stride
  swing: number; // 0 standing .. 1 walking
  look: number; // 0..1, the tablet up
  wipe: number; // 0..1, the arm up at the skin
}

/** The worker at time `t`: looking at the tablet by the cart, walking to the patch EMMA is not at, wiping it, and walking back. */
export function workerAt(t: number): WorkerState {
  const { idx, tau } = phaseOf(t);
  const patch = 1 - idx; // the one EMMA is not sanding
  const p = plan(patch);
  const home = TA.worker.home;
  const stand = TA.worker.stand[patch];
  const north = -Math.PI / 2;
  const homeFace = 0; // east, to the cart

  const ease = (a: number, b: number) => smooth((tau - a) / (b - a));
  let x = home.x;
  let y = home.y;
  let heading = homeFace;
  let swing = 0;
  let dist = 0;
  let look = 1;
  let wipe = 0;

  if (tau < LOOK_T) {
    // at the tablet
  } else if (tau < p.arrive) {
    const s = (tau - LOOK_T) * WALK;
    const q = walkAlong(patch, s);
    x = q.x;
    y = q.y;
    dist = s;
    look = 1 - ease(LOOK_T, LOOK_T + 0.3);
    swing = smooth((tau - LOOK_T) / 0.25) * (1 - smooth((tau - (p.arrive - 0.25)) / 0.25));
    heading = s < 10 ? homeFace + wrap(q.h - homeFace) * smooth(s / 10) : q.h; // (turns from the cart onto the route over the first few px)
  } else if (tau < p.back) {
    // at the patch: turns to it, wipes, turns away
    x = stand.x;
    y = stand.y;
    dist = p.total;
    look = 0;
    const last = walkAlong(patch, p.total).h;
    const toPatch = last + wrap(north - last) * ease(p.arrive, p.wipe0);
    const reverse = wrap(last + Math.PI); // the way back, from the patch
    heading = tau < p.leave ? toPatch : north + wrap(reverse - north) * ease(p.leave, p.back);
    wipe = smooth((tau - p.arrive) / TURN_T) * (1 - smooth((tau - p.wipe1) / 0.3));
  } else if (tau < p.home) {
    const s = p.total - (tau - p.back) * WALK;
    const q = walkAlong(patch, s);
    x = q.x;
    y = q.y;
    dist = p.total + (tau - p.back) * WALK;
    look = 0;
    swing = smooth((tau - p.back) / 0.25) * (1 - smooth((tau - (p.home - 0.25)) / 0.25));
    const there = wrap(q.h + Math.PI); // walking back: the way the route goes, reversed
    heading = tau > p.home - 5 / WALK ? there + wrap(homeFace - there) * smooth((tau - (p.home - 5 / WALK)) / (5 / WALK)) : there;
  } else {
    // home again, at the tablet
    look = ease(p.home, p.home + 0.3);
  }
  return { x, y, heading, phase: dist * STRIDE, swing, look, wipe };
}
