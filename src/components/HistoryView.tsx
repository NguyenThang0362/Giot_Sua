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
import type { CareLog, FamilyDoc } from '../lib/types';
import {
  formatDateShortVi,
  formatRelativeDayLabel,
  formatTime24,
  getDayKey,
  getEffectiveSchedule,
  getStartOfLocalDay,
} from '../lib/time';

interface Props {
  family: FamilyDoc;
  logs: CareLog[];
  nowMs: number;
  isDark: boolean;
  onEditLog: (log: CareLog) => void;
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
  nowMs,
  isDark,
  onEditLog,
}) => {
  const [filterType, setFilterType] = useState<'all' | 'feed' | 'pump'>('all');
  const [selectedDay, setSelectedDay] = useState<string>(() => getDayKey(nowMs));

  const schedule = useMemo(() => getEffectiveSchedule(family, nowMs), [family, nowMs]);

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
      if (log.type === 'pump') bucket.pumped += log.amountMl;
      else if (log.type === 'feed_bottle') bucket.fedBottle += log.amountMl;
      else if (log.type === 'feed_direct') bucket.directMin += log.durationMin;
    }
    return buckets;
  }, [logs, nowMs]);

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
    let fedMilk = 0;
    let formula = 0;
    let directMin = 0;
    let directCount = 0;
    for (const log of logs) {
      if (selectedDay && getDayKey(log.happenedAt) !== selectedDay) continue;
      if (log.type === 'pump') pumped += log.amountMl;
      else if (log.type === 'feed_bottle') {
        if (log.milkSource === 'formula') formula += log.amountMl;
        else fedMilk += log.amountMl;
      } else {
        directCount += 1;
        directMin += log.durationMin;
      }
    }
    return { pumped, fedMilk, formula, directMin, directCount, net: pumped - fedMilk };
  }, [logs, selectedDay]);

  const dayButtons = useMemo(() => {
    return last7DaysData.slice().reverse();
  }, [last7DaysData]);

  const pumpColor = isDark ? '#C97A63' : '#A5503C';
  const feedColor = isDark ? '#D98A3C' : '#B4651E';
  const axisColor = isDark ? '#A9947E' : '#6C5D50';
  const surfaceBg = isDark ? '#1E1814' : '#FFFFFF';
  const borderCol = isDark ? '#332820' : '#E5DCD0';
  const textCol = isDark ? '#EFE3D2' : '#241C16';

  return (
    <div className="space-y-4 pb-6">
      <div>
        <h1 className="font-display text-xl font-bold tracking-tight">Lịch sử &amp; 7 ngày</h1>
        <p className="text-xs text-[var(--muted)] mt-0.5">
          Chỉ hiển thị số liệu thật đã ghi — ngày chưa ghi hiển thị 0 ml.
        </p>
      </div>

      {/* Real 7-day bar chart */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold">Tổng ml 7 ngày gần nhất</h2>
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
            <BarChart data={last7DaysData} margin={{ top: 8, right: 4, left: -18, bottom: 0 }}>
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: axisColor }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: axisColor }}
                axisLine={false}
                tickLine={false}
                width={46}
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
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-5 py-3.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--muted)]">
          <span>
            Hút: <strong className="font-mono-num text-[var(--accent)]">{dayTotals.pumped} ml</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Bú bình sữa mẹ:{' '}
            <strong className="font-mono-num text-[var(--primary)]">{dayTotals.fedMilk} ml</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Chênh lệch:{' '}
            <strong
              className={`font-mono-num ${
                dayTotals.net >= 0 ? 'text-[var(--success)]' : 'text-[var(--warning)]'
              }`}
            >
              {dayTotals.net > 0 ? `+${dayTotals.net}` : dayTotals.net} ml
            </strong>
          </span>
          {dayTotals.formula > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                Công thức:{' '}
                <strong className="font-mono-num text-[var(--foreground)]">
                  {dayTotals.formula} ml
                </strong>
              </span>
            </>
          )}
          {dayTotals.directCount > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                Bú trực tiếp:{' '}
                <strong className="font-mono-num text-[var(--foreground)]">
                  {dayTotals.directCount} cữ ({dayTotals.directMin}p)
                </strong>
              </span>
            </>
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
            {filteredLogs.map((log) => (
              <li key={log.id}>
                <button
                  type="button"
                  onClick={() => onEditLog(log)}
                  className="w-full min-h-[64px] px-5 py-3 flex items-center justify-between gap-4 hover:bg-[var(--surface-subtle)]/70 transition text-left"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                        log.type === 'pump'
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'bg-[var(--primary-soft)] text-[var(--primary)]'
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
                          ? `Bú trực tiếp · ${SIDE_LABELS[log.side]}`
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
                    <span
                      className={`text-sm font-semibold ${
                        log.type === 'pump' && log.amountMl === 0
                          ? 'text-[var(--warning)] font-medium text-xs'
                          : 'font-mono-num text-[var(--foreground)]'
                      }`}
                    >
                      {log.type === 'feed_direct'
                        ? `${log.durationMin} phút`
                        : log.type === 'pump' && log.amountMl === 0
                        ? 'Chưa ghi ml'
                        : `${log.amountMl} ml`}
                    </span>
                    {log.type === 'pump' && (log.leftMl > 0 || log.rightMl > 0) && (
                      <span className="block text-[11px] font-mono-num text-[var(--muted)]">
                        T{log.leftMl} · P{log.rightMl}
                      </span>
                    )}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
