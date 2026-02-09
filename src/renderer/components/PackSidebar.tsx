import { ChevronLeft, ChevronRight, FolderOpen, FolderPlus, RefreshCcw } from 'lucide-react';
import { useState } from 'react';
import { useSidecarStore } from '../lib/store';
import { cn } from '../lib/utils';

export function PackSidebar({
  collapsed,
  onToggleCollapsed
}: {
  collapsed: boolean;
  onToggleCollapsed: () => void;
}) {
  const packs = useSidecarStore((state) => state.packs);
  const selectedPackId = useSidecarStore((state) => state.selectedPackId);
  const selectPack = useSidecarStore((state) => state.selectPack);
  const createPack = useSidecarStore((state) => state.createPack);
  const openRepo = useSidecarStore((state) => state.openRepo);
  const openExistingStore = useSidecarStore((state) => state.openExistingStore);
  const rescan = useSidecarStore((state) => state.rescan);
  const pushToast = useSidecarStore((state) => state.pushToast);

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [goal, setGoal] = useState('');
  const [rootPath, setRootPath] = useState('');
  const [storePath, setStorePath] = useState('');

  const submit = async () => {
    if (!name.trim() || !rootPath.trim() || !storePath.trim()) return;
    await createPack({ name: name.trim(), goal: goal.trim(), rootPath: rootPath.trim(), storePath: storePath.trim() });
    setName('');
    setGoal('');
    setRootPath('');
    setStorePath('');
    setShowForm(false);
  };

  const pickFolder = async (target: 'root' | 'store') => {
    const selected = await window.sidecar.selectFolder();
    if (!selected) return;

    if (target === 'root') {
      setRootPath(selected);
      setStorePath(`${selected}/.sidecar`);
      if (!name.trim()) {
        const base = selected.split(/[\\/]/).filter(Boolean).pop();
        if (base) setName(base);
      }
      return;
    }

    setStorePath(selected);
  };

  const openRepoFlow = async () => {
    const repoPath = await window.sidecar.selectFolder();
    if (!repoPath) return;
    const result = await openRepo(repoPath);
    if (result.mode === 'existing') {
      if (!result.openedPackId && result.detectedStores.length > 1) {
        const options = result.detectedStores.map((store, idx) => `${idx + 1}. ${store}`).join('\n');
        const pick = window.prompt(`Multiple sidecar stores found. Choose one:\n${options}`, '1');
        const index = Number(pick ?? '1') - 1;
        const selected = result.detectedStores[index];
        if (selected) {
          await openExistingStore(selected);
        }
      } else if (result.detectedStores.length > 1) {
        pushToast(`Found multiple sidecar stores; opened ${result.detectedStores[0]}.`, 'info');
      }
      return;
    }

    setRootPath(repoPath);
    setStorePath(result.suggestedStorePath);
    setName(repoPath.split(/[\\/]/).filter(Boolean).pop() ?? 'New Pack');
    setShowForm(true);
    pushToast('No existing .sidecar/pack.json found. Configure and create a new pack.');
  };

  if (collapsed) {
    return (
      <aside className="bg-app flex h-full w-12 flex-col items-center border-r border-white/10 py-4">
        <button
          className="rounded-md border border-white/10 bg-surface p-2 text-panel-100/65 hover:border-white/20 hover:bg-panel-800/75"
          onClick={onToggleCollapsed}
          title="Expand sidebar"
          aria-label="Expand sidebar"
        >
          <ChevronRight size={14} />
        </button>
      </aside>
    );
  }

  return (
    <aside className="bg-app flex h-full w-80 flex-col border-r border-white/10 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h1 className="text-lg font-semibold tracking-wide text-panel-100/90">Sidecar</h1>
        <div className="flex items-center gap-2">
          <button
            className="rounded-md border border-white/10 bg-surface p-2 text-panel-100/65 hover:border-white/20 hover:bg-panel-800/75"
            onClick={onToggleCollapsed}
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
          >
            <ChevronLeft size={14} />
          </button>
          <button className="rounded-md border border-white/10 bg-surface p-2 text-panel-100/65 hover:border-white/20 hover:bg-panel-800/75" onClick={() => void rescan()}>
            <RefreshCcw size={14} />
          </button>
        </div>
      </div>

      <button
        className="mb-2 flex items-center justify-center gap-2 rounded-lg border border-cyan-300/25 bg-cyan-700/16 px-3 py-2 text-sm text-cyan-100/90 hover:bg-cyan-700/24"
        onClick={() => void openRepoFlow()}
      >
        <FolderOpen size={14} /> Open Repo...
      </button>

      <button
        className="mb-4 flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-surface px-3 py-2 text-sm text-panel-100/80 hover:border-white/20 hover:bg-panel-800/75"
        onClick={() => setShowForm((v) => !v)}
      >
        <FolderPlus size={14} /> New Pack
      </button>

      {showForm && (
        <div className="bg-raised mb-4 space-y-2 rounded-lg border border-white/10 p-3">
          <input
            className="w-full rounded-md border border-white/10 bg-panel-950 px-2 py-1 text-sm"
            placeholder="Pack name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <textarea
            className="h-16 w-full rounded-md border border-white/10 bg-panel-950 px-2 py-1 text-sm"
            placeholder="Goal (one sentence)"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
          />
          <div className="flex gap-2">
            <input
              className="w-full rounded-md border border-white/10 bg-panel-950 px-2 py-1 text-sm"
              placeholder="/path/to/repo"
              value={rootPath}
              onChange={(e) => setRootPath(e.target.value)}
            />
            <button className="rounded-md border border-white/10 bg-surface px-2 text-xs text-panel-100/80 hover:border-white/20" onClick={() => void pickFolder('root')}>
              Repo
            </button>
          </div>
          <div className="flex gap-2">
            <input
              className="w-full rounded-md border border-white/10 bg-panel-950 px-2 py-1 text-sm"
              placeholder="/path/to/store (default: <repo>/.sidecar)"
              value={storePath}
              onChange={(e) => setStorePath(e.target.value)}
            />
            <button className="rounded-md border border-white/10 bg-surface px-2 text-xs text-panel-100/80 hover:border-white/20" onClick={() => void pickFolder('store')}>
              Choose
            </button>
          </div>
          <p className="text-xs text-panel-100/60">Store sidecar context in-repo for sharing via git.</p>
          <button className="w-full rounded-md border border-cyan-300/25 bg-cyan-700/18 py-1 text-sm text-cyan-100/90 hover:bg-cyan-700/28" onClick={() => void submit()}>
            Create Pack
          </button>
        </div>
      )}

      <div className="space-y-1 overflow-y-auto">
        {packs.map((pack) => (
          <button
            key={pack.id}
            onClick={() => void selectPack(pack.id)}
            className={cn(
              'w-full rounded-lg border px-3 py-2.5 text-left text-sm transition-colors',
              selectedPackId === pack.id
                ? 'border-cyan-300/35 bg-cyan-700/14'
                : 'border-white/10 bg-surface text-panel-100/80 hover:border-white/20 hover:bg-panel-800/75'
            )}
          >
            <div className="font-medium text-panel-100/90">{pack.name}</div>
            <div className="truncate text-xs text-panel-100/55">{pack.rootPath}</div>
            <div className="truncate text-[11px] text-panel-100/40">Store: {pack.sidecarStorePath}</div>
          </button>
        ))}
        {packs.length === 0 && <p className="text-sm text-panel-100/55">Open a repo to detect or create a pack.</p>}
      </div>
    </aside>
  );
}
