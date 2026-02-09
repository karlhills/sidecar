import type { PackDetail } from '../../shared/types';

export function ArtifactsTab({ detail }: { detail: PackDetail }) {
  return (
    <div className="rounded border border-panel-700 bg-panel-900/60 p-4 text-sm text-panel-100/80">
      Artifacts are now available through store files and timeline-linked outcomes for {detail.pack.name}.
    </div>
  );
}
