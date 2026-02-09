import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyClipboardText, shouldIgnoreHotkeyCapture } from './clipboardCapture';

test('clipboard classification detects prompt-like instructions', () => {
  const result = classifyClipboardText('You are Codex.\nImplement this feature.\nACCEPTANCE CRITERIA: ...');
  assert.equal(result.kind, 'prompt');
  assert.ok(result.confidence >= 0.55);
});

test('clipboard classification detects output-like analysis', () => {
  const result = classifyClipboardText("Here's what I updated:\n- Fixed timeline refresh\n- Added tests");
  assert.equal(result.kind, 'output');
  assert.ok(result.confidence >= 0.55);
});

test('clipboard classification defaults to prompt on low confidence', () => {
  const result = classifyClipboardText('miscellaneous text');
  assert.equal(result.kind, 'prompt');
});

test('hotkey capture is ignored while typing in sidecar inputs', () => {
  assert.equal(shouldIgnoreHotkeyCapture(true, true), true);
  assert.equal(shouldIgnoreHotkeyCapture(false, true), false);
  assert.equal(shouldIgnoreHotkeyCapture(true, false), false);
});

