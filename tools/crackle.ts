import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const RATE = 44100;
const CLIPS = 6;
const LENGTH = 0.15;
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

function burst(out: Float32Array, start: number, seconds: number, gain: number, tone: number, random: () => number) {
  const duration = Math.floor(RATE * seconds);
  let low = 0;
  let previous = 0;
  for (let i = 0; i < duration && start + i < out.length; i++) {
    low += (random() * 2 - 1 - low) * tone;
    const high = low - previous;
    previous = low;
    out[start + i] += (tone < 0.5 ? low * 1.6 : high * 2.2) * Math.exp((-i / duration) * 5) * gain;
  }
}

function clip(seed: number) {
  const random = rng(seed);
  const out = new Float32Array(Math.round(RATE * LENGTH));
  const lead = Math.floor(RATE * 0.005);
  const kind = seed % 3;
  if (kind === 0) {
    burst(out, lead, 0.003 + random() * 0.004, 1, 0.75, random);
  } else if (kind === 1) {
    burst(out, lead, 0.02 + random() * 0.015, 1, 0.22, random);
    burst(out, lead, 0.004, 0.5, 0.75, random);
  } else {
    burst(out, lead, 0.004, 1, 0.7, random);
    burst(out, lead + Math.floor(RATE * (0.03 + random() * 0.05)), 0.003, 0.6, 0.8, random);
  }
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  const level = PEAK * (0.65 + random() * 0.35);
  return out.map((v) => (v / peak) * level);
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
