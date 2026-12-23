import { navigate } from "astro:transitions/client";
import type { Intro } from "./intro";
import { Panel, openAction } from "./panel";
import type { PanelSide } from "./panel";
import { Renderer3D } from "./render3d";
import { LEVER_REST_YAW, filmRig } from "./scenery";
import type { MoveKey } from "./scenery";
import { TILE, generateWorld, rectContains } from "./world";
import type { Zone, ZoneInput } from "./world";

let sceneCount = 0; // dev only: how many times a scene has been started in this page

/** The next paint: a frame the viewer can see has been drawn (so a change made before it, to the loader, is on screen). */
const nextPaint = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

/**
 * Runs `fn` with the latest event at most once per frame. A pointer move is looked into by a raycast through the whole scene,
 * and a fast mouse sends many of them between two frames, of which only the last can be seen.
 */
function oncePerFrame<E>(fn: (e: E) => void, signal: AbortSignal) {
  let pending: E | null = null;
  let id = 0;
  return {
    push(e: E) {
      pending = e;
      id ||= requestAnimationFrame(() => {
        id = 0;
        const e = pending;
        pending = null;
        if (e && !signal.aborted) fn(e);
      });
    },
    /** Drops a move that has not been looked into yet (the pointer has left since). */
    cancel() {
      pending = null;
    },
  };
}

/**
 * The outline of a page torn out of a notebook, for a box `w` x `h` px, as a CSS polygon: every side ragged, and along the
 * left the half-holes the binding leaves. Seeded, so that a box of one size is torn the same way every time.
 */
function tornOutline(w: number, h: number): string {
  let seed = 7;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const JAG = 2.4; // how far a tear wanders in from the straight edge
  const STEP = 8;
  const pts: [number, number][] = [];
  for (let x = 0; x < w; x += STEP) pts.push([x, rand() * JAG]); // top, left to right
  for (let y = 0; y < h; y += STEP) pts.push([w - rand() * JAG, y]); // right, top to bottom
  for (let x = w; x > 0; x -= STEP) pts.push([x, h - rand() * JAG]); // bottom, right to left
  // left, bottom to top: a half-hole every PITCH px, torn ragged between them
  const PITCH = 24;
  const R = 4.5;
  for (let cy = h - PITCH / 2; cy > R + 3; cy -= PITCH) {
    pts.push([rand() * JAG, cy + R + 4]);
    for (let a = 0.5; a >= -0.5; a -= 0.25) pts.push([R * Math.cos(a * Math.PI) + 0.5, cy + R * Math.sin(a * Math.PI) * 1.0]);
  }
  pts.push([rand() * JAG, rand() * JAG]);
  return `polygon(${pts.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(", ")})`;
}

/**
 * Boots the scene inside `root`. Returns a teardown function. With a loader (`intro`) the scene is built behind it, and the
 * view is only handed over (a linked project) once the photos are on the GPU at their own resolution.
 */
