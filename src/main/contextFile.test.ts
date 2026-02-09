import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { PackDetail } from '../shared/types';
import { buildContextMarkdown, writeContextFileAtomic } from './contextFile';
import { redactText } from './redaction';

function makeDetail(): PackDetail {
  return {
    pack: {
      id: 'pack_1',
      name: 'Demo',
      rootPath: '/repo/demo',
      sidecarStorePath: '/repo/demo/.sidecar',
      goal: 'token=abc123',
      notes: '',
      createdAt: '2026-02-01T00:00:00.000Z',
      updatedAt: '2026-02-02T00:00:00.000Z',
      settings: {
        redactionEnabled: true,
        ignoreEnabled: true,
        writeMode: 'append_only_ndjson',
        contextFilePath: '/repo/demo/sidecar.md',
        contextFileAutogenerate: false
      }
    },
    facts: [{ id: 'f1', kind: 'stack', key: 'runtime', value: 'Node.js', source: 'scan' }],
    bullets: [
      { id: 'b1', type: 'constraint', text: 'Use strict TS', createdAt: '2026-02-01T00:00:00.000Z', source: 'prompt:pr1' },
      { id: 'b2', type: 'do_not', text: 'Do not add telemetry', createdAt: '2026-02-01T00:00:00.000Z', source: 'prompt:pr1' },
      { id: 'b3', type: 'open_question', text: 'Need plugin API?', createdAt: '2026-02-01T00:00:00.000Z', source: 'prompt:pr1' }
    ],
    pinnedFiles: [{ id: 'pf1', path: 'src/main.ts', label: 'Entry' }],
    intents: [{ id: 'i1', text: 'Polish layout', anchor: 'UI', status: 'open', createdAt: '2026-02-01T00:00:00.000Z', updatedAt: '2026-02-02T00:00:00.000Z', doneNote: null }],
    promptEvents: [{
      id: 'pr1',
      title: 'Prompt 1',
      content: `sk-1234567890ABCDEFGHIJKLMNOPQRST\nLong body ${'A'.repeat(1200)}`,
      anchor: 'UI',
      threadId: null,
      linkedIntentIds: [],
      linkedOutputIds: [],
      promotedBulletIds: [],
      redactions: [],
      createdAt: '2026-02-02T00:00:00.000Z',
      author: 'karl'
    }],
    outputs: [{
      id: 'out1',
      linkedPromptId: 'pr1',
      title: 'Review',
      source: { tool: 'Codex', model: 'unknown', mode: 'review' },
      anchor: 'UI',
      content: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.aaaa.bbbb',
      redactions: [],
      truncated: false,
      createdAt: '2026-02-02T00:05:00.000Z',
      author: 'karl'
    }],
    summaryEvents: [{
      id: 'su1',
      preset: 'current_state',
      selection: { mode: 'last_n', ids: ['pr1'], count: 1 },
      createdFrom: ['pr1'],
      content: 'summary',
      redactions: [],
      createdAt: '2026-02-02T00:10:00.000Z',
      author: 'karl'
    }],
    workItems: [{
      id: 'w1',
      text: 'Fix quick brief flow',
      anchor: 'UI',
      status: 'open',
      createdAt: '2026-02-02T00:00:00.000Z',
      updatedAt: '2026-02-02T00:00:00.000Z',
      author: 'karl',
      sourcePromptId: 'pr1',
      sourceOutputId: null,
      history: [{ ts: '2026-02-02T00:00:00.000Z', from: null, to: 'open', note: null }]
    }],
    warnings: [],
    readmePreview: '',
    storeStatus: { exists: true, writable: true, lastLoaded: null, errors: [] }
  };
}

test('context markdown includes required sections', () => {
  const result = buildContextMarkdown(makeDetail(), redactText);
  assert.match(result.markdown, /^# Sidecar Context/m);
  assert.match(result.markdown, /^## Project/m);
  assert.match(result.markdown, /^## Constraints/m);
  assert.match(result.markdown, /^## Do Not/m);
  assert.match(result.markdown, /^## Open Work/m);
  assert.match(result.markdown, /^## Open Intents/m);
  assert.match(result.markdown, /^## Open Questions/m);
  assert.match(result.markdown, /^## Recent Context/m);
  assert.match(result.markdown, /^## Key Facts/m);
  assert.match(result.markdown, /^## Notes/m);
});

test('context markdown is redacted and size-limited', () => {
  const detail = makeDetail();
  for (let i = 0; i < 60; i += 1) {
    detail.promptEvents.push({
      ...detail.promptEvents[0],
      id: `prx_${i}`,
      createdAt: `2026-02-02T00:${String(i % 59).padStart(2, '0')}:00.000Z`,
      content: `${detail.promptEvents[0].content}\n${'B'.repeat(6000)}`
    });
  }

  const result = buildContextMarkdown(detail, redactText);
  assert.ok(result.stats.bytes <= 200 * 1024);
  assert.match(result.markdown, /\[REDACTED:OPENAI_KEY\]/);
  assert.match(result.markdown, /\[REDACTED:JWT\]/);
});

test('context file writer writes atomically to destination', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sidecar-context-'));
  const targetPath = path.join(tempDir, 'sidecar.md');
  const writeResult = writeContextFileAtomic(targetPath, '# test');
  assert.equal(writeResult.path, targetPath);
  assert.equal(fs.readFileSync(targetPath, 'utf8'), '# test');
});

