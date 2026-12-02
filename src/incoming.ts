import { logPixels, MAX_LOGS, SLOTS } from "./hearth.ts";
import { sprite } from "./xpm.ts";

export const STEPS = 6;
const TRAVEL = 36;
const LIFT = 3;

export function incomingLog(slot: number, step: number) {
  const log = SLOTS[Math.min(slot, MAX_LOGS - 1)];
  const away = 1 - step / STEPS;
  const side = slot % 2 === 1 ? -1 : 1;
  const dx = Math.round(side * away * TRAVEL) + (slot >= MAX_LOGS ? 4 : 0);
  const dy = -Math.round(away * LIFT) - (slot >= MAX_LOGS ? 2 : 0);
  return sprite(logPixels(log, Math.min(slot, MAX_LOGS - 1)).map((p) => ({ x: p.x + dx, y: p.y + dy, color: p.color })));
}
