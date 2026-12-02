import { device } from "@shared/device";
import { APP, Screen } from "./screen.ts";
import { canAddLog, formatRemaining, logTime, logsLeft, MAX_LOGS, stageFor, type Stage } from "./session.ts";

const MINUTE = 60_000;
const DEFAULT_MINUTES = 25;
const TICK_MS = 1000;

const METER_FULL = 12;
const METER_IDLE_MS = 700;
const METER_DECAY_MS = 150;
const METER_X = 43;
const METER_WIDTH = 27;

const FIRE = "animations/fire.anim";
const TIME_X = 56;
const TIME_Y = 7;

const WARM = "#FFD08AFF";
const DIM = "#FFD08A80";
const EMBER = "#FF8A10FF";
const GREY = "#80706AFF";
const TRACK = "#3A2418FF";
const HIDDEN = "#00000000";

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

async function deviceClockOffset(): Promise<number> {
  try {
    const before = Date.now();
    const { timestamp } = await device.TimeGet();
    const after = Date.now();
    const deviceMs = Date.parse(timestamp);
    return Number.isNaN(deviceMs) ? 0 : deviceMs + 500 - (before + after) / 2;
  } catch {
    return 0;
  }
}

function main(): void {
  const screen = new Screen();

  let length = DEFAULT_MINUTES * MINUTE;
  let remaining = length;
  let endsAt = 0;
  let clockOffset = 0;
  let mode: Mode = "ready";
  let stage: Stage = "burn-3";

  let meter = 0;
  let lastTurn = 0;
  let tick: ReturnType<typeof setInterval> | undefined;
  let decay: ReturnType<typeof setInterval> | undefined;

  const fire = (section: string, loop: boolean, queued = false) => ({
    id: "fire",
    type: "animation" as const,
    path: FIRE,
    section,
    loop,
    await_previous_end: queued,
    x: 0,
    y: 0,
  });

  const clock = (text: string, color: string) => ({
    id: "clock",
    type: "text" as const,
    text,
    font: "small" as const,
    color,
    x: TIME_X,
    y: TIME_Y,
    align: "center" as const,
  });

  const countdown = (visible: boolean) => ({
    id: "countdown",
    type: "countdown" as const,
    timestamp: String(Math.round((endsAt + clockOffset) / 1000)),
    direction: "time_left" as const,
    show_hours: "when_non_zero" as const,
    color: visible ? WARM : HIDDEN,
    x: TIME_X,
    y: TIME_Y,
    align: "center" as const,
  });

  const bar = () => {
    const full = meter >= METER_FULL;
    const width = Math.max(1, Math.round((meter / METER_FULL) * METER_WIDTH));
    const color = meter === 0 ? HIDDEN : full && !canAddLog(remaining, length) ? GREY : EMBER;
    return {
      id: "meter",
      type: "rectangle" as const,
      z_index: 2,
      x: METER_X,
      y: 13,
      width,
      height: 2,
      border_width: 0,
      fill: "solid" as const,
      fill_colors: [color],
    };
  };

  const track = (visible: boolean) => ({
    id: "track",
    type: "rectangle" as const,
    z_index: 1,
    x: METER_X,
    y: 13,
    width: METER_WIDTH,
    height: 2,
    border_width: 0,
    fill: "solid" as const,
    fill_colors: [visible ? TRACK : HIDDEN],
  });

  const showText = (text: string, color: string) => [clock(text, color), countdown(false)];
  const showCountdown = () => [clock("00:00", HIDDEN), countdown(true)];

  const left = () => (mode === "burning" ? Math.max(0, endsAt - Date.now()) : remaining);

  function startTick() {
    if (tick === undefined) tick = setInterval(onTick, TICK_MS);
  }

  function stopTick() {
    if (tick !== undefined) clearInterval(tick);
    tick = undefined;
  }

  function stopDecay() {
    if (decay !== undefined) clearInterval(decay);
    decay = undefined;
  }

  function ready() {
    mode = "ready";
    remaining = length;
    meter = 0;
    stopTick();
    stopDecay();
    screen.draw([fire(`rest-${MAX_LOGS}`, true), ...showText(formatRemaining(length), DIM), track(false), bar()]);
  }

  function burn() {
    mode = "burning";
    endsAt = Date.now() + remaining;
    stage = stageFor(remaining, length);
    const logs = logsLeft(remaining, length);
    screen.draw([fire(`flare-${logs}`, false), ...showCountdown(), track(true), bar()], { seal: true });
    screen.draw([fire(stage, true, true)]);
    startTick();
  }

  function pause() {
    remaining = left();
    mode = "paused";
    stopTick();
    screen.draw([fire(`rest-${logsLeft(remaining, length)}`, true), ...showText(formatRemaining(remaining), DIM)]);
  }

  function burnOut() {
    mode = "out";
    remaining = 0;
    meter = 0;
    stopTick();
    stopDecay();
    screen.draw([fire("out", false), ...showText("done", WARM), track(false), bar()], { seal: true });
    screen.draw([fire("dark", true, true)]);
    device.AudioPlay({ application_name: APP, path: "sounds/done.snd" }).catch(() => undefined);
  }

  function onTick() {
    const now = left();
    if (now <= 0) {
      burnOut();
      return;
    }
    const next = stageFor(now, length);
    if (next !== stage) {
      stage = next;
      screen.draw([fire(stage, true, true)]);
    }
  }

  function addLog() {
    meter = 0;
    endsAt += logTime(length);
    remaining = left();
    stage = stageFor(remaining, length);
    screen.draw([fire(`add-${logsLeft(remaining, length)}`, false), countdown(true), bar()], { seal: true });
    screen.draw([fire(stage, true, true)]);
  }

  function onDecay() {
    if (Date.now() - lastTurn < METER_IDLE_MS) return;
    meter -= 1;
    if (meter <= 0) {
      meter = 0;
      stopDecay();
    }
    screen.draw([bar()]);
  }

  function onTurn() {
    if (mode !== "burning") return;
    lastTurn = Date.now();
    meter = Math.min(METER_FULL, meter + 1);
    if (meter >= METER_FULL && canAddLog(left(), length)) {
      addLog();
      return;
    }
    screen.draw([bar()]);
    if (decay === undefined) decay = setInterval(onDecay, METER_DECAY_MS);
  }

  function onStart() {
    if (mode === "burning") pause();
    else if (mode === "out") ready();
    else burn();
  }

  async function start() {
    clockOffset = await deviceClockOffset();
    length = (await loadMinutes()) * MINUTE;
    if (mode === "ready") ready();
  }

  let stopped = false;
  const unbind = listen("input", (event) => {
    if (stopped) return;
    if (event.key === "encoder") {
      onTurn();
      return;
    }
    if (event.action !== "short") return;
    if (event.key === "start") onStart();
    if (event.key === "back") {
      stopped = true;
      stopTick();
      stopDecay();
      screen.close();
      setTimeout(unbind, 0);
    }
  });

  start().catch((err) => console.error(`${APP}: ${err instanceof Error ? err.message : String(err)}`));
}

main();
