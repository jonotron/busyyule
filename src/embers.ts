import { burnReach, isSeam, logPixels, seamColor, type Log } from "./hearth.ts";
import { sprite } from "./xpm.ts";

const STAGES = 4;
const CHAR_BY_STAGE = [0, 0.3, 0.55, 0.8];
const GLOW_BY_LEVEL = [0.45, 0.6, 0.75, 0.9];

export function charForAge(age: number, logLength: number) {
  return CHAR_BY_STAGE[Math.max(0, Math.min(STAGES - 1, Math.floor((age / logLength) * STAGES)))];
}

export function embers(log: Log, seed: number, char: number, level: number, pile?: Log[]) {
  if (char <= 0) return null;
  const reach = pile ? burnReach(pile) : null;
  return sprite(
    logPixels(log, seed)
      .filter((p) => (!reach || reach[p.x] > 0.25) && isSeam(log, seed, p, char))
      .map((p) => ({ x: p.x, y: p.y, color: seamColor(p.color, GLOW_BY_LEVEL[level], char) })),
  );
}
