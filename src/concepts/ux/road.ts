import { CAR_BODY, CAR_SEAT, CAR_WHEELS, COLOURS } from "./car";
import { drift, roadPath, whereabouts } from "./lane";
import type { Leg } from "./lane";

const NS = "http://www.w3.org/2000/svg";

/** The road that runs down the page beside the sections, with the reader's car on it and the ghost that loses its place between cones. */
export function startRoad(page: HTMLElement) {
  const svg = page.querySelector<SVGSVGElement>("[data-road]")!;
  const lanes = [...page.querySelectorAll<HTMLElement>("[data-lane]")];
  const bay = page.querySelector<HTMLElement>("[data-bay]")!;
  const where = document.querySelector<HTMLElement>("[data-where]")!;
  const still = matchMedia("(prefers-reduced-motion: reduce)");

  let legs: Leg[] = [];
  let fixes: number[] = [];
  let samples: { x: number; y: number; a: number }[] = []; // the road's middle, every few px along it
  let wide = true;
  let size = 1;
  let startY = 0;
  let endY = 0;
  let car: SVGGElement;
  let ghost: SVGGElement;
  let blob: SVGEllipseElement;
  let lost = 0; // the ghost's drift as drawn, easing toward what `drift` says
  let frame = 0;

  const cone = (x: number, y: number, r: number, colour: string) =>
    `<g transform="translate(${x} ${y}) scale(${r})"><rect x="-1.25" y="-1.25" width="2.5" height="2.5" rx=".2" fill="${COLOURS.ink}"/><circle r="1" fill="${colour}"/><circle r=".62" fill="#fff"/><circle r=".36" fill="${colour}"/></g>`;

  function layout() {
    const box = page.getBoundingClientRect();
    const place = (el: Element) => {
      const b = el.getBoundingClientRect();
      return { x: Math.round(b.left - box.left + b.width / 2), top: Math.round(b.top - box.top), bottom: Math.round(b.bottom - box.top), width: b.width };
    };
    const rows = lanes.map(place);
    wide = rows[0].width > 100;
    const road = wide ? 120 : 26;
    size = wide ? 34 : 13; // px for each unit of the car's outline
    legs = rows.map(({ x, top, bottom }) => ({ x, top, bottom }));
    startY = place(page.querySelector("[data-start]")!).bottom - 2;
    const park = place(bay);
    endY = Math.round((park.top + park.bottom) / 2);
    fixes = [...legs.map((l) => l.top + Math.min(wide ? 150 : 90, (l.bottom - l.top) / 2)), endY];
    const d = roadPath(legs, { x: legs[0].x, y: startY }, { x: park.x, y: endY });

    let out = `<path d="${d}" fill="none" stroke="${COLOURS.asphalt}" stroke-width="${road}"/>`;
    if (wide)
      out += `<path d="${d}" fill="none" stroke="#fff" stroke-width="${road - 14}"/><path d="${d}" fill="none" stroke="${COLOURS.asphalt}" stroke-width="${road - 22}"/>`;
    out += `<path d="${d}" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="${wide ? 4 : 2}" stroke-dasharray="${wide ? "26 34" : "9 12"}"/>`;
    // the bay it ends in
    const [bw, bh] = wide ? [70, 110] : [18, 34];
    out += `<path d="M${park.x - bw} ${endY - bh / 2} V${endY + bh} H${park.x + bw} V${endY - bh / 2}" fill="none" stroke="#fff" stroke-width="${wide ? 6 : 2}"/>`;
    legs.forEach((leg, i) => {
      for (const k of [-1, 0, 1]) {
        const y = fixes[i] + k * (wide ? 78 : 40);
        // blue on the left of the way it is driving and yellow on the right, as on a driverless course; it drives down the page
        out += cone(leg.x + road / 2 + (wide ? 20 : 6), y, wide ? 11 : 4.5, COLOURS.blue) + cone(leg.x - road / 2 - (wide ? 20 : 6), y, wide ? 11 : 4.5, COLOURS.yellow);
      }
      const sign = lanes[i].dataset.sign;
      const y = fixes[i] + 270;
      if (wide && sign && y + 90 < leg.bottom) {
        out += `<rect x="${leg.x - 6}" y="${y - 62}" width="12" height="150" fill="${COLOURS.asphalt}"/><text transform="translate(${leg.x} ${y}) scale(1 2.6)" text-anchor="middle" fill="#fff" font-weight="900" font-size="23">${sign}</text><path d="M${leg.x} ${y + 76} l-14 -26 h9 v-28 h10 v28 h9 Z" fill="#fff"/>`;
      }
    });
    svg.setAttribute("viewBox", `0 0 ${Math.round(box.width)} ${Math.round(box.height)}`);
    svg.innerHTML = out;

    const path = document.createElementNS(NS, "path");
    path.setAttribute("d", d);
    const length = path.getTotalLength();
    const count = Math.max(2, Math.ceil(length / 14));
    const points = Array.from({ length: count + 1 }, (_, i) => path.getPointAtLength((length * i) / count));
    samples = points.map((p, i) => {
      const [from, to] = [points[Math.max(0, i - 1)], points[Math.min(count, i + 1)]];
      return { x: p.x, y: p.y, a: Math.atan2(to.y - from.y, to.x - from.x) };
    });

    svg.insertAdjacentHTML(
      "beforeend",
      `<ellipse data-blob fill="${COLOURS.ghost}" fill-opacity=".2" stroke="${COLOURS.ghost}" stroke-width="2"/>
       <g data-car><path d="${CAR_WHEELS}" fill="${COLOURS.ink}"/><path d="${CAR_BODY}" fill="#fff"/><path d="${CAR_SEAT}" fill="${COLOURS.ink}"/></g>
       <g data-ghost><path d="${CAR_WHEELS} ${CAR_BODY}" fill="${COLOURS.ghost}" fill-opacity=".4" stroke="${COLOURS.ghost}" stroke-width=".07"/></g>`
    );
    car = svg.querySelector("[data-car]")!;
    ghost = svg.querySelector("[data-ghost]")!;
    blob = svg.querySelector("[data-blob]")!;
    place_();
  }

  /** The point of the road at `y` down the page. The road never goes back up, so the samples are in order. */
  function at(y: number) {
    let lo = 0;
    let hi = samples.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (samples[mid].y <= y) lo = mid;
      else hi = mid;
    }
    const [p, q] = [samples[lo], samples[hi]];
    const t = Math.min(1, Math.max(0, (y - p.y) / Math.max(0.001, q.y - p.y)));
    return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, a: p.a + Math.atan2(Math.sin(q.a - p.a), Math.cos(q.a - p.a)) * t };
  }

  function place_() {
    frame = 0;
    if (!samples.length) return;
    const reading = innerHeight * 0.45 - page.getBoundingClientRect().top;
    let y = Math.min(endY, Math.max(startY + size * 1.6, reading));
    const here = whereabouts(reading, legs);
const name = here.index < 0 ? "the start" : reading >= endY - 40 ? "the end" : lanes[here.index].dataset.lane;
    const sure = here.index < 0 || reading >= endY - 40 || !here.roughly;
    where.textContent = `${sure ? (wide ? "You are here" : "At") : wide ? "Here, roughly" : "Near"}: ${name}`; // (a phone has room for a word)
    // asked for less motion: the car waits at the section's cones, and nothing drifts
    if (still.matches) y = here.index < 0 ? y : reading >= endY - 40 ? endY : fixes[here.index];
    const want = still.matches ? 0 : drift(y, fixes);
    lost += (want - lost) * 0.16;
    if (Math.abs(want - lost) < 0.004) lost = want;

    const p = at(y);
    const side = Math.max(0, here.index) % 2 ? -1 : 1;
    const back = at(Math.max(startY, y - lost * (wide ? 130 : 60)));
    const off = lost * side * (wide ? 74 : 12);
    const gx = back.x - Math.sin(back.a) * off;
    const gy = back.y + Math.cos(back.a) * off;
    const put = (el: SVGGElement, x: number, y_: number, a: number) => el.setAttribute("transform", `translate(${x.toFixed(1)} ${y_.toFixed(1)}) rotate(${((a * 180) / Math.PI).toFixed(1)}) scale(${size})`);
    put(car, p.x, p.y, p.a);
    put(ghost, gx, gy, back.a + lost * side * 0.5);
    ghost.style.opacity = String(Math.min(1, lost * 8));
    blob.style.opacity = ghost.style.opacity;
    blob.setAttribute("transform", `translate(${gx.toFixed(1)} ${gy.toFixed(1)}) rotate(${((back.a * 180) / Math.PI).toFixed(1)})`);
    blob.setAttribute("rx", (size * 1.2 + lost * (wide ? 130 : 60)).toFixed(1));
    blob.setAttribute("ry", (size * 0.8 + lost * (wide ? 80 : 12)).toFixed(1));
    if (lost !== want) wake();
  }
  function wake() {
    if (!frame) frame = requestAnimationFrame(place_);
  }

  addEventListener("scroll", wake, { passive: true });
  addEventListener("resize", wake);
  new ResizeObserver(layout).observe(page); // a story opening, a font or a picture arriving: the road is laid again
}
