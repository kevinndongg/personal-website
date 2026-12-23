// The camera's geometry, with no page in it, so that it can be tested in Node. Screen positions are CSS pixels; what goes into a shot is
// kept as fractions (0 to 1) of the picture and of the viewfinder, so that neither the screen's density nor a picture's real size matters.

export interface Rect { x: number; y: number; w: number; h: number }
export interface Size { w: number; h: number }
/** An object-position offset: a share of the free space plus pixels. */
export interface Offset { share: number; px: number }

export const SHAPE = 3 / 2; // a frame is this much wider than it is tall
export const FRAMES = 4;

export function intersect(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x;
  const h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0.5 && h > 0.5 ? { x, y, w, h } : null;
}

/** Reads a computed `object-position` ("50% 20%", "10px 50%"); anything stranger counts as the middle. */
export function parsePosition(value: string): [Offset, Offset] {
  const one = (part?: string): Offset => {
    const m = /^(-?[\d.]+)(%|px)$/.exec(part ?? "");
    if (!m) return { share: 0.5, px: 0 };
    return m[2] === "%" ? { share: Number(m[1]) / 100, px: 0 } : { share: 0, px: Number(m[1]) };
  };
  const [x, y] = value.trim().split(/\s+/);
  return [one(x), one(y)];
}

/** Where the whole picture would lie on the screen, the part that `object-fit` cuts off included. */
export function fitPicture(box: Rect, natural: Size, fit: string, position: [Offset, Offset]): Rect {
  let w = box.w;
  let h = box.h;
  if (fit !== "fill" && natural.w > 0 && natural.h > 0) {
    const across = box.w / natural.w;
    const down = box.h / natural.h;
    const scale = fit === "cover" ? Math.max(across, down) : fit === "none" ? 1 : fit === "scale-down" ? Math.min(1, across, down) : Math.min(across, down);
    w = natural.w * scale;
    h = natural.h * scale;
  }
  return {
    x: box.x + (box.w - w) * position[0].share + position[0].px,
    y: box.y + (box.h - h) * position[1].share + position[1].px,
    w,
    h,
  };
}

export interface Piece {
  /** the part of the picture that is in the shot, as fractions of the picture */
  from: Rect;
  /** where it goes, as fractions of the shot */
  to: Rect;
  /** how much of the shot it fills, 0 to 1 */
  share: number;
}

/** What the viewfinder sees of one picture. `seen` is the part of the picture's box that is not cut off by the page. */
export function look(finder: Rect, seen: Rect, picture: Rect): Piece | null {
  const inBox = intersect(finder, seen);
  const part = inBox && intersect(inBox, picture);
  if (!part) return null;
  return {
    from: { x: (part.x - picture.x) / picture.w, y: (part.y - picture.y) / picture.h, w: part.w / picture.w, h: part.h / picture.h },
    to: { x: (part.x - finder.x) / finder.w, y: (part.y - finder.y) / finder.h, w: part.w / finder.w, h: part.h / finder.h },
    share: (part.w * part.h) / (finder.w * finder.h),
  };
}

const ENOUGH = 0.08; // less than this of the frame filled is a shot of nothing
const ALSO = 0.15; // a second picture is named from here

export interface Caught { title: string; href?: string }

/** Names the shot after what fills the most of it. Two pictures of one thing count together. */
export function whatWasCaught(pieces: { title: string; href?: string; share: number }[]): Caught | null {
  const total = new Map<string, { title: string; href?: string; share: number }>();
  for (const p of pieces) {
    const had = total.get(p.title);
    if (had) {
      had.share += p.share;
      had.href ??= p.href;
    } else total.set(p.title, { ...p });
  }
  const [first, second] = [...total.values()].sort((a, b) => b.share - a.share);
  if (!first || pieces.reduce((sum, p) => sum + p.share, 0) < ENOUGH) return null;
  return { title: second && second.share >= ALSO ? `${first.title} + ${second.title}` : first.title, href: first.href };
}

/** The viewfinder's size on a screen with `room` free above the controls. */
export function finderSize(screen: Size, room: number): Size {
  const w = Math.max(150, Math.min(screen.w - 32, 540, room * 0.72 * SHAPE));
  return { w, h: w / SHAPE };
}

/** Keeps the viewfinder on the screen, between `top` (under the page's own bar) and `room` (above the controls); `over` is how far down (or up) it wanted to go beyond that. */
export function keepIn(x: number, y: number, finder: Size, screen: Size, room: number, top = 0): { x: number; y: number; over: number } {
  const within = (v: number, half: number, max: number) => (max < 2 * half ? max / 2 : Math.min(Math.max(v, half), max - half));
  const inY = top + within(y - top, finder.h / 2, room - top);
  return { x: within(x, finder.w / 2, screen.w), y: inY, over: y - inY };
}

/** The frame the next shot goes to: the one being retaken, or else the first empty one; -1 when the strip is full. */
export function nextFrame(frames: readonly unknown[], retake: number | null): number {
  return retake ?? frames.findIndex((f) => !f);
}

/** The saved picture: one column of prints with a caption under each, then the name. */
export function stripLayout(count: number) {
  const width = 1200;
  const edge = 72;
  const w = width - 2 * edge;
  const h = Math.round(w / SHAPE);
  const step = h + 96;
  const prints = Array.from({ length: count }, (_, i) => ({ x: edge, y: edge + i * step, w, h, caption: edge + i * step + h + 48 }));
  const name = edge + count * step + 60;
  return { width, height: name + 100, edge, prints, name };
}

/** Cuts a caption to fit, given something that measures text. */
export function shorten(text: string, max: number, measure: (s: string) => number): string {
  if (measure(text) <= max) return text;
  let n = text.length;
  while (n > 1 && measure(`${text.slice(0, n).trimEnd()}...`) > max) n--;
  return `${text.slice(0, n).trimEnd()}...`;
}
