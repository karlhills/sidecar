import { useEffect, useId, useMemo, useState } from 'react';
import { Save, Wrench, X } from 'lucide-react';

export function WorkItemComposer({
  open,
  onClose,
  initialAnchor,
  initialSource,
  anchorOptions,
  onSave
}: {
  open: boolean;
  onClose: () => void;
  initialAnchor?: string | null;
  initialSource?: { promptId?: string; outputId?: string };
  anchorOptions?: string[];
  onSave: (input: { text: string; anchor?: string; source?: { promptId?: string; outputId?: string } }) => Promise<void>;
}) {
  const [text, setText] = useState('');
  const [anchor, setAnchor] = useState('');
  const [saving, setSaving] = useState(false);
  const anchorListId = useId();
  const normalizedAnchorOptions = useMemo(
    () =>
      [...new Set((anchorOptions ?? []).map((value) => value.trim()).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b)),
    [anchorOptions]
  );

  useEffect(() => {
    if (!open) return;
    setText('');
    setAnchor(initialAnchor ?? '');
    setSaving(false);
  }, [open, initialAnchor]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div className="w-[min(520px,100%)] rounded-md border border-white/10 bg-panel-900 p-3">
        <div className="mb-2 inline-flex items-center gap-2 text-sm font-semibold text-panel-100">
          <Wrench size={14} className="text-amber-100/75" />
          Add Work Item
        </div>
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="mb-2 w-full rounded border border-white/10 bg-panel-950 px-2 py-1.5 text-sm"
          placeholder="One-line work item"
          autoFocus
        />
        <input
          value={anchor}
          onChange={(event) => setAnchor(event.target.value)}
          className="w-full rounded border border-white/10 bg-panel-950 px-2 py-1.5 text-sm"
          placeholder="Anchor (optional, type or choose)"
          list={anchorListId}
        />
        {normalizedAnchorOptions.length > 0 && (
          <datalist id={anchorListId}>
            {normalizedAnchorOptions.map((value) => (
              <option key={value} value={value} />
            ))}
          </datalist>
        )}

        <div className="mt-3 flex justify-end gap-2">
          <button className="inline-flex items-center gap-1 rounded border border-white/10 px-3 py-1 text-sm hover:border-white/20" onClick={onClose}>
            <X size={13} />
            Cancel
          </button>
          <button
            disabled={saving || !text.trim()}
            className="inline-flex items-center gap-1 rounded border border-cyan-300/30 bg-cyan-700/15 px-3 py-1 text-sm text-cyan-100/90 hover:bg-cyan-700/25 disabled:opacity-50"
            onClick={async () => {
              if (!text.trim()) return;
              setSaving(true);
              await onSave({ text: text.trim(), anchor: anchor.trim() || undefined, source: initialSource });
              onClose();
            }}
          >
            <Save size={13} />
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
