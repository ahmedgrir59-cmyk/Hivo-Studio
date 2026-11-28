import type { AgentPlan } from '@hivo/protocol';

/** A plan is intent, never evidence that any task has been executed. */
export function projectRunPlanToAgentPlan(plan: {
  summary: string;
  tasks: Array<{ id?: string; title: string; objective: string }>;
  acceptanceCriteria: string[];
  risks: string[];
}): AgentPlan {
  return {
    summary: plan.summary,
    steps: plan.tasks.map((task, index) => ({
      id: task.id ?? `task_${index + 1}`,
      title: task.title,
      detail: task.objective,
      status: 'pending'
    })),
    acceptanceCriteria: [...plan.acceptanceCriteria],
    risks: [...plan.risks]
  };
}
