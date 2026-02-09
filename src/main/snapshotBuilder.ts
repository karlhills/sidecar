import type {
  Intent,
  Pack,
  PackBullet,
  PackDetail,
  PackFact,
  PromptEvent,
  SnapshotDto,
  SummaryEvent,
  AgentOutput
} from '../shared/types';

const DAY_MS = 24 * 60 * 60 * 1000;

function withinLastDays(ts: string, now: Date, days: number): boolean {
  const stamp = Date.parse(ts);
  if (Number.isNaN(stamp)) return false;
  return stamp >= now.getTime() - days * DAY_MS;
}

function sortDescByTs<T extends { createdAt: string; id: string }>(items: T[]): T[] {
  return [...items].sort((a, b) =>
    a.createdAt === b.createdAt ? b.id.localeCompare(a.id) : b.createdAt.localeCompare(a.createdAt)
  );
}

function collectLastActivity(
  prompts: PromptEvent[],
  outputs: AgentOutput[],
  summaries: SummaryEvent[],
  bullets: PackBullet[],
  intents: Intent[]
): string | null {
  const candidates: string[] = [];
  for (const item of prompts) candidates.push(item.createdAt);
  for (const item of outputs) candidates.push(item.createdAt);
  for (const item of summaries) candidates.push(item.createdAt);
  for (const item of bullets) candidates.push(item.createdAt);
  for (const item of intents) candidates.push(item.updatedAt || item.createdAt);
  if (!candidates.length) return null;
  return [...candidates].sort((a, b) => b.localeCompare(a))[0] ?? null;
}

function groupFacts(facts: PackFact[]): SnapshotDto['keyFacts']['groups'] {
  const priorityKinds = ['stack', 'dependency', 'command', 'signal', 'file'];
  const grouped = new Map<string, PackFact[]>();
  for (const fact of facts) {
    grouped.set(fact.kind, [...(grouped.get(fact.kind) ?? []), fact]);
  }

  const orderedKinds = [
    ...priorityKinds.filter((kind) => grouped.has(kind)),
    ...[...grouped.keys()].filter((kind) => !priorityKinds.includes(kind)).sort((a, b) => a.localeCompare(b))
  ];

  return orderedKinds
    .map((kind) => ({ kind, facts: (grouped.get(kind) ?? []).slice(0, 8) }))
    .filter((group) => group.facts.length > 0)
    .slice(0, 6);
}

function linkPromptTitle(promptMap: Map<string, PromptEvent>, promptId: string | null): string | null {
  if (!promptId) return null;
  return promptMap.get(promptId)?.title ?? null;
}

