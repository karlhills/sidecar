import type { WorkItem, WorkItemStatus } from '../shared/types';
import type { SidecarEvent } from './ndjson';

export function replayWorkItems(events: SidecarEvent[]): WorkItem[] {
  const workItems = new Map<string, WorkItem>();

  for (const event of events) {
    if (event.type === 'work.created') {
      const payload = event.data as any;
      workItems.set(payload.work_id, {
        id: payload.work_id,
        text: payload.text,
        anchor: payload.anchor ?? null,
        status: 'open',
        createdAt: event.ts,
        updatedAt: event.ts,
        author: event.author,
        sourcePromptId: payload.source?.prompt_id ?? null,
        sourceOutputId: payload.source?.output_id ?? null,
        history: [{ ts: event.ts, from: null, to: 'open', note: null }]
      });
      continue;
    }

    if (event.type === 'work.status_changed' || event.type === 'work.dropped') {
      const payload = event.data as any;
      const current = workItems.get(payload.work_id);
      if (!current) continue;
      const from = (payload.from as WorkItemStatus | undefined) ?? current.status;
      const to = event.type === 'work.dropped' ? 'dropped' : ((payload.to as WorkItemStatus) ?? current.status);
      current.status = to;
      current.updatedAt = event.ts;
      current.history = [...current.history, { ts: event.ts, from, to, note: payload.note ?? null }];
      workItems.set(payload.work_id, current);
      continue;
    }

    if (event.type === 'work.linked') {
      const payload = event.data as any;
      const current = workItems.get(payload.work_id);
      if (!current) continue;
      if (typeof payload.prompt_id === 'string' || payload.prompt_id === null) {
        current.sourcePromptId = payload.prompt_id;
      }
      if (typeof payload.output_id === 'string' || payload.output_id === null) {
        current.sourceOutputId = payload.output_id;
      }
      current.updatedAt = event.ts;
      workItems.set(payload.work_id, current);
    }
  }

  return [...workItems.values()].sort((a, b) =>
    a.updatedAt === b.updatedAt ? a.id.localeCompare(b.id) : b.updatedAt.localeCompare(a.updatedAt)
  );
}

export function sanitizeWorkCreatePayload(
  input: { text: string; anchor?: string | null },
  redactionEnabled: boolean,
  redact: (value: string) => { redactedText: string }
): { text: string; anchor: string | null } {
  const text = redactionEnabled ? redact(input.text).redactedText : input.text;
  const anchor = input.anchor
    ? redactionEnabled
      ? redact(input.anchor).redactedText
      : input.anchor
    : null;
  return { text, anchor };
}
