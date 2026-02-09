import fs from 'node:fs';
import path from 'node:path';
import type { AgentOutput, PackDetail, PromptEvent, SummaryEvent } from '../shared/types';

const MAX_FILE_BYTES = 200 * 1024;
const MIN_EXCERPT_CHARS = 200;

interface BuildConfig {
  promptLimit: number;
  outputLimit: number;
  summaryLimit: number;
  excerptChars: number;
  workPerAnchor: number;
  intentsPerAnchor: number;
  questionLimit: number;
}

interface BuildResult {
  markdown: string;
  stats: {
    bytes: number;
    promptCount: number;
    outputCount: number;
    summaryCount: number;
    excerptChars: number;
  };
}

function bytes(text: string): number {
  return Buffer.byteLength(text, 'utf8');
}

function formatTs(ts: string): string {
  const date = new Date(ts);
  const iso = Number.isNaN(date.getTime()) ? ts : date.toISOString();
  return iso.replace('T', ' ').slice(0, 16);
}

function byTsDesc<T extends { createdAt: string; id: string }>(items: T[]): T[] {
  return [...items].sort((a, b) =>
    a.createdAt === b.createdAt ? b.id.localeCompare(a.id) : b.createdAt.localeCompare(a.createdAt)
  );
}

function clipAtBoundary(input: string, maxChars: number): string {
  if (input.length <= maxChars) return input;
  const forwardWindow = Math.min(input.length, maxChars + 80);
  const backwardSlice = input.slice(0, maxChars);
  const forwardSlice = input.slice(0, forwardWindow);
  const softFloor = Math.max(0, Math.floor(maxChars * 0.65));
  const boundaryMatchers = [/\n\n/g, /[.!?]\s+/g, /\n/g, /;\s+/g, /,\s+/g, /\s+/g];

  let cut = -1;
  for (const matcher of boundaryMatchers) {
    let match = matcher.exec(forwardSlice);
    while (match) {
      const candidate = match.index + match[0].length;
      if (candidate >= maxChars) {
        cut = candidate;
        break;
      }
      match = matcher.exec(forwardSlice);
    }
    if (cut !== -1) break;
  }

  if (cut === -1) {
    for (const matcher of boundaryMatchers) {
      let match = matcher.exec(backwardSlice);
      while (match) {
        const candidate = match.index + match[0].length;
        if (candidate > cut) cut = candidate;
        match = matcher.exec(backwardSlice);
      }
    }
  }

  if (cut < softFloor) {
    const whitespace = backwardSlice.lastIndexOf(' ');
    cut = whitespace >= softFloor ? whitespace + 1 : maxChars;
  }

  return `${input.slice(0, Math.max(1, cut)).trimEnd()}\n[…] [TRUNCATED]`;
}

function renderRecentPrompt(prompt: PromptEvent, excerptChars: number): string {
  const extra: string[] = [];
  if (prompt.anchor) extra.push(`anchor: ${prompt.anchor}`);
  if (prompt.threadId) extra.push(`thread: ${prompt.threadId.slice(0, 8)}`);
  const heading = `[${formatTs(prompt.createdAt)}] ${prompt.title}${extra.length ? ` (${extra.join(', ')})` : ''}`;
  const excerpt = clipAtBoundary(prompt.content, excerptChars).replace(/\n/g, '\n  ');
  return `- ${heading}\n  ${excerpt}`;
}

function renderRecentOutput(output: AgentOutput, promptsById: Map<string, PromptEvent>, excerptChars: number): string {
  const linkedTitle = output.linkedPromptId ? promptsById.get(output.linkedPromptId)?.title ?? null : null;
  const line = `- [${formatTs(output.createdAt)}] ${output.title} (source: ${output.source.tool} · ${output.source.mode}${linkedTitle ? `, linked prompt: ${linkedTitle}` : ''})`;
  const excerpt = clipAtBoundary(output.content, excerptChars).replace(/\n/g, '\n  ');
  return `${line}\n  ${excerpt}`;
}

