import React, { useState } from 'react';
import { Download, Share, PlusSquare, Check, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface Props {
  variant?: 'card' | 'compact';
}

export const PWAInstallButton: React.FC<Props> = ({ variant = 'card' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'compact') return null;
    return (
      <div className="flex items-center gap-2 text-sm text-[var(--success)]">
        <Check className="w-4 h-4 shrink-0" />
        <span>Ứng dụng đã được cài trên màn hình chính.</span>
      </div>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={
          variant === 'compact'
            ? 'min-h-[40px] px-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--foreground)] flex items-center gap-1.5 hover:bg-[var(--surface-subtle)] transition whitespace-nowrap shrink-0'
            : 'w-full min-h-[48px] px-4 rounded-2xl bg-[var(--primary)] text-[#FFF9F2] text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[var(--primary-hover)] active:scale-[0.99] transition'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Cài đặt ứng dụng</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'compact'
              ? 'min-h-[40px] px-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--foreground)] flex items-center gap-1.5 hover:bg-[var(--surface-subtle)] transition whitespace-nowrap shrink-0'
              : 'w-full min-h-[48px] px-4 rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--foreground)] text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-90 transition'
          }
        >
          <Share className="w-4 h-4 shrink-0" />
          <span>Thêm vào màn hình chính iPhone</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm p-4 animate-fade-fast"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4 animate-sheet-up"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-lg font-bold text-[var(--foreground)]">
                  Cài Giọt Sữa trên iPhone
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Đóng"
                  className="min-h-[40px] min-w-[40px] -mt-1 -mr-1 flex items-center justify-center rounded-xl text-[var(--muted)] hover:bg-[var(--surface-subtle)]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <ol className="space-y-3 text-sm text-[var(--foreground)] leading-relaxed">
                <li className="flex items-start gap-3">
                  <Share className="w-5 h-5 text-[var(--primary)] shrink-0 mt-0.5" />
                  <span>
                    1. Mở trang này bằng <strong>Safari</strong>, chạm nút{' '}
                    <strong>Chia sẻ</strong> ở thanh dưới cùng.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <PlusSquare className="w-5 h-5 text-[var(--primary)] shrink-0 mt-0.5" />
                  <span>
                    2. Cuộn xuống chọn <strong>Thêm vào MH chính</strong> (Add to Home Screen).
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <Check className="w-5 h-5 text-[var(--success)] shrink-0 mt-0.5" />
                  <span>
                    3. Chạm <strong>Thêm</strong>. Từ giờ mỗi lần có bản cập nhật mới, app sẽ tự
                    nạp âm thầm khi mẹ mở lại.
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[48px] rounded-2xl bg-[var(--primary)] text-[#FFF9F2] text-sm font-semibold hover:bg-[var(--primary-hover)] transition"
              >
                Đã hiểu
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  if (variant === 'compact') return null;

  return (
    <p className="text-sm text-[var(--muted)] leading-relaxed">
      Trên Android Chrome: chạm menu 3 chấm → <strong>Cài đặt ứng dụng</strong>. Trên iPhone Safari:
      chạm <strong>Chia sẻ</strong> → <strong>Thêm vào MH chính</strong>.
    </p>
  );
};
