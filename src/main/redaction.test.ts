import test from 'node:test';
import assert from 'node:assert/strict';
import { redactText } from './redaction';

test('redaction replaces sensitive tokens and records kinds', () => {
  const sample = [
    'token=abc123',
    'openai key sk-1234567890ABCDEFGHIJKLMNOPQRST',
    'aws key AKIA1234567890ABCDEF',
    'jwt eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.abc123def456.ghi789jkl012'
  ].join('\n');

  const result = redactText(sample);
  assert.match(result.redactedText, /\[REDACTED:OPENAI_KEY\]/);
  assert.match(result.redactedText, /\[REDACTED:AWS_ACCESS_KEY\]/);
  assert.match(result.redactedText, /\[REDACTED:JWT\]/);
  assert.match(result.redactedText, /token=\[REDACTED:GENERIC_SECRET\]/);
  assert.equal(result.redactions.includes('OPENAI_KEY'), true);
  assert.equal(result.redactions.includes('GENERIC_SECRET'), true);
});
