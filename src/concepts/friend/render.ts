import { CAR, EXTENT, HALF_LANE, LAP, R, lane, type Cone, type Pose, type Sim } from "./sim";

const INK = "#17130F";
const FLOOR = "#FFF6E3";
const ROAD = "#FFE1B0";
const BLUE = "#2563EB";
const YELLOW = "#FFD02E";
const RED = "#D42A25";

/** Draws the toy. On a tall canvas the figure eight stands up, so that it is as big on a phone as it can be. */
export function createRenderer(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  let w = 0;
  let h = 0;
  let dpr = 1;

  function resize() {
    const box = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = box.width;
    h = box.height;
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
  }

  function draw(sim: Sim) {
    if (!w || !h) return;
    const tall = h > w;
    const scale = tall ? Math.min(w / (2 * EXTENT.y), h / (2 * EXTENT.x)) : Math.min(w / (2 * EXTENT.x), h / (2 * EXTENT.y));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = FLOOR;
    ctx.fillRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    if (tall) ctx.rotate(Math.PI / 2);
    ctx.scale(scale, -scale);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // the lane, both circles in one stroke so that they are one flat colour where they meet
    ctx.beginPath();
    ctx.arc(R, 0, R, 0, 2 * Math.PI);
    ctx.moveTo(0, 0);
    ctx.arc(-R, 0, R, 0, 2 * Math.PI);
    ctx.lineWidth = 2 * HALF_LANE;
    ctx.strokeStyle = ROAD;
    ctx.stroke();

    // the start and finish: a chequered strip across the middle
    const squares = 8;
    const side = (2 * HALF_LANE) / squares;
    for (let i = 0; i < squares; i++) {
      for (let j = 0; j < 2; j++) {
        ctx.fillStyle = (i + j) % 2 ? INK : "#fff";
        ctx.fillRect(-HALF_LANE + i * side, (j - 1) * side, side, side);
      }
    }

    trail(sim);
    if (sim.phase !== "nobody" && sim.phase !== "done") arrows(sim.progress);
    for (const c of sim.cones) if (!c.hit) cone(c);
    car(sim.car, sim.phase === "nobody" || sim.phase === "done", sim.steer, sim.phase === "back");
    for (const c of sim.cones) if (c.hit) cone(c);
  }

  function trail(sim: Sim) {
    if (sim.trail.length < 2) return;
    ctx.beginPath();
    for (const p of sim.trail) {
      if (p.gap) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = "rgba(23, 19, 15, 0.22)";
    ctx.lineWidth = 0.35;
    ctx.stroke();
  }

  /** Which way to go: the crossing is where everyone gets lost. */
  function arrows(progress: number) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.3;
    const gap = 3;
    for (let k = Math.ceil((progress + 3.2) / gap), n = 0; n < 4 && k * gap < LAP; k++, n++) {
      const p = lane(k * gap);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.a);
      ctx.globalAlpha = 0.75 - n * 0.16;
      ctx.beginPath();
      ctx.moveTo(-0.45, 0.7);
      ctx.lineTo(0.35, 0);
      ctx.lineTo(-0.45, -0.7);
      ctx.stroke();
      ctx.restore();
    }
  }

  function cone(c: Cone) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.a);
    ctx.lineWidth = 0.12;
    ctx.strokeStyle = INK;
    ctx.fillStyle = c.side === "blue" ? BLUE : YELLOW;
    ctx.beginPath();
    if (c.hit) {
      // lying on its side
      ctx.moveTo(-0.4, -0.4);
      ctx.lineTo(0.75, 0);
      ctx.lineTo(-0.4, 0.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.arc(0, 0, 0.42, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 0.15, 0, 2 * Math.PI);
      ctx.fillStyle = "#fff";
      ctx.fill();
    }
    ctx.restore();
  }

  function car(p: Pose, empty: boolean, steer: number, blink: boolean) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.a);
    if (blink) ctx.globalAlpha = 0.55;
    const l = CAR.length / 2;
    const half = CAR.width / 2;
    ctx.fillStyle = INK;
    for (const [x, y, turn] of [[-0.8, half, 0], [-0.8, -half, 0], [0.72, half, -steer * 0.4], [0.72, -half, -steer * 0.4]]) {
      ctx.save();
      ctx.translate(x, y * 0.86);
      ctx.rotate(turn);
      ctx.fillRect(-0.34, -0.17, 0.68, 0.34);
      ctx.restore();
    }
    ctx.lineWidth = 0.1;
    ctx.strokeStyle = INK;
    ctx.fillStyle = empty ? RED : BLUE;
    ctx.beginPath(); // the nose, then the body
    ctx.moveTo(l, 0.16);
    ctx.lineTo(0.3, 0.42);
    ctx.lineTo(-l + 0.1, 0.42);
    ctx.lineTo(-l + 0.1, -0.42);
    ctx.lineTo(0.3, -0.42);
    ctx.lineTo(l, -0.16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(l - 0.22, -half, 0.26, CAR.width); // wings
    ctx.fillRect(-l - 0.02, -half, 0.26, CAR.width);
    ctx.fillStyle = INK; // the seat
    ctx.beginPath();
    ctx.arc(-0.2, 0, 0.34, 0, 2 * Math.PI);
    ctx.fill();
    if (!empty) {
      ctx.fillStyle = "#fff"; // you, in a helmet
      ctx.beginPath();
      ctx.arc(-0.2, 0, 0.25, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.restore();
  }

  resize();
  return { resize, draw };
}
