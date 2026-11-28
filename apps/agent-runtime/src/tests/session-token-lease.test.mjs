import assert from 'node:assert/strict';
import test from 'node:test';
import { renewLease, validateLease } from '../runtime/SessionTokenLease.ts';
import { createHash } from 'node:crypto';
const hash = t => createHash('sha256').update(t).digest('hex');

test('a live session token renews securely and old token gets only a short request grace window', () => {
  const now = 1_700_000_000_000;
  const initial = {tokenHash: hash('original'), expiresAt: new Date(now + 600_000).toISOString()};
  const rotated = renewLease(initial, 'original', now);
  assert.notEqual(rotated.token, 'original');
  assert.equal(validateLease(rotated.record, rotated.token, now + 1000), 'ok');
  assert.equal(validateLease(rotated.record, 'original', now + 1000), 'ok');
  assert.equal(validateLease(rotated.record, 'original', now + 90_000), 'unauthorized');
  assert.equal(validateLease(rotated.record, 'a stranger', now + 1000), 'unauthorized');
  assert.ok(Date.parse(rotated.expiresAt) > now + 60 * 60 * 1000);
});

test('a stale or unknown token cannot renew credentials or reactivate an expired session', () => {
  const now = 1_700_000_000_000;
  const initial = {tokenHash: hash('original'), expiresAt: new Date(now - 1).toISOString()};
  assert.equal(validateLease(initial, 'original', now), 'token_expired');
  assert.throws(() => renewLease(initial, 'original', now), /token_expired/);
  assert.throws(() => renewLease({...initial, expiresAt: new Date(now + 5000).toISOString()}, 'bad', now), /unauthorized/);
});
