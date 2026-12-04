import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  burningLog,
  CHAR_BY_SIZE,
  CATCHES,
  FALLS,
  fallMoves,
  movingLog,
  SETTLE_FRAMES,
  STACKS,
  START_STACK,
  upperSlots,
  type Stack,
  burnReach,
  COAL_ROW,
  ember,
  mix,
  HEIGHT,
  LOG_SIZES,
  logPixels,
  noise2,
  pileLogs,
  SLOTS,
  WIDTH,
  type Log,
  type Rgb,
} from "../src/hearth.ts";
import { catchSection, fireSection, LEVELS, settleSection } from "../src/sections.ts";
import { encodeAnim, type Section } from "./anim.ts";
import { encodePng } from "./png.ts";

const FPS = 10;
const LOOP = 16;
const BLEND = 6;
const WARMUP = 40;

const BLACK: Rgb = [0, 0, 0];
const CHAR: Rgb = [30, 20, 14];
const ASH: Rgb = [92, 86, 80];
const ASH_DARK: Rgb = [58, 54, 50];
const STONE: Rgb = [46, 42, 40];
const STONE_LIGHT: Rgb = [62, 57, 53];

const FLAME: [number, Rgb][] = [
  [0.12, [60, 4, 0]],
  [0.24, [140, 18, 0]],
  [0.4, [220, 64, 0]],
  [0.56, [255, 132, 10]],
  [0.72, [255, 196, 48]],
  [0.88, [255, 240, 160]],
];

interface Heat {
  emit: number;
  coal: number;
  decay: number;
  glow: number;
  sparks: number;
}

const LEVEL_HEAT: Heat[] = [
  { emit: 0.42, coal: 0.5, decay: 0.16, glow: 0.55, sparks: 0 },
  { emit: 0.62, coal: 0.62, decay: 0.1, glow: 0.7, sparks: 1 },
  { emit: 0.8, coal: 0.75, decay: 0.085, glow: 0.85, sparks: 2 },
  { emit: 1, coal: 0.9, decay: 0.062, glow: 1, sparks: 5 },
];

interface Placed {
  log: Log;
  seed: number;
  burn: number;
  char: number;
}

interface Scene {
  logs: Placed[];
  heat: Heat;
  coals: [number, number] | null;
  bed?: [number, number] | null;
  ash?: number;
  smoke?: number;
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

function smooth(t: number) {
  return t * t * (3 - 2 * t);
}

function flameColor(heat: number): Rgb | null {
  let color: Rgb | null = null;
  for (const [threshold, c] of FLAME) if (heat >= threshold) color = c;
  return color;
}

function hotSpot(x: number, t: number) {
  const a = Math.sin(x * 0.7 + t * 0.4) + Math.sin(x * 0.29 - t * 0.25 + 1.7);
  return Math.max(0, Math.min(1, 0.5 + a * 0.35));
}

class Fire {
  heat = new Float32Array(WIDTH * HEIGHT);
  t = 0;
  private random: () => number;

  constructor(seed: number) {
    this.random = rng(seed);
  }

