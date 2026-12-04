import type { Stack } from "./hearth.ts";

export const LEVELS = 4;

export function fireSection(stack: Stack, size: number, level: number) {
  return `fire-${stack}-${size}-${level}`;
}

export function catchSection(stack: Stack, slot: number, size: number) {
  return `catch-${stack}-${slot}-${size}`;
}

export function settleSection(stack: Stack, slot: number, level: number) {
  return `settle-${stack}-${slot}-${level}`;
}
