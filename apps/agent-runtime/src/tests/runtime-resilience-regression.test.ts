import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { EventBus } from '../runtime/EventBus.js';
import { SessionManager } from '../runtime/SessionManager.js';
import { RuntimeSessionOutcomeService, buildRuntimeVerification } from '../runtime/RuntimeSessionOutcomeService.js';
import { PatchTools } from '../tools/PatchTools.js';
import { spawnWithTimeout } from '../orchestration/ValidationRunner.js';

async function withSession<T>(accessProfile: 'full_access' | 'default_permissions', task: (manager: SessionManager, id: string) => Promise<T>) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'hivo-resilience-'));
  try {
    const manager = new SessionManager(dir, new EventBus(), {runtimeEventLoader: async () => []});
    await manager.load();
    const session = await manager.createSession({workspacePath:dir,mode:'real_provider',userPrompt:'Fix app',accessProfile});
    return await task(manager,session.id);
  } finally {
    await rm(dir,{recursive:true,force:true});
  }
}

test('Windows timeout state terminates the Rust request and marks verification failed',async()=>{
  await withSession('full_access',async(manager,id)=>{
    const command='python -m streamlit run streamlit_app.py';
    await manager.addCommandRequest(id,{id:'req',sessionId:id,command,cwd:'.',risk:'safe',status:'approved',reason:'test',createdAt:new Date().toISOString()});
    await manager.addCommandExecution(id,{id:'exec',sessionId:id,requestId:'req',command,cwd:'.',risk:'safe',status:'timed_out',autoRun:true,stdout:'Serving',stderr:'',createdAt:new Date().toISOString()});
    const session=manager.getSession(id)!;
    assert.equal(session.commandRequests[0]?.status,'failed');
    assert.ok(session.taskState.failedCommandIds.includes('req'));
    assert.ok(!session.taskState.pendingCommandIds.includes('req'));
    assert.equal(buildRuntimeVerification(session).truthStatus,'verified_failed');
  });
});

test('Already executing Rust validation is not a new approval request', async()=>{
  await withSession('full_access',async(manager,id)=>{
    await manager.updateSession(id,draft=>{
      draft.patchProposals.push({id:'p1',sessionId:id,title:'Fix',summary:'Fix',status:'applied',riskLevel:'low',unifiedDiff:'diff --git a/a.py b/a.py\n',filesChanged:[{path:'a.py',changeType:'modify',explanation:'fix'}],requiresApproval:false,createdAt:new Date().toISOString()});
      draft.commandRequests.push({id:'req',sessionId:id,command:'python -V',cwd:'.',risk:'safe',status:'executing',reason:'verify',createdAt:new Date().toISOString()});
    });
    await new RuntimeSessionOutcomeService(manager).sync(id);
    const session=manager.getSession(id)!;
    assert.equal(session.status,'running');
    assert.equal(session.nextAction?.kind,undefined);
  });
});

test('A real unapproved manual command continues to require approval',async()=>{
  await withSession('default_permissions',async(manager,id)=>{
    await manager.updateSession(id,draft=>{
      draft.patchProposals.push({id:'p1',sessionId:id,title:'Fix',summary:'Fix',status:'applied',riskLevel:'low',unifiedDiff:'diff --git a/a.py b/a.py\n',filesChanged:[{path:'a.py',changeType:'modify',explanation:'fix'}],requiresApproval:false,createdAt:new Date().toISOString()});
      draft.commandRequests.push({id:'req',sessionId:id,command:'python -V',cwd:'.',risk:'safe',status:'requested',reason:'verify',createdAt:new Date().toISOString()});
    });
    await new RuntimeSessionOutcomeService(manager).sync(id);
    assert.equal(manager.getSession(id)?.status,'needs_approval');
    assert.equal(manager.getSession(id)?.nextAction?.kind,'approve_commands');
  });
});

function patchDiff(oldLines:string[],newLines:string[]) {
  return ['diff --git a/app.py b/app.py','--- a/app.py','+++ b/app.py',`@@ -1,${oldLines.length} +1,${newLines.length} @@`,...oldLines.map(x=>'-'+x),...newLines.map(x=>'+'+x)].join('\n')+'\n';
}

