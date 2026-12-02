import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  fallingSlot,
  FLAME_FLOOR,
  HEIGHT,
  leaning,
  LOG_SIZES,
  logPixels,
  noise2,
  settled,
  SLOTS,
  stackLogs,
  STACKS,
  WIDTH,
  type Log,
  type Rgb,
  type Stack,
} from "../src/hearth.ts";
import { fireSection, LEVELS, settleSection } from "../src/sections.ts";
import { encodeAnim, type Section } from "./anim.ts";
import { encodePng } from "./png.ts";

const FPS = 10;
const LOOP = 16;
const SCROLL_PERIOD = 4;

const BLACK: Rgb = [0, 0, 0];
const CHAR: Rgb = [34, 22, 16];
const ASH: Rgb = [92, 86, 80];
const ASH_DARK: Rgb = [58, 54, 50];
const STONE: Rgb = [46, 42, 40];
const STONE_LIGHT: Rgb = [62, 57, 53];

const FLAME: [number, Rgb][] = [
  [0.16, [70, 6, 0]],
  [0.3, [150, 22, 0]],
  [0.46, [228, 72, 0]],
  [0.62, [255, 138, 10]],
  [0.78, [255, 200, 50]],
  [0.92, [255, 240, 160]],
];

interface Fire {
  stack: Stack;
  size: number;
  height: number;
  strength: number;
  glow: number;
  sparks: number;
  char?: number;
  smoke?: number;
  ash?: number;
}

interface Placed {
  log: Log;
  seed: number;
}

const INTENSITY: Omit<Fire, "stack" | "size">[] = [
  { height: 2.5, strength: 0.5, glow: 0.55, sparks: 0 },
  { height: 6, strength: 0.72, glow: 0.7, sparks: 1 },
  { height: 9, strength: 0.88, glow: 0.85, sparks: 2 },
  { height: 13, strength: 1.08, glow: 1, sparks: 5 },
];

function smooth(t: number) {
  return t * t * (3 - 2 * t);
}

function noise(x: number, y: number, period: number, seed: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const wrap = (v: number) => ((v % period) + period) % period;
  const tx = smooth(x - xi);
  const ty = smooth(y - yi);
  const a = noise2(xi, wrap(yi), seed);
  const b = noise2(xi + 1, wrap(yi), seed);
  const c = noise2(xi, wrap(yi + 1), seed);
  const d = noise2(xi + 1, wrap(yi + 1), seed);
  return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
}

function turbulence(x: number, y: number, phase: number) {
  const coarse = noise(x * 0.42, y * 0.32 + phase * SCROLL_PERIOD, SCROLL_PERIOD, 1);
  const fine = noise(x * 0.9, y * 0.64 + phase * SCROLL_PERIOD * 2, SCROLL_PERIOD * 2, 2);
  return coarse * 0.65 + fine * 0.35;
}

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

function flameColor(heat: number): Rgb | null {
  let color: Rgb | null = null;
  for (const [threshold, c] of FLAME) if (heat >= threshold) color = c;
  return color;
}

function pile(fire: Fire): Placed[] {
  const seeds = [0, ...leaning(fire.stack)];
  return stackLogs(fire.stack, fire.size).map((log, i) => ({ log, seed: seeds[i] }));
}

class Canvas {
  px: Rgb[] = Array.from({ length: WIDTH * HEIGHT }, () => BLACK);

  set(x: number, y: number, color: Rgb) {
    if (x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT) this.px[y * WIDTH + x] = color;
  }

  get(x: number, y: number) {
    return this.px[y * WIDTH + x];
  }
}

function hearth(canvas: Canvas) {
  for (let x = 4; x <= 67; x++) {
    if ((x - 4) % 8 === 7) continue;
    canvas.set(x, HEIGHT - 1, noise2(Math.floor((x - 4) / 8), 0, 9) < 0.5 ? STONE : STONE_LIGHT);
  }
}

