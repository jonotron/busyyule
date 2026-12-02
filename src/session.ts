export const MAX_LOGS = 3;

export type Stage = "burn-1" | "burn-2" | "burn-3" | "embers" | "out";

export function logTime(length: number) {
  return length / MAX_LOGS;
}

export function logsLeft(remaining: number, length: number) {
  return Math.max(1, Math.min(MAX_LOGS, Math.ceil(remaining / logTime(length))));
}

export function stageFor(remaining: number, length: number): Stage {
  if (remaining <= 0) return "out";
  if (remaining < logTime(length) / 3) return "embers";
  return `burn-${logsLeft(remaining, length)}` as Stage;
}

export function canAddLog(remaining: number, length: number) {
  return remaining > 0 && remaining <= length - logTime(length);
}

export function formatRemaining(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  const pad = (n: number) => (n < 10 ? `0${n}` : String(n));
  return `${pad(minutes)}:${pad(seconds)}`;
}
