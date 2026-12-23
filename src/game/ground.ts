import { GROUND } from "./palette";
import type { Decal, Scene } from "./scenes";
import { TILE } from "./world";

function hash(x: number, y: number, n = 0) {
  let h = (x * 374761393 + y * 668265263 + n * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function shade(hex: string, amount: number): string {
  const n = parseInt(hex.replace("#", ""), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) =>
    Math.max(0, Math.min(255, Math.round(amount < 0 ? v * (1 + amount) : v + (255 - v) * amount)))
  );
  return `#${ch.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** One flat drawing on the ground, in map px (the context is already scaled up to the texture's own resolution). */
function drawDecal(ctx: CanvasRenderingContext2D, d: Decal) {
  if (d.kind === "checker") {
    const sq = 4;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.angle);
    ctx.fillStyle = "#f4f4f4";
    ctx.fillRect(-d.w / 2, -d.h / 2, d.w, d.h);
    ctx.fillStyle = "#16161d";
    for (let i = 0; i * sq < d.w; i++)
      for (let j = 0; j * sq < d.h; j++) {
        if ((i + j) % 2 === 0) continue;
        ctx.fillRect(-d.w / 2 + i * sq, -d.h / 2 + j * sq, Math.min(sq, d.w - i * sq), Math.min(sq, d.h - j * sq));
      }
    ctx.restore();
  } else if (d.kind === "frame") {
    // a painted box: an outline round a lighter fill
    const t = 2;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.angle);
    ctx.fillStyle = d.color;
    ctx.fillRect(-d.w / 2, -d.h / 2, d.w, d.h);
    ctx.fillStyle = d.fill;
    ctx.fillRect(-d.w / 2 + t, -d.h / 2 + t, d.w - 2 * t, d.h - 2 * t);
    ctx.restore();
  } else if (d.kind === "cable") {
    ctx.fillStyle = "#16161d";
    for (let i = 1; i < d.points.length; i++) {
      const a = d.points[i - 1];
      const b = d.points[i];
      const steps = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y), 1);
      for (let k = 0; k <= steps; k++)
        ctx.fillRect(Math.round(a.x + ((b.x - a.x) * k) / steps), Math.round(a.y + ((b.y - a.y) * k) / steps), 2, 2);
    }
  } else if (d.kind === "pool") {
    ctx.beginPath();
    d.points.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
    ctx.closePath();
    ctx.fillStyle = d.fill;
    ctx.fill();
    if (d.border) {
      ctx.strokeStyle = d.border;
      ctx.lineWidth = 3;
      ctx.lineJoin = "round";
      ctx.stroke();
    }
    if (d.speckle) {
      const xs = d.points.map((q) => q.x);
      const ys = d.points.map((q) => q.y);
      const x0 = Math.min(...xs);
      const x1 = Math.max(...xs);
      const y0 = Math.min(...ys);
      const y1 = Math.max(...ys);
      for (let i = 0; i < (x1 - x0) * (y1 - y0) * 0.05; i++) {
        const px = x0 + hash(i, 3, 91) * (x1 - x0);
        const py = y0 + hash(i, 5, 17) * (y1 - y0);
        ctx.fillStyle = d.speckle[i % d.speckle.length];
        ctx.fillRect(Math.floor(px), Math.floor(py), 1, 1);
      }
    }
  }
}

/** The ground of one scene as a texture, `scale` texels to a map px: asphalt tiles, then the scene's own paint. */
export function paintGround(scene: Scene, scale: number): HTMLCanvasElement {
  const { x: ox, y: oy, w, h } = scene.area;
  const c = document.createElement("canvas");
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale);
  const ctx = c.getContext("2d")!;
  ctx.scale(scale, scale);
  for (let ty = 0; ty * TILE < h; ty++) {
    for (let tx = 0; tx * TILE < w; tx++) {
      const x = tx * TILE;
      const y = ty * TILE;
      ctx.fillStyle = GROUND.asphalt[(tx + ty) & 1];
      ctx.fillRect(x, y, TILE, TILE);
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = GROUND.asphaltSpeck[hash(tx, ty, i + 11) < 0.5 ? 0 : 1];
        ctx.fillRect(x + Math.floor(hash(tx, ty, i) * TILE), y + Math.floor(hash(tx, ty, i + 40) * TILE), 1, 1);
      }
    }
  }
  ctx.translate(-ox, -oy); // the paint is laid out in map px
  for (const d of scene.decals) drawDecal(ctx, d);
  return c;
}
