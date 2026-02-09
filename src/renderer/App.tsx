import { useEffect, useState } from 'react';
import { ClipboardList, FileText, Gauge, RotateCcw, Settings2, Sparkles, Wand2 } from 'lucide-react';
import { PackSettingsModal } from './components/PackSettingsModal';
import { PackSidebar } from './components/PackSidebar';
import { QuickBriefModal } from './components/QuickBriefModal';
import { SnapshotLens } from './components/SnapshotLens';
import { TimelineWorkspace } from './components/TimelineWorkspace';
import { ToastStack } from './components/ToastStack';
import { WorkLens } from './components/WorkLens';
import { handleQuickBriefShortcut } from './lib/shortcuts';
import { useSidecarStore } from './lib/store';

export function App() {
  const SIDEBAR_COLLAPSED_KEY = 'sidecar.ui.sidebarCollapsed';
  const refreshPacks = useSidecarStore((state) => state.refreshPacks);
  const detail = useSidecarStore((state) => state.detail);
  const focusTimelineItem = useSidecarStore((state) => state.focusTimelineItem);
  const selectPack = useSidecarStore((state) => state.selectPack);
  const selectedPackId = useSidecarStore((state) => state.selectedPackId);
  const previewQuickBrief = useSidecarStore((state) => state.previewQuickBrief);
  const copyText = useSidecarStore((state) => state.copyText);
  const requestSummarize = useSidecarStore((state) => state.requestSummarize);
  const requestOpenCapture = useSidecarStore((state) => state.requestOpenCapture);
  const writeContextFile = useSidecarStore((state) => state.writeContextFile);
  const pushToast = useSidecarStore((state) => state.pushToast);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [quickBriefOpen, setQuickBriefOpen] = useState(false);
  const [quickBriefLoading, setQuickBriefLoading] = useState(false);
  const [quickBriefContent, setQuickBriefContent] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1';
  });
  const [lens, setLens] = useState<'timeline' | 'snapshot' | 'work'>('timeline');
  const [clipboardCaptureOverlay, setClipboardCaptureOverlay] = useState<{
    packId: string;
    capturedType: 'prompt' | 'output';
    timelineItemId: string;
    storageEventId: string;
    previewLine: string;
    charCount: number;
  } | null>(null);

  const openQuickBriefModal = async () => {
    if (!detail?.pack.id) return;
    setQuickBriefOpen(true);
    setQuickBriefLoading(true);
    setQuickBriefContent('');
    try {
      const markdown = await previewQuickBrief();
      setQuickBriefContent(markdown);
    } finally {
      setQuickBriefLoading(false);
    }
  };

  useEffect(() => {
    void refreshPacks();
  }, [refreshPacks]);

  useEffect(() => {
    if (detail?.pack.name) {
      document.title = `Sidecar — ${detail.pack.name}`;
    } else {
      document.title = 'Sidecar';
    }
  }, [detail?.pack.name]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        !!target &&
        (target.tagName.toLowerCase() === 'input' ||
          target.tagName.toLowerCase() === 'textarea' ||
          target.isContentEditable);

      if (!typing && (event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        setLens('timeline');
        requestOpenCapture();
        return;
      }

      if (!detail?.pack.id) return;
      const triggered = handleQuickBriefShortcut(event, () => {
        event.preventDefault();
        void openQuickBriefModal();
      });
      if (!triggered) return;
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [detail?.pack.id, previewQuickBrief, requestOpenCapture]);

  useEffect(() => {
    const unsubscribe = window.sidecar.events.onClipboardCaptured(async (payload) => {
      if ('error' in payload) {
        pushToast(payload.error, 'error');
        return;
      }
      if (selectedPackId !== payload.packId) {
        await selectPack(payload.packId);
      } else {
        await selectPack(selectedPackId);
      }
      focusTimelineItem(payload.timelineItemId);
      setLens('timeline');
      setClipboardCaptureOverlay({
        packId: payload.packId,
        capturedType: payload.capturedType,
        timelineItemId: payload.timelineItemId,
        storageEventId: payload.storageEventId,
        previewLine: payload.previewLine,
        charCount: payload.charCount
      });
      pushToast(`Captured as ${payload.capturedType === 'prompt' ? 'Prompt' : 'Output'}`);
    });
    return unsubscribe;
  }, [focusTimelineItem, pushToast, selectPack, selectedPackId]);

  useEffect(() => {
    if (!clipboardCaptureOverlay) return;
    const timer = setTimeout(() => setClipboardCaptureOverlay(null), 5000);
    return () => clearTimeout(timer);
  }, [clipboardCaptureOverlay]);

  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null) => {
      const element = target as HTMLElement | null;
      if (!element) return false;
      const tag = element.tagName.toLowerCase();
      return tag === 'input' || tag === 'textarea' || element.isContentEditable;
    };

    const onFocusIn = (event: FocusEvent) => {
      void window.sidecar.clipboard.setTypingState(isTypingTarget(event.target));
    };
    const onFocusOut = () => {
      setTimeout(() => {
        const active = document.activeElement;
        const typing = active && (active.tagName.toLowerCase() === 'input' || active.tagName.toLowerCase() === 'textarea');
        void window.sidecar.clipboard.setTypingState(Boolean(typing));
      }, 0);
    };

    window.addEventListener('focusin', onFocusIn);
    window.addEventListener('focusout', onFocusOut);
    return () => {
      window.removeEventListener('focusin', onFocusIn);
      window.removeEventListener('focusout', onFocusOut);
      void window.sidecar.clipboard.setTypingState(false);
    };
  }, []);

  useEffect(() => {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, sidebarCollapsed ? '1' : '0');
  }, [sidebarCollapsed]);

  return (
    <div className="bg-app flex h-screen w-screen overflow-hidden text-panel-100">
      <PackSidebar collapsed={sidebarCollapsed} onToggleCollapsed={() => setSidebarCollapsed((value) => !value)} />
      <main className="flex-1 overflow-hidden p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="inline-flex items-center gap-2">
            <div className="bg-surface inline-flex items-center rounded-lg border border-white/10 p-0.5">
            <button
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs ${lens === 'timeline' ? 'bg-cyan-700/20 text-cyan-100' : 'text-panel-100/65 hover:text-panel-100'}`}
              onClick={() => setLens('timeline')}
            >
              <Gauge size={12} />
              Timeline
            </button>
            <button
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs ${lens === 'snapshot' ? 'bg-cyan-700/20 text-cyan-100' : 'text-panel-100/65 hover:text-panel-100'}`}
              onClick={() => setLens('snapshot')}
            >
              <FileText size={12} />
              Snapshot
            </button>
            <button
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs ${lens === 'work' ? 'bg-cyan-700/20 text-cyan-100' : 'text-panel-100/65 hover:text-panel-100'}`}
              onClick={() => setLens('work')}
            >
              <ClipboardList size={12} />
              Work
            </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              className="rounded-md border border-cyan-300/30 bg-cyan-700/18 px-2.5 py-1 text-xs text-cyan-100/90 hover:bg-cyan-700/28 disabled:cursor-not-allowed disabled:opacity-50"
              onClick={() => void openQuickBriefModal()}
              disabled={!detail}
              title="Cmd/Ctrl+B"
            >
              <Sparkles size={12} className="mr-1 inline" />
              Quick Brief
            </button>
            <button
              className="rounded-md border border-cyan-300/30 bg-cyan-700/18 px-2.5 py-1 text-xs text-cyan-100/90 hover:bg-cyan-700/28 disabled:cursor-not-allowed disabled:opacity-50"
              onClick={() => {
                setLens('timeline');
                requestSummarize();
              }}
              disabled={!detail}
            >
              <FileText size={12} className="mr-1 inline" />
              Summarize
            </button>
            <button
              className="rounded-md border border-white/10 bg-surface px-2.5 py-1 text-xs text-panel-100/75 hover:border-white/20 hover:bg-panel-800/70 disabled:cursor-not-allowed disabled:opacity-50"
              onClick={() => void writeContextFile()}
              disabled={!detail}
            >
              <Wand2 size={12} className="mr-1 inline" />
              Update sidecar.md
            </button>
            {detail && (
              <button className="rounded-md border border-white/10 bg-surface px-2.5 py-1 text-xs text-panel-100/75 hover:border-white/20 hover:bg-panel-800/70" onClick={() => setSettingsOpen(true)}>
                <Settings2 size={12} className="mr-1 inline" />
                Pack Settings
              </button>
            )}
          </div>
        </div>
        <div className="bg-surface h-[calc(100%-2rem)] rounded-lg border border-white/10 p-3">
          {lens === 'timeline' ? (
            <TimelineWorkspace />
          ) : lens === 'snapshot' ? (
            <SnapshotLens
              onOpenTimelineItem={(itemId) => {
                focusTimelineItem(itemId);
                setLens('timeline');
              }}
            />
          ) : (
            <WorkLens
              onOpenTimelineItem={(itemId) => {
                focusTimelineItem(itemId);
                setLens('timeline');
              }}
            />
          )}
        </div>
      </main>
      <ToastStack />
      <PackSettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <QuickBriefModal
        open={quickBriefOpen}
        loading={quickBriefLoading}
        content={quickBriefContent}
        onClose={() => setQuickBriefOpen(false)}
        onCopy={() => void copyText(quickBriefContent, 'AI context copied')}
      />
      {clipboardCaptureOverlay && (
        <div className="fixed bottom-4 right-4 z-50 w-[min(380px,90vw)] rounded-lg border border-white/10 bg-panel-950/95 p-3 text-sm shadow-xl">
          <div className="mb-2 text-panel-100/90">
            Captured as {clipboardCaptureOverlay.capturedType === 'prompt' ? 'Prompt' : 'Output'}
          </div>
          <div className="mb-2 rounded border border-white/10 bg-panel-900/50 px-2 py-1 text-xs text-panel-100/75">
            <div className="truncate">{clipboardCaptureOverlay.previewLine}</div>
            <div className="text-panel-100/50">{clipboardCaptureOverlay.charCount} chars</div>
          </div>
          <div className="flex items-center gap-2">
            <button
              className="inline-flex items-center gap-1 rounded border border-white/10 px-2 py-1 text-xs hover:border-white/20"
              onClick={async () => {
                const result = await window.sidecar.clipboard.undoLastCapture(
                  clipboardCaptureOverlay.packId,
                  clipboardCaptureOverlay.storageEventId
                );
                if (result.ok && clipboardCaptureOverlay.packId) {
                  await selectPack(clipboardCaptureOverlay.packId);
                  pushToast('Clipboard capture undone.');
                }
                setClipboardCaptureOverlay(null);
              }}
            >
              <RotateCcw size={12} />
              Undo
            </button>
            <button
              className="rounded border border-white/10 px-2 py-1 text-xs hover:border-white/20"
              onClick={async () => {
                const nextType = clipboardCaptureOverlay.capturedType === 'prompt' ? 'output' : 'prompt';
                const result = await window.sidecar.clipboard.reclassifyCapture(
                  clipboardCaptureOverlay.packId,
                  clipboardCaptureOverlay.storageEventId,
                  nextType
                );
                await selectPack(result.packId);
                focusTimelineItem(result.timelineItemId);
                setClipboardCaptureOverlay({
                  packId: result.packId,
                  capturedType: result.capturedType,
                  timelineItemId: result.timelineItemId,
                  storageEventId: result.storageEventId,
                  previewLine: result.previewLine,
                  charCount: result.charCount
                });
                pushToast(`Switched to ${result.capturedType}.`);
              }}
            >
              Switch to {clipboardCaptureOverlay.capturedType === 'prompt' ? 'Output' : 'Prompt'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
