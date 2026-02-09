import test from 'node:test';
import assert from 'node:assert/strict';
import type { TimelineItem } from '../../shared/types';
import { computeSelectionFromTimeline } from './selection';

const items: TimelineItem[] = [
  {
    id: 'prompt:pr_3',
    itemType: 'prompt',
    ts: '2026-02-03T00:00:00.000Z',
    title: 'Three',
    anchor: 'A',
    threadId: 't1',
    redactionCount: 0,
    outcomes: { constraints: 0, doNots: 0, openQuestions: 0, linkedIntents: 0, outputs: 0 },
    preview: ''
  },
  {
    id: 'summary:su_1',
    itemType: 'summary',
    ts: '2026-02-02T00:00:00.000Z',
    title: 'Summary',
    anchor: null,
    threadId: null,
    redactionCount: 0,
    outcomes: { constraints: 0, doNots: 0, openQuestions: 0, linkedIntents: 0, outputs: 0 },
    preview: ''
  },
  {
    id: 'prompt:pr_2',
    itemType: 'prompt',
    ts: '2026-02-02T00:00:00.000Z',
    title: 'Two',
    anchor: 'B',
    threadId: 't2',
    redactionCount: 0,
    outcomes: { constraints: 0, doNots: 0, openQuestions: 0, linkedIntents: 0, outputs: 0 },
    preview: ''
  },
  {
    id: 'prompt:pr_1',
    itemType: 'prompt',
    ts: '2026-02-01T00:00:00.000Z',
    title: 'One',
    anchor: 'A',
    threadId: 't1',
    redactionCount: 0,
    outcomes: { constraints: 0, doNots: 0, openQuestions: 0, linkedIntents: 0, outputs: 0 },
    preview: ''
  }
];

test('last_n selects only prompt ids', () => {
  const selection = computeSelectionFromTimeline(items, 'last_n', { lastN: 2 });
  assert.deepEqual(selection.ids, ['pr_3', 'pr_2']);
});

test('manual selection strips prompt: prefix', () => {
  const selection = computeSelectionFromTimeline(items, 'manual', { manualIds: ['pr_1', 'prompt:pr_2'] });
  assert.deepEqual(selection.ids, ['pr_2']);
});

test('date range selection respects anchor and thread', () => {
  const selection = computeSelectionFromTimeline(items, 'date_range', {
    dateFrom: '2026-02-01T00:00:00.000Z',
    dateTo: '2026-02-03T00:00:00.000Z',
    anchor: 'A',
    threadId: 't1'
  });
  assert.deepEqual(selection.ids, ['pr_3', 'pr_1']);
});
