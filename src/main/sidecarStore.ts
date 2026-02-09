import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { app, shell } from 'electron';
import type {
  AgentOutput,
  ClipboardCaptureResult,
  CaptureOutputInput,
  CaptureOutputResult,
  CapturePromptInput,
  CapturePromptResult,
  CreateIntentInput,
  CreatePackInput,
  CreatePinnedFileInput,
  DriftWarning,
  GenerateSummaryInput,
  IgnorePreviewResult,
  Intent,
  OpenRepoResult,
  Pack,
  PackBullet,
  PackDetail,
  PackFact,
  PinnedFile,
  PromptEvent,
  PromoteCandidatesInput,
  SaveSummaryInput,
  ScanResult,
  StoreStatus,
  StoreHealth,
  SummaryEvent,
  ThreadSummary,
  WorkItem,
  WorkItemStatus,
  TimelineItem,
  TimelineItemDetail,
  TimelineListFilters,
  TimelineListResult,
  UpdatePackInput
} from '../shared/types';
import { buildSummaryMarkdown } from './summaryBuilder';
import { generateBriefFromDetail } from './brief';
import { buildContextMarkdown, writeContextFileAtomic } from './contextFile';
import { appendNdjsonEvent, ensureFile, inspectNdjsonFile, readNdjsonEvents, type SidecarEvent } from './ndjson';
import { processOutputContent } from './outputUtils';
import { extractPromptCandidates } from './promptCandidates';
import { buildQuickBrief } from './quickBrief';
import { redactText } from './redaction';
import { scanRepo } from './scanner';
import { readIgnoreRules, shouldIgnorePath } from './sidecarIgnore';
import { buildSnapshot, snapshotToMarkdown } from './snapshotBuilder';
import { countPromptOutputs, groupOutputsByPrompt } from './timelineHelpers';
import { workItemToTimelineItem } from './workTimeline';
import { replayWorkItems, sanitizeWorkCreatePayload } from './workDomain';
import { DebouncedByKey } from './debouncedByKey';
import { classifyClipboardText } from './clipboardCapture';

interface RegistryEntry {
  id: string;
  rootPath: string;
  storePath: string;
  lastLoaded: string | null;
}

interface RegistryFile {
  version: 1;
  entries: RegistryEntry[];
}

interface PackJson {
  schema_version: 1;
  pack_id: string;
  name: string;
  root_path: string;
  sidecar_store_path: string;
  created_at: string;
  updated_at: string;
  goal: string;
  do_dont: { dos: string[]; donts: string[] };
  notes: string;
  detected_files: { readme: string | null; agents: string | null };
  settings: {
    redaction_enabled: boolean;
    ignore_enabled: boolean;
    write_mode: 'append_only_ndjson';
    context_file_path: string;
    context_file_autogenerate: boolean;
  };
}

interface StoreState {
  meta: PackJson;
  prompts: PromptEvent[];
  outputs: AgentOutput[];
  summaries: SummaryEvent[];
  workItems: WorkItem[];
  undoneCaptureEventIds: Set<string>;
  bullets: PackBullet[];
  intents: Intent[];
  facts: PackFact[];
  pinnedFiles: PinnedFile[];
}

const STORE_FILES = {
  pack: 'pack.json',
  bullets: 'bullets.ndjson',
  prompts: 'prompts.ndjson',
  outputs: 'outputs.ndjson',
  captures: 'captures.ndjson',
  work: 'work.ndjson',
  summaries: 'summaries.ndjson',
  intents: 'intents.ndjson',
  pinnedFiles: 'pinned_files.json',
  scanFacts: 'scan_facts.json',
  ignore: '.sidecarignore'
} as const;

const DEFAULT_IGNORE = `# Sidecar ignore patterns\nnode_modules/\nvendor/\n*.pem\n.env\nsecrets/**\n**/dist/**\n`;

function nowIso() {
  return new Date().toISOString();
}

