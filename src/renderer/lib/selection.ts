import type { SummarySelection, TimelineItem } from '../../shared/types';

export function computeSelectionFromTimeline(
  items: TimelineItem[],
  mode: SummarySelection['mode'],
  options: {
    manualIds?: string[];
    lastN?: number;
    anchor?: string;
    threadId?: string;
    dateFrom?: string;
    dateTo?: string;
  }
): SummarySelection {
  const promptItems = items.filter((item) => item.itemType === 'prompt');

  if (mode === 'manual') {
    const ids = new Set((options.manualIds ?? []).map((id) => id.replace('prompt:', '')));
    const selected = promptItems
      .filter((item) => ids.has(item.id.replace('prompt:', '')))
      .map((item) => item.id.replace('prompt:', ''));
    return { mode, ids: selected };
  }

  if (mode === 'last_n') {
    const n = options.lastN ?? 10;
    const selected = [...promptItems].slice(0, n).map((item) => item.id.replace('prompt:', ''));
    return { mode, ids: selected, count: n };
  }

  if (mode === 'anchor_last_n') {
    const n = options.lastN ?? 10;
    const selected = promptItems
      .filter((item) => (options.anchor ? item.anchor === options.anchor : true))
      .slice(0, n)
      .map((item) => item.id.replace('prompt:', ''));
    return { mode, ids: selected, count: n, anchor: options.anchor };
  }

  const selected = promptItems
    .filter((item) => {
      if (options.dateFrom && item.ts < options.dateFrom) return false;
      if (options.dateTo && item.ts > options.dateTo) return false;
      if (options.anchor && item.anchor !== options.anchor) return false;
      if (options.threadId && item.threadId !== options.threadId) return false;
      return true;
    })
    .map((item) => item.id.replace('prompt:', ''));

  return {
    mode: 'date_range',
    ids: selected,
    anchor: options.anchor,
    threadId: options.threadId,
    dateRange: { from: options.dateFrom, to: options.dateTo }
  };
}
