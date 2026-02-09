import test from 'node:test';
import assert from 'node:assert/strict';
import { DebouncedByKey } from './debouncedByKey';

test('debounced scheduler coalesces writes by key', async () => {
  const hits: string[] = [];
  const scheduler = new DebouncedByKey(20, (key) => hits.push(key));

  scheduler.schedule('pack_1');
  scheduler.schedule('pack_1');
  scheduler.schedule('pack_1');

  await new Promise((resolve) => setTimeout(resolve, 45));
  assert.deepEqual(hits, ['pack_1']);
});

