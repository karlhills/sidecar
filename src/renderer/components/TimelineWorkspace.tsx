import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCheck,
  Bot,
  Check,
  CheckSquare,
  Copy,
  Eraser,
  FilePenLine,
  FileText,
  Filter,
  GitBranch,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Search,
  Square,
  Sparkles,
  Star,
  StarOff,
  Trash2,
  Wrench,
  X
} from 'lucide-react';
import type {
  SummarySelection,
  ThreadSummary,
  TimelineItem,
  TimelineItemDetail,
  TimelineKindFilter
} from '../../shared/types';
import { useSidecarStore } from '../lib/store';
import { computeSelectionFromTimeline } from '../lib/selection';
import { formatDate } from '../lib/utils';
import { CaptureOutputModal } from './CaptureOutputModal';
import { SummarizeModal } from './SummarizeModal';
import { WorkItemComposer } from './WorkItemComposer';

type TimelineDensity = 'comfortable' | 'compact';

interface TimelineUiPrefs {
  search: string;
  kindFilter: TimelineKindFilter;
  anchorFilter: string;
  threadFilter: string;
  rangeMode: 'last_n' | 'date_range';
  lastN: number;
  dateFrom: string;
  dateTo: string;
  timelinePanePercent: number;
  density: TimelineDensity;
  hiddenItemIds: string[];
  pinnedItemIds: string[];
  pinnedOnly: boolean;
  defaultAnchor: string;
}

interface TimelineUiSnapshot {
  hiddenItemIds: Record<string, true>;
  kindFilter: TimelineKindFilter;
  anchorFilter: string;
  threadFilter: string;
  rangeMode: 'last_n' | 'date_range';
  lastN: number;
  dateFrom: string;
  dateTo: string;
  search: string;
  pinnedOnly: boolean;
}

function threadBadge(threadId: string | null) {
  if (!threadId) return null;
  return `T-${threadId.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase()}`;
}

function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function highlightSearch(text: string, query: string): ReactNode {
  if (!query.trim()) return text;
  const safe = escapeRegExp(query.trim());
  const splitPattern = new RegExp(`(${safe})`, 'gi');
  const exactPattern = new RegExp(`^${safe}$`, 'i');
  const parts = text.split(splitPattern);
  return parts.map((part, index) =>
    exactPattern.test(part) ? (
      <mark key={`${part}-${index}`} className="rounded bg-amber-300/25 px-0.5 text-panel-100">
        {part}
      </mark>
    ) : (
      <span key={`${part}-${index}`}>{part}</span>
    )
  );
}

function diffByLine(previous: string, current: string): string {
  const prevLines = previous.split(/\r?\n/);
  const currLines = current.split(/\r?\n/);
  const max = Math.max(prevLines.length, currLines.length);
  const out: string[] = [];

  for (let i = 0; i < max; i += 1) {
    const a = prevLines[i] ?? '';
    const b = currLines[i] ?? '';
    if (a === b) continue;
    if (a) out.push(`- ${a}`);
    if (b) out.push(`+ ${b}`);
  }

  return out.join('\n');
}

function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element) return false;
  const tag = element.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || element.isContentEditable || element.closest('[contenteditable="true"]') !== null;
}

function IconButton({
  label,
  onClick,
  children,
  danger = false
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  danger?: boolean;
}) {
  return (
    <button
      aria-label={label}
      onClick={onClick}
      className={`group relative rounded border px-2 py-1 text-xs transition-colors ${
        danger
          ? 'border-red-400/20 text-red-100/80 hover:border-red-400/50 hover:bg-red-900/20'
          : 'border-white/10 text-panel-100/70 hover:border-white/25 hover:bg-panel-800/70'
      }`}
    >
      {children}
      <span className="pointer-events-none absolute left-1/2 top-full z-30 mt-1 -translate-x-1/2 rounded border border-white/10 bg-panel-950/95 px-2 py-1 text-[10px] text-panel-100/85 opacity-0 shadow-sm transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 whitespace-nowrap">
        {label}
      </span>
    </button>
  );
}

function timelineItemAccent(itemType: TimelineItem['itemType']): string {
  if (itemType === 'prompt') return 'bg-cyan-300/45';
  if (itemType === 'output') return 'bg-indigo-300/40';
  if (itemType === 'work') return 'bg-amber-300/45';
  return 'bg-emerald-300/40';
}

function timelineItemIcon(itemType: TimelineItem['itemType']) {
  if (itemType === 'prompt') return <FilePenLine size={14} className="text-cyan-100/65" />;
  if (itemType === 'output') return <Bot size={14} className="text-indigo-100/60" />;
  if (itemType === 'work') return <Wrench size={14} className="text-amber-100/65" />;
  return <FileText size={14} className="text-emerald-100/60" />;
}

