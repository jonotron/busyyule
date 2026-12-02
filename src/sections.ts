import type { Stack } from "./hearth.ts";

export const LEVELS = 4;

export function fireSection(stack: Stack, size: number, level: number) {
  return `fire-${stack}-${size}-${level}`;
}

export function settleSection(from: Stack) {
  return `settle-${from}`;
}
