import type { PromptCandidate } from '../shared/types';

export function extractPromptCandidates(content: string): PromptCandidate[] {
  const lines = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const out: PromptCandidate[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const lower = line.toLowerCase();

    if (/^(do not|don't|dont|avoid)\b/.test(lower)) {
      out.push({ id: `do-not-${i}`, type: 'do_not', text: line });
      continue;
    }

    if (/(\bmust\b|\bshould\b|\bprefer\b)/.test(lower)) {
      out.push({ id: `constraint-${i}`, type: 'constraint', text: line });
      continue;
    }

    if (line.endsWith('?') || lower.includes('open question')) {
      out.push({ id: `question-${i}`, type: 'open_question', text: line });
    }
  }

  return out;
}
