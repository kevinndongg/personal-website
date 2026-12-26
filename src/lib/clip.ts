// Runs the clips on a page (components/ClipPlayer.astro). A clip plays while it is in view, unless the viewer has paused it; with
// reduced motion it waits to be asked.
const ARROW_SECONDS = 1; // what an arrow key moves by

let page: AbortController | undefined;

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

export function startClips() {
  page?.abort();
  page = new AbortController();
  const { signal } = page;
  const inView = new WeakMap<Element, (seen: boolean) => void>();
  const observer = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) inView.get(target)?.(isIntersecting);
    },
    { threshold: 0.4 }
  );
  signal.addEventListener("abort", () => observer.disconnect());
  for (const player of document.querySelectorAll<HTMLElement>("[data-player]")) {
    const video = player.querySelector("video")!;
    inView.set(video, startClip(player, video, signal));
    observer.observe(video);
  }
}

/** Sets one clip going, and returns what tells it whether it is in view. */
function startClip(player: HTMLElement, video: HTMLVideoElement, signal: AbortSignal) {
  const part = <T extends HTMLElement>(name: string) => player.querySelector<T>(`[data-${name}]`)!;
  const controls = part("controls");
  const toggle = part<HTMLButtonElement>("toggle");
  const seek = part<HTMLInputElement>("seek");
  const fullScreen = part<HTMLButtonElement>("full-screen");
  const now = part("now");

  let wanted = !matchMedia("(prefers-reduced-motion: reduce)").matches; // the viewer would have it play
  let seen = false;
  let dragging = false;
  let running = false; // what we last told the video to do: when it does otherwise, that was the viewer (or the browser)
  let target: number | undefined; // the time to go to once the video has got to the last one it was sent to
  let sent: number | undefined; // (the last one it was sent to)
  let frame = 0;

  function update() {
    const run = wanted && seen && !dragging && !document.hidden;
    if (run && !running) {
      running = true;
      video.play().catch((e: DOMException) => {
        if (e.name !== "NotAllowedError") return; // (paused again before it had started)
        running = wanted = false;
        show();
      });
    } else if (!run && running) {
      running = false;
      video.pause();
    }
    show();
  }

  function show() {
    player.toggleAttribute("data-playing", wanted);
    toggle.setAttribute("aria-label", wanted ? "Pause" : "Play");
    cancelAnimationFrame(frame);
    draw();
  }

  /** Puts the controls where the video is, on every frame while it plays. */
  function draw() {
    const length = video.duration || 0;
    const time = target ?? video.currentTime;
    const at = length ? Math.min(time / length, 1) : 0;
    player.style.setProperty("--at", at.toFixed(4));
    if (!dragging) seek.value = String(at);
    const text = clock(time);
    if (now.textContent !== text) {
      now.textContent = text;
      seek.setAttribute("aria-valuetext", `${text} of ${clock(length)}`);
    }
    if (running && !signal.aborted) frame = requestAnimationFrame(draw);
  }

  /** Goes to a time. One at a time: a drag asks for far more than the video can find. */
  function goTo(time: number) {
    if (!video.duration) return;
    target = Math.max(0, Math.min(time, video.duration - 0.05)); // (the very end would loop to the start)
    if (!video.seeking) video.currentTime = sent = target;
    show();
  }

  function press() {
    wanted = !wanted;
    if (wanted) seen = true; // (it may be mostly out of view)
    update();
  }

  function setLength() {
    part("total").textContent = clock(video.duration || 0);
    show();
  }

  const on = (what: EventTarget, type: string, listener: (e: any) => void) => what.addEventListener(type, listener, { signal });

  on(toggle, "click", press);
  on(video, "click", press);
  on(video, "loadedmetadata", setLength);
  on(document, "visibilitychange", update);

  on(video, "seeked", () => {
    if (target === undefined) return;
    if (target !== sent) video.currentTime = sent = target;
    else {
      target = undefined;
      show();
    }
  });

  // paused or played by something else: a phone's own full screen player, a media key
  on(video, "pause", () => {
    if (!video.paused || !running || document.hidden) return;
    running = wanted = false;
    show();
  });
  on(video, "play", () => {
    if (video.paused || running) return;
    running = wanted = seen = true;
    show();
  });

  on(seek, "input", () => goTo(Number(seek.value) * video.duration));
  on(seek, "pointerdown", () => {
    dragging = true;
    update();
  });
  for (const type of ["pointerup", "pointercancel"]) {
    on(window, type, () => {
      if (!dragging) return;
      dragging = false;
      update();
    });
  }
  on(seek, "keydown", (e: KeyboardEvent) => {
    const direction = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
    if (direction) goTo((target ?? video.currentTime) + direction * ARROW_SECONDS);
    else if (e.key === " ") press();
    else return;
    e.preventDefault();
  });

  // an iPhone has only its own player for this, on the video alone
  const phone = video as HTMLVideoElement & { webkitEnterFullscreen?: () => void };
  if (!player.requestFullscreen && !phone.webkitEnterFullscreen) fullScreen.hidden = true;
  on(fullScreen, "click", () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (player.requestFullscreen) player.requestFullscreen().catch(() => {});
    else phone.webkitEnterFullscreen?.();
  });
  on(document, "fullscreenchange", () =>
    fullScreen.setAttribute("aria-label", document.fullscreenElement === player ? "Leave full screen" : "Full screen")
  );

  video.controls = false;
  controls.hidden = false;
  player.dataset.ready = "";
  setLength();

  return (isIntersecting: boolean) => {
    seen = isIntersecting;
    update();
  };
}
