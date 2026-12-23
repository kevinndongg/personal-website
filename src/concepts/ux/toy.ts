import { CAR_BODY, CAR_SEAT, CAR_WHEELS, COLOURS } from "./car";
import { createSim, makeLot } from "./sim";
import type { Mood, Pose, Sim } from "./sim";

const SAYS: Record<Mood, string> = {
  found: "It knows where it is.",
  drifting: "Starting to drift. All it can feel is its own motion.",
  lost: "It could be anywhere in this blob.",
  unaware: "It hasn't noticed. Let it see the cones.",
  confused: "Hang on. Those aren't the cones it expected.",
};
const LIFT = 0.55; // seconds in the air when it is kidnapped

/** The parking lot at the top of the page: draws the sim, and connects it to the buttons, the pointer and the arrow keys. */
export function startToy(root: HTMLElement) {
  const find = <T extends Element>(name: string) => root.querySelector<T>(`[data-${name}]`)!;
  const canvas = find<HTMLCanvasElement>("lot");
  const handle = find<HTMLElement>("handle");
  const conesButton = find<HTMLButtonElement>("cones");
  const wanderButton = find<HTMLButtonElement>("wander");
  const kidnapButton = find<HTMLButtonElement>("kidnap");
  const amount = find<HTMLElement>("amount");
  const says = find<HTMLElement>("says");
  const live = find<HTMLElement>("live");
  const context = canvas.getContext("2d");
  if (!context) return;
  const g = context;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [body, wheels, seat] = [CAR_BODY, CAR_WHEELS, CAR_SEAT].map((d) => new Path2D(d));

  let sim: Sim;
  let width = 0;
  let height = 0;
  let scale = 1; // px a metre
  let touched = false; // the visitor has taken over from the demonstration
  let demo = 0; // seconds into it
  let lift: { from: Pose; t: number } | null = null;
  let trail: { x: number; y: number }[] = [];
  let ghostTrail: { x: number; y: number }[] = [];
  let onScreen = false;
  let frame = 0;
  let last = 0;
  let said: Mood | "" = "";
  let nextWords = 0;

  function build() {
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const resized = Math.abs(box.width - width) > 1 || Math.abs(box.height - height) > 1;
    if (!resized) return;
    width = box.width;
    height = box.height;
    const density = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    g.setTransform(density, 0, 0, density, 0, 0);
    const metres = Math.min(24, Math.max(11, width / 34));
    scale = width / metres;
    const old = sim;
    sim = createSim(makeLot(metres, height / scale));
    trail = [];
    ghostTrail = [];
    if (old) sim.setCones(old.seeCones);
    if (still || touched) {
      // no demonstration: it is found already a little lost
      sim.setWander(true);
      for (let i = 0; i < 480; i++) sim.step(1 / 60);
      sim.setWander(false);
      for (let i = 0; i < 60; i++) sim.step(1 / 60);
    } else sim.setWander(true);
    draw();
    words(true);
    wake();
  }

  function takeOver() {
    touched = true;
    wake();
  }

  /** Until someone touches it, it shows what it does: wander and drift, see the cones, and again, then stop, lost. */
  function demonstrate(dt: number) {
    const before = demo;
    demo += dt;
    const at = (t: number) => before < t && demo >= t;
    if (at(7) || at(18)) sim.setCones(true);
    if (at(11) || at(22)) sim.setCones(false);
    if (at(29)) sim.setWander(false);
  }

  function shape(pose: Pose, size: number, how: () => void) {
    g.save();
    g.translate(pose.x * scale, pose.y * scale);
    g.rotate(pose.a);
    g.scale(scale * size, scale * size);
    how();
    g.restore();
  }

  function line(points: { x: number; y: number }[], colour: string) {
    if (points.length < 2) return;
    g.beginPath();
    points.forEach((p, i) => (i ? g.lineTo(p.x * scale, p.y * scale) : g.moveTo(p.x * scale, p.y * scale)));
    g.strokeStyle = colour;
    g.lineWidth = 2;
    g.stroke();
  }

  function label(text: string, x: number, y: number) {
    g.font = '600 15px "Overpass Variable", sans-serif';
    g.textAlign = "center";
    const half = g.measureText(text).width / 2 + 4;
    g.fillStyle = COLOURS.paint;
    g.fillText(text, Math.min(width - half, Math.max(half, x)), Math.min(height - 8, Math.max(18, y)));
  }

  function draw() {
    g.clearRect(0, 0, width, height);
    // parking bays, painted along the top and the bottom
    g.strokeStyle = "rgba(255,255,255,.34)";
    g.lineWidth = 3;
    g.beginPath();
    const bays = Math.max(4, Math.round(width / 92));
    for (let i = 0; i <= bays; i++) {
      const x = 2 + ((width - 4) * i) / bays;
      g.moveTo(x, 0);
      g.lineTo(x, height * 0.2);
      g.moveTo(x, height);
      g.lineTo(x, height * 0.8);
    }
    g.stroke();

    line(trail, "rgba(255,255,255,.4)");
    line(ghostTrail, "rgba(255,106,43,.55)");

    if (!lift) {
      g.setLineDash([5, 6]);
      g.strokeStyle = "rgba(255,255,255,.75)";
      g.lineWidth = 1.5;
      for (const c of sim.visible) {
        g.beginPath();
        g.moveTo(sim.car.x * scale, sim.car.y * scale);
        g.lineTo(c.x * scale, c.y * scale);
        g.stroke();
      }
      g.setLineDash([]);
    }
    const cone = Math.max(6, scale * 0.24);
    for (const c of sim.lot.cones) {
      const [x, y] = [c.x * scale, c.y * scale];
      g.fillStyle = COLOURS.ink;
      g.fillRect(x - cone * 1.25, y - cone * 1.25, cone * 2.5, cone * 2.5);
      for (const [r, colour] of [[1, c.side === "blue" ? COLOURS.blue : COLOURS.yellow], [0.62, COLOURS.paint], [0.36, c.side === "blue" ? COLOURS.blue : COLOURS.yellow]] as const) {
        g.beginPath();
        g.arc(x, y, cone * r, 0, 7);
        g.fillStyle = colour;
        g.fill();
      }
    }

    const blob = sim.blob();
    g.beginPath();
    g.ellipse(blob.x * scale, blob.y * scale, Math.max(scale * 0.3, blob.long * scale), Math.max(scale * 0.3, blob.short * scale), blob.a, 0, 7);
    g.fillStyle = "rgba(255,106,43,.24)";
    g.fill();
    g.strokeStyle = COLOURS.ghost;
    g.lineWidth = 2;
    g.stroke();

    // the car as it is: in the air between two places while it is being kidnapped
    let car: Pose = sim.car;
    let size = 1;
    if (lift) {
      const t = lift.t / LIFT;
      const k = t * t * (3 - 2 * t);
      car = { x: lift.from.x + (sim.car.x - lift.from.x) * k, y: lift.from.y + (sim.car.y - lift.from.y) * k, a: lift.from.a + (sim.car.a - lift.from.a) * k };
      size = 1 + 0.45 * Math.sin(Math.PI * t);
      shape({ ...car, x: car.x + (size - 1) * 1.4, y: car.y + (size - 1) * 1.8 }, 1, () => {
        g.fillStyle = "rgba(20,25,29,.35)";
        g.fill(body);
      });
    }
    shape(car, size, () => {
      g.fillStyle = COLOURS.ink;
      g.fill(wheels);
      g.fillStyle = COLOURS.paint;
      g.fill(body);
      g.fillStyle = COLOURS.ink;
      g.fill(seat);
    });
    shape(sim.ghost, 1, () => {
      g.fillStyle = "rgba(255,106,43,.4)";
      g.fill(body);
      g.fill(wheels);
      g.strokeStyle = COLOURS.ghost;
      g.lineWidth = 0.07;
      g.stroke(body);
      g.stroke(wheels);
    });

    if (!lift && sim.error() > 0.9) {
      const above = car.y <= sim.ghost.y;
      label("the car", car.x * scale, car.y * scale + (above ? -1.1 : 1.1) * scale + (above ? 0 : 12));
      label("where it thinks it is", sim.ghost.x * scale, sim.ghost.y * scale + (above ? 1.1 : -1.1) * scale + (above ? 12 : 0));
    }
    handle.style.transform = `translate(${sim.car.x * scale}px, ${sim.car.y * scale}px)`;
  }

  function words(now = false) {
    const time = performance.now();
    if (!now && time < nextWords) return;
    nextWords = time + 140;
    const mood = lift ? "unaware" : sim.mood();
    amount.textContent = `${sim.error().toFixed(1)} m`;
    if (mood !== said) {
      said = mood;
      says.textContent = SAYS[mood];
      if (touched) live.textContent = SAYS[mood];
    }
    conesButton.setAttribute("aria-pressed", String(sim.seeCones));
    wanderButton.setAttribute("aria-pressed", String(sim.wander));
  }

  function remember(points: { x: number; y: number }[], p: Pose) {
    const end = points[points.length - 1];
    if (end && Math.hypot(end.x - p.x, end.y - p.y) < 0.12) return;
    points.push({ x: p.x, y: p.y });
    if (points.length > 90) points.shift();
  }

  function tick(time: number) {
    frame = 0;
    const dt = Math.min(0.05, last ? (time - last) / 1000 : 1 / 60);
    last = time;
    if (lift) {
      lift.t += dt;
      if (lift.t >= LIFT) lift = null;
    } else {
      if (!touched && !still) demonstrate(dt);
      sim.step(dt / 2);
      sim.step(dt / 2);
      remember(trail, sim.car);
      remember(ghostTrail, sim.ghost);
    }
    draw();
    words();
    if (sim.busy || lift) wake();
    else {
      last = 0;
      words(true);
    }
  }
  function wake() {
    if (!frame && onScreen && sim) frame = requestAnimationFrame(tick);
  }

  conesButton.addEventListener("click", () => {
    sim.setCones(!sim.seeCones);
    takeOver();
    words(true);
  });
  wanderButton.addEventListener("click", () => {
    sim.setWander(!sim.wander);
    takeOver();
    words(true);
  });
  kidnapButton.addEventListener("click", () => {
    if (lift) return;
    const from = { ...sim.car };
    sim.kidnap();
    trail = [];
    if (!still) lift = { from, t: 0 };
    takeOver();
    draw();
    words(true);
  });

  const point = (e: MouseEvent) => {
    const box = canvas.getBoundingClientRect();
    return { x: (e.clientX - box.left) / scale, y: (e.clientY - box.top) / scale };
  };
  // Only the car itself takes hold of a finger (`touch-action: none` is on the handle alone), so the page still scrolls from anywhere else in
  // the lot. A tap or click anywhere else sends the car there.
  canvas.addEventListener("click", (e) => {
    const p = point(e);
    sim.goTo(p.x, p.y);
    takeOver();
  });
  let held = false;
  handle.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    held = true;
    handle.setPointerCapture(e.pointerId);
    sim.setWander(false);
    takeOver();
  });
  handle.addEventListener("pointermove", (e) => {
    if (!held) return;
    const p = point(e);
    sim.goTo(p.x, p.y);
    wake();
  });
  const release = () => {
    if (held) sim.halt();
    held = false;
  };
  handle.addEventListener("pointerup", release);
  handle.addEventListener("pointercancel", release);

  const pressed = new Set<string>();
  const steer = () => {
    const on = (k: string) => (pressed.has(k) ? 1 : 0);
    sim.setKeys(on("ArrowUp") - on("ArrowDown"), on("ArrowRight") - on("ArrowLeft"));
    wake();
  };
  handle.addEventListener("keydown", (e) => {
    if (!/^Arrow(Up|Down|Left|Right)$/.test(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    pressed.add(e.key);
    takeOver();
    steer();
  });
  handle.addEventListener("keyup", (e) => {
    if (pressed.delete(e.key)) steer();
  });
  handle.addEventListener("blur", () => {
    if (!pressed.size) return;
    pressed.clear();
    steer();
  });

  new ResizeObserver(build).observe(canvas);
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    last = 0;
    if (onScreen) wake();
    else {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  }).observe(canvas);
}
