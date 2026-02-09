import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { Bot, ChevronDown, ChevronRight, Copy, FilePenLine, FileText, Save } from 'lucide-react';
import type { SnapshotDto } from '../../shared/types';
import { useSidecarStore } from '../lib/store';
import { formatDate } from '../lib/utils';

function ToggleSection({
  title,
  expanded,
  onToggle,
  children
}: {
  title: string;
  expanded: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section className="bg-card rounded-lg border border-white/10 p-3">
      <button
        className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-panel-100/85"
        onClick={onToggle}
      >
        {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        {title}
      </button>
      {expanded && <div className="space-y-2 text-sm text-panel-100/80">{children}</div>}
    </section>
  );
}

export function SnapshotLens({ onOpenTimelineItem }: { onOpenTimelineItem: (itemId: string) => void }) {
  const getSnapshot = useSidecarStore((state) => state.getSnapshot);
  const getSnapshotMarkdown = useSidecarStore((state) => state.getSnapshotMarkdown);
  const saveSnapshotMarkdown = useSidecarStore((state) => state.saveSnapshotMarkdown);
  const copyText = useSidecarStore((state) => state.copyText);
  const detail = useSidecarStore((state) => state.detail);

  const [snapshot, setSnapshot] = useState<SnapshotDto | null>(null);
  const [loading, setLoading] = useState(false);

  const [showAllConstraints, setShowAllConstraints] = useState(false);
  const [showAllDoNots, setShowAllDoNots] = useState(false);
  const [showAllAnchors, setShowAllAnchors] = useState(false);

  const [guardrailsExpanded, setGuardrailsExpanded] = useState(true);
  const [openWorkExpanded, setOpenWorkExpanded] = useState(true);
  const [highlightsExpanded, setHighlightsExpanded] = useState(true);
  const [factsExpanded, setFactsExpanded] = useState(true);

  useEffect(() => {
    if (!detail?.pack.id) return;
    setLoading(true);
    void getSnapshot()
      .then((next) => {
        setSnapshot(next);
      })
      .finally(() => setLoading(false));
  }, [detail?.pack.id]);

  const constraintItems = useMemo(() => {
    const list = snapshot?.guardrails.constraints ?? [];
    return showAllConstraints ? list : list.slice(0, 5);
  }, [snapshot?.guardrails.constraints, showAllConstraints]);

  const doNotItems = useMemo(() => {
    const list = snapshot?.guardrails.doNots ?? [];
    return showAllDoNots ? list : list.slice(0, 5);
  }, [snapshot?.guardrails.doNots, showAllDoNots]);

  const anchorGroups = useMemo(() => {
    const list = snapshot?.openWork.intentGroups ?? [];
    return showAllAnchors ? list : list.slice(0, 3);
  }, [snapshot?.openWork.intentGroups, showAllAnchors]);

  const promptByIntentId = useMemo(() => {
    const map = new Map<string, { promptId: string; promptTitle: string }>();
    if (!detail) return map;
    for (const prompt of detail.promptEvents) {
      for (const intentId of prompt.linkedIntentIds) {
        if (!map.has(intentId)) {
          map.set(intentId, { promptId: prompt.id, promptTitle: prompt.title });
        }
      }
    }
    return map;
  }, [detail?.promptEvents]);

  if (!detail) {
    return <div className="p-6 text-sm text-panel-100/70">Open a pack to generate a project snapshot.</div>;
  }

  if (loading) {
    return <div className="p-6 text-sm text-panel-100/70">Generating snapshot…</div>;
  }

  if (!snapshot) {
    return <div className="p-6 text-sm text-panel-100/70">Snapshot unavailable.</div>;
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="bg-surface mb-3 flex items-start justify-between gap-3 rounded-lg border border-white/10 p-3">
        <div>
          <h2 className="text-lg font-semibold text-panel-100">{snapshot.pack.name}</h2>
          <p className="mt-1 text-sm text-panel-100/75">{snapshot.pack.goal || '(goal not set)'}</p>
          <p className="mt-1 text-xs text-panel-100/50">Root: {snapshot.pack.rootPath}</p>
          <p className="text-xs text-panel-100/50">Store: {snapshot.pack.storePath}</p>
          <p className="text-xs text-panel-100/50">Generated: {formatDate(snapshot.generatedAt)}</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-card px-2 py-1 text-xs text-panel-100/75 hover:border-white/20 hover:bg-panel-900"
            onClick={async () => {
              const markdown = await getSnapshotMarkdown();
              await copyText(markdown, 'Snapshot markdown copied.');
            }}
          >
            <Copy size={12} /> Copy Snapshot (Markdown)
          </button>
          <button
            className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-card px-2 py-1 text-xs text-panel-100/75 hover:border-white/20 hover:bg-panel-900"
            onClick={() => void saveSnapshotMarkdown()}
          >
            <Save size={12} /> Save Snapshot...
          </button>
        </div>
      </div>

      <div className="bg-surface mb-3 flex flex-wrap gap-2 rounded-lg border border-white/10 p-3 text-xs text-panel-100/75">
        <span className="rounded border border-white/10 px-2 py-1">Last activity: {snapshot.status.lastActivityTs ? formatDate(snapshot.status.lastActivityTs) : '(none)'}</span>
        <span className="rounded border border-white/10 px-2 py-1">7d prompts: {snapshot.status.promptsLast7Days}</span>
        <span className="rounded border border-white/10 px-2 py-1">7d outputs: {snapshot.status.outputsLast7Days}</span>
        <span className="rounded border border-white/10 px-2 py-1">7d summaries: {snapshot.status.summariesLast7Days}</span>
        <span className="rounded border border-white/10 px-2 py-1">Open intents: {snapshot.status.openIntentsCount}</span>
        <span className="rounded border border-white/10 px-2 py-1">Open questions: {snapshot.status.openQuestionsCount}</span>
        <span className="rounded border border-amber-400/30 bg-amber-900/15 px-2 py-1 text-amber-100/85">7d redactions: {snapshot.status.redactionsLast7Days}</span>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-auto pb-2">
        <ToggleSection title="Current Guardrails" expanded={guardrailsExpanded} onToggle={() => setGuardrailsExpanded((value) => !value)}>
          <div>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-panel-100/60">Constraints</div>
            {constraintItems.length === 0 ? (
              <div className="text-xs text-panel-100/50">(none)</div>
            ) : (
              <ul className="space-y-1 text-sm">
                {constraintItems.map((item) => (
                  <li key={item.id} className="rounded border border-white/10 px-2 py-1 text-panel-100/80">
                    {item.text}
                  </li>
                ))}
              </ul>
            )}
            {(snapshot.guardrails.constraints.length ?? 0) > 5 && (
              <button className="mt-1 text-xs text-panel-100/65 hover:text-panel-100" onClick={() => setShowAllConstraints((value) => !value)}>
                {showAllConstraints ? 'Show less' : 'Show all'}
              </button>
            )}
          </div>

          <div>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-panel-100/60">Do-nots</div>
            {doNotItems.length === 0 ? (
              <div className="text-xs text-panel-100/50">(none)</div>
            ) : (
              <ul className="space-y-1 text-sm">
                {doNotItems.map((item) => (
                  <li key={item.id} className="rounded border border-white/10 px-2 py-1 text-panel-100/80">
                    {item.text}
                  </li>
                ))}
              </ul>
            )}
            {(snapshot.guardrails.doNots.length ?? 0) > 5 && (
              <button className="mt-1 text-xs text-panel-100/65 hover:text-panel-100" onClick={() => setShowAllDoNots((value) => !value)}>
                {showAllDoNots ? 'Show less' : 'Show all'}
              </button>
            )}
          </div>
        </ToggleSection>

        <ToggleSection title="Open Work" expanded={openWorkExpanded} onToggle={() => setOpenWorkExpanded((value) => !value)}>
          <div>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-panel-100/60">Work items (open/doing)</div>
            {!snapshot.openWork.workItemGroups.length ? (
              <div className="text-xs text-panel-100/50">(none)</div>
            ) : (
              <div className="space-y-2">
                {snapshot.openWork.workItemGroups.map((group) => (
                  <div key={group.anchor} className="rounded-lg border border-white/10 p-2">
                    <div className="mb-1 text-xs font-semibold text-panel-100/75">{group.anchor}</div>
                    {group.items.slice(0, 5).map((item) => (
                      <div key={item.id} className="text-sm text-panel-100/80">
                        {item.text} <span className="text-panel-100/50">[{item.status}]</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-panel-100/60">Open intents by anchor</div>
            {!anchorGroups.length ? (
              <div className="text-xs text-panel-100/50">(none)</div>
            ) : (
              <div className="space-y-2">
                {anchorGroups.map((group) => (
                  <div key={group.anchor} className="rounded-lg border border-white/10 p-2">
                    <div className="mb-1 text-xs font-semibold text-panel-100/75">{group.anchor}</div>
                    {group.intents.map((intent) => {
                      const linked = promptByIntentId.get(intent.id);
                      if (!linked) {
                        return (
                          <div key={intent.id} className="text-sm text-panel-100/80">
                            {intent.text}
                          </div>
                        );
                      }
                      return (
                        <button
                          key={intent.id}
                          className="block w-full rounded px-1 py-0.5 text-left text-sm text-panel-100/80 hover:bg-panel-900"
                          onClick={() => onOpenTimelineItem(`prompt:${linked.promptId}`)}
                        >
                          {intent.text} <span className="text-panel-100/45">• {linked.promptTitle}</span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
            {(snapshot.openWork.intentGroups.length ?? 0) > 3 && (
              <button className="mt-1 text-xs text-panel-100/65 hover:text-panel-100" onClick={() => setShowAllAnchors((value) => !value)}>
                {showAllAnchors ? 'Show fewer anchors' : 'Show all anchors'}
              </button>
            )}
          </div>

          <div>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-panel-100/60">Open questions</div>
            {snapshot.openWork.openQuestions.length === 0 ? (
              <div className="text-xs text-panel-100/50">(none)</div>
            ) : (
              <ul className="space-y-1 text-sm">
                {snapshot.openWork.openQuestions.map((item) => (
                  <li key={item.id} className="rounded border border-white/10 px-2 py-1 text-panel-100/80">
                    {item.text}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </ToggleSection>

        <ToggleSection title="Recent Highlights" expanded={highlightsExpanded} onToggle={() => setHighlightsExpanded((value) => !value)}>
          <div>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-panel-100/60">Recent prompts</div>
            {!snapshot.recent.prompts.length ? (
              <div className="text-xs text-panel-100/50">(none)</div>
            ) : (
              <div className="space-y-1">
                {snapshot.recent.prompts.map((item) => (
                  <button
                    key={item.id}
                    className="block w-full rounded-lg border border-white/10 px-2 py-1 text-left text-sm text-panel-100/80 hover:border-white/20 hover:bg-panel-900"
                    onClick={() => onOpenTimelineItem(`prompt:${item.id}`)}
                  >
                    <span className="mr-1 inline-flex align-middle"><FilePenLine size={13} className="text-cyan-100/65" /></span>
                    {item.title} • {formatDate(item.ts)}{item.anchor ? ` • ${item.anchor}` : ''}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-panel-100/60">Recent agent outputs</div>
            {!snapshot.recent.outputs.length ? (
              <div className="text-xs text-panel-100/50">(none)</div>
            ) : (
              <div className="space-y-1">
                {snapshot.recent.outputs.map((item) => (
                  <button
                    key={item.id}
                    className="block w-full rounded-lg border border-white/10 px-2 py-1 text-left text-sm text-panel-100/80 hover:border-white/20 hover:bg-panel-900"
                    onClick={() => onOpenTimelineItem(`output:${item.id}`)}
                  >
                    <span className="mr-1 inline-flex align-middle"><Bot size={13} className="text-indigo-100/60" /></span>
                    {item.title} • {item.source.tool} · {item.source.mode} • {formatDate(item.ts)}
                    {item.linkedPromptTitle ? ` • ${item.linkedPromptTitle}` : ''}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-panel-100/60">Recent summaries</div>
            {!snapshot.recent.summaries.length ? (
              <div className="text-xs text-panel-100/50">(none)</div>
            ) : (
              <div className="space-y-1">
                {snapshot.recent.summaries.map((item) => (
                  <button
                    key={item.id}
                    className="block w-full rounded-lg border border-white/10 px-2 py-1 text-left text-sm text-panel-100/80 hover:border-white/20 hover:bg-panel-900"
                    onClick={() => onOpenTimelineItem(`summary:${item.id}`)}
                  >
                    <span className="mr-1 inline-flex align-middle"><FileText size={13} className="text-emerald-100/60" /></span>
                    {item.preset.replace(/_/g, ' ')} • {formatDate(item.ts)}
                  </button>
                ))}
              </div>
            )}
          </div>
        </ToggleSection>

        <ToggleSection title="Key Facts" expanded={factsExpanded} onToggle={() => setFactsExpanded((value) => !value)}>
          <div className="space-y-2">
            {snapshot.keyFacts.groups.length === 0 ? (
              <div className="text-xs text-panel-100/50">(no facts)</div>
            ) : (
              snapshot.keyFacts.groups.map((group) => (
                <div key={group.kind} className="rounded-lg border border-white/10 p-2">
                  <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-panel-100/60">{group.kind}</div>
                  <ul className="space-y-1 text-sm">
                    {group.facts.map((fact) => (
                      <li key={fact.id} className="text-panel-100/80">
                        {fact.key}: {fact.value}
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            )}
          </div>

          <div>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-panel-100/60">Pinned files</div>
            {snapshot.keyFacts.pinnedFiles.length === 0 ? (
              <div className="text-xs text-panel-100/50">(none)</div>
            ) : (
              <ul className="space-y-1 text-sm">
                {snapshot.keyFacts.pinnedFiles.map((pinned) => (
                  <li key={pinned.id} className="rounded border border-white/10 px-2 py-1 text-panel-100/80">
                    {pinned.label}: {pinned.path}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </ToggleSection>
      </div>
    </div>
  );
}
