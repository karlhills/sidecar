import type { PackDetail } from '../../shared/types';

export function WarningsPanel({ detail }: { detail: PackDetail | null }) {
  const status = detail?.storeStatus;

  const statusTone = !status
    ? 'border-panel-700 bg-panel-800/60 text-panel-100/70'
    : status.writable
      ? 'border-emerald-300/30 bg-emerald-900/20 text-emerald-100'
      : status.exists
        ? 'border-amber-300/30 bg-amber-900/20 text-amber-100'
        : 'border-red-400/40 bg-red-900/30 text-red-100';

  return (
    <aside className="h-full w-80 border-l border-panel-700 bg-panel-900/60 p-4">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-panel-100/80">Drift & Warnings</h2>
      <div className={`mb-3 rounded border p-2 text-sm ${statusTone}`}>
        {status
          ? `Store ${status.writable ? 'writable' : 'warning'} • ${detail?.pack.sidecarStorePath}`
          : 'No pack selected.'}
      </div>
      <div className="space-y-2">
        {detail?.warnings.length ? (
          detail.warnings.map((warning, idx) => (
            <div key={`${warning.type}-${idx}`} className="rounded border border-amber-300/30 bg-amber-900/20 p-2 text-sm">
              {warning.message}
            </div>
          ))
        ) : (
          <div className="rounded border border-panel-700 bg-panel-800/60 p-2 text-sm text-panel-100/70">No warnings.</div>
        )}
        {status?.errors.map((err, idx) => (
          <div key={`store-${idx}`} className="rounded border border-red-400/40 bg-red-900/20 p-2 text-sm">
            {err}
          </div>
        ))}
      </div>
    </aside>
  );
}
