import type { ExitKind, Lever, Portal, RB, Side } from "../game/build";

/** Портал: сторона стены, положение вдоль неё, вид, высота пола проёма. */
export const P = (side: Side, off = 0, kind: ExitKind = "door", y = 0): Portal => ({ side, off, kind, y });

/** Трубы под потолком вдоль стен — лёгкий декор без коллизий. */
export function ceilPipes(R: RB, inset = 0.7) {
  const y = R.h - 0.45;
  R.pipe(R.x0 + inset, R.z0 + 0.6, R.x0 + inset, R.z1 - 0.6, y, 0.1);
  R.pipe(R.x1 - inset, R.z0 + 0.6, R.x1 - inset, R.z1 - 0.6, y - 0.05, 0.07);
}

/** Колонны вдоль стен (с коллизией, не мешают центру комнаты). */
export function columns(R: RB, pts: [number, number][], r = 0.3) {
  for (const [x, z] of pts) R.pillar(x, z, r);
}

/** Стопка декоративных ящиков у стены (статичная, с коллизией). */
export function crateStack(R: RB, x: number, z: number, n = 2) {
  for (let i = 0; i < n; i++) R.solid(R.mats.wood, x - 0.5, i * 1.0, z - 0.5, x + 0.5, (i + 1) * 1.0, z + 0.5, 1);
  R.deco(R.mats.accent, x - 0.51, 0.45, z - 0.51, x + 0.51, 0.55, z + 0.51, 1);
}

/** Рычаги, которые нужно включить строго в заданном порядке; ошибка сбрасывает все. */
export function sequence(R: RB, levers: Lever[], order: number[]): () => boolean {
  let progress = 0;
  let done = false;
  const prev = levers.map(() => false);
  R.room.mechs.push({
    update: () => {
      levers.forEach((lv, i) => {
        if (lv.on && !prev[i] && !done) {
          if (order[progress] === i) {
            progress++;
            if (progress >= order.length) done = true;
          } else {
            progress = 0;
            levers.forEach((l) => {
              l.on = false;
            });
            R.g.sfx("deny");
          }
        }
        prev[i] = lv.on;
      });
      if (progress === 0 && !done) levers.forEach((l, i) => (prev[i] = l.on));
    },
    reset: () => {
      progress = 0;
      done = false;
      prev.fill(false);
    },
  });
  return () => done;
}