function renderRecentSummary(summary: SummaryEvent): string {
  const selection = summary.selection.mode === 'manual'
    ? `manual (${summary.selection.ids.length})`
    : summary.selection.mode;
  return `- [${formatTs(summary.createdAt)}] ${summary.preset.replace(/_/g, ' ')} (${selection})`;
}

function renderContextMarkdown(detail: PackDetail, generatedAt: string, config: BuildConfig): string {
  const constraints = detail.bullets.filter((item) => item.type === 'constraint');
  const doNots = detail.bullets.filter((item) => item.type === 'do_not');
  const openQuestions = detail.bullets.filter((item) => item.type === 'open_question').slice(0, config.questionLimit);

  const work = detail.workItems
    .filter((item) => item.status === 'open' || item.status === 'doing')
    .sort((a, b) => (a.updatedAt === b.updatedAt ? a.id.localeCompare(b.id) : b.updatedAt.localeCompare(a.updatedAt)));
  const intents = detail.intents
    .filter((item) => item.status === 'open')
    .sort((a, b) => (a.updatedAt === b.updatedAt ? a.id.localeCompare(b.id) : b.updatedAt.localeCompare(a.updatedAt)));

  const workByAnchor = new Map<string, typeof work>();
  for (const item of work) {
    const key = item.anchor ?? 'Unassigned';
    workByAnchor.set(key, [...(workByAnchor.get(key) ?? []), item]);
  }

  const intentsByAnchor = new Map<string, typeof intents>();
  for (const item of intents) {
    const key = item.anchor ?? 'Unassigned';
    intentsByAnchor.set(key, [...(intentsByAnchor.get(key) ?? []), item]);
  }

  const recentPrompts = byTsDesc(detail.promptEvents).slice(0, config.promptLimit).reverse();
  const recentOutputs = byTsDesc(detail.outputs).slice(0, config.outputLimit).reverse();
  const recentSummaries = byTsDesc(detail.summaryEvents).slice(0, config.summaryLimit).reverse();
  const promptsById = new Map(detail.promptEvents.map((item) => [item.id, item]));

  const factsByKind = new Map<string, string[]>();
  for (const fact of detail.facts) {
    const key = fact.kind;
    const line = `${fact.key}: ${fact.value}`;
    factsByKind.set(key, [...(factsByKind.get(key) ?? []), line]);
  }

  const lines: string[] = [
    '# Sidecar Context',
    `> Generated by Sidecar on ${generatedAt}`,
    '> This file is generated. Do not edit by hand.',
    '> Redactions applied where necessary.',
    '',
    '## Project',
    `- Name: ${detail.pack.name}`,
    `- Goal: ${detail.pack.goal || '(not set)'}`,
    `- Root: ${detail.pack.rootPath}`,
    `- Sidecar Store: ${detail.pack.sidecarStorePath}`
  ];

  if (constraints.length) {
    lines.push('', '## Constraints');
    for (const item of constraints) lines.push(`- ${item.text}`);
  }

  if (doNots.length) {
    lines.push('', '## Do Not');
    for (const item of doNots) lines.push(`- ${item.text}`);
  }

  if (workByAnchor.size) {
    lines.push('', '## Open Work');
    for (const [anchor, items] of [...workByAnchor.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      lines.push(`### ${anchor}`);
      for (const item of items.slice(0, config.workPerAnchor)) {
        lines.push(`- ${item.text}`);
      }
    }
  }

  if (intentsByAnchor.size) {
    lines.push('', '## Open Intents');
    for (const [anchor, items] of [...intentsByAnchor.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      lines.push(`### ${anchor}`);
      for (const item of items.slice(0, config.intentsPerAnchor)) {
        lines.push(`- ${item.text}`);
      }
    }
  }

  if (openQuestions.length) {
    lines.push('', '## Open Questions');
    for (const item of openQuestions) lines.push(`- ${item.text}`);
  }

  lines.push('', '## Recent Context', '### Recent Prompts');
  if (!recentPrompts.length) lines.push('- (none)');
  for (const item of recentPrompts) lines.push(renderRecentPrompt(item, config.excerptChars));

  lines.push('', '### Recent Agent Outputs');
  if (!recentOutputs.length) lines.push('- (none)');
  for (const item of recentOutputs) lines.push(renderRecentOutput(item, promptsById, config.excerptChars));

  lines.push('', '### Recent Summaries');
  if (!recentSummaries.length) lines.push('- (none)');
  for (const item of recentSummaries) lines.push(renderRecentSummary(item));

  lines.push('', '## Key Facts');
  if (factsByKind.size === 0) {
    lines.push('- (none)');
  } else {
    for (const [kind, kindFacts] of [...factsByKind.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      lines.push(`- ${kind}:`);
      for (const line of kindFacts.slice(0, 8)) lines.push(`  - ${line}`);
    }
  }

  if (detail.pinnedFiles.length) {
    lines.push('- Pinned Files:');
    for (const file of detail.pinnedFiles.slice(0, 20)) {
      lines.push(`  - ${file.path} — ${file.label}`);
    }
  }

  lines.push('', '## Notes');
  lines.push('- For full history, see .sidecar/ NDJSON logs.');
  lines.push('- If this file seems stale, regenerate from Sidecar.');

  return lines.join('\n');
}

export function buildContextMarkdown(detail: PackDetail, redact: (value: string) => { redactedText: string }): BuildResult {
  let config: BuildConfig = {
    promptLimit: 3,
    outputLimit: 2,
    summaryLimit: 2,
    excerptChars: 800,
    workPerAnchor: 5,
    intentsPerAnchor: 5,
    questionLimit: 8
  };

  const generatedAt = new Date().toISOString();
  let markdown = '';
  let measuredBytes = 0;

  for (let attempts = 0; attempts < 12; attempts += 1) {
    const raw = renderContextMarkdown(detail, generatedAt, config);
    markdown = redact(raw).redactedText;
    measuredBytes = bytes(markdown);
    if (measuredBytes <= MAX_FILE_BYTES) {
      return {
        markdown,
        stats: {
          bytes: measuredBytes,
          promptCount: config.promptLimit,
          outputCount: config.outputLimit,
          summaryCount: config.summaryLimit,
          excerptChars: config.excerptChars
        }
      };
    }

    if (config.excerptChars > MIN_EXCERPT_CHARS) {
      config = { ...config, excerptChars: Math.max(MIN_EXCERPT_CHARS, Math.floor(config.excerptChars * 0.75)) };
      continue;
    }
    if (config.promptLimit > 1) {
      config = { ...config, promptLimit: config.promptLimit - 1 };
      continue;
    }
    if (config.outputLimit > 1) {
      config = { ...config, outputLimit: config.outputLimit - 1 };
      continue;
    }
    if (config.summaryLimit > 1) {
      config = { ...config, summaryLimit: config.summaryLimit - 1 };
      continue;
    }
    break;
  }

  if (bytes(markdown) > MAX_FILE_BYTES) {
    const clipped = Buffer.from(markdown, 'utf8').slice(0, MAX_FILE_BYTES - 64).toString('utf8');
    markdown = `${clipped.trimEnd()}\n\n[File clipped to size limit]`;
    measuredBytes = bytes(markdown);
  }

  return {
    markdown,
    stats: {
      bytes: measuredBytes,
      promptCount: config.promptLimit,
      outputCount: config.outputLimit,
      summaryCount: config.summaryLimit,
      excerptChars: config.excerptChars
    }
  };
}

export function writeContextFileAtomic(targetPath: string, markdown: string): { path: string; bytes: number } {
  const resolved = path.resolve(targetPath);
  const dir = path.dirname(resolved);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${resolved}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, markdown, 'utf8');
  fs.renameSync(tmp, resolved);
  return { path: resolved, bytes: bytes(markdown) };
}
