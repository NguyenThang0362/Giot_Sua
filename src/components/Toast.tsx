import React from 'react';
import { X } from 'lucide-react';
import type { ToastMessage } from '../lib/types';

interface Props {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export const Toast: React.FC<Props> = ({ toast, onDismiss }) => {
  if (!toast) return null;

  const toneBorder =
    toast.tone === 'danger'
      ? 'border-[var(--danger)]'
      : toast.tone === 'warning'
      ? 'border-[var(--warning)]'
      : toast.tone === 'success'
      ? 'border-[var(--success)]'
      : 'border-[var(--border)]';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed left-4 right-4 bottom-24 lg:left-auto lg:right-6 lg:bottom-6 lg:w-96 z-50 animate-sheet-up pointer-events-none"
    >
      <div
        className={`pointer-events-auto flex items-center justify-between gap-3 rounded-2xl border ${toneBorder} bg-[var(--surface)] px-4 py-3 shadow-lg shadow-black/15 dark:shadow-black/45`}
      >
        <p className="text-sm font-medium text-[var(--foreground)] leading-snug">
          {toast.text}
        </p>
        <div className="flex items-center gap-1 shrink-0">
          {toast.undoLabel && toast.onUndo && (
            <button
              type="button"
              onClick={() => {
                toast.onUndo?.();
                onDismiss();
              }}
              className="min-h-[36px] px-3 rounded-xl text-sm font-semibold text-[var(--primary)] hover:bg-[var(--primary-soft)] transition whitespace-nowrap shrink-0"
            >
              {toast.undoLabel}
            </button>
          )}
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Đóng thông báo"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[var(--muted)] hover:bg-[var(--surface-subtle)] transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
