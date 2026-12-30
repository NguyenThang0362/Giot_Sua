import React, { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Check,
  RefreshCw,
  LogOut,
  RotateCcw,
  Plus,
  X,
  Moon,
  Sun,
} from 'lucide-react';
import { MAX_BABY_NAME_LEN, MAX_CAREGIVERS, MAX_CAREGIVER_LEN } from '../lib/constants';
import {
  calculateAgeDetail,
  formatDateInputValue,
  formatMonthKeyVi,
  formatTime24,
  getEffectiveSchedule,
} from '../lib/time';
import type { FamilyDoc, MonthlyOverride, ThemeMode } from '../lib/types';
import { PWAInstallButton } from './PWAInstallButton';

interface Props {
  family: FamilyDoc;
  nowMs: number;
  themeMode: ThemeMode;
  onChangeTheme: (mode: ThemeMode) => void;
  buildId: string;
  buildTime: string;
  checkingUpdate: boolean;
  updatePending: boolean;
  lastCheckedAt: number | null;
  onCheckUpdate: () => Promise<boolean>;
  onApplyUpdateNow: () => void;
  onUpdateProfile: (patch: {
    babyName?: string;
    birthDate?: string;
    nightStartHour?: number;
    nightEndHour?: number;
    caregivers?: string[];
  }) => Promise<void>;
  onSaveMonthlyOverride: (monthKey: string, override: MonthlyOverride) => Promise<void>;
  onClearMonthlyOverride: (monthKey: string) => Promise<void>;
  onLeaveFamily: () => void;
}

