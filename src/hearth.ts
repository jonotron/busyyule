export type Rgb = readonly [number, number, number];

export const WIDTH = 72;
export const HEIGHT = 16;
export const MAX_LOGS = 3;
export const LOG_SIZES = 3;
export const FLAME_FLOOR = 12;

export interface Log {
  x0: number;
  x1: number;
  yLeft: number;
  yRight: number;
  thickness: number;
  cap: "left" | "right";
}

export const SLOTS: Log[] = [
  { x0: 12, x1: 60, yLeft: 12, yRight: 12, thickness: 3, cap: "right" },
  { x0: 8, x1: 41, yLeft: 9, yRight: 2, thickness: 3, cap: "left" },
  { x0: 31, x1: 64, yLeft: 2, yRight: 9, thickness: 3, cap: "right" },
];

export const BARK_TOP: Rgb = [116, 76, 42];
export const BARK_MID: Rgb = [80, 50, 26];
export const BARK_LOW: Rgb = [48, 30, 15];
export const BARK_KNOT: Rgb = [38, 23, 11];
export const RING_RIM: Rgb = [140, 98, 58];
export const RING_CORE: Rgb = [218, 176, 116];

export type Stack = "1" | "2l" | "2r" | "3";

export const STACKS: Stack[] = ["1", "2l", "2r", "3"];

const LEANING: Record<Stack, number[]> = { "1": [], "2l": [1], "2r": [2], "3": [1, 2] };
const SETTLED: Record<Stack, Stack> = { "1": "1", "2l": "1", "2r": "1", "3": "2r" };
const ADDED: Record<Stack, Stack> = { "1": "2l", "2l": "3", "2r": "3", "3": "3" };

export function logCount(stack: Stack) {
  return LEANING[stack].length + 1;
}

export function leaning(stack: Stack) {
  return LEANING[stack];
}

export function settled(stack: Stack) {
  return SETTLED[stack];
}

export function added(stack: Stack) {
  return ADDED[stack];
}

export function fallingSlot(stack: Stack) {
  return LEANING[stack][0];
}

export function freeSlot(stack: Stack) {
  return [1, 2].find((slot) => !LEANING[stack].includes(slot)) ?? 2;
}

export function stackLogs(stack: Stack, size: number): Log[] {
  return [burningLog(size), ...LEANING[stack].map((slot) => SLOTS[slot])];
}

export function burningLog(size: number): Log {
  const full = SLOTS[0];
  if (size >= 3) return full;
  if (size === 2) return { ...full, x0: full.x0 + 5, x1: full.x1 - 4 };
  return { ...full, x0: full.x0 + 11, x1: full.x1 - 10, yLeft: 13, yRight: 13, thickness: 2 };
}

export function logTop(log: Log, x: number) {
  const span = log.x1 - log.x0;
  return log.yLeft + Math.round(((x - log.x0) * (log.yRight - log.yLeft)) / (span || 1));
}

export function noise2(x: number, y: number, seed: number) {
  let h = (x * 374761393 + y * 668265263 + seed * 982451653) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

export interface LogPixel {
  x: number;
  y: number;
  color: Rgb;
  row: number;
  end: boolean;
}

export function logPixels(log: Log, seed: number): LogPixel[] {
  const pixels: LogPixel[] = [];
  for (let x = log.x0; x <= log.x1; x++) {
    const top = logTop(log, x);
    const end = log.cap === "right" ? x === log.x1 : x === log.x0;
    const far = log.cap === "right" ? x === log.x0 : x === log.x1;
    for (let row = 0; row < log.thickness; row++) {
      const middle = log.thickness === 3 ? row === 1 : row === 0;
      let color: Rgb;
      if (end) color = middle ? RING_CORE : RING_RIM;
      else if (far && !middle) continue;
      else if (row === 0) color = BARK_TOP;
      else if (row === log.thickness - 1) color = BARK_LOW;
      else color = BARK_MID;
      if (!end && noise2(x, row, seed) < 0.14) color = BARK_KNOT;
      pixels.push({ x, y: top + row, color, row, end });
    }
  }
  return pixels;
}
