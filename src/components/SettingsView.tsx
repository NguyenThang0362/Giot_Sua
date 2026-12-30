import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { parseClampedInt, parseOptionalInterval, sanitizeNumericDraft } from '../lib/numberInput';
import {
  calculateAgeDetail,
  formatDateInputValue,
  formatMonthKeyVi,
  formatTime24,
  getEffectiveSchedule,
} from '../lib/time';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { FamilyDoc, MonthlyOverride, ThemeMode } from '../lib/types';
import { PWAInstallButton } from './PWAInstallButton';

interface Props {
  family: FamilyDoc;
  nowMs: number;
  themeMode: ThemeMode;
  onChangeTheme: (mode: ThemeMode) => void;
  buildId: string;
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

  const { isInstalled } = usePWAInstall();

  const [copied, setCopied] = useState(false);
  const [babyName, setBabyName] = useState(family.babyName);
  const [birthDate, setBirthDate] = useState(family.birthDate);
  const [nightStartDraft, setNightStartDraft] = useState(String(family.nightStartHour));
  const [nightEndDraft, setNightEndDraft] = useState(String(family.nightEndHour));
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState('');
  const profileDirtyRef = useRef(false);

  const [dailyTargetDraft, setDailyTargetDraft] = useState(String(schedule.dailyTargetMl));
  const [feedDayDraft, setFeedDayDraft] = useState(String(schedule.feedDayIntervalMin));
  const [feedNightDraft, setFeedNightDraft] = useState(String(schedule.feedNightIntervalMin));
  const [pumpDayDraft, setPumpDayDraft] = useState(String(schedule.pumpDayIntervalMin));
  const [pumpNightDraft, setPumpNightDraft] = useState(String(schedule.pumpNightIntervalMin));
  const [schedSaving, setSchedSaving] = useState(false);
  const [schedError, setSchedError] = useState('');
  const schedDirtyRef = useRef(false);

