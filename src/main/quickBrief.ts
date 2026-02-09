import type { PackDetail, PromptEvent, QuickBriefOptions } from '../shared/types';

const DEFAULT_PROMPTS_LIMIT = 3;
const DEFAULT_OUTPUTS_LIMIT = 2;
const DEFAULT_MAX_CHARS = 800;

function truncate(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const window = text.slice(0, maxChars);
  const softFloor = Math.max(0, Math.floor(maxChars * 0.65));
  const boundaryMatchers = [/\n\n/g, /[.!?]\s+/g, /\n/g, /;\s+/g, /,\s+/g, /\s+/g];

  let cutIndex = -1;
  for (const matcher of boundaryMatchers) {
    let match = matcher.exec(window);
    while (match) {
      const candidate = match.index + match[0].length;
      if (candidate > cutIndex) cutIndex = candidate;
      match = matcher.exec(window);
    }
  }

  if (cutIndex < softFloor) {
    const whitespaceCut = window.lastIndexOf(' ');
    cutIndex = whitespaceCut >= softFloor ? whitespaceCut + 1 : maxChars;
  }

  const clipped = window.slice(0, Math.max(1, cutIndex)).trimEnd();
  return `${clipped}\n[…continued in timeline]`;
}

function promptDisplayTitle(prompt: PromptEvent): string {
  if (prompt.title?.trim()) return prompt.title.trim();
  const line = prompt.content
    .split(/\r?\n/)
    .map((item) => item.trim())
    .find(Boolean);
  return line ? line.slice(0, 120) : 'Prompt';
}

function sortDescByTs<T extends { createdAt: string; id: string }>(items: T[]): T[] {
  return [...items].sort((a, b) =>
    a.createdAt === b.createdAt ? b.id.localeCompare(a.id) : b.createdAt.localeCompare(a.createdAt)
  );
}

export function buildQuickBrief(detail: PackDetail, options?: QuickBriefOptions): string {
  const promptLimit = Math.max(1, options?.recentPromptsLimit ?? DEFAULT_PROMPTS_LIMIT);
  const outputLimit = Math.max(1, options?.recentOutputsLimit ?? DEFAULT_OUTPUTS_LIMIT);
  const maxChars = Math.max(200, options?.maxCharsPerEntry ?? DEFAULT_MAX_CHARS);

  const constraints = detail.bullets.filter((bullet) => bullet.type === 'constraint');
  const doNots = detail.bullets.filter((bullet) => bullet.type === 'do_not');
  const openQuestions = detail.bullets.filter((bullet) => bullet.type === 'open_question').slice(0, 5);

  const openIntents = detail.intents.filter((intent) => intent.status === 'open');
  const openOrDoingWork = detail.workItems
    .filter((item) => item.status === 'open' || item.status === 'doing')
    .slice(0, 3);
  const groupedIntents = new Map<string, typeof openIntents>();
  for (const intent of openIntents) {
    const key = intent.anchor ?? 'Unassigned';
    groupedIntents.set(key, [...(groupedIntents.get(key) ?? []), intent]);
  }

  const anchorGroups = [...groupedIntents.entries()]
    .map(([anchor, intents]) => ({
      anchor,
      intents: [...intents].sort((a, b) =>
        a.updatedAt === b.updatedAt ? a.id.localeCompare(b.id) : b.updatedAt.localeCompare(a.updatedAt)
      )
    }))
    .sort((a, b) => (a.intents.length === b.intents.length ? a.anchor.localeCompare(b.anchor) : b.intents.length - a.intents.length));

  const includedAnchorGroups = anchorGroups.slice(0, 2);
  const includedIntentCount = includedAnchorGroups.reduce((sum, group) => sum + Math.min(group.intents.length, 3), 0);
  const hiddenIntentCount = Math.max(0, openIntents.length - includedIntentCount);

  const recentPrompts = sortDescByTs(detail.promptEvents)
    .slice(0, promptLimit)
    .reverse();

  const promptById = new Map(detail.promptEvents.map((prompt) => [prompt.id, prompt]));

  const recentOutputs = sortDescByTs(detail.outputs)
    .slice(0, outputLimit)
    .reverse();

  const lines: string[] = [];

  lines.push('# Sidecar Quick Brief');
  lines.push(`Pack: ${detail.pack.name}`);
  lines.push(`Goal: ${detail.pack.goal || '(not set)'}`);
  lines.push(`Generated: ${new Date().toISOString()}`);
  lines.push('Note: Redactions applied');

  if (!detail.promptEvents.length && !detail.outputs.length && !detail.summaryEvents.length && !detail.intents.length && !detail.bullets.length) {
    lines.push('');
    lines.push('No recent activity');
  }

  if (constraints.length) {
    lines.push('');
    lines.push('## Constraints');
    for (const item of constraints) lines.push(`- ${item.text}`);
  }

  if (doNots.length) {
    lines.push('');
    lines.push('## Do Nots');
    for (const item of doNots) lines.push(`- ${item.text}`);
  }

  if (openIntents.length) {
    lines.push('');
    lines.push('## Open Intents');
    for (const group of includedAnchorGroups) {
      lines.push(`- ${group.anchor}:`);
      for (const intent of group.intents.slice(0, 3)) {
        lines.push(`  - ${intent.text}`);
      }
    }
    if (hiddenIntentCount > 0) {
      lines.push(`- ...and ${hiddenIntentCount} more open intents`);
    }
  }

  if (openOrDoingWork.length) {
    lines.push('');
    lines.push('## Work Items');
    for (const item of openOrDoingWork) {
      lines.push(`- ${item.text}${item.anchor ? ` (${item.anchor})` : ''} [${item.status}]`);
    }
  }

  if (openQuestions.length) {
    lines.push('');
    lines.push('## Open Questions');
    for (const item of openQuestions) lines.push(`- ${item.text}`);
  }

  lines.push('');
  lines.push('## Recent Prompts');
  if (!recentPrompts.length) {
    lines.push('- (none)');
  } else {
    for (const prompt of recentPrompts) {
      lines.push(`- [${prompt.createdAt}] ${promptDisplayTitle(prompt)}`);
      lines.push(`  ${truncate(prompt.content, maxChars).replace(/\n/g, '\n  ')}`);
    }
  }

  if (recentOutputs.length) {
    lines.push('');
    lines.push('## Recent Agent Outputs');
    for (const output of recentOutputs) {
      const linkedPrompt = output.linkedPromptId ? promptById.get(output.linkedPromptId) : null;
      const linkedPart = linkedPrompt ? `, linked: ${linkedPrompt.title}` : '';
      lines.push(`- [${output.createdAt}] ${output.source.tool} · ${output.source.mode}${linkedPart}`);
      lines.push(`  ${truncate(output.content, maxChars).replace(/\n/g, '\n  ')}`);
    }
  }

  lines.push('');
  lines.push('## Instruction');
  lines.push('Use this context to answer accurately. Respect constraints and do-nots. Ask clarifying questions if needed.');

  return lines.join('\n');
}
