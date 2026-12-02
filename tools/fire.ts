import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { encodeAnim, type Rgb, type Section } from "./anim.ts";
import { encodePng } from "./png.ts";

export const WIDTH = 40;
export const HEIGHT = 16;
const FPS = 10;
const LOOP = 24;
const SCROLL_PERIOD = 5;

const BLACK: Rgb = [0, 0, 0];

const FLAME: [number, Rgb][] = [
  [0.16, [70, 6, 0]],
  [0.3, [150, 22, 0]],
  [0.46, [228, 72, 0]],
  [0.62, [255, 138, 10]],
  [0.78, [255, 200, 50]],
  [0.92, [255, 240, 160]],
];

const BARK_TOP: Rgb = [112, 72, 40];
const BARK_MID: Rgb = [76, 46, 24];
const BARK_LOW: Rgb = [46, 28, 14];
const BARK_KNOT: Rgb = [36, 22, 10];
const RING_RIM: Rgb = [138, 96, 56];
const RING_CORE: Rgb = [214, 172, 112];
const CHAR: Rgb = [34, 22, 16];
const ASH: Rgb = [70, 64, 60];

interface Log {
  x0: number;
  x1: number;
  y: number;
  cap: "left" | "right";
}

const LOGS: Log[] = [
  { x0: 5, x1: 33, y: 13, cap: "right" },
  { x0: 2, x1: 18, y: 10, cap: "left" },
  { x0: 20, x1: 37, y: 10, cap: "right" },
];

interface Fire {
  logs: number;
  height: number;
  strength: number;
  glow: number;
  char: number;
  sparks: number;
  smoke?: number;
  drop?: number;
}

