import React, { useMemo, useState } from 'react';
import {
  Baby,
  Clock,
  Droplets,
  Moon,
  Sun,
  Snowflake,
  Thermometer,
  ChevronRight,
  Timer,
} from 'lucide-react';
import type { ActiveDirectTimer, CareLog, FamilyDoc, StashBag } from '../lib/types';
import {
  buildStashBySourceLogId,
  getBagOriginalMl,
  getBagRemainingMl,
  getPumpLogDisplayFromStash,
  isBagOpenPartial,
} from '../lib/stash';
import {
  calculateAgeDetail,
  computeNextDue,
  formatElapsedVi,
  formatIntervalVi,
  formatMonthKeyVi,
  formatStopwatch,
  formatTime24,
  getEffectiveSchedule,
  getStartOfLocalDay,
  shouldRemindDirectDuration,
} from '../lib/time';

interface Props {
  family: FamilyDoc;
  logs: CareLog[];
  stash: StashBag[];
  nowMs: number;
  activeTimer: ActiveDirectTimer | null;
  onOpenQuickLog: (initialType: 'feed_bottle' | 'feed_direct' | 'pump') => void;
  onEditLog: (log: CareLog) => void;
  onOpenStash: () => void;
  onOpenHistory: () => void;
  onOpenSettings: () => void;
}

const SOURCE_LABELS: Record<CareLog['milkSource'], string> = {
  fresh: 'Sữa mẹ tươi',
  chilled: 'Trữ mát',
  frozen: 'Trữ đông',
  formula: 'Công thức',
};

const SIDE_LABELS: Record<CareLog['side'], string> = {
  left: 'Bên trái',
  right: 'Bên phải',
  both: 'Hai bên',
};

