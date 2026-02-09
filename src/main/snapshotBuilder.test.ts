import test from 'node:test';
import assert from 'node:assert/strict';
import type { PackDetail } from '../shared/types';
import { buildSnapshot, snapshotToMarkdown } from './snapshotBuilder';

function fixtureDetail(): PackDetail {
  return {
    pack: {
      id: 'pack_1',
      name: 'Demo',
      rootPath: '/repo/demo',
      sidecarStorePath: '/repo/demo/.sidecar',
      goal: 'Ship stable release',
      notes: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-02-06T00:00:00.000Z',
      settings: {
        redactionEnabled: true,
        ignoreEnabled: true,
        writeMode: 'append_only_ndjson',
        contextFilePath: '/repo/demo/sidecar.md',
        contextFileAutogenerate: false
      }
    },
    facts: [
      { id: 'f1', kind: 'stack', key: 'runtime', value: 'Node.js', source: 'scan' },
      { id: 'f2', kind: 'command', key: 'dev', value: 'npm run dev', source: 'readme' }
    ],
    bullets: [
      { id: 'b1', type: 'constraint', text: 'Keep Electron secure defaults', createdAt: '2026-02-04T10:00:00.000Z', source: 'prompt:pr_1' },
      { id: 'b2', type: 'do_not', text: 'Do not add telemetry', createdAt: '2026-02-03T10:00:00.000Z', source: 'prompt:pr_1' },
      { id: 'b3', type: 'open_question', text: 'Should we add plugin support?', createdAt: '2026-02-06T10:00:00.000Z', source: 'prompt:pr_2' }
    ],
    pinnedFiles: [{ id: 'pf1', path: 'README.md', label: 'Project README' }],
    intents: [
      {
        id: 'i1',
        text: 'Improve timeline readability',
        anchor: 'Timeline',
        status: 'open',
        createdAt: '2026-02-01T00:00:00.000Z',
        updatedAt: '2026-02-06T12:00:00.000Z',
        doneNote: null
      },
      {
        id: 'i2',
        text: 'Audit preload API surface',
        anchor: 'Security',
        status: 'done',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-02T00:00:00.000Z',
        doneNote: 'done'
      }
    ],
    promptEvents: [
      {
        id: 'pr_1',
        title: 'Refactor timeline',
        content: 'content',
        anchor: 'Timeline',
        threadId: null,
        linkedIntentIds: ['i1'],
        linkedOutputIds: ['out_1'],
        promotedBulletIds: ['b1', 'b2'],
        redactions: ['GENERIC_SECRET'],
        createdAt: '2026-02-06T09:00:00.000Z',
        author: 'karl'
      },
      {
        id: 'pr_2',
        title: 'Next phase',
        content: 'content',
        anchor: 'Architecture',
        threadId: null,
        linkedIntentIds: [],
        linkedOutputIds: [],
        promotedBulletIds: ['b3'],
        redactions: [],
        createdAt: '2026-01-20T09:00:00.000Z',
        author: 'karl'
      }
    ],
    outputs: [
      {
        id: 'out_1',
        linkedPromptId: 'pr_1',
        title: 'Agent review',
        source: { tool: 'Codex', model: 'unknown', mode: 'review' },
        anchor: 'Timeline',
        content: 'review body',
        redactions: ['JWT'],
        truncated: false,
        createdAt: '2026-02-06T10:30:00.000Z',
        author: 'karl'
      }
    ],
    summaryEvents: [
      {
        id: 'su_1',
        preset: 'current_state',
        selection: { mode: 'last_n', ids: ['pr_1'], count: 1 },
        createdFrom: ['pr_1'],
        content: 'summary',
        redactions: ['OPENAI_KEY'],
        createdAt: '2026-02-06T11:00:00.000Z',
        author: 'karl'
      }
    ],
    workItems: [
      {
        id: 'w1',
        text: 'Refine timeline row density',
        anchor: 'Timeline',
        status: 'open',
        createdAt: '2026-02-06T09:00:00.000Z',
        updatedAt: '2026-02-06T09:00:00.000Z',
        author: 'karl',
        sourcePromptId: 'pr_1',
        sourceOutputId: null,
        history: [{ ts: '2026-02-06T09:00:00.000Z', from: null, to: 'open', note: null }]
      }
    ],
    warnings: [],
    readmePreview: 'preview',
    storeStatus: { exists: true, writable: true, lastLoaded: '2026-02-06T12:00:00.000Z', errors: [] }
  };
}

test('snapshot computes last activity and 7-day counters', () => {
  const snapshot = buildSnapshot(fixtureDetail(), new Date('2026-02-07T00:00:00.000Z'));
  assert.equal(snapshot.status.lastActivityTs, '2026-02-06T12:00:00.000Z');
  assert.equal(snapshot.status.promptsLast7Days, 1);
  assert.equal(snapshot.status.outputsLast7Days, 1);
  assert.equal(snapshot.status.summariesLast7Days, 1);
});

test('snapshot computes open work and redaction aggregate', () => {
  const snapshot = buildSnapshot(fixtureDetail(), new Date('2026-02-07T00:00:00.000Z'));
  assert.equal(snapshot.status.openIntentsCount, 1);
  assert.equal(snapshot.status.openQuestionsCount, 1);
  assert.equal(snapshot.status.redactionsLast7Days, 3);
  assert.equal(snapshot.openWork.intentGroups[0]?.anchor, 'Timeline');
  assert.equal(snapshot.openWork.workItemGroups[0]?.anchor, 'Timeline');
});

test('snapshot markdown includes required sections', () => {
  const snapshot = buildSnapshot(fixtureDetail(), new Date('2026-02-07T00:00:00.000Z'));
  const markdown = snapshotToMarkdown(snapshot);
  assert.match(markdown, /# Sidecar Project Snapshot/);
  assert.match(markdown, /## Status/);
  assert.match(markdown, /## Current Guardrails - Constraints/);
  assert.match(markdown, /## Open Work/);
  assert.match(markdown, /## Recent Highlights/);
  assert.match(markdown, /## Key Facts/);
  assert.match(markdown, /## Pinned Files/);
});