  step(scene: Scene) {
    const next = new Float32Array(WIDTH * HEIGHT);
    const r = this.random;
    for (let y = 0; y < HEIGHT - 1; y++) {
      const drift = Math.round(Math.sin(this.t * 0.3 + y * 0.5) * 0.6);
      for (let x = 0; x < WIDTH; x++) {
        const at = (dx: number) => this.heat[(y + 1) * WIDTH + Math.max(0, Math.min(WIDTH - 1, x + dx + drift))];
        const below = at(-1) * 0.2 + at(0) * 0.6 + at(1) * 0.2;
        next[y * WIDTH + x] = Math.max(0, below - scene.heat.decay * (0.6 + r() * 0.8));
      }
    }
    const inject = (x: number, y: number, amount: number) => {
      if (x < 0 || x >= WIDTH || y < 0 || y >= HEIGHT) return;
      const i = y * WIDTH + x;
      next[i] = Math.max(next[i], amount * (0.7 + r() * 0.3));
    };
    if (scene.coals) {
      for (let x = scene.coals[0]; x <= scene.coals[1]; x++) inject(x, COAL_ROW, scene.heat.coal);
    }
    if (scene.bed) {
      for (let x = scene.bed[0]; x <= scene.bed[1]; x++) {
        if (scene.coals && x >= scene.coals[0] && x <= scene.coals[1]) continue;
        inject(x, COAL_ROW, scene.heat.coal * BED_HEAT);
      }
    }
    const reach = burnReach(scene.logs.map((p) => p.log));
    for (const [index, placed] of scene.logs.entries()) {
      if (placed.burn <= 0) continue;
      for (const p of logPixels(placed.log, placed.seed)) {
        if (p.row !== 0) continue;
        const spread = index > 0 ? reach[p.x] : 1;
        if (spread < 0.08) continue;
        const spot = hotSpot(p.x, this.t);
        inject(p.x, p.y - 1, scene.heat.emit * placed.burn * spread * (0.35 + 0.9 * spot * spot));
      }
    }
    this.heat = next;
    this.t++;
  }
}

function simulate(scene: (frame: number) => Scene, frames: number, seed: number, warm = WARMUP): Float32Array[] {
  const fire = new Fire(seed);
  for (let i = 0; i < warm; i++) fire.step(scene(0));
  const out: Float32Array[] = [];
  for (let i = 0; i < frames; i++) {
    fire.step(scene(i));
    out.push(fire.heat.slice());
  }
  return out;
}

function looped(scene: Scene, seed: number): Float32Array[] {
  const raw = simulate(() => scene, LOOP + BLEND, seed);
  return Array.from({ length: LOOP }, (_, i) => {
    if (i >= BLEND) return raw[i];
    const t = i / BLEND;
    return raw[LOOP + i].map((v, k) => v * (1 - t) + raw[i][k] * t);
  });
}

function hearth(px: Rgb[]) {
  for (let x = 4; x <= 67; x++) {
    if ((x - 4) % 8 === 7) continue;
    px[(HEIGHT - 1) * WIDTH + x] = noise2(Math.floor((x - 4) / 8), 0, 9) < 0.5 ? STONE : STONE_LIGHT;
  }
}

function warmth(heat: Float32Array, x: number, y: number) {
  let sum = 0;
  let n = 0;
  for (let dx = -2; dx <= 2; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      const xx = x + dx;
      const yy = y + dy;
      if (xx < 0 || xx >= WIDTH || yy < 0 || yy >= HEIGHT) continue;
      sum += heat[yy * WIDTH + xx];
      n++;
    }
  }
  return n ? sum / n : 0;
}

function drawLogs(px: Rgb[], logs: Placed[], heat: Float32Array, mask?: Set<number>) {
  for (const { log, seed, burn, char } of [...logs].sort((a, b) => a.log.depth - b.log.depth)) {
    for (const p of logPixels(log, seed)) {
      if (p.y < 0 || p.y >= HEIGHT || p.x < 0 || p.x >= WIDTH) continue;
      let color = p.end ? p.color : mix(p.color, CHAR, p.row === 0 ? char : char * 0.75);
      if (burn > 0) {
        const glow = Math.min(1, warmth(heat, p.x, p.y) * 2) * burn;
        if (p.end) {
          color = mix(color, [150, 60, 20], glow * 0.5);
        } else {
          const edge = p.row === log.thickness - 1;
          if (edge) color = mix(color, ember(glow * 0.5), 0.35 * char);
          else color = mix(color, [70, 18, 4], glow * 0.2 * char);
        }
      }
      px[p.y * WIDTH + p.x] = color;
      mask?.add(p.y * WIDTH + p.x);
    }
  }
}