export const DashboardView: React.FC<Props> = ({
  family,
  logs,
  stash,
  nowMs,
  activeTimer,
  onOpenQuickLog,
  onEditLog,
  onOpenStash,
  onOpenHistory,
  onOpenSettings,
}) => {
  const [balanceWindow, setBalanceWindow] = useState<'today' | '24h'>('today');
  const stashBySourceLogId = useMemo(() => buildStashBySourceLogId(stash), [stash]);

  const age = useMemo(
    () => calculateAgeDetail(family.birthDate, nowMs),
    [family.birthDate, nowMs]
  );
  const schedule = useMemo(() => getEffectiveSchedule(family, nowMs), [family, nowMs]);

  const lastFeed = useMemo(
    () => logs.find((l) => l.type === 'feed_bottle' || l.type === 'feed_direct') || null,
    [logs]
  );
  const lastPump = useMemo(() => logs.find((l) => l.type === 'pump') || null, [logs]);

  const feedDue = useMemo(
    () =>
      lastFeed
        ? computeNextDue(
            lastFeed.happenedAt,
            nowMs,
            schedule.feedDayIntervalMin,
            schedule.feedNightIntervalMin,
            family.nightStartHour,
            family.nightEndHour
          )
        : null,
    [lastFeed, nowMs, schedule, family.nightStartHour, family.nightEndHour]
  );

  const pumpDue = useMemo(
    () =>
      lastPump
        ? computeNextDue(
            lastPump.happenedAt,
            nowMs,
            schedule.pumpDayIntervalMin,
            schedule.pumpNightIntervalMin,
            family.nightStartHour,
            family.nightEndHour
          )
        : null,
    [lastPump, nowMs, schedule, family.nightStartHour, family.nightEndHour]
  );

  const balance = useMemo(() => {
    const cutoff =
      balanceWindow === 'today'
        ? getStartOfLocalDay(nowMs)
        : nowMs - 24 * 60 * 60 * 1000;

    let pumpedMl = 0;
    let pumpedHasUnknown = false;
    let pumpCount = 0;
    let fedBreastMilkMl = 0;
    let breastMilkBottleCount = 0;
    let fedFormulaMl = 0;
    let formulaCount = 0;
    let bottleCount = 0;
    let directCount = 0;
    let directMin = 0;

    for (const log of logs) {
      if (log.happenedAt < cutoff || log.happenedAt > nowMs + 5 * 60 * 1000) continue;
      if (log.type === 'pump') {
        const info = getPumpLogDisplayFromStash(log, stashBySourceLogId);
        pumpedMl += info.knownMl;
        if (info.hasUnknownRemainder) pumpedHasUnknown = true;
        pumpCount += 1;
      } else if (log.type === 'feed_bottle') {
        bottleCount += 1;
        if (log.milkSource === 'formula') {
          fedFormulaMl += log.amountMl;
          formulaCount += 1;
        } else {
          fedBreastMilkMl += log.amountMl;
          breastMilkBottleCount += 1;
        }
      } else if (log.type === 'feed_direct') {
        directCount += 1;
        directMin += log.durationMin;
      }
    }

    const totalBottleMl = fedBreastMilkMl + fedFormulaMl;
    const netBreastMilkMl = pumpedMl - fedBreastMilkMl;
    const targetProgress =
      schedule.dailyTargetMl > 0
        ? Math.min(100, Math.round((totalBottleMl / schedule.dailyTargetMl) * 100))
        : 0;
    const pumpProgress =
      schedule.dailyTargetMl > 0
        ? Math.min(100, Math.round((pumpedMl / schedule.dailyTargetMl) * 100))
        : 0;

    return {
      pumpedMl,
      pumpedHasUnknown,
      pumpCount,
      fedBreastMilkMl,
      breastMilkBottleCount,
      fedFormulaMl,
      formulaCount,
      totalBottleMl,
      bottleCount,
      directCount,
      directMin,
      netBreastMilkMl,
      targetProgress,
      pumpProgress,
    };
  }, [logs, stashBySourceLogId, balanceWindow, nowMs, schedule.dailyTargetMl]);

  const stashSummary = useMemo(() => {
    let chilledMl = 0;
    let chilledBags = 0;
    let chilledUnmeasured = 0;
    let chilledOpenUnknown = 0;
    let frozenMl = 0;
    let frozenBags = 0;
    let frozenUnmeasured = 0;
    let frozenOpenUnknown = 0;
    for (const b of stash) {
      if (b.status !== 'available') continue;
      const orig = getBagOriginalMl(b);
      const rem = getBagRemainingMl(b);
      const isOpenUnknown = isBagOpenPartial(b) && orig === 0;
      if (b.storage === 'chilled') {
        chilledMl += rem;
        chilledBags += 1;
        if (isOpenUnknown) chilledOpenUnknown += 1;
        else if (orig === 0) chilledUnmeasured += 1;
      } else {
        frozenMl += rem;
        frozenBags += 1;
        if (isOpenUnknown) frozenOpenUnknown += 1;
        else if (orig === 0) frozenUnmeasured += 1;
      }
    }
    return {
      chilledMl,
      chilledBags,
      chilledUnmeasured,
      chilledOpenUnknown,
      frozenMl,
      frozenBags,
      frozenUnmeasured,
      frozenOpenUnknown,
    };
  }, [stash]);

  const recentLogs = useMemo(() => logs.slice(0, 6), [logs]);

  return (
    <div className="space-y-4 pb-6">
      {/* Compact greeting & real-time age/clock metadata */}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-[var(--foreground)]">
            {family.babyName}
          </h1>
          <p className="text-xs text-[var(--muted)] mt-0.5 flex flex-wrap items-center gap-x-1.5">
            <span>{age.label}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">{formatTime24(nowMs)}</span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={onOpenSettings}
              className="hover:text-[var(--foreground)] underline decoration-[var(--border)] underline-offset-2 transition"
            >
              {schedule.source === 'manual'
                ? `Chỉnh tay ${formatMonthKeyVi(schedule.monthKey)}`
                : `Gợi ý ${schedule.ageMonths} tháng`}
            </button>
          </p>
        </div>

        {activeTimer && (
          <button
            type="button"
            onClick={() => onOpenQuickLog('feed_direct')}
            className="min-h-[34px] px-3 rounded-lg bg-[var(--primary-soft)] text-[var(--primary)] text-xs font-semibold flex items-center gap-1.5 hover:opacity-90 transition whitespace-nowrap shrink-0"
          >
            <Timer className="w-3.5 h-3.5 shrink-0" />
            <span>{SIDE_LABELS[activeTimer.side]}</span>
            <span className="font-mono-num font-bold">
              {formatStopwatch(nowMs - activeTimer.startedAtMs)}
            </span>
          </button>
        )}
      </div>

      {/* HERO: 2 Real-Time Clocks (side-by-side even on mobile!) */}
      <section className="grid grid-cols-2 gap-2.5 sm:gap-4">
        {/* Clock 1: Baby Last Feed */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onOpenQuickLog('feed_bottle')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenQuickLog('feed_bottle');
            }
          }}
          className="text-left rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-5 cursor-pointer hover:border-[var(--primary)]/50 transition flex flex-col justify-between min-h-[132px] sm:min-h-[156px]"
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-xs sm:text-sm font-semibold text-[var(--primary)] flex items-center gap-1.5 truncate">
              <Baby className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="truncate">Bé vừa bú</span>
            </span>
            {lastFeed && (
              <span className="text-[11px] font-mono-num text-[var(--muted)] shrink-0">
                {formatTime24(lastFeed.happenedAt)}
              </span>
            )}
          </div>

          {lastFeed && feedDue ? (
            <>
              <div className="my-2">
                <p className="font-mono-num text-[22px] sm:text-3xl font-semibold tracking-tight leading-tight text-[var(--foreground)]">
                  {formatElapsedVi(nowMs - lastFeed.happenedAt).primary}
                  <span className="font-sans text-[11px] sm:text-xs font-normal text-[var(--muted)] ml-1 whitespace-nowrap">
                    trước
                  </span>
                </p>
                <p className="text-[11px] sm:text-xs text-[var(--muted)] mt-1.5 truncate">
                  {lastFeed.type === 'feed_direct' ? (
                    lastFeed.durationMin > 0 ? (
                      `${SIDE_LABELS[lastFeed.side]} · ${lastFeed.durationMin}p`
                    ) : shouldRemindDirectDuration(lastFeed, nowMs) ? (
                      <>
                        {SIDE_LABELS[lastFeed.side]} ·{' '}
                        <span className="text-[var(--warning)] font-medium">Chưa ghi phút</span>
                      </>
                    ) : (
                      SIDE_LABELS[lastFeed.side]
                    )
                  ) : (
                    `${lastFeed.amountMl}ml · ${SOURCE_LABELS[lastFeed.milkSource]}`
                  )}
                </p>
              </div>
              <div className="pt-2 border-t border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-0.5 sm:gap-2 text-[11px] sm:text-xs">
                <span className="flex items-center gap-1 text-[var(--muted)] truncate">
                  {feedDue.isNightOff && feedDue.isOverdue ? (
                    <Sun className="w-3 h-3 text-[var(--primary)] shrink-0" />
                  ) : feedDue.rhythm === 'night' ? (
                    <Moon className="w-3 h-3 text-[var(--primary)] shrink-0" />
                  ) : (
                    <Sun className="w-3 h-3 text-[var(--primary)] shrink-0" />
                  )}
                  <span className="truncate">
                    {feedDue.isNightOff ? (
                      feedDue.isOverdue ? (
                        <>
                          Từ{' '}
                          <strong className="font-mono-num text-[var(--foreground)]">
                            {feedDue.dueTimeLabel}
                          </strong>
                        </>
                      ) : (
                        <>
                          Nghỉ đêm ·{' '}
                          <strong className="font-mono-num text-[var(--foreground)]">
                            {feedDue.dueTimeLabel}
                          </strong>
                        </>
                      )
                    ) : (
                      <>
                        Tới{' '}
                        <strong className="font-mono-num text-[var(--foreground)]">
                          {feedDue.dueTimeLabel}
                        </strong>{' '}
                        <span className="hidden sm:inline">
                          ({feedDue.rhythm === 'night' ? 'đêm' : 'ngày'} · +
                          {formatIntervalVi(feedDue.intervalMin)})
                        </span>
                      </>
                    )}
                  </span>
                </span>
                <span
                  className={`font-mono-num font-semibold whitespace-nowrap ${
                    feedDue.isNightOff && !feedDue.isOverdue
                      ? 'text-[var(--muted)]'
                      : feedDue.isOverdue
                      ? 'text-[var(--warning)]'
                      : 'text-[var(--success)]'
                  }`}
                >
                  {feedDue.isNightOff && !feedDue.isOverdue
                    ? 'Tạm nghỉ'
                    : feedDue.isOverdue
                    ? `Quá ${formatElapsedVi(feedDue.remainingMs).compact}`
                    : `Còn ${formatElapsedVi(feedDue.remainingMs).compact}`}
                </span>
              </div>
            </>
          ) : (
            <div className="my-2 space-y-1">
              <p className="font-display text-sm sm:text-lg font-bold text-[var(--foreground)]">
                Chưa có cữ bú
              </p>
              <p className="text-[11px] sm:text-xs text-[var(--muted)] leading-snug">
                Chạm để ghi cữ đầu tiên.
              </p>
            </div>
          )}
        </div>

        {/* Clock 2: Mom Last Pump */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onOpenQuickLog('pump')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenQuickLog('pump');
            }
          }}
          className="text-left rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-5 cursor-pointer hover:border-[var(--accent)]/50 transition flex flex-col justify-between min-h-[132px] sm:min-h-[156px]"
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-xs sm:text-sm font-semibold text-[var(--accent)] flex items-center gap-1.5 truncate">
              <Droplets className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="truncate">Mẹ vừa hút</span>
            </span>
            {lastPump && (
              <span className="text-[11px] font-mono-num text-[var(--muted)] shrink-0">
                {formatTime24(lastPump.happenedAt)}
              </span>
            )}
          </div>

          {lastPump && pumpDue ? (
            <>
              <div className="my-2">
                <p className="font-mono-num text-[22px] sm:text-3xl font-semibold tracking-tight leading-tight text-[var(--foreground)]">
                  {formatElapsedVi(nowMs - lastPump.happenedAt).primary}
                  <span className="font-sans text-[11px] sm:text-xs font-normal text-[var(--muted)] ml-1 whitespace-nowrap">
                    trước
                  </span>
                </p>
                <p className="text-[11px] sm:text-xs text-[var(--muted)] mt-1.5 truncate">
                  {lastPump.amountMl === 0 ? (
                    <span className="text-[var(--warning)] font-medium">Chưa ghi ml</span>
                  ) : (
                    <span>{lastPump.amountMl}ml</span>
                  )}
                  {lastPump.leftMl > 0 || lastPump.rightMl > 0 ? (
                    <span>
                      {' '}
                      (T{lastPump.leftMl}·P{lastPump.rightMl})
                    </span>
                  ) : lastPump.durationMin > 0 ? (
                    <span> · {lastPump.durationMin}p</span>
                  ) : null}
                </p>
              </div>
              <div className="pt-2 border-t border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-0.5 sm:gap-2 text-[11px] sm:text-xs">
                <span className="flex items-center gap-1 text-[var(--muted)] truncate">
                  {pumpDue.isNightOff && pumpDue.isOverdue ? (
                    <Sun className="w-3 h-3 text-[var(--accent)] shrink-0" />
                  ) : pumpDue.rhythm === 'night' ? (
                    <Moon className="w-3 h-3 text-[var(--accent)] shrink-0" />
                  ) : (
                    <Sun className="w-3 h-3 text-[var(--accent)] shrink-0" />
                  )}
                  <span className="truncate">
                    {pumpDue.isNightOff ? (
                      pumpDue.isOverdue ? (
                        <>
                          Từ{' '}
                          <strong className="font-mono-num text-[var(--foreground)]">
                            {pumpDue.dueTimeLabel}
                          </strong>
                        </>
                      ) : (
                        <>
                          Nghỉ đêm ·{' '}
                          <strong className="font-mono-num text-[var(--foreground)]">
                            {pumpDue.dueTimeLabel}
                          </strong>
                        </>
                      )
                    ) : (
                      <>
                        Tới{' '}
                        <strong className="font-mono-num text-[var(--foreground)]">
                          {pumpDue.dueTimeLabel}
                        </strong>{' '}
                        <span className="hidden sm:inline">
                          ({pumpDue.rhythm === 'night' ? 'đêm' : 'ngày'} · +
                          {formatIntervalVi(pumpDue.intervalMin)})
                        </span>
                      </>
                    )}
                  </span>
                </span>
                <span
                  className={`font-mono-num font-semibold whitespace-nowrap ${
                    pumpDue.isNightOff && !pumpDue.isOverdue
                      ? 'text-[var(--muted)]'
                      : pumpDue.isOverdue
                      ? 'text-[var(--warning)]'
                      : 'text-[var(--success)]'
                  }`}
                >
                  {pumpDue.isNightOff && !pumpDue.isOverdue
                    ? 'Tạm nghỉ'
                    : pumpDue.isOverdue
                    ? `Quá ${formatElapsedVi(pumpDue.remainingMs).compact}`
                    : `Còn ${formatElapsedVi(pumpDue.remainingMs).compact}`}
                </span>
              </div>
            </>
          ) : (
            <div className="my-2 space-y-1">
              <p className="font-display text-sm sm:text-lg font-bold text-[var(--foreground)]">
                Chưa có cữ hút
              </p>
              <p className="text-[11px] sm:text-xs text-[var(--muted)] leading-snug">
                Chạm để ghi cữ đầu tiên.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Mobile Primary Quick Actions (compact, thumb-ready) */}
      <section className="lg:hidden grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => onOpenQuickLog('feed_bottle')}
          className="min-h-[46px] px-3 rounded-xl bg-[var(--primary)] text-[#FFF9F2] text-sm font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition whitespace-nowrap"
        >
          <Baby className="w-4 h-4 shrink-0" />
          <span>Ghi Bé Bú</span>
        </button>
        <button
          type="button"
          onClick={() => onOpenQuickLog('pump')}
          className="min-h-[46px] px-3 rounded-xl bg-[var(--accent)] text-[#FFF9F2] text-sm font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition whitespace-nowrap"
        >
          <Droplets className="w-4 h-4 shrink-0" />
          <span>Ghi Hút Sữa</span>
        </button>
      </section>

      {/* Desktop 2-column split: Milk Balance + Stash Overview */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
        {/* Milk Balance */}
        <div className="lg:col-span-8 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm sm:text-base font-bold text-[var(--foreground)]">
                Cân bằng sữa mẹ
              </h2>
              <p className="text-[11px] sm:text-xs text-[var(--muted)]">
                Mục tiêu:{' '}
                <span className="font-mono-num text-[var(--foreground)] font-medium">
                  {schedule.dailyTargetMl} ml
                </span>
                /ngày
              </p>
            </div>

            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[var(--surface-subtle)]">
              <button
                type="button"
                onClick={() => setBalanceWindow('today')}
                className={`min-h-[30px] px-2.5 rounded-md text-xs font-semibold transition whitespace-nowrap ${
                  balanceWindow === 'today'
                    ? 'bg-[var(--surface)] text-[var(--foreground)] shadow-sm'
                    : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                }`}
              >
                Hôm nay
              </button>
              <button
                type="button"
                onClick={() => setBalanceWindow('24h')}
                className={`min-h-[30px] px-2.5 rounded-md text-xs font-semibold transition whitespace-nowrap ${
                  balanceWindow === '24h'
                    ? 'bg-[var(--surface)] text-[var(--foreground)] shadow-sm'
                    : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                }`}
              >
                24h qua
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-4">
            <div>
              <p className="text-[11px] text-[var(--muted)]">Sữa mẹ hút</p>
              <p
                className={`font-mono-num text-lg sm:text-2xl font-semibold mt-0.5 ${
                  balance.pumpedHasUnknown ? 'text-[var(--warning)]' : 'text-[var(--accent)]'
                }`}
              >
                {balance.pumpedHasUnknown ? `${balance.pumpedMl}+?` : balance.pumpedMl}
                <span className="text-[11px] font-normal text-[var(--muted)] ml-0.5">ml</span>
              </p>
              <p className="text-[11px] text-[var(--muted)]">{balance.pumpCount} cữ</p>
            </div>

            <div>
              <p className="text-[11px] text-[var(--muted)]">Sữa mẹ (bình)</p>
              <p className="font-mono-num text-lg sm:text-2xl font-semibold text-[var(--primary)] mt-0.5">
                {balance.fedBreastMilkMl}
                <span className="text-[11px] font-normal text-[var(--muted)] ml-0.5">ml</span>
              </p>
              <p className="text-[11px] text-[var(--muted)]">
                {balance.breastMilkBottleCount} cữ bình
              </p>
            </div>

            <div>
              <p className="text-[11px] text-[var(--muted)]">Sữa công thức</p>
              <p className="font-mono-num text-lg sm:text-2xl font-semibold text-[var(--foreground)] mt-0.5">
                {balance.fedFormulaMl}
                <span className="text-[11px] font-normal text-[var(--muted)] ml-0.5">ml</span>
              </p>
              <p className="text-[11px] text-[var(--muted)]">{balance.formulaCount} cữ bình</p>
            </div>
          </div>

          {/* Progress Bars */}
          <div className="space-y-2 pt-0.5">
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-[var(--muted)]">
                <span>Sữa hút / mục tiêu</span>
                <span className="font-mono-num">{balance.pumpProgress}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                  style={{ width: `${balance.pumpProgress}%` }}
                />
              </div>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-[var(--muted)]">
                <span>
                  Tổng bé bú bình
                  {balance.bottleCount > 0 ? ` (${balance.bottleCount} cữ)` : ''}
                </span>
                <span className="font-mono-num">
                  {balance.totalBottleMl} / {schedule.dailyTargetMl} ml
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
                  style={{ width: `${balance.targetProgress}%` }}
                />
              </div>
            </div>
          </div>

          {/* Direct nursing + honest breast-milk balance (only when pumping is logged) */}
          <div className="pt-2.5 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-[var(--muted)]">
            <span>
              Ti mẹ trực tiếp:{' '}
              <strong className="font-mono-num text-[var(--foreground)]">
                {balance.directMin > 0
                  ? `${balance.directCount} cữ · ${balance.directMin}p`
                  : `${balance.directCount} cữ`}
              </strong>
            </span>
            {balance.pumpedMl > 0 && (
              <span>
                Hút trừ sữa mẹ (bình):{' '}
                <strong
                  className={`font-mono-num font-semibold ${
                    balance.netBreastMilkMl >= 0
                      ? 'text-[var(--success)]'
                      : 'text-[var(--warning)]'
                  }`}
                >
                  {balance.netBreastMilkMl >= 0
                    ? `Dư +${balance.netBreastMilkMl} ml${balance.pumpedHasUnknown ? ' (+ ?)' : ''}`
                    : `Hụt ${Math.abs(balance.netBreastMilkMl)} ml${balance.pumpedHasUnknown ? ' (+ ?)' : ''}`}
                </strong>
              </span>
            )}
          </div>
        </div>

        {/* Stash Snapshot Card */}
        <button
          type="button"
          onClick={onOpenStash}
          className="lg:col-span-4 text-left rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 hover:border-[var(--primary)]/50 transition flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between w-full">
            <h2 className="font-display text-sm sm:text-base font-bold text-[var(--foreground)]">
              Kho sữa hiện có
            </h2>
            <ChevronRight className="w-4 h-4 text-[var(--muted)]" />
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-1 gap-3 w-full">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs sm:text-sm text-[var(--foreground)]">
                <Thermometer className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" />
                <span>Mát</span>
              </span>
              <span className="text-right">
                <span className="font-mono-num text-base font-semibold text-[var(--foreground)]">
                  {stashSummary.chilledMl} ml
                </span>
                <span className="block text-[11px] text-[var(--muted)]">
                  {stashSummary.chilledBags} túi
                  {stashSummary.chilledOpenUnknown > 0 && (
                    <span className="text-[var(--warning)]">
                      {' '}
                      · {stashSummary.chilledOpenUnknown} đang dở (+ ?)
                    </span>
                  )}
                  {stashSummary.chilledUnmeasured > 0 && (
                    <span className="text-[var(--warning)]">
                      {' '}
                      · {stashSummary.chilledUnmeasured} chưa ghi ml
                    </span>
                  )}
                </span>
              </span>
            </div>

            <div className="hidden lg:block border-t border-[var(--border)]" />

            <div className="flex items-center justify-between gap-2 lg:pl-0 pl-3 lg:border-l-0 border-l border-[var(--border)]">
              <span className="flex items-center gap-1.5 text-xs sm:text-sm text-[var(--foreground)]">
                <Snowflake className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                <span>Đông</span>
              </span>
              <span className="text-right">
                <span className="font-mono-num text-base font-semibold text-[var(--foreground)]">
                  {stashSummary.frozenMl} ml
                </span>
                <span className="block text-[11px] text-[var(--muted)]">
                  {stashSummary.frozenBags} túi
                  {stashSummary.frozenOpenUnknown > 0 && (
                    <span className="text-[var(--warning)]">
                      {' '}
                      · {stashSummary.frozenOpenUnknown} đang dở (+ ?)
                    </span>
                  )}
                  {stashSummary.frozenUnmeasured > 0 && (
                    <span className="text-[var(--warning)]">
                      {' '}
                      · {stashSummary.frozenUnmeasured} chưa ghi ml
                    </span>
                  )}
                </span>
              </span>
            </div>
          </div>
        </button>
      </section>

      {/* Recent Real Logs */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
        <div className="px-4 py-3 flex items-center justify-between border-b border-[var(--border)]">
          <h2 className="font-display text-sm sm:text-base font-bold text-[var(--foreground)]">
            Các cữ gần đây
          </h2>
          {logs.length > 0 && (
            <button
              type="button"
              onClick={onOpenHistory}
              className="text-xs font-semibold text-[var(--primary)] hover:opacity-80 flex items-center gap-0.5 whitespace-nowrap"
            >
              <span>Xem tất cả</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {recentLogs.length === 0 ? (
          <div className="px-5 py-7 text-center space-y-1.5">
            <Clock className="w-5 h-5 text-[var(--muted)] mx-auto opacity-60" />
            <p className="text-xs sm:text-sm font-medium text-[var(--foreground)]">
              Chưa có dữ liệu nào được ghi
            </p>
            <p className="text-[11px] sm:text-xs text-[var(--muted)]">
              Không tạo số liệu giả — số sẽ hiện ngay khi bạn ghi cữ đầu tiên.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {recentLogs.map((log) => {
              const pumpInfo = getPumpLogDisplayFromStash(log, stashBySourceLogId);
              const isFormula = log.type === 'feed_bottle' && log.milkSource === 'formula';
              return (
              <li key={log.id}>
                <button
                  type="button"
                  onClick={() => onEditLog(log)}
                  className={`w-full min-h-[54px] px-4 py-2.5 flex items-center justify-between gap-3 transition text-left ${
                    log.type === 'pump'
                      ? 'bg-[var(--accent-soft)]/50 hover:bg-[var(--accent-soft)]/80 active:bg-[var(--accent-soft)]/85 dark:bg-[var(--accent-soft)]/60 dark:hover:bg-[var(--accent-soft)]/85'
                      : 'hover:bg-[var(--surface-subtle)]/70'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-8 h-8 flex items-center justify-center shrink-0 ${
                        log.type === 'pump'
                          ? 'rounded-xl bg-[var(--surface)] border border-[var(--accent)]/25 text-[var(--accent)]'
                          : isFormula
                          ? 'rounded-full bg-[var(--surface-subtle)] text-[var(--muted)]'
                          : 'rounded-full bg-[var(--primary-soft)] text-[var(--primary)]'
                      }`}
                    >
                      {log.type === 'pump' ? (
                        <Droplets className="w-3.5 h-3.5" />
                      ) : (
                        <Baby className="w-3.5 h-3.5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-[var(--foreground)] truncate">
                        {log.type === 'pump'
                          ? 'Mẹ hút sữa'
                          : log.type === 'feed_direct'
                          ? `Ti mẹ trực tiếp · ${SIDE_LABELS[log.side]}`
                          : `Bé bú bình · ${SOURCE_LABELS[log.milkSource]}`}
                      </p>
                      <p className="text-[11px] text-[var(--muted)] mt-0.5 truncate">
                        <span className="font-mono-num">{formatTime24(log.happenedAt)}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{log.caregiver}</span>
                        {log.hasPendingWrites ? (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="text-[var(--warning)]">Chờ đồng bộ</span>
                          </>
                        ) : null}
                        {log.note ? (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>{log.note}</span>
                          </>
                        ) : null}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    {log.type === 'feed_direct' ? (
                      log.durationMin > 0 ? (
                        <span className="font-mono-num text-xs sm:text-sm font-semibold text-[var(--foreground)]">
                          {log.durationMin}p
                        </span>
                      ) : shouldRemindDirectDuration(log, nowMs) ? (
                        <span className="text-xs font-medium text-[var(--warning)]">
                          Chưa ghi phút
                        </span>
                      ) : null
                    ) : log.type === 'pump' && pumpInfo.hasUnknownRemainder ? (
                      <>
                        <span className="font-mono-num text-xs sm:text-sm font-semibold text-[var(--warning)]">
                          {pumpInfo.knownMl} + ? ml
                        </span>
                        <span className="block text-[10px] font-medium text-[var(--primary)]">
                          Đang dở
                        </span>
                      </>
                    ) : log.type === 'pump' && pumpInfo.isUnmeasured ? (
                      <span className="text-xs font-medium text-[var(--warning)]">
                        Chưa ghi ml
                      </span>
                    ) : (
                      <span className="font-mono-num text-xs sm:text-sm font-semibold text-[var(--foreground)]">
                        {log.type === 'pump' ? pumpInfo.knownMl : log.amountMl} ml
                      </span>
                    )}
                    {log.type === 'pump' && (log.leftMl > 0 || log.rightMl > 0) && (
                      <span className="block text-[10px] font-mono-num text-[var(--muted)]">
                        T{log.leftMl}·P{log.rightMl}
                      </span>
                    )}
                  </div>
                </button>
              </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
