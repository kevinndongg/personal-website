/** Film beside a photo, on either side of it, as a share of the photos' height (`--side` in PhotoViewer.astro). */
export const FILM_SIDE = 0.03;

/** How many frames are laid out either side of the one in the middle: enough that the film never ends in view, even while it is wound
 * several photos on at once. */
const EITHER_SIDE = 5;

/**
 * Lays the photos (given by their width over height) out as one roll of film with photo `at` in the middle, the last joined to the
 * first. Returns where the middle of each frame goes, from the middle of the window, in heights of a photo; null for the frames
 * too far away to be seen.
 */
export function layFilm(shapes: number[], at: number): (number | null)[] {
  const n = shapes.length;
  const width = (i: number) => shapes[i] + 2 * FILM_SIDE;
  const places: (number | null)[] = shapes.map(() => null);
  if (!n) return places;
  places[at] = 0;
  for (const direction of [1, -1]) {
    let x = 0;
    for (let k = 1; k <= EITHER_SIDE; k++) {
      const [last, i] = [(at + direction * (k - 1) + n * k) % n, (at + direction * k + n * k) % n];
      x += (direction * (width(last) + width(i))) / 2;
      if (places[i] !== null) break; // (a short roll: every photo has its place)
      places[i] = x;
    }
  }
  return places;
}
