import type { AgentOutput, PromptEvent } from '../shared/types';

export function groupOutputsByPrompt(outputs: AgentOutput[]): Map<string, AgentOutput[]> {
  const grouped = new Map<string, AgentOutput[]>();
  for (const output of outputs) {
    if (!output.linkedPromptId) continue;
    grouped.set(output.linkedPromptId, [...(grouped.get(output.linkedPromptId) ?? []), output]);
  }
  return grouped;
}

export function countPromptOutputs(prompt: Pick<PromptEvent, 'id' | 'linkedOutputIds'>, outputsByPrompt: Map<string, AgentOutput[]>): number {
  const linkedIds = new Set(prompt.linkedOutputIds);
  const derived = outputsByPrompt.get(prompt.id) ?? [];
  for (const output of derived) linkedIds.add(output.id);
  return linkedIds.size;
}
