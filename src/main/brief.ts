import type { BriefOptions, PackDetail } from '../shared/types';

function section(title: string, lines: string[]): string {
  if (lines.length === 0) return `## ${title}\n- (none)`;
  return `## ${title}\n${lines.map((line) => `- ${line}`).join('\n')}`;
}

export function generateBriefFromDetail(detail: PackDetail, options: BriefOptions): string {
  const openIntents = detail.intents.filter((intent) => intent.status === 'open');
  const filteredIntents = options.anchorFilter
    ? openIntents.filter((intent) => (intent.anchor ?? 'Unassigned') === options.anchorFilter)
    : openIntents;

  const keyFiles = detail.facts
    .filter((fact) => fact.kind === 'signal' || fact.kind === 'file')
    .map((fact) => fact.key)
    .concat(detail.pinnedFiles.map((file) => file.path));

  const facts = detail.facts
    .filter((fact) => !(fact.kind === 'file' && fact.key === 'README_summary'))
    .slice(0, 20)
    .map((fact) => `${fact.kind}.${fact.key}: ${fact.value}`);

  const summaryFact = detail.facts.find((fact) => fact.key === 'README_summary');
  const constraints = detail.bullets.filter((bullet) => bullet.type === 'constraint').map((bullet) => bullet.text);
  const doNots = detail.bullets.filter((bullet) => bullet.type === 'do_not').map((bullet) => bullet.text);
  const openQuestions = detail.bullets
    .filter((bullet) => bullet.type === 'open_question')
    .map((bullet) => bullet.text);

  const intentLines = filteredIntents.map((intent) => {
    const anchor = intent.anchor?.trim() ? `[${intent.anchor}] ` : '';
    return `${anchor}${intent.text}`;
  });

  return [
    `# AI Brief: ${detail.pack.name}`,
    '',
    `Root Path: ${detail.pack.rootPath}`,
    `Sidecar Store: ${detail.pack.sidecarStorePath}`,
    `Current Goal: ${detail.pack.goal || '(not set)'}`,
    '',
    section('Known Facts', facts),
    '',
    section('README Summary', summaryFact ? [summaryFact.value] : []),
    '',
    section('Do / Don\'t', doNots),
    '',
    section('Constraints', constraints),
    '',
    section('Open Questions', openQuestions),
    '',
    section('Relevant Open Intents', intentLines),
    '',
    section('Key Files', [...new Set(keyFiles)]),
    ''
  ].join('\n');
}