function flames(canvas: Canvas, fire: Fire, logs: Placed[], phase: number) {
  if (fire.height <= 0 || logs.length === 0) return;
  const left = Math.min(...logs.map((p) => p.log.x0)) + 2;
  const right = Math.max(...logs.map((p) => p.log.x1)) - 2;
  const floor = fire.size === 1 && fire.stack === "1" ? FLAME_FLOOR + 1 : FLAME_FLOOR;
  for (let x = left - 2; x <= right + 2; x++) {
    const span = Math.max(0, Math.min(1, (x - left + 2) / (right - left + 4)));
    const base = Math.pow(Math.sin(Math.PI * span), 0.8) * fire.strength;
    for (let y = 0; y < floor; y++) {
      const d = (floor - y) / fire.height;
      if (d > 1.3) continue;
      const t = turbulence(x, y, phase);
      const color = flameColor(base * (1.1 - d) + (t - 0.5) * (0.4 + d * 0.8) - 0.04);
      if (color) canvas.set(x, y, color);
    }
  }
}

function drawLogs(canvas: Canvas, fire: Fire, logs: Placed[], phase: number) {
  logs.forEach(({ log, seed }, i) => {
    const burning = i === 0 && seed === 0;
    const char = fire.char ?? (burning ? [0.8, 0.8, 0.55, 0.3][fire.size] : 0.12);
    for (const p of logPixels(log, seed + 7)) {
      let color = p.end ? p.color : mix(p.color, CHAR, p.row === 0 ? char : char * 0.6);
      if (fire.glow > 0 && !p.end) {
        const flicker = turbulence(p.x, 3 + i, phase);
        const ember = noise2(p.x, p.row + i * 5, 3) < (burning ? 0.32 + (3 - fire.size) * 0.15 : 0.12);
        const lit = burning ? p.row === 0 || fire.size === 1 : p.row === log.thickness - 1;
        if (ember && lit) color = mix(color, flicker > 0.5 ? [255, 120, 20] : [190, 40, 0], fire.glow * (0.4 + flicker));
        else if (lit) color = mix(color, [150, 60, 20], fire.glow * 0.25);
      } else if (fire.glow > 0) {
        color = mix(color, [200, 110, 50], fire.glow * 0.25);
      }
      canvas.set(p.x, p.y, color);
    }
  });
}

function sparks(canvas: Canvas, fire: Fire, frame: number) {
  for (let i = 0; i < fire.sparks; i++) {
    const offset = Math.floor(noise2(i, 1, 11) * LOOP);
    const age = (frame + offset) % LOOP;
    if (age >= 8) continue;
    const x = 16 + Math.floor(noise2(i, 2, 11) * 40) + Math.round(Math.sin((age + i) * 0.9) * 1.2);
    const y = 5 - Math.floor(age * 1.2);
    if (y < 0 || x < 0 || x >= WIDTH || canvas.get(x, y) !== BLACK) continue;
    canvas.set(x, y, age < 3 ? [255, 230, 140] : age < 6 ? [255, 150, 30] : [170, 50, 0]);
  }
}

function smoke(canvas: Canvas, amount: number, frame: number, wisps: number, loop: number) {
  for (let i = 0; i < wisps; i++) {
    const start = Math.floor(noise2(i, 4, 5) * loop);
    const age = (frame - start + loop) % loop;
    if (age > 12) continue;
    const x = 26 + Math.floor(noise2(i, 5, 5) * 20) + Math.round(Math.sin(age * 0.7 + i) * 1.5);
    const y = 11 - Math.floor(age * 0.9);
    canvas.set(x, y, mix(BLACK, [110, 104, 98], (1 - age / 12) * amount));
  }
}

function ashMound(canvas: Canvas, amount: number) {
  for (let x = 24; x <= 48; x++) {
    const h = Math.round(2 * Math.sin((Math.PI * (x - 24)) / 24));
    for (let y = HEIGHT - 1 - h; y < HEIGHT - 1; y++) {
      canvas.set(x, y, mix(BLACK, noise2(x, y, 13) < 0.5 ? ASH : ASH_DARK, amount));
    }
  }
}