function isDirWritable(dirPath: string): boolean {
  try {
    fs.mkdirSync(dirPath, { recursive: true });
    fs.accessSync(dirPath, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function defaultContextFilePath(rootPath: string, storePath: string): string {
  return isDirWritable(rootPath) ? path.join(rootPath, 'sidecar.md') : path.join(storePath, 'sidecar.md');
}

function writeJsonAtomic(filePath: string, data: unknown) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

function getAuthor(rootPath: string): string {
  const user = os.userInfo().username || process.env.USER || 'unknown';
  try {
    const name = execSync('git config user.name', { cwd: rootPath, stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
    if (name) return name;
  } catch {
    // no-op
  }
  return user;
}

function relativeToRoot(rootPath: string, targetPath: string): string {
  if (!targetPath) return '';
  const normalized = targetPath.replace(/\\/g, '/');
  if (!path.isAbsolute(normalized)) return normalized.replace(/^\.\//, '');
  return path.relative(rootPath, normalized).replace(/\\/g, '/');
}

function inferTitle(title: string | undefined, content: string): string {
  if (title?.trim()) return title.trim();
  const line = content
    .split(/\r?\n/)
    .map((item) => item.trim())
    .find(Boolean);
  return (line ?? 'Prompt Capture').slice(0, 120);
}

function toPack(meta: PackJson): Pack {
  return {
    id: meta.pack_id,
    name: meta.name,
    rootPath: meta.root_path,
    sidecarStorePath: meta.sidecar_store_path,
    goal: meta.goal,
    notes: meta.notes,
    createdAt: meta.created_at,
    updatedAt: meta.updated_at,
    settings: {
      redactionEnabled: meta.settings.redaction_enabled,
      ignoreEnabled: meta.settings.ignore_enabled,
      writeMode: meta.settings.write_mode,
      contextFilePath: meta.settings.context_file_path,
      contextFileAutogenerate: meta.settings.context_file_autogenerate
    }
  };
}

function ensureStoreFiles(storePath: string) {
  fs.mkdirSync(storePath, { recursive: true });
  ensureFile(path.join(storePath, STORE_FILES.bullets));
  ensureFile(path.join(storePath, STORE_FILES.prompts));
  ensureFile(path.join(storePath, STORE_FILES.outputs));
  ensureFile(path.join(storePath, STORE_FILES.captures));
  ensureFile(path.join(storePath, STORE_FILES.work));
  ensureFile(path.join(storePath, STORE_FILES.summaries));
  ensureFile(path.join(storePath, STORE_FILES.intents));
  if (!fs.existsSync(path.join(storePath, STORE_FILES.pinnedFiles))) {
    writeJsonAtomic(path.join(storePath, STORE_FILES.pinnedFiles), []);
  }
  if (!fs.existsSync(path.join(storePath, STORE_FILES.scanFacts))) {
    writeJsonAtomic(path.join(storePath, STORE_FILES.scanFacts), []);
  }
  if (!fs.existsSync(path.join(storePath, STORE_FILES.ignore))) {
    fs.writeFileSync(path.join(storePath, STORE_FILES.ignore), DEFAULT_IGNORE, 'utf8');
  }
}

function replayIntents(events: SidecarEvent[]): Intent[] {
  const intents = new Map<string, Intent>();
  for (const event of events) {
    if (event.type === 'intent.created') {
      const payload = event.data as any;
      intents.set(payload.intent_id, {
        id: payload.intent_id,
        text: payload.text,
        anchor: payload.anchor ?? null,
        status: 'open',
        createdAt: event.ts,
        updatedAt: event.ts,
        doneNote: null
      });
      continue;
    }
    if (event.type === 'intent.done') {
      const payload = event.data as any;
      const current = intents.get(payload.intent_id);
      if (!current) continue;
      intents.set(payload.intent_id, {
        ...current,
        status: 'done',
        doneNote: payload.done_note ?? null,
        updatedAt: event.ts
      });
    }
  }
  return [...intents.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function replayBullets(events: SidecarEvent[]): PackBullet[] {
  const bullets: PackBullet[] = [];
  for (const event of events) {
    if (event.type !== 'bullet.added') continue;
    const payload = event.data as any;
    bullets.push({
      id: payload.bullet_id,
      type: payload.bullet_type,
      text: payload.text,
      createdAt: event.ts,
      source: payload.source ?? 'manual'
    });
  }
  bullets.sort((a, b) => (a.createdAt === b.createdAt ? a.id.localeCompare(b.id) : b.createdAt.localeCompare(a.createdAt)));
  return bullets;
}

function replayUndoneCaptureEventIds(events: SidecarEvent[]): Set<string> {
  const out = new Set<string>();
  for (const event of events) {
    if (event.type !== 'capture.undone') continue;
    const payload = event.data as any;
    if (payload.target_event_id) out.add(payload.target_event_id);
  }
  return out;
}

function replayPrompts(events: SidecarEvent[], undoneCaptureEventIds: Set<string>): PromptEvent[] {
  const prompts = new Map<string, PromptEvent>();
  const deleted = new Set<string>();
  for (const event of events) {
    if (event.type === 'prompt.captured') {
      if (undoneCaptureEventIds.has(event.id)) continue;
      const payload = event.data as any;
      if (deleted.has(payload.prompt_id)) continue;
      prompts.set(payload.prompt_id, {
        id: payload.prompt_id,
        title: payload.title || 'Prompt',
        content: payload.content,
        anchor: payload.anchor ?? null,
        threadId: payload.thread_id ?? null,
        truncated: Boolean(payload.truncated),
        linkedIntentIds: payload.linked_intents ?? [],
        linkedOutputIds: payload.linked_outputs ?? [],
        promotedBulletIds: payload.promoted_bullets ?? [],
        redactions: payload.redactions ?? [],
        createdAt: event.ts,
        author: event.author
      });
    }

    if (event.type === 'prompt.promoted') {
      const payload = event.data as any;
      if (deleted.has(payload.prompt_id)) continue;
      const current = prompts.get(payload.prompt_id);
      if (!current) continue;
      current.promotedBulletIds = [...new Set([...current.promotedBulletIds, ...(payload.bullet_ids ?? [])])];
      prompts.set(payload.prompt_id, current);
    }

    if (event.type === 'prompt.output_linked') {
      const payload = event.data as any;
      if (deleted.has(payload.prompt_id)) continue;
      const current = prompts.get(payload.prompt_id);
      if (!current) continue;
      current.linkedOutputIds = [...new Set([...current.linkedOutputIds, payload.output_id])];
      prompts.set(payload.prompt_id, current);
    }

    if (event.type === 'prompt.deleted') {
      const payload = event.data as any;
      deleted.add(payload.prompt_id);
      prompts.delete(payload.prompt_id);
    }
  }

  return [...prompts.values()].sort((a, b) =>
    a.createdAt === b.createdAt ? a.id.localeCompare(b.id) : b.createdAt.localeCompare(a.createdAt)
  );
}

function replayOutputs(events: SidecarEvent[], undoneCaptureEventIds: Set<string>): AgentOutput[] {
  const outputs = new Map<string, AgentOutput>();
  const deleted = new Set<string>();
  for (const event of events) {
    if (event.type === 'output.captured') {
      if (undoneCaptureEventIds.has(event.id)) continue;
      const payload = event.data as any;
      if (deleted.has(payload.output_id)) continue;
      outputs.set(payload.output_id, {
        id: payload.output_id,
        linkedPromptId: payload.linked_prompt_id ?? null,
        title: payload.title ?? 'Agent Output',
        source: payload.source,
        anchor: payload.anchor ?? null,
        content: payload.content,
        redactions: payload.redactions ?? [],
        truncated: Boolean(payload.truncated),
        createdAt: event.ts,
        author: event.author
      });
    }
    if (event.type === 'output.deleted') {
      const payload = event.data as any;
      deleted.add(payload.output_id);
      outputs.delete(payload.output_id);
    }
  }
  const list = [...outputs.values()];
  list.sort((a, b) => (a.createdAt === b.createdAt ? a.id.localeCompare(b.id) : b.createdAt.localeCompare(a.createdAt)));
  return list;
}

function replaySummaries(events: SidecarEvent[]): SummaryEvent[] {
  const summaries = new Map<string, SummaryEvent>();
  const deleted = new Set<string>();
  for (const event of events) {
    if (event.type === 'summary.created') {
      const payload = event.data as any;
      if (deleted.has(payload.summary_id)) continue;
      summaries.set(payload.summary_id, {
        id: payload.summary_id,
        preset: payload.preset,
        selection: payload.selection,
        createdFrom: payload.created_from ?? [],
        content: payload.content,
        redactions: payload.redactions ?? [],
        createdAt: event.ts,
        author: event.author
      });
    }
    if (event.type === 'summary.deleted') {
      const payload = event.data as any;
      deleted.add(payload.summary_id);
      summaries.delete(payload.summary_id);
    }
  }
  const list = [...summaries.values()];
  list.sort((a, b) => (a.createdAt === b.createdAt ? a.id.localeCompare(b.id) : b.createdAt.localeCompare(a.createdAt)));
  return list;
}

export class SidecarStoreService {
  private registryPath: string;
  private activePackId: string | null = null;
  private typingInSidecarInput = false;
  private contextWriter = new DebouncedByKey(3000, (packId) => {
    try {
      this.writeContextFile(packId);
    } catch {
      // no-op; manual generation can surface errors to the user
    }
  });

  constructor() {
    const userData = app.getPath('userData');
    fs.mkdirSync(userData, { recursive: true });
    this.registryPath = path.join(userData, 'packs-registry.json');
    if (!fs.existsSync(this.registryPath)) {
      writeJsonAtomic(this.registryPath, { version: 1, entries: [] } satisfies RegistryFile);
    }
  }

  private readRegistry(): RegistryFile {
    return readJsonFile<RegistryFile>(this.registryPath, { version: 1, entries: [] });
  }

  private saveRegistry(registry: RegistryFile) {
    writeJsonAtomic(this.registryPath, registry);
  }

  private upsertRegistryEntry(entry: RegistryEntry) {
    const registry = this.readRegistry();
    const idx = registry.entries.findIndex((candidate) => candidate.id === entry.id);
    if (idx === -1) registry.entries.push(entry);
    else registry.entries[idx] = entry;
    this.saveRegistry(registry);
  }

  private getEntry(packId: string): RegistryEntry {
    const registry = this.readRegistry();
    const entry = registry.entries.find((candidate) => candidate.id === packId);
    if (!entry) throw new Error('Pack not found in registry.');
    return entry;
  }

  private readPackJson(storePath: string): PackJson {
    const filePath = path.join(storePath, STORE_FILES.pack);
    if (!fs.existsSync(filePath)) {
      throw new Error(`pack.json not found at ${filePath}`);
    }
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as PackJson;
    if (!parsed.settings.context_file_path) {
      parsed.settings.context_file_path = defaultContextFilePath(parsed.root_path, parsed.sidecar_store_path);
    }
    if (typeof parsed.settings.context_file_autogenerate !== 'boolean') {
      parsed.settings.context_file_autogenerate = false;
    }
    return parsed;
  }

  private writePackJson(meta: PackJson) {
    const filePath = path.join(meta.sidecar_store_path, STORE_FILES.pack);
    writeJsonAtomic(filePath, meta);
  }

  private contextFilePathForMeta(meta: PackJson): string {
    return meta.settings.context_file_path || defaultContextFilePath(meta.root_path, meta.sidecar_store_path);
  }

  private resolveCaptureTarget(
    storePath: string,
    targetEventId: string
  ): {
    kind: 'prompt' | 'output';
    title: string;
    content: string;
    anchor: string | null;
    redactions: string[];
    truncated: boolean;
    timelineItemId: string;
  } | null {
    const promptEvents = readNdjsonEvents(path.join(storePath, STORE_FILES.prompts));
    for (const event of promptEvents) {
      if (event.id !== targetEventId || event.type !== 'prompt.captured') continue;
      const payload = event.data as any;
      return {
        kind: 'prompt',
        title: payload.title ?? 'Clipboard Capture',
        content: payload.content ?? '',
        anchor: payload.anchor ?? null,
        redactions: payload.redactions ?? [],
        truncated: Boolean(payload.truncated),
        timelineItemId: `prompt:${payload.prompt_id}`
      };
    }

    const outputEvents = readNdjsonEvents(path.join(storePath, STORE_FILES.outputs));
    for (const event of outputEvents) {
      if (event.id !== targetEventId || event.type !== 'output.captured') continue;
      const payload = event.data as any;
      return {
        kind: 'output',
        title: payload.title ?? 'Clipboard Capture',
        content: payload.content ?? '',
        anchor: payload.anchor ?? null,
        redactions: payload.redactions ?? [],
        truncated: Boolean(payload.truncated),
        timelineItemId: `output:${payload.output_id}`
      };
    }

    return null;
  }

  private scheduleContextFileWrite(packId: string) {
    const entry = this.getEntry(packId);
    const meta = this.readPackJson(entry.storePath);
    if (!meta.settings.context_file_autogenerate) return;
    this.contextWriter.schedule(packId);
  }

  setActivePack(packId: string | null) {
    this.activePackId = packId;
  }

  setTypingInSidecarInput(isTyping: boolean) {
    this.typingInSidecarInput = isTyping;
  }

  isTypingInSidecarInput() {
    return this.typingInSidecarInput;
  }

  private runScan(meta: PackJson): ScanResult & { readmePreview: string } {
    const rules = readIgnoreRules(meta.sidecar_store_path);
    const scan = scanRepo(meta.root_path, rules, meta.settings.ignore_enabled);
    writeJsonAtomic(path.join(meta.sidecar_store_path, STORE_FILES.scanFacts), scan.facts);
    return scan;
  }

  private computeStoreStatus(storePath: string, lastLoaded: string | null): StoreStatus {
    const exists = fs.existsSync(storePath);
    const errors: string[] = [];
    let writable = false;

    if (!exists) {
      errors.push('Store directory is missing.');
    } else {
      try {
        fs.accessSync(storePath, fs.constants.W_OK);
        writable = true;
      } catch {
        errors.push('Store is not writable.');
      }
    }

    return { exists, writable, lastLoaded, errors };
  }

  private loadState(storePath: string): StoreState {
    const meta = this.readPackJson(storePath);
    ensureStoreFiles(storePath);

    const promptEventsRaw = readNdjsonEvents(path.join(storePath, STORE_FILES.prompts));
    const outputEventsRaw = readNdjsonEvents(path.join(storePath, STORE_FILES.outputs));
    const captureEventsRaw = readNdjsonEvents(path.join(storePath, STORE_FILES.captures));
    const workEventsRaw = readNdjsonEvents(path.join(storePath, STORE_FILES.work));
    const summaryEventsRaw = readNdjsonEvents(path.join(storePath, STORE_FILES.summaries));
    const bulletEventsRaw = readNdjsonEvents(path.join(storePath, STORE_FILES.bullets));
    const intentEventsRaw = readNdjsonEvents(path.join(storePath, STORE_FILES.intents));

    const undoneCaptureEventIds = replayUndoneCaptureEventIds(captureEventsRaw);
    const prompts = replayPrompts(promptEventsRaw, undoneCaptureEventIds);
    const outputs = replayOutputs(outputEventsRaw, undoneCaptureEventIds);
    const workItems = replayWorkItems(workEventsRaw);
    const summaries = replaySummaries(summaryEventsRaw);
    const bullets = replayBullets(bulletEventsRaw);
    const intents = replayIntents(intentEventsRaw);
    const facts = readJsonFile<PackFact[]>(path.join(storePath, STORE_FILES.scanFacts), []);
    const pinnedFiles = readJsonFile<PinnedFile[]>(path.join(storePath, STORE_FILES.pinnedFiles), []);

    return { meta, prompts, outputs, summaries, workItems, bullets, intents, facts, pinnedFiles, undoneCaptureEventIds };
  }

  private loadFromStore(storePath: string, lastLoaded: string | null): PackDetail {
    const state = this.loadState(storePath);
    const warnings: DriftWarning[] = [];
    if (!fs.existsSync(state.meta.root_path)) {
      warnings.push({ type: 'missing_root', message: 'Pack root path is missing.' });
    }

    const readme = state.meta.detected_files.readme;
    if (readme && !fs.existsSync(path.join(state.meta.root_path, readme))) {
      warnings.push({ type: 'missing_readme', message: `${readme} is missing.` });
    }

    for (const pinned of state.pinnedFiles) {
      if (!fs.existsSync(path.join(state.meta.root_path, pinned.path))) {
        warnings.push({ type: 'missing_file', message: `Pinned file missing: ${pinned.path}` });
      }
    }

    return {
      pack: toPack(state.meta),
      facts: state.facts,
      bullets: state.bullets,
      pinnedFiles: state.pinnedFiles,
      intents: state.intents,
      promptEvents: state.prompts,
      outputs: state.outputs,
      summaryEvents: state.summaries,
      workItems: state.workItems,
      warnings,
      readmePreview: state.facts.find((fact) => fact.key === 'README_summary')?.value ?? '',
      storeStatus: this.computeStoreStatus(storePath, lastLoaded)
    };
  }

  getPacks(): Pack[] {
    const registry = this.readRegistry();
    const packs: Pack[] = [];
    for (const entry of registry.entries) {
      try {
        packs.push(toPack(this.readPackJson(entry.storePath)));
      } catch {
        // no-op
      }
    }
    packs.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return packs;
  }

  openRepo(rootPath: string): OpenRepoResult {
    const suggestedStorePath = path.join(rootPath, '.sidecar');
    const detectedStores: string[] = [];

    if (fs.existsSync(path.join(suggestedStorePath, STORE_FILES.pack))) {
      detectedStores.push(suggestedStorePath);
    }

    if (fs.existsSync(rootPath)) {
      const children = fs.readdirSync(rootPath, { withFileTypes: true });
      for (const child of children) {
        if (!child.isDirectory() || !child.name.startsWith('.sidecar')) continue;
        const candidate = path.join(rootPath, child.name);
        if (candidate === suggestedStorePath) continue;
        if (fs.existsSync(path.join(candidate, STORE_FILES.pack))) detectedStores.push(candidate);
      }
    }

    const unique = [...new Set(detectedStores)];
    if (unique.length === 1) {
      const meta = this.readPackJson(unique[0]);
      this.upsertRegistryEntry({ id: meta.pack_id, rootPath: meta.root_path, storePath: meta.sidecar_store_path, lastLoaded: nowIso() });
      return { mode: 'existing', suggestedStorePath, detectedStores: unique, openedPackId: meta.pack_id };
    }
    if (unique.length > 1) {
      return { mode: 'existing', suggestedStorePath, detectedStores: unique };
    }

    return { mode: 'create', suggestedStorePath, detectedStores: [] };
  }

  openExistingStore(storePath: string): Pack {
    const meta = this.readPackJson(storePath);
    this.upsertRegistryEntry({ id: meta.pack_id, rootPath: meta.root_path, storePath: meta.sidecar_store_path, lastLoaded: nowIso() });
    return toPack(meta);
  }

  createPack(input: CreatePackInput): Pack {
    const createdAt = nowIso();
    const packId = `pack_${randomUUID()}`;
    const rootPath = path.resolve(input.rootPath);
    const storePath = path.resolve(input.storePath);

    ensureStoreFiles(storePath);

    const readmeFile = ['README.md', 'readme.md'].find((name) => fs.existsSync(path.join(rootPath, name))) ?? null;
    const agentsFile = ['agents.md', 'AGENTS.md'].find((name) => fs.existsSync(path.join(rootPath, name))) ?? null;
    const goalRedacted = redactText(input.goal).redactedText;

    const meta: PackJson = {
      schema_version: 1,
      pack_id: packId,
      name: input.name,
      root_path: rootPath,
      sidecar_store_path: storePath,
      created_at: createdAt,
      updated_at: createdAt,
      goal: goalRedacted,
      do_dont: { dos: [], donts: [] },
      notes: '',
      detected_files: { readme: readmeFile, agents: agentsFile },
      settings: {
        redaction_enabled: true,
        ignore_enabled: true,
        write_mode: 'append_only_ndjson',
        context_file_path: defaultContextFilePath(rootPath, storePath),
        context_file_autogenerate: false
      }
    };

    this.writePackJson(meta);
    this.runScan(meta);
    this.upsertRegistryEntry({ id: packId, rootPath, storePath, lastLoaded: nowIso() });
    return toPack(meta);
  }

  getPackDetail(packId: string): PackDetail {
    const entry = this.getEntry(packId);
    const detail = this.loadFromStore(entry.storePath, entry.lastLoaded);
    this.upsertRegistryEntry({ ...entry, lastLoaded: nowIso() });
    return detail;
  }

  rebuildCache(packId: string): PackDetail {
    return this.getPackDetail(packId);
  }

  updatePack(input: UpdatePackInput): void {
    const entry = this.getEntry(input.id);
    const meta = this.readPackJson(entry.storePath);

    const settings = {
      ...meta.settings,
      ...(input.settings
        ? {
            redaction_enabled: input.settings.redactionEnabled ?? meta.settings.redaction_enabled,
            ignore_enabled: input.settings.ignoreEnabled ?? meta.settings.ignore_enabled,
            write_mode: input.settings.writeMode ?? meta.settings.write_mode,
            context_file_path: input.settings.contextFilePath ?? meta.settings.context_file_path,
            context_file_autogenerate:
              input.settings.contextFileAutogenerate ?? meta.settings.context_file_autogenerate
          }
        : {})
    };

    const next: PackJson = {
      ...meta,
      name: input.name,
      goal: settings.redaction_enabled ? redactText(input.goal).redactedText : input.goal,
      notes: settings.redaction_enabled ? redactText(input.notes).redactedText : input.notes,
      settings,
      updated_at: nowIso()
    };

    this.writePackJson(next);
  }

  rescanPack(packId: string): ScanResult {
    const entry = this.getEntry(packId);
    const meta = this.readPackJson(entry.storePath);
    const scan = this.runScan(meta);
    return { facts: scan.facts, warnings: scan.warnings };
  }

  changeStorePath(packId: string, newStorePath: string): { oldStorePath: string; newStorePath: string } {
    const entry = this.getEntry(packId);
    const oldStorePath = entry.storePath;
    const nextStorePath = path.resolve(newStorePath);

    if (oldStorePath === nextStorePath) return { oldStorePath, newStorePath: nextStorePath };

    fs.mkdirSync(nextStorePath, { recursive: true });
    fs.cpSync(oldStorePath, nextStorePath, { recursive: true, force: true });

    const meta = this.readPackJson(nextStorePath);
    const priorContextPath = meta.settings.context_file_path;
    meta.sidecar_store_path = nextStorePath;
    if (priorContextPath && path.resolve(priorContextPath).startsWith(path.resolve(oldStorePath))) {
      const relative = path.relative(path.resolve(oldStorePath), path.resolve(priorContextPath));
      meta.settings.context_file_path = path.join(nextStorePath, relative);
    }
    meta.updated_at = nowIso();
    this.writePackJson(meta);

    this.upsertRegistryEntry({ ...entry, storePath: nextStorePath, lastLoaded: nowIso() });
    return { oldStorePath, newStorePath: nextStorePath };
  }

  getStoreStatus(packId: string): StoreStatus {
    const entry = this.getEntry(packId);
    return this.computeStoreStatus(entry.storePath, entry.lastLoaded);
  }

  getStoreHealth(packId: string): StoreHealth {
    const entry = this.getEntry(packId);
    const missingFiles: string[] = [];
    const malformedNdjson: Array<{ file: string; malformedLines: number }> = [];
    const warnings: string[] = [];

    const required = [
      STORE_FILES.pack,
      STORE_FILES.prompts,
      STORE_FILES.outputs,
      STORE_FILES.bullets,
      STORE_FILES.intents,
      STORE_FILES.work,
      STORE_FILES.summaries
    ];

    for (const name of required) {
      const filePath = path.join(entry.storePath, name);
      if (!fs.existsSync(filePath)) {
        missingFiles.push(name);
        continue;
      }
      if (name.endsWith('.ndjson')) {
        const inspection = inspectNdjsonFile(filePath);
        if (inspection.malformedLines > 0) {
          malformedNdjson.push({ file: name, malformedLines: inspection.malformedLines });
        }
      } else if (name.endsWith('.json')) {
        try {
          JSON.parse(fs.readFileSync(filePath, 'utf8'));
        } catch {
          warnings.push(`${name} is not valid JSON.`);
        }
      }
    }

    if (missingFiles.length > 0) warnings.push('Some required sidecar files are missing.');
    if (malformedNdjson.length > 0) warnings.push('One or more NDJSON files contain malformed lines.');

    return {
      ok: missingFiles.length === 0 && malformedNdjson.length === 0 && warnings.length === 0,
      missingFiles,
      malformedNdjson,
      warnings
    };
  }

  openStoreFolder(packId: string) {
    const entry = this.getEntry(packId);
    shell.openPath(entry.storePath);
  }

  createIntent(input: CreateIntentInput): Intent {
    const entry = this.getEntry(input.packId);
    const meta = this.readPackJson(entry.storePath);
    const ts = nowIso();
    const intentId = `i_${randomUUID()}`;
    const author = getAuthor(meta.root_path);
    const redacted = meta.settings.redaction_enabled ? redactText(input.text) : { redactedText: input.text, redactions: [] };

    appendNdjsonEvent(path.join(entry.storePath, STORE_FILES.intents), {
      id: `e_${randomUUID()}`,
      ts,
      author,
      type: 'intent.created',
      data: {
        intent_id: intentId,
        text: redacted.redactedText,
        anchor: input.anchor ?? null
      }
    });

    meta.updated_at = ts;
    this.writePackJson(meta);
    this.scheduleContextFileWrite(input.packId);

    return {
      id: intentId,
      text: redacted.redactedText,
      anchor: input.anchor ?? null,
      status: 'open',
      createdAt: ts,
      updatedAt: ts,
      doneNote: null
    };
  }

  markIntentDone(input: { packId: string; intentId: string; doneNote?: string }) {
    const entry = this.getEntry(input.packId);
    const meta = this.readPackJson(entry.storePath);
    const ts = nowIso();
    const author = getAuthor(meta.root_path);
    const doneNote = meta.settings.redaction_enabled ? redactText(input.doneNote ?? '').redactedText : input.doneNote ?? '';

    appendNdjsonEvent(path.join(entry.storePath, STORE_FILES.intents), {
      id: `e_${randomUUID()}`,
      ts,
      author,
      type: 'intent.done',
      data: {
        intent_id: input.intentId,
        done_note: doneNote || null,
        status: 'done'
      }
    });

    meta.updated_at = ts;
    this.writePackJson(meta);
    this.scheduleContextFileWrite(input.packId);
  }

  capturePrompt(input: CapturePromptInput): CapturePromptResult {
    const entry = this.getEntry(input.packId);
    const meta = this.readPackJson(entry.storePath);
    const ts = nowIso();
    const author = getAuthor(meta.root_path);

    const titleRaw = inferTitle(input.title, input.content);
    const titleProcessed = processOutputContent(titleRaw, meta.settings.redaction_enabled, 8 * 1024);
    const contentProcessed = processOutputContent(input.content, meta.settings.redaction_enabled);
    const promptId = `pr_${randomUUID()}`;
    const storageEventId = `p_${randomUUID()}`;

    const redactions = [...new Set([...contentProcessed.redactions, ...titleProcessed.redactions])].sort();

    appendNdjsonEvent(path.join(entry.storePath, STORE_FILES.prompts), {
      id: storageEventId,
      ts,
      author,
      type: 'prompt.captured',
      data: {
        prompt_id: promptId,
        title: titleProcessed.content.trim() || 'Prompt Capture',
        content: contentProcessed.content,
        anchor: input.anchor ?? null,
        thread_id: input.threadId ?? null,
        redactions,
        truncated: contentProcessed.truncated,
        linked_intents: input.linkedIntentIds ?? [],
        linked_outputs: [],
        promoted_bullets: []
      }
    });

    meta.updated_at = ts;
    this.writePackJson(meta);
    this.scheduleContextFileWrite(input.packId);

    return {
      promptEvent: {
        id: promptId,
        title: titleProcessed.content.trim() || 'Prompt Capture',
        content: contentProcessed.content,
        anchor: input.anchor ?? null,
        threadId: input.threadId ?? null,
        truncated: contentProcessed.truncated,
        linkedIntentIds: input.linkedIntentIds ?? [],
        linkedOutputIds: [],
        promotedBulletIds: [],
        redactions,
        createdAt: ts,
        author
      },
      redactions,
      storageEventId
    };
  }

  promoteCandidates(input: PromoteCandidatesInput): PackBullet[] {
    const entry = this.getEntry(input.packId);
    const meta = this.readPackJson(entry.storePath);
    const ts = nowIso();
    const author = getAuthor(meta.root_path);

    const bulletIds: string[] = [];
    const output: PackBullet[] = [];

    for (const item of input.items) {
      const text = meta.settings.redaction_enabled ? redactText(item.text).redactedText : item.text;
      const bulletId = `bu_${randomUUID()}`;
      bulletIds.push(bulletId);

      appendNdjsonEvent(path.join(entry.storePath, STORE_FILES.bullets), {
        id: `b_${randomUUID()}`,
        ts,
        author,
        type: 'bullet.added',
        data: {
          bullet_id: bulletId,
          bullet_type: item.type,
          text,
          source: `prompt:${input.promptEventId}`
        }
      });

      output.push({ id: bulletId, type: item.type, text, createdAt: ts, source: `prompt:${input.promptEventId}` });
    }

    appendNdjsonEvent(path.join(entry.storePath, STORE_FILES.prompts), {
      id: `pp_${randomUUID()}`,
      ts,
      author,
      type: 'prompt.promoted',
      data: {
        prompt_id: input.promptEventId,
        bullet_ids: bulletIds
      }
    });

    meta.updated_at = ts;
    this.writePackJson(meta);
    this.scheduleContextFileWrite(input.packId);
    return output;
  }

  captureOutput(packId: string, input: CaptureOutputInput): CaptureOutputResult {
    const entry = this.getEntry(packId);
    const meta = this.readPackJson(entry.storePath);
    const ts = nowIso();
    const author = getAuthor(meta.root_path);
    const outputId = `out_${randomUUID()}`;
    const storageEventId = `e_out_${randomUUID()}`;

    const titleRaw = inferTitle(input.title, input.content);
    const titleProcessed = processOutputContent(titleRaw, meta.settings.redaction_enabled, 8 * 1024);
    const contentProcessed = processOutputContent(input.content, meta.settings.redaction_enabled);
    const redactions = [...new Set([...titleProcessed.redactions, ...contentProcessed.redactions])].sort();

    const output: AgentOutput = {
      id: outputId,
      linkedPromptId: input.linkedPromptId ?? null,
      title: titleProcessed.content.trim() || 'Agent Output',
      source: input.source,
      anchor: input.anchor ?? null,
      content: contentProcessed.content,
      redactions,
      truncated: contentProcessed.truncated,
      createdAt: ts,
      author
    };

    appendNdjsonEvent(path.join(entry.storePath, STORE_FILES.outputs), {
      id: storageEventId,
      ts,
      author,
      type: 'output.captured',
      data: {
        output_id: output.id,
        linked_prompt_id: output.linkedPromptId,
        title: output.title,
        source: output.source,
        anchor: output.anchor,
        content: output.content,
        redactions: output.redactions,
        truncated: output.truncated
      }
    });

    if (output.linkedPromptId) {
      appendNdjsonEvent(path.join(entry.storePath, STORE_FILES.prompts), {
        id: `e_ol_${randomUUID()}`,
        ts,
        author,
        type: 'prompt.output_linked',
        data: {
          prompt_id: output.linkedPromptId,
          output_id: output.id
        }
      });
    }

    meta.updated_at = ts;
    this.writePackJson(meta);
    this.scheduleContextFileWrite(packId);
    return { output, storageEventId };
  }

  listOutputs(packId: string, filters?: { linkedPromptId?: string; anchor?: string; limit?: number }): AgentOutput[] {
    const entry = this.getEntry(packId);
    const state = this.loadState(entry.storePath);
    let outputs = state.outputs;
    if (filters?.linkedPromptId) outputs = outputs.filter((item) => item.linkedPromptId === filters.linkedPromptId);
    if (filters?.anchor) outputs = outputs.filter((item) => item.anchor === filters.anchor);
    if (filters?.limit) outputs = outputs.slice(0, Math.max(1, filters.limit));
    return outputs;
  }

  getOutput(packId: string, outputId: string): AgentOutput | null {
    const entry = this.getEntry(packId);
    const state = this.loadState(entry.storePath);
    return state.outputs.find((item) => item.id === outputId) ?? null;
  }

  createWorkItem(
    packId: string,
    payload: { text: string; anchor?: string; source?: { promptId?: string; outputId?: string } }
  ): WorkItem {
    const entry = this.getEntry(packId);
    const state = this.loadState(entry.storePath);
    const ts = nowIso();
    const author = getAuthor(state.meta.root_path);
    const workId = `w_${randomUUID()}`;
    const sanitized = sanitizeWorkCreatePayload(
      { text: payload.text, anchor: payload.anchor ?? null },
      state.meta.settings.redaction_enabled,
      redactText
    );
    const text = sanitized.text;
    const anchor = sanitized.anchor;

    appendNdjsonEvent(path.join(entry.storePath, STORE_FILES.work), {
      id: `we_${randomUUID()}`,
      ts,
      author,
      type: 'work.created',
      data: {
        work_id: workId,
        text,
        anchor,
        source: {
          prompt_id: payload.source?.promptId ?? null,
          output_id: payload.source?.outputId ?? null
        }
      }
    });

    state.meta.updated_at = ts;
    this.writePackJson(state.meta);
    this.scheduleContextFileWrite(packId);

    return {
      id: workId,
      text,
      anchor,
      status: 'open',
      createdAt: ts,
      updatedAt: ts,
      author,
      sourcePromptId: payload.source?.promptId ?? null,
      sourceOutputId: payload.source?.outputId ?? null,
      history: [{ ts, from: null, to: 'open', note: null }]
    };
  }

  listWorkItems(packId: string): WorkItem[] {
    const entry = this.getEntry(packId);
    const state = this.loadState(entry.storePath);
    return state.workItems;
  }

  changeWorkStatus(
    packId: string,
    input: { workId: string; to: WorkItemStatus; note?: string }
  ): WorkItem | null {
    const entry = this.getEntry(packId);
    const state = this.loadState(entry.storePath);
    const item = state.workItems.find((candidate) => candidate.id === input.workId);
    if (!item) return null;

    const ts = nowIso();
    const author = getAuthor(state.meta.root_path);
    const note = input.note
      ? state.meta.settings.redaction_enabled
        ? redactText(input.note).redactedText
        : input.note
      : null;

    appendNdjsonEvent(path.join(entry.storePath, STORE_FILES.work), {
      id: `we_${randomUUID()}`,
      ts,
      author,
      type: input.to === 'dropped' ? 'work.dropped' : 'work.status_changed',
      data: {
        work_id: input.workId,
        from: item.status,
        to: input.to,
        note
      }
    });

    state.meta.updated_at = ts;
    this.writePackJson(state.meta);
    this.scheduleContextFileWrite(packId);

    return {
      ...item,
      status: input.to,
      updatedAt: ts,
      history: [...item.history, { ts, from: item.status, to: input.to, note }]
    };
  }

  attachWorkItemLinks(
    packId: string,
    input: { workId: string; promptId?: string | null; outputId?: string | null }
  ): WorkItem | null {
    const entry = this.getEntry(packId);
    const state = this.loadState(entry.storePath);
    const item = state.workItems.find((candidate) => candidate.id === input.workId);
    if (!item) return null;

    if (typeof input.promptId === 'string' && !state.prompts.some((prompt) => prompt.id === input.promptId)) {
      throw new Error('Prompt link target not found.');
    }
    if (typeof input.outputId === 'string' && !state.outputs.some((output) => output.id === input.outputId)) {
      throw new Error('Output link target not found.');
    }

    const ts = nowIso();
    const author = getAuthor(state.meta.root_path);
    appendNdjsonEvent(path.join(entry.storePath, STORE_FILES.work), {
      id: `we_${randomUUID()}`,
      ts,
      author,
      type: 'work.linked',
      data: {
        work_id: input.workId,
        prompt_id: input.promptId ?? item.sourcePromptId ?? null,
        output_id: input.outputId ?? item.sourceOutputId ?? null
      }
    });

    state.meta.updated_at = ts;
    this.writePackJson(state.meta);
    this.scheduleContextFileWrite(packId);

    return {
      ...item,
      sourcePromptId: input.promptId ?? item.sourcePromptId ?? null,
      sourceOutputId: input.outputId ?? item.sourceOutputId ?? null,
      updatedAt: ts
    };
  }

  addPinnedFile(input: CreatePinnedFileInput): PinnedFile {
    const entry = this.getEntry(input.packId);
    const meta = this.readPackJson(entry.storePath);
    const rel = relativeToRoot(meta.root_path, input.path);
    const ignoreResult = this.previewIgnore(input.packId, rel);

    if (meta.settings.ignore_enabled && ignoreResult.ignored) {
      throw new Error(`Ignored by .sidecarignore (${ignoreResult.reason})`);
    }

    const current = readJsonFile<PinnedFile[]>(path.join(entry.storePath, STORE_FILES.pinnedFiles), []);
    const pinned: PinnedFile = { id: `pf_${randomUUID()}`, path: rel, label: input.label };
    writeJsonAtomic(path.join(entry.storePath, STORE_FILES.pinnedFiles), [pinned, ...current]);

    meta.updated_at = nowIso();
    this.writePackJson(meta);
    return pinned;
  }

  previewIgnore(packId: string, candidatePath: string): IgnorePreviewResult {
    const entry = this.getEntry(packId);
    const meta = this.readPackJson(entry.storePath);
    if (!meta.settings.ignore_enabled) return { ignored: false, reason: null };

    const rules = readIgnoreRules(entry.storePath);
    const rel = relativeToRoot(meta.root_path, candidatePath);
    const match = shouldIgnorePath(rules, rel);
    return { ignored: match.ignored, reason: match.reason };
  }

  getBrief(packId: string, anchorFilter?: string): string {
    const detail = this.getPackDetail(packId);
    return generateBriefFromDetail(detail, { packId, anchorFilter });
  }

  getQuickBrief(packId: string): string {
    const detail = this.getPackDetail(packId);
    return buildQuickBrief(detail);
  }

  captureClipboardToActivePack(clipboardText: string): ClipboardCaptureResult | { error: string } {
    const packId = this.activePackId;
    if (!packId) return { error: 'No active pack selected' };

    const entry = this.getEntry(packId);
    const status = this.computeStoreStatus(entry.storePath, entry.lastLoaded);
    if (!status.writable) {
      return { error: status.errors[0] ?? 'Sidecar store is not writable' };
    }

    const meta = this.readPackJson(entry.storePath);
    const state = this.loadState(entry.storePath);
    const selectedAnchor = state.prompts[0]?.anchor ?? state.outputs[0]?.anchor ?? null;
    const ts = nowIso();
    const author = getAuthor(meta.root_path);
    const classification = classifyClipboardText(clipboardText);
    const previewLine =
      clipboardText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line.length > 0)
        ?.slice(0, 140) ?? '(empty)';
    const charCount = clipboardText.length;

    if (classification.kind === 'prompt') {
      const titleRaw = inferTitle(undefined, clipboardText);
      const titleProcessed = processOutputContent(titleRaw, meta.settings.redaction_enabled, 8 * 1024);
      const contentProcessed = processOutputContent(clipboardText, meta.settings.redaction_enabled);
      const redactions = [...new Set([...titleProcessed.redactions, ...contentProcessed.redactions])].sort();
      const promptId = `pr_${randomUUID()}`;
      const storageEventId = `p_${randomUUID()}`;

      appendNdjsonEvent(path.join(entry.storePath, STORE_FILES.prompts), {
        id: storageEventId,
        ts,
        author,
        type: 'prompt.captured',
        data: {
          prompt_id: promptId,
          title: titleProcessed.content.trim() || 'Clipboard Capture',
          content: contentProcessed.content,
          anchor: selectedAnchor ?? null,
          thread_id: null,
          redactions,
          truncated: contentProcessed.truncated,
          source: { tool: 'clipboard', mode: 'hotkey' },
          linked_intents: [],
          linked_outputs: [],
          promoted_bullets: []
        }
      });

      meta.updated_at = ts;
      this.writePackJson(meta);
      this.scheduleContextFileWrite(packId);

      return {
        packId,
        capturedType: 'prompt',
        timelineItemId: `prompt:${promptId}`,
        storageEventId,
        redactions,
        truncated: contentProcessed.truncated,
        confidence: classification.confidence,
        previewLine,
        charCount
      };
    }

    const titleRaw = inferTitle(undefined, clipboardText);
    const titleProcessed = processOutputContent(titleRaw, meta.settings.redaction_enabled, 8 * 1024);
    const contentProcessed = processOutputContent(clipboardText, meta.settings.redaction_enabled);
    const redactions = [...new Set([...titleProcessed.redactions, ...contentProcessed.redactions])].sort();
    const outputId = `out_${randomUUID()}`;
    const storageEventId = `e_out_${randomUUID()}`;

    appendNdjsonEvent(path.join(entry.storePath, STORE_FILES.outputs), {
      id: storageEventId,
      ts,
      author,
      type: 'output.captured',
      data: {
        output_id: outputId,
        linked_prompt_id: null,
        title: titleProcessed.content.trim() || 'Clipboard Capture',
        source: { tool: 'clipboard', model: 'n/a', mode: 'hotkey' },
        anchor: selectedAnchor ?? null,
        content: contentProcessed.content,
        redactions,
        truncated: contentProcessed.truncated
      }
    });

    meta.updated_at = ts;
    this.writePackJson(meta);
    this.scheduleContextFileWrite(packId);

    return {
      packId,
      capturedType: 'output',
      timelineItemId: `output:${outputId}`,
      storageEventId,
      redactions,
      truncated: contentProcessed.truncated,
      confidence: classification.confidence,
      previewLine,
      charCount
    };
  }

  undoClipboardCapture(packId: string, targetEventId: string): { ok: boolean; removedTimelineItemId: string | null } {
    const entry = this.getEntry(packId);
    const meta = this.readPackJson(entry.storePath);
    const ts = nowIso();
    const author = getAuthor(meta.root_path);

    const resolved = this.resolveCaptureTarget(entry.storePath, targetEventId);
    appendNdjsonEvent(path.join(entry.storePath, STORE_FILES.captures), {
      id: `cu_${randomUUID()}`,
      ts,
      author,
      type: 'capture.undone',
      data: { target_event_id: targetEventId }
    });

    meta.updated_at = ts;
    this.writePackJson(meta);
    this.scheduleContextFileWrite(packId);
    return { ok: true, removedTimelineItemId: resolved?.timelineItemId ?? null };
  }

  reclassifyClipboardCapture(
    packId: string,
    targetEventId: string,
    newType: 'prompt' | 'output'
  ): ClipboardCaptureResult {
    const entry = this.getEntry(packId);
    const meta = this.readPackJson(entry.storePath);
    const resolved = this.resolveCaptureTarget(entry.storePath, targetEventId);
    if (!resolved) throw new Error('Capture target not found');
    if (resolved.kind === newType) throw new Error('Capture already has that type');

    const ts = nowIso();
    const author = getAuthor(meta.root_path);

    appendNdjsonEvent(path.join(entry.storePath, STORE_FILES.captures), {
      id: `cu_${randomUUID()}`,
      ts,
      author,
      type: 'capture.undone',
      data: { target_event_id: targetEventId }
    });

    if (newType === 'prompt') {
      const promptId = `pr_${randomUUID()}`;
      const storageEventId = `p_${randomUUID()}`;
      appendNdjsonEvent(path.join(entry.storePath, STORE_FILES.prompts), {
        id: storageEventId,
        ts,
        author,
        type: 'prompt.captured',
        data: {
          prompt_id: promptId,
          title: resolved.title,
          content: resolved.content,
          anchor: resolved.anchor,
          thread_id: null,
          redactions: resolved.redactions,
          truncated: resolved.truncated,
          source: { tool: 'clipboard', mode: 'hotkey' },
          linked_intents: [],
          linked_outputs: [],
          promoted_bullets: []
        }
      });
      meta.updated_at = ts;
      this.writePackJson(meta);
      this.scheduleContextFileWrite(packId);
      return {
        packId,
        capturedType: 'prompt',
        timelineItemId: `prompt:${promptId}`,
        storageEventId,
        redactions: resolved.redactions,
        truncated: resolved.truncated,
        confidence: 0.5,
        previewLine:
          resolved.content
            .split(/\r?\n/)
            .map((line) => line.trim())
            .find((line) => line.length > 0)
            ?.slice(0, 140) ?? '(empty)',
        charCount: resolved.content.length
      };
    }

    const outputId = `out_${randomUUID()}`;
    const storageEventId = `e_out_${randomUUID()}`;
    appendNdjsonEvent(path.join(entry.storePath, STORE_FILES.outputs), {
      id: storageEventId,
      ts,
      author,
      type: 'output.captured',
      data: {
        output_id: outputId,
        linked_prompt_id: null,
        title: resolved.title,
        source: { tool: 'clipboard', model: 'n/a', mode: 'hotkey' },
        anchor: resolved.anchor,
        content: resolved.content,
        redactions: resolved.redactions,
        truncated: resolved.truncated
      }
    });
    meta.updated_at = ts;
    this.writePackJson(meta);
    this.scheduleContextFileWrite(packId);
    return {
      packId,
      capturedType: 'output',
      timelineItemId: `output:${outputId}`,
      storageEventId,
      redactions: resolved.redactions,
      truncated: resolved.truncated,
      confidence: 0.5,
      previewLine:
        resolved.content
          .split(/\r?\n/)
          .map((line) => line.trim())
          .find((line) => line.length > 0)
          ?.slice(0, 140) ?? '(empty)',
      charCount: resolved.content.length
    };
  }

  getContextFileSettings(packId: string): { path: string; autogenerate: boolean } {
    const entry = this.getEntry(packId);
    const meta = this.readPackJson(entry.storePath);
    return {
      path: this.contextFilePathForMeta(meta),
      autogenerate: meta.settings.context_file_autogenerate
    };
  }

  setContextFileSettings(packId: string, input: { path?: string; autogenerate?: boolean }): { path: string; autogenerate: boolean } {
    const entry = this.getEntry(packId);
    const meta = this.readPackJson(entry.storePath);
    if (typeof input.path === 'string' && input.path.trim()) {
      meta.settings.context_file_path = path.resolve(input.path.trim());
    }
    if (typeof input.autogenerate === 'boolean') {
      meta.settings.context_file_autogenerate = input.autogenerate;
    }
    meta.updated_at = nowIso();
    this.writePackJson(meta);
    return {
      path: this.contextFilePathForMeta(meta),
      autogenerate: meta.settings.context_file_autogenerate
    };
  }

  writeContextFile(packId: string): { success: boolean; path: string; bytes: number } {
    const entry = this.getEntry(packId);
    const meta = this.readPackJson(entry.storePath);
    const detail = this.getPackDetail(packId);
    const built = buildContextMarkdown(detail, redactText);
    const targetPath = this.contextFilePathForMeta(meta);

    try {
      const written = writeContextFileAtomic(targetPath, built.markdown);
      return { success: true, path: written.path, bytes: written.bytes };
    } catch (error) {
      const fallback = path.join(meta.sidecar_store_path, 'sidecar.md');
      if (path.resolve(targetPath) !== path.resolve(fallback)) {
        const written = writeContextFileAtomic(fallback, built.markdown);
        meta.settings.context_file_path = written.path;
        meta.updated_at = nowIso();
        this.writePackJson(meta);
        return { success: true, path: written.path, bytes: written.bytes };
      }
      throw error;
    }
  }

  openContextFile(packId: string) {
    const entry = this.getEntry(packId);
    const meta = this.readPackJson(entry.storePath);
    const targetPath = this.contextFilePathForMeta(meta);
    if (fs.existsSync(targetPath)) {
      shell.showItemInFolder(targetPath);
      return;
    }
    shell.openPath(path.dirname(targetPath));
  }

  getSnapshot(packId: string) {
    const detail = this.getPackDetail(packId);
    return buildSnapshot(detail);
  }

  getSnapshotMarkdown(packId: string): string {
    return snapshotToMarkdown(this.getSnapshot(packId));
  }

  getPackStorePath(packId: string): string {
    return this.getEntry(packId).storePath;
  }

  timelineList(packId: string, filters: TimelineListFilters): TimelineListResult {
    const entry = this.getEntry(packId);
    const state = this.loadState(entry.storePath);

    const bulletByPrompt = new Map<string, PackBullet[]>();
    for (const bullet of state.bullets) {
      const source = bullet.source;
      if (!source.startsWith('prompt:')) continue;
      const promptId = source.replace('prompt:', '');
      bulletByPrompt.set(promptId, [...(bulletByPrompt.get(promptId) ?? []), bullet]);
    }
    const outputsByPrompt = groupOutputsByPrompt(state.outputs);

    const promptItems: TimelineItem[] = state.prompts.map((prompt) => {
      const bullets = prompt.promotedBulletIds.length
        ? state.bullets.filter((bullet) => prompt.promotedBulletIds.includes(bullet.id))
        : bulletByPrompt.get(prompt.id) ?? [];

      const outcomes = {
        constraints: bullets.filter((bullet) => bullet.type === 'constraint').length,
        doNots: bullets.filter((bullet) => bullet.type === 'do_not').length,
        openQuestions: bullets.filter((bullet) => bullet.type === 'open_question').length,
        linkedIntents: prompt.linkedIntentIds.length,
        outputs: countPromptOutputs(prompt, outputsByPrompt)
      };

      return {
        id: `prompt:${prompt.id}`,
        itemType: 'prompt',
        ts: prompt.createdAt,
        title: prompt.title,
        anchor: prompt.anchor,
        threadId: prompt.threadId,
        redactionCount: prompt.redactions.length,
        outcomes,
        preview: prompt.content.slice(0, 180)
      };
    });

    const outputItems: TimelineItem[] = state.outputs.map((output) => ({
      id: `output:${output.id}`,
      itemType: 'output',
      ts: output.createdAt,
      title: output.title,
      anchor: output.anchor,
      threadId: null,
      redactionCount: output.redactions.length,
      outcomes: { constraints: 0, doNots: 0, openQuestions: 0, linkedIntents: output.linkedPromptId ? 1 : 0, outputs: 0 },
      preview: output.content.slice(0, 180),
      sourceLabel: `${output.source.tool} · ${output.source.mode}`,
      truncated: output.truncated
    }));

    const summaryItems: TimelineItem[] = state.summaries.map((summary) => ({
      id: `summary:${summary.id}`,
      itemType: 'summary',
      ts: summary.createdAt,
      title: `Summary • ${summary.preset.replace(/_/g, ' ')}`,
      anchor: summary.selection.anchor ?? null,
      threadId: summary.selection.threadId ?? null,
      redactionCount: summary.redactions.length,
      outcomes: { constraints: 0, doNots: 0, openQuestions: 0, linkedIntents: summary.createdFrom.length, outputs: 0 },
      preview: summary.content.slice(0, 180)
    }));

    const workItems: TimelineItem[] = state.workItems
      .filter((work) => work.status !== 'dropped')
      .flatMap((work) =>
        work.history
          .map((entry, index) => ({ entry, index }))
          .filter(({ entry }) => entry.to !== 'dropped')
          .map(({ entry, index }) => ({
            ...workItemToTimelineItem(work),
            id: `work:${work.id}#${index}`,
            ts: entry.ts,
            title: work.text,
            preview: `${entry.from ?? 'new'} -> ${entry.to}${entry.note ? ` • ${entry.note}` : ''}`
          }))
      );

    let all = [...promptItems, ...outputItems, ...summaryItems, ...workItems];

    if (filters.search?.trim()) {
      const q = filters.search.toLowerCase();
      const byPromptId = new Map(state.prompts.map((prompt) => [prompt.id, prompt]));
      const byOutputId = new Map(state.outputs.map((output) => [output.id, output]));
      const bySummaryId = new Map(state.summaries.map((summary) => [summary.id, summary]));
      const byWorkId = new Map(state.workItems.map((work) => [work.id, work]));
      all = all.filter((item) => {
        if (item.itemType === 'prompt') {
          const payload = byPromptId.get(item.id.replace('prompt:', ''));
          if (!payload) return false;
          return `${payload.title}\n${payload.content}`.toLowerCase().includes(q);
        }
        if (item.itemType === 'output') {
          const payload = byOutputId.get(item.id.replace('output:', ''));
          if (!payload) return false;
          return `${payload.title}\n${payload.content}`.toLowerCase().includes(q);
        }
        if (item.itemType === 'work') {
          const payload = byWorkId.get(item.id.replace('work:', '').split('#')[0] ?? '');
          if (!payload) return false;
          return `${payload.text}\n${payload.anchor ?? ''}\n${payload.status}`.toLowerCase().includes(q);
        }
        const payload = bySummaryId.get(item.id.replace('summary:', ''));
        if (!payload) return false;
        return payload.content.toLowerCase().includes(q);
      });
    }

    if (filters.anchor && filters.anchor !== 'all') {
      all = all.filter((item) => item.anchor === filters.anchor);
    }

    if (filters.threadId && filters.threadId !== 'all') {
      all = all.filter((item) => item.threadId === filters.threadId);
    }

    if (filters.kind && filters.kind !== 'all') {
      if (filters.kind === 'prompts') all = all.filter((item) => item.itemType === 'prompt');
      if (filters.kind === 'summaries') all = all.filter((item) => item.itemType === 'summary');
      if (filters.kind === 'outputs') all = all.filter((item) => item.itemType === 'output');
      if (filters.kind === 'work') all = all.filter((item) => item.itemType === 'work');
    }

    if (filters.dateFrom) all = all.filter((item) => item.ts >= filters.dateFrom!);
    if (filters.dateTo) all = all.filter((item) => item.ts <= filters.dateTo!);

    all.sort((a, b) => (a.ts === b.ts ? a.id.localeCompare(b.id) : b.ts.localeCompare(a.ts)));

    const offset = Math.max(0, filters.offset ?? 0);
    const limit = Math.max(1, Math.min(filters.limit ?? 200, 500));
    const page = all.slice(offset, offset + limit);

    return {
      items: page,
      hasMore: offset + limit < all.length
    };
  }

  timelineGetItem(packId: string, itemId: string): TimelineItemDetail | null {
    const entry = this.getEntry(packId);
    const state = this.loadState(entry.storePath);
    const [kind, rawId] = itemId.split(':');
    if (!kind || !rawId) return null;

    if (kind === 'prompt') {
      const prompt = state.prompts.find((candidate) => candidate.id === rawId);
      if (!prompt) return null;
      const promotedBullets = state.bullets.filter(
        (bullet) => prompt.promotedBulletIds.includes(bullet.id) || bullet.source === `prompt:${prompt.id}`
      );
      const linkedIntents = state.intents.filter((intent) => prompt.linkedIntentIds.includes(intent.id));
      const linkedOutputs = state.outputs.filter(
        (output) =>
          output.linkedPromptId === prompt.id || prompt.linkedOutputIds.includes(output.id)
      );
      const linkedWorkItems = state.workItems.filter((work) => work.sourcePromptId === prompt.id);
      return {
        id: itemId,
        itemType: 'prompt',
        ts: prompt.createdAt,
        title: prompt.title,
        content: prompt.content,
        anchor: prompt.anchor,
        threadId: prompt.threadId,
        author: prompt.author,
        redactions: prompt.redactions,
        linkedPromptId: null,
        linkedPromptTitle: null,
        workId: null,
        workStatus: null,
        source: null,
        truncated: false,
        linkedIntents,
        linkedOutputs,
        linkedWorkItems,
        promotedBullets,
        metadata: {
          promptId: prompt.id,
          createdAt: prompt.createdAt,
          linkedIntentCount: linkedIntents.length,
          promotedBulletCount: promotedBullets.length
        }
      };
    }

    if (kind === 'summary') {
      const summary = state.summaries.find((candidate) => candidate.id === rawId);
      if (!summary) return null;
      return {
        id: itemId,
        itemType: 'summary',
        ts: summary.createdAt,
        title: `Summary • ${summary.preset.replace(/_/g, ' ')}`,
        content: summary.content,
        anchor: summary.selection.anchor ?? null,
        threadId: summary.selection.threadId ?? null,
        author: summary.author,
        redactions: summary.redactions,
        linkedPromptId: null,
        linkedPromptTitle: null,
        workId: null,
        workStatus: null,
        source: null,
        truncated: false,
        linkedIntents: [],
        linkedOutputs: [],
        linkedWorkItems: [],
        promotedBullets: [],
        metadata: {
          summaryId: summary.id,
          createdAt: summary.createdAt,
          createdFromCount: summary.createdFrom.length
        }
      };
    }

    if (kind === 'output') {
      const output = state.outputs.find((candidate) => candidate.id === rawId);
      if (!output) return null;
      const linkedPrompt = output.linkedPromptId
        ? state.prompts.find((prompt) => prompt.id === output.linkedPromptId) ?? null
        : null;
      const linkedWorkItems = state.workItems.filter((work) => work.sourceOutputId === output.id);
      return {
        id: itemId,
        itemType: 'output',
        ts: output.createdAt,
        title: output.title,
        content: output.content,
        anchor: output.anchor,
        threadId: linkedPrompt?.threadId ?? null,
        author: output.author,
        redactions: output.redactions,
        linkedPromptId: output.linkedPromptId,
        linkedPromptTitle: linkedPrompt?.title ?? null,
        workId: null,
        workStatus: null,
        source: output.source,
        truncated: output.truncated,
        linkedIntents: [],
        linkedOutputs: [],
        linkedWorkItems,
        promotedBullets: [],
        metadata: {
          outputId: output.id,
          createdAt: output.createdAt,
          linkedPromptId: output.linkedPromptId
        }
      };
    }

    if (kind === 'work') {
      const [workId, eventIndexText] = rawId.split('#');
      const eventIndex = eventIndexText ? Number(eventIndexText) : null;
      const work = state.workItems.find((candidate) => candidate.id === workId);
      if (!work) return null;
      const sourcePrompt = work.sourcePromptId
        ? state.prompts.find((prompt) => prompt.id === work.sourcePromptId) ?? null
        : null;
      const entry =
        eventIndex !== null && Number.isFinite(eventIndex) && work.history[eventIndex]
          ? work.history[eventIndex]
          : work.history[work.history.length - 1];
      return {
        id: itemId,
        itemType: 'work',
        ts: entry?.ts ?? work.updatedAt,
        title: work.text,
        content: work.text,
        anchor: work.anchor,
        threadId: sourcePrompt?.threadId ?? null,
        author: work.author,
        redactions: [],
        linkedPromptId: work.sourcePromptId,
        linkedPromptTitle: sourcePrompt?.title ?? null,
        workId: work.id,
        workStatus: work.status,
        source: null,
        truncated: false,
        linkedIntents: [],
        linkedOutputs: [],
        linkedWorkItems: [],
        promotedBullets: [],
        metadata: {
          workId: work.id,
          status: work.status,
          sourceOutputId: work.sourceOutputId,
          sourcePromptId: work.sourcePromptId,
          historyCount: work.history.length,
          from: entry?.from ?? null,
          to: entry?.to ?? work.status
        }
      };
    }

    return null;
  }

  removeTimelineItem(packId: string, itemId: string): void {
    const entry = this.getEntry(packId);
    const state = this.loadState(entry.storePath);
    const ts = nowIso();
    const author = getAuthor(state.meta.root_path);
    const [kind, rawId] = itemId.split(':');
    if (!kind || !rawId) return;

    if (kind === 'prompt') {
      appendNdjsonEvent(path.join(entry.storePath, STORE_FILES.prompts), {
        id: `pd_${randomUUID()}`,
        ts,
        author,
        type: 'prompt.deleted',
        data: { prompt_id: rawId }
      });
    } else if (kind === 'summary') {
      appendNdjsonEvent(path.join(entry.storePath, STORE_FILES.summaries), {
        id: `sd_${randomUUID()}`,
        ts,
        author,
        type: 'summary.deleted',
        data: { summary_id: rawId }
      });
    } else if (kind === 'output') {
      appendNdjsonEvent(path.join(entry.storePath, STORE_FILES.outputs), {
        id: `od_${randomUUID()}`,
        ts,
        author,
        type: 'output.deleted',
        data: { output_id: rawId }
      });
    } else if (kind === 'work') {
      const workId = rawId.split('#')[0] ?? rawId;
      const item = state.workItems.find((candidate) => candidate.id === workId);
      if (!item) return;
      if (item.status === 'dropped') return;
      appendNdjsonEvent(path.join(entry.storePath, STORE_FILES.work), {
        id: `wd_${randomUUID()}`,
        ts,
        author,
        type: 'work.dropped',
        data: { work_id: workId, from: item.status, to: 'dropped' }
      });
    } else {
      return;
    }

    state.meta.updated_at = ts;
    this.writePackJson(state.meta);
    this.scheduleContextFileWrite(packId);
  }

  threadsList(packId: string): ThreadSummary[] {
    const entry = this.getEntry(packId);
    const state = this.loadState(entry.storePath);
    const grouped = new Map<string, PromptEvent[]>();

    for (const prompt of state.prompts) {
      if (!prompt.threadId) continue;
      grouped.set(prompt.threadId, [...(grouped.get(prompt.threadId) ?? []), prompt]);
    }

    const threads: ThreadSummary[] = [];
    for (const [threadId, prompts] of grouped.entries()) {
      const sorted = [...prompts].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const label = sorted[0]?.title ?? `Thread ${threadId.slice(0, 6)}`;
      const lastTs = sorted[sorted.length - 1]?.createdAt ?? sorted[0]?.createdAt ?? nowIso();
      threads.push({ id: threadId, label, count: prompts.length, lastTs });
    }

    threads.sort((a, b) => b.lastTs.localeCompare(a.lastTs));
    return threads;
  }

  generateSummary(packId: string, input: GenerateSummaryInput): string {
    const entry = this.getEntry(packId);
    const state = this.loadState(entry.storePath);

    const selectedPrompts = state.prompts
      .filter((prompt) => input.selection.ids.includes(prompt.id))
      .sort((a, b) => (a.createdAt === b.createdAt ? a.id.localeCompare(b.id) : a.createdAt.localeCompare(b.createdAt)));

    const markdown = buildSummaryMarkdown({
      pack: { name: state.meta.name, rootPath: state.meta.root_path, goal: state.meta.goal },
      prompts: selectedPrompts,
      outputs: state.outputs,
      bullets: state.bullets,
      intents: state.intents,
      facts: state.facts,
      input
    });

    const redacted = redactText(markdown);
    return redacted.redactedText;
  }

  saveSummary(packId: string, input: SaveSummaryInput): string {
    const entry = this.getEntry(packId);
    const state = this.loadState(entry.storePath);
    const ts = nowIso();
    const author = getAuthor(state.meta.root_path);
    const summaryId = `su_${randomUUID()}`;

    const redacted = state.meta.settings.redaction_enabled ? redactText(input.content) : { redactedText: input.content, redactions: [] };

    appendNdjsonEvent(path.join(entry.storePath, STORE_FILES.summaries), {
      id: `se_${randomUUID()}`,
      ts,
      author,
      type: 'summary.created',
      data: {
        summary_id: summaryId,
        preset: input.preset,
        selection: input.selection,
        content: redacted.redactedText,
        created_from: input.createdFromIds,
        redactions: redacted.redactions
      }
    });

    state.meta.updated_at = ts;
    this.writePackJson(state.meta);
    this.scheduleContextFileWrite(packId);
    return summaryId;
  }

  extractCandidates(content: string) {
    return extractPromptCandidates(content);
  }
}