function hash(x: number, y: number, seed = 0) {
  let h = (x * 374761393 + y * 668265263 + seed * 982451653) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function lattice(x: number, y: number, period: number, seed: number) {
  return hash(x, ((y % period) + period) % period, seed);
}

function smooth(t: number) {
  return t * t * (3 - 2 * t);
}

function noise(x: number, y: number, period: number, seed: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const tx = smooth(x - xi);
  const ty = smooth(y - yi);
  const a = lattice(xi, yi, period, seed);
  const b = lattice(xi + 1, yi, period, seed);
  const c = lattice(xi, yi + 1, period, seed);
  const d = lattice(xi + 1, yi + 1, period, seed);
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

function pileTop(logs: Log[], x: number) {
  let top = HEIGHT;
  for (const log of logs) if (x >= log.x0 && x <= log.x1) top = Math.min(top, log.y);
  return top;
}

function drawLog(px: Rgb[], log: Log, index: number, fire: Fire, phase: number, dy = 0) {
  for (let x = log.x0; x <= log.x1; x++) {
    for (let row = 0; row < 3; row++) {
      const y = log.y + row + dy;
      if (y < 0 || y >= HEIGHT) continue;
      const end = log.cap === "right" ? x === log.x1 : x === log.x0;
      const rim = log.cap === "right" ? x === log.x1 - 1 : x === log.x0 + 1;

      let color: Rgb;
      if (end) color = row === 1 ? RING_CORE : RING_RIM;
      else if (rim && row !== 1) color = BARK_LOW;
      else color = row === 0 ? BARK_TOP : row === 1 ? BARK_MID : BARK_LOW;
      if (!end && hash(x, row, index + 7) < 0.14) color = BARK_KNOT;

      if (!end) {
        const charred = row === 0 ? fire.char : fire.char * 0.6;
        color = mix(color, CHAR, charred);
        if (row === 0 && fire.glow > 0) {
          const flicker = turbulence(x, 3, phase);
          const ember = hash(x, index, 3) < 0.3;
          if (ember) color = mix(color, flicker > 0.5 ? [255, 120, 20] : [190, 40, 0], fire.glow * (0.4 + flicker));
          else color = mix(color, [150, 60, 20], fire.glow * 0.2);
        }
      } else {
        color = mix(color, [200, 110, 50], fire.glow * 0.3);
      }
      px[y * WIDTH + x] = color;
    }
  }
}

function sparks(px: Rgb[], fire: Fire, frame: number, logs: Log[]) {
  for (let i = 0; i < fire.sparks; i++) {
    const offset = Math.floor(hash(i, 1, 11) * LOOP);
    const age = (frame + offset) % LOOP;
    const life = 8;
    if (age >= life) continue;
    const x0 = 8 + Math.floor(hash(i, 2, 11) * 24);
    const x = x0 + Math.round(Math.sin((age + i) * 0.9) * 1.2);
    const y = pileTop(logs, x0) - 2 - Math.floor(age * 1.6);
    if (y < 0 || x < 0 || x >= WIDTH) continue;
    px[y * WIDTH + x] = age < 3 ? [255, 230, 140] : age < 6 ? [255, 150, 30] : [170, 50, 0];
  }
}

function smoke(px: Rgb[], amount: number, frame: number) {
  for (let i = 0; i < 6; i++) {
    const start = Math.floor(hash(i, 4, 5) * 10);
    const age = frame - start;
    if (age < 0 || age > 12) continue;
    const x = 10 + Math.floor(hash(i, 5, 5) * 20) + Math.round(Math.sin(age * 0.7 + i) * 1.5);
    const y = 9 - Math.floor(age * 0.8);
    if (y < 0 || y >= HEIGHT || x < 0 || x >= WIDTH) continue;
    const fade = (1 - age / 12) * amount;
    px[y * WIDTH + x] = mix(BLACK, [110, 104, 98], fade);
  }
}

function render(fire: Fire, frame: number): Rgb[] {
  const px: Rgb[] = Array.from({ length: WIDTH * HEIGHT }, () => BLACK);
  const phase = (frame % LOOP) / LOOP;
  const logs = LOGS.slice(0, fire.logs);
  const resting = fire.drop === undefined ? logs : logs.slice(0, -1);

  const left = Math.min(...resting.map((l) => l.x0)) + 2;
  const right = Math.max(...resting.map((l) => l.x1)) - 2;

  for (let x = 0; x < WIDTH; x++) {
    if (x < left - 2 || x > right + 2 || fire.height <= 0) continue;
    const span = Math.max(0, Math.min(1, (x - left + 2) / (right - left + 4)));
    const base = Math.pow(Math.sin(Math.PI * span), 0.7) * fire.strength;
    const top = Math.min(pileTop(resting, x - 1), pileTop(resting, x), pileTop(resting, x + 1));
    for (let y = 0; y < top; y++) {
      const d = (top - y) / fire.height;
      if (d > 1.3) continue;
      const t = turbulence(x, y, phase);
      const heat = base * (1.1 - d) + (t - 0.5) * (0.4 + d * 0.8) - 0.04;
      const color = flameColor(heat);
      if (color) px[y * WIDTH + x] = color;
    }
  }

  resting.forEach((log, i) => drawLog(px, log, i, fire, phase));
  if (fire.drop !== undefined) {
    const log = logs[logs.length - 1];
    drawLog(px, log, logs.length - 1, { ...fire, glow: 0, char: 0 }, phase, fire.drop);
  }

  for (let x = 0; x < WIDTH; x++) {
    const top = pileTop(resting, x);
    if (fire.height <= 0 || x < left || x > right || top >= HEIGHT) continue;
    const t = turbulence(x, top - 1, phase);
    const y = top - 1;
    if (px[y * WIDTH + x] === BLACK && fire.glow > 0.2 && t > 0.45) px[y * WIDTH + x] = mix(BLACK, [200, 50, 0], fire.glow);
  }

  sparks(px, fire, frame, logs);
  if (fire.smoke) smoke(px, fire.smoke, frame);
  return px;
}

const LEVELS: Record<number, Fire> = {
  1: { logs: 1, height: 7, strength: 0.75, glow: 0.7, char: 0.5, sparks: 1 },
  2: { logs: 2, height: 9, strength: 0.88, glow: 0.8, char: 0.45, sparks: 2 },
  3: { logs: 3, height: 10, strength: 1, glow: 0.9, char: 0.4, sparks: 3 },
};

function rest(logs: number): Fire {
  return { logs, height: 3.5, strength: 0.5, glow: 0.45, char: 0.3, sparks: 0 };
}

const EMBERS: Fire = { logs: 1, height: 3, strength: 0.42, glow: 0.55, char: 0.75, sparks: 0 };

function lerpFire(a: Fire, b: Fire, t: number): Fire {
  const k = Math.max(0, Math.min(1, t));
  const n = (x: number, y: number) => x + (y - x) * k;
  return {
    logs: b.logs,
    height: n(a.height, b.height),
    strength: n(a.strength, b.strength),
    glow: n(a.glow, b.glow),
    char: n(a.char, b.char),
    sparks: Math.round(n(a.sparks, b.sparks)),
  };
}

function loop(fire: Fire): Rgb[][] {
  return Array.from({ length: LOOP }, (_, f) => render(fire, f));
}

function lead(length: number, at: (k: number) => Fire): Rgb[][] {
  return Array.from({ length }, (_, k) => render(at(k / (length - 1)), k - length + LOOP));
}

function flare(logs: number): Rgb[][] {
  const target = LEVELS[logs];
  const peak: Fire = { ...target, height: 16, strength: 1.35, glow: 1, sparks: 6 };
  return lead(12, (t) => (t < 0.25 ? lerpFire(rest(logs), peak, t / 0.25) : lerpFire(peak, target, (t - 0.25) / 0.75)));
}

function add(logs: number): Rgb[][] {
  const before = LEVELS[logs - 1];
  const target = LEVELS[logs];
  const fall = [-12, -8, -4, -1, 0];
  return lead(16, (t) => {
    const k = Math.round(t * 15);
    if (k < fall.length) return { ...before, logs, drop: fall[k], sparks: 0 };
    if (k < 8) return { ...lerpFire(before, target, 0), logs, strength: before.strength * 0.7, height: before.height * 0.6, sparks: 5 };
    return lerpFire({ ...before, height: before.height * 0.6 }, target, (k - 8) / 7);
  });
}

function out(): Rgb[][] {
  const dark: Fire = { ...EMBERS, height: 0, strength: 0, glow: 0, char: 0.9 };
  return Array.from({ length: 24 }, (_, k) => {
    const t = Math.min(1, k / 10);
    return render({ ...lerpFire(EMBERS, dark, t), smoke: k < 22 ? 1 : 0 }, k);
  });
}

export function sections(): Section[] {
  const list: Section[] = [];
  for (const n of [1, 2, 3]) {
    list.push({ name: `burn-${n}`, frames: loop(LEVELS[n]) });
    list.push({ name: `rest-${n}`, frames: loop(rest(n)) });
    list.push({ name: `flare-${n}`, frames: flare(n) });
    if (n > 1) list.push({ name: `add-${n}`, frames: add(n) });
  }
  list.push({ name: "embers", frames: loop(EMBERS) });
  list.push({ name: "out", frames: out() });
  list.push({ name: "dark", frames: [render({ ...EMBERS, height: 0, strength: 0, glow: 0, char: 0.9 }, 0)] });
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
