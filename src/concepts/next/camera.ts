import "./camera.css";
import {
  FRAMES,
  finderSize,
  fitPicture,
  intersect,
  keepIn,
  look,
  nextFrame,
  parsePosition,
  shorten,
  stripLayout,
  whatWasCaught,
  type Caught,
  type Piece,
  type Rect,
} from "./camera-math";

type Picture = HTMLImageElement | HTMLVideoElement;
interface Shot extends Caught {
  canvas: HTMLCanvasElement;
  source: Element; // the picture that fills most of it, to go back to
}
interface Seen extends Piece {
  picture: Picture;
  title: string;
  href?: string;
}

const SHOT_WIDTH = 1200;
const SHOT_HEIGHT = 800;
const MISSES = [
  "A lovely photo of nothing. Point it at a picture.",
  "That's mostly wall. Try one of the pictures.",
  "Nothing in there. No frame used, go again.",
];

/**
 * A viewfinder over the page's own pictures. With a mouse it follows the pointer and a click is the shutter; on a touch screen it stays put and
 * the page scrolls under it; on a keyboard the arrows move it and Enter shoots. Nothing on the page depends on it.
 */
export function startCamera(root: Document) {
  const openers = [...root.querySelectorAll<HTMLButtonElement>("[data-camera-open]")];
  const strip = root.querySelector<HTMLElement>("[data-strip]");
  if (!openers.length || !strip || !root.createElement("canvas").getContext("2d")) return;

  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const shots: (Shot | null)[] = Array(FRAMES).fill(null);
  let retake: number | null = null;
  let on = false;
  let busy = false;
  let misses = 0;
  let opener = openers[0];

  const ui = root.createElement("div");
  ui.className = "camera";
  ui.hidden = true;
  ui.innerHTML = `
    <div class="camera-finder" tabindex="0" role="application" aria-label="Viewfinder" aria-describedby="camera-help">
      <i></i><i></i><i></i><i></i>
      <span class="camera-view" aria-hidden="true"></span>
      <span class="camera-flash"></span>
    </div>
    <div class="camera-controls" role="group" aria-label="Camera">
      <p class="camera-says" aria-live="polite"></p>
      <button type="button" class="camera-see" hidden>See your strip</button>
      <button type="button" class="camera-close">Put it away</button>
      <div class="camera-frames"></div>
      <button type="button" class="camera-shutter" aria-label="Take the photo"><span></span></button>
      <p class="camera-sr" id="camera-help">Arrow keys move the viewfinder, with Shift for small steps. Enter takes the photo. Escape puts the camera away.</p>
    </div>`;
  root.body.append(ui);
  const get = <T extends HTMLElement>(name: string) => ui.querySelector<T>(`.camera-${name}`)!;
  const finder = get("finder");
  const view = get("view");
  const flash = get("flash");
  const controls = get("controls");
  const says = get("says");
  const see = get<HTMLButtonElement>("see");
  const frames = get("frames");
  const shutter = get<HTMLButtonElement>("shutter");
  const slots = shots.map((_, i) => {
    const b = root.createElement("button");
    b.type = "button";
    b.addEventListener("click", () => {
      if (!shots[i]) return say(`Frame ${i + 1} is empty. Take a photo to fill it.`);
      retake = retake === i ? null : i;
      drawSlots();
      say(retake === null ? "Keeping that one." : `Frame ${i + 1}: the next photo replaces it.`);
    });
    frames.append(b);
    return b;
  });

  // ---- where the viewfinder is

  let mode: "mouse" | "still" | "keys" = "still";
  let size = { w: 300, h: 200 };
  let room = 0; // the screen's height above the controls
  let top = 0; // the height of the page's bar, if it stays on the screen: what is behind it cannot be seen, so it cannot be photographed
  let at = { x: 0, y: 0 };
  let to = { x: 0, y: 0 };
  let frame = 0;
  let last = 0;
  let inView = "";

  const screenSize = () => ({ w: root.documentElement.clientWidth, h: window.innerHeight });
  const finderRect = (): Rect => ({ x: at.x - size.w / 2, y: at.y - size.h / 2, ...size });

  function measure() {
    const screen = screenSize();
    room = Math.max(120, screen.h - controls.offsetHeight);
    const bar = root.querySelector<HTMLElement>("body > header");
    top = bar && /sticky|fixed/.test(getComputedStyle(bar).position) ? bar.offsetHeight : 0;
    size = finderSize(screen, room - top);
    finder.style.width = `${size.w}px`;
    finder.style.height = `${size.h}px`;
    if (mode === "still") to = { x: screen.w / 2, y: (top + room) / 2 };
    aim(to.x, to.y, true);
  }

  function aim(x: number, y: number, now = false) {
    const kept = keepIn(x, y, size, screenSize(), room, top);
    to = { x: kept.x, y: kept.y };
    if (now || still.matches) at = { ...to };
    queue();
    return kept.over;
  }

  function queue() {
    if (on && !frame) frame = requestAnimationFrame(tick);
  }

  function tick(now: number) {
    frame = 0;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)) || 1 / 60;
    last = now;
    const k = 1 - Math.exp(-28 * dt); // close behind the hand, without its shake
    at.x += (to.x - at.x) * k;
    at.y += (to.y - at.y) * k;
    if (Math.hypot(to.x - at.x, to.y - at.y) < 0.3) at = { ...to };
    finder.style.transform = `translate(${at.x - size.w / 2}px, ${at.y - size.h / 2}px)`;
    const caught = whatWasCaught(lookThrough());
    const name = caught?.title ?? "";
    if (name !== inView) {
      inView = name;
      view.textContent = name;
      if (mode === "keys") tellSoon();
    }
    if (at.x !== to.x || at.y !== to.y) queue();
  }

  let telling = 0;
  /** Someone steering by keyboard may not see the picture: say what is in the frame, once it has stopped moving. */
  function tellSoon() {
    clearTimeout(telling);
    telling = window.setTimeout(() => on && say(inView ? `In the frame: ${inView}` : "Nothing in the frame."), 450);
  }

  // ---- what it sees

  function boxOf(el: Element): Rect {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  }

  /** The picture's own area on the screen: inside its border and padding. */
  function contentBox(el: Picture, css: CSSStyleDeclaration): Rect {
    const r = boxOf(el);
    const k = el.offsetWidth ? r.w / el.offsetWidth : 1; // (a picture that is scaled up on hover, say)
    const left = (el.clientLeft + parseFloat(css.paddingLeft)) * k;
    const top = (el.clientTop + parseFloat(css.paddingTop)) * k;
    const w = (el.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight)) * k;
    const h = (el.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom)) * k;
    return { x: r.x + left, y: r.y + top, w, h };
  }

  /** A video shows its poster until it has played. */
  const onPoster = (el: Picture) => el instanceof HTMLVideoElement && !!el.poster && (el.readyState < 2 || (el.paused && !el.played.length));

  function naturalSize(el: Picture, box: Rect) {
    if (el instanceof HTMLImageElement) return { w: el.naturalWidth, h: el.naturalHeight };
    // (before its data has come, the size it is given in the page: the poster has the same shape)
    return { w: el.videoWidth || Number(el.getAttribute("width")) || box.w, h: el.videoHeight || Number(el.getAttribute("height")) || box.h };
  }

  function lookThrough(): Seen[] {
    const through = finderRect();
    const seen: Seen[] = [];
    for (const holder of root.querySelectorAll<HTMLElement>("[data-shot]")) {
      const near = holder.getBoundingClientRect();
      if (near.bottom < through.y - 200 || near.top > through.y + through.h + 200) continue;
      for (const picture of holder.querySelectorAll<Picture>("img, video")) {
        if (picture.closest("[data-shot]") !== holder) continue;
        let clip = intersect(through, boxOf(picture));
        if (!clip || (picture instanceof HTMLImageElement && !picture.naturalWidth)) continue;
        const css = getComputedStyle(picture);
        if (css.visibility === "hidden" || css.opacity === "0") continue;
        const box = contentBox(picture, css);
        clip = intersect(clip, box);
        for (let up = picture.parentElement; clip && up && holder.contains(up); up = up.parentElement) {
          if (getComputedStyle(up).overflow !== "visible") clip = intersect(clip, boxOf(up));
        }
        const piece = clip && look(through, clip, fitPicture(box, naturalSize(picture, box), css.objectFit, parsePosition(css.objectPosition)));
        if (piece) seen.push({ ...piece, picture, title: holder.dataset.shot!, href: holder.dataset.shotHref });
      }
    }
    return seen;
  }

  // ---- taking a photo

  /** The same file as the page shows, on its own: an <img> with a srcset reports a size that is not its real one. */
  async function load(src: string) {
    const image = new Image();
    image.src = src;
    await image.decode();
    return image;
  }

  /** A moving picture is copied at the moment of the click, before anything is waited for. */
  function freeze(video: HTMLVideoElement) {
    const copy = root.createElement("canvas");
    copy.width = video.videoWidth;
    copy.height = video.videoHeight;
    copy.getContext("2d")!.drawImage(video, 0, 0);
    return copy;
  }

  async function develop(seen: Seen[]) {
    const canvas = root.createElement("canvas");
    canvas.width = SHOT_WIDTH;
    canvas.height = SHOT_HEIGHT;
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, SHOT_WIDTH, SHOT_HEIGHT);
    g.imageSmoothingQuality = "high";
    const sources = await Promise.all(
      seen.map(({ picture }) => {
        if (picture instanceof HTMLImageElement) return load(picture.currentSrc || picture.src);
        return onPoster(picture) ? load(picture.poster) : freeze(picture);
      })
    );
    sources.forEach((source, i) => {
      const { from, to: into } = seen[i];
      const w = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
      const h = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
      g.drawImage(source, from.x * w, from.y * h, from.w * w, from.h * h, into.x * SHOT_WIDTH, into.y * SHOT_HEIGHT, into.w * SHOT_WIDTH, into.h * SHOT_HEIGHT);
    });
    return canvas;
  }

  async function shoot() {
    if (!on || busy) return;
    const slot = nextFrame(shots, retake);
    if (slot < 0) return say("All four are used. Pick a frame to retake it, or see your strip.");
    const seen = lookThrough();
    const caught = whatWasCaught(seen);
    blink();
    if (!caught) return say(MISSES[misses++ % MISSES.length]);
    busy = true;
    const from = finderRect();
    try {
      const canvas = await develop(seen);
      const source = seen.reduce((a, b) => (b.share > a.share ? b : a)).picture;
      shots[slot] = { ...caught, canvas, source };
      retake = null;
      drawSlots();
      drawStrip();
      fly(canvas, from, slots[slot]);
      const left = shots.filter((s) => !s).length;
      say(`Got it: ${caught.title}. ${left ? `${left} left.` : "That's all four. See your strip!"}`);
    } catch {
      say("That one didn't come out. Try again?");
    } finally {
      busy = false;
    }
  }

  function blink() {
    if (still.matches) return;
    flash.animate([{ opacity: 0.9 }, { opacity: 0 }], { duration: 260, easing: "ease-out" });
    shutter.animate([{ transform: "scale(0.9)" }, { transform: "none" }], { duration: 180, easing: "ease-out" });
  }

  function fly(canvas: HTMLCanvasElement, from: Rect, slot: HTMLElement) {
    if (still.matches || !on) return;
    const end = boxOf(slot);
    const copy = small(canvas, 480);
    copy.className = "camera-flying";
    copy.style.cssText = `left:${from.x}px;top:${from.y}px;width:${from.w}px;height:${from.h}px`;
    ui.append(copy);
    const move = `translate(${end.x - from.x}px, ${end.y - from.y}px) scale(${end.w / from.w}, ${end.h / from.h})`;
    copy.animate([{ transform: "none" }, { transform: move }], { duration: 420, easing: "cubic-bezier(0.5, 0, 0.2, 1)" }).finished.then(
      () => copy.remove(),
      () => copy.remove()
    );
  }

  // ---- the four frames, and the strip on the page

  function small(canvas: HTMLCanvasElement, width: number) {
    const copy = root.createElement("canvas");
    copy.width = width;
    copy.height = Math.round((width * SHOT_HEIGHT) / SHOT_WIDTH);
    const g = copy.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.drawImage(canvas, 0, 0, copy.width, copy.height);
    return copy;
  }

  function drawSlots() {
    slots.forEach((slot, i) => {
      const shot = shots[i];
      slot.replaceChildren(shot ? small(shot.canvas, 192) : String(i + 1));
      slot.setAttribute("aria-label", shot ? `Frame ${i + 1}: ${shot.title}. Retake it` : `Frame ${i + 1}, empty`);
      slot.setAttribute("aria-pressed", String(retake === i));
      slot.classList.toggle("next", nextFrame(shots, retake) === i);
    });
    see.hidden = !shots.some(Boolean);
  }

  const button = (text: string, press: () => void) => {
    const b = root.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.addEventListener("click", press);
    return b;
  };

  function drawStrip() {
    const taken = shots.filter(Boolean).length;
    strip!.hidden = !taken;
    strip!.classList.add("camera-strip");
    if (!taken) return strip!.replaceChildren();
    const heading = root.createElement("h2");
    heading.textContent = "Your strip";
    heading.tabIndex = -1;
    const list = root.createElement("ol");
    shots.forEach((shot, i) => {
      const item = root.createElement("li");
      if (shot) {
        shot.canvas.setAttribute("role", "img");
        shot.canvas.setAttribute("aria-label", `Your photo of ${shot.title}`);
        const title = root.createElement(shot.href ? "a" : "span");
        if (shot.href) title.setAttribute("href", shot.href);
        title.textContent = shot.title;
        const again = button("Retake", () => {
          retake = i;
          open(again);
          shot.source.scrollIntoView({ block: "center", behavior: still.matches ? "instant" : "smooth" });
        });
        again.setAttribute("aria-label", `Retake frame ${i + 1}, ${shot.title}`);
        item.append(shot.canvas, title, again);
      } else {
        item.className = "empty";
        item.append(button(`Take photo ${i + 1}`, () => {
          open(openers[0]);
          root.querySelector("[data-shot]")?.scrollIntoView({ block: "center", behavior: still.matches ? "instant" : "smooth" });
        }));
      }
      list.append(item);
    });
    const actions = root.createElement("div");
    actions.className = "camera-actions";
    const save = button("Save it as one picture", () => void saveStrip(save));
    save.className = "main";
    actions.append(save, button("Start over", () => {
      shots.fill(null);
      retake = null;
      drawSlots();
      drawStrip();
      openers[0].focus();
    }));
    strip!.replaceChildren(heading, list, actions);
  }

  async function saveStrip(save: HTMLButtonElement) {
    const taken = shots.filter((s): s is Shot => s !== null);
    const css = getComputedStyle(root.documentElement);
    const display = css.getPropertyValue("--display").trim() || "sans-serif";
    const read = css.getPropertyValue("--read").trim() || "sans-serif";
    save.disabled = true;
    try {
      await Promise.all([root.fonts.load(`700 60px ${display}`), root.fonts.load(`600 34px ${read}`), root.fonts.load(`500 30px ${read}`)]).catch(() => {});
      const { width, height, edge, prints, name } = stripLayout(taken.length);
      const paper = root.createElement("canvas");
      paper.width = width;
      paper.height = height;
      const g = paper.getContext("2d")!;
      g.fillStyle = "#fff";
      g.fillRect(0, 0, width, height);
      g.fillStyle = "#17191c";
      g.font = `600 34px ${read}`;
      prints.forEach((p, i) => {
        g.drawImage(taken[i].canvas, p.x, p.y, p.w, p.h);
        g.fillText(shorten(taken[i].title, p.w, (s) => g.measureText(s).width), p.x, p.caption);
      });
      g.font = `700 60px ${display}`;
      g.fillText("Kevin Dong", edge, name);
      g.font = `500 30px ${read}`;
      g.fillText("Photographed on his website", edge, name + 46);
      const blob = await new Promise<Blob | null>((done) => paper.toBlob(done, "image/jpeg", 0.92));
      if (!blob) throw new Error("no picture");
      await hand(new File([blob], "kevin-dong-strip.jpg", { type: "image/jpeg" }));
      save.textContent = "Save it as one picture";
    } catch {
      save.textContent = "That didn't save. Try again?";
    } finally {
      save.disabled = false;
    }
  }

  /** On a phone the share sheet is how a picture gets into the photos; anywhere else, and if that is refused, it is a download. */
  async function hand(file: File) {
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
      try {
        return await navigator.share({ files: [file] });
      } catch (error) {
        if ((error as Error).name === "AbortError") return; // they changed their mind
      }
    }
    const link = root.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  }

  // ---- on and off

  function say(text: string) {
    clearTimeout(telling);
    says.textContent = text;
  }

  function open(from: HTMLButtonElement) {
    opener = from;
    if (on) return;
    on = true;
    ui.hidden = false;
    root.documentElement.classList.add("camera-on");
    for (const b of openers) b.setAttribute("aria-pressed", "true");
    const mouse = matchMedia("(hover: hover) and (pointer: fine)").matches;
    mode = "still"; // in the middle, until a mouse moves
    drawSlots();
    measure();
    finder.focus({ preventScroll: true });
    if (retake !== null) say(`Frame ${retake + 1}: the next photo replaces it.`);
    else say(mouse ? "Aim at a picture and click." : "Scroll a picture into the frame, then press the round button.");
  }

  function close(focus = true) {
    if (!on) return;
    on = false;
    retake = null;
    cancelAnimationFrame(frame);
    clearTimeout(telling);
    frame = 0;
    ui.hidden = true;
    root.documentElement.classList.remove("camera-on");
    for (const b of openers) b.setAttribute("aria-pressed", "false");
    if (focus) (opener.isConnected ? opener : openers[0]).focus({ preventScroll: true });
  }

  for (const b of openers) {
    b.hidden = false;
    b.setAttribute("aria-pressed", "false");
    b.addEventListener("click", () => (on ? close() : open(b)));
  }
  get("close").addEventListener("click", () => close());
  shutter.addEventListener("click", () => void shoot());
  see.addEventListener("click", () => {
    close(false);
    strip.scrollIntoView({ block: "start", behavior: still.matches ? "instant" : "smooth" });
    strip.querySelector("h2")?.focus({ preventScroll: true });
  });

  // ---- mouse, touch, keys

  let pointer = "mouse";
  const inControls = (e: Event) => controls.contains(e.target as Node);
  /** The page's own links and buttons keep working; its pictures, and the space around them, are what the camera takes. */
  const forPage = (e: Event) => {
    const el = e.target as Element;
    return inControls(e) || (!el.closest("[data-shot]") && !!el.closest("a, button, summary, input, label, select, textarea"));
  };

  root.addEventListener("pointermove", (e) => {
    pointer = e.pointerType;
    if (!on || pointer !== "mouse" || inControls(e)) return;
    mode = "mouse";
    aim(e.clientX, e.clientY);
  });
  root.addEventListener("pointerdown", (e) => {
    pointer = e.pointerType;
    if (!on || pointer === "mouse" || mode === "still") return;
    mode = "still";
    measure();
  }, true);
  // a press on the page must not take the focus from the viewfinder, start dragging a picture or select text
  root.addEventListener("mousedown", (e) => {
    if (on && pointer === "mouse" && e.button === 0 && !forPage(e) && e.clientX < root.documentElement.clientWidth) e.preventDefault();
  }, true);
  root.addEventListener("click", (e) => {
    if (!on || e.button !== 0 || forPage(e)) return;
    if (e.detail === 0) return; // Enter on a picture's link: a keyboard is opening it
    if (pointer === "mouse") {
      e.preventDefault();
      e.stopPropagation();
      void shoot();
    } else if ((e.target as Element).closest("[data-shot]")) {
      e.preventDefault();
      e.stopPropagation();
      say("Scroll it into the frame, then press the round button.");
    }
  }, true);

  const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  finder.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const arrow = ARROWS[e.key];
    if (arrow) {
      e.preventDefault();
      mode = "keys";
      const by = e.shiftKey ? 6 : 36;
      const over = aim(to.x + arrow[0] * by, to.y + arrow[1] * by);
      if (over) window.scrollBy({ top: over * 2, behavior: "instant" }); // at the edge, the page moves instead
    } else if (e.key === "Enter" && !e.repeat) {
      e.preventDefault();
      void shoot();
    }
  });
  root.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && on) close();
  });
  addEventListener("scroll", queue, { passive: true });
  addEventListener("resize", () => on && measure());
  new ResizeObserver(() => on && measure()).observe(controls); // (a longer message makes the controls taller)
}
