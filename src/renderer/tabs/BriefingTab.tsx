import type { PackDetail } from '../../shared/types';

export function BriefingTab({ detail }: { detail: PackDetail }) {
  return (
    <div className="rounded border border-panel-700 bg-panel-900/60 p-4 text-sm text-panel-100/80">
      Briefing view is now superseded by the timeline-first workspace for {detail.pack.name}.
    </div>
  );
}
