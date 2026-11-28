import assert from 'node:assert/strict';
import test from 'node:test';
import { accessProfileDefaults } from '@hivo/protocol';
import type { AgentRuntimeSession, CommandRequest } from '@hivo/protocol';
import { canAutoRunRuntimeCommand } from '../src/lib/terminalOrchestrator';

test('auto-run accepts only fresh command requests, never executing, orphaned, unknown or terminal states',()=>{
  const session={id:'s',accessProfile:'full_access',patchProposals:[]} as AgentRuntimeSession;
  const settings=accessProfileDefaults('full_access');
  const command=(status:CommandRequest['status']):CommandRequest=>({id:'req',sessionId:'s',command:'python -V',risk:'safe',cwd:'.',status,reason:'test',createdAt:new Date().toISOString()});
  assert.equal(canAutoRunRuntimeCommand(session,command('requested'),settings),true);
  assert.equal(canAutoRunRuntimeCommand(session,command('approved'),settings),true);
  for (const status of ['executing','running','executed','failed','terminated','orphaned','blocked','denied','rejected','unknown'] as const) {
    assert.equal(canAutoRunRuntimeCommand(session,command(status),settings),false,`status=${status}`);
  }
});

// A rejected runtime acknowledgement must never re-execute the same Rust command ID.
// Only a new explicitly issued command request may be auto-executed again.
import { claimAutoRunCommandAttempt, eligibleAutoRunCommandRequests } from '../src/lib/terminalOrchestrator';

test('failed Rust callback cannot automatically execute an unchanged request twice', () => {
  const attempted = new Set<string>();
  assert.equal(claimAutoRunCommandAttempt(attempted, 'session-a', 'request-a'), true);
  // Rust may have executed the command even if reporting its result failed.
  // Re-rendering with the original requested status must not retry it.
  assert.equal(claimAutoRunCommandAttempt(attempted, 'session-a', 'request-a'), false);
  // Explicit new request ID and a different session can still execute.
  assert.equal(claimAutoRunCommandAttempt(attempted, 'session-a', 'request-b'), true);
  assert.equal(claimAutoRunCommandAttempt(attempted, 'session-b', 'request-a'), true);
});


test('an unacknowledged auto-run does not become eligible again after session refresh', () => {
  const attempted = new Set<string>();
  const settings = accessProfileDefaults('full_access');
  const request = (id: string): CommandRequest => ({ id, sessionId: 'session-a', command: 'python -V', cwd: '.', risk: 'safe', reason: 'verify', status: 'requested', createdAt: new Date().toISOString() });
  const session = {id:'session-a', accessProfile:'full_access', patchProposals:[], commandRequests:[request('request-a')]} as AgentRuntimeSession;
  assert.deepEqual(eligibleAutoRunCommandRequests(session, settings, attempted).map(({id})=>id), ['request-a']);
  assert.equal(claimAutoRunCommandAttempt(attempted, session.id, 'request-a'), true);
  // Rust performed the side effect, but runtime still returns the old requested status.
  assert.deepEqual(eligibleAutoRunCommandRequests({...session}, settings, attempted), []);
  // A new request from the provider is eligible while the old one cannot loop.
  const next = {...session, commandRequests:[request('request-a'), request('request-b')]};
  assert.deepEqual(eligibleAutoRunCommandRequests(next, settings, attempted).map(({id})=>id), ['request-b']);
});
