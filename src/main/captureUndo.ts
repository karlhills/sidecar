import type { SidecarEvent } from './ndjson';

export function replayUndoneCaptureEventIds(events: SidecarEvent[]): Set<string> {
  const out = new Set<string>();
  for (const event of events) {
    if (event.type !== 'capture.undone') continue;
    const payload = event.data as any;
    if (payload.target_event_id) out.add(payload.target_event_id);
  }
  return out;
}

