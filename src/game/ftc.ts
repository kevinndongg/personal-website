import { CS, PIXEL_SIZE, PP, SAMPLE_COLORS, STAGE_DOOR_LEN, TAKEN, submersibleSamples } from "./ftcfield";
import type { Decal, Footprint, Prop, Scene } from "./scenes";

// The FTC area: one square competition field split into three wedges, one per season, with the duck mascot, the driver
// station and the pit crew's things set around it. Positions are relative to the area's top-left corner, then shifted by
// (ox, oy) into world px. The size is kept in step with sceneSize("ftc") in scenes.ts.
//
// The field is drawn at 1 px = 1.2 in, so it is 120 px across (six 20 px foam tiles each way). Everything beside it is
// bigger than life, the way the rest of the map is. The three wedges meet at the centre, 120 degrees each, and run
// clockwise through the seasons: Power Play on the left, Center Stage at the top right, Into the Deep along the front.
// The floor is plain grey with a white tape line between the wedges. No robots yet: each wedge only has a taped square
// where its robot will start.

export const W = 168;
export const H = 204;

/** The carpet under the stacks, the driver station and the pit, just below the field's south wall (area-local; the forest preview). */
export const FTC_APRON = { x: 1, y: 143, w: 140, h: 56 };

/** The field's top-left corner (area-local) and side. */
const FIELD = { x: 8, y: 22, size: 120 };

/**
 * The field's floor, relative to the field's centre (x east, y south): six by six foam tiles, and a tape line from the
 * centre to each of the three wedge boundaries (the 30 degree rays meet the side walls at `K`).
 */
const HALF = FIELD.size / 2;
const K = HALF * Math.tan(Math.PI / 6);
export const FLOOR = {
  size: FIELD.size,
  tiles: 6,
  tape: [
    [{ x: 0, y: 0 }, { x: 0, y: -HALF }],
    [{ x: 0, y: 0 }, { x: HALF, y: K }],
    [{ x: 0, y: 0 }, { x: -HALF, y: K }],
  ],
  // Red tape marking the Power Play stations (relative to the field's centre, like the white tape): a strip as wide as the other tape
  // running a whole tile out from the north wall along the middle of the red cone stack; and, on the west wall, a chevron: a line
  // from the middle of the third tile (the human player's cone) to the middle of that tile's south edge, and its mirror from the
  // middle of the fourth tile to the same point. (The lines start a little behind the wall so they run right up to it.)
  red: {
    strips: [{ x0: -30 - 0.8, y0: -HALF, x1: -30 + 0.8, y1: -HALF + 20 }],
    lines: [{ width: 1.6, points: [{ x: -HALF - 2, y: -12 }, { x: -HALF + 10, y: 0 }, { x: -HALF - 2, y: 12 }] }],
  },
};

const PIXEL_HALF = PIXEL_SIZE.across / 2; // half a pixel, for laying pixels edge to edge
const circle = (r: number): Footprint => ({ kind: "circle", r });
const rect = (w: number, h: number): Footprint => ({ kind: "rect", w, h });

