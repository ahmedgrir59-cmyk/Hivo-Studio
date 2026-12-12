const LEVELS = [.5, .67, .8, .9, 1, 1.1, 1.25, 1.5, 1.75, 2] as const;
export function clampZoom(value: number): number { return Number.isFinite(value) ? Math.max(.5, Math.min(2, value)) : 1; }
export function parseZoom(value: string | null): number { return value?.trim() ? clampZoom(Number(value)) : 1; }
export function stepZoom(value: number, dir: 1 | -1): number {
  const current = clampZoom(value);
  return dir === 1 ? LEVELS.find(level => level > current) ?? 2 : [...LEVELS].reverse().find(level => level < current) ?? .5;
}

/** Small trackpad deltas accumulate within one gesture; one physical wheel notch is one step. */
export function consumeZoomWheel(remainder: number, lastAt: number, at: number, deltaY: number, deltaMode: number): { remainder: number; direction: 1 | -1 | 0 } {
  const delta = deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? 100 : 1);
  if (!Number.isFinite(delta) || delta === 0) return { remainder: 0, direction: 0 };
  if (at - lastAt > 220 || at < lastAt || Math.sign(delta) !== Math.sign(remainder)) remainder = 0;
  const total = remainder + delta;
  return Math.abs(total) >= 24 ? { remainder: 0, direction: total < 0 ? 1 : -1 } : { remainder: total, direction: 0 };
}
