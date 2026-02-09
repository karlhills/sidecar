import { useMemo, useState } from 'react';
import { ClipboardCopy, FilePlus2, Sparkles, X } from 'lucide-react';
import type { GenerateSummaryInput, SummaryPreset, SummarySelection } from '../../shared/types';
import { useSidecarStore } from '../lib/store';

const PRESETS: Array<{ value: SummaryPreset; label: string }> = [
  { value: 'current_state', label: 'Current State' },
  { value: 'decisions_constraints', label: 'Decisions & Constraints' },
  { value: 'unresolved_questions', label: 'Unresolved Questions' },
  { value: 'change_log', label: 'Change Log' },
  { value: 'next_actions', label: 'Next Actions' }
];

export function SummarizeModal({
  open,
  onClose,
  selection,
  summaryLabel,
  onSaved
}: {
  open: boolean;
  onClose: () => void;
  selection: SummarySelection;
  summaryLabel: string;
  onSaved: () => void;
}) {
  const generateSummary = useSidecarStore((state) => state.generateSummary);
  const saveSummary = useSidecarStore((state) => state.saveSummary);
  const copyText = useSidecarStore((state) => state.copyText);
  const detail = useSidecarStore((state) => state.detail);

  const [preset, setPreset] = useState<SummaryPreset>('current_state');
  const [includePackFacts, setIncludePackFacts] = useState(true);
  const [includeOpenIntents, setIncludeOpenIntents] = useState(true);
  const [includePromotedBullets, setIncludePromotedBullets] = useState(true);
  const [includeOnlyAnchoredIntents, setIncludeOnlyAnchoredIntents] = useState(false);
  const [includeFullPromptText, setIncludeFullPromptText] = useState(true);
  const [includeAgentOutputs, setIncludeAgentOutputs] = useState(true);
  const [includeOnlyLinkedOutputs, setIncludeOnlyLinkedOutputs] = useState(true);
  const [maxPromptCharsPerEntry, setMaxPromptCharsPerEntry] = useState(2000);
  const [maxOutputCharsPerEntry, setMaxOutputCharsPerEntry] = useState(2000);
  const [output, setOutput] = useState('');

  const countLabel = useMemo(() => `${selection.ids.length} prompts`, [selection.ids.length]);

  if (!open) return null;

  const generate = async () => {
    const input: GenerateSummaryInput = {
      preset,
      selection,
      toggles: {
        includePackFacts,
        includeOpenIntents,
        includePromotedBullets,
        includeOnlyAnchoredIntents,
        includeFullPromptText,
        includeAgentOutputs,
        includeOnlyOutputsLinkedToSelectedPrompts: includeOnlyLinkedOutputs
      },
      limits: {
        maxPromptCharsPerEntry,
        maxOutputCharsPerEntry
      }
    };

    const markdown = await generateSummary(input);
    setOutput(markdown);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="flex h-[88vh] w-[min(980px,100%)] flex-col rounded-lg border border-panel-700 bg-panel-900 p-4">
        <h3 className="mb-2 text-lg font-semibold">Summarize Timeline</h3>
        <p className="mb-3 text-sm text-panel-100/70">
          {summaryLabel} • {countLabel}
        </p>

        <div className="grid grid-cols-2 gap-2 rounded border border-panel-700 bg-panel-950 p-3 text-sm">
          <label className="flex flex-col gap-1">
            Preset
            <select
              value={preset}
              onChange={(e) => setPreset(e.target.value as SummaryPreset)}
              className="rounded border border-panel-700 bg-panel-900 px-2 py-1"
            >
              {PRESETS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            Max prompt chars per entry
            <input
              type="number"
              min={200}
              max={10000}
              value={maxPromptCharsPerEntry}
              onChange={(e) => setMaxPromptCharsPerEntry(Number(e.target.value || 2000))}
              className="rounded border border-panel-700 bg-panel-900 px-2 py-1"
            />
          </label>

          <label className="flex flex-col gap-1">
            Max output chars per entry
            <input
              type="number"
              min={200}
              max={10000}
              value={maxOutputCharsPerEntry}
              onChange={(e) => setMaxOutputCharsPerEntry(Number(e.target.value || 2000))}
              className="rounded border border-panel-700 bg-panel-900 px-2 py-1"
            />
          </label>

          <label className="flex items-center gap-2">
            <input type="checkbox" checked={includePackFacts} onChange={(e) => setIncludePackFacts(e.target.checked)} /> Include Pack Facts
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={includeOpenIntents} onChange={(e) => setIncludeOpenIntents(e.target.checked)} /> Include Open Intents
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={includePromotedBullets}
              onChange={(e) => setIncludePromotedBullets(e.target.checked)}
            />
            Include Promoted Bullets
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={includeOnlyAnchoredIntents}
              onChange={(e) => setIncludeOnlyAnchoredIntents(e.target.checked)}
            />
            Include Only Anchored Intents
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={includeFullPromptText} onChange={(e) => setIncludeFullPromptText(e.target.checked)} /> Include Full Prompt Text
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={includeAgentOutputs} onChange={(e) => setIncludeAgentOutputs(e.target.checked)} /> Include Agent Outputs
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={includeOnlyLinkedOutputs} onChange={(e) => setIncludeOnlyLinkedOutputs(e.target.checked)} /> Include Only Outputs Linked to Selected Prompts
          </label>
        </div>

        <div className="mt-3 flex gap-2">
          <button className="inline-flex items-center gap-1 rounded bg-cyan-700/45 px-3 py-1 text-sm hover:bg-cyan-700/60" onClick={() => void generate()}>
            <Sparkles size={13} />
            Generate Brief
          </button>
          <button
            className="inline-flex items-center gap-1 rounded border border-panel-700 px-3 py-1 text-sm hover:bg-panel-800"
            onClick={() => void copyText(output, 'Summary brief copied.')}
            disabled={!output}
          >
            <ClipboardCopy size={13} />
            Copy to Clipboard
          </button>
          <button
            className="inline-flex items-center gap-1 rounded border border-panel-700 px-3 py-1 text-sm hover:bg-panel-800"
            disabled={!output || !detail}
            onClick={async () => {
              if (!output) return;
              await saveSummary({
                preset,
                selection,
                content: output,
                createdFromIds: selection.ids
              });
              onSaved();
              onClose();
            }}
          >
            <FilePlus2 size={13} />
            Save as Summary Event
          </button>
          <button className="ml-auto inline-flex items-center gap-1 rounded border border-panel-700 px-3 py-1 text-sm hover:bg-panel-800" onClick={onClose}>
            <X size={13} />
            Close
          </button>
        </div>

        <pre className="mt-3 flex-1 overflow-auto whitespace-pre-wrap rounded border border-panel-700 bg-panel-950 p-3 text-xs text-panel-100/90">
          {output || 'Generate a summarization brief to preview it here.'}
        </pre>
      </div>
    </div>
  );
}
