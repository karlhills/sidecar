import fs from 'node:fs';
import path from 'node:path';

export interface IgnoreRule {
  pattern: string;
  regex: RegExp;
}

export interface IgnoreMatch {
  ignored: boolean;
  reason: string | null;
}

function escapeRegex(input: string): string {
  return input.replace(/[|\\{}()[\]^$+?.]/g, '\\$&');
}

function globToRegex(pattern: string): RegExp {
  const normalized = pattern.replace(/\\/g, '/').trim();
  const anchored = normalized.startsWith('/') ? normalized.slice(1) : normalized;

  let out = '';
  let i = 0;
  while (i < anchored.length) {
    const ch = anchored[i];
    if (ch === '*') {
      const next = anchored[i + 1];
      if (next === '*') {
        out += '.*';
        i += 2;
      } else {
        out += '[^/]*';
        i += 1;
      }
      continue;
    }
    out += escapeRegex(ch);
    i += 1;
  }

  if (normalized.endsWith('/')) {
    return new RegExp(`(^|.*/)${out}.*$`);
  }
  return new RegExp(`(^|.*/)${out}$`);
}

export function parseIgnoreContent(content: string): IgnoreRule[] {
  return content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'))
    .map((pattern) => ({ pattern, regex: globToRegex(pattern) }));
}

export function readIgnoreRules(storePath: string): IgnoreRule[] {
  const filePath = path.join(storePath, '.sidecarignore');
  if (!fs.existsSync(filePath)) return [];
  const content = fs.readFileSync(filePath, 'utf8');
  return parseIgnoreContent(content);
}

export function shouldIgnorePath(rules: IgnoreRule[], candidatePath: string): IgnoreMatch {
  const normalized = candidatePath.replace(/\\/g, '/').replace(/^\.\//, '');
  for (const rule of rules) {
    if (rule.regex.test(normalized)) {
      return { ignored: true, reason: rule.pattern };
    }
  }
  return { ignored: false, reason: null };
}
