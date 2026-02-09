import fs from 'node:fs';
import path from 'node:path';

export interface SidecarEvent<T = Record<string, unknown>> {
  id: string;
  ts: string;
  author: string;
  type: string;
  data: T;
}

export function ensureFile(filePath: string) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, '', 'utf8');
  }
}

export function appendNdjsonEvent(filePath: string, event: SidecarEvent) {
  ensureFile(filePath);
  const line = `${JSON.stringify(event)}\n`;
  const fd = fs.openSync(filePath, 'a');
  try {
    fs.writeFileSync(fd, line, 'utf8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

export function readNdjsonEvents<T = Record<string, unknown>>(filePath: string): SidecarEvent<T>[] {
  if (!fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  if (!raw) return [];

  const dedupe = new Set<string>();
  const out: SidecarEvent<T>[] = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const parsed = JSON.parse(line) as SidecarEvent<T>;
      if (parsed.id && !dedupe.has(parsed.id)) {
        dedupe.add(parsed.id);
        out.push(parsed);
      }
    } catch {
      // Ignore malformed lines to preserve tolerance across git merge edits.
    }
  }

  out.sort((a, b) => {
    if (a.ts === b.ts) return a.id.localeCompare(b.id);
    return a.ts.localeCompare(b.ts);
  });

  return out;
}

export function inspectNdjsonFile(filePath: string): { exists: boolean; malformedLines: number; totalLines: number } {
  if (!fs.existsSync(filePath)) return { exists: false, malformedLines: 0, totalLines: 0 };
  const raw = fs.readFileSync(filePath, 'utf8');
  if (!raw.trim()) return { exists: true, malformedLines: 0, totalLines: 0 };

  let malformedLines = 0;
  let totalLines = 0;
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    totalLines += 1;
    try {
      JSON.parse(line);
    } catch {
      malformedLines += 1;
    }
  }

  return { exists: true, malformedLines, totalLines };
}
