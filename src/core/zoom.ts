/** Window zoom steps (PRD V-5), like a browser's: 50 % … 200 %. */
export const ZOOM_LEVELS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2] as const;

/** The next zoom step up (`dir` 1) or down (-1) from `current`, which may lie between steps. */
export function stepZoom(current: number, dir: 1 | -1): number {
  if (dir > 0) return ZOOM_LEVELS.find((z) => z > current + 0.001) ?? ZOOM_LEVELS[ZOOM_LEVELS.length - 1];
  return [...ZOOM_LEVELS].reverse().find((z) => z < current - 0.001) ?? ZOOM_LEVELS[0];
}

/** A stored zoom, or 1 when it is missing or out of range. */
export function parseZoom(raw: string): number | undefined {
  const z = Number(raw);
  return Number.isFinite(z) && z >= ZOOM_LEVELS[0] && z <= ZOOM_LEVELS[ZOOM_LEVELS.length - 1] ? z : undefined;
}

/** Which zoom key a Ctrl key press is: +, -, 0 (main row or number pad), or none. */
export function zoomKey(e: { key: string; code: string }): 1 | -1 | 0 | null {
  if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd' || e.code === 'Equal') return 1;
  if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract' || e.code === 'Minus') return -1;
  if (e.key === '0' || e.code === 'Numpad0' || e.code === 'Digit0') return 0;
  return null;
}
