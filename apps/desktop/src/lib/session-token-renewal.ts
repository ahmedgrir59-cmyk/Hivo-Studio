/** Schedule renewal while the existing credential is still valid. Null means do not attempt. */
export function renewalDelayMs(expiresAt: string, now = Date.now()): number | null {
  const deadline = Date.parse(expiresAt);
  if (!Number.isFinite(deadline) || deadline <= now) return null;
  return Math.max(0, Math.min(24 * 60 * 60 * 1000, deadline - now - 5 * 60 * 1000));
}