test('Patch validation detects no-op and invalid Python modifications without rejecting real fixes',async()=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'hivo-patches-'));
  try {
    const before=['import streamlit as st','st.title("Working")'];
    await writeFile(path.join(dir,'app.py'),before.join('\n')+'\n');
    const validator=new PatchTools(dir);
    const validate=(next:string[])=>validator.validate({filesChanged:[{path:'app.py',changeType:'modify',explanation:'fix'}],unifiedDiff:patchDiff(before,next)});
    const noOp=validate(before);
    assert.equal(noOp.valid,false);
    assert.ok(noOp.codes.includes('patch_invalid_noop'));
    const malformed=validate(['<script src="https://example.test/foo.js"></script>','import streamlit as st']);
    assert.equal(malformed.valid,false);
    assert.ok(malformed.codes.includes('patch_invalid_source_content'));
    assert.equal(validate(['import streamlit as st','st.title("Fixed")']).valid,true);
    // A trailing-newline-only change is real, even if old and new line text match.
    await writeFile(path.join(dir,'app.py'),'print("hello")');
    const newlinePatch = ['diff --git a/app.py b/app.py','--- a/app.py','+++ b/app.py','@@ -1 +1 @@','-print("hello")','\\ No newline at end of file','+print("hello")'].join('\n')+'\n';
    assert.equal(validator.validate({filesChanged:[{path:'app.py',changeType:'modify',explanation:'newline'}],unifiedDiff:newlinePatch}).valid,true);
  } finally {await rm(dir,{recursive:true,force:true});}
});

test('Validation timeout stops the shell descendant before it writes a delayed file', async()=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'hivo-validation-'));
  const marker=path.join(dir,'late.txt');
  const pidPath=path.join(dir,'pid.txt');
  const script=path.join(dir,'child.mjs');
  const delay=process.platform==='win32' ? 3200 : 1000;
  const timeout=process.platform==='win32' ? 2200 : 400;
  let pid:number|undefined;
  try {
    await writeFile(script,`import {writeFileSync} from 'node:fs';\nwriteFileSync(${JSON.stringify(pidPath)},String(process.pid));\nsetTimeout(()=>writeFileSync(${JSON.stringify(marker)},'SURVIVED'),${delay});\nsetTimeout(()=>process.exit(0),${delay+150});\n`);
    const result=await spawnWithTimeout(`"${process.execPath}" "${script}"`,dir,timeout,1024);
    assert.equal(result.timedOut,true);
    assert.ok(existsSync(pidPath),'Child must have started; otherwise test cannot prove that it was killed');
    await new Promise(resolve=>setTimeout(resolve,delay-timeout+450));
    assert.equal(existsSync(marker),false);
  } finally {
    try {pid=Number(await readFile(pidPath,'utf8'));}catch{}
    if (pid) {try {process.kill(pid,'SIGKILL');}catch{}}
    await rm(dir,{recursive:true,force:true});
  }
});

test('An approved verification command waiting for Rust has runnable action without fresh approval', async () => {
  await withSession('full_access', async (manager, id) => {
    await manager.updateSession(id, draft => {
      draft.patchProposals.push({id:'p_approved',sessionId:id,title:'Fix',summary:'Fix',status:'applied',riskLevel:'low',unifiedDiff:'diff --git a/a.py b/a.py\n',filesChanged:[{path:'a.py',changeType:'modify',explanation:'fix'}],requiresApproval:false,createdAt:new Date().toISOString()});
      draft.commandRequests.push({id:'c_approved',sessionId:id,command:'python -V',cwd:'.',risk:'safe',status:'approved',reason:'verify',createdAt:new Date().toISOString()});
    });
    await new RuntimeSessionOutcomeService(manager).sync(id);
    const session=manager.getSession(id)!;
    assert.equal(session.status, 'running');
    assert.equal(session.nextAction?.kind, 'approve_commands');
    assert.match(session.nextAction?.message ?? '', /approved/i);
  });
});

test('Full access without patch, command or verification must not mark a new coding run complete', async () => {
  await withSession('full_access', async (manager, id) => {
    await new RuntimeSessionOutcomeService(manager).sync(id);
    const session = manager.getSession(id)!;
    assert.notEqual(session.status,'completed');
    assert.notEqual(session.lifecycleStage,'DONE');
  });
});