function render(fire: Fire, frame: number, logs = pile(fire)): Rgb[] {
  const canvas = new Canvas();
  const phase = (((frame % LOOP) + LOOP) % LOOP) / LOOP;
  hearth(canvas);
  if (fire.ash) ashMound(canvas, fire.ash);
  flames(canvas, fire, logs, phase);
  drawLogs(canvas, fire, logs, phase);
  sparks(canvas, fire, frame);
  if (fire.smoke) smoke(canvas, fire.smoke, frame, 6, LOOP);
  return canvas.px;
}

function loop(fire: Fire): Rgb[][] {
  return Array.from({ length: LOOP }, (_, f) => render(fire, f));
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

function settle(from: Stack): Rgb[][] {
  const slot = fallingSlot(from);
  const start = SLOTS[slot];
  const bed = SLOTS[0];
  const fire: Fire = { stack: settled(from), size: LOG_SIZES, ...INTENSITY[2], sparks: 6 };
  const staying = leaning(from)
    .filter((s) => s !== slot)
    .map((s) => ({ log: SLOTS[s], seed: s }));
  const frames = 8;
  return Array.from({ length: frames }, (_, k) => {
    const t = smooth(k / (frames - 1));
    const at = (a: number, b: number) => Math.round(lerp(a, b, t));
    const falling: Log = {
      ...start,
      x0: at(start.x0, bed.x0),
      x1: at(start.x1, bed.x1),
      yLeft: at(start.yLeft, bed.yLeft),
      yRight: at(start.yRight, bed.yRight),
    };
    return render(fire, k - frames + LOOP, [{ log: falling, seed: slot }, ...staying]);
  });
}

function out(): Rgb[][] {
  const start: Fire = { stack: "1", size: 1, ...INTENSITY[0] };
  return Array.from({ length: 24 }, (_, k) => {
    const t = k / 14;
    return render(
      {
        ...start,
        height: lerp(start.height, 0, t),
        strength: lerp(start.strength, 0, t),
        glow: lerp(start.glow, 0, t),
        sparks: 0,
        char: 0.9,
        smoke: 1,
        ash: Math.min(1, t),
      },
      k,
      t < 1 ? pile(start) : [],
    );
  });
}

function ash(): Rgb[][] {
  return Array.from({ length: 32 }, (_, k) => {
    const canvas = new Canvas();
    hearth(canvas);
    ashMound(canvas, 1);
    if (noise2(Math.floor(k / 4), 0, 21) < 0.25) canvas.set(30 + (k % 12), 13, [120, 30, 0]);
    smoke(canvas, 0.6, k, 2, 32);
    return canvas.px;
  });
}

export function sections(): Section[] {
  const list: Section[] = [];
  for (const stack of STACKS) {
    for (let size = 1; size <= LOG_SIZES; size++) {
      for (let level = 0; level < LEVELS; level++) {
        list.push({ name: fireSection(stack, size, level), frames: loop({ stack, size, ...INTENSITY[level] }) });
      }
    }
  }
  for (const from of ["3", "2l", "2r"] as Stack[]) list.push({ name: settleSection(from), frames: settle(from) });
  const unlit: Fire = { stack: "3", size: LOG_SIZES, height: 0, strength: 0, glow: 0, sparks: 0, char: 0 };
  list.push({ name: "laid", frames: [render(unlit, 0)] });
  list.push({ name: "out", frames: out() });
  list.push({ name: "ash", frames: ash() });
  return list;
}

function main() {
  const [, , target = "src/animations/fire.anim", previewDir] = process.argv;
  const all = sections();
  const anim = encodeAnim(WIDTH, HEIGHT, FPS, all);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, anim);
  console.log(`${target}: ${all.reduce((n, s) => n + s.frames.length, 0)} frames, ${anim.length} bytes`);

  if (previewDir) {
    for (const section of all) {
      const dir = join(previewDir, section.name);
      mkdirSync(dir, { recursive: true });
      section.frames.forEach((frame, i) => writeFileSync(join(dir, `${i}.png`), encodePng(WIDTH, HEIGHT, frame, 8)));
    }
  }
}

main();
