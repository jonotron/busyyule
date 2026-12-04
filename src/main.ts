import { device } from "@shared/device";
import {
  burningLog,
  CHAR_BY_SIZE,
  LOG_SIZES,
  MAX_LOGS,
  pileLogs,
  SETTLE_FRAMES,
  settlingLog,
  SLOTS,
  START_LOGS,
} from "./hearth.ts";
import { charForAge, embers } from "./embers.ts";
import { incomingLog, STEPS } from "./incoming.ts";
import { ENTER_STEPS, nextSpot, poker, TIP_Y, type PokerPose } from "./poker.ts";
import { APP, Screen } from "./screen.ts";
import { catchSection, fireSection, settleSection } from "./sections.ts";
import { SPARK_MS, sparkBurst } from "./sparks.ts";
import { CATCH_HEAT, canAddLog, cool, fuelLeft, levelFor, pileFor, POKE } from "./session.ts";
import { HIDDEN_XPM, type Sprite } from "./xpm.ts";

const MINUTE = 60_000;
const DEFAULT_LOG_MINUTES = 10;
const TICK_MS = 1000;

const SLIDE_IDLE_MS = 500;
const SLIDE_BACK_MS = 120;
const BLOCKED_STEPS = 2;

const POKER_STEP_MS = 90;
const JAB_MS = 160;
const POKER_IDLE_MS = 3000;

const FIRE = "animations/fire.anim";
const SETTLE_MS = 100;
const CRACKLE_CLIPS = 6;
const CRACKLE_GAP_MS = [9000, 6000, 3500, 2000];
const PAUSED_OPACITY = 45;
const LIT_HEAT = 0.65;
const RESUMED_HEAT = 0.5;

type Mode = "ready" | "burning" | "paused" | "out";

interface Settings {
  logMinutes: number;
  crackle: boolean;
}

async function loadSettings(): Promise<Settings> {
  try {
    const { values } = await device.AppsSettingsGet({ app_id: APP });
    const v = (values ?? {}) as Record<string, unknown>;
    const minutes = Number(v.log_minutes);
    return {
      logMinutes: minutes > 0 ? minutes : DEFAULT_LOG_MINUTES,
      crackle: v.crackle !== false && v.crackle !== "false",
    };
  } catch {
    return { logMinutes: DEFAULT_LOG_MINUTES, crackle: true };
  }
}

