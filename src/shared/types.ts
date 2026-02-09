export type BulletType = 'constraint' | 'do_not' | 'open_question';
export type IntentStatus = 'open' | 'done';
export type WorkItemStatus = 'open' | 'doing' | 'done' | 'dropped';
export type TimelineItemType = 'prompt' | 'summary' | 'output' | 'work';
export type TimelineKindFilter = 'all' | 'prompts' | 'summaries' | 'outputs' | 'work';
export type SummaryPreset =
  | 'current_state'
  | 'decisions_constraints'
  | 'unresolved_questions'
  | 'change_log'
  | 'next_actions';

export interface PackSettings {
  redactionEnabled: boolean;
  ignoreEnabled: boolean;
  writeMode: 'append_only_ndjson';
  contextFilePath: string;
  contextFileAutogenerate: boolean;
}

export interface Pack {
  id: string;
  name: string;
  rootPath: string;
  sidecarStorePath: string;
  goal: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  settings: PackSettings;
}

export interface PackFact {
  id: string;
  kind: string;
  key: string;
  value: string;
  source: string;
}

export interface PackBullet {
  id: string;
  type: BulletType;
  text: string;
  createdAt: string;
  source: string;
}

export interface PinnedFile {
  id: string;
  path: string;
  label: string;
}

export interface Intent {
  id: string;
  text: string;
  anchor: string | null;
  status: IntentStatus;
  createdAt: string;
  updatedAt: string;
  doneNote: string | null;
}

export interface PromptEvent {
  id: string;
  title: string;
  content: string;
  anchor: string | null;
  threadId: string | null;
  truncated?: boolean;
  linkedIntentIds: string[];
  linkedOutputIds: string[];
  promotedBulletIds: string[];
  redactions: string[];
  createdAt: string;
  author: string;
}

export interface OutputSource {
  tool: 'Codex' | 'ChatGPT' | 'Claude' | 'Other' | 'clipboard';
  model: string;
  mode: 'review' | 'plan' | 'refactor' | 'analysis' | 'other' | 'hotkey';
}

export interface AgentOutput {
  id: string;
  linkedPromptId: string | null;
  title: string;
  source: OutputSource;
  anchor: string | null;
  content: string;
  redactions: string[];
  truncated: boolean;
  createdAt: string;
  author: string;
}

export interface SummaryEvent {
  id: string;
  preset: SummaryPreset;
  selection: SummarySelection;
  createdFrom: string[];
  content: string;
  redactions: string[];
  createdAt: string;
  author: string;
}

export interface WorkStatusHistoryEntry {
  ts: string;
  from: WorkItemStatus | null;
  to: WorkItemStatus;
  note: string | null;
}

export interface WorkItem {
  id: string;
  text: string;
  anchor: string | null;
  status: WorkItemStatus;
  createdAt: string;
  updatedAt: string;
  author: string;
  sourcePromptId: string | null;
  sourceOutputId: string | null;
  history: WorkStatusHistoryEntry[];
}

export interface DriftWarning {
  type: 'missing_root' | 'missing_readme' | 'missing_file' | 'store_error';
  message: string;
}

export interface PromptCandidate {
  id: string;
  type: BulletType;
  text: string;
}

export interface ScanResult {
  facts: PackFact[];
  warnings: DriftWarning[];
}

export interface StoreStatus {
  exists: boolean;
  writable: boolean;
  lastLoaded: string | null;
  errors: string[];
}

export interface StoreHealth {
  ok: boolean;
  missingFiles: string[];
  malformedNdjson: Array<{ file: string; malformedLines: number }>;
  warnings: string[];
}

export interface PackDetail {
  pack: Pack;
  facts: PackFact[];
  bullets: PackBullet[];
  pinnedFiles: PinnedFile[];
  intents: Intent[];
  promptEvents: PromptEvent[];
  outputs: AgentOutput[];
  summaryEvents: SummaryEvent[];
  workItems: WorkItem[];
  warnings: DriftWarning[];
  readmePreview: string;
  storeStatus: StoreStatus;
}

export interface BriefOptions {
  packId: string;
  anchorFilter?: string;
}

export interface OpenRepoResult {
  mode: 'existing' | 'create';
  suggestedStorePath: string;
  detectedStores: string[];
  openedPackId?: string;
}

export interface CreatePackInput {
  name: string;
  rootPath: string;
  goal: string;
  storePath: string;
}

export interface UpdatePackInput {
  id: string;
  name: string;
  goal: string;
  notes: string;
  settings?: Partial<PackSettings>;
}

export interface CreateIntentInput {
  packId: string;
  text: string;
  anchor?: string;
}

export interface CompleteIntentInput {
  packId: string;
  intentId: string;
  doneNote?: string;
}

export interface CapturePromptInput {
  packId: string;
  title?: string;
  content: string;
  anchor?: string;
  threadId?: string;
  linkedIntentIds?: string[];
}

export interface CapturePromptResult {
  promptEvent: PromptEvent;
  redactions: string[];
  storageEventId?: string;
}

