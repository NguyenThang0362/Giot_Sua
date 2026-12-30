import React, { useState } from 'react';
import {
  Download,
  Share,
  PlusSquare,
  Check,
  X,
  Copy,
  MoreVertical,
  ExternalLink,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOverlayBackClose } from '../hooks/useOverlayBackClose';

interface Props {
  variant?: 'card' | 'compact';
}

export const PWAInstallButton: React.FC<Props> = ({ variant = 'card' }) => {
  const { isInstallable, isInstalled, platform, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  useOverlayBackClose(showGuide, () => setShowGuide(false), 'pwa-guide');

  if (isInstalled) {
    if (variant === 'compact') return null;
    return (
      <div className="flex items-center gap-2 text-sm text-[var(--success)]">
        <Check className="w-4 h-4 shrink-0" />
        <span>Đang chạy chế độ App toàn màn hình.</span>
      </div>
    );
  }

  const handleInstallClick = () => {
    if (isInstallable) {
      void install();
      return;
    }
    setCopiedUrl(false);
    setShowGuide(true);
  };

  const handleCopyLink = async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(true);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = url;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setCopiedUrl(true);
      } catch {
        // Ignore clipboard fallback errors
      }
      document.body.removeChild(textarea);
    }
    window.setTimeout(() => setCopiedUrl(false), 2500);
  };

  const modalTitle =
    platform === 'in-app'
      ? 'Mở bằng trình duyệt ngoài để cài'
      : platform === 'ios-chrome'
      ? 'Cài Giọt Sữa từ Chrome (iPhone)'
      : platform === 'ios-safari'
      ? 'Cài Giọt Sữa trên iPhone'
      : platform === 'android'
      ? 'Cài Giọt Sữa trên Android'
      : 'Cài đặt Giọt Sữa';

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        className={
          variant === 'compact'
            ? 'min-h-[40px] px-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--foreground)] flex items-center gap-1.5 hover:bg-[var(--surface-subtle)] transition whitespace-nowrap shrink-0'
            : 'w-full min-h-[48px] px-4 rounded-2xl bg-[var(--primary)] text-[#FFF9F2] text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[var(--primary-hover)] active:scale-[0.99] transition'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Cài đặt ứng dụng</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-4 animate-fade-fast"
          onClick={() => setShowGuide(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={modalTitle}
            className="w-full max-w-sm rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4 animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-display text-base font-bold text-[var(--foreground)] leading-snug">
                {modalTitle}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Đóng"
                className="min-h-[38px] min-w-[38px] -mt-1 -mr-1 flex items-center justify-center rounded-xl text-[var(--muted)] hover:bg-[var(--surface-subtle)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {platform === 'ios-safari' && (
              <div className="space-y-3">
                <ol className="space-y-3 text-sm text-[var(--foreground)] leading-relaxed">
                  <li className="flex items-start gap-3">
                    <Share className="w-4.5 h-4.5 text-[var(--primary)] shrink-0 mt-0.5" />
                    <span>
                      1. Chạm biểu tượng <strong>Chia sẻ</strong> ở <strong>thanh dưới cùng</strong>{' '}
                      của Safari.
                    </span>
                  </li>
                  <li className="flex items-start gap-3">
                    <PlusSquare className="w-4.5 h-4.5 text-[var(--primary)] shrink-0 mt-0.5" />
                    <span>
                      2. Cuộn xuống chọn <strong>Thêm vào MH chính</strong> (Add to Home Screen).
                    </span>
                  </li>
                  <li className="flex items-start gap-3">
                    <Check className="w-4.5 h-4.5 text-[var(--success)] shrink-0 mt-0.5" />
                    <span>
                      3. Chạm <strong>Thêm</strong>. Sau đó mở từ icon trên màn hình để chạy toàn
                      màn hình không còn thanh địa chỉ.
                    </span>
                  </li>
                </ol>
                <p className="text-xs text-[var(--muted)] leading-relaxed">
                  Lưu ý: Apple không cho website tự thêm 1 chạm trên iPhone, nên bạn làm 1 lần duy
                  nhất theo 3 bước trên.
                </p>
              </div>
            )}

            {platform === 'ios-chrome' && (
              <div className="space-y-3">
                <ol className="space-y-3 text-sm text-[var(--foreground)] leading-relaxed">
                  <li className="flex items-start gap-3">
                    <Share className="w-4.5 h-4.5 text-[var(--primary)] shrink-0 mt-0.5" />
                    <span>
                      1. Chạm biểu tượng <strong>Chia sẻ</strong> ở{' '}
                      <strong>góc trên bên phải thanh địa chỉ</strong> Chrome.
                    </span>
                  </li>
                  <li className="flex items-start gap-3">
                    <PlusSquare className="w-4.5 h-4.5 text-[var(--primary)] shrink-0 mt-0.5" />
                    <span>
                      2. Chọn <strong>Thêm vào MH chính</strong> (Add to Home Screen).
                    </span>
                  </li>
                  <li className="flex items-start gap-3">
                    <Check className="w-4.5 h-4.5 text-[var(--success)] shrink-0 mt-0.5" />
                    <span>
                      3. Chạm <strong>Thêm</strong>. Mở lại từ icon ngoài màn hình để mất hẳn
                      thanh địa chỉ.
                    </span>
                  </li>
                </ol>
                <p className="text-xs text-[var(--muted)] leading-relaxed">
                  Trên iPhone, Chrome cũng chịu giới hạn của Apple nên cần chạm thủ công 1 lần như
                  Safari.
                </p>
              </div>
            )}

            {platform === 'in-app' && (
              <div className="space-y-3">
                <ol className="space-y-3 text-sm text-[var(--foreground)] leading-relaxed">
                  <li className="flex items-start gap-3">
                    <ExternalLink className="w-4.5 h-4.5 text-[var(--primary)] shrink-0 mt-0.5" />
                    <span>
                      1. Bạn đang mở trong trình duyệt nhúng (Zalo / Facebook / Messenger), chưa thể
                      cài trực tiếp.
                    </span>
                  </li>
                  <li className="flex items-start gap-3">
                    <MoreVertical className="w-4.5 h-4.5 text-[var(--primary)] shrink-0 mt-0.5" />
                    <span>
                      2. Chạm menu <strong>•••</strong> → <strong>Mở bằng Safari / Chrome</strong>,
                      hoặc sao chép link bên dưới rồi dán vào trình duyệt.
                    </span>
                  </li>
                </ol>
                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[var(--surface-subtle)] transition"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="w-4 h-4 text-[var(--success)]" />
                      <span>Đã sao chép đường link</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 text-[var(--primary)]" />
                      <span>Sao chép link để mở Safari/Chrome</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {platform === 'android' && (
              <ol className="space-y-3 text-sm text-[var(--foreground)] leading-relaxed">
                <li className="flex items-start gap-3">
                  <MoreVertical className="w-4.5 h-4.5 text-[var(--primary)] shrink-0 mt-0.5" />
                  <span>
                    1. Chạm biểu tượng menu <strong>⋮</strong> ở góc trên bên phải Chrome.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <Download className="w-4.5 h-4.5 text-[var(--primary)] shrink-0 mt-0.5" />
                  <span>
                    2. Chọn <strong>Cài đặt ứng dụng</strong> (hoặc{' '}
                    <strong>Thêm vào màn hình chính</strong>) để mở toàn màn hình.
                  </span>
                </li>
              </ol>
            )}

            {platform === 'other' && (
              <p className="text-sm text-[var(--muted)] leading-relaxed">
                Trên điện thoại: mở bằng <strong>Chrome (Android)</strong> hoặc{' '}
                <strong>Safari / Chrome (iPhone)</strong> rồi chọn{' '}
                <strong>Thêm vào màn hình chính</strong>. Trên máy tính: bấm biểu tượng cài đặt ở
                cuối thanh địa chỉ Chrome/Edge.
              </p>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[46px] rounded-2xl bg-[var(--primary)] text-[#FFF9F2] text-sm font-semibold hover:bg-[var(--primary-hover)] transition"
            >
              Đã hiểu
            </button>
          </div>
        </div>
      )}
    </>
  );
};
