import { createRenderer } from "./render";
import { createSim, skip, start, step, verdict, type Phase } from "./sim";

const DT = 1 / 120;

/** Wires the toy to the page: keys, thumbs, the score. */
export function startGame(root: HTMLElement) {
  const $ = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-${name}]`)!;
  const stage = $("stage");
  const hud = $("hud");
  const hudWho = $("who");
  const hudCones = $("cones");
  const shout = $("shout");
  const intro = $("intro");
  $("start").hidden = false; // (without this script it would be a button that does nothing)
  const result = $("result");
  const skipButton = $<HTMLButtonElement>("skip");
  const shareButton = $<HTMLButtonElement>("share");
  const steerButtons = [...root.querySelectorAll<HTMLButtonElement>("[data-steer]")];
  const renderer = createRenderer($<HTMLCanvasElement>("canvas"));
  const still = matchMedia("(prefers-reduced-motion: reduce)");

  const sim = createSim();
  const held = new Set<string>();
  let frame = 0;
  let last = 0;
  let owed = 0;
  let visible = false;
  let shown: Phase = "ready";
  let shownHits = -1;

  const running = () => sim.phase !== "ready" && sim.phase !== "done";
  const driving = () => sim.phase === "countdown" || sim.phase === "you" || sim.phase === "back";
  const input = () => (held.has("right") ? 1 : 0) - (held.has("left") ? 1 : 0);

  function tick(now: number) {
    frame = 0;
    owed += Math.max(0, Math.min(0.1, (now - last) / 1000));
    last = now;
    while (owed >= DT) {
      step(sim, input(), DT);
      owed -= DT;
    }
    if (sim.phase === "nobody" && still.matches) skip(sim); // the second car is only there to watch
    sync();
    renderer.draw(sim);
    wake();
  }

  /** Runs only while there is something to run and someone to see it; out of sight is a pause. */
  function wake() {
    if (frame || !running() || !visible || document.hidden) return;
    if (!last || performance.now() - last > 200) last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function sync() {
    if (sim.hits !== shownHits) {
      shownHits = sim.hits;
      hudCones.textContent = String(sim.hits);
    }
    const says = sim.phase === "countdown" ? (sim.t < 1.2 ? "Ready?" : "Go!") : sim.phase === "back" ? "Other way! Back you go." : "";
    if (shout.textContent !== says) shout.textContent = says;
    if (sim.phase === shown) return;
    shown = sim.phase;
    document.body.classList.toggle("driving", driving());
    hud.hidden = sim.phase === "ready" || sim.phase === "done";
    intro.hidden = sim.phase !== "ready";
    result.hidden = sim.phase !== "done";
    skipButton.hidden = sim.phase !== "nobody";
    for (const b of steerButtons) b.disabled = !driving();
    hudWho.textContent = sim.phase === "nobody" ? "Nobody's turn." : "You";
    $("tally").hidden = sim.phase === "nobody";
    if (!driving()) release();
    if (sim.phase === "done") finish();
  }

  function finish() {
    const n = sim.hits;
    $("you").textContent = String(n);
    $("unit").textContent = n === 1 ? "cone" : "cones";
    result.setAttribute("aria-label", `You hit ${n}. Nobody hit 0. ${verdict(n)}`);
    $("verdict").textContent = verdict(n);
    shareButton.textContent = "Copy my score";
    result.focus({ preventScroll: true });
  }

  function go() {
    held.clear();
    start(sim);
    owed = 0;
    last = 0;
    sync();
    stage.focus({ preventScroll: true });
    $("play").scrollIntoView({ block: "center", behavior: still.matches ? "instant" : "smooth" });
    renderer.draw(sim);
    wake();
  }

  function release() {
    held.clear();
    for (const b of steerButtons) b.classList.remove("held");
  }

  function hold(side: string, on: boolean) {
    if (on) held.add(side);
    else held.delete(side);
    steerButtons.find((b) => b.dataset.steer === side)?.classList.toggle("held", on);
  }

  for (const b of root.querySelectorAll<HTMLButtonElement>("[data-start]")) b.addEventListener("click", go);
  skipButton.addEventListener("click", () => {
    skip(sim);
    sync();
    renderer.draw(sim);
  });

  const KEYS: Record<string, string> = { ArrowLeft: "left", ArrowRight: "right", a: "left", d: "right", A: "left", D: "right" };
  addEventListener("keydown", (e) => {
    const side = KEYS[e.key];
    if (!side || !driving() || !visible || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).tagName === "INPUT") return;
    e.preventDefault();
    hold(side, true);
  });
  addEventListener("keyup", (e) => {
    if (KEYS[e.key]) hold(KEYS[e.key], false);
  });
  addEventListener("blur", release);

  for (const b of steerButtons) {
    const side = b.dataset.steer!;
    b.addEventListener("pointerdown", (e) => {
      if (!driving()) return;
      b.setPointerCapture(e.pointerId);
      hold(side, true);
    });
    for (const up of ["pointerup", "pointercancel", "lostpointercapture"]) b.addEventListener(up, () => hold(side, false));
    b.addEventListener("contextmenu", (e) => e.preventDefault()); // a long press is steering, not a menu
  }

  shareButton.addEventListener("click", async () => {
    const n = sim.hits;
    const url = `${location.origin}${location.pathname}#game`;
    const text = `You vs. Nobody. Me: ${n} ${n === 1 ? "cone" : "cones"}. Nobody: 0. ${url}`;
    try {
      await navigator.clipboard.writeText(text);
      shareButton.textContent = "Copied. Go start a fight.";
    } catch {
      shareButton.textContent = "Couldn't copy. Screenshot it!";
    }
  });

  new ResizeObserver(() => {
    renderer.resize();
    renderer.draw(sim);
  }).observe(stage);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (!visible) release();
    // scrolled away mid-lap: the page gets its controls back, and the lap waits
    document.body.classList.toggle("driving", visible && driving());
    wake();
  }, { threshold: 0.15 }).observe(stage);
  document.addEventListener("visibilitychange", wake);
}
