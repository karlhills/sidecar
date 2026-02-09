import test from 'node:test';
import assert from 'node:assert/strict';
import { handleQuickBriefShortcut, shouldTriggerQuickBriefShortcut } from './shortcuts';

test('shortcut triggers on cmd/ctrl+b', () => {
  assert.equal(shouldTriggerQuickBriefShortcut({ key: 'b', metaKey: true }), true);
  assert.equal(shouldTriggerQuickBriefShortcut({ key: 'B', ctrlKey: true }), true);
});

test('shortcut does not trigger while typing in inputs', () => {
  assert.equal(shouldTriggerQuickBriefShortcut({ key: 'b', metaKey: true, target: { tagName: 'INPUT' } as unknown as EventTarget }), false);
  assert.equal(shouldTriggerQuickBriefShortcut({ key: 'b', ctrlKey: true, target: { tagName: 'textarea' } as unknown as EventTarget }), false);
});

test('shortcut ignores non-hotkey and alt combinations', () => {
  assert.equal(shouldTriggerQuickBriefShortcut({ key: 'k', metaKey: true }), false);
  assert.equal(shouldTriggerQuickBriefShortcut({ key: 'b', metaKey: true, altKey: true }), false);
});

test('shortcut handler invokes callback when shortcut matches', () => {
  let called = 0;
  const triggered = handleQuickBriefShortcut({ key: 'b', metaKey: true }, () => {
    called += 1;
  });
  assert.equal(triggered, true);
  assert.equal(called, 1);
});
