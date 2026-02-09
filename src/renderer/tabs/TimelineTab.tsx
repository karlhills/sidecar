import type { PackDetail } from '../../shared/types';

export function TimelineTab({ detail }: { detail: PackDetail }) {
  return (
    <div className="rounded border border-panel-700 bg-panel-900/60 p-4 text-sm text-panel-100/80">
      Timeline is now the primary workspace for {detail.pack.name}.
    </div>
  );
}
