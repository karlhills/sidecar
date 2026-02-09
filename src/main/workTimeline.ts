import type { TimelineItem, WorkItem } from '../shared/types';

export function workItemToTimelineItem(work: WorkItem): TimelineItem {
  return {
    id: `work:${work.id}`,
    itemType: 'work',
    ts: work.updatedAt,
    title: work.text,
    anchor: work.anchor,
    threadId: null,
    redactionCount: 0,
    outcomes: { constraints: 0, doNots: 0, openQuestions: 0, linkedIntents: 0, outputs: 0 },
    preview: `${work.status}${work.sourcePromptId ? ' • prompt' : ''}${work.sourceOutputId ? ' • output' : ''}`,
    sourceLabel: `work · ${work.status}`
  };
}