function render(scene: Scene, heat: Float32Array, frame: number): Rgb[] {
  const px: Rgb[] = Array.from({ length: WIDTH * HEIGHT }, () => BLACK);
  hearth(px);

  if (scene.ash) {
    for (let x = 22; x <= 50; x++) {
      const h = Math.round(2 * Math.sin((Math.PI * (x - 22)) / 28));
      for (let y = HEIGHT - 1 - h; y < HEIGHT - 1; y++) {
        px[y * WIDTH + x] = mix(BLACK, noise2(x, y, 13) < 0.5 ? ASH : ASH_DARK, scene.ash);
      }
    }
  }

  const back = new Set<number>();
  drawLogs(
    px,
    scene.logs.filter((p) => p.log.depth < BACK_DEPTH),
    heat,
    back,
  );
  for (let i = 0; i < WIDTH * HEIGHT; i++) {
    if (back.has(i) && heat[i] < FLAME_OVER_LOGS) continue;
    const color = flameColor(heat[i]);
    if (color) px[i] = color;
  }

  const glowCoal = (x: number, strength: number) => {
    const h = heat[COAL_ROW * WIDTH + x];
    const hot = noise2(x, frame, 17) < 0.5;
    px[COAL_ROW * WIDTH + x] = mix([70, 12, 0], hot ? [255, 120, 20] : [200, 50, 0], h * scene.heat.glow * strength);
  };
  if (scene.bed) {
    for (let x = Math.max(0, scene.bed[0]); x <= Math.min(WIDTH - 1, scene.bed[1]); x++) glowCoal(x, 1);
  }
  if (scene.coals) {
    for (let x = scene.coals[0]; x <= scene.coals[1]; x++) glowCoal(x, 1.3);
  }

  drawLogs(
    px,
    scene.logs.filter((p) => p.log.depth >= BACK_DEPTH),
    heat,
  );

  for (let s = 0; s < scene.heat.sparks; s++) {
    const age = (frame + Math.floor(noise2(s, 1, 11) * LOOP)) % LOOP;
    if (age >= 7) continue;
    const x = 18 + Math.floor(noise2(s, 2, 11) * 36) + Math.round(Math.sin((age + s) * 0.9));
    const y = 4 - Math.floor(age * 1.1);
    if (y < 0 || px[y * WIDTH + x] !== BLACK) continue;
    px[y * WIDTH + x] = age < 2 ? [255, 230, 140] : age < 5 ? [255, 150, 30] : [160, 44, 0];
  }

  if (scene.smoke) {
    for (let s = 0; s < 4; s++) {
      const age = (frame + Math.floor(noise2(s, 4, 5) * 24)) % 24;
      if (age > 12) continue;
      const x = 28 + Math.floor(noise2(s, 5, 5) * 16) + Math.round(Math.sin(age * 0.7 + s) * 1.5);
      const y = 12 - Math.floor(age * 0.9);
      if (y >= 0) px[y * WIDTH + x] = mix(BLACK, [110, 104, 98], (1 - age / 12) * scene.smoke);
    }
  }
  return px;
}

const BACK_DEPTH = 1.5;
const SIDE_BURN = 0.75;
const BED_HEAT = 0.55;
const LANDING = 0.75;
const SMOULDER = 0.15;
const FLAME_OVER_LOGS = 0.56;

function placed(logs: Log[], burns: number[], chars: number[], seeds = logs.map((_, i) => i)): Placed[] {
  return logs.map((log, i) => ({
    log,
    seed: seeds[i],
    burn: burns[i],
    char: chars[i],
  }));
}

function bedUnder(logs: Log[]): [number, number] | null {
  if (logs.length < 2) return null;
  return [Math.min(...logs.map((l) => l.x0)) + 1, Math.max(...logs.map((l) => l.x1)) - 1];
}

function coalsUnder(log: Log): [number, number] {
  return [log.x0 - 2, log.x1 + 2];
}

function burningScene(stack: Stack, size: number, level: number): Scene {
  const pile = pileLogs(stack, size);
  return {
    logs: placed(
      pile,
      pile.map((_, i) => (i === 0 ? 1 : SIDE_BURN)),
      pile.map((_, i) => (i === 0 ? CHAR_BY_SIZE[size] : 0)),
      [0, ...upperSlots(stack)],
    ),
    heat: LEVEL_HEAT[level],
    coals: coalsUnder(burningLog(size)),
    bed: bedUnder(pile),
  };
}

function loopFrames(scene: Scene, seed: number): Rgb[][] {
  return looped(scene, seed).map((heat, f) => render(scene, heat, f));
}

function catching(stack: Stack, slot: number, size: number, seed: number): Rgb[][] {
  const frames = 24;
  const base = burningScene(stack, size, 2);
  const scene = (f: number): Scene => {
    const t = f / (frames - 1);
    return {
      ...base,
      logs: base.logs.map((p) => (p.seed === slot ? { ...p, burn: lerp(0, SIDE_BURN, t * 1.5), char: 0 } : p)),
      heat: {
        ...LEVEL_HEAT[3],
        emit: lerp(0.8, 1, Math.sin(Math.PI * t)),
        sparks: 6,
      },
    };
  };
  return simulate(scene, frames, seed).map((heat, f) => render(scene(f), heat, f));
}

