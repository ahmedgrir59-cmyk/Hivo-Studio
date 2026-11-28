import assert from 'node:assert/strict';
import test from 'node:test';
import { chooseSessionTitle, isUsableChatTitle } from '../src/app/studio/session-titles.ts';

test('titles are drawn from the first useful user request, never error or assistant fragments', () => {
  assert.equal(chooseSessionTitle([{ role:'user', content:'اعمل آلة حاسبة بواجهة احترافية'},{role:'assistant',content:'At least one requested command failed.'}], ''), 'اعمل آلة حاسبة بواجهة احترافية');
  assert.equal(chooseSessionTitle([{role:'assistant',content:'{"status":"error"}'},{role:'user',content:'Create a professional dashboard'}], ''), 'Create a professional dashboard');
});

test('invalid candidates use a human-readable fallback', () => {
  assert.equal(isUsableChatTitle('{'), false);
  assert.equal(isUsableChatTitle('At least one requested command failed'), false);
  assert.equal(chooseSessionTitle([{role:'user',content:'{}'}], ''), 'New conversation');
});
