import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const RATE = 44100;
const CLIPS = 6;
const LENGTH = 0.6;
const PEAK = 0.7;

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

function clip(seed: number) {
  const random = rng(seed);
  const count = Math.round(RATE * LENGTH);
  const out = new Float32Array(count);

  let brown = 0;
  for (let i = 0; i < count; i++) {
    brown = brown * 0.995 + (random() * 2 - 1) * 0.02;
    const edge = Math.min(1, i / (RATE * 0.08), (count - i) / (RATE * 0.08));
    out[i] = brown * 0.12 * edge;
  }

  const ticks = 3 + Math.floor(random() * 5);
  for (let k = 0; k < ticks; k++) {
    const start = Math.floor((0.03 + random() * (LENGTH - 0.12)) * RATE);
    const pop = random() < 0.3;
    const duration = Math.floor(RATE * (pop ? 0.018 + random() * 0.02 : 0.002 + random() * 0.006));
    const gain = pop ? 0.5 + random() * 0.35 : 0.15 + random() * 0.4;
    let low = 0;
    let previous = 0;
    for (let i = 0; i < duration && start + i < count; i++) {
      const noise = random() * 2 - 1;
      low += (noise - low) * (pop ? 0.25 : 0.7);
      const high = low - previous;
      previous = low;
      const envelope = Math.exp((-i / duration) * 5);
      out[start + i] += (pop ? low * 1.6 : high * 2.2) * envelope * gain;
    }
  }
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  return out.map((v) => (v / peak) * PEAK);
}

function pcm(samples: Float32Array) {
  const data = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) data[i] = Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767);
  return new Uint8Array(data.buffer);
}

function main() {
  const dir = process.argv[2] ?? "src/sounds";
  mkdirSync(dir, { recursive: true });
  let bytes = 0;
  for (let i = 0; i < CLIPS; i++) {
    const data = pcm(clip(i + 1));
    writeFileSync(join(dir, `crackle-${i}.snd`), data);
    bytes += data.length;
  }
  console.log(`${dir}: ${CLIPS} crackle clips, ${bytes} bytes`);
}

main();
