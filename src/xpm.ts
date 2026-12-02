import { HEIGHT, WIDTH, type Rgb } from "./hearth.ts";

const CODES = "abcdefghijklmnopqrstuvwxyz";

export const HIDDEN_XPM = "! XPM2\n1 1 1 1\n. c none\n.\n";

export interface Sprite {
  data: string;
  x: number;
  y: number;
}

const hex = (c: Rgb) => `#${c.map((v) => (v < 16 ? "0" : "") + v.toString(16)).join("")}`;

export function sprite(points: { x: number; y: number; color: Rgb }[]): Sprite | null {
  const pixels = points.filter((p) => p.x >= 0 && p.x < WIDTH && p.y >= 0 && p.y < HEIGHT);
  if (pixels.length === 0) return null;

  const left = Math.min(...pixels.map((p) => p.x));
  const top = Math.min(...pixels.map((p) => p.y));
  const width = Math.max(...pixels.map((p) => p.x)) - left + 1;
  const height = Math.max(...pixels.map((p) => p.y)) - top + 1;

  const palette: string[] = [];
  const grid = Array.from({ length: height }, () => Array.from({ length: width }, () => "."));
  for (const p of pixels) {
    const color = hex(p.color);
    let index = palette.indexOf(color);
    if (index < 0) index = palette.push(color) - 1;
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
