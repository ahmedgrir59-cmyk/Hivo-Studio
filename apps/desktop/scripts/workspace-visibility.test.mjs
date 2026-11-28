import assert from 'node:assert/strict';
import test from 'node:test';
import { shouldOpenWorkbench } from '../src/app/studio/studio-state.ts';

test('the workspace stays closed during planning, code generation and verification', () => {
  assert.equal(shouldOpenWorkbench({status:'running',lifecycleStage:'APPLY',patchProposals:[{id:'patch'}],commandExecutions:[]}),false);
  assert.equal(shouldOpenWorkbench({status:'running',lifecycleStage:'VALIDATION',patchProposals:[],commandExecutions:[]}),false);
});
test('a successfully completed run with real code or preview evidence can show the workspace', () => {
  assert.equal(shouldOpenWorkbench({status:'completed',lifecycleStage:'DONE',patchProposals:[{id:'patch'}],commandExecutions:[]}),true);
  assert.equal(shouldOpenWorkbench({status:'completed',lifecycleStage:'DONE',patchProposals:[],commandExecutions:[]}),false);
});
