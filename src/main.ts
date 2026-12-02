import { device } from "@shared/device";
import { added, freeSlot, logCount, MAX_LOGS, settled, type Stack } from "./hearth.ts";
import { HIDDEN_XPM, incomingLog, STEPS } from "./incoming.ts";
import { APP, Screen } from "./screen.ts";
import { fireSection, settleSection } from "./sections.ts";
import { canAddLog, cool, fuelLeft, levelFor, pileFor, STOKE } from "./session.ts";

const MINUTE = 60_000;
const DEFAULT_MINUTES = 25;
const TICK_MS = 1000;

const SLIDE_IDLE_MS = 500;
const SLIDE_BACK_MS = 120;
const BLOCKED_STEPS = 2;

const FIRE = "animations/fire.anim";
const PAUSED_OPACITY = 45;
const LIT_HEAT = 1;
const RESUMED_HEAT = 0.6;

type Mode = "ready" | "burning" | "paused" | "out";

async function loadMinutes(): Promise<number> {
  try {
    const { values } = await device.AppsSettingsGet({ app_id: APP });
    const minutes = Number((values as Record<string, unknown> | undefined)?.session_minutes);
    return minutes > 0 ? minutes : DEFAULT_MINUTES;
  } catch {
    return DEFAULT_MINUTES;
  }
}

function main(): void {
  const screen = new Screen();

  let length = DEFAULT_MINUTES * MINUTE;
  let remaining = length;
  let endsAt = 0;
  let mode: Mode = "ready";
  let stack: Stack = "3";

  let heat = 0;
  let cooledAt = 0;
  let shown = "";

  let step = 0;
  let turnedAt = 0;
  let tick: ReturnType<typeof setInterval> | undefined;
  let slide: ReturnType<typeof setInterval> | undefined;

  const left = () => (mode === "burning" ? Math.max(0, endsAt - Date.now()) : remaining);
  const fuel = () => fuelLeft(left(), length);

  const fire = (section: string, loop = true, queued = false, opacity = 100) => ({
    id: "fire",
    type: "animation" as const,
    path: FIRE,
    section,
    loop,
    await_previous_end: queued,
    opacity,
    x: 0,
    y: 0,
  });

  const incoming = (data: string, x = 0, y = 0) => ({
    id: "incoming",
    type: "xpmbitmap" as const,
    data,
    x,
    y,
    z_index: 5,
  });

  function burningSection(level = levelFor(heat)) {
    return fireSection(stack, pileFor(fuel()).size, level);
  }

  function showFire(queued = false) {
    const section = burningSection();
    if (section === shown) return;
    shown = section;
    screen.draw([fire(section, true, queued)]);
  }

  function stopTimers() {
    if (tick !== undefined) clearInterval(tick);
    if (slide !== undefined) clearInterval(slide);
    tick = undefined;
    slide = undefined;
  }

  function hideIncoming() {
    step = 0;
    if (slide !== undefined) clearInterval(slide);
    slide = undefined;
    screen.draw([incoming(HIDDEN_XPM)]);
  }

  function ready() {
    mode = "ready";
    stack = "3";
    remaining = length;
    shown = "laid";
    stopTimers();
    screen.draw([fire("laid"), incoming(HIDDEN_XPM)]);
  }

  function burn(startHeat: number) {
    mode = "burning";
    endsAt = Date.now() + remaining;
    heat = Math.max(heat, startHeat);
    cooledAt = Date.now();
    showFire();
    if (tick === undefined) tick = setInterval(onTick, TICK_MS);
  }

  function pause() {
    remaining = left();
    mode = "paused";
    stopTimers();
    step = 0;
    shown = "paused";
    screen.draw([fire(burningSection(0), true, false, PAUSED_OPACITY), incoming(HIDDEN_XPM)]);
  }

  function burnOut() {
    mode = "out";
    remaining = 0;
    heat = 0;
    shown = "ash";
    stopTimers();
    step = 0;
    screen.draw([fire("out", false), incoming(HIDDEN_XPM)], { seal: true });
    screen.draw([fire("ash", true, true)]);
    device.AudioPlay({ application_name: APP, path: "sounds/done.snd" }).catch(() => undefined);
  }

  function onTick() {
    const now = Date.now();
    heat = cool(heat, (now - cooledAt) / 1000);
    cooledAt = now;
    if (left() <= 0) {
      burnOut();
      return;
    }
    if (pileFor(fuel()).logs < logCount(stack)) {
      screen.draw([fire(settleSection(stack), false)], { seal: true });
      stack = settled(stack);
      shown = "";
    }
    showFire(true);
  }

  function stoke() {
    heat = Math.min(1, heat + STOKE);
    showFire();
  }

  function drawIncoming() {
    const slot = logCount(stack) >= MAX_LOGS ? MAX_LOGS - 1 : freeSlot(stack);
    const log = step > 0 ? incomingLog(slot, step) : null;
    screen.draw([log ? incoming(log.data, log.x, log.y) : incoming(HIDDEN_XPM)]);
  }

  function land() {
    hideIncoming();
    endsAt += length / MAX_LOGS;
    stack = added(stack);
    heat = Math.min(1, heat + STOKE * 4);
    shown = "";
    showFire();
  }

  function onSlide() {
    if (Date.now() - turnedAt < SLIDE_IDLE_MS) return;
    step -= 1;
    if (step <= 0) {
      hideIncoming();
      return;
    }
    drawIncoming();
  }

  function feed() {
    turnedAt = Date.now();
    const limit = canAddLog(fuel()) ? STEPS : BLOCKED_STEPS;
    step = Math.min(limit, step + 1);
    if (step >= STEPS) {
      land();
      return;
    }
    drawIncoming();
    if (slide === undefined) slide = setInterval(onSlide, SLIDE_BACK_MS);
  }

  function onStart() {
    if (mode === "burning") pause();
    else if (mode === "paused") burn(RESUMED_HEAT);
    else if (mode === "ready") burn(LIT_HEAT);
    else ready();
  }

  async function start() {
    length = (await loadMinutes()) * MINUTE;
    if (mode === "ready") ready();
  }

  let stopped = false;
  const unbind = listen("input", (event) => {
    if (stopped) return;
    if (event.key === "encoder") {
      if (mode !== "burning") return;
      if (event.delta < 0) stoke();
      else feed();
      return;
    }
    if (event.action !== "short") return;
    if (event.key === "start") onStart();
    if (event.key === "back") {
      stopped = true;
      stopTimers();
      screen.close();
      setTimeout(unbind, 0);
    }
  });

  start().catch((err) => console.error(`${APP}: ${err instanceof Error ? err.message : String(err)}`));
}

main();
