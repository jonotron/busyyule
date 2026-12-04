export type Rgb = readonly [number, number, number];

export const WIDTH = 72;
export const HEIGHT = 16;
export const MAX_LOGS = 4;
export const LOG_SIZES = 4;
export const COAL_ROW = 14;

export interface Log {
  x0: number;
  x1: number;
  yLeft: number;
  yRight: number;
  thickness: number;
  cap: "left" | "right";
  depth: number;
}

export const SLOTS: Log[] = [
  { x0: 16, x1: 52, yLeft: 10, yRight: 10, thickness: 4, cap: "right", depth: 2 },
  { x0: 8, x1: 38, yLeft: 10, yRight: 6, thickness: 3, cap: "left", depth: 0 },
  { x0: 33, x1: 63, yLeft: 6, yRight: 10, thickness: 3, cap: "right", depth: 1 },
  { x0: 22, x1: 47, yLeft: 6, yRight: 5, thickness: 3, cap: "left", depth: 3 },
];

const BARK: Rgb[] = [
  [146, 100, 58],
  [108, 70, 38],
  [78, 49, 25],
  [46, 28, 14],
  [30, 18, 9],
];
const RING_RIM: Rgb = [146, 102, 60];
const RING_CORE: Rgb = [222, 182, 122];

export const CHAR_BY_SIZE = [1, 0.9, 0.65, 0.4, 0.12];
export const SETTLE_FRAMES = 10;

export type Stack = "1" | "2l" | "2r" | "3" | "4";
export const STACKS: Stack[] = ["1", "2l", "2r", "3", "4"];
export const START_STACK: Stack = "2l";

const UPPER: Record<Stack, number[]> = { "1": [], "2l": [1], "2r": [2], "3": [1, 2], "4": [1, 2, 3] };
const ADDED: Record<Stack, { stack: Stack; slot: number } | null> = {
  "1": { stack: "2l", slot: 1 },
  "2l": { stack: "3", slot: 2 },
  "2r": { stack: "3", slot: 1 },
  "3": { stack: "4", slot: 3 },
  "4": null,
};

export const CATCHES: [Stack, number][] = [
  ["2l", 1],
  ["3", 2],
  ["3", 1],
  ["4", 3],
];
export const FALLS: [Stack, number][] = [
  ["4", 1],
  ["4", 2],
  ["3", 1],
  ["3", 2],
  ["2l", 1],
  ["2r", 2],
];

export function upperSlots(stack: Stack) {
  return UPPER[stack];
}

export function logCount(stack: Stack) {
  return UPPER[stack].length + 1;
}

export function addLog(stack: Stack) {
  return ADDED[stack];
}

export function afterFall(stack: Stack, slot: number): Stack {
  if (stack === "4") return "3";
  if (stack === "3") return slot === 1 ? "2r" : "2l";
  return "1";
}

export interface Move {
  from: number;
  to: number;
}

export function fallMoves(stack: Stack, slot: number): Move[] {
  return stack === "4"
    ? [
        { from: slot, to: 0 },
        { from: 3, to: slot },
      ]
    : [{ from: slot, to: 0 }];
}

export function movingLog(move: Move, frame: number): Log {
  const k = frame / (SETTLE_FRAMES - 1);
  const t = k * k * (3 - 2 * k);
  const from = SLOTS[move.from];
  const to = SLOTS[move.to];
  const at = (a: number, b: number) => Math.round(a + (b - a) * t);
  return {
    ...from,
    x0: at(from.x0, to.x0),
    x1: at(from.x1, to.x1),
    yLeft: at(from.yLeft, to.yLeft),
    yRight: at(from.yRight, to.yRight),
    cap: t < 0.5 ? from.cap : to.cap,
    depth: to.depth,
  };
}

export function burningLog(size: number): Log {
  const full = SLOTS[0];
  const trim = [0, 12, 8, 4, 0][size];
  const thickness = size === 1 ? 2 : size === 2 ? 3 : 4;
  const y = full.yLeft + full.thickness - thickness;
  return { ...full, x0: full.x0 + trim, x1: full.x1 - trim, yLeft: y, yRight: y, thickness };
}

export function pileLogs(stack: Stack, size: number): Log[] {
  return [burningLog(size), ...UPPER[stack].map((slot) => SLOTS[slot])];
}

export function stackedColumns(logs: Log[]) {
  const count = new Array<number>(WIDTH).fill(0);
  for (const log of logs) {
    for (let x = Math.max(0, log.x0); x <= Math.min(WIDTH - 1, log.x1); x++) count[x]++;
  }
  return count;
}

const REACH = 20;

export function burnReach(logs: Log[]) {
  const stacked = stackedColumns(logs);
  const distance: number[] = stacked.map((n) => (n >= 2 ? 0 : WIDTH));
  for (let x = 1; x < WIDTH; x++) distance[x] = Math.min(distance[x], distance[x - 1] + 1);
  for (let x = WIDTH - 2; x >= 0; x--) distance[x] = Math.min(distance[x], distance[x + 1] + 1);
  return distance.map((d) => Math.exp(-d / REACH));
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
  const last = log.thickness - 1;
  for (let x = log.x0; x <= log.x1; x++) {
    const top = logTop(log, x);
    const end = log.cap === "right" ? x === log.x1 : x === log.x0;
    const far = log.cap === "right" ? x === log.x0 : x === log.x1;
    for (let row = 0; row <= last; row++) {
      const edge = row === 0 || row === last;
      if (far && edge && log.thickness > 2) continue;
      let color: Rgb;
      if (end) {
        color = edge && log.thickness > 2 ? RING_RIM : RING_CORE;
      } else {
        const shade = Math.round((row / Math.max(1, last)) * 3);
        const streak = noise2(Math.floor((x + seed * 5) / 4), row, seed) < 0.25 ? 1 : 0;
        color = BARK[Math.min(4, shade + streak)];
      }
      pixels.push({ x, y: top + row, color, row, end });
    }
  }
  return pixels;
}

export function mix(a: Rgb, b: Rgb, t: number): Rgb {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

const EMBER: [number, Rgb][] = [
  [0, [52, 14, 4]],
  [0.3, [120, 26, 0]],
  [0.6, [196, 56, 0]],
  [0.85, [240, 108, 16]],
  [1, [255, 150, 40]],
];

export function ember(glow: number): Rgb {
  for (let k = 1; k < EMBER.length; k++) {
    const [t1, c1] = EMBER[k];
    const [t0, c0] = EMBER[k - 1];
    if (glow <= t1) return mix(c0, c1, (glow - t0) / (t1 - t0));
  }
  return EMBER[EMBER.length - 1][1];
}

export function isSeam(log: Log, seed: number, p: LogPixel, char: number) {
  if (char <= 0 || p.end) return false;
  const shift = Math.floor(noise2(p.row, seed, 21) * 7);
  const length = 2 + Math.floor(noise2(p.row, seed, 22) * 4);
  const along = Math.floor((p.x + shift) / length);
  const edge = p.row === log.thickness - 1;
  const roll = noise2(along, p.row, seed + 5);
  return p.row > 0 && !edge ? roll < 0.03 + char * 0.42 : edge && roll < char * 0.3;
}

export function seamColor(bark: Rgb, glow: number, char: number) {
  return mix(bark, ember(Math.min(1, glow * (0.4 + char))), 0.15 + 0.85 * char);
}
