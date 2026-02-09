import { useSidecarStore } from '../lib/store';

export function ToastStack() {
  const toasts = useSidecarStore((state) => state.toasts);

  return (
    <div className="fixed bottom-5 right-5 z-50 flex w-96 flex-col gap-2">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`rounded-md border px-3 py-2 text-sm ${
            toast.tone === 'error'
              ? 'border-red-400/40 bg-red-900/40 text-red-100'
              : 'border-cyan-200/30 bg-panel-800/95 text-panel-100'
          }`}
        >
          {toast.message}
        </div>
      ))}
    </div>
  );
}
