import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { appendNdjsonEvent, readNdjsonEvents } from './ndjson';

test('ndjson append and replay is idempotent by event id', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sidecar-ndjson-'));
  const file = path.join(dir, 'events.ndjson');

  appendNdjsonEvent(file, {
    id: 'e_1',
    ts: '2026-01-01T00:00:00.000Z',
    author: 'karl',
    type: 'intent.created',
    data: { intent_id: 'i_1', text: 'Do thing' }
  });

  appendNdjsonEvent(file, {
    id: 'e_1',
    ts: '2026-01-01T00:00:00.000Z',
    author: 'karl',
    type: 'intent.created',
    data: { intent_id: 'i_1', text: 'Do thing' }
  });

  appendNdjsonEvent(file, {
    id: 'e_2',
    ts: '2026-01-01T00:00:01.000Z',
    author: 'karl',
    type: 'intent.done',
    data: { intent_id: 'i_1', status: 'done' }
  });

  const events = readNdjsonEvents(file);
  assert.equal(events.length, 2);
  assert.equal(events[0].id, 'e_1');
  assert.equal(events[1].id, 'e_2');
});