function main(): void {
  const screen = new Screen();

  let logLength = DEFAULT_LOG_MINUTES * MINUTE;
  let remaining = START_LOGS * logLength;
  let endsAt = 0;
  let mode: Mode = "ready";
  let logs = START_LOGS;

  let heat = 0;
  let cooledAt = 0;
  let shown = "";

  let step = 0;
  let turnedAt = 0;
  let tick: ReturnType<typeof setInterval> | undefined;
  let slide: ReturnType<typeof setInterval> | undefined;

  let pokerPhase: "away" | "entering" | "in" | "leaving" = "away";
  let pokerOut = ENTER_STEPS;
  let pokedAt = 0;
  let pokerTimer: ReturnType<typeof setTimeout> | undefined;
  let spot = 36;
  let sparkFrames: (Sprite | null)[] = [];
  let sparkTimer: ReturnType<typeof setTimeout> | undefined;
  let added: number[] = [];
  let bedSeed = 0;
  let settling: ReturnType<typeof setTimeout> | undefined;
  let crackleOn = true;
  let crackleTimer: ReturnType<typeof setTimeout> | undefined;
  let pausedAt = 0;
  let shownEmbers = "";

  const left = () => (mode === "burning" ? Math.max(0, endsAt - Date.now()) : remaining);
  const fuel = () => fuelLeft(left(), logLength);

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

  const overlay = (id: string, z: number, s: Sprite | null) => ({
    id,
    type: "xpmbitmap" as const,
    data: s ? s.data : HIDDEN_XPM,
    x: s ? s.x : 0,
    y: s ? s.y : 0,
    z_index: z,
  });
  const incoming = (s: Sprite | null) => overlay("incoming", 5, s);
  const pokerEl = (pose: PokerPose | null) => overlay("poker", 6, pose ? poker(pose, spot) : null);
  const sparksEl = (s: Sprite | null) => overlay("sparks", 7, s);
  const emberSlots = [0, 1, 2, 3];

  function logChar(slot: number, size: number) {
    if (slot >= logs || added[slot] === undefined) return 0;
    const aged = charForAge(Date.now() - added[slot], logLength);
    return slot === 0 && size < LOG_SIZES ? Math.max(aged, CHAR_BY_SIZE[size]) : aged;
  }

  function emberElements(level: number, force = false) {
    if (settling !== undefined) return [];
    const size = pileFor(fuel()).size;
    const chars = emberSlots.map((slot) => logChar(slot, size));
    const key = `${chars.join(",")}|${level}|${logs}|${size}|${bedSeed}`;
    if (key === shownEmbers && !force) return [];
    shownEmbers = key;
    const pile = pileLogs(logs, size);
    return emberSlots.map((slot, i) =>
      overlay(
        `embers-${slot}`,
        2,
        slot === 0
          ? embers(burningLog(size), bedSeed, chars[i], level)
          : embers(SLOTS[slot], slot, chars[i], level, pile),
      ),
    );
  }

  function settle(from: number, char: number, seed: number, frame = 0) {
    const level = levelFor(heat);
    screen.draw([overlay("embers-0", 2, embers(settlingLog(from, frame), seed, char, level))]);
    if (frame + 1 < SETTLE_FRAMES) {
      settling = setTimeout(() => settle(from, char, seed, frame + 1), SETTLE_MS);
      return;
    }
    settling = undefined;
    showFire();
  }

  function burningSection(level = levelFor(heat)) {
    return fireSection(logs, pileFor(fuel()).size, level);
  }

  function showFire(queued = false) {
    const section = burningSection();
    const glowing = emberElements(levelFor(heat));
    if (section === shown) {
      if (glowing.length) screen.draw(glowing);
      return;
    }
    shown = section;
    screen.draw([fire(section, true, queued), ...glowing]);
  }

  function stopSlide() {
    if (slide !== undefined) clearInterval(slide);
    slide = undefined;
  }

  function stopPoker() {
    if (pokerTimer !== undefined) clearTimeout(pokerTimer);
    pokerTimer = undefined;
    pokerPhase = "away";
    pokerOut = ENTER_STEPS;
    if (sparkTimer !== undefined) clearTimeout(sparkTimer);
    sparkTimer = undefined;
    sparkFrames = [];
  }

  function crackle() {
    crackleTimer = undefined;
    if (!crackleOn || mode !== "burning") return;
    const clip = Math.floor(Math.random() * CRACKLE_CLIPS);
    device.AudioPlay({ application_name: APP, path: `sounds/crackle-${clip}.snd` }).catch(() => undefined);
    const gap = CRACKLE_GAP_MS[levelFor(heat)];
    crackleTimer = setTimeout(crackle, gap * (0.4 + Math.random() * 1.2));
  }

  function stopCrackle() {
    if (crackleTimer === undefined) return;
    clearTimeout(crackleTimer);
    crackleTimer = undefined;
    device.AudioStop().catch(() => undefined);
  }

  function stopTimers() {
    if (tick !== undefined) clearInterval(tick);
    tick = undefined;
    if (settling !== undefined) clearTimeout(settling);
    settling = undefined;
    stopCrackle();
    stopSlide();
    stopPoker();
  }

  const hidden = () => [incoming(null), pokerEl(null), sparksEl(null)];

  function ready() {
    mode = "ready";
    logs = START_LOGS;
    remaining = START_LOGS * logLength;
    heat = 0;
    step = 0;
    shown = "laid";
    added = [];
    bedSeed = 0;
    stopTimers();
    screen.draw([fire("laid"), ...hidden(), ...emberElements(0, true)]);
  }

  function burn(startHeat: number) {
    if (mode === "ready") added = [Date.now(), Date.now()];
    else if (mode === "paused") added = added.map((t) => t + Date.now() - pausedAt);
    mode = "burning";
    endsAt = Date.now() + remaining;
    heat = Math.max(heat, startHeat);
    cooledAt = Date.now();
    showFire();
    if (tick === undefined) tick = setInterval(onTick, TICK_MS);
    if (crackleTimer === undefined) crackleTimer = setTimeout(crackle, CRACKLE_GAP_MS[levelFor(heat)] * Math.random());
  }

  function pause() {
    remaining = left();
    mode = "paused";
    pausedAt = Date.now();
    stopTimers();
    step = 0;
    shown = "paused";
    screen.draw([fire(burningSection(0), true, false, PAUSED_OPACITY), ...hidden(), ...emberElements(0, true)]);
  }

  function burnOut() {
    mode = "out";
    remaining = 0;
    heat = 0;
    shown = "ash";
    stopTimers();
    step = 0;
    added = [];
    screen.draw([fire("out", false), ...hidden(), ...emberElements(0, true)], { seal: true });
    screen.draw([fire("ash", true, true)]);
  }

  function onTick() {
    const now = Date.now();
    heat = cool(heat, (now - cooledAt) / 1000);
    cooledAt = now;
    if (left() <= 0) {
      burnOut();
      return;
    }
    if (pileFor(fuel()).logs < logs) {
      const from = logs;
      const char = logChar(logs - 1, LOG_SIZES);
      added = [added[logs - 1], ...added.slice(1, logs - 1)];
      logs -= 1;
      screen.draw([fire(settleSection(from, levelFor(heat)), false), overlay(`embers-${from - 1}`, 2, null)], {
        seal: true,
      });
      shown = "";
      if (settling !== undefined) clearTimeout(settling);
      settling = undefined;
      bedSeed = from - 1;
      settle(from, char, bedSeed);
    }
    showFire(true);
  }

  function drawPoker(pose: PokerPose | null) {
    screen.draw([pokerEl(pose)]);
  }

  function sparkStep() {
    sparkTimer = undefined;
    if (mode !== "burning") return;
    const frame = sparkFrames.shift();
    screen.draw([sparksEl(frame ?? null)]);
    if (frame !== undefined) sparkTimer = setTimeout(sparkStep, SPARK_MS);
  }

  function sparkle() {
    sparkFrames = sparkBurst(spot - 1, TIP_Y - 2, Math.random);
    if (sparkTimer === undefined) sparkStep();
  }

  function pokerStep() {
    pokerTimer = undefined;
    if (mode !== "burning") return;
    if (pokerPhase === "entering") {
      pokerOut -= 1;
      if (pokerOut <= 0) {
        pokerPhase = "in";
        sparkle();
      }
    } else if (pokerPhase === "in") {
      const idle = Date.now() - pokedAt;
      if (idle < POKER_IDLE_MS) {
        drawPoker({ jab: false });
        pokerTimer = setTimeout(pokerStep, POKER_IDLE_MS - idle);
        return;
      }
      pokerPhase = "leaving";
    }
    if (pokerPhase === "leaving") {
      pokerOut += 1;
      if (pokerOut > ENTER_STEPS) {
        stopPoker();
        drawPoker(null);
        return;
      }
    }
    drawPoker(pokerPhase === "in" ? { jab: true } : { out: pokerOut / ENTER_STEPS });
    pokerTimer = setTimeout(pokerStep, pokerPhase === "in" ? JAB_MS : POKER_STEP_MS);
  }

  function poke() {
    pokedAt = Date.now();
    if (crackleOn) {
      if (crackleTimer !== undefined) clearTimeout(crackleTimer);
      crackle();
    }
    heat = Math.min(1, heat + POKE);
    showFire();
    if (pokerPhase === "entering") return;
    if (pokerTimer !== undefined) clearTimeout(pokerTimer);
    if (pokerPhase === "in") {
      spot = nextSpot(spot, Math.random);
      drawPoker({ jab: true });
      sparkle();
      pokerTimer = setTimeout(pokerStep, JAB_MS);
      return;
    }
    if (pokerPhase === "away") spot = nextSpot(spot, Math.random);
    pokerPhase = "entering";
    pokerStep();
  }

  function drawIncoming() {
    screen.draw([incoming(step > 0 ? incomingLog(logs, step) : null)]);
  }

  function land() {
    stopSlide();
    step = 0;
    const size = pileFor(fuel()).size;
    endsAt += logLength;
    added[logs] = Date.now();
    logs = Math.min(MAX_LOGS, logs + 1);
    heat = Math.min(1, heat + CATCH_HEAT);
    screen.draw([incoming(null), fire(catchSection(logs, size), false)], { seal: true });
    shown = burningSection();
    screen.draw([fire(shown, true, true)]);
  }

  function onSlide() {
    if (Date.now() - turnedAt < SLIDE_IDLE_MS) return;
    step -= 1;
    if (step <= 0) {
      step = 0;
      stopSlide();
    }
    drawIncoming();
  }

  function turn(delta: number) {
    turnedAt = Date.now();
    const limit = canAddLog(fuel()) ? STEPS : BLOCKED_STEPS;
    step = Math.max(0, Math.min(limit, step + delta));
    if (step >= STEPS) {
      land();
      return;
    }
    drawIncoming();
    if (step > 0 && slide === undefined) slide = setInterval(onSlide, SLIDE_BACK_MS);
  }

  function onStart() {
    if (mode === "burning") pause();
    else if (mode === "paused") burn(RESUMED_HEAT);
    else if (mode === "ready") burn(LIT_HEAT);
    else ready();
  }

  async function start() {
    const settings = await loadSettings();
    logLength = settings.logMinutes * MINUTE;
    crackleOn = settings.crackle;
    if (mode === "ready") ready();
  }

  let stopped = false;
  const unbind = listen("input", (event) => {
    if (stopped) return;
    if (event.key === "encoder") {
      if (mode === "burning") turn(event.delta);
      return;
    }
    if (event.action !== "short") return;
    if (event.key === "ok" && mode === "burning") poke();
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