export function TimelineWorkspace() {
  const detail = useSidecarStore((state) => state.detail);
  const capturePrompt = useSidecarStore((state) => state.capturePrompt);
  const extractCandidates = useSidecarStore((state) => state.extractCandidates);
  const promoteCandidates = useSidecarStore((state) => state.promoteCandidates);
  const listTimeline = useSidecarStore((state) => state.listTimeline);
  const listThreads = useSidecarStore((state) => state.listThreads);
  const getTimelineItem = useSidecarStore((state) => state.getTimelineItem);
  const removeTimelineItem = useSidecarStore((state) => state.removeTimelineItem);
  const captureOutput = useSidecarStore((state) => state.captureOutput);
  const createWorkItem = useSidecarStore((state) => state.createWorkItem);
  const attachWorkItemLinks = useSidecarStore((state) => state.attachWorkItemLinks);
  const pendingTimelineItemId = useSidecarStore((state) => state.pendingTimelineItemId);
  const clearTimelineFocus = useSidecarStore((state) => state.clearTimelineFocus);
  const summarizeRequestTick = useSidecarStore((state) => state.summarizeRequestTick);
  const openCaptureRequestTick = useSidecarStore((state) => state.openCaptureRequestTick);
  const selectedWorkItemId = useSidecarStore((state) => state.selectedWorkItemId);
  const copyText = useSidecarStore((state) => state.copyText);
  const pushToast = useSidecarStore((state) => state.pushToast);

  const [items, setItems] = useState<TimelineItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<TimelineItemDetail | null>(null);
  const [threads, setThreads] = useState<ThreadSummary[]>([]);

  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<TimelineKindFilter>('all');
  const [anchorFilter, setAnchorFilter] = useState('all');
  const [threadFilter, setThreadFilter] = useState('all');
  const [rangeMode, setRangeMode] = useState<'last_n' | 'date_range'>('last_n');
  const [lastN, setLastN] = useState(10);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [density, setDensity] = useState<TimelineDensity>('comfortable');
  const [showHints, setShowHints] = useState(false);
  const [hiddenItemIds, setHiddenItemIds] = useState<Record<string, true>>({});
  const [pinnedItemIds, setPinnedItemIds] = useState<Record<string, true>>({});
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [defaultAnchor, setDefaultAnchor] = useState('');
  const [lastUiSnapshot, setLastUiSnapshot] = useState<TimelineUiSnapshot | null>(null);

  const [selectionMode, setSelectionMode] = useState(false);
  const [manualSelected, setManualSelected] = useState<Record<string, boolean>>({});
  const [showSummarize, setShowSummarize] = useState(false);

  const [captureExpanded, setCaptureExpanded] = useState(false);
  const [captureShowDetails, setCaptureShowDetails] = useState(false);
  const [captureTitle, setCaptureTitle] = useState('');
  const [captureAnchor, setCaptureAnchor] = useState('');
  const [captureThreadId, setCaptureThreadId] = useState('');
  const [captureContent, setCaptureContent] = useState('');
  const [latestPromptId, setLatestPromptId] = useState<string | null>(null);

  const [showCaptureOutput, setShowCaptureOutput] = useState(false);
  const [outputDefaultPromptId, setOutputDefaultPromptId] = useState<string | null>(null);
  const [outputDefaultAnchor, setOutputDefaultAnchor] = useState<string | null>(null);
  const [quickOutputOpen, setQuickOutputOpen] = useState(false);
  const [quickOutputTitle, setQuickOutputTitle] = useState('Agent Output');
  const [quickOutputTool, setQuickOutputTool] = useState<'Codex' | 'ChatGPT' | 'Claude' | 'Other'>('Codex');
  const [quickOutputMode, setQuickOutputMode] = useState<'review' | 'plan' | 'refactor' | 'analysis' | 'other'>('review');
  const [quickOutputAnchor, setQuickOutputAnchor] = useState('');
  const [quickOutputContent, setQuickOutputContent] = useState('');
  const [quickOutputSaving, setQuickOutputSaving] = useState(false);
  const [showWorkComposer, setShowWorkComposer] = useState(false);
  const [workComposerSource, setWorkComposerSource] = useState<{ promptId?: string; outputId?: string } | undefined>(undefined);
  const [workComposerAnchor, setWorkComposerAnchor] = useState<string | null>(null);

  const [detailFindQuery, setDetailFindQuery] = useState('');
  const [showDetailFind, setShowDetailFind] = useState(false);
  const [showDetailsMenu, setShowDetailsMenu] = useState(false);
  const [timelineContextMenu, setTimelineContextMenu] = useState<{ x: number; y: number; item: TimelineItem } | null>(null);
  const [timelinePanePercent, setTimelinePanePercent] = useState(63);
  const [isResizingPanes, setIsResizingPanes] = useState(false);

  const searchRef = useRef<HTMLInputElement>(null);
  const captureTextareaRef = useRef<HTMLTextAreaElement>(null);
  const detailFindRef = useRef<HTMLInputElement>(null);
  const filterPanelRef = useRef<HTMLDivElement>(null);
  const detailMenuRef = useRef<HTMLDivElement>(null);
  const timelineContextMenuRef = useRef<HTMLDivElement>(null);
  const panesRef = useRef<HTMLDivElement>(null);
  const detailRequestRef = useRef(0);
  const listRequestRef = useRef(0);
  const selectedItemIdRef = useRef<string | null>(null);

  const dateFromIso = useMemo(() => (dateFrom ? `${dateFrom}T00:00:00.000Z` : undefined), [dateFrom]);
  const dateToIso = useMemo(() => (dateTo ? `${dateTo}T23:59:59.999Z` : undefined), [dateTo]);

  const anchors = useMemo(
    () => ['all', ...new Set(detail?.promptEvents.map((event) => event.anchor).filter(Boolean) as string[])],
    [detail?.promptEvents]
  );
  const knownAnchors = useMemo(() => anchors.filter((anchor) => anchor !== 'all'), [anchors]);
  const uiPrefsKey = useMemo(() => (detail?.pack.id ? `sidecar.timelinePrefs.${detail.pack.id}` : null), [detail?.pack.id]);
  const visibleItems = useMemo(
    () => items.filter((item) => !hiddenItemIds[item.id] && (!pinnedOnly || pinnedItemIds[item.id])),
    [items, hiddenItemIds, pinnedOnly, pinnedItemIds]
  );

  const summarySelection: SummarySelection = useMemo(() => {
    const manualIds = Object.entries(manualSelected)
      .filter(([, checked]) => checked)
      .map(([id]) => id);

    return computeSelectionFromTimeline(visibleItems, selectionMode ? 'manual' : rangeMode, {
      manualIds,
      lastN,
      anchor: anchorFilter === 'all' ? undefined : anchorFilter,
      threadId: threadFilter === 'all' ? undefined : threadFilter,
      dateFrom: rangeMode === 'date_range' ? dateFromIso : undefined,
      dateTo: rangeMode === 'date_range' ? dateToIso : undefined
    });
  }, [visibleItems, selectionMode, manualSelected, rangeMode, lastN, anchorFilter, threadFilter, dateFromIso, dateToIso]);

  const selectionLabel = useMemo(() => {
    if (selectionMode) return `Manual selection (${summarySelection.ids.length})`;
    if (rangeMode === 'last_n') return `Last ${lastN} prompts`;
    return `Date range ${dateFrom || 'start'} to ${dateTo || 'end'}`;
  }, [selectionMode, summarySelection.ids.length, rangeMode, lastN, dateFrom, dateTo]);

  const activeFilterChips = useMemo(() => {
    const chips: string[] = [];
    if (kindFilter !== 'all') chips.push(`type:${kindFilter}`);
    if (anchorFilter !== 'all') chips.push(`anchor:${anchorFilter}`);
    if (threadFilter !== 'all') chips.push(`thread:${threadBadge(threadFilter)}`);
    if (pinnedOnly) chips.push('pinned');
    if (!selectionMode && rangeMode === 'date_range') {
      chips.push(`from:${dateFrom || 'start'}`);
      chips.push(`to:${dateTo || 'end'}`);
    }
    return chips;
  }, [kindFilter, anchorFilter, threadFilter, pinnedOnly, selectionMode, rangeMode, dateFrom, dateTo]);

  const rememberUiSnapshot = () => {
    setLastUiSnapshot({
      hiddenItemIds,
      kindFilter,
      anchorFilter,
      threadFilter,
      rangeMode,
      lastN,
      dateFrom,
      dateTo,
      search,
      pinnedOnly
    });
  };

  const restoreLastUiSnapshot = () => {
    if (!lastUiSnapshot) return;
    setHiddenItemIds(lastUiSnapshot.hiddenItemIds);
    setKindFilter(lastUiSnapshot.kindFilter);
    setAnchorFilter(lastUiSnapshot.anchorFilter);
    setThreadFilter(lastUiSnapshot.threadFilter);
    setRangeMode(lastUiSnapshot.rangeMode);
    setLastN(lastUiSnapshot.lastN);
    setDateFrom(lastUiSnapshot.dateFrom);
    setDateTo(lastUiSnapshot.dateTo);
    setSearch(lastUiSnapshot.search);
    setPinnedOnly(lastUiSnapshot.pinnedOnly);
    setLastUiSnapshot(null);
    pushToast('Undid last view change.');
  };

  const selectTimelineItem = async (itemId: string) => {
    setSelectedItemId(itemId);
    const requestId = detailRequestRef.current + 1;
    detailRequestRef.current = requestId;
    const nextDetail = await getTimelineItem(itemId);
    if (detailRequestRef.current === requestId) {
      setSelectedDetail(nextDetail);
      setShowDetailsMenu(false);
    }
  };

  const loadTimeline = async (reset: boolean, forceSelectFirst = false) => {
    const requestId = listRequestRef.current + 1;
    listRequestRef.current = requestId;
    const nextOffset = reset ? 0 : offset;

    const result = await listTimeline({
      search,
      kind: kindFilter,
      anchor: anchorFilter,
      threadId: threadFilter,
      dateFrom: !selectionMode && rangeMode === 'date_range' ? dateFromIso : undefined,
      dateTo: !selectionMode && rangeMode === 'date_range' ? dateToIso : undefined,
      limit: 200,
      offset: nextOffset
    });

    if (!result) return;
    if (listRequestRef.current !== requestId) return;

    const nextItems = reset ? result.items : [...items, ...result.items];
    setItems(nextItems);
    setHasMore(result.hasMore);
    setOffset(nextOffset + result.items.length);

    if (selectedItemIdRef.current && !nextItems.some((item) => item.id === selectedItemIdRef.current)) {
      setSelectedItemId(null);
      setSelectedDetail(null);
      selectedItemIdRef.current = null;
    }

    const shouldAutoSelectFirst = forceSelectFirst || (!selectedItemIdRef.current && !pendingTimelineItemId);
    if (shouldAutoSelectFirst && result.items[0]) {
      await selectTimelineItem(result.items[0].id);
    }
  };

  useEffect(() => {
    selectedItemIdRef.current = selectedItemId;
  }, [selectedItemId]);

  const clearCaptureMetaIfContentEmpty = () => {
    if (!captureContent.trim()) {
      setCaptureTitle('');
      setCaptureAnchor('');
      setCaptureThreadId('');
      setCaptureShowDetails(false);
    }
  };

  const collapseCapture = () => {
    setCaptureExpanded(false);
    clearCaptureMetaIfContentEmpty();
  };

  const savePromptCapture = async (promoteAfterSave: boolean): Promise<string | null> => {
    if (!captureContent.trim()) return null;

    const id = await capturePrompt(
      captureTitle.trim(),
      captureContent,
      captureAnchor.trim() || undefined,
      [],
      captureThreadId.trim() || undefined
    );

    if (!id) return null;

    setLatestPromptId(id);

    if (promoteAfterSave) {
      const candidates = await extractCandidates(captureContent);
      if (!candidates.length) {
        pushToast('No candidates detected in this prompt.');
      } else {
        await promoteCandidates({
          promptEventId: id,
          items: candidates.map((candidate) => ({ type: candidate.type, text: candidate.text }))
        });
      }
    }

    setCaptureContent('');
    setCaptureTitle('');
    setCaptureAnchor('');
    setCaptureThreadId('');
    setCaptureShowDetails(false);
    setCaptureExpanded(false);
    setOffset(0);
    await loadTimeline(true);
    return id;
  };

  const openCaptureOutput = (promptId?: string | null, anchor?: string | null) => {
    setOutputDefaultPromptId(promptId ?? null);
    setOutputDefaultAnchor(anchor ?? null);
    setShowCaptureOutput(true);
  };

  const openWorkComposer = (source?: { promptId?: string; outputId?: string }, anchor?: string | null) => {
    setWorkComposerSource(source);
    setWorkComposerAnchor(anchor ?? (defaultAnchor || null));
    setShowWorkComposer(true);
  };

  const startPaneResize = () => {
    setIsResizingPanes(true);
  };

  const hideItemLocally = (itemId: string) => {
    rememberUiSnapshot();
    setHiddenItemIds((state) => ({ ...state, [itemId]: true }));
    if (selectedItemId === itemId) {
      setSelectedDetail(null);
      setSelectedItemId(null);
    }
    setTimelineContextMenu(null);
    pushToast('Item hidden from this timeline view.');
  };

  const deleteSelectedItem = async () => {
    if (!selectedDetail) return;
    const ok = window.confirm(`Delete this ${selectedDetail.itemType} from timeline history?`);
    if (!ok) return;
    await removeTimelineItem(selectedDetail.id);
    setSelectedDetail(null);
    setSelectedItemId(null);
    setTimelineContextMenu(null);
    setOffset(0);
    await loadTimeline(true, true);
  };

  const deleteItemFromTimeline = async (item: TimelineItem) => {
    const ok = window.confirm(`Delete this ${item.itemType} from timeline history?`);
    if (!ok) return;
    await removeTimelineItem(item.id);
    if (selectedItemId === item.id) {
      setSelectedDetail(null);
      setSelectedItemId(null);
    }
    setTimelineContextMenu(null);
    setOffset(0);
    await loadTimeline(true, true);
  };

  const openOutputComposerFromTimelineItem = async (item: TimelineItem) => {
    setTimelineContextMenu(null);
    if (item.itemType === 'prompt') {
      openCaptureOutput(item.id.replace('prompt:', ''), item.anchor);
      return;
    }

    if (item.itemType === 'output') {
      const outputDetail = await getTimelineItem(item.id);
      openCaptureOutput(outputDetail?.linkedPromptId ?? null, item.anchor);
      return;
    }

    openCaptureOutput(null, item.anchor);
  };

  const createWorkFromTimelineItem = async (item: TimelineItem) => {
    setTimelineContextMenu(null);
    if (item.itemType === 'prompt') {
      openWorkComposer({ promptId: item.id.replace('prompt:', '') }, item.anchor);
      return;
    }
    if (item.itemType === 'output') {
      openWorkComposer({ outputId: item.id.replace('output:', '') }, item.anchor);
      return;
    }
    openWorkComposer(undefined, item.anchor);
  };

  const linkItemToSelectedWork = async (item: TimelineItem) => {
    if (!selectedWorkItemId) {
      pushToast('No work item selected. Select one in Work view first.', 'error');
      setTimelineContextMenu(null);
      return;
    }
    if (item.itemType !== 'prompt' && item.itemType !== 'output') return;

    await attachWorkItemLinks(selectedWorkItemId, {
      promptId: item.itemType === 'prompt' ? item.id.replace('prompt:', '') : undefined,
      outputId: item.itemType === 'output' ? item.id.replace('output:', '') : undefined
    });
    setTimelineContextMenu(null);
  };

  const togglePinnedItem = (itemId: string) => {
    setPinnedItemIds((state) => {
      const next = { ...state };
      if (next[itemId]) delete next[itemId];
      else next[itemId] = true;
      return next;
    });
  };

  const saveQuickOutput = async () => {
    if (!selectedDetail || selectedDetail.itemType !== 'prompt') return;
    if (!quickOutputContent.trim()) return;
    const promptId = selectedDetail.metadata.promptId as string;
    setQuickOutputSaving(true);
    try {
      const outputId = await captureOutput({
        linkedPromptId: promptId,
        title: quickOutputTitle.trim() || 'Agent Output',
        source: { tool: quickOutputTool, model: 'unknown', mode: quickOutputMode },
        anchor: quickOutputAnchor.trim() || selectedDetail.anchor || undefined,
        content: quickOutputContent
      });
      setQuickOutputContent('');
      setOffset(0);
      await loadTimeline(true);
      await selectTimelineItem(`prompt:${promptId}`);
    } finally {
      setQuickOutputSaving(false);
    }
  };

  useEffect(() => {
    if (!detail?.pack.id) return;
    const hintDismissed = localStorage.getItem('sidecar.timeline.hints.dismissed') === '1';
    setShowHints(!hintDismissed);
  }, [detail?.pack.id]);

  useEffect(() => {
    if (!detail?.pack.id || !uiPrefsKey) return;
    const raw = localStorage.getItem(uiPrefsKey);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as Partial<TimelineUiPrefs>;
      if (typeof parsed.search === 'string') setSearch(parsed.search);
      if (parsed.kindFilter) setKindFilter(parsed.kindFilter);
      if (typeof parsed.anchorFilter === 'string') setAnchorFilter(parsed.anchorFilter);
      if (typeof parsed.threadFilter === 'string') setThreadFilter(parsed.threadFilter);
      if (parsed.rangeMode) setRangeMode(parsed.rangeMode);
      if (typeof parsed.lastN === 'number') setLastN(parsed.lastN);
      if (typeof parsed.dateFrom === 'string') setDateFrom(parsed.dateFrom);
      if (typeof parsed.dateTo === 'string') setDateTo(parsed.dateTo);
      if (typeof parsed.timelinePanePercent === 'number') setTimelinePanePercent(parsed.timelinePanePercent);
      if (parsed.density) setDensity(parsed.density);
      if (Array.isArray(parsed.hiddenItemIds)) {
        setHiddenItemIds(
          parsed.hiddenItemIds.reduce<Record<string, true>>((acc, id) => {
            if (typeof id === 'string' && id) acc[id] = true;
            return acc;
          }, {})
        );
      }
      if (Array.isArray(parsed.pinnedItemIds)) {
        setPinnedItemIds(
          parsed.pinnedItemIds.reduce<Record<string, true>>((acc, id) => {
            if (typeof id === 'string' && id) acc[id] = true;
            return acc;
          }, {})
        );
      }
      if (typeof parsed.pinnedOnly === 'boolean') setPinnedOnly(parsed.pinnedOnly);
      if (typeof parsed.defaultAnchor === 'string') setDefaultAnchor(parsed.defaultAnchor);
    } catch {
      // ignore malformed local prefs
    }
  }, [detail?.pack.id, uiPrefsKey]);

  useEffect(() => {
    if (!uiPrefsKey || !detail?.pack.id) return;
    const payload: TimelineUiPrefs = {
      search,
      kindFilter,
      anchorFilter,
      threadFilter,
      rangeMode,
      lastN,
      dateFrom,
      dateTo,
      timelinePanePercent,
      density,
      hiddenItemIds: Object.keys(hiddenItemIds),
      pinnedItemIds: Object.keys(pinnedItemIds),
      pinnedOnly,
      defaultAnchor
    };
    localStorage.setItem(uiPrefsKey, JSON.stringify(payload));
  }, [uiPrefsKey, detail?.pack.id, search, kindFilter, anchorFilter, threadFilter, rangeMode, lastN, dateFrom, dateTo, timelinePanePercent, density, hiddenItemIds, pinnedItemIds, pinnedOnly, defaultAnchor]);

  useEffect(() => {
    if (!detail?.pack.id) return;
    setOffset(0);
    setItems([]);
    setHiddenItemIds({});
    setPinnedItemIds({});
    setPinnedOnly(false);
    setDefaultAnchor('');
    setManualSelected({});
    setSelectedItemId(null);
    void loadTimeline(true);
    void listThreads().then(setThreads);
  }, [detail?.pack.id, detail?.pack.updatedAt]);

  useEffect(() => {
    if (!detail?.pack.id) return;
    setOffset(0);
    void loadTimeline(true);
  }, [search, kindFilter, anchorFilter, threadFilter, rangeMode, dateFromIso, dateToIso, selectionMode]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchRef.current?.focus();
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'p') {
        event.preventDefault();
        setCaptureExpanded((value) => !value);
        setTimeout(() => captureTextareaRef.current?.focus(), 0);
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
        if (!selectedDetail) return;
        event.preventDefault();
        setShowDetailFind(true);
        setTimeout(() => {
          detailFindRef.current?.focus();
          detailFindRef.current?.select();
        }, 0);
        return;
      }

      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === 'z') {
        if (!lastUiSnapshot) return;
        event.preventDefault();
        restoreLastUiSnapshot();
        return;
      }

      if (event.key === 'Escape') {
        if (filtersOpen) setFiltersOpen(false);
        if (showDetailsMenu) setShowDetailsMenu(false);
        if (timelineContextMenu) setTimelineContextMenu(null);
        if (captureExpanded) collapseCapture();
        return;
      }

      if (!isTypingTarget(event.target) && !event.metaKey && !event.ctrlKey && !event.altKey && event.key.toLowerCase() === 's') {
        event.preventDefault();
        setSelectionMode((value) => !value);
        return;
      }

      if (isTypingTarget(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key.toLowerCase() === 'j') {
        event.preventDefault();
        if (!visibleItems.length) return;
        const idx = selectedItemId ? visibleItems.findIndex((item) => item.id === selectedItemId) : -1;
        const next = visibleItems[Math.min(visibleItems.length - 1, idx + 1)] ?? visibleItems[0];
        if (next) void selectTimelineItem(next.id);
        return;
      }

      if (event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (!visibleItems.length) return;
        const idx = selectedItemId ? visibleItems.findIndex((item) => item.id === selectedItemId) : visibleItems.length;
        const prev = visibleItems[Math.max(0, idx - 1)] ?? visibleItems[0];
        if (prev) void selectTimelineItem(prev.id);
        return;
      }

      if (event.key === 'Enter') {
        event.preventDefault();
        if (selectedItemId) {
          void selectTimelineItem(selectedItemId);
        } else if (visibleItems[0]) {
          void selectTimelineItem(visibleItems[0].id);
        }
        return;
      }

      if (event.key.toLowerCase() === 'x') {
        if (!selectedItemId) return;
        event.preventDefault();
        hideItemLocally(selectedItemId);
        return;
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (!selectedDetail) return;
        event.preventDefault();
        void deleteSelectedItem();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedDetail, selectedItemId, visibleItems, filtersOpen, showDetailsMenu, timelineContextMenu, captureExpanded, lastUiSnapshot]);

  useEffect(() => {
    const onMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (filtersOpen && filterPanelRef.current && !filterPanelRef.current.contains(target)) {
        setFiltersOpen(false);
      }
      if (showDetailsMenu && detailMenuRef.current && !detailMenuRef.current.contains(target)) {
        setShowDetailsMenu(false);
      }
      if (timelineContextMenu && timelineContextMenuRef.current && !timelineContextMenuRef.current.contains(target)) {
        setTimelineContextMenu(null);
      }
    };
    window.addEventListener('mousedown', onMouseDown);
    return () => window.removeEventListener('mousedown', onMouseDown);
  }, [filtersOpen, showDetailsMenu, timelineContextMenu]);

  useEffect(() => {
    if (!isResizingPanes) return;

    const onMouseMove = (event: MouseEvent) => {
      const container = panesRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (!rect.width) return;
      const relativeX = event.clientX - rect.left;
      const nextPercent = (relativeX / rect.width) * 100;
      const clamped = Math.max(35, Math.min(78, nextPercent));
      setTimelinePanePercent(clamped);
    };

    const onMouseUp = () => setIsResizingPanes(false);

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [isResizingPanes]);

  useEffect(() => {
    if (!captureExpanded) return;
    setTimeout(() => captureTextareaRef.current?.focus(), 0);
  }, [captureExpanded]);

  useEffect(() => {
    if (!selectedDetail || selectedDetail.itemType !== 'prompt') {
      setQuickOutputOpen(false);
      return;
    }
    setQuickOutputAnchor(selectedDetail.anchor ?? '');
  }, [selectedDetail?.id]);

  useEffect(() => {
    if (!captureExpanded) return;
    if (captureAnchor.trim()) return;
    const preferredAnchor =
      defaultAnchor.trim()
        ? defaultAnchor
        : selectedDetail?.anchor && selectedDetail.anchor.trim()
        ? selectedDetail.anchor
        : knownAnchors[0];
    if (!preferredAnchor) return;
    setCaptureAnchor(preferredAnchor);
  }, [captureExpanded, defaultAnchor, selectedDetail?.anchor, knownAnchors]);

  useEffect(() => {
    if (!pendingTimelineItemId) return;
    void (async () => {
      rememberUiSnapshot();
      const [pendingKind] = pendingTimelineItemId.split(':');
      if (
        (pendingKind === 'prompt' && kindFilter !== 'all' && kindFilter !== 'prompts') ||
        (pendingKind === 'output' && kindFilter !== 'all' && kindFilter !== 'outputs') ||
        (pendingKind === 'summary' && kindFilter !== 'all' && kindFilter !== 'summaries') ||
        (pendingKind === 'work' && kindFilter !== 'all' && kindFilter !== 'work')
      ) {
        setKindFilter('all');
      }
      if (search) setSearch('');
      if (anchorFilter !== 'all') setAnchorFilter('all');
      if (threadFilter !== 'all') setThreadFilter('all');
      if (rangeMode === 'date_range') {
        setRangeMode('last_n');
        setDateFrom('');
        setDateTo('');
      }
      setHiddenItemIds((state) => {
        if (!state[pendingTimelineItemId]) return state;
        const next = { ...state };
        delete next[pendingTimelineItemId];
        return next;
      });
      setOffset(0);
      await loadTimeline(true);
      await selectTimelineItem(pendingTimelineItemId);
      clearTimelineFocus();
    })();
  }, [pendingTimelineItemId, kindFilter, search, anchorFilter, threadFilter, rangeMode]);

  useEffect(() => {
    if (!summarizeRequestTick) return;
    setShowSummarize(true);
  }, [summarizeRequestTick]);

  useEffect(() => {
    if (!openCaptureRequestTick) return;
    setCaptureExpanded(true);
    setCaptureShowDetails(false);
    setTimeout(() => captureTextareaRef.current?.focus(), 0);
  }, [openCaptureRequestTick]);

  const linkedPromptForSelectedOutput =
    selectedDetail?.itemType === 'output' && selectedDetail.linkedPromptId && detail
      ? detail.promptEvents.find((prompt) => prompt.id === selectedDetail.linkedPromptId) ?? null
      : null;
  const revisionDiff = useMemo(() => {
    if (!detail) return null;
    if (!selectedDetail?.threadId) return null;

    const threadEntries: Array<{ id: string; title: string; content: string; ts: string }> = [];
    for (const prompt of detail.promptEvents) {
      if (prompt.threadId !== selectedDetail.threadId) continue;
      threadEntries.push({ id: `prompt:${prompt.id}`, title: prompt.title, content: prompt.content, ts: prompt.createdAt });
    }
    for (const output of detail.outputs) {
      if (!output.linkedPromptId) continue;
      const linkPrompt = detail.promptEvents.find((prompt) => prompt.id === output.linkedPromptId);
      if (!linkPrompt || linkPrompt.threadId !== selectedDetail.threadId) continue;
      threadEntries.push({ id: `output:${output.id}`, title: output.title, content: output.content, ts: output.createdAt });
    }
    threadEntries.sort((a, b) => (a.ts === b.ts ? a.id.localeCompare(b.id) : a.ts.localeCompare(b.ts)));
    const index = threadEntries.findIndex((entry) => entry.id === selectedDetail.id);
    if (index <= 0) return null;
    const previous = threadEntries[index - 1];
    if (!previous) return null;
    const diff = diffByLine(previous.content, selectedDetail.content);
    if (!diff.trim()) return null;
    return { previousTitle: previous.title, diff };
  }, [selectedDetail?.id, selectedDetail?.threadId, detail?.promptEvents, detail?.outputs]);

  const threadFlow = useMemo(() => {
    if (!detail || !selectedDetail?.threadId) return [];
    const entries: Array<{ id: string; ts: string; title: string; kind: 'prompt' | 'output' }> = [];
    for (const prompt of detail.promptEvents) {
      if (prompt.threadId !== selectedDetail.threadId) continue;
      entries.push({ id: `prompt:${prompt.id}`, ts: prompt.createdAt, title: prompt.title, kind: 'prompt' });
    }
    for (const output of detail.outputs) {
      if (!output.linkedPromptId) continue;
      const linkedPrompt = detail.promptEvents.find((prompt) => prompt.id === output.linkedPromptId);
      if (!linkedPrompt || linkedPrompt.threadId !== selectedDetail.threadId) continue;
      entries.push({ id: `output:${output.id}`, ts: output.createdAt, title: output.title, kind: 'output' });
    }
    entries.sort((a, b) => (a.ts === b.ts ? a.id.localeCompare(b.id) : a.ts.localeCompare(b.ts)));
    return entries;
  }, [selectedDetail?.threadId, detail?.promptEvents, detail?.outputs]);

  if (!detail) {
    return <div className="p-6 text-sm text-panel-100/70">Open a repo to load timeline history.</div>;
  }

  const copyWithLinkedContext = async () => {
    if (!selectedDetail) return;
    const lines: string[] = [];
    lines.push(`# ${selectedDetail.itemType.toUpperCase()}`);
    lines.push(selectedDetail.title);
    lines.push('');
    lines.push(selectedDetail.content);

    if (selectedDetail.itemType === 'prompt' && selectedDetail.linkedOutputs.length > 0) {
      lines.push('');
      lines.push('## Linked Outputs');
      for (const output of selectedDetail.linkedOutputs) {
        lines.push(`### ${output.title}`);
        lines.push(output.content);
      }
    }

    if (selectedDetail.itemType === 'output' && selectedDetail.linkedPromptId) {
      const linkedPrompt = detail.promptEvents.find((prompt) => prompt.id === selectedDetail.linkedPromptId) ?? null;
      if (linkedPrompt) {
        lines.push('');
        lines.push('## Linked Prompt');
        lines.push(linkedPrompt.title);
        lines.push(linkedPrompt.content);
      }
    }

    if (selectedDetail.linkedWorkItems.length > 0) {
      lines.push('');
      lines.push('## Linked Work Items');
      for (const work of selectedDetail.linkedWorkItems) {
        lines.push(`- ${work.text} (${work.status}${work.anchor ? `, ${work.anchor}` : ''})`);
      }
    }

    await copyText(lines.join('\n'), 'Copied item with linked context.');
  };

  return (
    <>
      <div className="flex h-full min-h-0 flex-col">
        <header className="bg-surface mb-3 rounded-lg border border-white/10 p-3">
          <div className="flex items-center gap-2">
            <label className="relative flex-1">
              <Search size={14} className="pointer-events-none absolute left-2 top-2.5 text-panel-100/45" />
                <input
                  ref={searchRef}
                  value={search}
                  onChange={(e) => {
                    rememberUiSnapshot();
                    setSearch(e.target.value);
                  }}
                  placeholder="Search timeline... (⌘/Ctrl+K)"
                  className="w-full rounded-md border border-white/10 bg-card py-2 pl-7 pr-3 text-sm outline-none transition-colors focus:border-cyan-300/35"
                />
              </label>

            <div className="relative" ref={filterPanelRef}>
              <button
                onClick={() => setFiltersOpen((value) => !value)}
                className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-card px-3 py-2 text-sm text-panel-100/80 hover:border-white/20 hover:bg-panel-800/75"
              >
                <Filter size={14} /> Filters
              </button>

              {filtersOpen && (
                <div className="bg-raised absolute right-0 z-20 mt-2 w-80 rounded-lg border border-white/10 p-3 shadow-xl">
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-panel-100/60">Timeline Filters</div>

                  <div className="grid gap-2 text-sm">
                    <label className="grid gap-1">
                      <span className="text-xs text-panel-100/60">Type</span>
                      <select
                        value={kindFilter}
                        onChange={(e) => {
                          rememberUiSnapshot();
                          setKindFilter(e.target.value as TimelineKindFilter);
                        }}
                        className="rounded border border-white/10 bg-panel-900 px-2 py-1"
                      >
                        <option value="all">All</option>
                        <option value="prompts">Prompts</option>
                        <option value="outputs">Outputs</option>
                        <option value="summaries">Summaries</option>
                        <option value="work">Work</option>
                      </select>
                    </label>

                    <label className="grid gap-1">
                      <span className="text-xs text-panel-100/60">Anchor</span>
                      <select value={anchorFilter} onChange={(e) => {
                        rememberUiSnapshot();
                        setAnchorFilter(e.target.value);
                      }} className="rounded border border-white/10 bg-panel-900 px-2 py-1">
                        {anchors.map((anchor) => (
                          <option key={anchor} value={anchor}>
                            {anchor === 'all' ? 'All Anchors' : anchor}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="grid gap-1">
                      <span className="text-xs text-panel-100/60">Thread</span>
                      <select value={threadFilter} onChange={(e) => {
                        rememberUiSnapshot();
                        setThreadFilter(e.target.value);
                      }} className="rounded border border-white/10 bg-panel-900 px-2 py-1">
                        <option value="all">All Threads</option>
                        {threads.map((thread) => (
                          <option key={thread.id} value={thread.id}>
                            {thread.label} ({thread.count})
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="grid gap-1">
                      <span className="text-xs text-panel-100/60">Range</span>
                      <select
                        value={rangeMode}
                        onChange={(e) => {
                          rememberUiSnapshot();
                          setRangeMode(e.target.value as 'last_n' | 'date_range');
                        }}
                        className="rounded border border-white/10 bg-panel-900 px-2 py-1"
                      >
                        <option value="last_n">Last N</option>
                        <option value="date_range">Date Range</option>
                      </select>
                    </label>

                    {rangeMode === 'last_n' ? (
                      <label className="grid gap-1">
                        <span className="text-xs text-panel-100/60">Last N</span>
                        <select value={String(lastN)} onChange={(e) => {
                          rememberUiSnapshot();
                          setLastN(Number(e.target.value));
                        }} className="rounded border border-white/10 bg-panel-900 px-2 py-1">
                          {[5, 10, 20, 50].map((n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        <label className="grid gap-1">
                          <span className="text-xs text-panel-100/60">From</span>
                          <input
                            type="date"
                            value={dateFrom}
                            onChange={(e) => {
                              rememberUiSnapshot();
                              setDateFrom(e.target.value);
                            }}
                            className="rounded border border-white/10 bg-panel-900 px-2 py-1"
                          />
                        </label>
                        <label className="grid gap-1">
                          <span className="text-xs text-panel-100/60">To</span>
                          <input
                            type="date"
                            value={dateTo}
                            onChange={(e) => {
                              rememberUiSnapshot();
                              setDateTo(e.target.value);
                            }}
                            className="rounded border border-white/10 bg-panel-900 px-2 py-1"
                          />
                        </label>
                      </div>
                    )}
                  </div>

                  <div className="mt-3 border-t border-white/10 pt-3">
                    <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-panel-100/60">Actions</div>
                    <div className="flex flex-wrap gap-2">
                      <label className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-xs text-panel-100/75">
                        <input
                          type="checkbox"
                          checked={pinnedOnly}
                          onChange={(event) => {
                            rememberUiSnapshot();
                            setPinnedOnly(event.target.checked);
                          }}
                        />
                        Pinned only
                      </label>
                      <label className="inline-flex items-center gap-1 text-xs text-panel-100/75">
                        Default anchor
                        <select
                          value={defaultAnchor}
                          onChange={(event) => setDefaultAnchor(event.target.value)}
                          className="rounded border border-white/10 bg-panel-900 px-2 py-1"
                        >
                          <option value="">(none)</option>
                          {knownAnchors.map((anchor) => (
                            <option key={anchor} value={anchor}>
                              {anchor}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        onClick={() => restoreLastUiSnapshot()}
                        disabled={!lastUiSnapshot}
                        className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-xs hover:border-white/20 hover:bg-panel-900 disabled:opacity-40"
                      >
                        <RotateCcw size={12} />
                        Undo view change
                      </button>
                      <button
                        onClick={() => setSelectionMode((value) => !value)}
                        className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-xs hover:border-white/20 hover:bg-panel-900"
                      >
                        <CheckSquare size={12} />
                        {selectionMode ? 'Exit Select (S)' : 'Select Items (S)'}
                      </button>
                      <button
                        onClick={() => openCaptureOutput()}
                        className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-xs hover:border-white/20 hover:bg-panel-900"
                      >
                        <Bot size={12} />
                        Capture Output
                      </button>
                      <button
                        onClick={() => openWorkComposer()}
                        className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-xs hover:border-white/20 hover:bg-panel-900"
                      >
                        <Wrench size={12} />
                        Add Work Item
                      </button>
                      <button
                        onClick={() => setDensity((value) => (value === 'comfortable' ? 'compact' : 'comfortable'))}
                        className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-xs hover:border-white/20 hover:bg-panel-900"
                      >
                        <Check size={12} />
                        Density: {density === 'comfortable' ? 'Comfortable' : 'Compact'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <button
              className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-card px-3 py-2 text-sm text-panel-100/80 hover:border-white/20 hover:bg-panel-800/75"
              onClick={() => openWorkComposer()}
            >
              <Wrench size={14} />
              Add Work Item
            </button>
          </div>

          {activeFilterChips.length > 0 && (
            <div className="mt-2 flex min-h-6 flex-wrap items-center gap-2">
              {activeFilterChips.map((chip) => (
                <span key={chip} className="rounded border border-white/10 bg-panel-900/40 px-2 py-0.5 text-[11px] text-panel-100/50">
                  {chip}
                </span>
              ))}
            </div>
          )}

          {Object.keys(hiddenItemIds).length > 0 && (
            <div className="mt-2 flex min-h-6 flex-wrap items-center gap-2">
              <span className="rounded border border-white/10 bg-panel-900/40 px-2 py-0.5 text-[11px] text-panel-100/50">
                hidden:{Object.keys(hiddenItemIds).length}
              </span>
              <button
                onClick={() => {
                  rememberUiSnapshot();
                  setHiddenItemIds({});
                }}
                className="rounded border border-white/10 px-2 py-0.5 text-[11px] text-panel-100/60 hover:border-white/20 hover:text-panel-100/80"
              >
                Show all
              </button>
            </div>
          )}

          {showHints && (
            <div className="mt-2 flex items-center justify-between rounded border border-white/10 bg-panel-900/35 px-2 py-1.5 text-[11px] text-panel-100/60">
              <span>
                Tips: press <kbd className="rounded border border-white/15 px-1">S</kbd> to select, right-click a row for quick actions, <kbd className="rounded border border-white/15 px-1">⌘/Ctrl+K</kbd> to search.
              </span>
              <button
                onClick={() => {
                  setShowHints(false);
                  localStorage.setItem('sidecar.timeline.hints.dismissed', '1');
                }}
                className="ml-2 rounded border border-white/10 px-1.5 py-0.5 text-[10px] hover:border-white/20"
              >
                Dismiss
              </button>
            </div>
          )}

          {selectionMode && (
            <div className="mt-2 flex items-center gap-2 text-xs text-panel-100/75">
              <span>Selected: {summarySelection.ids.length}</span>
              <button
                onClick={() => {
                  const next: Record<string, boolean> = {};
                  for (const item of visibleItems) {
                    if (item.itemType === 'prompt') {
                      next[item.id.replace('prompt:', '')] = true;
                    }
                  }
                  setManualSelected(next);
                }}
                className="inline-flex items-center gap-1 rounded border border-white/10 px-2 py-0.5 hover:border-white/20 hover:bg-panel-900"
              >
                <CheckSquare size={11} />
                Select loaded prompts
              </button>
              <button
                onClick={() => setManualSelected({})}
                className="inline-flex items-center gap-1 rounded border border-white/10 px-2 py-0.5 hover:border-white/20 hover:bg-panel-900"
              >
                <Eraser size={11} />
                Clear
              </button>
              <button
                onClick={() => setShowSummarize(true)}
                className="inline-flex items-center gap-1 rounded border border-cyan-300/30 bg-cyan-700/15 px-2 py-0.5 text-cyan-100/90 hover:bg-cyan-700/25"
              >
                <CheckCheck size={11} />
                Summarize selected
              </button>
              <span className="text-panel-100/45">{selectionLabel}</span>
            </div>
          )}
        </header>

        <div ref={panesRef} className="flex min-h-0 flex-1 items-stretch gap-2">
          <section
            className="bg-surface flex min-h-0 min-w-0 flex-col rounded-lg border border-white/10"
            style={{ width: `${timelinePanePercent}%` }}
          >
            <div className="min-h-0 flex-1 overflow-auto p-3">
              <div className={density === 'comfortable' ? 'space-y-3.5' : 'space-y-2'}>
                {visibleItems.map((item) => {
                  const isSelected = selectedItemId === item.id;
                  const promptKey = item.id.replace('prompt:', '');
                  const isChecked = Boolean(manualSelected[promptKey]);

                  return (
                    <article
                      key={item.id}
                      onClick={() => {
                        void selectTimelineItem(item.id);
                      }}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        void selectTimelineItem(item.id);
                        setTimelineContextMenu({
                          x: event.clientX,
                          y: event.clientY,
                          item
                        });
                      }}
                      className={`group relative cursor-pointer overflow-hidden rounded-lg border transition-colors ${
                        density === 'comfortable' ? 'px-4 py-3.5' : 'px-3 py-2.5'
                      } ${
                        isSelected
                          ? 'border-cyan-300/35 bg-cyan-700/10'
                          : 'border-white/10 bg-card hover:border-white/20 hover:bg-panel-800/75'
                      }`}
                    >
                      <span className={`absolute inset-y-0 left-0 w-1 ${timelineItemAccent(item.itemType)}`} aria-hidden />
                      <div className="mb-1 flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="shrink-0">{timelineItemIcon(item.itemType)}</span>
                            <div className="truncate text-sm font-medium text-panel-100/95">{highlightSearch(item.title, search)}</div>
                          </div>
                          <div className={`flex flex-wrap items-center gap-1 text-xs text-panel-100/50 ${density === 'comfortable' ? 'mt-1.5' : 'mt-1'}`}>
                            <span>{formatDate(item.ts)}</span>
                            {item.anchor && <span>· {item.anchor}</span>}
                            {item.threadId && <span>· {threadBadge(item.threadId)}</span>}
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            className="rounded border border-white/15 p-1 text-panel-100/60 hover:border-white/25"
                            onClick={(event) => {
                              event.stopPropagation();
                              togglePinnedItem(item.id);
                            }}
                            title={pinnedItemIds[item.id] ? 'Unpin item' : 'Pin item'}
                            aria-label={pinnedItemIds[item.id] ? 'Unpin item' : 'Pin item'}
                          >
                            {pinnedItemIds[item.id] ? <Star size={12} className="text-amber-200/90" /> : <StarOff size={12} />}
                          </button>
                          {selectionMode && item.itemType === 'prompt' && (
                            <button
                              className="rounded border border-white/15 p-1 text-panel-100/70 hover:border-white/25"
                              onClick={(event) => {
                                event.stopPropagation();
                                setManualSelected((prev) => ({ ...prev, [promptKey]: !prev[promptKey] }));
                              }}
                              title="Select prompt"
                              aria-label="Select prompt"
                            >
                              {isChecked ? <CheckSquare size={14} /> : <Square size={14} />}
                            </button>
                          )}
                          <span className="rounded border border-white/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-panel-100/40">
                            {item.itemType}
                          </span>
                        </div>
                      </div>

                      <div className={`flex flex-wrap gap-1.5 text-[11px] opacity-65 transition-opacity group-hover:opacity-100 ${density === 'comfortable' ? 'mb-2' : 'mb-1.5'}`}>
                        {item.sourceLabel && <span className="rounded border border-cyan-300/25 bg-cyan-900/20 px-1.5 text-cyan-100/75">{item.sourceLabel}</span>}
                        {item.redactionCount > 0 && <span className="rounded border border-amber-400/30 bg-amber-900/20 px-1.5 text-amber-200/80">{item.redactionCount} redactions</span>}
                        {item.truncated && <span className="rounded border border-orange-400/30 bg-orange-900/20 px-1.5 text-orange-200/80">truncated</span>}
                        {item.itemType === 'work' && (
                          <span className="rounded border border-white/10 px-1.5 text-panel-100/65">{item.preview}</span>
                        )}
                        {item.outcomes.constraints > 0 && <span className="rounded border border-white/10 px-1.5 text-panel-100/65">+{item.outcomes.constraints} constraints</span>}
                        {item.outcomes.doNots > 0 && <span className="rounded border border-white/10 px-1.5 text-panel-100/65">+{item.outcomes.doNots} do-not</span>}
                        {item.outcomes.openQuestions > 0 && <span className="rounded border border-white/10 px-1.5 text-panel-100/65">+{item.outcomes.openQuestions} open question</span>}
                        {item.outcomes.linkedIntents > 0 && <span className="rounded border border-white/10 px-1.5 text-panel-100/65">+{item.outcomes.linkedIntents} intent linked</span>}
                        {item.outcomes.outputs > 0 && <span className="rounded border border-white/10 px-1.5 text-panel-100/65">+{item.outcomes.outputs} outputs</span>}
                      </div>

                      {item.itemType !== 'work' && (
                        <div className={density === 'comfortable' ? 'text-sm text-panel-100/68' : 'text-xs text-panel-100/68'}>
                          {highlightSearch(item.preview, search)}
                        </div>
                      )}
                    </article>
                  );
                })}

                {hasMore && (
                  <button className="w-full rounded border border-white/10 py-2 text-sm text-panel-100/75 hover:border-white/20 hover:bg-panel-900/70" onClick={() => void loadTimeline(false)}>
                    Load more
                  </button>
                )}
                {hasMore && !selectionMode && (
                  <div className="rounded border border-amber-300/20 bg-amber-900/15 p-2 text-xs text-amber-100/80">
                    Summarization uses loaded rows. Load more to include older timeline items.
                  </div>
                )}
              </div>
            </div>

            {timelineContextMenu && (
              <div
                ref={timelineContextMenuRef}
                className="bg-raised fixed z-30 w-48 rounded-lg border border-white/10 p-1 shadow-xl"
                style={{ left: timelineContextMenu.x, top: timelineContextMenu.y }}
              >
                <button
                  onClick={() => void openOutputComposerFromTimelineItem(timelineContextMenu.item)}
                  className="inline-flex w-full items-center gap-1 rounded px-2 py-1.5 text-left text-xs text-panel-100/80 hover:bg-panel-900"
                >
                  <Bot size={12} />
                  Add Output
                </button>
                <button
                  onClick={() => void createWorkFromTimelineItem(timelineContextMenu.item)}
                  className="inline-flex w-full items-center gap-1 rounded px-2 py-1.5 text-left text-xs text-panel-100/80 hover:bg-panel-900"
                >
                  <Wrench size={12} />
                  Create Work Item
                </button>
                {(timelineContextMenu.item.itemType === 'prompt' || timelineContextMenu.item.itemType === 'output') && (
                  <button
                    onClick={() => void linkItemToSelectedWork(timelineContextMenu.item)}
                    className="inline-flex w-full items-center gap-1 rounded px-2 py-1.5 text-left text-xs text-panel-100/80 hover:bg-panel-900 disabled:opacity-40"
                    disabled={!selectedWorkItemId}
                  >
                    <GitBranch size={12} />
                    {selectedWorkItemId ? 'Link to selected work' : 'Select work item first'}
                  </button>
                )}
                <button
                  onClick={() => hideItemLocally(timelineContextMenu.item.id)}
                  className="inline-flex w-full items-center gap-1 rounded px-2 py-1.5 text-left text-xs text-panel-100/80 hover:bg-panel-900"
                >
                  <Eraser size={12} />
                  Hide
                </button>
                <button
                  onClick={() => void deleteItemFromTimeline(timelineContextMenu.item)}
                  className="inline-flex w-full items-center gap-1 rounded px-2 py-1.5 text-left text-xs text-red-100/85 hover:bg-red-900/20"
                >
                  <Trash2 size={12} />
                  Delete
                </button>
              </div>
            )}

            <div className="border-t border-white/10 p-3">
              {!captureExpanded ? (
                <button
                  onClick={() => setCaptureExpanded(true)}
                  className="bg-raised flex w-full items-center justify-between rounded-lg border border-white/10 px-3 py-2 text-left text-sm text-panel-100/65 hover:border-white/20 hover:bg-panel-800/75"
                >
                  <span>Capture prompt...</span>
                  <span className="flex items-center gap-2 text-xs text-panel-100/45">
                    ⌘/Ctrl+Enter to save
                    <Plus size={14} />
                  </span>
                </button>
              ) : (
                <div className="bg-raised rounded-lg border border-white/10 p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <div className="text-xs uppercase tracking-wide text-panel-100/55">Capture Prompt</div>
                    <button
                      onClick={() => collapseCapture()}
                      className="rounded-md border border-white/10 p-1 text-panel-100/60 hover:border-white/20 hover:bg-panel-900"
                      title="Collapse (Esc)"
                      aria-label="Collapse capture drawer"
                    >
                      <X size={14} />
                    </button>
                  </div>

                  <textarea
                    ref={captureTextareaRef}
                    value={captureContent}
                    onChange={(e) => setCaptureContent(e.target.value)}
                    className="h-44 w-full resize-none overflow-auto rounded-md border border-white/10 bg-panel-950 p-2 text-sm leading-6"
                    placeholder="Paste prompt text"
                    onKeyDown={(event) => {
                      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                        event.preventDefault();
                        void savePromptCapture(false);
                        return;
                      }
                      if (event.key === 'Escape') {
                        event.preventDefault();
                        collapseCapture();
                      }
                    }}
                  />

                  <button
                    onClick={() => setCaptureShowDetails((value) => !value)}
                    className="mt-2 text-xs text-panel-100/60 hover:text-panel-100/85"
                  >
                    {captureShowDetails ? 'Add details ▴' : 'Add details ▾'}
                  </button>

                  {captureShowDetails && (
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <input
                        value={captureTitle}
                        onChange={(e) => setCaptureTitle(e.target.value)}
                        className="rounded border border-white/10 bg-panel-950 px-2 py-1 text-sm"
                        placeholder="Title (optional)"
                      />
                      <input
                        value={captureAnchor}
                        onChange={(e) => setCaptureAnchor(e.target.value)}
                        className="rounded border border-white/10 bg-panel-950 px-2 py-1 text-sm"
                        placeholder="Anchor (optional)"
                        list="known-anchors"
                      />
                      <input
                        value={captureThreadId}
                        onChange={(e) => setCaptureThreadId(e.target.value)}
                        className="rounded border border-white/10 bg-panel-950 px-2 py-1 text-sm"
                        placeholder="Thread ID (optional)"
                      />
                    </div>
                  )}

                  <div className="mt-3 flex items-center gap-2">
                    <button
                      className="inline-flex items-center gap-1 rounded-md border border-cyan-300/30 bg-cyan-700/18 px-3 py-1.5 text-sm text-cyan-100/90 hover:bg-cyan-700/28"
                      onClick={() => void savePromptCapture(false)}
                    >
                      <CheckSquare size={13} />
                      Save
                    </button>
                    <button
                      className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-panel-900/35 px-3 py-1.5 text-sm text-panel-100/70 hover:border-white/20 hover:bg-panel-900/60"
                      onClick={() => void savePromptCapture(true)}
                    >
                      <Sparkles size={13} />
                      Auto-Promote Candidates
                    </button>
                    {!!latestPromptId && <span className="text-xs text-panel-100/45">last: {latestPromptId.slice(0, 8)}</span>}
                  </div>
                </div>
              )}

              {knownAnchors.length > 0 && (
                <datalist id="known-anchors">
                  {knownAnchors.map((anchor) => (
                    <option key={anchor} value={anchor} />
                  ))}
                </datalist>
              )}
            </div>
          </section>

          <button
            type="button"
            aria-label="Resize timeline and details panes"
            title="Drag to resize panes"
            onMouseDown={startPaneResize}
            className={`relative my-1 w-2 shrink-0 rounded bg-panel-800/40 transition-colors hover:bg-panel-700/60 ${
              isResizingPanes ? 'bg-cyan-600/45' : ''
            }`}
          >
            <span className="absolute left-1/2 top-1/2 h-10 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded bg-panel-100/35" />
          </button>

          <aside
            className="bg-raised flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-white/10 p-3"
            style={{ width: `${100 - timelinePanePercent}%` }}
          >
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-panel-100/55">Details</h3>
              {selectedDetail && (
                <div className="rounded-md border border-white/10 bg-panel-950/40 p-1">
                  <div className="flex items-center gap-1">
                  {(selectedDetail.itemType === 'prompt' || selectedDetail.itemType === 'output') && (
                    <IconButton
                      label="Create work item"
                      onClick={() =>
                        openWorkComposer(
                          selectedDetail.itemType === 'prompt'
                            ? { promptId: selectedDetail.metadata.promptId as string }
                            : { outputId: selectedDetail.metadata.outputId as string },
                          selectedDetail.anchor
                        )
                      }
                    >
                      <Wrench size={12} />
                    </IconButton>
                  )}
                  {selectedDetail.itemType === 'prompt' && (
                    <IconButton label="Quick attach output" onClick={() => setQuickOutputOpen((value) => !value)}>
                      <Bot size={12} />
                    </IconButton>
                  )}
                  {selectedDetail.itemType === 'output' && selectedDetail.linkedPromptId && (
                    <IconButton
                      label="Open linked prompt"
                      onClick={() => {
                        void selectTimelineItem(`prompt:${selectedDetail.linkedPromptId}`);
                      }}
                    >
                      <GitBranch size={12} />
                    </IconButton>
                  )}

                  <div className="relative" ref={detailMenuRef}>
                    <IconButton label="More actions" onClick={() => setShowDetailsMenu((value) => !value)}>
                      <MoreHorizontal size={12} />
                    </IconButton>
                    {showDetailsMenu && (
                      <div className="bg-panel-950 absolute right-0 z-20 mt-1 w-52 rounded-lg border border-white/10 p-1 shadow-xl">
                        <button
                          onClick={() => {
                            void copyText(selectedDetail.content, 'Content copied.');
                            setShowDetailsMenu(false);
                          }}
                          className="inline-flex w-full items-center gap-1.5 whitespace-nowrap rounded px-2 py-1 text-left text-xs text-panel-100/75 hover:bg-panel-900"
                        >
                          <Copy size={12} />
                          Copy content
                        </button>
                        <button
                          onClick={() => {
                            void copyWithLinkedContext();
                            setShowDetailsMenu(false);
                          }}
                          className="inline-flex w-full items-center gap-1.5 whitespace-nowrap rounded px-2 py-1 text-left text-xs text-panel-100/75 hover:bg-panel-900"
                        >
                          <Copy size={12} />
                          Copy with linked context
                        </button>
                        {selectedDetail.itemType === 'prompt' && (
                          <button
                            onClick={() => {
                              const nextThread = selectedDetail.threadId ?? crypto.randomUUID();
                              setCaptureThreadId(nextThread);
                              setCaptureAnchor(selectedDetail.anchor ?? '');
                              setCaptureTitle(`Continue: ${selectedDetail.title}`);
                              setCaptureExpanded(true);
                              setCaptureShowDetails(true);
                              pushToast(`Thread ${threadBadge(nextThread)} set for next capture.`);
                              setShowDetailsMenu(false);
                            }}
                            className="inline-flex w-full items-center gap-1.5 whitespace-nowrap rounded px-2 py-1 text-left text-xs text-panel-100/75 hover:bg-panel-900"
                          >
                            <GitBranch size={12} />
                            Continue thread
                          </button>
                        )}
                        {selectedDetail.itemType === 'output' && (
                          <button
                            onClick={() => {
                              openWorkComposer(
                                { outputId: selectedDetail.metadata.outputId as string },
                                selectedDetail.anchor
                              );
                              setShowDetailsMenu(false);
                            }}
                            className="inline-flex w-full items-center gap-1.5 whitespace-nowrap rounded px-2 py-1 text-left text-xs text-panel-100/75 hover:bg-panel-900"
                          >
                            <Wrench size={12} />
                            Create work item
                          </button>
                        )}
                        {selectedDetail.itemType === 'output' && selectedDetail.linkedPromptId && (
                          <button
                            onClick={() => {
                              void selectTimelineItem(`prompt:${selectedDetail.linkedPromptId}`);
                              setShowDetailsMenu(false);
                            }}
                            className="inline-flex w-full items-center gap-1.5 whitespace-nowrap rounded px-2 py-1 text-left text-xs text-panel-100/75 hover:bg-panel-900"
                          >
                            <GitBranch size={12} />
                            Open linked prompt
                          </button>
                        )}
                        {selectedDetail.itemType === 'output' && linkedPromptForSelectedOutput && (
                          <button
                            onClick={() => {
                              void copyText(
                                `# Linked Prompt\n\n${linkedPromptForSelectedOutput.title}\n\n${linkedPromptForSelectedOutput.content}\n\n# Agent Output\n\n${selectedDetail.content}`,
                                'Output and linked prompt copied.'
                              );
                              setShowDetailsMenu(false);
                            }}
                            className="inline-flex w-full items-center gap-1.5 whitespace-nowrap rounded px-2 py-1 text-left text-xs text-panel-100/75 hover:bg-panel-900"
                          >
                            <Copy size={12} />
                            Copy output + prompt
                          </button>
                        )}
                        <button
                          onClick={() => {
                            hideItemLocally(selectedDetail.id);
                            setShowDetailsMenu(false);
                          }}
                          className="inline-flex w-full items-center gap-1.5 whitespace-nowrap rounded px-2 py-1 text-left text-xs text-panel-100/75 hover:bg-panel-900"
                        >
                          <span className="inline-flex items-center gap-1">
                            <Eraser size={12} /> Hide
                          </span>
                        </button>
                        <button
                          onClick={() => {
                            void deleteSelectedItem();
                            setShowDetailsMenu(false);
                          }}
                          className="inline-flex w-full items-center gap-1.5 whitespace-nowrap rounded px-2 py-1 text-left text-xs text-red-100/80 hover:bg-red-900/20"
                        >
                          <span className="inline-flex items-center gap-1">
                            <Trash2 size={12} /> Delete
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                  </div>
                </div>
              )}
            </div>

            {selectedDetail ? (
              <div className="flex h-full min-h-0 flex-col overflow-hidden">
                <div className="mb-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-panel-100/95">
                    {timelineItemIcon(selectedDetail.itemType)}
                    <span>{selectedDetail.title}</span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1 text-xs text-panel-100/45">
                    <span>{formatDate(selectedDetail.ts)}</span>
                    <span>· {selectedDetail.author}</span>
                    {selectedDetail.anchor && <span>· {selectedDetail.anchor}</span>}
                    {selectedDetail.threadId && <span>· {threadBadge(selectedDetail.threadId)}</span>}
                    {selectedDetail.source && <span>· {selectedDetail.source.tool} / {selectedDetail.source.mode}</span>}
                  </div>
                </div>

                <div className="mb-2 flex flex-wrap gap-1.5 text-[11px] text-panel-100/70">
                  {selectedDetail.redactions.length > 0 && (
                    <span className="rounded border border-amber-400/30 bg-amber-900/20 px-1.5 text-amber-200/80">
                      {selectedDetail.redactions.join(', ')}
                    </span>
                  )}
                  {selectedDetail.truncated && (
                    <span className="rounded border border-orange-400/30 bg-orange-900/20 px-1.5 text-orange-200/80">Output truncated for storage safety</span>
                  )}
                </div>

                {showDetailFind && (
                  <div className="mb-2 flex items-center gap-2">
                    <input
                      ref={detailFindRef}
                      value={detailFindQuery}
                      onChange={(event) => setDetailFindQuery(event.target.value)}
                      className="w-full rounded-md border border-white/10 bg-panel-950 px-2 py-1 text-xs"
                      placeholder="Find in details (Cmd/Ctrl+F)"
                    />
                    <button
                      className="rounded border border-white/10 px-2 py-1 text-xs hover:border-white/20 hover:bg-panel-900"
                      onClick={() => {
                        setShowDetailFind(false);
                        setDetailFindQuery('');
                      }}
                    >
                      Close
                    </button>
                  </div>
                )}

                <div className="min-h-0 flex-1 space-y-2 overflow-auto">
                  {selectedDetail.itemType === 'prompt' && quickOutputOpen && (
                    <div className="rounded border border-white/10 bg-panel-950 p-2 text-xs">
                      <div className="mb-2 flex items-center justify-between">
                        <div className="font-semibold text-panel-100/85">Quick Attach Output</div>
                        <button
                          onClick={() => setQuickOutputOpen(false)}
                          className="rounded border border-white/10 px-1.5 py-0.5 text-[11px] text-panel-100/65 hover:border-white/20"
                        >
                          Close
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          value={quickOutputTitle}
                          onChange={(event) => setQuickOutputTitle(event.target.value)}
                          className="rounded border border-white/10 bg-panel-900 px-2 py-1 text-xs"
                          placeholder="Title"
                        />
                        <input
                          value={quickOutputAnchor}
                          onChange={(event) => setQuickOutputAnchor(event.target.value)}
                          className="rounded border border-white/10 bg-panel-900 px-2 py-1 text-xs"
                          placeholder="Anchor"
                          list="known-anchors"
                        />
                        <select
                          value={quickOutputTool}
                          onChange={(event) => setQuickOutputTool(event.target.value as typeof quickOutputTool)}
                          className="rounded border border-white/10 bg-panel-900 px-2 py-1 text-xs"
                        >
                          <option value="Codex">Codex</option>
                          <option value="ChatGPT">ChatGPT</option>
                          <option value="Claude">Claude</option>
                          <option value="Other">Other</option>
                        </select>
                        <select
                          value={quickOutputMode}
                          onChange={(event) => setQuickOutputMode(event.target.value as typeof quickOutputMode)}
                          className="rounded border border-white/10 bg-panel-900 px-2 py-1 text-xs"
                        >
                          <option value="review">review</option>
                          <option value="plan">plan</option>
                          <option value="refactor">refactor</option>
                          <option value="analysis">analysis</option>
                          <option value="other">other</option>
                        </select>
                      </div>
                      <textarea
                        value={quickOutputContent}
                        onChange={(event) => setQuickOutputContent(event.target.value)}
                        className="mt-2 h-28 w-full rounded border border-white/10 bg-panel-900 p-2 text-xs leading-5"
                        placeholder="Paste agent output..."
                      />
                      <div className="mt-2 flex gap-2">
                        <button
                          disabled={quickOutputSaving || !quickOutputContent.trim()}
                          onClick={() => void saveQuickOutput()}
                          className="rounded border border-white/10 px-2 py-1 text-xs text-panel-100/80 hover:border-white/20 disabled:opacity-50"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  )}

                  <pre
                    tabIndex={0}
                    onKeyDown={(event) => {
                      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
                        event.preventDefault();
                        setShowDetailFind(true);
                        setTimeout(() => {
                          detailFindRef.current?.focus();
                          detailFindRef.current?.select();
                        }, 0);
                        return;
                      }
                      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'c') {
                        event.preventDefault();
                        void copyText(selectedDetail.content, 'Content copied.');
                      }
                    }}
                    className="w-full overflow-auto whitespace-pre-wrap break-words rounded-lg border border-white/10 bg-panel-950 p-3 text-xs leading-relaxed"
                  >
                    {highlightSearch(selectedDetail.content, detailFindQuery)}
                  </pre>

                  {revisionDiff && (
                    <div className="rounded border border-white/10 bg-panel-950 p-2 text-xs">
                      <div className="mb-1 font-semibold text-panel-100/85">Revision Diff vs Previous in Thread</div>
                      <div className="mb-1 text-[11px] text-panel-100/55">Previous: {revisionDiff.previousTitle}</div>
                      <pre className="max-h-52 overflow-auto whitespace-pre-wrap break-words rounded border border-white/10 bg-black/20 p-2 text-[11px] leading-relaxed">
                        {revisionDiff.diff}
                      </pre>
                    </div>
                  )}

                  {threadFlow.length > 1 && (
                    <div className="rounded border border-white/10 bg-panel-950 p-2 text-xs">
                      <div className="mb-1 font-semibold text-panel-100/85">Thread Flow</div>
                      <div className="space-y-2">
                        {threadFlow.map((entry, index) => (
                          <button
                            key={entry.id}
                            className="relative flex w-full items-start gap-2 rounded border border-white/10 bg-panel-900/40 px-2 py-1 text-left text-panel-100/80 hover:border-white/20"
                            onClick={() => void selectTimelineItem(entry.id)}
                          >
                            <span className="mt-1 h-1.5 w-1.5 rounded-full bg-panel-100/70" />
                            <div className="min-w-0">
                              <div className="text-[11px] text-panel-100/55">{formatDate(entry.ts)}</div>
                              <div className="truncate text-xs">{entry.title}</div>
                              <div className="text-[10px] uppercase text-panel-100/45">{entry.kind}</div>
                            </div>
                            {index < threadFlow.length - 1 && (
                              <span className="absolute left-[6px] top-4 h-[calc(100%-1rem)] w-px bg-white/10" />
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {selectedDetail.itemType === 'prompt' && selectedDetail.linkedOutputs.length > 0 && (
                    <div className="rounded border border-white/10 bg-panel-950 p-2 text-xs">
                      <div className="mb-1 flex items-center justify-between">
                        <div className="font-semibold text-panel-100/85">Agent Outputs</div>
                        <button
                          className="rounded border border-white/10 px-1.5 py-0.5 text-[11px] text-panel-100/65 hover:border-white/20"
                          onClick={() => setQuickOutputOpen((value) => !value)}
                        >
                          {quickOutputOpen ? 'Hide composer' : 'Attach'}
                        </button>
                      </div>
                      {selectedDetail.linkedOutputs.map((output) => (
                        <button
                          key={output.id}
                          className="mb-1 block w-full rounded border border-white/10 px-2 py-1 text-left text-panel-100/75 hover:border-white/20 hover:bg-panel-900"
                          onClick={() => void selectTimelineItem(`output:${output.id}`)}
                        >
                          {output.title} • {output.source.tool} · {output.source.mode} • {formatDate(output.createdAt)}
                        </button>
                      ))}
                    </div>
                  )}

                  {(selectedDetail.itemType === 'prompt' || selectedDetail.itemType === 'output') &&
                    selectedDetail.linkedWorkItems.length > 0 && (
                      <div className="rounded border border-white/10 bg-panel-950 p-2 text-xs">
                        <div className="mb-1 font-semibold text-panel-100/85">Linked Work</div>
                        {selectedDetail.linkedWorkItems.map((work) => (
                          <button
                            key={work.id}
                            className="mb-1 block w-full rounded border border-white/10 px-2 py-1 text-left text-panel-100/75 hover:border-white/20 hover:bg-panel-900"
                            onClick={() => void selectTimelineItem(`work:${work.id}#0`)}
                          >
                            {work.text} • {work.status}
                          </button>
                        ))}
                      </div>
                    )}

                  {selectedDetail.itemType === 'work' && (
                    <div className="rounded border border-white/10 bg-panel-950 p-2 text-xs">
                      <div className="mb-1 font-semibold text-panel-100/85">Work Item</div>
                      {selectedDetail.workStatus && <div>Status: {selectedDetail.workStatus}</div>}
                      {selectedDetail.linkedPromptId && (
                        <button
                          className="mt-1 rounded border border-white/10 px-2 py-1 text-[11px] hover:border-white/20"
                          onClick={() => void selectTimelineItem(`prompt:${selectedDetail.linkedPromptId}`)}
                        >
                          Open linked prompt
                        </button>
                      )}
                    </div>
                  )}

                  {selectedDetail.promotedBullets.length > 0 && (
                    <div className="rounded border border-white/10 bg-panel-950 p-2 text-xs">
                      <div className="mb-1 font-semibold text-panel-100/85">Promoted Bullets</div>
                      {selectedDetail.promotedBullets.map((bullet) => (
                        <div key={bullet.id}>[{bullet.type}] {bullet.text}</div>
                      ))}
                    </div>
                  )}

                  {selectedDetail.linkedIntents.length > 0 && (
                    <div className="rounded border border-white/10 bg-panel-950 p-2 text-xs">
                      <div className="mb-1 font-semibold text-panel-100/85">Linked Intents</div>
                      {selectedDetail.linkedIntents.map((intent) => (
                        <div key={intent.id}>{intent.text}</div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="text-sm text-panel-100/60">Select a timeline item.</div>
            )}
          </aside>
        </div>
      </div>

      <CaptureOutputModal
        open={showCaptureOutput}
        onClose={() => setShowCaptureOutput(false)}
        prompts={detail.promptEvents}
        defaultPromptId={outputDefaultPromptId}
        defaultAnchor={outputDefaultAnchor}
        onSaved={() => {
          setOffset(0);
          void loadTimeline(true);
        }}
      />

      <SummarizeModal
        open={showSummarize}
        onClose={() => setShowSummarize(false)}
        selection={summarySelection}
        summaryLabel={selectionLabel}
        onSaved={() => {
          setOffset(0);
          void loadTimeline(true);
        }}
      />

      <WorkItemComposer
        open={showWorkComposer}
        onClose={() => setShowWorkComposer(false)}
        initialAnchor={workComposerAnchor}
        initialSource={workComposerSource}
        anchorOptions={knownAnchors}
        onSave={async (input) => {
          await createWorkItem(input);
          setOffset(0);
          await loadTimeline(true);
        }}
      />
    </>
  );
}
