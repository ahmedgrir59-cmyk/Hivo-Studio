import assert from 'node:assert/strict';
import test from 'node:test';
import { renewalDelayMs } from '../src/lib/session-token-renewal.ts';

test('renew before two-hour expiration; avoid continuous polling', () => {
  const now = 1_700_000_000_000;
  assert.equal(renewalDelayMs(new Date(now + 2 * 60 * 60_000).toISOString(), now), 115 * 60_000);
  assert.equal(renewalDelayMs(new Date(now + 2 * 60_000).toISOString(), now), 0);
});

test('bad or expired leases cannot trigger a renewal storm', () => {
  const now = 1_700_000_000_000;
  assert.equal(renewalDelayMs('invalid', now), null);
  assert.equal(renewalDelayMs(new Date(now - 1).toISOString(), now), null);
});
