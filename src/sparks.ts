import type { Rgb } from "./hearth.ts";
import { sprite, type Sprite } from "./xpm.ts";

export const SPARK_FRAMES = 9;
export const SPARK_MS = 80;

const COLORS: Rgb[] = [
  [255, 255, 255],
  [255, 255, 220],
  [255, 240, 150],
  [255, 180, 40],
  [220, 90, 0],
];
const FLASH: Rgb = [255, 255, 255];
const TRAIL: Rgb = [200, 60, 0];

export function sparkBurst(
  x: number,
  y: number,
  random: () => number,
): (Sprite | null)[] {
  const count = 8 + Math.floor(random() * 5);
  const sparks = Array.from({ length: count }, () => ({
    vx: (random() < 0.5 ? -1 : 1) * (0.6 + random() * 2.4),
    vy: -(1.8 + random() * 1.6),
    life: 5 + Math.floor(random() * (SPARK_FRAMES - 4)),
  }));
  const at = (s: (typeof sparks)[number], f: number) => ({
    x: Math.round(x + s.vx * f),
    y: Math.round(y + s.vy * f + 0.16 * f * f),
  });
  const flash = [
    [0, 0],
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ].map(([dx, dy]) => ({ x: x + dx, y: y + dy, color: FLASH }));
  return Array.from({ length: SPARK_FRAMES }, (_, f) =>
    sprite([
      ...(f === 0 ? flash : []),
      ...sparks
        .filter((s) => f < s.life)
        .flatMap((s) => {
          const head = {
            ...at(s, f),
            color:
              COLORS[
                Math.min(
                  COLORS.length - 1,
                  Math.floor((f / s.life) * COLORS.length),
                )
              ],
          };
          const tail = at(s, f - 0.6);
          return f > 0 &&
            f < s.life - 2 &&
            (tail.x !== head.x || tail.y !== head.y)
            ? [{ ...tail, color: TRAIL }, head]
            : [head];
        }),
    ]),
  );
}
