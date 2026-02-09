import test from 'node:test';
import assert from 'node:assert/strict';
import type { PackDetail } from '../shared/types';
import { buildQuickBrief } from './quickBrief';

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
    facts: [],
    bullets: [
      { id: 'b1', type: 'constraint', text: 'Keep strict IPC boundaries', createdAt: '2026-02-01T00:00:00.000Z', source: 'prompt:pr_1' },
      { id: 'b2', type: 'do_not', text: 'Do not add telemetry', createdAt: '2026-02-01T00:00:00.000Z', source: 'prompt:pr_1' },
      { id: 'b3', type: 'open_question', text: 'Should we add plugin support?', createdAt: '2026-02-01T00:00:00.000Z', source: 'prompt:pr_1' }
    ],
    pinnedFiles: [],
    intents: [
      { id: 'i1', text: 'Polish timeline spacing', anchor: 'Timeline', status: 'open', createdAt: '2026-02-01T00:00:00.000Z', updatedAt: '2026-02-02T00:00:00.000Z', doneNote: null },
      { id: 'i2', text: 'Improve details panel flow', anchor: 'Timeline', status: 'open', createdAt: '2026-02-01T00:00:00.000Z', updatedAt: '2026-02-02T00:01:00.000Z', doneNote: null },
      { id: 'i3', text: 'Harden preload API', anchor: 'Security', status: 'open', createdAt: '2026-02-01T00:00:00.000Z', updatedAt: '2026-02-02T00:02:00.000Z', doneNote: null },
      { id: 'i4', text: 'Add update plan', anchor: 'Roadmap', status: 'open', createdAt: '2026-02-01T00:00:00.000Z', updatedAt: '2026-02-02T00:03:00.000Z', doneNote: null }
    ],
    promptEvents: [
      {
        id: 'pr_1',
        title: 'First prompt',
        content: 'line one',
        anchor: 'Timeline',
        threadId: null,
        linkedIntentIds: [],
        linkedOutputIds: [],
        promotedBulletIds: [],
        redactions: [],
        createdAt: '2026-02-01T00:00:00.000Z',
        author: 'karl'
      },
      {
        id: 'pr_2',
        title: 'Second prompt',
        content: 'line two',
        anchor: 'Timeline',
        threadId: null,
        linkedIntentIds: [],
        linkedOutputIds: [],
        promotedBulletIds: [],
        redactions: ['GENERIC_SECRET'],
        createdAt: '2026-02-02T00:00:00.000Z',
        author: 'karl'
      },
      {
        id: 'pr_3',
        title: 'Third prompt',
        content: 'line three',
        anchor: 'Timeline',
        threadId: null,
        linkedIntentIds: [],
        linkedOutputIds: [],
        promotedBulletIds: [],
        redactions: [],
        createdAt: '2026-02-03T00:00:00.000Z',
        author: 'karl'
      },
      {
        id: 'pr_4',
        title: 'Fourth prompt',
        content: 'line four',
        anchor: 'Timeline',
        threadId: null,
        linkedIntentIds: [],
        linkedOutputIds: [],
        promotedBulletIds: [],
        redactions: [],
        createdAt: '2026-02-04T00:00:00.000Z',
        author: 'karl'
      }
    ],
    outputs: [
      {
        id: 'out_1',
        linkedPromptId: 'pr_3',
        title: 'Agent review',
        source: { tool: 'Codex', model: 'unknown', mode: 'review' },
        anchor: 'Timeline',
        content: 'output one',
        redactions: [],
        truncated: false,
        createdAt: '2026-02-03T12:00:00.000Z',
        author: 'karl'
      },
      {
        id: 'out_2',
        linkedPromptId: 'pr_4',
        title: 'Agent plan',
        source: { tool: 'Codex', model: 'unknown', mode: 'plan' },
        anchor: 'Timeline',
        content: 'output two',
        redactions: ['JWT'],
        truncated: false,
        createdAt: '2026-02-04T12:00:00.000Z',
        author: 'karl'
      }
    ],
    summaryEvents: [],
    workItems: [],
    warnings: [],
    readmePreview: '',
    storeStatus: { exists: true, writable: true, lastLoaded: null, errors: [] }
  };
}

test('quick brief includes expected sections and omits empty ones', () => {
  const markdown = buildQuickBrief(fixtureDetail());
  assert.match(markdown, /# Sidecar Quick Brief/);
  assert.match(markdown, /## Constraints/);
  assert.match(markdown, /## Do Nots/);
  assert.match(markdown, /## Open Intents/);
  assert.match(markdown, /## Open Questions/);
  assert.match(markdown, /## Recent Prompts/);
  assert.match(markdown, /## Recent Agent Outputs/);
  assert.match(markdown, /## Instruction/);
});

test('quick brief keeps recent prompts in chronological order oldest to newest', () => {
  const markdown = buildQuickBrief(fixtureDetail(), { recentPromptsLimit: 3 });
  const second = markdown.indexOf('Second prompt');
  const third = markdown.indexOf('Third prompt');
  const fourth = markdown.indexOf('Fourth prompt');
  assert.ok(second < third && third < fourth);
});

test('quick brief truncates long entries at a boundary and keeps redaction markers', () => {
  const detail = fixtureDetail();
  detail.promptEvents[3] = {
    ...detail.promptEvents[3],
    content: `[REDACTED:JWT] ${'A'.repeat(1200)}`
  };

  const markdown = buildQuickBrief(detail, { maxCharsPerEntry: 800, recentPromptsLimit: 1 });
  assert.match(markdown, /\[\u2026continued in timeline\]/);
  assert.match(markdown, /\[REDACTED:JWT\]/);
});

test('quick brief truncation avoids mid-word cutoff', () => {
  const detail = fixtureDetail();
  detail.promptEvents[3] = {
    ...detail.promptEvents[3],
    content: 'alpha beta gamma delta epsilon zeta eta theta iota'
  };

  const markdown = buildQuickBrief(detail, { maxCharsPerEntry: 24, recentPromptsLimit: 1 });
  assert.match(markdown, /alpha beta gamma delta/);
  assert.doesNotMatch(markdown, /alpha beta gamma delt\[/);
});

test('quick brief limits intents and reports overflow', () => {
  const markdown = buildQuickBrief(fixtureDetail());
  assert.match(markdown, /\.\.\.and 1 more open intents/);
});
