import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const RATE = 44100;
const LENGTH = 1.8;

const NOTES = [
  { at: 0, freq: 783.99 },
  { at: 0.28, freq: 1046.5 },
];

const PARTIALS = [
  { ratio: 1, gain: 1, decay: 2.2 },
  { ratio: 2.76, gain: 0.32, decay: 4.5 },
  { ratio: 5.4, gain: 0.12, decay: 8 },
];

function sample(t: number) {
  let value = 0;
  for (const note of NOTES) {
    const local = t - note.at;
    if (local < 0) continue;
    const attack = Math.min(1, local / 0.004);
    for (const p of PARTIALS) {
      value += attack * p.gain * Math.exp(-local * p.decay) * Math.sin(2 * Math.PI * note.freq * p.ratio * local);
    }
  }
  const tail = Math.min(1, (LENGTH - t) / 0.05);
  return value * 0.42 * tail;
}

function main() {
  const target = process.argv[2] ?? "src/sounds/done.snd";
  const count = Math.round(RATE * LENGTH);
  const pcm = new Int16Array(count);
  for (let i = 0; i < count; i++) {
    pcm[i] = Math.round(Math.max(-1, Math.min(1, sample(i / RATE))) * 32767);
  }
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, new Uint8Array(pcm.buffer));
  console.log(`${target}: ${pcm.byteLength} bytes`);
}

main();
