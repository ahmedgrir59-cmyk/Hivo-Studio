import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildServer } from '../server.js';
import { loadConfig } from '../config.js';

test('command approval requires session authentication, request identity and runnable status', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'hivo-authorize-command-'));
  const server = await buildServer({ ...loadConfig(), storageDir: root });
  try {
    const session = await server.sessionManager.createSession({
      workspacePath: root, mode: 'real_provider',
      userPrompt: 'Verify project', accessProfile: 'default_permissions',
      sessionToken: 'token-test-only',
    });
    await server.sessionManager.addCommandRequest(session.id, {
      id: 'cmd_verify', sessionId: session.id,
      command: 'git status', cwd: root, risk: 'safe',
      status: 'requested', reason: 'validation', createdAt: new Date().toISOString()
    });
    const target = `/sessions/${session.id}/commands/cmd_verify/approve`;
    const unauthorized = await server.app.inject({ method: 'POST', url: target });
    assert.equal(unauthorized.statusCode, 401);
    assert.equal(server.sessionManager.getSession(session.id)?.commandRequests[0]?.status, 'requested');
    const missing = await server.app.inject({ method: 'POST', url: target.replace('cmd_verify', 'cmd_different'), headers: {'x-hivo-session-token': 'token-test-only'} });
    assert.equal(missing.statusCode, 409);
    const approved = await server.app.inject({ method: 'POST', url: target, headers: {'x-hivo-session-token': 'token-test-only'} });
    assert.equal(approved.statusCode, 200);
    assert.equal(approved.json().commandRequests[0].status, 'approved');
    const replay = await server.app.inject({ method: 'POST', url: target, headers: {'x-hivo-session-token': 'token-test-only'} });
    assert.equal(replay.statusCode, 200, 'an already approved request can be acknowledged without creating a new execution');
    await server.sessionManager.updateSession(session.id, (draft) => { draft.commandRequests[0]!.status = 'blocked'; });
    const blocked = await server.app.inject({ method: 'POST', url: target, headers: {'x-hivo-session-token': 'token-test-only'} });
    assert.equal(blocked.statusCode, 409);
    assert.equal(server.sessionManager.getSession(session.id)?.commandRequests[0]?.status, 'blocked');
  } finally {
    await server.app.close();
    await rm(root, {recursive:true, force:true});
  }
});
