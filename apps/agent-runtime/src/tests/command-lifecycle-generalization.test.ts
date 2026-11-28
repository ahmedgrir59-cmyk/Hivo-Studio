import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { classifyCommandRisk, looksLikeBackgroundCommand } from '../tools/CommandPolicy.js';
import { CommandTools } from '../tools/CommandTools.js';

type Case = {command: string; service: boolean};
const cases = JSON.parse(readFileSync(fileURLToPath(new URL('../../../../packages/protocol/command-lifecycle-fixtures.json', import.meta.url)), 'utf8')) as Case[];

test('server lifecycle classification agrees with shared cross-framework scenarios', () => {
  for (const fixture of cases) {
    assert.equal(looksLikeBackgroundCommand(fixture.command), fixture.service, fixture.command);
  }
});

test('explicit service intent handles unknown local frameworks without removing safety review', () => {
  const tools = new CommandTools(process.cwd());
  const a = tools.requestRun('run1', 'python app.py', 'Start a custom local server.', 'service');
  assert.equal(a.executionMode, 'service');
  assert.equal(a.provenance?.backgroundDetected, true);
  assert.equal(a.risk, 'medium');
  assert.equal(a.status, 'requested');
  const b = tools.requestRun('run2', 'python -m pytest', 'Run tests.', 'foreground');
  assert.equal(b.executionMode, 'foreground');
  assert.equal(b.provenance?.backgroundDetected, false);
  assert.equal(classifyCommandRisk('rm -rf .', process.cwd(), 'service'), 'dangerous');
});

test('readiness evidence accepts a bounded local TCP port for any service technology', () => {
  const tools = new CommandTools(process.cwd());
  const req = tools.requestRun('session', 'node custom-server.js', 'Start a local preview.', 'service', 43567);
  assert.equal(req.readinessPort, 43567);
  assert.throws(() => tools.requestRun('session', 'python app.py', 'Start', 'service', 65536), /port/i);
  assert.throws(() => tools.requestRun('session', 'python app.py', 'Start', 'foreground', 8501), /service/i);
});

test('a prose or markup command cannot become a valid service simply by asking for service lifetime', async () => {
  const tools = new CommandTools(process.cwd());
  for (const command of ['If Flask is not installed, run pip install flask.', '<script src="x.js"></script>', 'Please run npm dev']) {
    const request = tools.requestRun('session', command, 'Launch', 'service');
    assert.equal(request.status, 'blocked', command);
    assert.equal(request.risk, 'dangerous', command);
  }
});
