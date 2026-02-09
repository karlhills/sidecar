import { useEffect, useMemo, useState } from 'react';
import { ArrowRightCircle, CheckCircle2, ClipboardList, Plus, Wrench, XCircle } from 'lucide-react';
import type { WorkItem, WorkItemStatus } from '../../shared/types';
import { useSidecarStore } from '../lib/store';
import { formatDate } from '../lib/utils';
import { WorkItemComposer } from './WorkItemComposer';

const STATUSES: Array<{ key: WorkItemStatus; label: string; collapsed?: boolean }> = [
  { key: 'open', label: 'Open' },
  { key: 'doing', label: 'Doing' },
  { key: 'done', label: 'Done' },
  { key: 'dropped', label: 'Dropped', collapsed: true }
];

export function WorkLens({ onOpenTimelineItem }: { onOpenTimelineItem: (itemId: string) => void }) {
  const detail = useSidecarStore((state) => state.detail);
  const listWorkItems = useSidecarStore((state) => state.listWorkItems);
  const changeWorkStatus = useSidecarStore((state) => state.changeWorkStatus);
  const attachWorkItemLinks = useSidecarStore((state) => state.attachWorkItemLinks);
  const createWorkItem = useSidecarStore((state) => state.createWorkItem);
  const setSelectedWorkItemId = useSidecarStore((state) => state.setSelectedWorkItemId);

  const [items, setItems] = useState<WorkItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showDropped, setShowDropped] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [linkPromptId, setLinkPromptId] = useState('');
  const [linkOutputId, setLinkOutputId] = useState('');

  const selected = useMemo(() => items.find((item) => item.id === selectedId) ?? null, [items, selectedId]);
  const anchorOptions = useMemo(
    () =>
      [...new Set(items.map((item) => item.anchor).filter(Boolean) as string[])]
        .sort((a, b) => a.localeCompare(b)),
    [items]
  );
  const defaultAnchorFromPrefs = useMemo(() => {
    if (!detail?.pack.id) return '';
    const key = `sidecar.timelinePrefs.${detail.pack.id}`;
    const raw = localStorage.getItem(key);
    if (!raw) return '';
    try {
      const parsed = JSON.parse(raw) as { defaultAnchor?: string };
      return parsed.defaultAnchor ?? '';
    } catch {
      return '';
    }
  }, [detail?.pack.id, items.length]);
  const promptOptions = useMemo(() => detail?.promptEvents ?? [], [detail?.promptEvents]);
  const outputOptions = useMemo(() => detail?.outputs ?? [], [detail?.outputs]);

  const groupedByStatus = useMemo(() => {
    const map = new Map<WorkItemStatus, Map<string, WorkItem[]>>();
    for (const status of STATUSES) map.set(status.key, new Map<string, WorkItem[]>());

    for (const item of items) {
      const byAnchor = map.get(item.status)!;
      const anchor = item.anchor ?? 'Unassigned';
      byAnchor.set(anchor, [...(byAnchor.get(anchor) ?? []), item]);
    }

    for (const status of STATUSES) {
      const byAnchor = map.get(status.key)!;
      for (const [anchor, list] of byAnchor.entries()) {
        byAnchor.set(
          anchor,
          [...list].sort((a, b) =>
            a.updatedAt === b.updatedAt ? a.id.localeCompare(b.id) : b.updatedAt.localeCompare(a.updatedAt)
          )
        );
      }
    }

    return map;
  }, [items]);

  const refresh = async () => {
    setLoading(true);
    try {
      const next = await listWorkItems();
      setItems(next);
      if (!selectedId && next[0]) setSelectedId(next[0].id);
    } finally {
      setLoading(false);
    }
  };

  const changeStatusAndRefresh = async (workId: string, to: WorkItemStatus) => {
    await changeWorkStatus(workId, to);
    await refresh();
  };

  useEffect(() => {
    if (!detail?.pack.id) return;
    void refresh();
  }, [detail?.pack.id]);

  useEffect(() => {
    setSelectedWorkItemId(selectedId);
  }, [selectedId, setSelectedWorkItemId]);

  useEffect(() => {
    if (!selected) {
      setLinkPromptId('');
      setLinkOutputId('');
      return;
    }
    setLinkPromptId(selected.sourcePromptId ?? '');
    setLinkOutputId(selected.sourceOutputId ?? '');
  }, [selected?.id, selected?.sourcePromptId, selected?.sourceOutputId]);

  return (
    <>
      <div className="flex h-full min-h-0 flex-col">
        <div className="bg-surface mb-3 flex items-center justify-between rounded-lg border border-white/10 p-3">
          <div>
            <h2 className="inline-flex items-center gap-2 text-lg font-semibold text-panel-100">
              <ClipboardList size={16} className="text-amber-100/70" />
              Work
            </h2>
            <p className="text-xs text-panel-100/55">Lightweight implementation notes discovered while working.</p>
          </div>
          <button
            className="inline-flex items-center gap-1 rounded-md border border-cyan-300/30 bg-cyan-700/18 px-3 py-1 text-sm text-cyan-100/90 hover:bg-cyan-700/28"
            onClick={() => setComposeOpen(true)}
          >
            <Plus size={13} />
            Add Work Item
          </button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-[1.6fr_1fr] gap-3">
          <section className="bg-surface min-h-0 overflow-auto rounded-lg border border-white/10 p-3">
            {loading ? (
              <div className="text-sm text-panel-100/70">Loading work items…</div>
            ) : (
              <div className="space-y-3">
                {STATUSES.map((status) => {
                  if (status.key === 'dropped' && !showDropped) {
                    return (
                      <button
                        key={status.key}
                        className="rounded border border-white/10 px-2 py-1 text-xs text-panel-100/70 hover:border-white/20"
                        onClick={() => setShowDropped(true)}
                      >
                        Show Dropped
                      </button>
                    );
                  }

                  const byAnchor = groupedByStatus.get(status.key)!;
                  return (
                    <div key={status.key} className="bg-card rounded-lg border border-white/10 p-2.5">
                      <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-panel-100/60">{status.label}</div>
                      {byAnchor.size === 0 ? (
                        <div className="text-xs text-panel-100/50">(none)</div>
                      ) : (
                        [...byAnchor.entries()]
                          .sort((a, b) => a[0].localeCompare(b[0]))
                          .map(([anchor, list]) => (
                            <div key={anchor} className="mb-2">
                              <div className="mb-1 text-[11px] font-semibold text-panel-100/60">{anchor}</div>
                              <div className="space-y-1">
                                {list.map((item) => (
                                  <div
                                    key={item.id}
                                    className={`rounded-lg border px-2.5 py-2 text-sm ${
                                      selectedId === item.id
                                        ? 'border-cyan-300/30 bg-cyan-700/10'
                                        : 'border-white/10 bg-panel-950/45 hover:border-white/20 hover:bg-panel-900/70'
                                    }`}
                                  >
                                    <button className="flex w-full items-center gap-2 text-left text-panel-100/90" onClick={() => setSelectedId(item.id)}>
                                      <Wrench size={13} className="text-amber-100/65" />
                                      {item.text}
                                    </button>
                                    <div className="mt-1 flex flex-wrap gap-1 text-[11px] text-panel-100/55">
                                      <span className="rounded border border-white/10 px-1">{item.status}</span>
                                      {item.anchor && <span className="rounded border border-white/10 px-1">{item.anchor}</span>}
                                      {(item.sourcePromptId || item.sourceOutputId) && (
                                        <span className="rounded border border-white/10 px-1 text-panel-100/65">
                                          linked
                                          {item.sourcePromptId ? ' · prompt' : ''}
                                          {item.sourceOutputId ? ' · output' : ''}
                                        </span>
                                      )}
                                      {item.status !== 'doing' && (
                                        <button className="inline-flex items-center gap-1 rounded border border-white/10 px-1 hover:border-white/20" onClick={() => void changeStatusAndRefresh(item.id, 'doing')}>
                                          <ArrowRightCircle size={11} />
                                          Mark Doing
                                        </button>
                                      )}
                                      {item.status !== 'done' && (
                                        <button className="inline-flex items-center gap-1 rounded border border-white/10 px-1 hover:border-white/20" onClick={() => void changeStatusAndRefresh(item.id, 'done')}>
                                          <CheckCircle2 size={11} />
                                          Mark Done
                                        </button>
                                      )}
                                      {item.status !== 'dropped' && (
                                        <button className="inline-flex items-center gap-1 rounded border border-red-400/25 px-1 text-red-100/80 hover:border-red-400/45" onClick={() => void changeStatusAndRefresh(item.id, 'dropped')}>
                                          <XCircle size={11} />
                                          Drop
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <aside className="bg-raised min-h-0 overflow-auto rounded-lg border border-white/10 p-3">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-panel-100/60">Detail</div>
            {!selected ? (
              <div className="text-sm text-panel-100/70">Select a work item.</div>
            ) : (
              <div className="space-y-2 text-sm">
                <div className="font-semibold text-panel-100">{selected.text}</div>
                <div className="text-xs text-panel-100/60">Created: {formatDate(selected.createdAt)}</div>
                <div className="text-xs text-panel-100/60">Updated: {formatDate(selected.updatedAt)}</div>
                <div className="text-xs text-panel-100/60">Status: {selected.status}</div>
                {selected.anchor && <div className="text-xs text-panel-100/60">Anchor: {selected.anchor}</div>}

                {selected.sourcePromptId && (
                  <button className="inline-flex items-center gap-1 rounded border border-white/10 px-2 py-1 text-xs hover:border-white/20" onClick={() => onOpenTimelineItem(`prompt:${selected.sourcePromptId}`)}>
                    <ArrowRightCircle size={12} />
                    Open linked prompt
                  </button>
                )}
                {selected.sourceOutputId && (
                  <button className="inline-flex items-center gap-1 rounded border border-white/10 px-2 py-1 text-xs hover:border-white/20" onClick={() => onOpenTimelineItem(`output:${selected.sourceOutputId}`)}>
                    <ArrowRightCircle size={12} />
                    Open linked output
                  </button>
                )}

                <div className="mt-2 rounded border border-white/10 bg-panel-950/40 p-2">
                  <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-panel-100/60">Attach Prompt / Output</div>
                  <div className="grid gap-2">
                    <label className="grid gap-1">
                      <span className="text-xs text-panel-100/55">Prompt</span>
                      <select
                        value={linkPromptId}
                        onChange={(event) => setLinkPromptId(event.target.value)}
                        className="rounded border border-white/10 bg-panel-900 px-2 py-1 text-xs"
                      >
                        <option value="">(none)</option>
                        {promptOptions.map((prompt) => (
                          <option key={prompt.id} value={prompt.id}>
                            {prompt.title}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="grid gap-1">
                      <span className="text-xs text-panel-100/55">Output</span>
                      <select
                        value={linkOutputId}
                        onChange={(event) => setLinkOutputId(event.target.value)}
                        className="rounded border border-white/10 bg-panel-900 px-2 py-1 text-xs"
                      >
                        <option value="">(none)</option>
                        {outputOptions.map((output) => (
                          <option key={output.id} value={output.id}>
                            {output.title}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      className="inline-flex items-center gap-1 rounded border border-white/10 px-2 py-1 text-xs hover:border-white/20 hover:bg-panel-900"
                      onClick={async () => {
                        await attachWorkItemLinks(selected.id, {
                          promptId: linkPromptId || null,
                          outputId: linkOutputId || null
                        });
                        await refresh();
                      }}
                    >
                      <Wrench size={12} />
                      Attach links
                    </button>
                  </div>
                </div>

                <div className="mt-2 rounded border border-white/10 bg-panel-950/40 p-2">
                  <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-panel-100/60">Status history</div>
                  {selected.history.map((entry, idx) => (
                    <div key={`${entry.ts}-${idx}`} className="text-xs text-panel-100/70">
                      {formatDate(entry.ts)}: {entry.from ?? 'new'} → {entry.to}
                      {entry.note ? ` (${entry.note})` : ''}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>

      <WorkItemComposer
        open={composeOpen}
        onClose={() => setComposeOpen(false)}
        initialAnchor={defaultAnchorFromPrefs || undefined}
        anchorOptions={anchorOptions}
        onSave={async (input) => {
          await createWorkItem(input);
          await refresh();
        }}
      />
    </>
  );
}