  const [newCaregiver, setNewCaregiver] = useState('');
  const [caregiverError, setCaregiverError] = useState('');
  const [confirmLeave, setConfirmLeave] = useState(false);
  const confirmLeaveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (confirmLeaveTimerRef.current) window.clearTimeout(confirmLeaveTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (profileDirtyRef.current) return;
    setBabyName(family.babyName);
    setBirthDate(family.birthDate);
    setNightStartDraft(String(family.nightStartHour));
    setNightEndDraft(String(family.nightEndHour));
  }, [family.babyName, family.birthDate, family.nightStartHour, family.nightEndHour]);

  useEffect(() => {
    if (schedDirtyRef.current) return;
    setDailyTargetDraft(String(schedule.dailyTargetMl));
    setFeedDayDraft(String(schedule.feedDayIntervalMin));
    setFeedNightDraft(String(schedule.feedNightIntervalMin));
    setPumpDayDraft(String(schedule.pumpDayIntervalMin));
    setPumpNightDraft(String(schedule.pumpNightIntervalMin));
  }, [
    schedule.dailyTargetMl,
    schedule.feedDayIntervalMin,
    schedule.feedNightIntervalMin,
    schedule.pumpDayIntervalMin,
    schedule.pumpNightIntervalMin,
  ]);

  const displayedNightStart = parseClampedInt(nightStartDraft, 0, 23, family.nightStartHour);
  const displayedNightEnd = parseClampedInt(nightEndDraft, 0, 23, family.nightEndHour);

  const handleCopyCode = async () => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(family.familyId);
      ok = true;
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = family.familyId;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
      document.body.removeChild(textarea);
    }
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError('');
    if (!babyName.trim()) {
      setProfileError('Vui lòng nhập tên gọi ở nhà của bé.');
      return;
    }
    if (!birthDate || birthDate > formatDateInputValue(nowMs)) {
      setProfileError('Ngày sinh không thể ở tương lai.');
      return;
    }
    const nextNightStart = parseClampedInt(nightStartDraft, 0, 23, family.nightStartHour);
    const nextNightEnd = parseClampedInt(nightEndDraft, 0, 23, family.nightEndHour);
    setNightStartDraft(String(nextNightStart));
    setNightEndDraft(String(nextNightEnd));
    setProfileSaving(true);
    try {
      await onUpdateProfile({
        babyName: babyName.trim().slice(0, MAX_BABY_NAME_LEN),
        birthDate,
        nightStartHour: nextNightStart,
        nightEndHour: nextNightEnd,
      });
      profileDirtyRef.current = false;
    } catch {
      setProfileError('Không thể lưu thông tin bé. Vui lòng thử lại.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSchedError('');
    const nextDailyTarget = parseClampedInt(
      dailyTargetDraft,
      100,
      3000,
      schedule.dailyTargetMl
    );
    const nextFeedDay = parseClampedInt(
      feedDayDraft,
      30,
      600,
      schedule.feedDayIntervalMin
    );
    const nextFeedNight = parseOptionalInterval(
      feedNightDraft,
      30,
      720,
      schedule.feedNightIntervalMin
    );
    const nextPumpDay = parseClampedInt(
      pumpDayDraft,
      30,
      600,
      schedule.pumpDayIntervalMin
    );
    const nextPumpNight = parseOptionalInterval(
      pumpNightDraft,
      30,
      720,
      schedule.pumpNightIntervalMin
    );
    setDailyTargetDraft(String(nextDailyTarget));
    setFeedDayDraft(String(nextFeedDay));
    setFeedNightDraft(String(nextFeedNight));
    setPumpDayDraft(String(nextPumpDay));
    setPumpNightDraft(String(nextPumpNight));
    setSchedSaving(true);
    try {
      await onSaveMonthlyOverride(schedule.monthKey, {
        dailyTargetMl: nextDailyTarget,
        feedDayIntervalMin: nextFeedDay,
        feedNightIntervalMin: nextFeedNight,
        pumpDayIntervalMin: nextPumpDay,
        pumpNightIntervalMin: nextPumpNight,
      });
      schedDirtyRef.current = false;
    } catch {
      setSchedError('Không thể lưu lịch gợi ý. Vui lòng thử lại.');
    } finally {
      setSchedSaving(false);
    }
  };

  const handleAddCaregiver = async () => {
    setCaregiverError('');
    const clean = newCaregiver.trim().slice(0, MAX_CAREGIVER_LEN);
    if (!clean || family.caregivers.length >= MAX_CAREGIVERS) return;
    if (family.caregivers.includes(clean)) {
      setNewCaregiver('');
      return;
    }
    try {
      await onUpdateProfile({ caregivers: [...family.caregivers, clean] });
      setNewCaregiver('');
    } catch {
      setCaregiverError('Không thể thêm người chăm bé. Vui lòng thử lại.');
    }
  };

  const handleRemoveCaregiver = async (name: string) => {
    setCaregiverError('');
    if (family.caregivers.length <= 1) return;
    try {
      await onUpdateProfile({
        caregivers: family.caregivers.filter((c) => c !== name),
      });
    } catch {
      setCaregiverError('Không thể xóa người chăm bé. Vui lòng thử lại.');
    }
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
            Đêm: {displayedNightStart}:00–{displayedNightEnd}:00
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
              onClick={async () => {
                setSchedError('');
                try {
                  await onClearMonthlyOverride(schedule.monthKey);
                  schedDirtyRef.current = false;
                } catch {
                  setSchedError('Không thể khôi phục gợi ý tự động. Vui lòng thử lại.');
                }
              }}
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
              onClick={async () => {
                setSchedError('');
                try {
                  await onSaveMonthlyOverride(schedule.monthKey, schedule.previousOverride!);
                  schedDirtyRef.current = false;
                } catch {
                  setSchedError('Không thể giữ lại mức chỉnh tay. Vui lòng thử lại.');
                }
              }}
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
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={dailyTargetDraft}
              onChange={(e) => {
                schedDirtyRef.current = true;
                setDailyTargetDraft(sanitizeNumericDraft(e.target.value));
              }}
              onBlur={() =>
                setDailyTargetDraft(
                  String(parseClampedInt(dailyTargetDraft, 100, 3000, schedule.dailyTargetMl))
                )
              }
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono-num text-sm"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-[var(--muted)]">Giãn cách bé bú ban ngày (phút)</span>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={feedDayDraft}
              onChange={(e) => {
                schedDirtyRef.current = true;
                setFeedDayDraft(sanitizeNumericDraft(e.target.value));
              }}
              onBlur={() =>
                setFeedDayDraft(
                  String(parseClampedInt(feedDayDraft, 30, 600, schedule.feedDayIntervalMin))
                )
              }
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono-num text-sm"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-[var(--muted)]">
              Giãn cách bé bú ban đêm (phút{feedNightDraft === '0' ? ' · nghỉ đêm' : ''})
            </span>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={feedNightDraft}
              onChange={(e) => {
                schedDirtyRef.current = true;
                setFeedNightDraft(sanitizeNumericDraft(e.target.value));
              }}
              onBlur={() =>
                setFeedNightDraft(
                  String(
                    parseOptionalInterval(
                      feedNightDraft,
                      30,
                      720,
                      schedule.feedNightIntervalMin
                    )
                  )
                )
              }
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono-num text-sm"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-[var(--muted)]">Giãn cách hút sữa ban ngày (phút)</span>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={pumpDayDraft}
              onChange={(e) => {
                schedDirtyRef.current = true;
                setPumpDayDraft(sanitizeNumericDraft(e.target.value));
              }}
              onBlur={() =>
                setPumpDayDraft(
                  String(parseClampedInt(pumpDayDraft, 30, 600, schedule.pumpDayIntervalMin))
                )
              }
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono-num text-sm"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-[var(--muted)]">
              Giãn cách hút sữa ban đêm (phút{pumpNightDraft === '0' ? ' · nghỉ đêm' : ''})
            </span>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={pumpNightDraft}
              onChange={(e) => {
                schedDirtyRef.current = true;
                setPumpNightDraft(sanitizeNumericDraft(e.target.value));
              }}
              onBlur={() =>
                setPumpNightDraft(
                  String(
                    parseOptionalInterval(
                      pumpNightDraft,
                      30,
                      720,
                      schedule.pumpNightIntervalMin
                    )
                  )
                )
              }
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono-num text-sm"
            />
          </label>
        </div>

        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Nhập <strong>0</strong> ở ô ban đêm nếu không hút hoặc không cho bé bú đêm (app sẽ tạm
          nghỉ nhắc đến sáng). Bảng gợi ý chỉ mang tính tham khảo khởi đầu.
        </p>

        {schedError && (
          <p className="text-xs text-[var(--danger)] bg-[var(--danger-soft)] rounded-xl px-3.5 py-2.5">
            {schedError}
          </p>
        )}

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
              onChange={(e) => {
                profileDirtyRef.current = true;
                setProfileError('');
                setBabyName(e.target.value);
              }}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-sm"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-[var(--muted)]">Ngày sinh ({age.label})</span>
            <input
              type="date"
              max={formatDateInputValue(nowMs)}
              value={birthDate}
              onChange={(e) => {
                profileDirtyRef.current = true;
                setProfileError('');
                setBirthDate(e.target.value);
              }}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono-num text-sm"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-[var(--muted)]">Bắt đầu nhịp đêm (giờ)</span>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={nightStartDraft}
              onChange={(e) => {
                profileDirtyRef.current = true;
                setNightStartDraft(sanitizeNumericDraft(e.target.value));
              }}
              onBlur={() =>
                setNightStartDraft(
                  String(parseClampedInt(nightStartDraft, 0, 23, family.nightStartHour))
                )
              }
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono-num text-sm"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-[var(--muted)]">Kết thúc nhịp đêm (giờ)</span>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={nightEndDraft}
              onChange={(e) => {
                profileDirtyRef.current = true;
                setNightEndDraft(sanitizeNumericDraft(e.target.value));
              }}
              onBlur={() =>
                setNightEndDraft(
                  String(parseClampedInt(nightEndDraft, 0, 23, family.nightEndHour))
                )
              }
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono-num text-sm"
            />
          </label>
        </div>
        {profileError && (
          <p className="text-xs text-[var(--danger)] bg-[var(--danger-soft)] rounded-xl px-3.5 py-2.5">
            {profileError}
          </p>
        )}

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
        {caregiverError && (
          <p className="text-xs text-[var(--danger)]">{caregiverError}</p>
        )}
      </section>

      {/* PWA Install & Auto-Update Info */}
      <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold">Cài đặt ứng dụng &amp; tự cập nhật</h2>
          <span className="text-xs text-[var(--muted)]">
            {isInstalled ? 'Chế độ App toàn màn hình' : 'Đang mở trong trình duyệt'}
          </span>
        </div>
        <PWAInstallButton variant="card" />
        {!isInstalled && (
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Nếu trước đây bạn từng thêm icon mà mở lên vẫn còn thanh địa chỉ, hãy xóa icon cũ và
            bấm <strong>Cài đặt ứng dụng</strong> từ Safari/Chrome để mở toàn màn hình như app thật.
          </p>
        )}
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
            Mỗi 15 phút khi mở app và ngay khi bạn quay lại app (hoặc có mạng lại), Giọt Sữa tự
            kiểm tra và nạp bản mới âm thầm — không gián đoạn lúc đang ghi cữ hay bấm giờ.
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
              if (confirmLeaveTimerRef.current) window.clearTimeout(confirmLeaveTimerRef.current);
              onLeaveFamily();
            } else {
              setConfirmLeave(true);
              if (confirmLeaveTimerRef.current) window.clearTimeout(confirmLeaveTimerRef.current);
              confirmLeaveTimerRef.current = window.setTimeout(() => setConfirmLeave(false), 4000);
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
