import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8');
const feed = source.slice(source.indexOf('function ThreadFeed('), source.indexOf('function findLastMessageIndex('));

test('thread feed keeps the primary action and single execution disclosure, not duplicate patch/command cards', () => {
  assert.match(feed, /<StudioPhaseCard/);
  assert.match(feed, /<PrimaryActionCard/);
  assert.doesNotMatch(feed, /<CompactPatchCallout/);
  assert.doesNotMatch(feed, /<CompactCommandCallout/);
  assert.doesNotMatch(feed, /<CurrentStepCard/);
});