export const SettingsView: React.FC<Props> = ({
  family,
  nowMs,
  themeMode,
  onChangeTheme,
  buildId,
  checkingUpdate,
  updatePending,
  lastCheckedAt,
  onCheckUpdate,
  onApplyUpdateNow,
  onUpdateProfile,
  onSaveMonthlyOverride,
  onClearMonthlyOverride,
  onLeaveFamily,
}) => {
  const age = useMemo(
    () => calculateAgeDetail(family.birthDate, nowMs),
    [family.birthDate, nowMs]
  );
  const schedule = useMemo(() => getEffectiveSchedule(family, nowMs), [family, nowMs]);

  const [copied, setCopied] = useState(false);
  const [babyName, setBabyName] = useState(family.babyName);
  const [birthDate, setBirthDate] = useState(family.birthDate);
  const [nightStart, setNightStart] = useState(family.nightStartHour);
  const [nightEnd, setNightEnd] = useState(family.nightEndHour);
  const [profileSaving, setProfileSaving] = useState(false);

  const [dailyTarget, setDailyTarget] = useState(schedule.dailyTargetMl);
  const [feedDay, setFeedDay] = useState(schedule.feedDayIntervalMin);
  const [feedNight, setFeedNight] = useState(schedule.feedNightIntervalMin);
  const [pumpDay, setPumpDay] = useState(schedule.pumpDayIntervalMin);
  const [pumpNight, setPumpNight] = useState(schedule.pumpNightIntervalMin);
  const [schedSaving, setSchedSaving] = useState(false);

  const [newCaregiver, setNewCaregiver] = useState('');
  const [confirmLeave, setConfirmLeave] = useState(false);

  useEffect(() => {
    setBabyName(family.babyName);
    setBirthDate(family.birthDate);
    setNightStart(family.nightStartHour);
    setNightEnd(family.nightEndHour);
  }, [family.babyName, family.birthDate, family.nightStartHour, family.nightEndHour]);

  useEffect(() => {
    setDailyTarget(schedule.dailyTargetMl);
    setFeedDay(schedule.feedDayIntervalMin);
    setFeedNight(schedule.feedNightIntervalMin);
    setPumpDay(schedule.pumpDayIntervalMin);
    setPumpNight(schedule.pumpNightIntervalMin);
  }, [
    schedule.dailyTargetMl,
    schedule.feedDayIntervalMin,
    schedule.feedNightIntervalMin,
    schedule.pumpDayIntervalMin,
    schedule.pumpNightIntervalMin,
  ]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(family.familyId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!babyName.trim()) return;
    if (birthDate > formatDateInputValue(nowMs)) return;
    setProfileSaving(true);
    try {
      await onUpdateProfile({
        babyName: babyName.trim().slice(0, MAX_BABY_NAME_LEN),
        birthDate,
        nightStartHour: nightStart,
        nightEndHour: nightEnd,
      });
    } finally {
      setProfileSaving(false);
    }
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSchedSaving(true);
    try {
      await onSaveMonthlyOverride(schedule.monthKey, {
        dailyTargetMl: dailyTarget,
        feedDayIntervalMin: feedDay,
        feedNightIntervalMin: feedNight,
        pumpDayIntervalMin: pumpDay,
        pumpNightIntervalMin: pumpNight,
      });
    } finally {
      setSchedSaving(false);
    }
  };

  const handleAddCaregiver = async () => {
    const clean = newCaregiver.trim().slice(0, MAX_CAREGIVER_LEN);
    if (!clean || family.caregivers.length >= MAX_CAREGIVERS) return;
    if (family.caregivers.includes(clean)) {
      setNewCaregiver('');
      return;
    }
    await onUpdateProfile({ caregivers: [...family.caregivers, clean] });
    setNewCaregiver('');
  };

  const handleRemoveCaregiver = async (name: string) => {
    if (family.caregivers.length <= 1) return;
    await onUpdateProfile({
      caregivers: family.caregivers.filter((c) => c !== name),
    });
  };

  return (
    <div className="space-y-4 pb-6">
      <div>
        <h1 className="font-display text-xl font-bold tracking-tight">Cài đặt</h1>
        <p className="text-xs text-[var(--muted)] mt-0.5">
          Quản lý Mã Gia Đình, gợi ý theo tháng tuổi và cài đặt ứng dụng.
        </p>
      </div>

      {/* Family Code Card */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <h2 className="font-display text-base font-bold">Mã Gia Đình dùng chung</h2>
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--background)] px-4 py-3">
          <span className="font-mono-num text-lg font-semibold tracking-wider text-[var(--foreground)] select-all">
            {family.familyId}
          </span>
          <button
            type="button"
            onClick={() => void handleCopyCode()}
            className="min-h-[40px] px-3.5 rounded-xl bg-[var(--primary-soft)] text-[var(--primary)] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Đã chép' : 'Sao chép'}</span>
          </button>
        </div>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Gửi mã này cho vợ/chồng hoặc ông bà nhập 1 lần duy nhất để cùng đồng bộ dữ liệu bé.
        </p>
      </section>

      {/* Theme Mode */}
      <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold">Giao diện dịu mắt</h2>
          <span className="text-xs text-[var(--muted)] font-mono-num">
            Đêm: {nightStart}:00–{nightEnd}:00
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {[
            { id: 'auto' as ThemeMode, label: 'Tự động', icon: null },
            { id: 'light' as ThemeMode, label: 'Ngày dịu', icon: Sun },
            { id: 'dark' as ThemeMode, label: 'Đêm ấm', icon: Moon },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTheme(item.id)}
                className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold border flex items-center justify-center gap-1.5 transition ${
                  themeMode === item.id
                    ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                    : 'border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]'
                }`}
              >
                {Icon && <Icon className="w-3.5 h-3.5" />}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Monthly Override & Age Recommendation */}
      <form
        onSubmit={handleSaveSchedule}
        className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold">
              Gợi ý theo tháng tuổi &amp; chỉnh tay
            </h2>
            <p className="text-xs text-[var(--muted)] mt-1 leading-relaxed">
              {schedule.source === 'manual' ? (
                <span>
                  Đang dùng <strong className="text-[var(--primary)]">mức chỉnh tay</strong> cho{' '}
                  {formatMonthKeyVi(schedule.monthKey)}. Sang tháng mới app sẽ tự gợi ý lại theo
                  tháng tuổi của bé.
                </span>
              ) : (
                <span>
                  Đang dùng mức tham khảo nhi khoa phổ thông cho{' '}
                  <strong className="text-[var(--foreground)]">{schedule.referenceLabel}</strong>.
                  Chỉnh tay bên dưới sẽ áp dụng cho suốt {formatMonthKeyVi(schedule.monthKey)}.
                </span>
              )}
            </p>
          </div>
          {schedule.source === 'manual' && (
            <button
              type="button"
              onClick={() => void onClearMonthlyOverride(schedule.monthKey)}
              className="min-h-[36px] px-3 rounded-xl border border-[var(--border)] text-xs font-semibold text-[var(--muted)] hover:text-[var(--foreground)] flex items-center gap-1 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Về tự động</span>
            </button>
          )}
        </div>

        {schedule.hasPreviousMonthOverride && schedule.previousOverride && (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--background)] px-4 py-3 flex items-center justify-between gap-3">
            <p className="text-xs text-[var(--muted)]">
              Đã sang {formatMonthKeyVi(schedule.monthKey)} — bạn có muốn giữ lại mức chỉnh tay của{' '}
              {formatMonthKeyVi(schedule.previousMonthKey)}?
            </p>
            <button
              type="button"
              onClick={() =>
                void onSaveMonthlyOverride(schedule.monthKey, schedule.previousOverride!)
              }
              className="min-h-[36px] px-3 rounded-xl bg-[var(--primary-soft)] text-[var(--primary)] text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Giữ lại
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1 sm:col-span-2">
            <span className="text-xs text-[var(--muted)]">Mục tiêu sữa mỗi ngày (ml)</span>
            <input
              type="number"
              inputMode="numeric"
              min={100}
              max={3000}
              step={10}
              value={dailyTarget}
              onChange={(e) => setDailyTarget(parseInt(e.target.value || '0', 10))}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono-num text-sm"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-[var(--muted)]">Giãn cách bé bú ban ngày (phút)</span>
            <input
              type="number"
              inputMode="numeric"
              min={30}
              max={600}
              step={15}
              value={feedDay}
              onChange={(e) => setFeedDay(parseInt(e.target.value || '0', 10))}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono-num text-sm"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-[var(--muted)]">Giãn cách bé bú ban đêm (phút)</span>
            <input
              type="number"
              inputMode="numeric"
              min={30}
              max={720}
              step={15}
              value={feedNight}
              onChange={(e) => setFeedNight(parseInt(e.target.value || '0', 10))}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono-num text-sm"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-[var(--muted)]">Giãn cách hút sữa ban ngày (phút)</span>
            <input
              type="number"
              inputMode="numeric"
              min={30}
              max={600}
              step={15}
              value={pumpDay}
              onChange={(e) => setPumpDay(parseInt(e.target.value || '0', 10))}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono-num text-sm"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-[var(--muted)]">Giãn cách hút sữa ban đêm (phút)</span>
            <input
              type="number"
              inputMode="numeric"
              min={30}
              max={720}
              step={15}
              value={pumpNight}
              onChange={(e) => setPumpNight(parseInt(e.target.value || '0', 10))}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono-num text-sm"
            />
          </label>
        </div>

        <p className="text-xs text-[var(--muted)]">
          Lưu ý: Bảng gợi ý chỉ mang tính tham khảo khởi đầu, không thay thế tư vấn bác sĩ nhi khoa.
        </p>

        <button
          type="submit"
          disabled={schedSaving}
          className="w-full min-h-[48px] rounded-2xl bg-[var(--primary)] text-[#FFF9F2] text-sm font-semibold hover:bg-[var(--primary-hover)] transition disabled:opacity-60"
        >
          {schedSaving ? 'Đang lưu...' : `Lưu áp dụng cho ${formatMonthKeyVi(schedule.monthKey)}`}
        </button>
      </form>

      {/* Baby profile & night hours */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4"
      >
        <h2 className="font-display text-base font-bold">Thông tin bé &amp; khung giờ đêm</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="text-xs text-[var(--muted)]">Tên gọi ở nhà</span>
            <input
              type="text"
              maxLength={MAX_BABY_NAME_LEN}
              value={babyName}
              onChange={(e) => setBabyName(e.target.value)}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-sm"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-[var(--muted)]">Ngày sinh ({age.label})</span>
            <input
              type="date"
              max={formatDateInputValue(nowMs)}
              value={birthDate}
              onChange={(e) => setBirthDate(e.target.value)}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono-num text-sm"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-[var(--muted)]">Bắt đầu nhịp đêm (giờ)</span>
            <input
              type="number"
              min={0}
              max={23}
              value={nightStart}
              onChange={(e) =>
                setNightStart(Math.max(0, Math.min(23, parseInt(e.target.value || '0', 10))))
              }
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono-num text-sm"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-[var(--muted)]">Kết thúc nhịp đêm (giờ)</span>
            <input
              type="number"
              min={0}
              max={23}
              value={nightEnd}
              onChange={(e) =>
                setNightEnd(Math.max(0, Math.min(23, parseInt(e.target.value || '0', 10))))
              }
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono-num text-sm"
            />
          </label>
        </div>
        <button
          type="submit"
          disabled={profileSaving}
          className="w-full min-h-[48px] rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--foreground)] text-sm font-semibold hover:opacity-90 disabled:opacity-60"
        >
          {profileSaving ? 'Đang cập nhật...' : 'Lưu thông tin bé'}
        </button>
      </form>

      {/* Caregivers */}
      <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
        <h2 className="font-display text-base font-bold">Người chăm bé</h2>
        <div className="flex flex-wrap gap-2">
          {family.caregivers.map((cg) => (
            <span
              key={cg}
              className="inline-flex items-center gap-1.5 min-h-[36px] pl-3 pr-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-medium text-[var(--foreground)]"
            >
              <span>{cg}</span>
              {family.caregivers.length > 1 && (
                <button
                  type="button"
                  onClick={() => void handleRemoveCaregiver(cg)}
                  aria-label={`Xóa ${cg}`}
                  className="text-[var(--muted)] hover:text-[var(--danger)] p-0.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </span>
          ))}
        </div>
        {family.caregivers.length < MAX_CAREGIVERS && (
          <div className="flex gap-2">
            <input
              type="text"
              maxLength={MAX_CAREGIVER_LEN}
              value={newCaregiver}
              onChange={(e) => setNewCaregiver(e.target.value)}
              placeholder="Thêm (ví dụ: Ngoại, Cô...)"
              className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-sm"
            />
            <button
              type="button"
              onClick={() => void handleAddCaregiver()}
              className="min-h-[44px] px-4 rounded-xl bg-[var(--surface-subtle)] text-[var(--foreground)] text-sm font-semibold flex items-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Thêm</span>
            </button>
          </div>
        )}
      </section>

      {/* PWA Install & Auto-Update Info */}
      <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
        <h2 className="font-display text-base font-bold">Cài đặt ứng dụng &amp; tự cập nhật</h2>
        <PWAInstallButton variant="card" />
        <div className="pt-3 border-t border-[var(--border)] space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-[var(--muted)]">
              Phiên bản hiện tại:{' '}
              <span className="font-mono-num text-[var(--foreground)]">{buildId}</span>
            </span>
            {lastCheckedAt && (
              <span className="text-[var(--muted)] font-mono-num">
                Kiểm tra {formatTime24(lastCheckedAt)}
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Mỗi khi đẩy code mới lên GitHub Pages, ứng dụng trên điện thoại tự phát hiện và nạp
            bản mới âm thầm ngay khi mẹ mở lại (hoãn lại nếu đang ghi cữ hoặc bấm giờ).
          </p>
          {updatePending ? (
            <button
              type="button"
              onClick={onApplyUpdateNow}
              className="w-full min-h-[44px] rounded-xl bg-[var(--primary)] text-[#FFF9F2] text-xs font-semibold"
            >
              Đã có bản mới — Cập nhật ngay
            </button>
          ) : (
            <button
              type="button"
              disabled={checkingUpdate}
              onClick={() => void onCheckUpdate()}
              className="min-h-[40px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-semibold text-[var(--foreground)] flex items-center gap-1.5 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
              <span>{checkingUpdate ? 'Đang kiểm tra...' : 'Kiểm tra bản mới'}</span>
            </button>
          )}
        </div>
      </section>

      {/* Switch Family */}
      <section className="pt-2">
        <button
          type="button"
          onClick={() => {
            if (confirmLeave) {
              onLeaveFamily();
            } else {
              setConfirmLeave(true);
              window.setTimeout(() => setConfirmLeave(false), 4000);
            }
          }}
          className={`w-full min-h-[48px] rounded-2xl border text-sm font-semibold flex items-center justify-center gap-2 transition ${
            confirmLeave
              ? 'border-[var(--danger)] bg-[var(--danger)] text-[#FFF9F2]'
              : 'border-[var(--border)] bg-[var(--surface)] text-[var(--danger)]'
          }`}
        >
          <LogOut className="w-4 h-4" />
          <span>{confirmLeave ? 'Chạm lần nữa để rời gia đình trên máy này' : 'Đổi Mã Gia Đình'}</span>
        </button>
      </section>
    </div>
  );
};
