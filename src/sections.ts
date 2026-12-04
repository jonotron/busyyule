export const LEVELS = 4;

export function fireSection(logs: number, size: number, level: number) {
  return `fire-${logs}-${size}-${level}`;
}

export function catchSection(logs: number, size: number) {
  return `catch-${logs}-${size}`;
}

export function settleSection(logs: number, level: number) {
  return `settle-${logs}-${level}`;
}
