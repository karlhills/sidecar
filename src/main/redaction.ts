export interface RedactionResult {
  redactedText: string;
  redactions: string[];
}

const OPENAI_KEY = /sk-[A-Za-z0-9]{20,}/g;
const AWS_ACCESS_KEY = /AKIA[0-9A-Z]{16}/g;
const AWS_SECRET = /aws(.{0,20})?secret(.{0,20})?[:=]\s*[A-Za-z0-9/+=]{30,}/gi;
const JWT = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g;
const PRIVATE_KEY_BLOCK = /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]*?-----END (RSA |EC |OPENSSH )?PRIVATE KEY-----/g;
const GENERIC_SECRET = /\b(password|passwd|token|api[_-]?key|secret)\b\s*[:=]\s*([^\s'\"]+)/gi;

function redactByPattern(input: string, pattern: RegExp, label: string): RedactionResult {
  const hits = new Set<string>();
  const redactedText = input.replace(pattern, (match) => {
    hits.add(label);
    return `[REDACTED:${label}]`;
  });
  return { redactedText, redactions: [...hits] };
}

export function redactText(text: string): RedactionResult {
  let current = text;
  const kinds = new Set<string>();

  const steps: Array<{ pattern: RegExp; label: string }> = [
    { pattern: PRIVATE_KEY_BLOCK, label: 'PRIVATE_KEY' },
    { pattern: OPENAI_KEY, label: 'OPENAI_KEY' },
    { pattern: AWS_ACCESS_KEY, label: 'AWS_ACCESS_KEY' },
    { pattern: AWS_SECRET, label: 'AWS_SECRET' },
    { pattern: JWT, label: 'JWT' }
  ];

  for (const step of steps) {
    const result = redactByPattern(current, step.pattern, step.label);
    current = result.redactedText;
    result.redactions.forEach((kind) => kinds.add(kind));
  }

  current = current.replace(GENERIC_SECRET, (_match, key: string) => {
    kinds.add('GENERIC_SECRET');
    return `${key}=[REDACTED:GENERIC_SECRET]`;
  });

  return {
    redactedText: current,
    redactions: [...kinds].sort()
  };
}
