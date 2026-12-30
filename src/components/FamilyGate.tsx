import React, { useState } from 'react';
import { RefreshCw, ArrowRight, Sun, Moon, Droplets } from 'lucide-react';
import {
  createFamilyDoc,
  generateSecureFamilyCode,
  getFamilyDoc,
  isValidFamilyCode,
  normalizeFamilyCode,
} from '../lib/familyService';
import { formatDateInputValue } from '../lib/time';
import type { FamilyDoc, ThemeMode } from '../lib/types';
import { PWAInstallButton } from './PWAInstallButton';

interface Props {
  nowMs: number;
  isOnline: boolean;
  themeMode: ThemeMode;
  isDark: boolean;
  onCycleTheme: () => void;
  onEnterFamily: (family: FamilyDoc) => void;
}

export const FamilyGate: React.FC<Props> = ({
  nowMs,
  isOnline,
  themeMode,
  isDark,
  onCycleTheme,
  onEnterFamily,
}) => {
  const [tab, setTab] = useState<'join' | 'create'>('join');
  const [joinCode, setJoinCode] = useState('');
  const [newCode, setNewCode] = useState(() => generateSecureFamilyCode());
  const [babyName, setBabyName] = useState('');
  const [birthDate, setBirthDate] = useState(() => formatDateInputValue(nowMs));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const todayStr = formatDateInputValue(nowMs);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const code = normalizeFamilyCode(joinCode);
    if (!isValidFamilyCode(code)) {
      setError('Mã Gia Đình cần từ 8 đến 32 ký tự (chữ in hoa, số, gạch ngang).');
      return;
    }
    setLoading(true);
    try {
      const fam = await getFamilyDoc(code);
      if (!fam) {
        setError(
          isOnline
            ? `Không tìm thấy gia đình với mã "${code}". Kiểm tra lại chính tả hoặc tạo mới.`
            : 'Bạn đang ngoại tuyến. Cần có mạng ở lần đầu tiên để tham gia gia đình.'
        );
        return;
      }
      onEnterFamily(fam);
    } catch (err) {
      setError(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Không thể kết nối máy chủ. Vui lòng thử lại.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const code = normalizeFamilyCode(newCode);
    if (!isValidFamilyCode(code)) {
      setError('Mã Gia Đình cần từ 8 đến 32 ký tự (chữ in hoa, số, gạch ngang).');
      return;
    }
    if (!babyName.trim()) {
      setError('Hãy nhập tên gọi ở nhà của bé.');
      return;
    }
    if (birthDate > todayStr) {
      setError('Ngày sinh không thể ở tương lai.');
      return;
    }
    if (!isOnline) {
      setError('Cần kết nối mạng khi tạo gia đình lần đầu tiên.');
      return;
    }
    setLoading(true);
    try {
      const fam = await createFamilyDoc({
        familyId: code,
        babyName: babyName.trim(),
        birthDate,
      });
      onEnterFamily(fam);
    } catch (err) {
      setError(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Không thể tạo gia đình lúc này. Vui lòng thử lại.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-dvh overflow-hidden bg-[var(--background)] text-[var(--foreground)] flex flex-col">
      <header className="shrink-0 w-full max-w-5xl mx-auto px-4 h-12 flex items-center justify-between pt-safe">
        <div className="flex items-center gap-1.5 whitespace-nowrap shrink-0">
          <Droplets className="w-4 h-4 text-[var(--primary)]" />
          <span className="font-display text-base font-bold tracking-tight">Giọt Sữa</span>
        </div>
        <button
          type="button"
          onClick={onCycleTheme}
          className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-[var(--muted)] hover:bg-[var(--surface-subtle)] flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
          aria-label="Chuyển chế độ sáng tối"
        >
          {isDark ? <Moon className="w-3.5 h-3.5 text-[var(--primary)]" /> : <Sun className="w-3.5 h-3.5 text-[var(--primary)]" />}
          <span>{themeMode === 'auto' ? 'Tự động' : isDark ? 'Đêm ấm' : 'Sáng'}</span>
        </button>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain pb-safe">
        <main className="w-full max-w-5xl mx-auto px-4 py-5 lg:py-12 min-h-full grid lg:grid-cols-12 gap-6 lg:gap-10 items-center">
        <section className="lg:col-span-6 space-y-3">
          <h1 className="font-display text-2xl sm:text-3xl lg:text-[34px] font-bold leading-[1.2] tracking-tight text-balance">
            Ghi nhanh cữ bú &amp; hút sữa bằng một tay, đồng bộ cả nhà trong tích tắc.
          </h1>
          <p className="text-sm text-[var(--muted)] leading-relaxed max-w-lg">
            Nhập chung Mã Gia Đình 1 lần duy nhất. Tự lưu ngoại tuyến khi mất mạng và tự chuyển
            tông đêm ấm dịu mắt lúc 21:00.
          </p>
          <div className="pt-1 max-w-xs">
            <PWAInstallButton variant="card" />
          </div>
          <p className="text-xs text-[var(--muted)]">
            Không lưu email, số điện thoại hay thông tin cá nhân nhạy cảm.
          </p>
        </section>

        <section className="lg:col-span-6 w-full max-w-md lg:max-w-none mx-auto">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-6 space-y-4">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--surface-subtle)]">
              <button
                type="button"
                onClick={() => {
                  setTab('join');
                  setError('');
                }}
                className={`min-h-[38px] rounded-lg text-xs sm:text-sm font-semibold transition whitespace-nowrap ${
                  tab === 'join'
                    ? 'bg-[var(--surface)] text-[var(--foreground)] shadow-sm'
                    : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                }`}
              >
                Tham gia bằng mã
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('create');
                  setError('');
                }}
                className={`min-h-[38px] rounded-lg text-xs sm:text-sm font-semibold transition whitespace-nowrap ${
                  tab === 'create'
                    ? 'bg-[var(--surface)] text-[var(--foreground)] shadow-sm'
                    : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                }`}
              >
                Tạo gia đình mới
              </button>
            </div>

            {tab === 'join' ? (
              <form onSubmit={handleJoin} className="space-y-3.5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="join-code-input"
                    className="block text-xs font-medium text-[var(--foreground)]"
                  >
                    Mã Gia Đình
                  </label>
                  <input
                    id="join-code-input"
                    type="text"
                    value={joinCode}
                    onChange={(e) => setJoinCode(normalizeFamilyCode(e.target.value))}
                    placeholder="Ví dụ: GS-8K4M-29XP"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] font-mono-num text-base tracking-wider placeholder:text-[var(--muted)]/60"
                  />
                  <p className="text-xs text-[var(--muted)]">
                    Tự động chuẩn hóa chữ in hoa và bỏ dấu cách thừa.
                  </p>
                </div>

                {error && (
                  <p className="text-xs text-[var(--danger)] bg-[var(--danger-soft)] rounded-xl px-3.5 py-2.5 leading-snug">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-[var(--primary)] text-[#FFF9F2] text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[var(--primary-hover)] active:scale-[0.99] transition disabled:opacity-60"
                >
                  <span>{loading ? 'Đang kiểm tra...' : 'Vào bảng điều khiển'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <form onSubmit={handleCreate} className="space-y-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="baby-name-input"
                    className="block text-xs font-medium text-[var(--foreground)]"
                  >
                    Tên gọi ở nhà của bé
                  </label>
                  <input
                    id="baby-name-input"
                    type="text"
                    maxLength={40}
                    value={babyName}
                    onChange={(e) => setBabyName(e.target.value)}
                    placeholder="Ví dụ: Bông, Mochi, Sóc..."
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] text-sm placeholder:text-[var(--muted)]/60"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="birth-date-input"
                    className="block text-xs font-medium text-[var(--foreground)]"
                  >
                    Ngày sinh của bé
                  </label>
                  <input
                    id="birth-date-input"
                    type="date"
                    max={todayStr}
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] font-mono-num text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="new-code-input"
                      className="block text-xs font-medium text-[var(--foreground)]"
                    >
                      Mã Gia Đình (tối thiểu 8 ký tự)
                    </label>
                    <button
                      type="button"
                      onClick={() => setNewCode(generateSecureFamilyCode())}
                      className="text-xs font-semibold text-[var(--primary)] flex items-center gap-1 hover:opacity-80"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Tạo mã khác</span>
                    </button>
                  </div>
                  <input
                    id="new-code-input"
                    type="text"
                    value={newCode}
                    onChange={(e) => setNewCode(normalizeFamilyCode(e.target.value))}
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] font-mono-num text-sm tracking-wider"
                  />
                </div>

                {error && (
                  <p className="text-xs text-[var(--danger)] bg-[var(--danger-soft)] rounded-xl px-3.5 py-2.5 leading-snug">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-[var(--primary)] text-[#FFF9F2] text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[var(--primary-hover)] active:scale-[0.99] transition disabled:opacity-60"
                >
                  <span>{loading ? 'Đang tạo gia đình...' : 'Bắt đầu theo dõi'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        </section>
        </main>
      </div>
    </div>
  );
};
