export interface ClipboardClassification {
  kind: 'prompt' | 'output';
  confidence: number;
}

const PROMPT_STARTERS = [/^\s*you are\b/i, /^\s*implement\b/i, /^\s*write\b/i, /^\s*refactor\b/i, /^\s*design\b/i];
const PROMPT_STRUCTURE = [/\bGOAL\b/i, /\bACCEPTANCE CRITERIA\b/i, /\bCONSTRAINTS?\b/i, /\bREQUIREMENTS?\b/i];
const OUTPUT_STYLE = [/\bhere('|’)s what\b/i, /\bi('|’)ve (updated|changed|implemented)\b/i, /\bthe issue is\b/i, /\bthis means\b/i];
const OUTPUT_REVIEW = [/\bfindings\b/i, /\brisk\b/i, /\bregression\b/i, /\brecommend\b/i, /\breview\b/i];

export function classifyClipboardText(text: string): ClipboardClassification {
  const trimmed = text.trim();
  if (!trimmed) return { kind: 'prompt', confidence: 0 };

  let promptScore = 0;
  let outputScore = 0;

  if (PROMPT_STARTERS.some((pattern) => pattern.test(trimmed))) promptScore += 3;
  if (PROMPT_STRUCTURE.some((pattern) => pattern.test(trimmed))) promptScore += 2;
  if (/\bmust\b|\bshould\b|\bdo not\b|\bdon't\b/i.test(trimmed)) promptScore += 1;

  if (OUTPUT_STYLE.some((pattern) => pattern.test(trimmed))) outputScore += 3;
  if (OUTPUT_REVIEW.some((pattern) => pattern.test(trimmed))) outputScore += 2;
  if (/\bI\b.+\b(updated|changed|implemented|fixed)\b/i.test(trimmed)) outputScore += 2;

  const lines = trimmed.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const imperativeStarts = lines.filter((line) => /^(implement|write|refactor|add|update|create|make)\b/i.test(line)).length;
  if (imperativeStarts >= 2) promptScore += 2;

  const explanatoryStarts = lines.filter((line) => /^(because|therefore|so|this|we)\b/i.test(line)).length;
  if (explanatoryStarts >= 2) outputScore += 1;

  if (outputScore > promptScore) {
    const confidence = Math.min(0.95, 0.55 + (outputScore - promptScore) * 0.1);
    return { kind: 'output', confidence };
  }

  if (promptScore > outputScore) {
    const confidence = Math.min(0.95, 0.55 + (promptScore - outputScore) * 0.1);
    return { kind: 'prompt', confidence };
  }

  return { kind: 'prompt', confidence: 0.5 };
}

export function shouldIgnoreHotkeyCapture(isSidecarFocused: boolean, isTypingInInput: boolean): boolean {
  return isSidecarFocused && isTypingInInput;
}

