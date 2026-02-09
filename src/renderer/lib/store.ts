import { create } from 'zustand';
import type {
  AgentOutput,
  CaptureOutputInput,
  CreatePackInput,
  GenerateSummaryInput,
  Intent,
  OpenRepoResult,
  Pack,
  PackDetail,
  PromptCandidate,
  PromoteCandidatesInput,
  SaveSummaryInput,
  SnapshotDto,
  StoreHealth,
  StoreStatus,
  ThreadSummary,
  TimelineItemDetail,
  TimelineListFilters,
  TimelineListResult,
  UpdatePackInput,
  WorkItem,
  WorkItemStatus
} from '../../shared/types';

interface Toast {
  id: number;
  tone: 'info' | 'error';
  message: string;
}

interface SidecarState {
  packs: Pack[];
  selectedPackId: string | null;
  detail: PackDetail | null;
  briefText: string;
  loading: boolean;
  toasts: Toast[];
  lastPromptRedactions: string[];
  pendingTimelineItemId: string | null;
  summarizeRequestTick: number;
  openCaptureRequestTick: number;
  selectedWorkItemId: string | null;
  refreshPacks: () => Promise<void>;
  selectPack: (packId: string) => Promise<void>;
  openRepo: (rootPath: string) => Promise<OpenRepoResult>;
  openExistingStore: (storePath: string) => Promise<void>;
  createPack: (input: CreatePackInput) => Promise<void>;
  updatePack: (input: UpdatePackInput) => Promise<void>;
  rescan: () => Promise<void>;
  rebuildCache: () => Promise<void>;
  changeStorePath: (newStorePath: string) => Promise<{ oldStorePath: string; newStorePath: string } | null>;
  getStoreStatus: () => Promise<StoreStatus | null>;
  getStoreHealth: () => Promise<StoreHealth | null>;
  openStoreFolder: () => Promise<void>;
  addIntent: (text: string, anchor?: string) => Promise<void>;
  completeIntent: (intent: Intent, doneNote?: string) => Promise<void>;
  capturePrompt: (
    title: string,
    content: string,
    anchor?: string,
    linkedIntentIds?: string[],
    threadId?: string
  ) => Promise<string | null>;
  captureOutput: (input: CaptureOutputInput) => Promise<string | null>;
  listOutputs: (filters?: { linkedPromptId?: string; anchor?: string; limit?: number }) => Promise<AgentOutput[]>;
  getOutput: (outputId: string) => Promise<AgentOutput | null>;
  createWorkItem: (input: { text: string; anchor?: string; source?: { promptId?: string; outputId?: string } }) => Promise<WorkItem | null>;
  listWorkItems: () => Promise<WorkItem[]>;
  changeWorkStatus: (workId: string, to: WorkItemStatus, note?: string) => Promise<WorkItem | null>;
  attachWorkItemLinks: (workId: string, links: { promptId?: string | null; outputId?: string | null }) => Promise<WorkItem | null>;
  extractCandidates: (content: string) => Promise<PromptCandidate[]>;
  promoteCandidates: (input: Omit<PromoteCandidatesInput, 'packId'>) => Promise<void>;
  addPinnedFile: (candidatePath: string, label: string) => Promise<void>;
  previewIgnore: (candidatePath: string) => Promise<{ ignored: boolean; reason: string | null } | null>;
  listTimeline: (filters: TimelineListFilters) => Promise<TimelineListResult | null>;
  getTimelineItem: (itemId: string) => Promise<TimelineItemDetail | null>;
  removeTimelineItem: (itemId: string) => Promise<void>;
  listThreads: () => Promise<ThreadSummary[]>;
  generateSummary: (input: GenerateSummaryInput) => Promise<string>;
  saveSummary: (input: SaveSummaryInput) => Promise<string | null>;
  generateBrief: (anchorFilter?: string) => Promise<void>;
  copyBrief: () => Promise<void>;
  exportBrief: () => Promise<void>;
  copyQuickBrief: () => Promise<boolean>;
  previewQuickBrief: () => Promise<string>;
  getSnapshot: () => Promise<SnapshotDto | null>;
  getSnapshotMarkdown: () => Promise<string>;
  saveSnapshotMarkdown: (path?: string) => Promise<string | null>;
  getContextFileSettings: () => Promise<{ path: string; autogenerate: boolean } | null>;
  chooseContextFilePath: () => Promise<string | null>;
  setContextFileSettings: (input: { path?: string; autogenerate?: boolean }) => Promise<void>;
  writeContextFile: () => Promise<{ success: boolean; path: string; bytes: number } | null>;
  openContextFile: () => Promise<void>;
  focusTimelineItem: (itemId: string) => void;
  clearTimelineFocus: () => void;
  requestSummarize: () => void;
  requestOpenCapture: () => void;
  setSelectedWorkItemId: (workId: string | null) => void;
  copyText: (text: string, successMessage?: string) => Promise<void>;
  exportMarkdown: (markdown: string, suggestedName: string) => Promise<string | null>;
  pushToast: (message: string, tone?: 'info' | 'error') => void;
  dismissToast: (id: number) => void;
}