export function buildSnapshot(detail: PackDetail, now = new Date()): SnapshotDto {
  const openIntents = detail.intents.filter((intent) => intent.status === 'open');
  const openQuestions = detail.bullets.filter((bullet) => bullet.type === 'open_question');
  const constraints = detail.bullets.filter((bullet) => bullet.type === 'constraint');
  const doNots = detail.bullets.filter((bullet) => bullet.type === 'do_not');
  const openOrDoingWork = detail.workItems.filter((item) => item.status === 'open' || item.status === 'doing');
  const prompts = sortDescByTs(detail.promptEvents);
  const outputs = sortDescByTs(detail.outputs);
  const summaries = sortDescByTs(detail.summaryEvents);

  const promptMap = new Map(detail.promptEvents.map((prompt) => [prompt.id, prompt]));

  const promptsLast7Days = detail.promptEvents.filter((event) => withinLastDays(event.createdAt, now, 7)).length;
  const outputsLast7Days = detail.outputs.filter((event) => withinLastDays(event.createdAt, now, 7)).length;
  const summariesLast7Days = detail.summaryEvents.filter((event) => withinLastDays(event.createdAt, now, 7)).length;

  const promptRedactionsLast7Days = detail.promptEvents
    .filter((event) => withinLastDays(event.createdAt, now, 7))
    .reduce((sum, event) => sum + event.redactions.length, 0);
  const outputRedactionsLast7Days = detail.outputs
    .filter((event) => withinLastDays(event.createdAt, now, 7))
    .reduce((sum, event) => sum + event.redactions.length, 0);
  const summaryRedactionsLast7Days = detail.summaryEvents
    .filter((event) => withinLastDays(event.createdAt, now, 7))
    .reduce((sum, event) => sum + event.redactions.length, 0);

  const intentGroupsMap = new Map<string, Intent[]>();
  for (const intent of openIntents) {
    const anchor = intent.anchor ?? 'Unassigned';
    intentGroupsMap.set(anchor, [...(intentGroupsMap.get(anchor) ?? []), intent]);
  }

  const intentGroups = [...intentGroupsMap.entries()]
    .map(([anchor, intents]) => ({
      anchor,
      intents: [...intents].sort((a, b) =>
        a.updatedAt === b.updatedAt ? a.id.localeCompare(b.id) : b.updatedAt.localeCompare(a.updatedAt)
      )
    }))
    .sort((a, b) => (a.intents.length === b.intents.length ? a.anchor.localeCompare(b.anchor) : b.intents.length - a.intents.length));

  const workGroupsMap = new Map<string, typeof openOrDoingWork>();
  for (const item of openOrDoingWork) {
    const anchor = item.anchor ?? 'Unassigned';
    workGroupsMap.set(anchor, [...(workGroupsMap.get(anchor) ?? []), item]);
  }
  const workItemGroups = [...workGroupsMap.entries()]
    .map(([anchor, items]) => ({
      anchor,
      items: [...items].sort((a, b) =>
        a.updatedAt === b.updatedAt ? a.id.localeCompare(b.id) : b.updatedAt.localeCompare(a.updatedAt)
      )
    }))
    .sort((a, b) => (a.items.length === b.items.length ? a.anchor.localeCompare(b.anchor) : b.items.length - a.items.length));

  return {
    generatedAt: now.toISOString(),
    pack: {
      id: detail.pack.id,
      name: detail.pack.name,
      goal: detail.pack.goal,
      rootPath: detail.pack.rootPath,
      storePath: detail.pack.sidecarStorePath
    },
    status: {
      lastActivityTs: collectLastActivity(detail.promptEvents, detail.outputs, detail.summaryEvents, detail.bullets, detail.intents),
      promptsLast7Days,
      outputsLast7Days,
      summariesLast7Days,
      redactionsLast7Days: promptRedactionsLast7Days + outputRedactionsLast7Days + summaryRedactionsLast7Days,
      openIntentsCount: openIntents.length,
      openQuestionsCount: openQuestions.length
    },
    guardrails: {
      constraints,
      doNots
    },
    openWork: {
      intentGroups,
      openQuestions,
      workItemGroups
    },
    recent: {
      prompts: prompts.slice(0, 5).map((prompt) => ({
        id: prompt.id,
        title: prompt.title,
        ts: prompt.createdAt,
        anchor: prompt.anchor
      })),
      outputs: outputs.slice(0, 3).map((output) => ({
        id: output.id,
        title: output.title,
        ts: output.createdAt,
        source: output.source,
        linkedPromptId: output.linkedPromptId,
        linkedPromptTitle: linkPromptTitle(promptMap, output.linkedPromptId)
      })),
      summaries: summaries.slice(0, 2).map((summary) => ({
        id: summary.id,
        preset: summary.preset,
        ts: summary.createdAt
      }))
    },
    keyFacts: {
      groups: groupFacts(detail.facts),
      pinnedFiles: detail.pinnedFiles
    }
  };
}

function formatBulletSection(title: string, bullets: string[]): string {
  return [`## ${title}`, bullets.length ? bullets.map((line) => `- ${line}`).join('\n') : '- (none)'].join('\n');
}

