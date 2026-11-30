import type { Toast } from '../useGame';

const TONES: Record<Toast['tone'], string> = {
  error: 'border-blood/50 bg-[#221016]/95 text-blood',
  event: 'border-ember/50 bg-[#221a0d]/95 text-ember',
  info: 'border-line bg-panel/95 text-parchment/80',
};

export function Toasts({ toasts, dismiss }: { toasts: Toast[]; dismiss: (id: number) => void }) {
  if (toasts.length === 0) return null;
  return (
    <div className="pointer-events-none fixed right-4 top-20 z-50 flex w-[min(92vw,360px)] flex-col gap-2">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className={`pointer-events-auto animate-banner-in rounded-lg border px-3.5 py-2.5 shadow-[0_12px_40px_rgba(0,0,0,0.5)] backdrop-blur ${TONES[toast.tone]}`}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em]">{toast.title}</p>
              {toast.detail && <p className="mt-0.5 text-xs text-parchment/70">{toast.detail}</p>}
            </div>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              aria-label="Dismiss notification"
              className="-mr-1 -mt-1 rounded px-1 opacity-60 hover:opacity-100"
            >
              ×
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}