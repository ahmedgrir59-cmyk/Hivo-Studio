import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildServer } from '../server.js';
import { loadConfig } from '../config.js';

test('privacy gate is additive to session tokens, shared across browser clients and reset on restart', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'hivo-chat-privacy-http-'));
  const config = { ...loadConfig(), storageDir: root, chatLockFile: path.join(root,'chat-lock.json') };
  let server = await buildServer(config);
  const token = 'test-only-session-token';
  const password = '1';
  const action = (payload: object) => server.app.inject({ method:'POST', url:'/chat-lock/action', payload });
  try {
    const create = async () => server.sessionManager.createSession({workspacePath:root, mode:'real_provider', userPrompt:'Test', accessProfile:'default_permissions', sessionToken:token});
    const privateChat = await create(); const publicChat = await create();
    await server.sessionManager.updateSession(privateChat.id, draft => { draft.status = 'completed'; });
    const get = (id: string, authenticated=true) => server.app.inject({method:'GET',url:`/sessions/${id}`,headers:authenticated?{'x-hivo-session-token':token}: {}});
    assert.equal((await action({action:'protect', id:privateChat.id, password:''})).statusCode,400);
    assert.equal((await action({action:'protect', id:privateChat.id, password})).statusCode,200);
    assert.equal((await action({action:'relock'})).statusCode,200);
    assert.equal((await get(privateChat.id)).statusCode,423);
    assert.equal((await get(publicChat.id)).statusCode,200);
    assert.equal((await action({action:'unlock',password:'wrong'})).statusCode,403);
    assert.equal((await action({action:'unlock',password})).statusCode,200);
    assert.equal((await get(privateChat.id)).statusCode,200);
    assert.equal((await get(privateChat.id,false)).statusCode,401);
    const secondClient = await server.app.inject({method:'GET',url:'/chat-lock/status',headers:{origin:'http://localhost:1420'}});
    assert.equal(secondClient.json().unlocked,true);
    await server.app.close(); server = await buildServer(config);
    assert.equal((await get(privateChat.id)).statusCode,423);
    assert.equal((await server.app.inject({method:'GET',url:`/chat-lock/access/${privateChat.id}`})).statusCode,423);
  } finally { await server.app.close(); await rm(root,{recursive:true,force:true}); }
});
