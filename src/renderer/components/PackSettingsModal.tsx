import { useEffect, useMemo, useState } from 'react';
import { FileCog, FolderOpen, FolderSearch, RefreshCcw, Save, Settings2, Wand2, X } from 'lucide-react';
import { useSidecarStore } from '../lib/store';

export function PackSettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const detail = useSidecarStore((state) => state.detail);
  const updatePack = useSidecarStore((state) => state.updatePack);
  const changeStorePath = useSidecarStore((state) => state.changeStorePath);
  const openStoreFolder = useSidecarStore((state) => state.openStoreFolder);
  const getStoreStatus = useSidecarStore((state) => state.getStoreStatus);
  const getStoreHealth = useSidecarStore((state) => state.getStoreHealth);
  const rebuildCache = useSidecarStore((state) => state.rebuildCache);
  const chooseContextFilePath = useSidecarStore((state) => state.chooseContextFilePath);
  const setContextFileSettings = useSidecarStore((state) => state.setContextFileSettings);
  const writeContextFile = useSidecarStore((state) => state.writeContextFile);
  const openContextFile = useSidecarStore((state) => state.openContextFile);

  const [name, setName] = useState('');
  const [goal, setGoal] = useState('');
  const [notes, setNotes] = useState('');
  const [ignoreEnabled, setIgnoreEnabled] = useState(true);
  const [redactionEnabled, setRedactionEnabled] = useState(true);
  const [storePathDraft, setStorePathDraft] = useState('');
  const [contextFilePath, setContextFilePath] = useState('');
  const [contextFileAutogenerate, setContextFileAutogenerate] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [healthText, setHealthText] = useState('');

  useEffect(() => {
    if (!detail || !open) return;
    setName(detail.pack.name);
    setGoal(detail.pack.goal);
    setNotes(detail.pack.notes);
    setIgnoreEnabled(detail.pack.settings.ignoreEnabled);
    setRedactionEnabled(detail.pack.settings.redactionEnabled);
    setStorePathDraft(detail.pack.sidecarStorePath);
    setContextFilePath(detail.pack.settings.contextFilePath);
    setContextFileAutogenerate(detail.pack.settings.contextFileAutogenerate);
    void getStoreStatus().then((status) => {
      if (!status) return;
      setStatusText(status.writable ? 'Writable' : `Warning: ${status.errors.join('; ') || 'not writable'}`);
    });
  }, [detail, open, getStoreStatus]);

  const writableTone = useMemo(() => {
    if (statusText.startsWith('Writable')) return 'text-emerald-200';
    if (statusText.startsWith('Warning')) return 'text-amber-200';
    return 'text-panel-100/70';
  }, [statusText]);

  if (!open || !detail) return null;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-2xl rounded-lg border border-panel-700 bg-panel-900 p-4">
        <h3 className="mb-3 inline-flex items-center gap-2 text-lg font-semibold">
          <Settings2 size={16} className="text-panel-100/80" />
          Pack Settings
        </h3>

        <div className="space-y-3">
          <label className="block text-sm">
            <div className="mb-1 text-xs uppercase text-panel-100/70">Pack Name</div>
            <input
              className="w-full rounded border border-panel-700 bg-panel-950 px-2 py-1 text-sm"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>

          <label className="block text-sm">
            <div className="mb-1 text-xs uppercase text-panel-100/70">Goal</div>
            <textarea
              className="h-16 w-full rounded border border-panel-700 bg-panel-950 px-2 py-1 text-sm"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
            />
          </label>

          <label className="block text-sm">
            <div className="mb-1 text-xs uppercase text-panel-100/70">Notes</div>
            <textarea
              className="h-16 w-full rounded border border-panel-700 bg-panel-950 px-2 py-1 text-sm"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>

          <div className="rounded border border-panel-700 bg-panel-950 p-2 text-sm">
            <div className="mb-1 text-xs uppercase text-panel-100/70">Sidecar Store Path</div>
            <div className="flex gap-2">
              <input className="w-full rounded border border-panel-700 bg-panel-900 px-2 py-1 text-sm" value={storePathDraft} onChange={(e) => setStorePathDraft(e.target.value)} />
              <button
                className="inline-flex items-center gap-1 rounded border border-panel-700 px-2 text-xs"
                onClick={async () => {
                  const selected = await window.sidecar.selectFolder();
                  if (selected) setStorePathDraft(selected);
                }}
              >
                <FolderSearch size={12} />
                Change...
              </button>
              <button className="inline-flex items-center gap-1 rounded border border-panel-700 px-2 text-xs" onClick={() => void openStoreFolder()}>
                <FolderOpen size={12} />
                Open Folder
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={ignoreEnabled} onChange={(e) => setIgnoreEnabled(e.target.checked)} /> Enable .sidecarignore
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={redactionEnabled} onChange={(e) => setRedactionEnabled(e.target.checked)} /> Enable auto-redaction
          </label>

          <div className={`text-sm ${writableTone}`}>Store Status: {statusText || 'Unknown'}</div>
          <div className="flex items-center gap-2">
            <button
              className="inline-flex items-center gap-1 rounded border border-panel-700 px-2 py-1 text-xs"
              onClick={async () => {
                const health = await getStoreHealth();
                if (!health) return;
                if (health.ok) {
                  setHealthText('Store health: OK');
                  return;
                }
                const warnings = [
                  ...(health.missingFiles.length ? [`missing ${health.missingFiles.join(', ')}`] : []),
                  ...health.malformedNdjson.map((item) => `${item.file}: ${item.malformedLines} malformed lines`),
                  ...health.warnings
                ];
                setHealthText(`Store health warnings: ${warnings.join('; ')}`);
              }}
            >
              <RefreshCcw size={12} />
              Run store health check
            </button>
            {!!healthText && <span className="text-xs text-panel-100/65">{healthText}</span>}
          </div>

          <div className="rounded border border-panel-700 bg-panel-950 p-2 text-sm">
            <div className="mb-1 inline-flex items-center gap-1 text-xs uppercase text-panel-100/70">
              <FileCog size={12} />
              Context File
            </div>
            <div className="mb-2 flex gap-2">
              <input
                className="w-full rounded border border-panel-700 bg-panel-900 px-2 py-1 text-sm"
                value={contextFilePath}
                onChange={(e) => setContextFilePath(e.target.value)}
              />
              <button
                className="inline-flex items-center gap-1 rounded border border-panel-700 px-2 text-xs"
                onClick={async () => {
                  const selected = await chooseContextFilePath();
                  if (selected) setContextFilePath(selected);
                }}
              >
                <FolderSearch size={12} />
                Change...
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                className="inline-flex items-center gap-1 rounded border border-panel-700 px-2 py-1 text-xs"
                onClick={async () => {
                  await setContextFileSettings({ path: contextFilePath, autogenerate: contextFileAutogenerate });
                  await writeContextFile();
                }}
              >
                <Wand2 size={12} />
                Update sidecar.md
              </button>
              <button className="inline-flex items-center gap-1 rounded border border-panel-700 px-2 py-1 text-xs" onClick={() => void openContextFile()}>
                <FolderOpen size={12} />
                Open file
              </button>
            </div>
            <label className="mt-2 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={contextFileAutogenerate}
                onChange={(e) => setContextFileAutogenerate(e.target.checked)}
              />
              Auto-update sidecar.md
            </label>
            <p className="mt-1 text-xs text-panel-100/60">Designed to be committed. Redactions applied. Deterministic.</p>
          </div>
        </div>

        <div className="mt-4 flex justify-between gap-2">
          <button className="inline-flex items-center gap-1 rounded border border-panel-700 px-3 py-1 text-sm" onClick={() => void rebuildCache()}>
            <RefreshCcw size={13} />
            Rebuild cache
          </button>
          <div className="flex gap-2">
            <button className="inline-flex items-center gap-1 rounded border border-panel-700 px-3 py-1 text-sm" onClick={onClose}>
              <X size={13} />
              Close
            </button>
            <button
              className="inline-flex items-center gap-1 rounded bg-cyan-700/50 px-3 py-1 text-sm"
              onClick={async () => {
                if (storePathDraft !== detail.pack.sidecarStorePath) {
                  await changeStorePath(storePathDraft);
                }
                await updatePack({
                  id: detail.pack.id,
                  name,
                  goal,
                  notes,
                  settings: {
                    ignoreEnabled,
                    redactionEnabled,
                    writeMode: 'append_only_ndjson',
                    contextFilePath,
                    contextFileAutogenerate
                  }
                });
                onClose();
              }}
            >
              <Save size={13} />
              Save
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