export interface CaptureOutputInput {
  linkedPromptId?: string;
  title?: string;
  source: OutputSource;
  anchor?: string;
  content: string;
}

export interface CaptureOutputResult {
  output: AgentOutput;
  storageEventId?: string;
}

export interface ClipboardCaptureResult {
  packId: string;
  capturedType: 'prompt' | 'output';
  timelineItemId: string;
  storageEventId: string;
  redactions: string[];
  truncated: boolean;
  confidence: number;
  previewLine: string;
  charCount: number;
}

export interface PromoteCandidatesInput {
  packId: string;
  promptEventId: string;
  items: Array<{ type: BulletType; text: string }>;
}

export interface CreatePinnedFileInput {
  packId: string;
  path: string;
  label: string;
}

export interface IgnorePreviewResult {
  ignored: boolean;
  reason: string | null;
}

export interface TimelineOutcomeChips {
  constraints: number;
  doNots: number;
  openQuestions: number;
  linkedIntents: number;
  outputs: number;
}

export interface TimelineItem {
  id: string;
  itemType: TimelineItemType;
  ts: string;
  title: string;
  anchor: string | null;
  threadId: string | null;
  redactionCount: number;
  outcomes: TimelineOutcomeChips;
  preview: string;
  sourceLabel?: string;
  truncated?: boolean;
}

export interface TimelineListFilters {
  search?: string;
  kind?: TimelineKindFilter;
  anchor?: string;
  threadId?: string;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
  offset?: number;
}

export interface TimelineListResult {
  items: TimelineItem[];
  hasMore: boolean;
}

export interface TimelineItemDetail {
  id: string;
  itemType: TimelineItemType;
  ts: string;
  title: string;
  content: string;
  anchor: string | null;
  threadId: string | null;
  author: string;
  redactions: string[];
  linkedPromptId: string | null;
  linkedPromptTitle: string | null;
  workId: string | null;
  workStatus: WorkItemStatus | null;
  source: OutputSource | null;
  truncated: boolean;
  linkedIntents: Intent[];
  linkedOutputs: AgentOutput[];
  linkedWorkItems: WorkItem[];
  promotedBullets: PackBullet[];
  metadata: Record<string, string | number | boolean | null>;
}

export interface ThreadSummary {
  id: string;
  label: string;
  count: number;
  lastTs: string;
}

export interface SummarySelection {
  mode: 'last_n' | 'date_range' | 'anchor_last_n' | 'manual';
  ids: string[];
  dateRange?: { from?: string; to?: string };
  anchor?: string;
  threadId?: string;
  count?: number;
  search?: string;
}

export interface SummaryToggles {
  includePackFacts: boolean;
  includeOpenIntents: boolean;
  includePromotedBullets: boolean;
  includeOnlyAnchoredIntents: boolean;
  includeFullPromptText: boolean;
  includeAgentOutputs: boolean;
  includeOnlyOutputsLinkedToSelectedPrompts: boolean;
}

export interface SummaryLimits {
  maxPromptCharsPerEntry: number;
  maxOutputCharsPerEntry: number;
}

export interface GenerateSummaryInput {
  preset: SummaryPreset;
  selection: SummarySelection;
  toggles: SummaryToggles;
  limits: SummaryLimits;
}

export interface SaveSummaryInput {
  preset: SummaryPreset;
  selection: SummarySelection;
  content: string;
  createdFromIds: string[];
}

export interface QuickBriefOptions {
  recentPromptsLimit?: number;
  recentOutputsLimit?: number;
  maxCharsPerEntry?: number;
}

export interface SnapshotStatus {
  lastActivityTs: string | null;
  promptsLast7Days: number;
  outputsLast7Days: number;
  summariesLast7Days: number;
  redactionsLast7Days: number;
  openIntentsCount: number;
  openQuestionsCount: number;
}

export interface SnapshotIntentGroup {
  anchor: string;
  intents: Intent[];
}

export interface SnapshotRecentPrompt {
  id: string;
  title: string;
  ts: string;
  anchor: string | null;
}

export interface SnapshotRecentOutput {
  id: string;
  title: string;
  ts: string;
  source: OutputSource;
  linkedPromptId: string | null;
  linkedPromptTitle: string | null;
}

export interface SnapshotRecentSummary {
  id: string;
  preset: SummaryPreset;
  ts: string;
}

export interface SnapshotFactGroup {
  kind: string;
  facts: PackFact[];
}

export interface SnapshotDto {
  generatedAt: string;
  pack: {
    id: string;
    name: string;
    goal: string;
    rootPath: string;
    storePath: string;
  };
  status: SnapshotStatus;
  guardrails: {
    constraints: PackBullet[];
    doNots: PackBullet[];
  };
  openWork: {
    intentGroups: SnapshotIntentGroup[];
    openQuestions: PackBullet[];
    workItemGroups: Array<{ anchor: string; items: WorkItem[] }>;
  };
  recent: {
    prompts: SnapshotRecentPrompt[];
    outputs: SnapshotRecentOutput[];
    summaries: SnapshotRecentSummary[];
  };
  keyFacts: {
    groups: SnapshotFactGroup[];
    pinnedFiles: PinnedFile[];
  };
}

