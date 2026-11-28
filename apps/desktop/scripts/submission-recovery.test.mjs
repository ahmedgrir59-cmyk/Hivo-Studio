import test from 'node:test';
import assert from 'node:assert/strict';
import { recoverUnsentDraft } from '../src/app/studio/submission-recovery.ts';

test('failed requests restore the submitted prompt when the composer is empty', () => {
  assert.equal(recoverUnsentDraft('', 'Create a website'), 'Create a website');
});

test('a newer unsent draft is never overwritten by the previous request', () => {
  assert.equal(recoverUnsentDraft('Now add a dashboard', 'Create a website'), 'Now add a dashboard');
});
