import type { Rgb } from "./hearth.ts";
import { sprite } from "./xpm.ts";

export const ENTER_STEPS = 3;

const ROD: Rgb = [92, 96, 104];
const SHINE: Rgb = [150, 156, 166];
const TIP: Rgb = [70, 72, 78];
const HANDLE: Rgb = [110, 62, 30];

export const TIP_Y = 13;
const SPOT_MIN = 24;
const SPOT_MAX = 46;
const SPOT_GAP = 5;
const SLOPE = 0.42;

export type PokerPose = { out: number } | { jab: boolean };

export function nextSpot(previous: number, random: () => number) {
  for (;;) {
    const spot = SPOT_MIN + Math.floor(random() * (SPOT_MAX - SPOT_MIN + 1));
    if (Math.abs(spot - previous) >= SPOT_GAP) return spot;
  }
}

export function poker(pose: PokerPose, tipX: number) {
  const back = "out" in pose ? pose.out * 14 : pose.jab ? 0 : 4;
  const tx = tipX + Math.round(back);
  const ty = TIP_Y - Math.round(back * SLOPE);
  const points: { x: number; y: number; color: Rgb }[] = [];
  for (let i = 0; i < 48; i++) {
    const x = tx + i;
    const y = ty - Math.round(i * SLOPE);
    points.push({ x, y, color: i > 30 ? HANDLE : i % 5 === 2 ? SHINE : ROD });
  }
  points.push(
    { x: tx - 1, y: ty, color: TIP },
    { x: tx - 1, y: ty - 1, color: TIP },
    { x: tx - 1, y: ty - 2, color: ROD },
  );
  return sprite(points);
}