export function ftcScene(ox: number, oy: number): Scene {
  const at = (x: number, y: number) => ({ x: ox + x, y: oy + y });
  const half = FIELD.size / 2;
  const cx = FIELD.x + half;
  const cy = FIELD.y + half;
  /** A point of the field (relative to its centre, x east, y south) in world px. */
  const f = (x: number, y: number) => at(cx + x, cy + y);

  // Props are anchored at their bottom centre: a rect footprint's anchor is its front edge, a circle's the point r past
  // its centre. These take the footprint's centre instead, which is what the layout below is worked out in.
  const block = (sprite: string, c: { x: number; y: number }, w: number, d: number): Prop => ({
    sprite,
    x: c.x,
    y: c.y + d / 2,
    solid: rect(w, d),
  });
  const round = (sprite: string, c: { x: number; y: number }, r: number): Prop => ({
    sprite,
    x: c.x,
    y: c.y + r,
    solid: circle(r),
  });
  /** A prop turned about its centre: with an angle, x/y is the centre already. */
  const turned = (sprite: string, c: { x: number; y: number }, angle: number, r: number): Prop => ({
    sprite,
    ...c,
    angle,
    solid: circle(r),
  });

  const props: Prop[] = [];

  // ---- the wall round the field: four low runs just outside the tiles. Three pieces of it are gates, one for each robot: when the about
  // card opens the robots drive to the name and each goes out through its own (robotvisit.ts), and the piece lowers flat while it passes. The
  // Power Play robot's is in the west wall at the row it picks its cones up on, the Into the Deep robot's in the same wall below the tape
  // line, and the Center Stage robot's in the north wall just east of the backdrop.
  const WALL = half + 1.5;
  const GATE = 18; // how wide each is (a robot is about 13)
  const GATE_PP = f(-WALL, 8);
  const GATE_ITD = f(-WALL, 36);
  const GATE_CS = f(50, -WALL);
  props.push(
    // north: the backdrop's end of it, the Center Stage gate (x 41 to 59 from the middle), and the corner
    block("ftc-wall", f(-11, -WALL), 104, 3),
    block("ftc-gate-2", GATE_CS, GATE, 3),
    block("ftc-wall", f(61, -WALL), 4, 3),
    block("ftc-wall", f(0, half + 1.5), FIELD.size + 6, 3),
    // west: from the north corner to the Power Play gate, on to the Into the Deep gate, and down to the south corner
    block("ftc-wall", f(-WALL, -30.5), 3, 59),
    block("ftc-gate-0", GATE_PP, 3, GATE),
    block("ftc-wall", f(-WALL, 22), 3, 10),
    block("ftc-gate-1", GATE_ITD, 3, GATE),
    block("ftc-wall", f(-WALL, 52.5), 3, 15),
    block("ftc-wall", f(half + 1.5, 0), 3, FIELD.size)
  );

  // Where the robots park when the about card opens (world px, relative to this area): just north of the field, so that they have not far to
  // drive, and set out for the viewer, who looks from the south: two in front and one behind. Each one's way there is its lane in the field, out
  // through its gate and up to its spot. The Power Play robot's gate is north of the Into the Deep robot's, so it takes the inner lane up the west
  // side and turns east early, below the front row, round to the spot behind; the Into the Deep robot takes the outer lane up to the front row and
  // east to its spot, so that they never cross.
  const SOUTH = Math.PI / 2;
  // They are angled for the viewer so that each shows a side as well as its front: the left one turned toward the south-east and the right one
  // toward the south-west, and the one behind turned a further 135 degrees clockwise from facing the viewer (to the north-west).
  const ANGLE = (35 * Math.PI) / 180;
  const FACING = { pp: SOUTH - ANGLE, cs: SOUTH + ANGLE, itd: SOUTH + (135 * Math.PI) / 180 };
  const STOP = {
    itd: at(12, -52), // front left
    cs: at(60, -52), // front right
    pp: at(36, -76), // behind them, in the middle
  };

  // ---- Power Play (left wedge): junction poles on the tile corners, cone stacks to feed them, and the robot that works them
  // The five-by-five junction pattern is ground / low / medium / high; only the columns that fall inside the wedge are here.
  const junctions: [number, number, string][] = [
    [-40, -40, "ftc-pp-g"],
    [-40, -20, "ftc-pp-l-blue"], // a cone already on it
    [-40, 0, "ftc-pp-g"],
    [-40, 20, "ftc-pp-l"],
    [-20, -40, "ftc-pp-l"],
    [-20, -20, "ftc-pp-m-red"], // a cone already on top
    [-20, 0, "ftc-pp-h-blue"],
  ];
  // the ground junctions lie flat on the floor, so nothing blocks the way over them (and, with no footprint, their model stands 2 px behind
  // the y given, as the floor's does); the others are poles with a base
  for (const [x, y, sprite] of junctions) {
    const c = f(x, y);
    props.push(sprite === "ftc-pp-g" ? { sprite, x: c.x, y: c.y + 2 } : round(sprite, c, 2.5));
  }
  // The robot takes the top cone of the red stack against the north wall (centred on the second tile from the left) to the medium
  // junction, then the human player's cone, standing against the west wall at the middle of the third tile down, to the medium one
  // and then to the high one (ppcycle.ts). It starts at the stack and runs the lane down the middle of the tile column and the row along the third tile.
  const NORTH = -Math.PI / 2;
  const STACK = f(-30, -57);
  const HUMAN = f(-56, -10); // a pixel off the wall, so the cone can swing up without touching it
  props.push(round("ftc-pp-stack", STACK, 2.9), round("ftc-pp-cone", HUMAN, 2.9));
  props.push({
    ...turned("ftc-robot-pp", f(-30, -47.2), NORTH, 6), // (where its loop starts)
    ppCycle: {
      stack: { target: STACK, base: PP.stackTop, heading: NORTH },
      human: { target: HUMAN, base: 0, heading: Math.PI },
      // the pole off the robot's shoulder, the turret turned exactly a quarter turn to it: the high one on its left as it backs east along
      // the row facing west, the medium one on its right as it backs south down the lane facing north
      high: { target: f(-20, 0), side: -1, top: "h", heading: Math.PI },
      medium: { target: f(-20, -20), side: 1, top: "m", heading: NORTH },
      mediumRow: { target: f(-20, -20), side: 1, top: "m", heading: Math.PI },
    },
    // to the name: down its lane and along its row to its gate in the west wall, then up the map beside the field's west side
    robotVisit: {
      path: [
        f(-30, -47),
        f(-30, -14),
        f(-33, -4),
        f(-42, 3),
        f(-52, 7),
        f(-62, 8),
        f(-69, 8),
        f(-70, -4),
        at(-2, 28),
        at(-3, 12),
        at(14, -2),
        at(36, -14),
        at(36, -40),
        STOP.pp,
      ],
      heading: FACING.pp,
      gate: { id: 0, at: GATE_PP },
      delay: 0.15,
    },
  });

  // ---- Center Stage (top right wedge): the backdrop against the wall, the truss, loose pixels
  // the backdrop is a whole tile wide (the second tile from the right, against the north wall) and 10 deep
  props.push(block("ftc-backdrop", f(30, -55), 20, 10));
  // the truss lies across the middle of the third tile down in the right-hand column, its bars running left to right on
  // screen: the model is 12 wide and 20 long, turned a quarter so the length runs east-west
  props.push({ sprite: "ftc-truss", ...f(50, -10), angle: Math.PI / 2, solid: rect(12, 20) });
  // the Stage Door runs on from the truss across two tiles to a post on the tape line, along the same row: a barrier for the robots to pass
  // under (no footprint: only its post blocks anything). Its model is centred, so it stands 2 px behind the y given, like the floor's.
  const door = f(0.6 + STAGE_DOOR_LEN / 2, -10); // from the post's east face to the truss's west A-frame (x 41.5)
  props.push({ sprite: "ftc-stage-door", x: door.x, y: door.y + 2 });
  props.push(round("ftc-door-post", f(0, -10), 1.5));
  // pixels lie flat on the floor, to scale (3 in across), with no footprint to block anything: loose ones about the wedge, turned this way and
  // that, and two against the east wall in the middle of the fourth tile down, side by side: the white one right up to the wall (its
  // flat side on it) and the yellow one directly to the west of it, touching, for a robot to pick up and take to the backdrop
  const pixel = (sprite: string, c: { x: number; y: number }, yaw = 0): Prop => ({ sprite, x: c.x, y: c.y, angle: yaw });
  props.push(
    pixel("ftc-pixel-y", f(10, -24), 0.4),
    pixel("ftc-pixel-p", f(14, -42), 1.1),
    pixel("ftc-pixel-w", f(6, -34), 0.7),
    pixel("ftc-pixel-g", f(46, -54), 0.2),
    pixel("ftc-wall-pixel-w", f(HALF - PIXEL_HALF, 10)), // these two the Center Stage robot takes (cscycle.ts)
    pixel("ftc-wall-pixel-y", f(HALF - 3 * PIXEL_HALF, 10))
  );
  // the Center Stage robot: from the wall, under the Stage Door's gap in the lane at the backdrop's x, to the backdrop; it starts at the wall
  // with the yellow pixel straight ahead (where its loop starts)
  props.push({
    ...turned("ftc-robot-cs", f(HALF - 3 * PIXEL_HALF - (CS.half + CS.ahead), 10), 0, 6),
    csCycle: { yellow: f(HALF - 3 * PIXEL_HALF, 10), white: f(HALF - PIXEL_HALF, 10), backdrop: f(30, -55), door: f(30, -10) },
    // to the name: its own lane (along the row to the pixels' lane under the Stage Door, up to the backdrop's stand), east along the north
    // of the field to its gate, and across the map from there
    robotVisit: {
      path: [
        f(46, 10),
        f(30, 10),
        f(30, -16),
        f(30, -40),
        f(42, -42),
        f(50, -48),
        f(50, -WALL),
        f(52, -72),
        at(112, -8),
        at(96, -30),
        at(78, -44),
        STOP.cs,
      ],
      heading: FACING.cs,
      gate: { id: 2, at: GATE_CS },
      delay: 0.3, // (the shortest way: it sets off last)
    },
  });

  // ---- Into the Deep (front wedge): the submersible in the middle of the fifth tile row (counting from the back), and a basket in
  // each front corner. The floor in front of it is left clear: the robot drives along it.
  const SUB = { y: 30, w: 40, d: 14 };
  props.push(block("ftc-submersible", f(0, SUB.y), SUB.w, SUB.d));
  // the baskets stand tight in the corners with their buckets towards the middle of the field
  props.push(turned("ftc-basket-red", f(-54, 54), -Math.PI / 4, 4), turned("ftc-basket-blue", f(54, 54), (-3 * Math.PI) / 4, 4));

  // The robot runs its loop for good, two jobs in turn, starting at the west end of the submersible facing east (robotcycle.ts). The samples it takes are two
  // of those lying in the submersible (the layout is shared with the model, ftcfield.ts): a red one at the west end, and a yellow
  // one just in from the south side.
  const spots = submersibleSamples(SUB.w, SUB.d);
  const sampleAt = (n: number) => f(spots[n].x, SUB.y + spots[n].z);
  const left = sampleAt(TAKEN.left);
  const right = sampleAt(TAKEN.right);
  const bucket = (side: 1 | -1) => f(side * 50.9, 50.9); // the high bucket of the basket on that side (red is west, blue east)
  props.push({
    ...turned("ftc-robot-itd", f(-28.5, SUB.y), 0, 6.25), // (where its loop starts)
    cycle: {
      jobs: [
        {
          // The red sample, from the submersible's west end with the robot facing east, to the red basket in the south-west corner,
          // where the robot stands diagonally, front to the north-east, the bucket directly behind it.
          intake: { at: f(-28.5, SUB.y), target: left, slot: 0, color: SAMPLE_COLORS.red },
          over: [f(-36, 37.5)],
          score: { at: f(-44, 44), target: bucket(-1), rim: 20, basket: 0 },
        },
        {
          // The yellow sample, from the south side of the submersible with the robot facing north along its south barrier, to the
          // blue basket in the south-east corner, where the robot faces 70 degrees west of north, the bucket directly behind it.
          intake: { at: f(spots[TAKEN.right].x, 45.5), target: right, slot: 1, color: SAMPLE_COLORS.yellow },
          over: [f(26, 46.5)],
          score: { at: f(41.7, 47.6), target: bucket(1), rim: 20, basket: 1 },
        },
      ],
      // Along the south corridor, east and then back west, keeping clear of the submersible's posts, the baskets' feet and the walls.
      between: [
        [f(-30, 47), f(-10, 47)],
        [f(30, 48), f(0, 48), f(-18, 47), f(-33, 43), f(-34, 36)],
      ],
    },
    // to the name: along the south corridor to the west, up past the red basket to its gate in the west wall, then up the map beside the field
    robotVisit: {
      path: [
        f(40, 46),
        f(10, 47),
        f(-20, 47),
        f(-32, 45),
        f(-46, 40),
        f(-58, 36),
        GATE_ITD,
        f(-69, 36),
        f(-80, 28),
        at(-18, 70),
        at(-18, 0),
        at(-18, -40),
        at(-2, -50),
        STOP.itd,
      ],
      heading: FACING.itd,
      gate: { id: 1, at: GATE_ITD },
      delay: 0, // (the longest way: it sets off first)
    },
  });

  // ---- above the field: the match clock, centred, just behind the north wall
  props.push(block("ftc-scoreboard", at(cx, 10), 32, 8));

  // ---- beside the field, east: the mascot in the top right corner in its chair (turned towards the field and the
  // viewer), then the team banner and the trophy shelf below it
  props.push(turned("ftc-duck", at(150, 24), 2.1, 9));
  props.push(block("ftc-banner", at(150, 70), 10, 6), block("ftc-trophies", at(150, 112), 28, 10));

  // ---- below the field: the driver station, the tote of game pieces flush with the field's east wall, and the pit
  props.push(block("ftc-station", at(cx, 156), 44, 12));
  props.push(block("ftc-bin-pieces", at(120, 156), 22, 14)); // its right edge is the wall's outer face (x 131)
  props.push(block("ftc-pit", at(50, 188), 56, 14));
  props.push({ sprite: "laptop", ...at(36, 190), elevation: 7 }); // open on the pit table, screen towards the viewer
  props.push(block("toolchest", at(98, 190), 18, 12));

  // ---- the stored game pieces: a tight grid of stacks up against the field's south wall (its outer face is y 145), left
  // of the driver station. Tallest at the back, so every row shows over the one in front of it.
  const COLS = [11, 17.5, 24, 30.5];
  const stacks = (y: number, sprites: string[], make: (sprite: string, c: { x: number; y: number }) => Prop) =>
    sprites.map((sprite, i) => make(sprite, at(COLS[i], y)));
  props.push(
    ...stacks(148, ["ftc-cone-stack-red", "ftc-cone-stack-red", "ftc-cone-stack-blue", "ftc-cone-stack-blue"], (s, c) => round(s, c, 3)),
    ...stacks(
      154,
      ["ftc-sample-pile-red", "ftc-sample-pile-yellow", "ftc-sample-pile-yellow", "ftc-sample-pile-blue"],
      (s, c) => block(s, c, 4, 4)
    ),
    ...stacks(160, ["ftc-pixel-stack-y", "ftc-pixel-stack-p", "ftc-pixel-stack-w", "ftc-pixel-stack-g"], (s, c) => round(s, c, 2.7))
  );

  // ---- the floor: the tiles, tape and start squares are a model of their own (`FLOOR`) so that they rise with the rest of
  // the field when the project is hovered; ground paint would stay put. It has no footprint, so it never blocks anything,
  // and without one its model stands 2 px behind the y given here.
  const centre = f(0, 0);
  props.push({ sprite: "ftc-floor", x: centre.x, y: centre.y + 2 });
  const decals: Decal[] = [
    // a dark carpet under the whole area, a little inside the box border
    {
      kind: "pool",
      points: [at(6, 6), at(W - 6, 6), at(W - 6, H - 6), at(6, H - 6)],
      fill: "#2b3040",
      speckle: ["#353b4d", "#232733"],
    },
  ];

  const fieldBox = { x: ox + FIELD.x, y: oy + FIELD.y, w: FIELD.size, h: FIELD.size };
  return {
    area: { x: ox, y: oy, w: W, h: H },
    building: fieldBox,
    labelAt: { x: ox + W / 2, y: oy + 14 },
    labelHeight: 40, // clear of the scoreboard under it
    height: 44, // the banner
    props,
    decals,
  };
}
