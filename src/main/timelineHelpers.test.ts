import test from 'node:test';
import assert from 'node:assert/strict';
import type { AgentOutput, PromptEvent } from '../shared/types';
import { countPromptOutputs, groupOutputsByPrompt } from './timelineHelpers';

test('groupOutputsByPrompt groups only linked outputs', () => {
  const outputs: AgentOutput[] = [
    {
      id: 'out_1',
      linkedPromptId: 'pr_1',
      title: 'Review',
      source: { tool: 'Codex', model: 'unknown', mode: 'review' },
      anchor: 'Core',
      content: 'ok',
      redactions: [],
      truncated: false,
      createdAt: '2026-02-01T00:00:00.000Z',
      author: 'karl'
    },
    {
      id: 'out_2',
      linkedPromptId: null,
      title: 'Standalone',
      source: { tool: 'Codex', model: 'unknown', mode: 'analysis' },
      anchor: null,
      content: 'note',
      redactions: [],
      truncated: false,
      createdAt: '2026-02-01T01:00:00.000Z',
      author: 'karl'
    }
  ];

  const grouped = groupOutputsByPrompt(outputs);
  assert.equal(grouped.size, 1);
  assert.equal(grouped.get('pr_1')?.length, 1);
  assert.equal(grouped.get('pr_1')?.[0].id, 'out_1');
});

test('countPromptOutputs merges explicit links and derived links without duplicates', () => {
  const prompt: Pick<PromptEvent, 'id' | 'linkedOutputIds'> = {
    id: 'pr_1',
    linkedOutputIds: ['out_1', 'out_2']
  };

  const grouped = new Map<string, AgentOutput[]>([
    [
      'pr_1',
      [
        {
          id: 'out_2',
          linkedPromptId: 'pr_1',
          title: 'Plan',
          source: { tool: 'Codex', model: 'unknown', mode: 'plan' },
          anchor: null,
          content: 'plan',
          redactions: [],
          truncated: false,
          createdAt: '2026-02-01T00:00:00.000Z',
          author: 'karl'
        },
        {
          id: 'out_3',
          linkedPromptId: 'pr_1',
          title: 'Review',
          source: { tool: 'Codex', model: 'unknown', mode: 'review' },
          anchor: null,
          content: 'review',
          redactions: [],
          truncated: false,
          createdAt: '2026-02-01T00:10:00.000Z',
          author: 'karl'
        }
      ]
    ]
  ]);

  assert.equal(countPromptOutputs(prompt, grouped), 3);
});