export function startGame(root: HTMLElement, intro: Intro | null = null): () => void {
  const sceneId = ++sceneCount;
  if (import.meta.env.DEV) console.info(`[game] scene #${sceneId} started`);
  const canvas = root.querySelector<HTMLCanvasElement>("[data-canvas]")!;
  const labelsEl = root.querySelector<HTMLElement>("[data-labels]")!;
  const hint = root.querySelector<HTMLElement>("[data-hint]");
  const linkList = root.querySelector<HTMLElement>(".fallback");
  /** With a card (or the photo desk) open, the quick link goes, and Tab does not reach the hidden list of links behind it. */
  const setCardOpen = (on: boolean) => {
    root.classList.toggle("card-open", on);
    if (linkList) linkList.inert = on;
  };
  const abort = new AbortController();
  const { signal } = abort;

  const inputs: ZoneInput[] = JSON.parse(root.dataset.zones ?? "[]");
  const world = generateWorld(inputs);
  const renderer = new Renderer3D(canvas, world);
  const backdrop = root.querySelector<HTMLElement>("[data-backdrop]")!;
  const panel = new Panel(root.querySelector<HTMLElement>("[data-panel]")!, backdrop, signal);
  // with a project open the backdrop lies over the scene, but the car behind it can still be clicked
  panel.onBackdropPress = (e) => {
    const hit = renderer.pick(e.clientX, e.clientY);
    // while the name's card is up the car and the robots stand beside it: pressing one opens its project. For the robots that is anywhere on the
    // ground under the three of them (the ellipse of light), so the middle, between them, works as well
    if (openZone?.kind === "about") {
      // (a vehicle that is still driving there cannot be pressed: the car once it has parked, the robots once all three have)
      const pressed = hit?.propId && VISITOR_GROUP[hit.propId] && renderer.visitorReady(VISITOR_GROUP[hit.propId]);
      const zoneId = pressed && hit?.zoneId ? hit.zoneId : hit ? renderer.overRobots(hit.x, hit.y) : null;
      const zone = zoneId ? zoneById(zoneId) : undefined;
      if (zone) {
        open(zone);
        return true;
      }
    }
    return hit?.propId === "formula" && !!hit.zoneId && renderer.driveCar(hit.zoneId);
  };
  const backdropMove = oncePerFrame((e: PointerEvent) => {
    const over = renderer.pick(e.clientX, e.clientY);
    const propId = over?.propId;
    // (a vehicle beside the name is a link to its project, and so is the ground under the three robots; with another card open only the car can be
    // pressed, to send it round its lap)
    let group = propId ? (openZone?.kind === "about" ? VISITOR_GROUP[propId] : propId === "formula" ? "car" : undefined) : undefined;
    if (openZone?.kind === "about" && group && !renderer.visitorReady(group)) group = undefined; // (still driving there: nothing to hover)
    if (!group && openZone?.kind === "about" && over && renderer.overRobots(over.x, over.y)) group = "robots";
    backdrop.style.cursor = group ? "pointer" : "";
    renderer.hoverVisitor(group ?? null);
  }, signal);
  backdrop.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "touch") backdropMove.push(e);
    },
    { signal }
  );
  backdrop.addEventListener(
    "pointerleave",
    () => {
      backdropMove.cancel();
      renderer.hoverCar(false);
    },
    { signal }
  );
  const mapSize = world.w * TILE;

  let hoveredId: string | null = null; // project box under the pointer
  const lift = new Map<string, number>(world.zones.map((z) => [z.id, 0]));
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const labels = world.zones.map((zone) => {
    const el = document.createElement("div");
    el.className = "zone-label";
    el.textContent = zone.label;
    labelsEl.append(el);
    return el;
  });

  // The vehicles that stand beside the name while its card is up: the car on its own, and the three FTC robots as one group (hovering one lights
  // up all three, and pressing any of them opens the FTC project). Pressing opens the project the vehicle belongs to: see `onBackdropPress`.
  const VISITOR_GROUP: Record<string, string> = {
    formula: "car",
    "ftc-robot-pp": "robots",
    "ftc-robot-cs": "robots",
    "ftc-robot-itd": "robots",
  };

  const galleryZone = world.zones.find((z) => z.kind === "gallery");
  let swipe: { id: number; x: number; y: number } | null = null; // a touch that began while zoomed into a photo
  let lastStuck = 0; // how many strokes had hit the end of the roll when the arrows were last looked at
  // the viewer has used a control, a photo or a key: the offer (the lever turning the page by itself, and the glow) is
  // done, for this visit
  let used = false;
  // the viewer has turned the roll (the lever, the knob, an arrow key or the wheel): the notes go on to the photos
  let wound = false;
  // announces the photo that is up, for screen readers (its title and place are not drawn anywhere in the scene)
  const live = root.querySelector<HTMLElement>("[data-live]");

  // Previous / next arrows at the left and right edges of the screen while zoomed into a photo (the camera and its controls
  // are off screen then). The right one goes to the next photo and the left one to the one before, in the order the photos
  // have on the table; at the first or last photo the one that would go past it is dimmed.
  const photoArrows = galleryZone
    ? ([-1, 1] as const).map((direction) => {
        const el = document.createElement("button");
        el.type = "button";
        el.className = `edge-arrow ${direction < 0 ? "left" : "right"}`;
        el.setAttribute("aria-label", direction < 0 ? "Previous photo" : "Next photo");
        el.innerHTML = `<svg viewBox="0 0 16 16" width="22" height="22" aria-hidden="true"><path d="${
          direction < 0 ? "M10 3L5 8l5 5" : "M6 3l5 5-5 5"
        }" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"></path></svg>`;
        el.addEventListener("click", () => wind(direction), { signal });
        root.append(el);
        return { direction, el };
      })
    : [];

  // "Pick an area to look inside" is a torn page that stands to the left of the racing area, or above it on a narrow screen (or
  // one with no room beside it), with an arrow drawn toward the area. Placed whenever the window changes: the camera is at its
  // resting view then, and the hint is gone before it moves.
  const racing = world.zones.find((z) => z.variant === "garage");
  const paper = hint?.querySelector<HTMLElement>("[data-hint-paper]");
  function placeHint() {
    if (!hint || !racing) return; // (without a racing area the hint keeps its place at the top left)
    const a = racing.scene.area;
    const left = renderer.project(a.x, 0, a.y + a.h / 2);
    const top = renderer.project(a.x + a.w / 2, 0, a.y);
    const GAP = 8; // from the arrow's tip to the area
    const narrow = innerWidth < 760 || innerWidth < innerHeight * 0.9;
    const room = left.x - 16 - GAP;
    const above = narrow || room < 160;
    hint.style.maxWidth = above ? "" : `${room}px`;
    hint.classList.toggle("above", above);
    if (paper) paper.style.clipPath = tornOutline(paper.offsetWidth, paper.offsetHeight); // (its size is after any wrapping)
    const w = hint.offsetWidth;
    const h = hint.offsetHeight;
    let x: number;
    let y: number;
    if (above) {
      x = Math.min(Math.max(16, top.x - w / 2), innerWidth - 16 - w);
      y = Math.max(16, top.y - GAP - h);
      hint.style.setProperty("--ax", `${Math.min(Math.max(top.x - x, 24), w - 24)}px`);
    } else {
      x = left.x - GAP - w;
      y = left.y - h / 2;
    }
    hint.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
  // the handwriting is not the same size as the font it stands in for until it has arrived: place the note again then
  void document.fonts?.load("600 22px Caveat").then(() => {
    if (!signal.aborted) placeHint();
  });

  /** The scene is on: the glow starts to pulse and the note is tossed down beside it. */
  function invite() {
    renderer.setInvite(true);
    hint?.classList.add("shown");
  }

  function resize() {
    renderer.resize(innerWidth, innerHeight);
    placeHint();
  }
  resize();
  addEventListener("resize", resize, { signal });
  root.classList.add("ready");

  function zoneAt(x: number, y: number): Zone | null {
    return world.zones.find((z) => rectContains(z.scene.area, x, y)) ?? null;
  }

  // Deep links use the URL hash (/#ftc), and the browser's Back button closes the panel again.
  //
  // The "#id" entry has to be pushed through Astro's router (`navigate`), not by assigning `location.hash`. The router
  // keeps its own idea of where the page is: if it was never told about "#id", then going back from it looks like a
  // visit to / from /, so it re-fetches the page and swaps it in. That rebuilt the whole scene, and closing a
  // project cut the zoom out off instead of easing it. (Keeping the router's popstate handler from running did not hold
  // up.) Told about the hash, the router treats going back from "#id" as the same-page move it is and does nothing.
  let ownEntry = false; // we pushed the "#id" history entry ourselves (so closing can pop it)
  let syncing = false; // a close that came from the URL, which must not touch the URL again

  function zoneById(id: string): Zone | undefined {
    return id ? world.zones.find((z) => z.id === id) : undefined;
  }

  let openZone: Zone | null = null;
  let zoomKey = ""; // what the view was last told to frame: the page, or one photo
  let openSide: PanelSide = "right";

  /** The panel goes opposite the box (or becomes a bottom sheet on narrow screens). */
  function sideFor(zone: Zone): PanelSide {
    // the photography page is the scene itself: just a caption bar under it
    if (zone.kind === "gallery") return "bottom";
    // the name fills the top of the screen and its card is the caption under it, on any window
    if (zone.kind === "about") return "bottom";
    const a = zone.scene.area;
    const narrow = innerWidth < 760 || innerWidth < innerHeight * 0.9;
    return narrow ? "bottom" : a.x + a.w / 2 < mapSize / 2 ? "right" : "left";
  }

  // say which photo is up whenever it changes (only while that zone is the one open: the panel is shared)
  for (const zone of world.zones) {
    if (zone.kind !== "gallery") continue;
    filmRig(zone).onFrame = (index) => {
      const p = zone.photos?.[index];
      if (live && p && openZone === zone) {
        const place = p.location ? `, ${p.location}` : "";
        live.textContent = `${p.title}${place} (photo ${index + 1} of ${zone.photos!.length})`;
      }
    };
  }

  function open(zone: Zone, fromUrl = false) {
    if (zone.kind === "link") return; // a button on the ground opens its link when pressed, never a card
    const side = sideFor(zone);
    // the gallery is a roll with a start and an end: opening it begins at the start (a turn of the window, which opens it
    // again, does not)
    if (zone.kind === "gallery" && !(panel.isOpen && openZone === zone)) filmRig(zone).reset();
    // a project opened from the name's card (by pressing the car or a robot) takes the card's place in the history, not a new entry on top of it:
    // closing the project, or going back, then lands on the map, rather than on the card that was only a doorway to it
    const fromAbout = panel.isOpen && openZone?.kind === "about" && zone.kind !== "about";
    openZone = zone;
    openSide = side;
    renderer.focus(zone.id, side, panel.coverage(side, zone));
    // the name's card: the formula car drives over and parks beside the name; any other card sends it home
    if (zone.kind === "about") renderer.sendCarToName();
    else renderer.recallCar();
    zoomKey = ""; // `focus` frames the whole project: say again where the view should be zoomed to, if anywhere
    panel.open(zone, side);
    setCardOpen(true);
    hoveredId = zone.id;
    hint?.classList.add("gone");
    renderer.setInvite(false);
    if (!fromUrl && location.hash.slice(1) !== zone.id) {
      if (fromAbout) {
        // (whether the card's entry was ours, to be popped when this closes, or the page was opened on it, which closing just drops the hash of, is unchanged)
        void navigate(`#${zone.id}`, { history: "replace" });
      } else {
        ownEntry = true;
        void navigate(`#${zone.id}`);
      }
    }
  }

  panel.onClose = () => {
    setCardOpen(false);
    if (import.meta.env.DEV) watch = { t0: performance.now(), rows: [] };
    if (openZone?.kind === "gallery") {
      const rig = filmRig(openZone);
      rig.hint = null;
      rig.hoverIndex = null;
      rig.zoomOut(); // it opens at the page next time, not zoomed into the photo it was closed on
    }
    renderer.focus(null);
    renderer.recallCar();
    hoveredId = null;
    openZone = null;
    if (syncing || !location.hash) return;
    if (ownEntry) {
      ownEntry = false;
      history.back(); // pops the entry we pushed; the resulting hashchange finds the panel already closed
    } else {
      // opened straight from a shared link: just drop the hash, don't leave the site
      history.replaceState(history.state, "", location.pathname + location.search);
    }
  };

  addEventListener(
    "hashchange",
    () => {
      const zone = zoneById(location.hash.slice(1));
      if (zone) {
        if (!panel.isOpen || openZone !== zone) open(zone, true);
      } else if (panel.isOpen) {
        syncing = true;
        ownEntry = false;
        panel.close();
        syncing = false;
      }
    },
    { signal }
  );

  // keep the panel and the camera framing in step with the window (e.g. rotating a phone)
  addEventListener(
    "resize",
    () => {
      if (!openZone) return;
      if (sideFor(openZone) !== openSide) open(openZone, true);
      else {
        renderer.focus(openZone.id, openSide, panel.coverage(openSide, openZone));
        zoomKey = ""; // and zoom back into the photo, if that is where the view was
      }
    },
    { signal }
  );

  // a shared link opens its panel right away (the camera eases in from the full map)
  // (behind the loader it waits for the reveal, so the camera is seen easing in)
  const linked = zoneById(location.hash.slice(1));
  if (linked && !intro) open(linked, true);

  type Hit = { zoneId?: string; propId?: string; partId?: string; slot?: number } | null;

  /**
   * The photography page leaves the scene clickable. Looking at the page: the camera's controls change the page (the
   * rewind knob back, the lever on, the shutter button zooms in; the rest of the camera does nothing), and a click on a photo zooms
   * the view into it. Zoomed in, a click anywhere zooms back out. Those are the only things on it that are not "click
   * anywhere to go back"; everywhere else behaves as on the other projects (zoom-out cursor, click to close).
   */
  function onCamera(hit: Hit) {
    return !!openZone && hit?.zoneId === openZone.id && hit.propId === "omcamera";
  }

  /** Which of the camera's controls a hit landed on (the lever, the rewind knob, the shutter button), or null: the body is not one. */
  function control(hit: Hit): "lever" | "rewind" | "shutter" | null {
    if (!onCamera(hit)) return null;
    return hit?.partId === "lever" || hit?.partId === "rewind" || hit?.partId === "shutter" ? hit.partId : null;
  }

  /** The photo of the page that a hit landed on, or null (the film between photos, an empty slot, anything else). */
  function photoUnder(hit: Hit): number | null {
    if (!openZone || hit?.zoneId !== openZone.id || hit.partId !== "slot" || hit.slot === undefined) return null;
    const i = filmRig(openZone).photoAt(hit.slot);
    return i >= 0 ? i : null;
  }

  /** The film on the table (its photos, and the film between them): clicking it is not "go back". */
  function onFilm(hit: Hit) {
    return !!openZone && hit?.zoneId === openZone.id && (hit.partId === "film" || hit.partId === "slot");
  }

  /** Moves the open photography page on (1) or back (-1): a page at a time, or a photo at a time while zoomed in. */
  function wind(direction: 1 | -1) {
    if (panel.isOpen && openZone?.kind === "gallery") {
      used = true;
      wound = true;
      filmRig(openZone).queue(direction);
    }
  }

  /** The shutter button: zoom into the current photo, or back out to the page. */
  function zoomToggle() {
    if (panel.isOpen && openZone?.kind === "gallery") {
      used = true;
      filmRig(openZone).toggleZoom();
    }
  }

  /** Tell the camera which of its controls the pointer is over, and the table which photo, so they can light up. */
  function lightControl(hit: Hit) {
    if (openZone?.kind !== "gallery") return;
    const rig = filmRig(openZone);
    rig.hint = control(hit);
    rig.hoverIndex = photoUnder(hit);
  }

  /**
   * Keeps the view where the photography page says it should be: framing the whole project looking at the page, or
   * framing one photo's place on the table, which it eases to (so stepping to the next photo is a pan along the table).
   */
  function syncZoom() {
    if (!panel.isOpen || openZone?.kind !== "gallery") return;
    const rig = filmRig(openZone);
    const key = rig.mode === "photo" ? `photo:${rig.index}` : "page";
    if (key === zoomKey) return;
    zoomKey = key;
    if (rig.mode === "photo") {
      const corners = rig.photoCorners?.(rig.index);
      renderer.focusPoints(openZone.id, corners ?? null, 0.95);
    } else renderer.focusPoints(openZone.id, null);
  }

  // Esc zooms back out first; a second one closes the project
  panel.beforeEscape = () => {
    if (openZone?.kind !== "gallery") return false;
    const rig = filmRig(openZone);
    if (rig.mode !== "photo") return false;
    rig.zoomOut();
    return true;
  };

  const canvasMove = oncePerFrame((e: PointerEvent) => {
    if (panel.isOpen) {
      if (openZone?.kind === "gallery") {
        const hit = renderer.pick(e.clientX, e.clientY);
        lightControl(hit);
        const zoomed = filmRig(openZone).mode === "photo";
        canvas.style.cursor = zoomed
          ? "zoom-out"
          : control(hit) || photoUnder(hit) !== null
            ? "pointer"
            : onFilm(hit) || onCamera(hit)
              ? "default"
              : "zoom-out";
      }
      return;
    }
    const hit = renderer.pick(e.clientX, e.clientY);
    hoveredId = hit ? (zoneAt(hit.x, hit.y)?.id ?? null) : null;
    canvas.style.cursor = hoveredId ? "pointer" : "default";
    renderer.hoverCar(hit?.propId === "formula");
  }, signal);
  canvas.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "touch") canvasMove.push(e);
    },
    { signal }
  );
  canvas.addEventListener(
    "pointerleave",
    () => {
      canvasMove.cancel();
      renderer.hoverCar(false);
      if (!panel.isOpen) hoveredId = null;
      else lightControl(null);
    },
    { signal }
  );
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0) return;
      if (panel.isOpen) {
        // other cards sit behind a backdrop that closes on any click; the photography page has none (so the camera and
        // the photos can be clicked) and does the same by hand
        if (openZone?.kind !== "gallery") return;
        const rig = filmRig(openZone);
        if (rig.mode === "photo") {
          if (e.pointerType === "mouse") {
            rig.zoomOut(); // zoomed into a photo, a click anywhere goes back to the page
          } else {
            // touch and pen: a swipe moves on to the next photo, a tap goes back to the page (told apart when the
            // finger lifts)
            swipe = { id: e.pointerId, x: e.clientX, y: e.clientY };
            canvas.setPointerCapture?.(e.pointerId);
          }
          return;
        }
        const hit = renderer.pick(e.clientX, e.clientY);
        const photo = photoUnder(hit);
        const pressed = control(hit);
        if (pressed) {
          if (pressed === "shutter") zoomToggle();
          else wind(pressed === "rewind" ? -1 : 1);
        } else if (photo !== null) {
          used = true;
          rig.zoomIn(photo);
        } else if (!onFilm(hit) && !onCamera(hit)) panel.close(); // (the film between the photos, and the camera's body, do nothing)
        return;
      }
      const hit = renderer.pick(e.clientX, e.clientY);
      if (!hit) return;
      if (hit.propId === "formula" && hit.zoneId && renderer.driveCar(hit.zoneId)) return; // the parked car drives instead
      const zone = world.zones.find((z) => z.id === hit.zoneId) ?? zoneAt(hit.x, hit.y);
      if (zone) open(zone);
    },
    { signal }
  );

  // The toast: a line that says what a button just did.
  const toast = document.createElement("p");
  toast.className = "toast";
  toast.setAttribute("role", "status");
  root.append(toast);
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  function say(text: string) {
    toast.textContent = text;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2800);
  }

  /**
   * Opens a contact link. A mailto: goes nowhere on a computer with no mail app registered, and the page cannot tell, so it
   * also copies the address and says so: the visitor has it either way.
   */
  function followLink(label: string, href: string) {
    const mail = href.startsWith("mailto:");
    openAction({ label, href, external: !mail });
    if (!mail) return;
    const address = decodeURIComponent(href.slice("mailto:".length).split("?")[0]);
    navigator.clipboard?.writeText(address).then(
      () => say(`Copied ${address}`),
      () => say(address)
    ) ?? say(address);
  }

  // A contact button opens its link on the click (not the press, which browsers do not always count as a user's go-ahead
  // for a new tab). A tap on a touch screen is a click too: there is no hover step.
  canvas.addEventListener(
    "click",
    (e) => {
      if (e.button !== 0 || panel.isOpen) return;
      const hit = renderer.pick(e.clientX, e.clientY);
      const zone = hit ? zoneAt(hit.x, hit.y) : null;
      if (zone?.kind !== "link" || !zone.href) return;
      followLink(zone.label, zone.href);
    },
    { signal }
  );

  // A swipe, zoomed into a photo, does what the arrow keys do (the photo is dragged along: swiping left shows the one to
  // the right). A short touch is a tap, which goes back to the page.
  const SWIPE_PX = 40;
  canvas.addEventListener(
    "pointerup",
    (e) => {
      const s = swipe;
      if (!s || e.pointerId !== s.id) return;
      swipe = null;
      if (!panel.isOpen || openZone?.kind !== "gallery") return;
      const rig = filmRig(openZone);
      if (rig.mode !== "photo") return;
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) {
        rig.zoomOut();
        return;
      }
      used = true;
      if (Math.abs(dx) >= Math.abs(dy)) rig.move(dx < 0 ? "right" : "left");
      else rig.move(dy < 0 ? "down" : "up");
    },
    { signal }
  );
  canvas.addEventListener(
    "pointercancel",
    () => {
      swipe = null;
    },
    { signal }
  );

  // keyboard, while the photography page is open. Looking at the page, any arrow key turns it (left and up back, right and
  // down forward). Zoomed in, the arrows move to the photo next to this one in that direction on the table, and turn the
  // page at its edge. Enter zooms in (to the photo last looked at, the first of the page after a turn) or
  // out, unless something else, like the link, has the focus and wants Enter.
  const ARROWS: Record<string, MoveKey> = { ArrowRight: "right", ArrowLeft: "left", ArrowDown: "down", ArrowUp: "up" };
  addEventListener(
    "keydown",
    (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (!panel.isOpen || openZone?.kind !== "gallery") return;
      const arrow = ARROWS[e.key];
      if (arrow) {
        e.preventDefault();
        const rig = filmRig(openZone);
        used = true;
        if (rig.mode === "photo") rig.move(arrow);
        else wind(arrow === "right" || arrow === "down" ? 1 : -1);
      } else if (e.key === "Enter" && (document.activeElement === document.body || document.activeElement === canvas)) {
        e.preventDefault();
        zoomToggle();
      }
    },
    { signal }
  );

  // mouse wheel / trackpad over the scene: scrolling down winds on, up winds back. A trackpad sends a long stream of small
  // events and keeps going after the fingers lift, so one scroll gesture (events with no pause longer than a fifth of a
  // second between them) makes one stroke, however long it lasts. Scroll, pause, scroll to go further.
  let wheelSum = 0;
  let wheelLast = 0;
  let wheelArmed = true;
  canvas.addEventListener(
    "wheel",
    (e) => {
      if (!panel.isOpen || openZone?.kind !== "gallery") return;
      const now = performance.now();
      if (now - wheelLast > 200) {
        wheelSum = 0;
        wheelArmed = true;
      }
      wheelLast = now;
      wheelSum += e.deltaY * (e.deltaMode === 1 ? 16 : 1); // lines to pixels
      if (wheelArmed && Math.abs(wheelSum) >= 30) {
        wheelArmed = false;
        wind(wheelSum > 0 ? 1 : -1);
      }
    },
    { signal, passive: true }
  );

  /** Ease each zone's hover amount toward 1 (hovered / open) or 0 and apply it to the props and the ground. */
  function updateHover(dt: number) {
    for (const zone of world.zones) {
      const target = zone.id === hoveredId ? 1 : 0;
      const cur = lift.get(zone.id)!;
      const next = reduceMotion ? target : cur + (target - cur) * (1 - Math.exp(-dt * 10));
      const settled = Math.abs(target - next) < 0.002 ? target : next;
      if (settled !== cur) {
        lift.set(zone.id, settled);
        renderer.setHover(zone.id, settled);
      }
    }
  }

  function updateLabels() {
    world.zones.forEach((zone, i) => {
      // (a link slab has no name pill, and neither has the name itself: it would only say the name again over the lettering)
      const show = !panel.isOpen && zone.id === hoveredId && zone.kind !== "link" && zone.kind !== "about";
      // a label only needs placing while it is showing or fading out (placing asks the page for the canvas's size,
      // which makes the browser do layout work, and this runs for every project on every frame)
      if (show || labels[i].classList.contains("visible")) {
        const p = renderer.project(zone.scene.labelAt.x, zone.scene.labelHeight, zone.scene.labelAt.y);
        labels[i].style.transform = `translate(calc(${p.x}px - 50%), calc(${p.y}px - 100%))`;
      }
      labels[i].classList.toggle("visible", show);
    });

    if (galleryZone) {
      const rig = filmRig(galleryZone);
      const open = panel.isOpen && openZone === galleryZone;
      // While the page is up (not zoomed into a photo) and nothing has been used yet, the camera offers itself: the lever
      // turns the page by itself and the lever and knob glow in turn (the camera model does that).
      rig.invite = open && rig.mode === "page" && !used;
      rig.used = used;
      // the photo arrows are there while zoomed into a photo; one that cannot go on is dimmed, and nudges when tried
      const zoomed = open && rig.mode === "photo";
      const stuck = rig.stuckCount !== lastStuck;
      lastStuck = rig.stuckCount;
      for (const a of photoArrows) {
        a.el.classList.toggle("visible", zoomed);
        const end = !rig.canStep(a.direction);
        a.el.classList.toggle("end", end);
        a.el.setAttribute("aria-disabled", String(end));
        if (stuck && zoomed && a.direction === rig.dir) {
          a.el.classList.remove("bump");
          void a.el.offsetWidth; // (so the animation can run again)
          a.el.classList.add("bump");
        }
      }
    }
  }

  let time = 0;
  let last = performance.now();
  let raf = 0;
  // Time moves on by at most this much per frame. The camera and the zoom ease toward their targets a fixed fraction of
  // the remaining distance per second, so a frame that arrives late would otherwise cover a big part of what is left in
  // one step (a 100 ms frame is nearly half of it): the zoom out of a project is heavy to draw halfway, and it showed up as
  // smooth, then a jump near the end. Capped like this a slow stretch just plays slower instead.
  const MAX_STEP = 1 / 30;
  const PULSE_EVERY_MS = 30; // (a hair under 1/30 s, so a 60 Hz screen lands on every other frame, not every third)
  let lastPulse = 0;

  // dev only: after a project is closed, what the zoom did frame by frame, to find stalls and jumps (`__game.lastClose()`)
  const gaps: number[] = []; // milliseconds between frames, newest last
  let watch: { t0: number; rows: number[][] } | null = null;
  let lastClose: number[][] = [];
  const WATCH_MS = 3000;

  // ---- the notes on the open photography page, one at a time in the same place above the camera. First "Click to advance /
  // rewind", with an arrow to each of the camera's controls; once the viewer has turned the roll, "Click a photo to look
  // closer", with an arrow to the photos (which pulse softly meanwhile).
  type FilmPart = "lever" | "rewind" | "photos";
  const notes = (["controls", "photos"] as const).map((id) => {
    const el = root.querySelector<HTMLElement>(`[data-film-hint="${id}"]`);
    return {
      id,
      el,
      paper: el?.querySelector<HTMLElement>("[data-film-paper]") ?? null,
      arrows: [...root.querySelectorAll<SVGSVGElement>("[data-film-arrow]")]
        .filter((a) => (a.dataset.filmArrow === "photos") === (id === "photos"))
        .map((a) => ({
          el: a,
          part: a.dataset.filmArrow as FilmPart,
          shaft: a.querySelector<SVGPathElement>("[data-shaft]")!,
          head: a.querySelector<SVGPathElement>("[data-head]")!,
          last: "",
        })),
      size: { w: 0, h: 0 },
      wantedAt: null as number | null, // scene time the note began to be wanted
      shown: false,
      leaveUntil: 0, // scene time the note has finished falling away
    };
  });
  type Note = (typeof notes)[number];
  const FILM_DELAY = 0.6; // seconds after the page opens (the camera is still coming in) before the first note is tossed down
  const PHOTO_DELAY = 0.5; // ...and after the roll is first turned before the second one is (the first has fallen away by then)
  const PHOTO_NOTE_SECONDS = 8; // how long the second note stays up
  const FILM_GAP = 1.6; // how far above the camera's controls the notes sit, in note heights (room for the arrows)
  let looked = false; // a photo has been zoomed into this visit
  let photosAt: number | null = null; // scene time the second note first appeared

  addEventListener("resize", () => notes.forEach((n) => n.shown && measureNote(n)), { signal });

  /** A note's torn edge and size, for the size it has now (they are read each frame, so they are kept here). */
  function measureNote(note: Note) {
    if (!note.el || !note.paper) return;
    note.paper.style.clipPath = tornOutline(note.paper.offsetWidth, note.paper.offsetHeight);
    note.size = { w: note.el.offsetWidth, h: note.el.offsetHeight };
  }

  /**
   * Where the notes go: over the middle of the camera's two controls, a gap above them (below them when there is no room
   * above, on a phone). The lever is taken parked, not where it is: it swings on every stroke, and the notes stay where they are.
   */
  function filmSpot() {
    if (!galleryZone) return null;
    const lever = renderer.partScreen(galleryZone.id, "lever", [0, 0.5, 4], LEVER_REST_YAW);
    const knob = renderer.partScreen(galleryZone.id, "rewind", [0, 1.3, 0]);
    if (!lever || !knob) return null;
    const gap = Math.max(60, notes[0].size.h * FILM_GAP);
    const above = Math.min(lever.y, knob.y) - gap - notes[0].size.h >= 16;
    return { lever, knob, cx: (lever.x + knob.x) / 2, edge: above ? Math.min(lever.y, knob.y) : Math.max(lever.y, knob.y), gap, above };
  }

  /** Where the arrow to the photos ends: the left edge of the page's first photo (and the film round it), or null. */
  function photosTarget(rig: ReturnType<typeof filmRig>) {
    const first = (rig.layout.pages[rig.page] ?? []).find((i) => i >= 0);
    const c = first === undefined ? undefined : rig.photoCorners?.(first);
    return c ? renderer.projectWorld(c[0].clone().add(c[3]).multiplyScalar(0.5)) : null;
  }

  /**
   * Puts a note in its place and draws its arrows: gently bowed pen lines from the note to just short of what they point at,
   * with a head at the end. Read each frame while the note is up, since the camera is still easing in when it appears.
   */
  function placeNote(note: Note, rig: ReturnType<typeof filmRig>) {
    const spot = filmSpot();
    if (!note.el || !spot) return;
    const { w, h } = note.size;
    const x = Math.min(Math.max(16, spot.cx - w / 2), innerWidth - 16 - w);
    const y = spot.above ? spot.edge - spot.gap - h : Math.min(spot.edge + spot.gap, innerHeight - 16 - h);
    note.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    const glows = { lever: rig.glowLever, rewind: rig.glowKnob, photos: rig.glowPhotos };
    // (the note breathes with what it points at)
    note.el.style.setProperty("--pulse", (note.id === "photos" ? glows.photos : Math.max(glows.lever, glows.rewind)).toFixed(3));
    for (const a of note.arrows) {
      const to = a.part === "lever" ? spot.lever : a.part === "rewind" ? spot.knob : photosTarget(rig);
      if (!to) continue;
      let from: { x: number; y: number };
      if (a.part === "photos") {
        // from whichever of the note's edges faces the photos
        const fx = to.x - (x + w / 2);
        const fy = to.y - (y + h / 2);
        from =
          Math.abs(fx) * h > Math.abs(fy) * w
            ? { x: fx > 0 ? x + w + 2 : x - 2, y: y + h / 2 }
            : { x: x + w / 2, y: fy > 0 ? y + h + 2 : y - 2 };
      } else {
        // from the note's edge nearest the controls, a third of the way in from the side its control is on
        from = { x: x + w * (a.part === "lever" ? 0.3 : 0.7), y: spot.above ? y + h + 2 : y - 2 };
      }
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const len = Math.hypot(dx, dy) || 1;
      const end = { x: to.x - (dx / len) * 14, y: to.y - (dy / len) * 14 }; // (stops short, so what it points at stays clear)
      const bow = len * 0.08;
      const nx = -dy / len;
      const ny = dx / len;
      const c1 = { x: from.x + dx * 0.33 + nx * bow, y: from.y + dy * 0.33 + ny * bow };
      const c2 = { x: from.x + dx * 0.66 - nx * bow * 0.6, y: from.y + dy * 0.66 - ny * bow * 0.6 };
      const tx = end.x - c2.x;
      const ty = end.y - c2.y;
      const tl = Math.hypot(tx, ty) || 1;
      const head = (turn: number) => {
        const cos = Math.cos(turn);
        const sin = Math.sin(turn);
        const ux = (tx / tl) * cos - (ty / tl) * sin;
        const uy = (tx / tl) * sin + (ty / tl) * cos;
        return `${(end.x - ux * 11).toFixed(1)} ${(end.y - uy * 11).toFixed(1)}`;
      };
      const f = (n: number) => n.toFixed(1);
      const shaft = `M${f(from.x)} ${f(from.y)} C${f(c1.x)} ${f(c1.y)}, ${f(c2.x)} ${f(c2.y)}, ${f(end.x)} ${f(end.y)}`;
      const tip = `M${head(0.5)} L${f(end.x)} ${f(end.y)} L${head(-0.5)}`;
      const d = shaft + tip;
      if (d !== a.last) {
        a.last = d;
        a.shaft.setAttribute("d", shaft);
        a.head.setAttribute("d", tip);
      }
      a.el.style.setProperty("--glow", glows[a.part].toFixed(3));
    }
  }

  /** Shows a note while it is wanted, tossing it down `delay` seconds after it began to be, and dropping it when it stops. */
  function updateNote(note: Note, wanted: boolean, delay: number, rig: ReturnType<typeof filmRig>) {
    if (!note.el) return;
    const els = [note.el, ...note.arrows.map((a) => a.el)];
    if (wanted) {
      note.wantedAt ??= time;
      if (!note.shown && time - note.wantedAt >= delay) {
        measureNote(note);
        placeNote(note, rig); // (before it shows, so that it is tossed down where it belongs)
        for (const el of els) {
          el.classList.remove("shown", "gone");
          void el.getBoundingClientRect(); // (so that the animations run again)
          el.classList.add("shown");
        }
        note.shown = true;
        if (note.id === "photos") photosAt ??= time;
      }
    } else {
      note.wantedAt = null;
      if (note.shown) {
        note.shown = false;
        note.leaveUntil = time + 0.5;
        for (const el of els) el.classList.add("gone");
      }
    }
    if (note.shown || time < note.leaveUntil) placeNote(note, rig);
  }

  /**
   * The first note is up while the camera's offer stands (the page is open, looking at the page, nothing used yet). The
   * second comes once the roll has been turned, for a few seconds or until a photo is looked into, and while it is up the
   * photos' outlines pulse. Using a photo or the shutter first shows neither: the viewer already knows.
   */
  function updateFilmHints() {
    if (!galleryZone) return;
    const rig = filmRig(galleryZone);
    const open = panel.isOpen && openZone === galleryZone;
    if (open && rig.mode === "photo") looked = true;
    const [controls, photos] = notes;
    updateNote(controls, rig.invite, FILM_DELAY, rig);
    const wantPhotos =
      open && rig.mode === "page" && wound && !looked && (photosAt === null || time - photosAt < PHOTO_NOTE_SECONDS);
    updateNote(photos, wantPhotos, PHOTO_DELAY, rig);
    rig.invitePhotos = photos.shown;
  }

  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const gap = now - last;
    const dt = Math.min(MAX_STEP, gap / 1000);
    last = now;
    time += dt;
    updateHover(dt);
    syncZoom();
    renderer.draw(time);
    // (the note breathes with the glow. Each new value repaints its filtered shadows on the main thread, and a 2.4 s breath
    // is as smooth at 30 steps a second as at 60: so no more often than that)
    if (hint && now - lastPulse >= PULSE_EVERY_MS && !hint.classList.contains("gone")) {
      lastPulse = now;
      hint.style.setProperty("--pulse", renderer.invitePulse.toFixed(3));
    }
    updateLabels();
    updateFilmHints();
    if (import.meta.env.DEV) {
      gaps.push(gap);
      if (gaps.length > 300) gaps.shift();
      if (watch) {
        const v = renderer.debugView();
        // [ms since the close, frame gap ms, view.wpp, view.left, view.top, map scale, dim amount]
        watch.rows.push([now - watch.t0, gap, v.wpp, v.left, v.top, v.mapScale, v.focus]);
        if (now - watch.t0 > WATCH_MS) {
          lastClose = watch.rows;
          watch = null;
        }
      }
    }
  }
  // Behind a loading screen nothing is drawn each frame until it is gone: a render loop of the whole world (shadows, an
  // MSAA target and a post pass) behind an opaque overlay is work the viewer cannot see, and it competes with the overlay
  // for the main thread and the GPU, which shows as the loader's own jitter. The warm-up below draws what is needed once.
  if (!intro) raf = requestAnimationFrame(frame);

  if (import.meta.env.DEV)
    Object.assign(window, {
      __game: {
        world,
        renderer,
        panel,
        open: (id: string) => {
          const z = world.zones.find((zz) => zz.id === id);
          if (z) open(z);
        },
        setHover: (id: string | null) => (hoveredId = id),
        /** What the last scene draw cost (shadow pass included): draw calls and triangles, and what the GPU is holding. */
        info: () => renderer.stats(),
        /** The last ~300 gaps between frames (ms), and the worst few. */
        frames: () => ({ gaps: [...gaps], worst: [...gaps].sort((a, b) => b - a).slice(0, 6).map((g) => Math.round(g)) }),
        /**
         * What the 3 seconds after the last project close looked like, frame by frame. Close a project, wait a few
         * seconds, then run this. `lastClose()` is a summary; `lastClose(true)` also has every frame.
         */
        lastClose: (rows = false) => {
          // the recording that is still running (a close less than 3 seconds ago), else the last finished one
          const r = watch && watch.rows.length > 1 ? watch.rows : lastClose;
          if (r.length < 2) return `no close recorded in scene #${sceneId} yet (close a project in this scene first)`;
          const biggest = (col: number, relative: boolean) =>
            r
              .slice(1)
              .map((row, j) => {
                const d = Math.abs(row[col] - r[j][col]);
                return { atMs: Math.round(row[0]), step: +(relative ? d / (Math.abs(r[j][col]) || 1) : d).toFixed(4) };
              })
              .sort((a, b) => b.step - a.step)
              .slice(0, 4);
          return {
            scene: sceneId,
            frames: r.length,
            spanMs: Math.round(r[r.length - 1][0]),
            longestFrameMs: Math.round(Math.max(...r.map((x) => x[1]))),
            // biggest single-frame change in each number that drives the zoom, with when it happened (ms after the close)
            wppStepRelative: biggest(2, true),
            leftStep: biggest(3, false),
            topStep: biggest(4, false),
            mapScaleStep: biggest(5, false),
            dimStep: biggest(6, false),
            ...(rows ? { rows: r.map((x) => x.map((n) => +n.toFixed(3))) } : {}),
          };
        },
        // advance time and redraw without waiting for animation frames
        tick(seconds: number) {
          const steps = Math.max(1, Math.round(seconds * 60));
          for (let i = 0; i < steps; i++) {
            time += 1 / 60;
            updateHover(1 / 60);
            renderer.draw(time);
          }
          updateLabels();
              },
      },
    });

  // the full-size photos take the place of the previews, from here on
  const sharpen = () => {
    if (galleryZone) filmRig(galleryZone).sharpen?.((texture) => renderer.upload(texture));
  };

  if (!intro) {
    sharpen();
    if (!linked) invite();
  } else {
    // The loader is up and the scene is built behind it. What it waits for: the previews of the first two pages' photos on
    // the GPU (the table makes those lazily otherwise: on first hover), and the shaders compiled, so that
    // what it reveals is finished and the first thing the viewer does is not a stall.
    const rig = galleryZone ? filmRig(galleryZone) : null;
    const prepare = async () => {
      intro.stage("scene", 1);
      await nextPaint(); // (so the loading screen has shown where it is before anything that blocks)
      await rig?.warmUp?.(
        (texture) => renderer.upload(texture),
        (done, total) => intro.stage("gpu", 0.7 * (done / total))
      );
      intro.stage("gpu", 0.7);
      await renderer.warm();
      intro.stage("gpu", 1);
      await nextPaint();
    };
    void (async () => {
      try {
        await Promise.race([prepare(), intro.timeout]);
      } catch (error) {
        console.error(error); // show the scene anyway: it works, it is just not fully warmed
      }
      if (signal.aborted) return;
      // the world is on as soon as it starts to show through the loader: its render loop starts (its clock from now, not
      // from when it was built), and the full-size photos start to come in
      let begun = false;
      const begin = () => {
        if (begun || signal.aborted) return;
        begun = true;
        last = performance.now();
        raf = requestAnimationFrame(frame);
        sharpen();
        if (linked) open(linked, true);
        else invite();
      };
      await intro.finish(begin);
      begin(); // (if the loader went without saying)
    })();
  }

  return () => {
    if (import.meta.env.DEV) console.info(`[game] scene #${sceneId} stopped`);
    cancelAnimationFrame(raf);
    clearTimeout(toastTimer);
    toast.remove();
    intro?.cancel();
    for (const zone of world.zones) {
      if (zone.kind !== "gallery") continue;
      const rig = filmRig(zone);
      rig.onFrame = undefined;
      rig.dispose?.();
    }
    panel.destroy();
    setCardOpen(false);
    abort.abort();
    renderer.dispose();
    labels.forEach((el) => el.remove());
    root.classList.remove("ready");
  };
}