function settling(stack: Stack, slot: number, level: number, seed: number): Rgb[][] {
  const frames = SETTLE_FRAMES;
  const stub = coalsUnder(burningLog(1));
  const full = coalsUnder(SLOTS[0]);
  const moves = fallMoves(stack, slot);
  const still = upperSlots(stack).filter((s) => !moves.some((m) => m.from === s));
  const scene = (f: number): Scene => {
    const t = smooth(f / (frames - 1));
    const caught = Math.max(0, (t - LANDING) / (1 - LANDING));
    const at = (a: number, b: number) => Math.round(lerp(a, b, caught));
    const [falling, ...slumping] = moves.map((m) => movingLog(m, f));
    const resting = [...slumping, ...still.map((s) => SLOTS[s])];
    const landed = f >= frames - 3;
    return {
      logs: placed(
        [falling, ...resting],
        [lerp(SMOULDER, 1, caught), ...resting.map(() => SIDE_BURN)],
        [CHAR_BY_SIZE[LOG_SIZES], ...resting.map(() => 0)],
        [slot, ...moves.slice(1).map((m) => m.to), ...still],
      ),
      heat: { ...LEVEL_HEAT[level], sparks: landed ? LEVEL_HEAT[level].sparks + 3 : LEVEL_HEAT[level].sparks },
      coals: [at(stub[0], full[0]), at(stub[1], full[1])],
      bed: bedUnder([caught > 0 ? falling : burningLog(1), ...resting]),
    };
  };
  return simulate(scene, frames, seed).map((heat, f) => render(scene(f), heat, f));
}

function out(seed: number): Rgb[][] {
  const frames = 26;
  const start = burningScene("1", 1, 0);
  const scene = (f: number): Scene => {
    const t = f / 14;
    return {
      logs: t < 1 ? start.logs.map((p) => ({ ...p, burn: 1 - t, char: 1 })) : [],
      heat: {
        ...start.heat,
        emit: lerp(start.heat.emit, 0, t),
        coal: lerp(start.heat.coal, 0, t),
        glow: lerp(1, 0, t),
      },
      coals: t < 1.4 ? start.coals : null,
      ash: Math.min(1, t),
      smoke: 1,
    };
  };
  const fire = new Fire(seed);
  for (let i = 0; i < WARMUP; i++) fire.step(start);
  return Array.from({ length: frames }, (_, f) => {
    fire.step(scene(f));
    return render(scene(f), fire.heat, f);
  });
}

function ash(): Rgb[][] {
  const scene: Scene = {
    logs: [],
    heat: { ...LEVEL_HEAT[0], sparks: 0 },
    coals: null,
    ash: 1,
    smoke: 0.5,
  };
  const empty = new Float32Array(WIDTH * HEIGHT);
  return Array.from({ length: 24 }, (_, f) => render(scene, empty, f));
}

function laid(): Rgb[] {
  const pile = pileLogs(START_STACK, LOG_SIZES);
  const scene: Scene = {
    logs: placed(
      pile,
      pile.map(() => 0),
      pile.map(() => 0),
      [0, ...upperSlots(START_STACK)],
    ),
    heat: LEVEL_HEAT[0],
    coals: null,
  };
  return render(scene, new Float32Array(WIDTH * HEIGHT), 0);
}

export function sections(): Section[] {
  const list: Section[] = [];
  let seed = 1;
  for (const stack of STACKS) {
    for (let size = 1; size <= LOG_SIZES; size++) {
      for (let level = 0; level < LEVELS; level++) {
        list.push({
          name: fireSection(stack, size, level),
          frames: loopFrames(burningScene(stack, size, level), seed++),
        });
      }
    }
  }
  for (const [stack, slot] of CATCHES) {
    for (let size = 1; size <= LOG_SIZES; size++) {
      list.push({ name: catchSection(stack, slot, size), frames: catching(stack, slot, size, seed++) });
    }
  }
  for (const [stack, slot] of FALLS) {
    for (let level = 0; level < LEVELS; level++) {
      list.push({ name: settleSection(stack, slot, level), frames: settling(stack, slot, level, seed++) });
    }
  }
  list.push({ name: "laid", frames: [laid()] });
  list.push({ name: "out", frames: out(seed++) });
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
