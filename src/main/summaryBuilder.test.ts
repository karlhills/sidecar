import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSummaryMarkdown } from './summaryBuilder';
import { redactText } from './redaction';

test('summary builder includes required sections and truncates prompt text at a logical boundary', () => {
  const markdown = buildSummaryMarkdown({
    pack: { name: 'Demo', rootPath: '/repo/demo', goal: 'Ship feature' },
    prompts: [
      {
        id: 'pr_1',
        title: 'First',
        content: 'A'.repeat(260),
        anchor: 'Core',
        threadId: 'th_1',
        linkedIntentIds: [],
        linkedOutputIds: [],
        promotedBulletIds: [],
        redactions: [],
        createdAt: '2026-02-01T00:00:00.000Z',
        author: 'karl'
      }
    ],
    outputs: [],
    bullets: [],
    intents: [],
    facts: [{ id: 'f_1', kind: 'stack', key: 'runtime', value: 'Node.js', source: 'scan' }],
    input: {
      preset: 'current_state',
      selection: { mode: 'last_n', ids: ['pr_1'], count: 1 },
      toggles: {
        includePackFacts: true,
        includeOpenIntents: true,
        includePromotedBullets: true,
        includeOnlyAnchoredIntents: false,
        includeFullPromptText: true,
        includeAgentOutputs: true,
        includeOnlyOutputsLinkedToSelectedPrompts: true
      },
      limits: {
        maxPromptCharsPerEntry: 200,
        maxOutputCharsPerEntry: 200
      }
    }
  });

  assert.match(markdown, /# Sidecar Timeline Summarization Brief/);
  assert.match(markdown, /## Task for the assistant/);
  assert.match(markdown, /## Timeline Prompts \(chronological\)/);
  assert.match(markdown, /\[\u2026continued in source timeline\]/);
});

test('summary truncation avoids mid-word cutoff', () => {
  const markdown = buildSummaryMarkdown({
    pack: { name: 'Demo', rootPath: '/repo/demo', goal: '' },
    prompts: [
      {
        id: 'pr_1',
        title: 'Word Boundary',
        content: 'alpha beta gamma delta epsilon zeta eta theta iota',
        anchor: null,
        threadId: null,
        linkedIntentIds: [],
        linkedOutputIds: [],
        promotedBulletIds: [],
        redactions: [],
        createdAt: '2026-02-01T00:00:00.000Z',
        author: 'karl'
      }
    ],
    outputs: [],
    bullets: [],
    intents: [],
    facts: [],
    input: {
      preset: 'current_state',
      selection: { mode: 'manual', ids: ['pr_1'] },
      toggles: {
        includePackFacts: false,
        includeOpenIntents: false,
        includePromotedBullets: false,
        includeOnlyAnchoredIntents: false,
        includeFullPromptText: true,
        includeAgentOutputs: false,
        includeOnlyOutputsLinkedToSelectedPrompts: true
      },
      limits: {
        maxPromptCharsPerEntry: 24,
        maxOutputCharsPerEntry: 200
      }
    }
  });

  assert.match(markdown, /alpha beta gamma delta/);
  assert.doesNotMatch(markdown, /alpha beta gamma delt\[/);
});

test('summary keeps prompts in chronological order', () => {
  const markdown = buildSummaryMarkdown({
    pack: { name: 'Demo', rootPath: '/repo/demo', goal: '' },
    prompts: [
      {
        id: 'pr_1',
        title: 'Older',
        content: 'old',
        anchor: null,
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
        title: 'Newer',
        content: 'new',
        anchor: null,
        threadId: null,
        linkedIntentIds: [],
        linkedOutputIds: [],
        promotedBulletIds: [],
        redactions: [],
        createdAt: '2026-02-02T00:00:00.000Z',
        author: 'karl'
      }
    ],
    outputs: [],
    bullets: [],
    intents: [],
    facts: [],
    input: {
      preset: 'change_log',
      selection: { mode: 'manual', ids: ['pr_1', 'pr_2'] },
      toggles: {
        includePackFacts: false,
        includeOpenIntents: false,
        includePromotedBullets: false,
        includeOnlyAnchoredIntents: false,
        includeFullPromptText: false,
        includeAgentOutputs: false,
        includeOnlyOutputsLinkedToSelectedPrompts: true
      },
      limits: {
        maxPromptCharsPerEntry: 200,
        maxOutputCharsPerEntry: 200
      }
    }
  });

  const older = markdown.indexOf('Older');
  const newer = markdown.indexOf('Newer');
  assert.ok(older < newer);
});

test('summary includes outputs linked to selected prompts', () => {
  const markdown = buildSummaryMarkdown({
    pack: { name: 'Demo', rootPath: '/repo/demo', goal: '' },
    prompts: [
      {
        id: 'pr_1',
        title: 'Asset optimizer flow',
        content: 'prompt text',
        anchor: 'Asset Manager',
        threadId: null,
        linkedIntentIds: [],
        linkedOutputIds: ['out_1'],
        promotedBulletIds: [],
        redactions: [],
        createdAt: '2026-02-01T00:00:00.000Z',
        author: 'karl'
      }
    ],
    outputs: [
      {
        id: 'out_1',
        linkedPromptId: 'pr_1',
        title: 'AI review of asset optimizer',
        source: { tool: 'Codex', model: 'unknown', mode: 'review' },
        anchor: 'Asset Manager',
        content: 'Review details',
        redactions: [],
        truncated: false,
        createdAt: '2026-02-01T00:10:00.000Z',
        author: 'karl'
      }
    ],
    bullets: [],
    intents: [],
    facts: [],
    input: {
      preset: 'decisions_constraints',
      selection: { mode: 'manual', ids: ['pr_1'] },
      toggles: {
        includePackFacts: false,
        includeOpenIntents: false,
        includePromotedBullets: false,
        includeOnlyAnchoredIntents: false,
        includeFullPromptText: false,
        includeAgentOutputs: true,
        includeOnlyOutputsLinkedToSelectedPrompts: true
      },
      limits: {
        maxPromptCharsPerEntry: 200,
        maxOutputCharsPerEntry: 200
      }
    }
  });

  assert.match(markdown, /## Agent Outputs/);
  assert.match(markdown, /AI review of asset optimizer/);
  assert.match(markdown, /linked to "Asset optimizer flow"/);
});

test('summary output can be redacted deterministically', () => {
  const markdown = buildSummaryMarkdown({
    pack: { name: 'Demo', rootPath: '/repo/demo', goal: 'token=abc123' },
    prompts: [
      {
        id: 'pr_1',
        title: 'Secrets',
        content: 'sk-1234567890ABCDEFGHIJKLMNOPQRST',
        anchor: null,
        threadId: null,
        linkedIntentIds: [],
        linkedOutputIds: [],
        promotedBulletIds: [],
        redactions: [],
        createdAt: '2026-02-01T00:00:00.000Z',
        author: 'karl'
      }
    ],
    outputs: [
      {
        id: 'out_1',
        linkedPromptId: 'pr_1',
        title: 'Output with JWT',
        source: { tool: 'Codex', model: 'unknown', mode: 'analysis' },
        anchor: null,
        content: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.aaaa.bbbb',
        redactions: [],
        truncated: false,
        createdAt: '2026-02-01T00:10:00.000Z',
        author: 'karl'
      }
    ],
    bullets: [],
    intents: [],
    facts: [],
    input: {
      preset: 'next_actions',
      selection: { mode: 'last_n', ids: ['pr_1'], count: 1 },
      toggles: {
        includePackFacts: false,
        includeOpenIntents: false,
        includePromotedBullets: false,
        includeOnlyAnchoredIntents: false,
        includeFullPromptText: true,
        includeAgentOutputs: true,
        includeOnlyOutputsLinkedToSelectedPrompts: true
      },
      limits: {
        maxPromptCharsPerEntry: 200,
        maxOutputCharsPerEntry: 200
      }
    }
  });

  const redacted = redactText(markdown);
  assert.match(redacted.redactedText, /\[REDACTED:OPENAI_KEY\]/);
  assert.match(redacted.redactedText, /token=\[REDACTED:GENERIC_SECRET\]/);
  assert.match(redacted.redactedText, /\[REDACTED:JWT\]/);
});
