import type { FamilyDoc, MonthlyOverride } from './types';
import {
  CHILLED_SHELF_LIFE_HOURS,
  CHILLED_WARN_HOURS,
  DEFAULT_NIGHT_END_HOUR,
  DEFAULT_NIGHT_START_HOUR,
  FROZEN_SHELF_LIFE_DAYS,
  FROZEN_WARN_DAYS,
  THAWED_SHELF_LIFE_HOURS,
  getReferenceScheduleForMonths,
} from './constants';

export function pad2(n: number): string {
  return String(Math.floor(Math.abs(n))).padStart(2, '0');
}

export function getRealNowMs(serverOffsetMs = 0): number {
  return Date.now() + serverOffsetMs;
}

export function formatTime24(ms: number): string {
  const d = new Date(ms);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function formatDateShortVi(ms: number): string {
  const d = new Date(ms);
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`;
}

export function formatDateTimeShortVi(ms: number): string {
  return `${formatTime24(ms)} · ${formatDateShortVi(ms)}`;
}

export function formatDateInputValue(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function formatTimeInputValue(ms: number): string {
  const d = new Date(ms);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function getCurrentMonthKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

export function getPreviousMonthKey(ms: number): string {
  const d = new Date(ms);
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

export function formatMonthKeyVi(monthKey: string): string {
  const [y, m] = monthKey.split('-');
  if (!y || !m) return monthKey;
  return `tháng ${parseInt(m, 10)}/${y}`;
}

export function getDayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function getStartOfLocalDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function isNightHour(
  hour: number,
  nightStart = DEFAULT_NIGHT_START_HOUR,
  nightEnd = DEFAULT_NIGHT_END_HOUR
): boolean {
  if (nightStart === nightEnd) return false;
  if (nightStart > nightEnd) {
    return hour >= nightStart || hour < nightEnd;
  }
  return hour >= nightStart && hour < nightEnd;
}

export function isNightTimeMs(
  ms: number,
  nightStart = DEFAULT_NIGHT_START_HOUR,
  nightEnd = DEFAULT_NIGHT_END_HOUR
): boolean {
  return isNightHour(new Date(ms).getHours(), nightStart, nightEnd);
}

export function formatElapsedVi(elapsedMs: number): {
  primary: string;
  compact: string;
  isNegative: boolean;
} {
  const isNegative = elapsedMs < 0;
  const totalSec = Math.floor(Math.abs(elapsedMs) / 1000);
  const totalMin = Math.floor(totalSec / 60);
  const days = Math.floor(totalMin / (60 * 24));
  const hours = Math.floor((totalMin % (60 * 24)) / 60);
  const mins = totalMin % 60;

  if (days > 0) {
    return {
      primary: `${days}n ${hours}g`,
      compact: `${days}d ${hours}h`,
      isNegative,
    };
  }
  if (hours > 0) {
    return {
      primary: `${hours}g ${mins}p`,
      compact: `${hours}g ${mins}p`,
      isNegative,
    };
  }
  return {
    primary: `${mins} phút`,
    compact: `${mins}p`,
    isNegative,
  };
}

export function formatIntervalVi(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}p`;
  if (m === 0) return `${h}g`;
  return `${h}g${pad2(m)}`;
}

export function formatStopwatch(elapsedMs: number): string {
  const totalSec = Math.max(0, Math.floor(elapsedMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${pad2(mins)}:${pad2(secs)}`;
}

export function formatRelativeDayLabel(dayKey: string, nowMs: number): string {
  const todayKey = getDayKey(nowMs);
  if (dayKey === todayKey) return 'Hôm nay';
  const yesterdayKey = getDayKey(nowMs - 24 * 60 * 60 * 1000);
  if (dayKey === yesterdayKey) return 'Hôm qua';
  const parts = dayKey.split('-');
  if (parts.length !== 3) return dayKey;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function calculateAgeDetail(birthDate: string, nowMs: number): {
  months: number;
  days: number;
  label: string;
} {
  const match = birthDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return { months: 0, days: 0, label: 'Chưa rõ ngày sinh' };
  }
  const birth = new Date(
    parseInt(match[1], 10),
    parseInt(match[2], 10) - 1,
    parseInt(match[3], 10),
    0,
    0,
    0,
    0
  );
  const now = new Date(nowMs);
  if (birth.getTime() > now.getTime()) {
    return { months: 0, days: 0, label: '0 tháng 0 ngày tuổi' };
  }

  let months =
    (now.getFullYear() - birth.getFullYear()) * 12 +
    (now.getMonth() - birth.getMonth());
  let days = now.getDate() - birth.getDate();

  if (days < 0) {
    months -= 1;
    const prevMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0);
    days += prevMonthEnd.getDate();
  }
  if (months < 0) months = 0;

  if (months === 0) {
    return { months, days, label: `${days} ngày tuổi` };
  }
  return {
    months,
    days,
    label: days > 0 ? `${months} tháng ${days} ngày tuổi` : `${months} tháng tuổi`,
  };
}

export interface EffectiveSchedule extends MonthlyOverride {
  source: 'auto' | 'manual';
  monthKey: string;
  ageMonths: number;
  referenceLabel: string;
  hasPreviousMonthOverride: boolean;
  previousMonthKey: string;
  previousOverride?: MonthlyOverride;
}

export function getEffectiveSchedule(family: FamilyDoc, nowMs: number): EffectiveSchedule {
  const age = calculateAgeDetail(family.birthDate, nowMs);
  const ref = getReferenceScheduleForMonths(age.months);
  const monthKey = getCurrentMonthKey(nowMs);
  const prevMonthKey = getPreviousMonthKey(nowMs);
  const currentOverride = family.monthlyOverrides?.[monthKey];
  const prevOverride = family.monthlyOverrides?.[prevMonthKey];

  if (
    currentOverride &&
    typeof currentOverride.dailyTargetMl === 'number' &&
    typeof currentOverride.feedDayIntervalMin === 'number' &&
    typeof currentOverride.feedNightIntervalMin === 'number' &&
    typeof currentOverride.pumpDayIntervalMin === 'number' &&
    typeof currentOverride.pumpNightIntervalMin === 'number'
  ) {
    return {
      dailyTargetMl: currentOverride.dailyTargetMl,
      feedDayIntervalMin: currentOverride.feedDayIntervalMin,
      feedNightIntervalMin: currentOverride.feedNightIntervalMin,
      pumpDayIntervalMin: currentOverride.pumpDayIntervalMin,
      pumpNightIntervalMin: currentOverride.pumpNightIntervalMin,
      source: 'manual',
      monthKey,
      ageMonths: age.months,
      referenceLabel: ref.label,
      hasPreviousMonthOverride: false,
      previousMonthKey: prevMonthKey,
    };
  }

  return {
    dailyTargetMl: ref.dailyTargetMl,
    feedDayIntervalMin: ref.feedDayIntervalMin,
    feedNightIntervalMin: ref.feedNightIntervalMin,
    pumpDayIntervalMin: ref.pumpDayIntervalMin,
    pumpNightIntervalMin: ref.pumpNightIntervalMin,
    source: 'auto',
    monthKey,
    ageMonths: age.months,
    referenceLabel: ref.label,
    hasPreviousMonthOverride: Boolean(prevOverride),
    previousMonthKey: prevMonthKey,
    previousOverride: prevOverride,
  };
}

export interface NextDueInfo {
  dueAtMs: number;
  intervalMin: number;
  rhythm: 'day' | 'night';
  remainingMs: number;
  isOverdue: boolean;
  isNightOff: boolean;
  dueTimeLabel: string;
}

function getNextMorningMs(refMs: number, nightEndHour: number): number {
  const d = new Date(refMs);
  d.setHours(nightEndHour, 0, 0, 0);
  if (d.getTime() <= refMs) {
    d.setDate(d.getDate() + 1);
  }
  return d.getTime();
}

/**
 * Dự kiến cữ tiếp theo thuần toán học từ mốc thời gian thật của cữ gần nhất:
 * - Cữ thực hiện trong khung giờ đêm -> dùng giãn cách đêm
 * - Nếu giãn cách đêm = 0 (nghỉ đêm) -> không nhắc trong khung đêm, hẹn sáng hôm sau
 * - Cữ thực hiện trong khung giờ ngày -> dùng giãn cách ngày
 */
export function computeNextDue(
  lastHappenedAtMs: number,
  nowMs: number,
  dayIntervalMin: number,
  nightIntervalMin: number,
  nightStartHour: number,
  nightEndHour: number
): NextDueInfo {
  const wasNight = isNightTimeMs(lastHappenedAtMs, nightStartHour, nightEndHour);

  if (nightIntervalMin <= 0) {
    const dayDueAtMs = lastHappenedAtMs + dayIntervalMin * 60 * 1000;
    const dueFallsInNight = isNightTimeMs(dayDueAtMs, nightStartHour, nightEndHour);
    if (wasNight || dueFallsInNight) {
      const morningMs = getNextMorningMs(
        wasNight ? lastHappenedAtMs : dayDueAtMs,
        nightEndHour
      );
      const remainingMs = morningMs - nowMs;
      return {
        dueAtMs: morningMs,
        intervalMin: 0,
        rhythm: 'night',
        remainingMs,
        isOverdue: remainingMs <= 0,
        isNightOff: true,
        dueTimeLabel: formatTime24(morningMs),
      };
    }
  }

  const intervalMin = wasNight ? nightIntervalMin : dayIntervalMin;
  const dueAtMs = lastHappenedAtMs + intervalMin * 60 * 1000;
  const remainingMs = dueAtMs - nowMs;

  return {
    dueAtMs,
    intervalMin,
    rhythm: wasNight ? 'night' : 'day',
    remainingMs,
    isOverdue: remainingMs <= 0,
    isNightOff: false,
    dueTimeLabel: formatTime24(dueAtMs),
  };
}

export type StashExpiryState = 'fresh' | 'soon' | 'expired';

export function getStashExpiryInfo(
  bag: { storage: 'chilled' | 'frozen'; pumpedAt: number; thawedAt: number },
  nowMs: number
): {
  state: StashExpiryState;
  label: string;
  remainingText: string;
} {
  if (bag.storage === 'chilled') {
    if (bag.thawedAt > 0) {
      const expiresAt = bag.thawedAt + THAWED_SHELF_LIFE_HOURS * 3600 * 1000;
      const remHours = (expiresAt - nowMs) / (3600 * 1000);
      if (remHours <= 0) {
        return {
          state: 'expired',
          label: 'Đã quá 24g rã đông',
          remainingText: 'Quá hạn',
        };
      }
      if (remHours <= 6) {
        return {
          state: 'soon',
          label: `Rã đông · còn ${Math.ceil(remHours)}g`,
          remainingText: `Còn ${Math.ceil(remHours)}g`,
        };
      }
      return {
        state: 'fresh',
        label: `Rã đông · còn ${Math.ceil(remHours)}g`,
        remainingText: `Còn ${Math.ceil(remHours)}g`,
      };
    }

    const ageHours = (nowMs - bag.pumpedAt) / (3600 * 1000);
    const remHours = CHILLED_SHELF_LIFE_HOURS - ageHours;
    if (remHours <= 0) {
      return {
        state: 'expired',
        label: 'Quá 4 ngày ngăn mát',
        remainingText: 'Quá hạn',
      };
    }
    if (ageHours >= CHILLED_WARN_HOURS) {
      return {
        state: 'soon',
        label: `Ưu tiên dùng · còn ${Math.ceil(remHours)}g`,
        remainingText: `Còn ${Math.ceil(remHours)}g`,
      };
    }
    const remDays = Math.floor(remHours / 24);
    const remH = Math.floor(remHours % 24);
    return {
      state: 'fresh',
      label: remDays > 0 ? `Còn ${remDays}n ${remH}g` : `Còn ${Math.max(1, remH)}g`,
      remainingText: remDays > 0 ? `${remDays}n ${remH}g` : `${Math.max(1, remH)}g`,
    };
  }

  // Frozen
  const ageDays = (nowMs - bag.pumpedAt) / (24 * 3600 * 1000);
  const remDays = FROZEN_SHELF_LIFE_DAYS - ageDays;
  if (remDays <= 0) {
    return {
      state: 'expired',
      label: 'Quá 6 tháng ngăn đông',
      remainingText: 'Quá hạn',
    };
  }
  if (ageDays >= FROZEN_WARN_DAYS) {
    return {
      state: 'soon',
      label: `Nên rã đông · còn ${Math.ceil(remDays)} ngày`,
      remainingText: `Còn ${Math.ceil(remDays)}n`,
    };
  }
  const remMonths = Math.floor(remDays / 30);
  const leftDays = Math.round(remDays % 30);
  return {
    state: 'fresh',
    label: remMonths > 0 ? `Còn ${remMonths} th ${leftDays}n` : `Còn ${Math.max(1, Math.floor(remDays))} ngày`,
    remainingText: remMonths > 0 ? `${remMonths}th ${leftDays}n` : `${Math.max(1, Math.floor(remDays))}n`,
  };
}

const DIRECT_REMIND_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Nhắc "Chưa ghi phút" cho cữ ti mẹ trực tiếp (0 phút) chỉ trong vòng 24 giờ
 * kể từ lúc nhập (và không nhắc lại với các cữ lịch sử cũ đã qua 24 giờ).
 */
export function shouldRemindDirectDuration(
  log: {
    type: string;
    durationMin: number;
    happenedAt: number;
    createdAt?: { toMillis: () => number } | null;
  },
  nowMs: number
): boolean {
  if (log.type !== 'feed_direct' || log.durationMin > 0) return false;
  if (nowMs - log.happenedAt >= DIRECT_REMIND_WINDOW_MS) return false;
  const createdMs = log.createdAt && typeof log.createdAt.toMillis === 'function'
    ? log.createdAt.toMillis()
    : null;
  if (createdMs !== null && nowMs - createdMs >= DIRECT_REMIND_WINDOW_MS) return false;
  return true;
}