test('No runnable verification command is blocked, not a completed and verified run', async () => {
  await withSession('default_permissions', async (manager, id) => {
    await manager.updateSession(id, draft => {
      draft.runToGreen = {id:'r2g',sessionId:id,status:'blocked',intent:'run_to_green',objective:'verify Streamlit',selectedCommands:[],currentAttempt:0,maxAttempts:3,attempts:[],finalStatus:'blocked',blockerReason:'No grounded run command found',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
    });
    await new RuntimeSessionOutcomeService(manager).sync(id);
    const session=manager.getSession(id)!;
    assert.equal(session.status,'blocked');
    assert.equal(session.lifecycleStage,'BLOCKED');
  });
});


test('An approved patch awaiting Rust apply is not an approval-needed banner without controls', async () => {
  await withSession('full_access', async (manager, id) => {
    await manager.updateSession(id, draft => {
      draft.patchProposals.push({id:'p_waiting',sessionId:id,title:'Fix',summary:'Fix',status:'approved',riskLevel:'low',unifiedDiff:'diff --git a/a.py b/a.py\n',filesChanged:[{path:'a.py',changeType:'modify',explanation:'fix'}],requiresApproval:false,createdAt:new Date().toISOString()});
    });
    await new RuntimeSessionOutcomeService(manager).sync(id);
    assert.equal(manager.getSession(id)?.status,'running');
  });
});

test('Applied patch with no verified command cannot claim verified completion', async () => {
  await withSession('full_access', async (manager, id) => {
    await manager.updateSession(id, draft => {
      draft.patchProposals.push({id:'p_unverified',sessionId:id,title:'Fix',summary:'Fix',status:'applied',riskLevel:'low',unifiedDiff:'diff --git a/a.py b/a.py\n',filesChanged:[{path:'a.py',changeType:'modify',explanation:'fix'}],requiresApproval:false,createdAt:new Date().toISOString()});
    });
    await new RuntimeSessionOutcomeService(manager).sync(id);
    assert.notEqual(manager.getSession(id)?.status,'completed');
  });
});

test('Scope-blocked execution is blocked rather than requesting an approval that has no action', async () => {
  await withSession('default_permissions', async (manager, id) => {
    await manager.updateSession(id, draft => {
      draft.latestScopeValidation = {
        allowedChanges: [], cautionChanges: [], forbiddenChanges: ['src/outside-scope.ts'],
        unexpectedNewFiles: [], deletionOrRenameConcerns: [], dependencyConcerns: [],
        publicContractConcerns: [], verdict: 'blocked', reasons: ['Outside the authorized scope']
      };
    });
    await new RuntimeSessionOutcomeService(manager).sync(id);
    const session = manager.getSession(id)!;
    assert.equal(session.status, 'blocked');
    assert.equal(session.lifecycleStage, 'BLOCKED');
    assert.equal(session.nextAction, undefined);
  });
});

test('Blocked recursive execution without a patch keeps the real blocker through outcome reconciliation', async () => {
  await withSession('default_permissions', async (manager, id) => {
    const blocker = 'Recursive execution produced structured output but no actionable implementation patch.';
    await manager.updateSession(id, draft => {
      draft.status = 'blocked';
      draft.lifecycleStage = 'BLOCKED';
      draft.runSummary = {
        status: 'blocked',
        summary: blocker,
        filesChanged: [],
        appliedPatchIds: [],
        proposedPatchIds: [],
        commandResults: [],
        gates: [{name: 'Recursive swarm execution', status: 'blocked', notes: ['No actionable implementation patch was produced.']}],
        nextAction: 'Review the blocked recursive worker output.',
        createdAt: new Date().toISOString()
      };
    });
    const service = new RuntimeSessionOutcomeService(manager);
    await service.sync(id);
    let session = manager.getSession(id)!;
    assert.equal(session.status, 'blocked');
    assert.equal(session.verificationResult?.summary, blocker);
    assert.equal(session.runSummary?.summary, blocker);
    assert.ok(session.runSummary?.gates.some(g => g.name === 'Recursive swarm execution' && g.status === 'blocked'));

    // Reconciliations may run repeatedly after a reconnect/restart; do not lose the cause.
    await service.sync(id);
    session = manager.getSession(id)!;
    assert.equal(session.verificationResult?.summary, blocker);
    assert.equal(session.runSummary?.summary, blocker);
    assert.equal(session.status, 'blocked');
  });
});
