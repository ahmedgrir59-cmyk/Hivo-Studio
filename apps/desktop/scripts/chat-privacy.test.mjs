import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ChatPrivacyLock, ChatLockError } from '../../agent-runtime/src/runtime/ChatPrivacyLock.ts';
const temp = (fn) => { const dir = mkdtempSync(path.join(os.tmpdir(), 'hivo-privacy-')); try { return fn(path.join(dir, 'registry.json')); } finally { rmSync(dir, {recursive:true, force:true}); } };
const password = 'test-only-strong-password';
test('only selected chats are protected; one password grant opens all selected chats', () => temp(file => {
  const gate = new ChatPrivacyLock(file);
  assert.equal(gate.allows('ordinary'), true);
  assert.throws(() => gate.protect('secret', 'short'), ChatLockError);
  gate.protect('secret', password); gate.protect('other');
  assert.equal(gate.status().unlocked, true);
  gate.relock(); assert.equal(gate.allows('secret'), false); assert.equal(gate.allows('other'), false); assert.equal(gate.allows('ordinary'), true);
  assert.throws(() => gate.remove('secret'), ChatLockError);
  gate.unlock(password); assert.equal(gate.allows('secret'), true); assert.equal(gate.allows('other'), true);
}));
test('restart discards grant; registry persists salted verifier and never password', () => temp(file => {
  const gate = new ChatPrivacyLock(file); gate.protect('secret', password);
  const raw = readFileSync(file, 'utf8'); assert.ok(!raw.includes(password)); assert.ok(!raw.includes('unlocked'));
  const newGate = new ChatPrivacyLock(file); assert.equal(newGate.allows('secret'), false); assert.equal(newGate.allows('ordinary'), true);
  assert.throws(() => newGate.unlock('wrong-password'), e => e.status === 403);
  newGate.unlock(password); newGate.remove('secret'); newGate.relock();
  assert.equal(new ChatPrivacyLock(file).allows('secret'), true);
}));
test('repeated wrong passwords are throttled; a correct password works after cooldown', () => temp(file => {
  let clock = 1000; const gate = new ChatPrivacyLock(file, () => clock); gate.protect('secret', password); gate.relock();
  for(let i=0;i<5;i++) assert.throws(() => gate.unlock('wrong-password'), e=> e.status===403);
  assert.throws(() => gate.unlock(password), e=>e.status===429); assert.equal(gate.allows('secret'),false);
  clock += 30001; gate.unlock(password); assert.equal(gate.allows('secret'),true);
}));
test('malformed registry fails closed and invalid ids cannot be stored', () => temp(file => {
  const gate = new ChatPrivacyLock(file); assert.throws(() => gate.protect('../other', password), ChatLockError);
  writeFileSync(file, '{oops'); assert.throws(() => new ChatPrivacyLock(file));
}));
test('source contracts: restore, export, snapshots and runtime session routes use privacy gate', () => {
  const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
  const app = read('../src/app/App.tsx'); const native = read('../src-tauri/src/commands/sessions.rs'); const server = read('../../agent-runtime/src/server.ts');
  assert.match(app, /async function restoreRecentSessionById[\s\S]{0,350}privacy\.refresh\(\)/);
  assert.match(app, /async function handleShareChat[\s\S]{0,350}privacy\.refresh\(\)/);
  assert.match(app, /if \(currentChatLocked\) return/);
  assert.match(native, /pub async fn get_saved_runtime_session[\s\S]{0,350}ensure_chat_access/);
  assert.match(server, /app\.addHook\("preHandler"[\s\S]{0,400}!chatLock\.allows/);
  assert.match(server, /app\.addHook\("onSend"/);
  assert.match(server, /if \(!chatLock\.allows\(id\)\) \{ reply\.raw\.end\(\); return; \}/);
});
