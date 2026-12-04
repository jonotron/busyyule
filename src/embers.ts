import { isSeam, logPixels, pileLogs, SLOTS, seamColor, stackedColumns } from "./hearth.ts";
import { sprite } from "./xpm.ts";

export const STAGES = 4;

const CHAR_BY_STAGE = [0, 0.3, 0.55, 0.8];
const GLOW_BY_LEVEL = [0.45, 0.6, 0.75, 0.9];

export function stageFor(age: number, logLength: number) {
  return Math.max(0, Math.min(STAGES - 1, Math.floor((age / logLength) * STAGES)));
}

export function embers(slot: number, stage: number, level: number, logs: number, size: number) {
  const log = SLOTS[slot];
  const char = CHAR_BY_STAGE[stage];
  const stacked = stackedColumns(pileLogs(logs, size));
  return sprite(
    logPixels(log, slot)
      .filter((p) => stacked[p.x] >= 2 && isSeam(log, slot, p, char))
      .map((p) => ({ x: p.x, y: p.y, color: seamColor(p.color, GLOW_BY_LEVEL[level], char) })),
  );
}