export interface SidecarApi {
  selectFolder: () => Promise<string | null>;
  packs: {
    getAll: () => Promise<Pack[]>;
    setActive: (packId: string | null) => Promise<void>;
    openRepo: (rootPath: string) => Promise<OpenRepoResult>;
    openExistingStore: (storePath: string) => Promise<Pack>;
    create: (input: CreatePackInput) => Promise<Pack>;
    getDetail: (packId: string) => Promise<PackDetail>;
    update: (input: UpdatePackInput) => Promise<void>;
    rescan: (packId: string) => Promise<ScanResult>;
    changeStorePath: (packId: string, newStorePath: string) => Promise<{ oldStorePath: string; newStorePath: string }>;
    rebuildCache: (packId: string) => Promise<PackDetail>;
  };
  store: {
    getStatus: (packId: string) => Promise<StoreStatus>;
    getHealth: (packId: string) => Promise<StoreHealth>;
    openFolder: (packId: string) => Promise<void>;
  };
  intents: {
    create: (input: CreateIntentInput) => Promise<Intent>;
    markDone: (input: CompleteIntentInput) => Promise<void>;
  };
  prompts: {
    capture: (input: CapturePromptInput) => Promise<CapturePromptResult>;
    extractCandidates: (content: string) => Promise<PromptCandidate[]>;
    promoteCandidates: (input: PromoteCandidatesInput) => Promise<PackBullet[]>;
  };
  outputs: {
    capture: (packId: string, input: CaptureOutputInput) => Promise<CaptureOutputResult>;
    list: (packId: string, filters?: { linkedPromptId?: string; anchor?: string; limit?: number }) => Promise<AgentOutput[]>;
    get: (packId: string, outputId: string) => Promise<AgentOutput | null>;
  };
  work: {
    create: (
      packId: string,
      payload: {
        text: string;
        anchor?: string;
        source?: { promptId?: string; outputId?: string };
      }
    ) => Promise<WorkItem>;
    list: (packId: string) => Promise<WorkItem[]>;
    changeStatus: (
      packId: string,
      input: { workId: string; to: WorkItemStatus; note?: string }
    ) => Promise<WorkItem | null>;
    attachLinks: (
      packId: string,
      input: { workId: string; promptId?: string | null; outputId?: string | null }
    ) => Promise<WorkItem | null>;
  };
  pinnedFiles: {
    add: (input: CreatePinnedFileInput) => Promise<PinnedFile>;
  };
  brief: {
    generate: (options: BriefOptions) => Promise<string>;
  };
  timeline: {
    list: (packId: string, filters: TimelineListFilters) => Promise<TimelineListResult>;
    getItem: (packId: string, itemId: string) => Promise<TimelineItemDetail | null>;
    removeItem: (packId: string, itemId: string) => Promise<void>;
  };
  threads: {
    list: (packId: string) => Promise<ThreadSummary[]>;
  };
  summaries: {
    generate: (packId: string, input: GenerateSummaryInput) => Promise<string>;
    save: (packId: string, input: SaveSummaryInput) => Promise<string>;
  };
  quickBrief: {
    copy: (packId: string) => Promise<boolean>;
    preview: (packId: string, options?: QuickBriefOptions) => Promise<string>;
  };
  snapshot: {
    get: (packId: string) => Promise<SnapshotDto>;
    markdown: (packId: string) => Promise<string>;
    saveMarkdown: (packId: string, path?: string) => Promise<string | null>;
  };
  ignore: {
    preview: (packId: string, candidatePath: string) => Promise<IgnorePreviewResult>;
  };
  clipboard: {
    copyText: (text: string) => Promise<void>;
    capture: () => Promise<ClipboardCaptureResult | { error: string }>;
    undoLastCapture: (
      packId: string,
      targetEventId: string
    ) => Promise<{ ok: boolean; removedTimelineItemId?: string | null }>;
    reclassifyCapture: (
      packId: string,
      targetEventId: string,
      newType: 'prompt' | 'output'
    ) => Promise<ClipboardCaptureResult>;
    setTypingState: (isTyping: boolean) => Promise<void>;
  };
  events: {
    onClipboardCaptured: (cb: (event: ClipboardCaptureResult | { error: string }) => void) => () => void;
  };
  export: {
    saveBriefMarkdown: (markdown: string, suggestedName: string) => Promise<string | null>;
  };
  contextFile: {
    getSettings: (packId: string) => Promise<{ path: string; autogenerate: boolean }>;
    choosePath: (packId: string) => Promise<string | null>;
    setSettings: (
      packId: string,
      input: { path?: string; autogenerate?: boolean }
    ) => Promise<{ path: string; autogenerate: boolean }>;
    write: (packId: string) => Promise<{ success: boolean; path: string; bytes: number }>;
    open: (packId: string) => Promise<void>;
  };
}
