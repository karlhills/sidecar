import test from 'node:test';
import assert from 'node:assert/strict';
import { processOutputContent } from './outputUtils';

test('output processing applies redaction', () => {
  const result = processOutputContent('token=abc123 and sk-1234567890ABCDEFGHIJKLMNOPQRST', true, 100000);
  assert.match(result.content, /\[REDACTED:GENERIC_SECRET\]/);
  assert.match(result.content, /\[REDACTED:OPENAI_KEY\]/);
  assert.equal(result.redactions.includes('OPENAI_KEY'), true);
});

test('output processing truncates oversized content with note', () => {
  const text = 'x'.repeat(5000);
  const result = processOutputContent(text, false, 200);
  assert.equal(result.truncated, true);
  assert.match(result.content, /\[TRUNCATED TO \d+ CHARS\]/);
});