export function snapshotToMarkdown(snapshot: SnapshotDto): string {
  const lines: string[] = [];

  lines.push('# Sidecar Project Snapshot');
  lines.push(`Pack: ${snapshot.pack.name}`);
  lines.push(`Goal: ${snapshot.pack.goal || '(not set)'}`);
  lines.push(`Root: ${snapshot.pack.rootPath}`);
  lines.push(`Store: ${snapshot.pack.storePath}`);
  lines.push(`Generated: ${snapshot.generatedAt}`);
  lines.push('');

  lines.push('## Status');
  lines.push(`- Last activity: ${snapshot.status.lastActivityTs ?? '(none)'}`);
  lines.push(`- Last 7 days: prompts ${snapshot.status.promptsLast7Days}, outputs ${snapshot.status.outputsLast7Days}, summaries ${snapshot.status.summariesLast7Days}`);
  lines.push(`- Open intents: ${snapshot.status.openIntentsCount}`);
  lines.push(`- Open questions: ${snapshot.status.openQuestionsCount}`);
  lines.push(`- Redactions (last 7 days): ${snapshot.status.redactionsLast7Days}`);
  lines.push('');

  lines.push(formatBulletSection('Current Guardrails - Constraints', snapshot.guardrails.constraints.map((item) => item.text)));
  lines.push('');
  lines.push(formatBulletSection('Current Guardrails - Do-nots', snapshot.guardrails.doNots.map((item) => item.text)));
  lines.push('');

  lines.push('## Open Work');
  lines.push('- Work items (open/doing):');
  if (!snapshot.openWork.workItemGroups.length) {
    lines.push('  - (none)');
  } else {
    for (const group of snapshot.openWork.workItemGroups) {
      lines.push(`  - ${group.anchor}:`);
      for (const item of group.items.slice(0, 5)) {
        lines.push(`    - ${item.text} [${item.status}]`);
      }
    }
  }
  if (!snapshot.openWork.intentGroups.length) {
    lines.push('- Open intents by anchor: (none)');
  } else {
    lines.push('- Open intents by anchor:');
    for (const group of snapshot.openWork.intentGroups) {
      lines.push(`  - ${group.anchor}:`);
      for (const intent of group.intents) {
        lines.push(`    - ${intent.text}`);
      }
    }
  }
  lines.push('- Open questions:');
  if (!snapshot.openWork.openQuestions.length) {
    lines.push('  - (none)');
  } else {
    for (const item of snapshot.openWork.openQuestions) {
      lines.push(`  - ${item.text}`);
    }
  }
  lines.push('');

  lines.push('## Recent Highlights');
  lines.push('- Prompts:');
  if (!snapshot.recent.prompts.length) lines.push('  - (none)');
  for (const item of snapshot.recent.prompts) {
    lines.push(`  - [${item.ts}] ${item.title}${item.anchor ? ` (anchor: ${item.anchor})` : ''}`);
  }
  lines.push('- Agent outputs:');
  if (!snapshot.recent.outputs.length) lines.push('  - (none)');
  for (const item of snapshot.recent.outputs) {
    lines.push(`  - [${item.ts}] ${item.title} (${item.source.tool} · ${item.source.mode})${item.linkedPromptTitle ? ` — linked to "${item.linkedPromptTitle}"` : ''}`);
  }
  lines.push('- Summaries:');
  if (!snapshot.recent.summaries.length) lines.push('  - (none)');
  for (const item of snapshot.recent.summaries) {
    lines.push(`  - [${item.ts}] ${item.preset.replace(/_/g, ' ')}`);
  }
  lines.push('');

  lines.push('## Key Facts');
  if (!snapshot.keyFacts.groups.length) {
    lines.push('- (none)');
  } else {
    for (const group of snapshot.keyFacts.groups) {
      lines.push(`### ${group.kind}`);
      for (const fact of group.facts) {
        lines.push(`- ${fact.key}: ${fact.value}`);
      }
    }
  }
  lines.push('');

  lines.push('## Pinned Files');
  if (!snapshot.keyFacts.pinnedFiles.length) {
    lines.push('- (none)');
  } else {
    for (const pinned of snapshot.keyFacts.pinnedFiles) {
      lines.push(`- ${pinned.label}: ${pinned.path}`);
    }
  }
  lines.push('');

  return lines.join('\n');
}

export function snapshotDefaultFilename(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `snapshot-${y}${m}${d}-${hh}${mm}.md`;
}
