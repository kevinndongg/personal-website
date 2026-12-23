/** The sign fix: a pencil stroke is drawn, then the pinned sheet swings to its new angle like something hanging loose. No DOM in here. */
export const WRONG = 6.8; // degrees: the car's heading RMSE before the fix
export const RIGHT = 1.2; // and after it
const STROKE = 0.42; // seconds the pencil takes
const OMEGA = 7.2; // rad/s
const DAMPING = 0.34;

export interface Fix {
  fixed: boolean;
  pencil: number; // 0 = minus, 1 = plus
  angle: number;
  speed: number;
}

export const startFix = (): Fix => ({ fixed: false, pencil: 0, angle: WRONG, speed: 0 });

export const targetOf = (s: Fix) => (s.fixed ? RIGHT : WRONG);

export function isSettled(s: Fix): boolean {
  return s.pencil === (s.fixed ? 1 : 0) && s.angle === targetOf(s) && s.speed === 0;
}

export function jump(s: Fix): Fix {
  return { ...s, pencil: s.fixed ? 1 : 0, angle: targetOf(s), speed: 0 };
}

export function stepFix(s: Fix, seconds: number): Fix {
  let { pencil, angle, speed } = s;
  let left = Math.min(Math.max(seconds, 0), 0.1); // (a tab that was asleep does not leap)
  const end = s.fixed ? 1 : 0;
  if (pencil !== end) {
    const need = Math.abs(end - pencil) * STROKE;
    const used = Math.min(need, left);
    pencil = used === need ? end : pencil + (Math.sign(end - pencil) * used) / STROKE;
    left -= used;
    if (pencil !== end) return { ...s, pencil };
  }
  const target = targetOf(s);
  while (left > 0) {
    const dt = Math.min(left, 1 / 240);
    speed += (-OMEGA * OMEGA * (angle - target) - 2 * DAMPING * OMEGA * speed) * dt;
    angle += speed * dt;
    left -= dt;
  }
  if (Math.abs(angle - target) < 0.02 && Math.abs(speed) < 0.12) {
    angle = target;
    speed = 0;
  }
  return { ...s, pencil, angle, speed };
}
