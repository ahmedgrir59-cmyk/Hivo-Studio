import assert from 'node:assert/strict';
import test from 'node:test';
import { topicIconKey } from '../src/app/studio/topic-icons.ts';

test('project and chat identity icons follow actual topics, not the same generic folder', () => {
  assert.equal(topicIconKey('آلة حاسبة', 'project'), 'calculator');
  assert.equal(topicIconKey('Hospital management system', 'chat'), 'hospital');
  assert.equal(topicIconKey('إصلاح الأخطاء في التطبيق', 'chat'), 'debug');
  assert.equal(topicIconKey('UI design ideas', 'chat'), 'design');
  assert.equal(topicIconKey('Unknown title', 'chat'), 'chat');
  assert.equal(topicIconKey('Unknown title', 'project'), 'project');
});
