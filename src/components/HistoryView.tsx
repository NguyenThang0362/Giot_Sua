import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts';
import { Baby, Droplets, Calendar } from 'lucide-react';
import type { CareLog, FamilyDoc, StashBag } from '../lib/types';
import {
  buildStashBySourceLogId,
  findAdjacentMergePairs,
  getPumpLogDisplayFromStash,
} from '../lib/stash';
import {
  formatDateShortVi,
  formatRelativeDayLabel,
  formatTime24,
  getDayKey,
  getEffectiveSchedule,
  getStartOfLocalDay,
  shouldRemindDirectDuration,
} from '../lib/time';

interface Props {
  family: FamilyDoc;
  logs: CareLog[];
  stash: StashBag[];
  nowMs: number;
  isDark: boolean;
  filterType: 'all' | 'feed' | 'pump';
  onChangeFilterType: (value: 'all' | 'feed' | 'pump') => void;
  selectedDay: string;
  onChangeSelectedDay: (value: string) => void;
  onEditLog: (log: CareLog) => void;
  onMergeLogs?: (earlier: CareLog, later: CareLog) => Promise<void>;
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

export const HistoryView: React.FC<Props> = ({
  family,
  logs,
  stash,
  nowMs,
  isDark,
  filterType,
  onChangeFilterType: setFilterType,
  selectedDay,
  onChangeSelectedDay: setSelectedDay,
  onEditLog,
  onMergeLogs,
}) => {
  const [mergingPairKey, setMergingPairKey] = useState<string | null>(null);
  const schedule = useMemo(() => getEffectiveSchedule(family, nowMs), [family, nowMs]);
  const stashBySourceLogId = useMemo(() => buildStashBySourceLogId(stash), [stash]);

  const last7DaysData = useMemo(() => {
    const startToday = getStartOfLocalDay(nowMs);
    const buckets: {
      dayKey: string;
      label: string;
      pumped: number;
      fedBottle: number;
      directMin: number;
    }[] = [];
    for (let i = 6; i >= 0; i--) {
      const dayMs = startToday - i * 24 * 60 * 60 * 1000;
      buckets.push({
        dayKey: getDayKey(dayMs),
        label: i === 0 ? 'Nay' : formatDateShortVi(dayMs).slice(0, 5),
        pumped: 0,
        fedBottle: 0,
        directMin: 0,
      });
    }
    const map = new Map(buckets.map((b) => [b.dayKey, b]));
    for (const log of logs) {
      const k = getDayKey(log.happenedAt);
      const bucket = map.get(k);
      if (!bucket) continue;
      if (log.type === 'pump') {
        bucket.pumped += getPumpLogDisplayFromStash(log, stashBySourceLogId).knownMl;
      } else if (log.type === 'feed_bottle') bucket.fedBottle += log.amountMl;
      else if (log.type === 'feed_direct') bucket.directMin += log.durationMin;
    }
    return buckets;
  }, [logs, stashBySourceLogId, nowMs]);

  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      if (selectedDay && getDayKey(log.happenedAt) !== selectedDay) return false;
      if (filterType === 'pump') return log.type === 'pump';
      if (filterType === 'feed') return log.type === 'feed_bottle' || log.type === 'feed_direct';
      return true;
    });
  }, [logs, selectedDay, filterType]);

  const dayTotals = useMemo(() => {
    let pumped = 0;
    let pumpedHasUnknown = false;
    let fedMilk = 0;
    let formula = 0;
    let directMin = 0;
    let directCount = 0;
    for (const log of logs) {
      if (selectedDay && getDayKey(log.happenedAt) !== selectedDay) continue;
      if (log.type === 'pump') {
        const info = getPumpLogDisplayFromStash(log, stashBySourceLogId);
        pumped += info.knownMl;
        if (info.hasUnknownRemainder) pumpedHasUnknown = true;
      } else if (log.type === 'feed_bottle') {
        if (log.milkSource === 'formula') formula += log.amountMl;
        else fedMilk += log.amountMl;
      } else {
        directCount += 1;
        directMin += log.durationMin;
      }
    }
    return {
      pumped,
      pumpedHasUnknown,
      fedMilk,
      formula,
      directMin,
      directCount,
      net: pumped - fedMilk,
    };
  }, [logs, stashBySourceLogId, selectedDay]);

  const dayButtons = useMemo(() => {
    return last7DaysData.slice().reverse();
  }, [last7DaysData]);

  const isSelectedInQuick7 = useMemo(
    () => Boolean(selectedDay && dayButtons.some((d) => d.dayKey === selectedDay)),
    [selectedDay, dayButtons]
  );

  const mergeSuggestions = useMemo(
    () => (onMergeLogs ? findAdjacentMergePairs(filteredLogs) : new Map()),
    [filteredLogs, onMergeLogs]
  );

  const pumpColor = isDark ? '#73B091' : '#3F7A5E';
  const feedColor = isDark ? '#D98A3C' : '#B4651E';
  const axisColor = isDark ? '#A9947E' : '#6C5D50';
  const surfaceBg = isDark ? '#1E1814' : '#FFFFFF';
  const borderCol = isDark ? '#332820' : '#E5DCD0';
  const textCol = isDark ? '#EFE3D2' : '#241C16';

  return (
    <div className="space-y-4 pb-6">
      <div>
        <h1 className="font-display text-xl font-bold tracking-tight">Lịch sử</h1>
        <p className="text-xs text-[var(--muted)] mt-0.5">
          Chỉ hiển thị số liệu thật đã ghi — ngày chưa ghi hiển thị 0 ml.
        </p>
      </div>

      {/* Real 7-day bar chart */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold">Hút sữa và bé bú 7 ngày</h2>
          <div className="flex items-center gap-3 text-xs text-[var(--muted)]">
            <span className="flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-xs inline-block"
                style={{ backgroundColor: pumpColor }}
              />
              <span>Hút sữa</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-xs inline-block"
                style={{ backgroundColor: feedColor }}
              />
              <span>Bé bú bình</span>
            </span>
          </div>
        </div>

        <div className="h-52 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={last7DaysData} margin={{ top: 10, right: 4, left: 0, bottom: 0 }}>
              <XAxis
                dataKey="label"
                interval={0}
                minTickGap={0}
                tick={{ fontSize: 10, fill: axisColor }}
                tickMargin={6}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 10.5, fill: axisColor }}
                axisLine={false}
                tickLine={false}
                width={34}
              />
              <Tooltip
                cursor={{ fill: isDark ? 'rgba(239,227,210,0.06)' : 'rgba(36,28,22,0.05)' }}
                contentStyle={{
                  backgroundColor: surfaceBg,
                  borderColor: borderCol,
                  borderRadius: 14,
                  color: textCol,
                  fontSize: 12,
                }}
                formatter={(value: unknown, name: unknown) => [
                  `${Number(value)} ml`,
                  name === 'pumped' ? 'Sữa mẹ hút' : 'Bé bú bình',
                ]}
              />
              <ReferenceLine
                y={schedule.dailyTargetMl}
                stroke={axisColor}
                strokeDasharray="4 4"
                strokeOpacity={0.55}
              />
              <Bar dataKey="pumped" fill={pumpColor} radius={[6, 6, 0, 0]} maxBarSize={22} />
              <Bar dataKey="fedBottle" fill={feedColor} radius={[6, 6, 0, 0]} maxBarSize={22} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="text-xs text-[var(--muted)]">
          Đường đứt nét: mục tiêu {schedule.dailyTargetMl} ml/ngày.
        </p>
      </section>

      {/* Date scroller + filter */}
      <div className="space-y-3">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {dayButtons.map((d) => (
            <button
              key={d.dayKey}
              type="button"
              onClick={() => setSelectedDay(d.dayKey)}
              className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold border transition whitespace-nowrap shrink-0 ${
                selectedDay === d.dayKey
                  ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
              }`}
            >
              {d.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setSelectedDay('')}
            className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold border transition whitespace-nowrap shrink-0 ${
              selectedDay === ''
                ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
            }`}
          >
            Tất cả
          </button>
          <label
            className={`relative min-h-[40px] px-3 rounded-xl text-xs font-semibold border transition whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
              selectedDay && !isSelectedInQuick7
                ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
            }`}
          >
            <Calendar className="w-3.5 h-3.5 shrink-0" />
            <span className="font-mono-num">
              {selectedDay && !isSelectedInQuick7
                ? `${selectedDay.slice(8, 10)}/${selectedDay.slice(5, 7)}/${selectedDay.slice(0, 4)}`
                : 'Chọn ngày...'}
            </span>
            <input
              type="date"
              value={selectedDay}
              onChange={(e) => setSelectedDay(e.target.value)}
              aria-label="Chọn ngày khác"
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-[var(--foreground)] flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-[var(--muted)]" />
            <span>{selectedDay ? formatRelativeDayLabel(selectedDay, nowMs) : 'Tất cả bản ghi'}</span>
          </p>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-subtle)]">
            {[
              { id: 'all' as const, label: 'Tất cả' },
              { id: 'feed' as const, label: 'Bé bú' },
              { id: 'pump' as const, label: 'Hút sữa' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterType(tab.id)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                  filterType === tab.id
                    ? 'bg-[var(--surface)] text-[var(--foreground)] shadow-sm'
                    : 'text-[var(--muted)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Selected Day Totals */}
      {selectedDay && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 space-y-2.5">
          <div className="flex items-baseline justify-between gap-2 pb-2.5 border-b border-[var(--border)]">
            <span className="text-xs font-medium text-[var(--muted)]">Tổng bé bú bình trong ngày</span>
            <span className="font-mono-num text-xl font-bold text-[var(--foreground)]">
              {dayTotals.fedMilk + dayTotals.formula}
              <span className="text-xs font-normal text-[var(--muted)] ml-1">ml</span>
            </span>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--muted)]">Sữa mẹ (bình)</span>
              <strong className="font-mono-num text-[var(--primary)]">
                {dayTotals.fedMilk} ml
              </strong>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--muted)]">Sữa công thức</span>
              <strong className="font-mono-num text-[var(--foreground)]">
                {dayTotals.formula} ml
              </strong>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--muted)]">Mẹ hút sữa</span>
              <strong
                className={`font-mono-num ${
                  dayTotals.pumpedHasUnknown ? 'text-[var(--warning)]' : 'text-[var(--accent)]'
                }`}
              >
                {dayTotals.pumpedHasUnknown
                  ? `${dayTotals.pumped} + ? ml`
                  : `${dayTotals.pumped} ml`}
              </strong>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--muted)]">Ti mẹ trực tiếp</span>
              <strong className="font-mono-num text-[var(--foreground)]">
                {dayTotals.directCount === 0
                  ? '0 cữ'
                  : dayTotals.directMin > 0
                  ? `${dayTotals.directCount} cữ (${dayTotals.directMin}p)`
                  : `${dayTotals.directCount} cữ`}
              </strong>
            </div>
          </div>

          {dayTotals.pumped > 0 && (
            <p className="pt-2 border-t border-[var(--border)] text-xs text-[var(--muted)] flex items-center justify-between gap-2">
              <span>So với sữa mẹ bé bú bình</span>
              <strong
                className={`font-mono-num font-semibold ${
                  dayTotals.net >= 0 ? 'text-[var(--success)]' : 'text-[var(--warning)]'
                }`}
              >
                {dayTotals.net >= 0
                  ? `Dư +${dayTotals.net} ml${dayTotals.pumpedHasUnknown ? ' (+ ?)' : ''}`
                  : `Hụt ${Math.abs(dayTotals.net)} ml${dayTotals.pumpedHasUnknown ? ' (+ ?)' : ''}`}
              </strong>
            </p>
          )}
        </div>
      )}

      {/* List */}
      <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
        {filteredLogs.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-[var(--muted)]">
            Không có cữ nào trong bộ lọc này.
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {filteredLogs.map((log) => {
              const pumpInfo = getPumpLogDisplayFromStash(log, stashBySourceLogId);
              const isFormula = log.type === 'feed_bottle' && log.milkSource === 'formula';
              const mergeSuggestion = mergeSuggestions.get(log.id);
              const isMergingThis = mergingPairKey === log.id;
              return (
              <React.Fragment key={log.id}>
              <li>
                <button
                  type="button"
                  onClick={() => onEditLog(log)}
                  className={`w-full min-h-[64px] px-5 py-3 flex items-center justify-between gap-4 transition text-left ${
                    log.type === 'pump'
                      ? 'bg-[var(--accent-soft)]/50 hover:bg-[var(--accent-soft)]/80 active:bg-[var(--accent-soft)]/85 dark:bg-[var(--accent-soft)]/60 dark:hover:bg-[var(--accent-soft)]/85'
                      : 'hover:bg-[var(--surface-subtle)]/70'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`w-9 h-9 flex items-center justify-center shrink-0 ${
                        log.type === 'pump'
                          ? 'rounded-xl bg-[var(--surface)] border border-[var(--accent)]/25 text-[var(--accent)]'
                          : isFormula
                          ? 'rounded-full bg-[var(--surface-subtle)] text-[var(--muted)]'
                          : 'rounded-full bg-[var(--primary-soft)] text-[var(--primary)]'
                      }`}
                    >
                      {log.type === 'pump' ? (
                        <Droplets className="w-4 h-4" />
                      ) : (
                        <Baby className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--foreground)] truncate">
                        {log.type === 'pump'
                          ? 'Mẹ hút sữa'
                          : log.type === 'feed_direct'
                          ? `Ti mẹ trực tiếp · ${SIDE_LABELS[log.side]}`
                          : `Bé bú bình · ${SOURCE_LABELS[log.milkSource]}`}
                      </p>
                      <p className="text-xs text-[var(--muted)] mt-0.5 truncate">
                        <span className="font-mono-num">
                          {formatTime24(log.happenedAt)} · {formatDateShortVi(log.happenedAt)}
                        </span>
                        <span> · {log.caregiver}</span>
                        {log.note ? <span> · {log.note}</span> : null}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    {log.type === 'feed_direct' ? (
                      log.durationMin > 0 ? (
                        <span className="text-sm font-semibold font-mono-num text-[var(--foreground)]">
                          {log.durationMin} phút
                        </span>
                      ) : shouldRemindDirectDuration(log, nowMs) ? (
                        <span className="text-xs font-medium text-[var(--warning)]">
                          Chưa ghi phút
                        </span>
                      ) : null
                    ) : log.type === 'pump' && pumpInfo.hasUnknownRemainder ? (
                      <>
                        <span className="text-sm font-semibold font-mono-num text-[var(--warning)]">
                          {pumpInfo.knownMl} + ? ml
                        </span>
                        <span className="block text-[10.5px] font-medium text-[var(--primary)]">
                          Đang dở
                        </span>
                      </>
                    ) : log.type === 'pump' && pumpInfo.isUnmeasured ? (
                      <span className="text-xs font-medium text-[var(--warning)]">
                        Chưa ghi ml
                      </span>
                    ) : (
                      <span className="text-sm font-semibold font-mono-num text-[var(--foreground)]">
                        {log.type === 'pump' ? pumpInfo.knownMl : log.amountMl} ml
                      </span>
                    )}
                    {log.type === 'pump' && (log.leftMl > 0 || log.rightMl > 0) && (
                      <span className="block text-[11px] font-mono-num text-[var(--muted)]">
                        T{log.leftMl} · P{log.rightMl}
                      </span>
                    )}
                  </div>
                </button>
              </li>
              {mergeSuggestion && onMergeLogs && (
                <li className="px-5 py-2 bg-[var(--background)]/75 flex items-center justify-between gap-3">
                  <span className="text-xs text-[var(--muted)]">
                    Hai cữ sát giờ · Gộp thành 1 cữ{' '}
                    <strong className="font-mono-num text-[var(--foreground)]">
                      {mergeSuggestion.totalMl} ml
                    </strong>
                    ?
                  </span>
                  <button
                    type="button"
                    disabled={isMergingThis}
                    onClick={async () => {
                      setMergingPairKey(log.id);
                      try {
                        await onMergeLogs(mergeSuggestion.earlier, mergeSuggestion.later);
                      } finally {
                        setMergingPairKey((cur) => (cur === log.id ? null : cur));
                      }
                    }}
                    className="min-h-[30px] px-3 rounded-lg bg-[var(--primary-soft)] text-[var(--primary)] text-xs font-semibold hover:opacity-90 disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    {isMergingThis ? 'Đang gộp...' : 'Gộp'}
                  </button>
                </li>
              )}
              </React.Fragment>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
