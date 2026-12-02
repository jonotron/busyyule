import type { DisplayDrawParams } from "@busy-app/busy-lib";
import { device } from "@shared/device";
import manifest from "./appmeta/manifest.json";

export const APP = manifest.id;

type Element = DisplayDrawParams["elements"][number];

interface Batch {
  elements: Map<string, Element>;
  sealed: boolean;
}

export class Screen {
  private queue: Batch[] = [];
  private busy = false;
  private closed = false;

  draw(elements: Element[], options: { seal?: boolean } = {}) {
    if (this.closed) return;
    let batch = this.queue[this.queue.length - 1];
    if (!batch || batch.sealed) {
      batch = { elements: new Map(), sealed: false };
      this.queue.push(batch);
    }
    for (const element of elements) batch.elements.set(element.id, element);
    if (options.seal) batch.sealed = true;
    this.flush();
  }

  close() {
    this.closed = true;
    this.queue = [];
  }

  private async flush() {
    if (this.busy) return;
    this.busy = true;
    while (!this.closed && this.queue.length > 0) {
      const batch = this.queue.shift() as Batch;
      try {
        await device.DisplayDraw({ application_name: APP, priority: 50, elements: [...batch.elements.values()] });
      } catch (err) {
        console.error(`${APP}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    this.busy = false;
  }
}
