/** The numbers behind the two small worked examples. Both are made up, and the page says so. */

// --- several observations, one estimate -------------------------------------------------------------------------------
const TRUE_RATE = 0.72; // how often an observation says yes when the answer is yes
const FALSE_RATE = 0.34; // and when it is no
/** What each look says. The third one disagrees, as real ones do. */
export const LOOKS = [true, true, false, true, true, true];

/** The estimate before any look, then after each of the first `count`. */
export function beliefs(count: number): number[] {
  const out = [0.5];
  for (const yes of LOOKS.slice(0, count)) {
    const p = out[out.length - 1];
    const ifTrue = yes ? TRUE_RATE : 1 - TRUE_RATE;
    const ifFalse = yes ? FALSE_RATE : 1 - FALSE_RATE;
    out.push((p * ifTrue) / (p * ifTrue + (1 - p) * ifFalse));
  }
  return out;
}

export const PLOT = { left: 12, right: 468, top: 16, bottom: 224 };
export const plotPoint = (p: number, i: number) => ({
  x: PLOT.left + (i / LOOKS.length) * (PLOT.right - PLOT.left),
  y: PLOT.bottom - p * (PLOT.bottom - PLOT.top),
});

// --- one threshold, noisy marks ---------------------------------------------------------------------------------------
export const COLS = 21;
export const ROWS = 13;
export interface Mark {
  col: number;
  row: number;
  value: number; // 0..1, how strong the mark is
  real: boolean; // part of the target
}

export const marks: Mark[] = (() => {
  let seed = 68;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const out: Mark[] = [];
  for (let row = 0; row < ROWS; row++)
    for (let col = 0; col < COLS; col++) {
      const x = col - (COLS - 1) / 2;
      const y = row - (ROWS - 1) / 2;
      const r = Math.hypot(x, y);
      const real = Math.abs(r - 4.6) < 0.55 || r < 1.1;
      out.push({ col, row, real, value: real ? 0.58 + random() * 0.4 : random() ** 1.4 * 0.52 });
    }
  return out;
})();

export function score(threshold: number) {
  let extra = 0;
  let missed = 0;
  for (const m of marks) {
    const kept = m.value >= threshold;
    if (kept && !m.real) extra++;
    if (!kept && m.real) missed++;
  }
  return { extra, missed };
}

export const markClass = (m: Mark, threshold: number) => (m.value < threshold ? (m.real ? "lost" : "gone") : m.real ? "kept" : "extra");

export function verdict(threshold: number): string {
  const { extra, missed } = score(threshold);
  if (!extra && !missed) return "Clean: only the target is left.";
  if (extra) return `Too low: ${extra} false ${extra === 1 ? "mark" : "marks"} still showing.`;
  return `Too high: ${missed} ${missed === 1 ? "piece" : "pieces"} of the target lost.`;
}
