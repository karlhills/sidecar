import type { AgentOutput, GenerateSummaryInput, Intent, PackBullet, PackFact, PromptEvent } from './summaryTypes';

function markdownSection(title: string, lines: string[]): string {
  if (lines.length === 0) return `## ${title}\n- (none)`;
  return `## ${title}\n${lines.map((line) => `- ${line}`).join('\n')}`;
}

function summarizeSelectionLabel(selection: GenerateSummaryInput['selection']): string {
  if (selection.mode === 'manual') return `Manual selection (${selection.ids.length})`;
  if (selection.mode === 'last_n') return `Last ${selection.count ?? selection.ids.length} prompts`;
  if (selection.mode === 'anchor_last_n') return `Anchor ${selection.anchor ?? 'Any'} + last ${selection.count ?? selection.ids.length}`;
  return `Date range ${selection.dateRange?.from ?? 'start'} to ${selection.dateRange?.to ?? 'end'}`;
}

function formatPresetInstruction(preset: GenerateSummaryInput['preset']): string {
  if (preset === 'current_state') return 'Focus on the current state of the project and what now exists.';
  if (preset === 'decisions_constraints') return 'Focus on major decisions, constraints, and rationale signals.';
  if (preset === 'unresolved_questions') return 'Focus on unresolved questions, ambiguities, and missing information.';
  if (preset === 'change_log') return 'Focus on chronological changes and milestone shifts in approach.';
  return 'Focus on actionable next steps with minimal but concrete task sequencing.';
}

function smartTruncate(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;

  const forwardWindow = Math.min(text.length, maxChars + 80);
  const backwardSlice = text.slice(0, maxChars);
  const forwardSlice = text.slice(0, forwardWindow);
  const softFloor = Math.max(0, Math.floor(maxChars * 0.65));
  const boundaryMatchers = [/\n\n/g, /[.!?]\s+/g, /\n/g, /;\s+/g, /,\s+/g, /\s+/g];

  let forwardCut = -1;
  for (const matcher of boundaryMatchers) {
    let match = matcher.exec(forwardSlice);
    while (match) {
      const candidate = match.index + match[0].length;
      if (candidate >= maxChars) {
        forwardCut = candidate;
        break;
      }
      match = matcher.exec(forwardSlice);
    }
    if (forwardCut !== -1) break;
  }

  let cutIndex = forwardCut;
  if (cutIndex === -1) {
    let backwardCut = -1;
    for (const matcher of boundaryMatchers) {
      let match = matcher.exec(backwardSlice);
      while (match) {
        const candidate = match.index + match[0].length;
        if (candidate > backwardCut) backwardCut = candidate;
        match = matcher.exec(backwardSlice);
      }
    }
    cutIndex = backwardCut;
  }

  if (cutIndex < softFloor) {
    const whitespaceCut = backwardSlice.lastIndexOf(' ');
    cutIndex = whitespaceCut >= softFloor ? whitespaceCut + 1 : maxChars;
  }

  const clipped = text.slice(0, Math.max(1, cutIndex)).trimEnd();
  return `${clipped}\n[…continued in source timeline]`;
}

export interface SummaryBuildInput {
  pack: { name: string; rootPath: string; goal: string };
  prompts: PromptEvent[];
  outputs: AgentOutput[];
  bullets: PackBullet[];
  intents: Intent[];
  facts: PackFact[];
  input: GenerateSummaryInput;
}

