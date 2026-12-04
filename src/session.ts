import { LOG_SIZES, MAX_LOGS } from "./hearth.ts";
import { LEVELS } from "./sections.ts";

export interface Pile {
  logs: number;
  size: number;
}

export const POKE = 0.14;
export const CATCH_HEAT = 0.3;
export const COOLING_PER_LOG = 0.9;

export function fuelLeft(remaining: number, logLength: number) {
  return remaining / logLength;
}

export function pileFor(fuel: number): Pile {
  const logs = Math.max(1, Math.min(MAX_LOGS, Math.ceil(fuel)));
  const burning = fuel - (logs - 1);
  const size = Math.max(1, Math.min(LOG_SIZES, Math.ceil(burning * LOG_SIZES)));
  return { logs, size };
}

export function canAddLog(fuel: number) {
  return fuel > 0 && fuel <= MAX_LOGS - 1;
}

export function levelFor(heat: number) {
  return Math.max(0, Math.min(LEVELS - 1, Math.floor(heat * LEVELS)));
}

export function cool(heat: number, elapsed: number, logLength: number) {
  return Math.max(0, heat - (COOLING_PER_LOG * elapsed) / logLength);
}
