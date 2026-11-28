const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const source = path.join(__dirname, '../src/lib/terminalOrchestrator.ts');
const sourceText = fs.readFileSync(source, 'utf8');

function loadWithRustMock(run, reconcile) {
  const output = ts.transpileModule(sourceText, {
    fileName: source,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText;
  const compiled = new Module(source.replace(/\.ts$/, '.js'), module);
  compiled.filename = source.replace(/\.ts$/, '.js');
  compiled.require = (id) => id === './tauri'
    ? { executeApprovedCommand: run, reconcileApprovedCommandResult: reconcile }
    : require(id);
  compiled._compile(output, compiled.filename);
  return compiled.exports;
}

const input = {
  session: { id: 'session_real' },
  request: { id: 'cmd_real', command: 'python -V', cwd: 'C:/workspace', risk: 'safe' },
  autoRun: true,
  safetySettings: {},
  sessionToken: 'test-only-session-token'
};

test('a claimed request retries Rust result delivery only, never the process', async () => {
  let commands = 0, deliveries = 0;
  const app = loadWithRustMock(
    async () => { commands++; throw new Error('command_execution_already_claimed: already executed'); },
    async (sessionId, requestId, token) => {
      deliveries++;
      assert.equal(sessionId, input.session.id);
      assert.equal(requestId, input.request.id);
      assert.equal(token, input.sessionToken);
      return {result:{status:'executed',exitCode:0},updatedSession:{id:sessionId}};
    }
  );
  const outcome = await app.executeRuntimeCommandRequest(input);
  assert.equal(outcome.result.exitCode, 0);
  assert.equal(commands, 1);
  assert.equal(deliveries, 1);
});

test('an unknown execution error does not fabricate a persisted command result', async () => {
  let deliveries = 0;
  const app = loadWithRustMock(
    async () => { throw new Error('command_authorization_command_mismatch'); },
    async () => { deliveries++; }
  );
  await assert.rejects(app.executeRuntimeCommandRequest(input), /command_authorization_command_mismatch/);
  assert.equal(deliveries, 0);
});

test('an unfinished durable claim cannot re-run after a crash', async () => {
  let commands = 0, deliveries = 0;
  const app = loadWithRustMock(
    async () => { commands++; throw new Error('command_execution_already_claimed: crashed'); },
    async () => { deliveries++; throw new Error('command_reconciliation_required: no saved result'); }
  );
  await assert.rejects(app.executeRuntimeCommandRequest(input), /command_reconciliation_required/);
  assert.equal(commands, 1);
  assert.equal(deliveries, 1);
});

test('a new command executes normally and is not sent through reconciliation', async () => {
  let commands = 0, deliveries = 0;
  const app = loadWithRustMock(
    async () => { commands++; return {result:{status:'executed',exitCode:0}}; },
    async () => { deliveries++; }
  );
  assert.equal((await app.executeRuntimeCommandRequest(input)).result.exitCode, 0);
  assert.equal(commands, 1);
  assert.equal(deliveries, 0);
});
