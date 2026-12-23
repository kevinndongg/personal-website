import { startGame } from "./game";

const still = matchMedia("(prefers-reduced-motion: reduce)");

function heroVideo() {
  const video = document.querySelector<HTMLVideoElement>("[data-hero-video]")!;
  const button = document.querySelector<HTMLButtonElement>("[data-hero-toggle]")!;
  const arrow = document.querySelector<HTMLElement>("[data-nobody]")!;
  let paused = still.matches; // what the visitor (or their settings) asked for
  video.controls = false;
  button.hidden = false;
  const label = () => (button.textContent = video.paused ? "Play the video" : "Pause the video");
  const play = () => video.play().catch(label); // refused (a phone saving power, say): the photo and the button are left
  button.addEventListener("click", () => {
    paused = !video.paused;
    if (paused) video.pause();
    else play();
  });
  video.addEventListener("play", label);
  video.addEventListener("pause", label);
  // the arrow points at the seat only while the car is where the video starts
  video.addEventListener("timeupdate", () => arrow.classList.toggle("gone", video.currentTime > 0.9));
  label();
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting && !paused) play();
    else video.pause();
  }).observe(video);
}

/** The words are swapped by CSS alone. This keeps what you were reading where it was, although everything above it changes height. */
function wordsSwitch() {
  const inputs = [...document.querySelectorAll<HTMLInputElement>('input[name="words"]')];
  const sections = [...document.querySelectorAll<HTMLElement>("main > section")];
  let anchor: { el: HTMLElement; top: number } | undefined;
  let queued = false;
  const note = () => {
    queued = false;
    const el = sections.find((s) => s.getBoundingClientRect().bottom > innerHeight * 0.4);
    anchor = el && { el, top: el.getBoundingClientRect().top };
  };
  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(note);
  };
  const wanted = new URLSearchParams(location.search).get("words"); // ?words=engineer is a link to send to engineers
  const match = inputs.find((i) => i.value === wanted);
  if (match) match.checked = true;
  for (const i of inputs) {
    i.addEventListener("change", () => {
      document.documentElement.classList.add("flipped"); // from now on the new words slide in
      if (anchor) scrollBy({ top: anchor.el.getBoundingClientRect().top - anchor.top, behavior: "instant" });
      queue();
    });
  }
  addEventListener("scroll", queue, { passive: true });
  addEventListener("resize", queue);
  note();
}

heroVideo();
wordsSwitch();
startGame(document.querySelector<HTMLElement>("[data-game]")!);
const print = document.querySelector<HTMLButtonElement>("[data-print]")!;
print.hidden = false;
print.addEventListener("click", () => window.print());
