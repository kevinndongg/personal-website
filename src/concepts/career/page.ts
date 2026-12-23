import { RIGHT, WRONG, isSettled, jump, startFix, stepFix } from "./fix";
import { LOOKS, beliefs, markClass, marks, plotPoint, verdict } from "./toys";

const calm = matchMedia("(prefers-reduced-motion: reduce)");

function signFix() {
  const hero = document.querySelector<HTMLElement>("[data-hero]");
  const button = hero?.querySelector<HTMLButtonElement>("[data-fix]");
  const label = hero?.querySelector<HTMLElement>("[data-fix-label]");
  const reading = hero?.querySelector<SVGTextElement>("[data-reading]");
  if (!hero || !button || !label || !reading) return;

  let state = startFix();
  let last = 0;
  let frame = 0;

  const draw = () => {
    hero.style.setProperty("--tilt", state.angle.toFixed(3));
    hero.style.setProperty("--pencil", state.pencil.toFixed(3));
    hero.toggleAttribute("data-drawing", state.pencil > 0 && state.pencil < 1);
    reading.textContent = `${Math.abs(state.angle).toFixed(1)}°`;
  };
  const tick = (now: number) => {
    state = stepFix(state, last ? (now - last) / 1000 : 1 / 60);
    last = now;
    draw();
    frame = isSettled(state) ? 0 : requestAnimationFrame(tick);
  };
  button.addEventListener("click", () => {
    state = { ...state, fixed: !state.fixed };
    hero.toggleAttribute("data-fixed", state.fixed);
    label.textContent = state.fixed ? "Put the mistake back" : "Fix the sign";
    if (calm.matches) {
      cancelAnimationFrame(frame);
      frame = 0;
      state = jump(state);
      draw();
    } else if (!frame) {
      last = 0;
      frame = requestAnimationFrame(tick);
    }
  });
  reading.textContent = `${(state.fixed ? RIGHT : WRONG).toFixed(1)}°`;
}

function looksToy() {
  const toy = document.querySelector<HTMLElement>("[data-looks]");
  if (!toy) return;
  const add = toy.querySelector<HTMLButtonElement>("[data-add]")!;
  const line = toy.querySelector<SVGPolylineElement>("[data-line]")!;
  const dots = [...toy.querySelectorAll<SVGCircleElement>("[data-dot]")];
  const says = toy.querySelector<HTMLElement>("[data-says]")!;
  let count = 0;
  const draw = () => {
    const values = beliefs(count);
    line.setAttribute("points", values.map((p, i) => `${plotPoint(p, i).x},${plotPoint(p, i).y}`).join(" "));
    dots.forEach((dot, i) => dot.classList.toggle("off", i > count));
    const now = `${Math.round(values[count] * 100)}%`;
    says.textContent =
      count === 0
        ? "No observations yet: 50%, a coin flip."
        : `Observation ${count} ${LOOKS[count - 1] ? "agrees" : "disagrees"}. The estimate is now ${now}.`;
    add.textContent = count === LOOKS.length ? "Start over" : "Add an observation";
  };
  add.addEventListener("click", () => {
    count = count === LOOKS.length ? 0 : count + 1;
    draw();
  });
  draw();
}

function thresholdToy() {
  const toy = document.querySelector<HTMLElement>("[data-threshold]");
  if (!toy) return;
  const slider = toy.querySelector<HTMLInputElement>("input")!;
  const says = toy.querySelector<HTMLElement>("[data-says]")!;
  const dots = [...toy.querySelectorAll<SVGCircleElement>("[data-mark]")];
  const draw = () => {
    const t = Number(slider.value) / 100;
    dots.forEach((dot, i) => dot.setAttribute("class", markClass(marks[i], t)));
    says.textContent = verdict(t);
    slider.setAttribute("aria-valuetext", `${t.toFixed(2)}. ${verdict(t)}`);
  };
  slider.value = "20";
  slider.addEventListener("input", draw);
  draw();
}

signFix();
looksToy();
thresholdToy();
