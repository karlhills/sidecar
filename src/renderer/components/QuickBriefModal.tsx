import { ClipboardCopy, Sparkles, X } from 'lucide-react';

export function QuickBriefModal({
  open,
  loading,
  content,
  onClose,
  onCopy
}: {
  open: boolean;
  loading: boolean;
  content: string;
  onClose: () => void;
  onCopy: () => void;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-raised flex h-[88vh] w-[min(980px,100%)] flex-col rounded-lg border border-white/10 p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="inline-flex items-center gap-2 text-lg font-semibold">
            <Sparkles size={16} className="text-cyan-100/75" />
            Sidecar Quick Brief
          </h3>
          <button
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded border border-white/10 px-2 py-1 text-xs text-panel-100/75 hover:border-white/20 hover:bg-panel-900"
          >
            <X size={13} />
            Close
          </button>
        </div>

        <div className="mb-3 flex items-center justify-end">
          <button
            onClick={onCopy}
            disabled={loading || !content}
            className="inline-flex items-center gap-1 rounded border border-cyan-300/30 bg-cyan-700/18 px-3 py-1 text-sm text-cyan-100/90 hover:bg-cyan-700/28 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ClipboardCopy size={13} />
            Copy
          </button>
        </div>

        <pre className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap rounded border border-white/10 bg-panel-950 p-3 text-xs leading-relaxed text-panel-100/90">
          {loading ? 'Generating quick brief…' : content || 'Quick brief unavailable.'}
        </pre>
      </div>
    </div>
  );
}