let toastCounter = 1;

export const useSidecarStore = create<SidecarState>((set, get) => ({
  packs: [],
  selectedPackId: null,
  detail: null,
  briefText: '',
  loading: false,
  toasts: [],
  lastPromptRedactions: [],
  pendingTimelineItemId: null,
  summarizeRequestTick: 0,
  openCaptureRequestTick: 0,
  selectedWorkItemId: null,

  pushToast: (message, tone = 'info') => {
    const id = toastCounter;
    toastCounter += 1;
    set((state) => ({ toasts: [...state.toasts, { id, tone, message }] }));
    setTimeout(() => get().dismissToast(id), 3000);
  },

  dismissToast: (id) => set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),

  refreshPacks: async () => {
    const packs = await window.sidecar.packs.getAll();
    set({ packs });
    if (!get().selectedPackId && packs[0]) {
      await get().selectPack(packs[0].id);
    }
  },

  selectPack: async (packId) => {
    set({ selectedPackId: packId, loading: true, selectedWorkItemId: null });
    try {
      await window.sidecar.packs.setActive(packId);
      const detail = await window.sidecar.packs.getDetail(packId);
      set({ detail, loading: false });
    } catch (error) {
      set({ loading: false });
      get().pushToast((error as Error).message || 'Failed to load pack', 'error');
    }
  },

  openExistingStore: async (storePath) => {
    const pack = await window.sidecar.packs.openExistingStore(storePath);
    await get().refreshPacks();
    await get().selectPack(pack.id);
    get().pushToast('Opened selected sidecar store.');
  },

  openRepo: async (rootPath) => {
    const result = await window.sidecar.packs.openRepo(rootPath);
    if (result.openedPackId) {
      await get().refreshPacks();
      await get().selectPack(result.openedPackId);
      get().pushToast('Opened existing sidecar pack.');
    }
    return result;
  },

  createPack: async (input) => {
    set({ loading: true });
    try {
      const pack = await window.sidecar.packs.create(input);
      await get().refreshPacks();
      await get().selectPack(pack.id);
      get().pushToast('Pack created.');
    } catch (error) {
      get().pushToast((error as Error).message || 'Failed to create pack.', 'error');
    } finally {
      set({ loading: false });
    }
  },

  updatePack: async (input) => {
    await window.sidecar.packs.update(input);
    await get().refreshPacks();
    if (get().selectedPackId) await get().selectPack(get().selectedPackId as string);
    get().pushToast('Pack settings updated.');
  },

  rescan: async () => {
    const packId = get().selectedPackId;
    if (!packId) return;
    await window.sidecar.packs.rescan(packId);
    await get().selectPack(packId);
    get().pushToast('Pack rescanned.');
  },

  rebuildCache: async () => {
    const packId = get().selectedPackId;
    if (!packId) return;
    const detail = await window.sidecar.packs.rebuildCache(packId);
    set({ detail });
    get().pushToast('Cache rebuilt from sidecar store.');
  },

  changeStorePath: async (newStorePath) => {
    const packId = get().selectedPackId;
    if (!packId) return null;
    const result = await window.sidecar.packs.changeStorePath(packId, newStorePath);
    await get().refreshPacks();
    await get().selectPack(packId);
    get().pushToast('Store path changed. Old store kept for manual cleanup.');
    return result;
  },

  getStoreStatus: async () => {
    const packId = get().selectedPackId;
    if (!packId) return null;
    return window.sidecar.store.getStatus(packId);
  },

  getStoreHealth: async () => {
    const packId = get().selectedPackId;
    if (!packId) return null;
    return window.sidecar.store.getHealth(packId);
  },

  openStoreFolder: async () => {
    const packId = get().selectedPackId;
    if (!packId) return;
    await window.sidecar.store.openFolder(packId);
  },

  addIntent: async (text, anchor) => {
    const packId = get().selectedPackId;
    if (!packId) return;
    await window.sidecar.intents.create({ packId, text, anchor });
    await get().selectPack(packId);
    get().pushToast('Intent added.');
  },

  completeIntent: async (intent, doneNote) => {
    const packId = get().selectedPackId;
    if (!packId) return;
    await window.sidecar.intents.markDone({ packId, intentId: intent.id, doneNote });
    await get().selectPack(packId);
    get().pushToast('Intent marked done.');
  },

  capturePrompt: async (title, content, anchor, linkedIntentIds, threadId) => {
    const packId = get().selectedPackId;
    if (!packId) return null;
    const result = await window.sidecar.prompts.capture({
      packId,
      title,
      content,
      anchor,
      linkedIntentIds,
      threadId
    });
    set({ lastPromptRedactions: result.redactions });
    await get().selectPack(packId);
    get().pushToast('Prompt captured.');
    return result.promptEvent.id;
  },

  captureOutput: async (input) => {
    const packId = get().selectedPackId;
    if (!packId) return null;
    const result = await window.sidecar.outputs.capture(packId, input);
    await get().selectPack(packId);
    get().pushToast('Agent output captured.');
    return result.output.id;
  },

  listOutputs: async (filters) => {
    const packId = get().selectedPackId;
    if (!packId) return [];
    return window.sidecar.outputs.list(packId, filters);
  },

  getOutput: async (outputId) => {
    const packId = get().selectedPackId;
    if (!packId) return null;
    return window.sidecar.outputs.get(packId, outputId);
  },

  createWorkItem: async (input) => {
    const packId = get().selectedPackId;
    if (!packId) return null;
    const result = await window.sidecar.work.create(packId, input);
    await get().selectPack(packId);
    get().pushToast('Work item added.');
    return result;
  },

  listWorkItems: async () => {
    const packId = get().selectedPackId;
    if (!packId) return [];
    return window.sidecar.work.list(packId);
  },

  changeWorkStatus: async (workId, to, note) => {
    const packId = get().selectedPackId;
    if (!packId) return null;
    const result = await window.sidecar.work.changeStatus(packId, { workId, to, note });
    await get().selectPack(packId);
    if (result) get().pushToast(`Work marked ${to}.`);
    return result;
  },

  attachWorkItemLinks: async (workId, links) => {
    const packId = get().selectedPackId;
    if (!packId) return null;
    try {
      const result = await window.sidecar.work.attachLinks(packId, { workId, ...links });
      await get().selectPack(packId);
      if (result) get().pushToast('Work links updated.');
      return result;
    } catch (error) {
      get().pushToast((error as Error).message || 'Failed to update work links.', 'error');
      return null;
    }
  },

  extractCandidates: async (content) => window.sidecar.prompts.extractCandidates(content),

  promoteCandidates: async (input) => {
    const packId = get().selectedPackId;
    if (!packId) return;
    await window.sidecar.prompts.promoteCandidates({ ...input, packId });
    await get().selectPack(packId);
    get().pushToast('Candidates promoted.');
  },

  addPinnedFile: async (candidatePath, label) => {
    const packId = get().selectedPackId;
    if (!packId) return;
    await window.sidecar.pinnedFiles.add({ packId, path: candidatePath, label });
    await get().selectPack(packId);
    get().pushToast('Pinned file added.');
  },

  previewIgnore: async (candidatePath) => {
    const packId = get().selectedPackId;
    if (!packId) return null;
    return window.sidecar.ignore.preview(packId, candidatePath);
  },

  listTimeline: async (filters) => {
    const packId = get().selectedPackId;
    if (!packId) return null;
    return window.sidecar.timeline.list(packId, filters);
  },

  getTimelineItem: async (itemId) => {
    const packId = get().selectedPackId;
    if (!packId) return null;
    return window.sidecar.timeline.getItem(packId, itemId);
  },

  removeTimelineItem: async (itemId) => {
    const packId = get().selectedPackId;
    if (!packId) return;
    await window.sidecar.timeline.removeItem(packId, itemId);
    await get().selectPack(packId);
    get().pushToast('Timeline item deleted.');
  },

  listThreads: async () => {
    const packId = get().selectedPackId;
    if (!packId) return [];
    return window.sidecar.threads.list(packId);
  },

  generateSummary: async (input) => {
    const packId = get().selectedPackId;
    if (!packId) return '';
    return window.sidecar.summaries.generate(packId, input);
  },

  saveSummary: async (input) => {
    const packId = get().selectedPackId;
    if (!packId) return null;
    const id = await window.sidecar.summaries.save(packId, input);
    await get().selectPack(packId);
    get().pushToast('Summary saved to timeline.');
    return id;
  },

  generateBrief: async (anchorFilter) => {
    const packId = get().selectedPackId;
    if (!packId) return;
    const briefText = await window.sidecar.brief.generate({ packId, anchorFilter });
    set({ briefText });
  },

  copyBrief: async () => {
    const briefText = get().briefText;
    if (!briefText) return;
    await window.sidecar.clipboard.copyText(briefText);
    get().pushToast('Brief copied to clipboard.');
  },

  exportBrief: async () => {
    const detail = get().detail;
    const briefText = get().briefText;
    if (!detail || !briefText) return;
    const filePath = await window.sidecar.export.saveBriefMarkdown(
      briefText,
      `${detail.pack.name.replace(/\s+/g, '-').toLowerCase()}-brief`
    );
    if (filePath) get().pushToast(`Saved: ${filePath}`);
  },

  copyQuickBrief: async () => {
    const packId = get().detail?.pack.id ?? get().selectedPackId;
    if (!packId) return false;
    const ok = await window.sidecar.quickBrief.copy(packId);
    if (ok) get().pushToast('AI context copied');
    return ok;
  },

  previewQuickBrief: async () => {
    const packId = get().detail?.pack.id ?? get().selectedPackId;
    if (!packId) return '';
    return window.sidecar.quickBrief.preview(packId);
  },

  getSnapshot: async () => {
    const packId = get().selectedPackId;
    if (!packId) return null;
    return window.sidecar.snapshot.get(packId);
  },

  getSnapshotMarkdown: async () => {
    const packId = get().selectedPackId;
    if (!packId) return '';
    return window.sidecar.snapshot.markdown(packId);
  },

  saveSnapshotMarkdown: async (path) => {
    const packId = get().selectedPackId;
    if (!packId) return null;
    const filePath = await window.sidecar.snapshot.saveMarkdown(packId, path);
    if (filePath) get().pushToast(`Saved: ${filePath}`);
    return filePath;
  },

  getContextFileSettings: async () => {
    const packId = get().selectedPackId;
    if (!packId) return null;
    return window.sidecar.contextFile.getSettings(packId);
  },

  chooseContextFilePath: async () => {
    const packId = get().selectedPackId;
    if (!packId) return null;
    return window.sidecar.contextFile.choosePath(packId);
  },

  setContextFileSettings: async (input) => {
    const packId = get().selectedPackId;
    if (!packId) return;
    await window.sidecar.contextFile.setSettings(packId, input);
    await get().selectPack(packId);
    get().pushToast('Context file settings updated.');
  },

  writeContextFile: async () => {
    const packId = get().selectedPackId;
    if (!packId) return null;
    try {
      const result = await window.sidecar.contextFile.write(packId);
      await get().selectPack(packId);
      get().pushToast(`Updated ${result.path}`);
      return result;
    } catch (error) {
      get().pushToast((error as Error).message || 'Failed to update sidecar.md', 'error');
      return null;
    }
  },

  openContextFile: async () => {
    const packId = get().selectedPackId;
    if (!packId) return;
    await window.sidecar.contextFile.open(packId);
  },

  focusTimelineItem: (itemId) => set({ pendingTimelineItemId: itemId }),

  clearTimelineFocus: () => set({ pendingTimelineItemId: null }),

  requestSummarize: () => set((state) => ({ summarizeRequestTick: state.summarizeRequestTick + 1 })),

  requestOpenCapture: () => set((state) => ({ openCaptureRequestTick: state.openCaptureRequestTick + 1 })),

  setSelectedWorkItemId: (workId) => set({ selectedWorkItemId: workId }),

  copyText: async (text, successMessage = 'Copied to clipboard.') => {
    await window.sidecar.clipboard.copyText(text);
    get().pushToast(successMessage);
  },

  exportMarkdown: async (markdown, suggestedName) => {
    const filePath = await window.sidecar.export.saveBriefMarkdown(markdown, suggestedName);
    if (filePath) get().pushToast(`Saved: ${filePath}`);
    return filePath;
  }
}));
