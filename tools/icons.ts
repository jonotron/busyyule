import { writeFileSync } from "node:fs";
import type { Rgb } from "./anim.ts";
import { encodePng } from "./png.ts";

const FRONT = [
  "...y....",
  "..yo....",
  "..oo.o..",
  ".oryoo..",
  ".rywyor.",
  ".royyor.",
  "bbbbbbbB",
  ".bbbbbB.",
];

const BACK = [
  ".....w.....",
  "....ww.....",
  "....www.w..",
  "...wwww.ww.",
  "..wwwdwwww.",
  "..wwdddwww.",
  "..wwddddww.",
  "...wwddww..",
  "...........",
  "gggggggggwg",
  "gggggggggWw",
];

const COLORS: Record<string, Rgb> = {
  ".": [0, 0, 0],
  w: [255, 240, 160],
  y: [255, 200, 50],
  o: [255, 138, 10],
  r: [190, 40, 0],
  b: [96, 60, 32],
  B: [214, 172, 112],
};

const GRAYS: Record<string, Rgb> = {
  ".": [0, 0, 0],
  w: [255, 255, 255],
  g: [150, 150, 150],
  d: [70, 70, 70],
  W: [210, 210, 210],
};

function pixels(rows: string[], palette: Record<string, Rgb>): Rgb[] {
  return rows.flatMap((row) => [...row].map((c) => palette[c]));
}

writeFileSync("src/appmeta/icon_front_8x8.png", encodePng(8, 8, pixels(FRONT, COLORS)));
writeFileSync("src/appmeta/icon_back_11x11.png", encodePng(11, 11, pixels(BACK, GRAYS), 1, true));
