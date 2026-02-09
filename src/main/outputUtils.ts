import { redactText } from './redaction';

export const MAX_OUTPUT_BYTES = 200 * 1024;

export interface ProcessedOutput {
  content: string;
  redactions: string[];
  truncated: boolean;
}

function truncateByBytes(input: string, maxBytes: number): string {
  if (Buffer.byteLength(input, 'utf8') <= maxBytes) return input;

  let lo = 0;
  let hi = input.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const slice = input.slice(0, mid);
    if (Buffer.byteLength(slice, 'utf8') <= maxBytes) lo = mid;
    else hi = mid - 1;
  }
  return input.slice(0, lo);
}

export function processOutputContent(content: string, redactionEnabled: boolean, maxBytes = MAX_OUTPUT_BYTES): ProcessedOutput {
  const redacted = redactionEnabled ? redactText(content) : { redactedText: content, redactions: [] as string[] };
  const trimmed = truncateByBytes(redacted.redactedText, maxBytes);
  const truncated = trimmed.length < redacted.redactedText.length;
  const withNote = truncated ? `${trimmed}\n\n[TRUNCATED TO ${trimmed.length} CHARS]` : trimmed;
  return {
    content: withNote,
    redactions: redacted.redactions,
    truncated
  };
}
