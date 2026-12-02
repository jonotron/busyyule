import { HEIGHT, logPixels, SLOTS, WIDTH, type Rgb } from "./hearth.ts";

export const STEPS = 6;
const TRAVEL = 36;
const LIFT = 3;
const CODES = "abcdefghijklmnopqrstuvwxyz";

const hex = (c: Rgb) => `#${c.map((v) => (v < 16 ? "0" : "") + v.toString(16)).join("")}`;

export const HIDDEN_XPM = "! XPM2\n1 1 1 1\n. c none\n.\n";

export function incomingLog(slot: number, step: number) {
  const log = SLOTS[slot];
  const away = 1 - step / STEPS;
  const side = slot === 1 ? -1 : 1;
  const dx = Math.round(side * away * TRAVEL);
  const dy = -Math.round(away * LIFT);

  const pixels = logPixels(log, slot + 7)
    .map((p) => ({ x: p.x + dx, y: p.y + dy, color: hex(p.color) }))
    .filter((p) => p.x >= 0 && p.x < WIDTH && p.y >= 0 && p.y < HEIGHT);
  if (pixels.length === 0) return null;

  const left = Math.min(...pixels.map((p) => p.x));
  const top = Math.min(...pixels.map((p) => p.y));
  const width = Math.max(...pixels.map((p) => p.x)) - left + 1;
  const height = Math.max(...pixels.map((p) => p.y)) - top + 1;

  const palette: string[] = [];
  const grid = Array.from({ length: height }, () => Array.from({ length: width }, () => "."));
  for (const p of pixels) {
    let index = palette.indexOf(p.color);
    if (index < 0) index = palette.push(p.color) - 1;
    grid[p.y - top][p.x - left] = CODES[index];
  }

  const lines = [
    "! XPM2",
    `${width} ${height} ${palette.length + 1} 1`,
    ". c none",
    ...palette.map((color, i) => `${CODES[i]} c ${color}`),
    ...grid.map((row) => row.join("")),
  ];
  return { data: `${lines.join("\n")}\n`, x: left, y: top };
}
