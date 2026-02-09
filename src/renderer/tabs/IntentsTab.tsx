import type { PackDetail } from '../../shared/types';

export function IntentsTab({ detail }: { detail: PackDetail }) {
  return (
    <div className="rounded border border-panel-700 bg-panel-900/60 p-4 text-sm text-panel-100/80">
      Intents remain available through timeline details and pack settings for {detail.pack.name}.
    </div>
  );
}
