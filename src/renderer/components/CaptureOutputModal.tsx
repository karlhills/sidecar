import { useEffect, useMemo, useState } from 'react';
import { Bot, Save, X } from 'lucide-react';
import type { PromptEvent } from '../../shared/types';
import { useSidecarStore } from '../lib/store';

export function CaptureOutputModal({
  open,
  onClose,
  prompts,
  defaultPromptId,
  defaultAnchor,
  onSaved
}: {
  open: boolean;
  onClose: () => void;
  prompts: PromptEvent[];
  defaultPromptId?: string | null;
  defaultAnchor?: string | null;
  onSaved: () => void;
}) {
  const captureOutput = useSidecarStore((state) => state.captureOutput);

  const [linkedPromptId, setLinkedPromptId] = useState(defaultPromptId ?? '');
  const [title, setTitle] = useState('Agent Output');
  const [tool, setTool] = useState<'Codex' | 'ChatGPT' | 'Claude' | 'Other'>('Codex');
  const [mode, setMode] = useState<'review' | 'plan' | 'refactor' | 'analysis' | 'other'>('review');
  const [anchor, setAnchor] = useState(defaultAnchor ?? '');
  const [content, setContent] = useState('');

  const recentPrompts = useMemo(() => prompts.slice(0, 30), [prompts]);

  useEffect(() => {
    if (!open) return;
    setLinkedPromptId(defaultPromptId ?? '');
    setAnchor(defaultAnchor ?? '');
  }, [open, defaultPromptId, defaultAnchor]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-[min(820px,100%)] rounded-lg border border-panel-700 bg-panel-900 p-4">
        <h3 className="mb-3 inline-flex items-center gap-2 text-lg font-semibold">
          <Bot size={16} className="text-indigo-100/70" />
          Capture Output
        </h3>

        <div className="grid grid-cols-2 gap-2">
          <label className="text-sm">
            <div className="mb-1 text-xs uppercase text-panel-100/70">Linked Prompt</div>
            <select
              value={linkedPromptId}
              onChange={(e) => setLinkedPromptId(e.target.value)}
              className="w-full rounded border border-panel-700 bg-panel-950 px-2 py-1"
            >
              <option value="">None</option>
              {recentPrompts.map((prompt) => (
                <option key={prompt.id} value={prompt.id}>
                  {prompt.title}
                </option>
              ))}
            </select>
          </label>

          <label className="text-sm">
            <div className="mb-1 text-xs uppercase text-panel-100/70">Title</div>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded border border-panel-700 bg-panel-950 px-2 py-1"
            />
          </label>

          <label className="text-sm">
            <div className="mb-1 text-xs uppercase text-panel-100/70">Source Tool</div>
            <select value={tool} onChange={(e) => setTool(e.target.value as typeof tool)} className="w-full rounded border border-panel-700 bg-panel-950 px-2 py-1">
              <option value="Codex">Codex</option>
              <option value="ChatGPT">ChatGPT</option>
              <option value="Claude">Claude</option>
              <option value="Other">Other</option>
            </select>
          </label>

          <label className="text-sm">
            <div className="mb-1 text-xs uppercase text-panel-100/70">Mode</div>
            <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} className="w-full rounded border border-panel-700 bg-panel-950 px-2 py-1">
              <option value="review">review</option>
              <option value="plan">plan</option>
              <option value="refactor">refactor</option>
              <option value="analysis">analysis</option>
              <option value="other">other</option>
            </select>
          </label>

          <label className="col-span-2 text-sm">
            <div className="mb-1 text-xs uppercase text-panel-100/70">Anchor</div>
            <input
              value={anchor}
              onChange={(e) => setAnchor(e.target.value)}
              className="w-full rounded border border-panel-700 bg-panel-950 px-2 py-1"
              placeholder="Optional"
            />
          </label>

          <label className="col-span-2 text-sm">
            <div className="mb-1 text-xs uppercase text-panel-100/70">Content</div>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="h-56 w-full rounded border border-panel-700 bg-panel-950 p-2"
              placeholder="Paste AI coding agent output"
            />
          </label>
        </div>

        <div className="mt-3 flex justify-end gap-2">
          <button className="inline-flex items-center gap-1 rounded border border-panel-700 px-3 py-1 text-sm" onClick={onClose}>
            <X size={13} />
            Cancel
          </button>
          <button
            className="inline-flex items-center gap-1 rounded bg-cyan-700/45 px-3 py-1 text-sm hover:bg-cyan-700/60"
            onClick={async () => {
              if (!content.trim()) return;
              await captureOutput({
                linkedPromptId: linkedPromptId || undefined,
                title: title.trim() || 'Agent Output',
                source: { tool, model: 'unknown', mode },
                anchor: anchor.trim() || undefined,
                content
              });
              onSaved();
              onClose();
            }}
          >
            <Save size={13} />
            Save Output
          </button>
        </div>
      </div>
    </div>
  );
}
