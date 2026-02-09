import test from 'node:test';
import assert from 'node:assert/strict';
import { replayUndoneCaptureEventIds } from './captureUndo';

test('undo replay collects target event ids', () => {
  const ids = replayUndoneCaptureEventIds([
    {
      id: 'x1',
      ts: '2026-01-01T00:00:00.000Z',
      author: 'karl',
      type: 'capture.undone',
      data: { target_event_id: 'p_1' }
    },
    {
      id: 'x2',
      ts: '2026-01-01T00:00:01.000Z',
      author: 'karl',
      type: 'capture.undone',
      data: { target_event_id: 'e_out_2' }
    }
  ]);

  assert.equal(ids.has('p_1'), true);
  assert.equal(ids.has('e_out_2'), true);
});

