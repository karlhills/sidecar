import test from 'node:test';
import assert from 'node:assert/strict';
import type { SidecarEvent } from './ndjson';
import { replayWorkItems, sanitizeWorkCreatePayload } from './workDomain';

test('replayWorkItems builds status from create and status change events', () => {
  const events: SidecarEvent[] = [
    {
      id: '1',
      ts: '2026-02-01T00:00:00.000Z',
      author: 'karl',
      type: 'work.created',
      data: { work_id: 'w_1', text: 'Refactor timeline', anchor: 'Timeline', source: {} }
    },
    {
      id: '2',
      ts: '2026-02-01T01:00:00.000Z',
      author: 'karl',
      type: 'work.status_changed',
      data: { work_id: 'w_1', from: 'open', to: 'doing', note: null }
    },
    {
      id: '3',
      ts: '2026-02-01T02:00:00.000Z',
      author: 'karl',
      type: 'work.dropped',
      data: { work_id: 'w_1', from: 'doing', to: 'dropped', note: 'defer' }
    }
  ];

  const items = replayWorkItems(events);
  assert.equal(items.length, 1);
  assert.equal(items[0]?.status, 'dropped');
  assert.equal(items[0]?.history.length, 3);
});

test('replayWorkItems updates prompt/output links from work.linked events', () => {
  const events: SidecarEvent[] = [
    {
      id: '1',
      ts: '2026-02-01T00:00:00.000Z',
      author: 'karl',
      type: 'work.created',
      data: { work_id: 'w_1', text: 'Wire output', anchor: 'Timeline', source: {} }
    },
    {
      id: '2',
      ts: '2026-02-01T00:10:00.000Z',
      author: 'karl',
      type: 'work.linked',
      data: { work_id: 'w_1', prompt_id: 'pr_1', output_id: 'out_1' }
    }
  ];

  const [item] = replayWorkItems(events);
  assert.equal(item?.sourcePromptId, 'pr_1');
  assert.equal(item?.sourceOutputId, 'out_1');
});

test('sanitizeWorkCreatePayload applies redaction when enabled', () => {
  const result = sanitizeWorkCreatePayload(
    { text: 'token=abc123', anchor: 'secret=xyz' },
    true,
    (value) => ({ redactedText: value.replace(/=.*/, '=[REDACTED:GENERIC_SECRET]') })
  );
  assert.match(result.text, /\[REDACTED:GENERIC_SECRET\]/);
  assert.match(result.anchor ?? '', /\[REDACTED:GENERIC_SECRET\]/);
});