export function buildSummaryMarkdown(params: SummaryBuildInput): string {
  const { pack, prompts, outputs, bullets, intents, facts, input } = params;

  const selectedPromptIds = new Set(prompts.map((prompt) => prompt.id));

  const selectedBullets = input.toggles.includePromotedBullets
    ? bullets.filter((bullet) => {
        if (!bullet.source.startsWith('prompt:')) return false;
        const sourceId = bullet.source.replace('prompt:', '');
        return selectedPromptIds.has(sourceId);
      })
    : [];

  const selectedIntents = input.toggles.includeOpenIntents
    ? intents.filter((intent) => {
        if (intent.status !== 'open') return false;
        if (!input.toggles.includeOnlyAnchoredIntents) return true;
        if (!input.selection.anchor) return false;
        return intent.anchor === input.selection.anchor;
      })
    : [];

  const selectedOutputs = input.toggles.includeAgentOutputs
    ? outputs
        .filter((output) => {
          if (!input.toggles.includeOnlyOutputsLinkedToSelectedPrompts) return true;
          if (!output.linkedPromptId) return false;
          return selectedPromptIds.has(output.linkedPromptId);
        })
        .map((output) => {
          const limit = Math.max(200, input.limits.maxOutputCharsPerEntry);
          const text = smartTruncate(output.content, limit);
          const linkedPrompt = prompts.find((prompt) => prompt.id === output.linkedPromptId);
          return [
            `### ${output.title} (${output.source.tool} · ${output.source.mode})${linkedPrompt ? ` — linked to \"${linkedPrompt.title}\"` : ''}`,
            text
          ].join('\n');
        })
    : [];

  const promptBlocks = prompts.map((prompt) => {
    const limit = Math.max(200, input.limits.maxPromptCharsPerEntry);
    const raw = input.toggles.includeFullPromptText ? prompt.content : prompt.title;
    const truncated = smartTruncate(raw, limit);
    return [
      `### [${prompt.createdAt}] ${prompt.title}${prompt.anchor ? ` (anchor: ${prompt.anchor})` : ''}${prompt.threadId ? ` (thread: ${prompt.threadId.slice(0, 8)})` : ''}`,
      truncated
    ].join('\n');
  });

  const factsLines = input.toggles.includePackFacts
    ? facts.slice(0, 25).map((fact) => `${fact.kind}.${fact.key}: ${fact.value}`)
    : [];

  const bulletConstraints = selectedBullets.filter((bullet) => bullet.type === 'constraint').map((bullet) => bullet.text);
  const bulletDoNots = selectedBullets.filter((bullet) => bullet.type === 'do_not').map((bullet) => bullet.text);
  const bulletOpenQuestions = selectedBullets.filter((bullet) => bullet.type === 'open_question').map((bullet) => bullet.text);

  const groupedIntents = new Map<string, string[]>();
  for (const intent of selectedIntents) {
    const key = intent.anchor ?? 'Unassigned';
    groupedIntents.set(key, [...(groupedIntents.get(key) ?? []), intent.text]);
  }

  const intentLines: string[] = [];
  for (const [anchor, lines] of groupedIntents.entries()) {
    intentLines.push(`**${anchor}**`);
    for (const line of lines) intentLines.push(`- ${line}`);
  }

  return [
    '# Sidecar Timeline Summarization Brief',
    `Pack: ${pack.name}`,
    `Root: ${pack.rootPath}`,
    `Goal: ${pack.goal || '(not set)'}`,
    `Selection: ${summarizeSelectionLabel(input.selection)}, Count: ${prompts.length}`,
    '',
    '## Task for the assistant',
    'Summarize the evolution across these prompts. Produce:',
    '- Current state (what exists now)',
    '- Key decisions & constraints (with rationale if implied)',
    '- Attempts/approaches tried (and what failed)',
    '- Open questions / unknowns',
    '- Recommended next steps (actionable, minimal)',
    '',
    `Preset emphasis: ${input.preset.replace(/_/g, ' ')}`,
    formatPresetInstruction(input.preset),
    '',
    input.toggles.includePackFacts ? markdownSection('Pack Facts', factsLines) : '',
    '',
    input.toggles.includePromotedBullets ? markdownSection('Promoted Constraints', bulletConstraints) : '',
    '',
    input.toggles.includePromotedBullets ? markdownSection('Promoted Do-nots', bulletDoNots) : '',
    '',
    input.toggles.includePromotedBullets ? markdownSection('Promoted Open Questions', bulletOpenQuestions) : '',
    '',
    input.toggles.includeOpenIntents ? `## Open Intents\n${intentLines.length > 0 ? intentLines.join('\n') : '- (none)'}` : '',
    '',
    input.toggles.includeAgentOutputs ? `## Agent Outputs\n${selectedOutputs.length > 0 ? selectedOutputs.join('\n\n') : '- (none)'}` : '',
    '',
    '## Timeline Prompts (chronological)',
    promptBlocks.join('\n\n'),
    ''
  ]
    .filter(Boolean)
    .join('\n');
}
