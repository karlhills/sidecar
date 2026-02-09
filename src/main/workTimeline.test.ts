import test from 'node:test';
import assert from 'node:assert/strict';
import type { WorkItem } from '../shared/types';
import { workItemToTimelineItem } from './workTimeline';

test('workItemToTimelineItem maps work item for timeline rendering', () => {
  const item: WorkItem = {
    id: 'w_1',
    text: 'Refine snapshot section order',
    anchor: 'Snapshot',
    status: 'doing',
    createdAt: '2026-02-01T00:00:00.000Z',
    updatedAt: '2026-02-02T00:00:00.000Z',
    author: 'karl',
    sourcePromptId: 'pr_1',
    sourceOutputId: null,
    history: [{ ts: '2026-02-01T00:00:00.000Z', from: null, to: 'open', note: null }]
  };

  const timeline = workItemToTimelineItem(item);
  assert.equal(timeline.itemType, 'work');
  assert.equal(timeline.anchor, 'Snapshot');
  assert.match(timeline.preview, /doing/);
});
