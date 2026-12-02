export type Rgb = readonly [number, number, number];

export interface Section {
  name: string;
  frames: Rgb[][];
}

const HEADER_SIZE = 34;
const SHORT_RUN_BITS = 3;
const LONG_RUN_BITS = 8;
const LONG_RUN_MARKER = (1 << SHORT_RUN_BITS) - 1;
const LONG_RUN_MAX = (1 << LONG_RUN_BITS) - 1;

const MASK_FULLY_BLACK = 0;
const MASK_FULLY_WHITE = 1;
const MASK_RLE_FIRST_BLACK = 2;
const MASK_RLE_FIRST_WHITE = 3;
const MASK_BITMAP = 4;
const PIXELS_RAW = 0;

class BitWriter {
  bytes: number[] = [];
  bits = 0;
  private acc = 0;
  private pending = 0;

  push(value: number, count: number) {
    for (let i = count - 1; i >= 0; i--) {
      this.acc = (this.acc << 1) | ((value >> i) & 1);
      this.pending++;
      this.bits++;
      if (this.pending === 8) {
        this.bytes.push(this.acc);
        this.acc = 0;
        this.pending = 0;
      }
    }
  }

  finish(): Uint8Array {
    if (this.pending > 0) this.bytes.push(this.acc << (8 - this.pending));
    return Uint8Array.from(this.bytes);
  }
}

interface EncodedMask {
  encoding: number;
  data: Uint8Array;
  bits: number;
}

function encodeMask(mask: boolean[]): EncodedMask {
  const runs: number[] = [];
  let value = mask[0];
  let length = 0;
  for (const bit of mask) {
    if (bit === value) {
      length++;
    } else {
      runs.push(length);
      value = bit;
      length = 1;
    }
  }
  runs.push(length);

  if (runs.length === 1) {
    return { encoding: mask[0] ? MASK_FULLY_WHITE : MASK_FULLY_BLACK, data: new Uint8Array(), bits: 0 };
  }

  const rle = new BitWriter();
  for (let run of runs) {
    if (run < LONG_RUN_MARKER) {
      rle.push(run, SHORT_RUN_BITS);
      continue;
    }
    while (run >= LONG_RUN_MAX) {
      rle.push(LONG_RUN_MARKER, SHORT_RUN_BITS);
      rle.push(LONG_RUN_MAX, LONG_RUN_BITS);
      rle.push(0, SHORT_RUN_BITS);
      run -= LONG_RUN_MAX;
    }
    rle.push(LONG_RUN_MARKER, SHORT_RUN_BITS);
    rle.push(run, LONG_RUN_BITS);
  }

  if (rle.bits <= mask.length * 0.75) {
    return { encoding: mask[0] ? MASK_RLE_FIRST_WHITE : MASK_RLE_FIRST_BLACK, data: rle.finish(), bits: rle.bits };
  }

  const bitmap = new BitWriter();
  for (const bit of mask) bitmap.push(bit ? 1 : 0, 1);
  return { encoding: MASK_BITMAP, data: bitmap.finish(), bits: mask.length };
}

function sameColor(a: Rgb, b: Rgb) {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

function encodeFrame(frame: Rgb[], previous: Rgb[] | null): Uint8Array {
  const mask = frame.map((px, i) => previous === null || !sameColor(px, previous[i]));
  const changed = frame.filter((_, i) => mask[i]);
  const encodedMask = encodeMask(mask);

  const pixels = new Uint8Array(changed.length * 3);
  changed.forEach(([r, g, b], i) => pixels.set([b, g, r], i * 3));

  const out = new Uint8Array(5 + encodedMask.data.length + pixels.length);
  const view = new DataView(out.buffer);
  view.setUint8(0, PIXELS_RAW | (encodedMask.encoding << 4));
  view.setUint16(1, encodedMask.bits, true);
  view.setUint16(3, pixels.length, true);
  out.set(encodedMask.data, 5);
  out.set(pixels, 5 + encodedMask.data.length);
  return out;
}

export function encodeAnim(width: number, height: number, fps: number, sections: Section[]): Uint8Array {
  const frames: Uint8Array[] = [];
  const ranges: { name: string; start: number; end: number }[] = [];
  let maxMaskBits = 0;
  let maxPixelBytes = 0;

  for (const section of sections) {
    const start = frames.length;
    section.frames.forEach((frame, i) => {
      if (frame.length !== width * height) throw new Error(`${section.name}: frame ${i} has the wrong size`);
      const encoded = encodeFrame(frame, i === 0 ? null : section.frames[i - 1]);
      const view = new DataView(encoded.buffer);
      maxMaskBits = Math.max(maxMaskBits, view.getUint16(1, true));
      maxPixelBytes = Math.max(maxPixelBytes, view.getUint16(3, true));
      frames.push(encoded);
    });
    ranges.push({ name: section.name, start, end: frames.length - 1 });
  }
  ranges.unshift({ name: "default", start: 0, end: frames.length - 1 });

  const names = ranges.map((r) => new TextEncoder().encode(`${r.name}\0`));
  const sectionsLength = names.reduce((sum, name) => sum + 12 + name.length, 0);
  const framesLength = frames.reduce((sum, f) => sum + f.length, 0);

  const offsets: number[] = [];
  let offset = HEADER_SIZE + sectionsLength;
  for (const frame of frames) {
    offsets.push(offset);
    offset += frame.length;
  }

  const out = new Uint8Array(offset);
  const view = new DataView(out.buffer);
  out.set(new TextEncoder().encode("bicycle1"), 0);
  view.setUint8(8, 0);
  view.setUint8(9, width);
  view.setUint8(10, height);
  view.setUint8(11, 0);
  view.setUint16(12, maxMaskBits, true);
  view.setUint16(14, maxPixelBytes, true);
  view.setUint8(16, fps);
  view.setUint8(17, 0);
  view.setUint32(18, sectionsLength, true);
  view.setUint32(22, framesLength, true);
  view.setUint32(26, ranges.length, true);
  view.setUint32(30, frames.length, true);

  let at = HEADER_SIZE;
  ranges.forEach((range, i) => {
    view.setUint32(at, range.start, true);
    view.setUint32(at + 4, range.end, true);
    view.setUint32(at + 8, offsets[range.start], true);
    out.set(names[i], at + 12);
    at += 12 + names[i].length;
  });
  for (const frame of frames) {
    out.set(frame, at);
    at += frame.length;
  }
  return out;
}
