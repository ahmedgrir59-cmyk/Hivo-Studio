import assert from 'node:assert/strict';
import test from 'node:test';
import { currentExecutionActivity, stepEvidence } from '../src/app/studio/studio-state.ts';

test('a new real progress event takes precedence over a static task title', () => {
  const events = [
    { id: '1', taskTitle: 'Design UI', summary: 'Reading files', status: 'running', createdAt: '2026-11-27T00:00:00Z', targetFiles: [] },
    { id: '2', taskTitle: 'Design UI', summary: 'Updating the layout', status: 'running', createdAt: '2026-11-27T00:01:00Z', targetFiles: ['src/App.tsx'] }
  ];
  assert.equal(currentExecutionActivity('running', 'Design UI', events, 'Coding'), 'Updating the layout');
  assert.equal(currentExecutionActivity('needs_approval', 'Design UI', events, 'Coding'), 'Waiting for approval');
});

test('step details only use progress events that belong to the selected task', () => {
  const events = [
    { id: '1', taskTitle: 'Implement UI', summary: 'Updated app.py', status: 'completed', createdAt: '2026-11-27T00:02:00Z', targetFiles: ['app.py'] },
    { id: '2', taskTitle: 'Run tests', summary: 'Tests failed', status: 'failed', createdAt: '2026-11-27T00:03:00Z', targetFiles: [] }
  ];
  assert.equal(stepEvidence('Implement UI', events)?.summary, 'Updated app.py');
  assert.equal(stepEvidence('Run tests', events)?.summary, 'Tests failed');
  assert.equal(stepEvidence('Missing phase', events), undefined);
});
