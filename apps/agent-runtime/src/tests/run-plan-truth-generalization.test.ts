import assert from 'node:assert/strict';
import test from 'node:test';
import { projectRunPlanToAgentPlan } from '../runtime/RunPlanProjection.js';

test('planned tasks start pending regardless of language, framework or number of goals', () => {
  const scenarios = [
    ['Build a React application', ['UI', 'API', 'Tests']],
    ['ابني نظام مستشفى', ['قاعدة البيانات', 'الواجهة', 'الاختبارات']],
    ['Fix a Rust test', ['Read code', 'Patch', 'Verify']],
  ] as const;
  for (const [summary, names] of scenarios) {
    const plan = projectRunPlanToAgentPlan({
      summary,
      tasks: names.map((title, i) => ({ id: `task-${i}`, title, objective: `Complete ${title}` })),
      acceptanceCriteria: ['Every goal independently verified'],
      risks: [],
    });
    assert.equal(plan.steps.length, names.length);
    assert.deepEqual(plan.steps.map(x => x.status), names.map(() => 'pending'), summary);
  }
});

test('fallback step identities match the task state owner', () => {
  const plan = projectRunPlanToAgentPlan({ summary: 'Build app', tasks: [{ title: 'Build UI', objective: 'Show a page' }], acceptanceCriteria: [], risks: [] });
  assert.equal(plan.steps[0].id, 'task_1');
  assert.equal(plan.steps[0].status, 'pending');
});
