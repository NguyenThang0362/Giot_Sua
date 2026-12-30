import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Minus,
  Plus,
  Play,
  Square,
  Trash2,
  Snowflake,
  Thermometer,
  Check,
} from 'lucide-react';
import {
  BOTTLE_PRESETS_ML,
  DIRECT_PRESETS_MIN,
  MAX_AMOUNT_ML,
  MAX_DURATION_MIN,
  MAX_LOG_NOTE_LEN,
  MAX_SIDE_ML,
  MAX_STASH_ML,
  PUMP_PRESETS_ML,
} from '../lib/constants';
import { parseClampedInt, sanitizeNumericDraft } from '../lib/numberInput';
import { TimeInput24 } from './TimeInput24';
import {
  formatDateTimeShortVi,
  formatDateInputValue,
  formatStopwatch,
  formatTimeInputValue,
  getStashExpiryInfo,
} from '../lib/time';
import {
  getBagOriginalMl,
  getBagRemainingMl,
  getBagUsedMl,
  isBagOpenPartial,
  sortAvailableBagsFifo,
} from '../lib/stash';
import { getSavedCaregiver, saveCaregiver } from '../lib/storage';
import type {
  ActiveDirectTimer,
  CareLog,
  FamilyDoc,
  FeedSide,
  LogType,
  MilkSource,
  StashBag,
  StashStorage,
} from '../lib/types';

interface SavePayload {
  type: LogType;
  happenedAt: number;
  amountMl: number;
  leftMl: number;
  rightMl: number;
  durationMin: number;
  side: FeedSide;
  milkSource: MilkSource;
  caregiver: string;
  note: string;
  consumeStashBagId?: string;
  consumeBagSnapshot?: StashBag | null;
  keepBagRemaining?: boolean;
  updateStashVolumeMl?: number;
  saveToStashStorage?: StashStorage | null;
}

interface Props {
  open: boolean;
  initialType: LogType;
  editingLog: CareLog | null;
  family: FamilyDoc;
  logs: CareLog[];
  stash: StashBag[];
  nowMs: number;
  activeTimer: ActiveDirectTimer | null;
  onStartTimer: (side: FeedSide) => void;
  onStopTimer: () => number; // returns elapsed minutes
  onCancelTimer: () => void;
  onClose: () => void;
  onSaveCreate: (payload: SavePayload) => Promise<void>;
  onSaveEdit: (logId: string, payload: SavePayload) => Promise<void>;
  onDeleteLog: (log: CareLog) => Promise<void>;
}

function combineDateAndTime(dateStr: string, timeStr: string, fallbackMs: number): number {
  const dm = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const tm = timeStr.match(/^(\d{2}):(\d{2})$/);
  if (!dm || !tm) return fallbackMs;
  const d = new Date(
    parseInt(dm[1], 10),
    parseInt(dm[2], 10) - 1,
    parseInt(dm[3], 10),
    parseInt(tm[1], 10),
    parseInt(tm[2], 10),
    0,
    0
  );
  return d.getTime();
}

export const QuickLogSheet: React.FC<Props> = ({
  open,
  initialType,
  editingLog,
  family,
  logs,
  stash,
  nowMs,
  activeTimer,
  onStartTimer,
  onStopTimer,
  onCancelTimer,
  onClose,
  onSaveCreate,
  onSaveEdit,
  onDeleteLog,
}) => {
  const isEditing = Boolean(editingLog);

  const [type, setType] = useState<LogType>(initialType);
  const [amountMl, setAmountMl] = useState<number>(120);
  const [amountDraft, setAmountDraft] = useState<string>('120');
  const [splitSides, setSplitSides] = useState(false);
  const [leftMl, setLeftMl] = useState<number>(0);
  const [leftDraft, setLeftDraft] = useState<string>('0');
  const [rightMl, setRightMl] = useState<number>(0);
  const [rightDraft, setRightDraft] = useState<string>('0');
  const [durationMin, setDurationMin] = useState<number>(15);
  const [side, setSide] = useState<FeedSide>('both');
  const [milkSource, setMilkSource] = useState<MilkSource>('fresh');
  const [selectedBagId, setSelectedBagId] = useState<string>('');
  const [keepBagRemaining, setKeepBagRemaining] = useState<boolean>(true);
  const [manualBagMode, setManualBagMode] = useState<boolean>(false);
  const [saveToStash, setSaveToStash] = useState<StashStorage | null>(null);
  const [caregiver, setCaregiver] = useState<string>(() => getSavedCaregiver());
  const [note, setNote] = useState('');
  const [dateStr, setDateStr] = useState('');
  const [timeStr, setTimeStr] = useState('');
  const [showCustomTime, setShowCustomTime] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // FIFO available bags matching chosen milk source (open partial bags first!)
  const matchingBags = useMemo(() => {
    if (milkSource !== 'chilled' && milkSource !== 'frozen') return [];
    return sortAvailableBagsFifo(
      stash.filter((b) => b.status === 'available' && b.storage === milkSource)
    );
  }, [stash, milkSource]);

  const selectedBag = useMemo(
    () => (selectedBagId ? matchingBags.find((b) => b.id === selectedBagId) || null : null),
    [selectedBagId, matchingBags]
  );

  const conflictWarning = useMemo(() => {
    if (
      isEditing ||
      type !== 'feed_bottle' ||
      !selectedBagId ||
      (milkSource !== 'chilled' && milkSource !== 'frozen')
    ) {
      return false;
    }
    const bag = stash.find((b) => b.id === selectedBagId);
    return Boolean(bag && bag.status === 'used');
  }, [isEditing, type, selectedBagId, milkSource, stash]);

  // Reset form each time sheet opens
  useEffect(() => {
    if (!open) return;
    setError('');
    setConfirmDelete(false);
    setSubmitting(false);

    if (editingLog) {
      const editAmt = editingLog.amountMl || 0;
      const editLeft = editingLog.leftMl || 0;
      const editRight = editingLog.rightMl || 0;
      setType(editingLog.type);
      setAmountMl(editAmt);
      setAmountDraft(String(editAmt));
      setSplitSides(editLeft > 0 || editRight > 0);
      setLeftMl(editLeft);
      setLeftDraft(String(editLeft));
      setRightMl(editRight);
      setRightDraft(String(editRight));
      setDurationMin(editingLog.durationMin || 0);
      setSide(editingLog.side || 'both');
      setMilkSource(editingLog.milkSource || 'fresh');
      setSelectedBagId(editingLog.stashBagId || '');
      setSaveToStash(null);
      setCaregiver(editingLog.caregiver || family.caregivers[0] || 'Mẹ');
      setNote(editingLog.note || '');
      setDateStr(formatDateInputValue(editingLog.happenedAt));
      setTimeStr(formatTimeInputValue(editingLog.happenedAt));
      setShowCustomTime(true);
      return;
    }

    setType(initialType);
    const lastBottle = logs.find((l) => l.type === 'feed_bottle');
    const lastPump = logs.find((l) => l.type === 'pump');
    const lastDirect = logs.find((l) => l.type === 'feed_direct');

    if (initialType === 'pump') {
      const initAmt = lastPump && lastPump.amountMl > 0 ? lastPump.amountMl : 120;
      setAmountMl(initAmt);
      setAmountDraft(String(initAmt));
      setDurationMin(lastPump && lastPump.durationMin > 0 ? lastPump.durationMin : 20);
      setSaveToStash('chilled');
    } else if (initialType === 'feed_direct') {
      setDurationMin(lastDirect && lastDirect.durationMin > 0 ? lastDirect.durationMin : 15);
      setSide(activeTimer?.side || lastDirect?.side || 'left');
      setSaveToStash(null);
    } else {
      const initAmt = lastBottle && lastBottle.amountMl > 0 ? lastBottle.amountMl : 120;
      setAmountMl(initAmt);
      setAmountDraft(String(initAmt));
      setMilkSource('fresh');
      setSaveToStash(null);
    }

    setSplitSides(false);
    setLeftMl(0);
    setLeftDraft('0');
    setRightMl(0);
    setRightDraft('0');
    setSelectedBagId('');
    setKeepBagRemaining(true);
    setManualBagMode(false);
    const savedCg = getSavedCaregiver();
    setCaregiver(family.caregivers.includes(savedCg) ? savedCg : family.caregivers[0] || 'Mẹ');
    setNote('');
    setDateStr(formatDateInputValue(nowMs));
    setTimeStr(formatTimeInputValue(nowMs));
    setShowCustomTime(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingLog, initialType]);

  // Keep FIFO bag auto-selected safely when switching to chilled/frozen or on conflict
  useEffect(() => {
    if (!open || isEditing) return;
    if (type !== 'feed_bottle' || (milkSource !== 'chilled' && milkSource !== 'frozen')) {
      setSelectedBagId('');
      return;
    }
    const stillValid = matchingBags.some((b) => b.id === selectedBagId);
    if (!stillValid) {
      setSelectedBagId(matchingBags[0]?.id || '');
    }
  }, [open, isEditing, type, milkSource, matchingBags, selectedBagId]);

  if (!open) return null;

  const adjustTimeOffset = (deltaMin: number) => {
    const target = nowMs + deltaMin * 60 * 1000;
    setDateStr(formatDateInputValue(target));
    setTimeStr(formatTimeInputValue(target));
  };

  const setAmountValue = (next: number) => {
    const clamped = Math.max(0, Math.min(MAX_AMOUNT_ML, next));
    setAmountMl(clamped);
    setAmountDraft(String(clamped));
  };

  const setLeftValue = (next: number) => {
    const clamped = Math.max(0, Math.min(MAX_SIDE_ML, next));
    setLeftMl(clamped);
    setLeftDraft(String(clamped));
  };

  const setRightValue = (next: number) => {
    const clamped = Math.max(0, Math.min(MAX_SIDE_ML, next));
    setRightMl(clamped);
    setRightDraft(String(clamped));
  };

  const effectiveTotalMl =
    type === 'pump' && splitSides ? Math.min(MAX_AMOUNT_ML, leftMl + rightMl) : amountMl;

  // Smart default for "Còn dư, cất tiếp" vs "Đã dùng hết" unless user manually toggled
  useEffect(() => {
    if (!open || isEditing || !selectedBag || manualBagMode) return;
    const orig = getBagOriginalMl(selectedBag);
    const rem = getBagRemainingMl(selectedBag);
    if (orig > 0) {
      setKeepBagRemaining(effectiveTotalMl < rem);
    } else {
      setKeepBagRemaining(true);
    }
  }, [open, isEditing, selectedBag, effectiveTotalMl, manualBagMode]);

  const handleSelectBag = (bag: StashBag) => {
    setSelectedBagId(bag.id);
    setManualBagMode(false);
    // Non-destructive: do NOT overwrite amountMl user already typed!
    const orig = getBagOriginalMl(bag);
    const rem = getBagRemainingMl(bag);
    if (orig > 0) {
      setKeepBagRemaining(effectiveTotalMl < rem);
    } else {
      setKeepBagRemaining(true);
    }
  };

  const handleStopAndFillTimer = () => {
    const mins = onStopTimer();
    setDurationMin(Math.max(1, mins));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (type === 'feed_bottle' && effectiveTotalMl <= 0) {
      setError('Vui lòng nhập lượng sữa bé bú (lớn hơn 0 ml).');
      return;
    }
    if (type === 'feed_direct' && durationMin <= 0) {
      setError('Vui lòng chọn số phút bé ti mẹ trực tiếp (hoặc dừng bộ đếm giờ).');
      return;
    }

    const happenedAt =
      showCustomTime || isEditing
        ? combineDateAndTime(dateStr, timeStr, nowMs)
        : Date.now();

    if (happenedAt > nowMs + 10 * 60 * 1000) {
      setError('Mốc giờ không thể ở tương lai.');
      return;
    }

    setSubmitting(true);
    try {
      saveCaregiver(caregiver);
      const payload: SavePayload = {
        type,
        happenedAt,
        amountMl: type === 'feed_direct' ? 0 : Math.min(MAX_AMOUNT_ML, Math.round(effectiveTotalMl)),
        leftMl: type === 'pump' && splitSides ? Math.min(MAX_SIDE_ML, Math.round(leftMl)) : 0,
        rightMl: type === 'pump' && splitSides ? Math.min(MAX_SIDE_ML, Math.round(rightMl)) : 0,
        durationMin:
          type === 'feed_bottle' ? 0 : Math.min(MAX_DURATION_MIN, Math.round(durationMin)),
        side: type === 'feed_direct' ? side : 'both',
        milkSource: type === 'feed_bottle' ? milkSource : 'fresh',
        caregiver: caregiver || 'Mẹ',
        note: note.trim().slice(0, MAX_LOG_NOTE_LEN),
        consumeStashBagId:
          !isEditing &&
          type === 'feed_bottle' &&
          (milkSource === 'chilled' || milkSource === 'frozen') &&
          selectedBagId &&
          !conflictWarning
            ? selectedBagId
            : '',
        consumeBagSnapshot:
          !isEditing && selectedBag && !conflictWarning ? selectedBag : null,
        keepBagRemaining:
          !isEditing && selectedBag && !conflictWarning ? keepBagRemaining : false,
        saveToStashStorage: !isEditing && type === 'pump' ? saveToStash : null,
      };

      if (editingLog) {
        await onSaveEdit(editingLog.id, payload);
      } else {
        await onSaveCreate(payload);
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Không thể lưu bản ghi. Vui lòng thử lại.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editingLog) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSubmitting(true);
    try {
      await onDeleteLog(editingLog);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Không thể xóa bản ghi. Vui lòng thử lại.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const presetList = type === 'pump' ? PUMP_PRESETS_ML : BOTTLE_PRESETS_ML;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs sm:p-4 animate-fade-fast"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEditing ? 'Chỉnh sửa cữ' : 'Ghi nhanh'}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-[90vh] rounded-t-2xl sm:rounded-2xl border border-[var(--border)] bg-[var(--surface)] flex flex-col overflow-hidden animate-sheet-up"
      >
        {/* Drag handle (mobile) + Header */}
        <div className="pt-2 sm:pt-3.5 px-4 pb-2.5 border-b border-[var(--border)] shrink-0">
          <div className="w-9 h-1 rounded-full bg-[var(--border)] mx-auto mb-2 sm:hidden" />
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-base font-bold text-[var(--foreground)]">
              {isEditing
                ? type === 'pump'
                  ? 'Sửa cữ hút sữa'
                  : type === 'feed_direct'
                  ? 'Sửa cữ ti mẹ trực tiếp'
                  : 'Sửa cữ bé bú bình'
                : 'Ghi nhanh'}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[var(--muted)] hover:bg-[var(--surface-subtle)] transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {!isEditing && (
            <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[var(--surface-subtle)] mt-3">
              {[
                { id: 'feed_bottle' as LogType, label: 'Bú bình' },
                { id: 'feed_direct' as LogType, label: 'Ti mẹ trực tiếp' },
                { id: 'pump' as LogType, label: 'Hút sữa' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setType(item.id);
                    setError('');
                  }}
                  className={`min-h-[40px] rounded-xl text-xs sm:text-sm font-semibold transition whitespace-nowrap ${
                    type === item.id
                      ? item.id === 'pump'
                        ? 'bg-[var(--surface)] text-[var(--accent)] shadow-sm'
                        : 'bg-[var(--surface)] text-[var(--primary)] shadow-sm'
                      : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Scrollable body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-4 py-3.5 space-y-4">
          {/* Amount Section: Bottle / Pump */}
          {type !== 'feed_direct' && (
            <div className="space-y-3">
              {type === 'pump' && (
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-[var(--foreground)]">Lượng sữa (ml)</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (!splitSides) {
                        const half = Math.round(amountMl / 2 / 5) * 5;
                        setLeftValue(half);
                        setRightValue(Math.max(0, amountMl - half));
                      } else {
                        setAmountValue(leftMl + rightMl);
                      }
                      setSplitSides(!splitSides);
                    }}
                    className="text-xs font-semibold text-[var(--accent)] min-h-[32px]"
                  >
                    {splitSides ? 'Nhập gộp tổng' : 'Tách Trái / Phải'}
                  </button>
                </div>
              )}

              {type === 'pump' && splitSides ? (
                <div className="grid grid-cols-2 gap-3">
                  {[
                    {
                      label: 'Ngực trái (ml)',
                      val: leftMl,
                      draft: leftDraft,
                      setVal: setLeftValue,
                      setDraft: setLeftDraft,
                      setNum: setLeftMl,
                    },
                    {
                      label: 'Ngực phải (ml)',
                      val: rightMl,
                      draft: rightDraft,
                      setVal: setRightValue,
                      setDraft: setRightDraft,
                      setNum: setRightMl,
                    },
                  ].map((s) => (
                    <div
                      key={s.label}
                      className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-3 space-y-2"
                    >
                      <span className="block text-xs text-[var(--muted)]">{s.label}</span>
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => s.setVal(s.val - 5)}
                          className="min-h-[40px] min-w-[40px] rounded-xl bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center"
                          aria-label="Giảm 5 ml"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          value={s.draft}
                          onFocus={(e) => e.currentTarget.select()}
                          onChange={(e) => {
                            const nextDraft = sanitizeNumericDraft(e.target.value);
                            s.setDraft(nextDraft);
                            if (nextDraft === '') {
                              s.setNum(0);
                            } else {
                              s.setNum(parseClampedInt(nextDraft, 0, MAX_SIDE_ML, 0));
                            }
                          }}
                          onBlur={() => {
                            const clamped = parseClampedInt(s.draft, 0, MAX_SIDE_ML, 0);
                            s.setVal(clamped);
                          }}
                          className="w-16 min-h-[40px] text-center font-mono-num text-lg font-bold rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] focus:border-[var(--primary)]"
                        />
                        <button
                          type="button"
                          onClick={() => s.setVal(s.val + 5)}
                          className="min-h-[40px] min-w-[40px] rounded-xl bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center"
                          aria-label="Tăng 5 ml"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                  <p className="col-span-2 text-center text-xs text-[var(--muted)]">
                    Tổng cộng:{' '}
                    <strong className="font-mono-num text-base text-[var(--foreground)]">
                      {effectiveTotalMl} ml
                    </strong>
                  </p>
                </div>
              ) : (
                <>
                  <div className="space-y-1">
                    <div className="flex items-center justify-center gap-3 py-0.5">
                      <button
                        type="button"
                        onClick={() => setAmountValue(amountMl - 5)}
                        className="min-h-[46px] min-w-[54px] rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] flex items-center justify-center gap-0.5 font-mono-num text-xs font-semibold hover:opacity-90 active:scale-95 transition"
                        aria-label="Giảm 5 ml"
                      >
                        <Minus className="w-3.5 h-3.5" />
                        <span>5</span>
                      </button>
                      <div className="flex items-baseline gap-1.5 justify-center">
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          value={amountDraft}
                          onFocus={(e) => e.currentTarget.select()}
                          onChange={(e) => {
                            const nextDraft = sanitizeNumericDraft(e.target.value);
                            setAmountDraft(nextDraft);
                            if (nextDraft === '') {
                              setAmountMl(0);
                            } else {
                              setAmountMl(parseClampedInt(nextDraft, 0, MAX_AMOUNT_ML, 0));
                            }
                          }}
                          onBlur={() => {
                            const clamped = parseClampedInt(amountDraft, 0, MAX_AMOUNT_ML, 0);
                            setAmountValue(clamped);
                          }}
                          aria-label="Lượng sữa ml"
                          className="w-24 min-h-[48px] text-center font-mono-num text-3xl font-semibold rounded-2xl border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:border-[var(--primary)]"
                        />
                        <span className="text-sm text-[var(--muted)]">ml</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAmountValue(amountMl + 5)}
                        className="min-h-[46px] min-w-[54px] rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] flex items-center justify-center gap-0.5 font-mono-num text-xs font-semibold hover:opacity-90 active:scale-95 transition"
                        aria-label="Tăng 5 ml"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>5</span>
                      </button>
                    </div>
                    <p className="text-center text-[11px] text-[var(--muted)]">
                      Chạm vào ô số để gõ số lẻ bất kỳ
                    </p>
                  </div>
                  <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                    {presetList.map((ml) => (
                      <button
                        key={ml}
                        type="button"
                        onClick={() => setAmountValue(ml)}
                        className={`min-h-[40px] rounded-xl font-mono-num text-xs sm:text-sm font-semibold border transition ${
                          amountMl === ml
                            ? type === 'pump'
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                              : 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                            : 'border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] hover:bg-[var(--surface-subtle)]'
                        }`}
                      >
                        {ml}
                      </button>
                    ))}
                  </div>
                  {type === 'pump' && effectiveTotalMl === 0 && (
                    <p className="text-center text-xs text-[var(--warning)] leading-snug">
                      Để 0 ml nếu chưa đo — app sẽ nhắc điền bổ sung khi lấy túi ra dùng.
                    </p>
                  )}
                </>
              )}
            </div>
          )}

          {/* Direct Nursing: Side + Crash-proof Timer */}
          {type === 'feed_direct' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <span className="block text-sm font-medium text-[var(--foreground)]">Bên bé bú</span>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'left' as FeedSide, label: 'Trái' },
                    { id: 'right' as FeedSide, label: 'Phải' },
                    { id: 'both' as FeedSide, label: 'Hai bên' },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSide(item.id)}
                      className={`min-h-[46px] rounded-2xl text-sm font-semibold border transition ${
                        side === item.id
                          ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                          : 'border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {!isEditing && (
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs text-[var(--muted)]">
                      {activeTimer ? 'Đang đếm giờ thật (khóa máy không mất)' : 'Bấm giờ trực tiếp'}
                    </p>
                    <p className="font-mono-num text-2xl font-semibold text-[var(--foreground)] mt-0.5">
                      {activeTimer
                        ? formatStopwatch(nowMs - activeTimer.startedAtMs)
                        : '00:00'}
                    </p>
                  </div>
                  {activeTimer ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={onCancelTimer}
                        className="min-h-[44px] px-3 rounded-xl text-xs font-medium text-[var(--muted)] hover:bg-[var(--surface-subtle)]"
                      >
                        Hủy
                      </button>
                      <button
                        type="button"
                        onClick={handleStopAndFillTimer}
                        className="min-h-[44px] px-4 rounded-xl bg-[var(--primary)] text-[#FFF9F2] text-sm font-semibold flex items-center gap-1.5"
                      >
                        <Square className="w-3.5 h-3.5 fill-current" />
                        <span>Dừng</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onStartTimer(side)}
                      className="min-h-[44px] px-4 rounded-xl bg-[var(--primary-soft)] text-[var(--primary)] text-sm font-semibold flex items-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Bắt đầu</span>
                    </button>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <span className="block text-sm font-medium text-[var(--foreground)]">
                  Hoặc chọn số phút
                </span>
                <div className="grid grid-cols-5 gap-2">
                  {DIRECT_PRESETS_MIN.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setDurationMin(m)}
                      className={`min-h-[44px] rounded-xl font-mono-num text-sm font-semibold border transition ${
                        durationMin === m
                          ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                          : 'border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]'
                      }`}
                    >
                      {m}p
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setDurationMin((v) => Math.max(1, v - 1))}
                    className="min-h-[40px] min-w-[40px] rounded-xl border border-[var(--border)] flex items-center justify-center"
                    aria-label="Giảm 1 phút"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="font-mono-num text-lg font-semibold w-24 text-center">
                    {durationMin} phút
                  </span>
                  <button
                    type="button"
                    onClick={() => setDurationMin((v) => Math.min(MAX_DURATION_MIN, v + 1))}
                    className="min-h-[40px] min-w-[40px] rounded-xl border border-[var(--border)] flex items-center justify-center"
                    aria-label="Tăng 1 phút"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Bottle Milk Source & FIFO Bag Picker */}
          {type === 'feed_bottle' && (
            <div className="space-y-3">
              <span className="block text-sm font-medium text-[var(--foreground)]">Nguồn sữa</span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { id: 'fresh' as MilkSource, label: 'Mẹ tươi' },
                  { id: 'chilled' as MilkSource, label: 'Trữ mát' },
                  { id: 'frozen' as MilkSource, label: 'Trữ đông' },
                  { id: 'formula' as MilkSource, label: 'Công thức' },
                ].map((src) => (
                  <button
                    key={src.id}
                    type="button"
                    onClick={() => setMilkSource(src.id)}
                    className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold border transition whitespace-nowrap ${
                      milkSource === src.id
                        ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                        : 'border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]'
                    }`}
                  >
                    {src.label}
                  </button>
                ))}
              </div>

              {!isEditing && (milkSource === 'chilled' || milkSource === 'frozen') && (
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--foreground)]">
                      Trừ từ kho (túi đang dở / cũ nhất trước)
                    </span>
                    {selectedBagId && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedBagId('');
                          setManualBagMode(false);
                        }}
                        className="text-[var(--muted)] underline"
                      >
                        Không trừ kho
                      </button>
                    )}
                  </div>
                  {conflictWarning && (
                    <p className="text-xs text-[var(--warning)]">
                      Túi vừa chọn vừa được thiết bị khác dùng xong — hãy chọn túi còn trống bên dưới.
                    </p>
                  )}
                  {matchingBags.length === 0 ? (
                    <p className="text-xs text-[var(--muted)]">
                      Chưa có túi {milkSource === 'chilled' ? 'ngăn mát' : 'ngăn đông'} nào trong kho. Vẫn
                      ghi cữ bú bình thường.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-44 overflow-y-auto">
                      {matchingBags.slice(0, 6).map((bag, idx) => {
                        const expiry = getStashExpiryInfo(bag, nowMs);
                        const active = selectedBagId === bag.id;
                        const orig = getBagOriginalMl(bag);
                        const used = getBagUsedMl(bag);
                        const rem = getBagRemainingMl(bag);
                        const isOpen = isBagOpenPartial(bag);
                        return (
                          <div
                            key={bag.id}
                            className={`w-full min-h-[46px] px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-xs transition ${
                              active
                                ? 'border-[var(--primary)] bg-[var(--primary-soft)]'
                                : 'border-[var(--border)] bg-[var(--surface)]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => handleSelectBag(bag)}
                              className="min-w-0 flex-1 text-left"
                            >
                              <span className="block truncate">
                                {isOpen ? (
                                  orig > 0 ? (
                                    <strong className="font-mono-num text-[var(--primary)]">
                                      Còn {rem}/{orig} ml
                                    </strong>
                                  ) : (
                                    <strong className="font-mono-num text-[var(--warning)]">
                                      {used} + ? ml
                                    </strong>
                                  )
                                ) : orig === 0 ? (
                                  <strong className="text-[var(--warning)]">Chưa ghi ml</strong>
                                ) : (
                                  <strong className="font-mono-num text-[var(--foreground)]">
                                    {rem} ml
                                  </strong>
                                )}
                                <span className="text-[var(--muted)]">
                                  {' '}
                                  · {formatDateTimeShortVi(bag.pumpedAt)}
                                  {isOpen ? ' · Đang dở' : idx === 0 ? ' · Cũ nhất' : ''}
                                </span>
                              </span>
                              <span
                                className={`block text-[11px] mt-0.5 ${
                                  expiry.state === 'expired'
                                    ? 'text-[var(--danger)]'
                                    : expiry.state === 'soon'
                                    ? 'text-[var(--warning)]'
                                    : 'text-[var(--muted)]'
                                }`}
                              >
                                {expiry.remainingText}
                              </span>
                            </button>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {orig > 0 && rem > 0 && rem !== effectiveTotalMl && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleSelectBag(bag);
                                    setAmountValue(rem);
                                    setKeepBagRemaining(false);
                                    setManualBagMode(true);
                                  }}
                                  className="min-h-[30px] px-2 rounded-lg border border-[var(--border)] bg-[var(--background)] font-mono-num text-[11px] font-semibold text-[var(--foreground)] hover:opacity-85 whitespace-nowrap"
                                >
                                  Lấy {rem}
                                </button>
                              )}
                              {active && <Check className="w-3.5 h-3.5 text-[var(--primary)]" />}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {selectedBag && !conflictWarning && (
                    <div className="pt-2.5 border-t border-[var(--border)] space-y-2">
                      <span className="block text-xs font-medium text-[var(--foreground)]">
                        Sau cữ này, túi sữa:
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setManualBagMode(true);
                            setKeepBagRemaining(true);
                          }}
                          className={`min-h-[38px] px-2 rounded-xl text-xs font-semibold border transition ${
                            keepBagRemaining
                              ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                              : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
                          }`}
                        >
                          Còn dư, cất tiếp
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setManualBagMode(true);
                            setKeepBagRemaining(false);
                          }}
                          className={`min-h-[38px] px-2 rounded-xl text-xs font-semibold border transition ${
                            !keepBagRemaining
                              ? 'border-[var(--foreground)] bg-[var(--surface-subtle)] text-[var(--foreground)]'
                              : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
                          }`}
                        >
                          Đã dùng hết
                        </button>
                      </div>
                      <p className="text-[11px] text-[var(--muted)] leading-snug">
                        {(() => {
                          const orig = getBagOriginalMl(selectedBag);
                          const used = getBagUsedMl(selectedBag);
                          const nextUsed = used + Math.max(0, effectiveTotalMl);
                          if (!keepBagRemaining) {
                            return orig > 0
                              ? `Sẽ đóng túi sang Đã dùng (tổng đã lấy: ${nextUsed}/${orig} ml).`
                              : `Sẽ đóng túi sang Đã dùng (tổng đã lấy: ${nextUsed} ml).`;
                          }
                          if (orig > 0) {
                            const nextRem = Math.max(0, orig - nextUsed);
                            return nextRem === 0
                              ? `Bú đủ ${orig} ml — app sẽ tự đóng túi sang Đã dùng.`
                              : `Sẽ giữ lại ${nextRem} ml trong kho (đã lấy ${nextUsed}/${orig} ml).`;
                          }
                          return `Sẽ giữ lại dạng ${nextUsed} + ? ml. Chỉ cất tiếp phần sữa chưa rót cho bé bú trực tiếp từ bình.`;
                        })()}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Pump: Duration + Auto-add to Stash */}
          {type === 'pump' && (
            <div className="space-y-4">
              {!isEditing && (
                <div className="space-y-2">
                  <span className="block text-sm font-medium text-[var(--foreground)]">
                    Cất ngay vào kho sữa
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setSaveToStash('chilled')}
                      className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold border flex items-center justify-center gap-1.5 transition ${
                        saveToStash === 'chilled'
                          ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                          : 'border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]'
                      }`}
                    >
                      <Thermometer className="w-3.5 h-3.5" />
                      <span>Trữ mát</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSaveToStash('frozen')}
                      className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold border flex items-center justify-center gap-1.5 transition ${
                        saveToStash === 'frozen'
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]'
                      }`}
                    >
                      <Snowflake className="w-3.5 h-3.5" />
                      <span>Trữ đông</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSaveToStash(null)}
                      className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold border transition ${
                        saveToStash === null
                          ? 'border-[var(--foreground)] bg-[var(--surface-subtle)] text-[var(--foreground)]'
                          : 'border-[var(--border)] bg-[var(--background)] text-[var(--muted)]'
                      }`}
                    >
                      Không cất
                    </button>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-[var(--foreground)]">Thời lượng hút</span>
                <div className="flex items-center gap-2">
                  {[15, 20, 25, 30].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setDurationMin(m)}
                      className={`min-h-[38px] px-3 rounded-xl font-mono-num text-xs font-semibold border transition ${
                        durationMin === m
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]'
                      }`}
                    >
                      {m}p
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Time & Caregiver */}
          <div className="space-y-3 pt-2 border-t border-[var(--border)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-[var(--foreground)]">Thời gian</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    adjustTimeOffset(0);
                    setShowCustomTime(false);
                  }}
                  className="min-h-[36px] px-2.5 rounded-lg text-xs font-semibold bg-[var(--surface-subtle)] text-[var(--foreground)] hover:opacity-85"
                >
                  Bây giờ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    adjustTimeOffset(-15);
                    setShowCustomTime(true);
                  }}
                  className="min-h-[36px] px-2.5 rounded-lg text-xs font-semibold bg-[var(--surface-subtle)] text-[var(--foreground)] hover:opacity-85"
                >
                  -15p
                </button>
                <button
                  type="button"
                  onClick={() => {
                    adjustTimeOffset(-30);
                    setShowCustomTime(true);
                  }}
                  className="min-h-[36px] px-2.5 rounded-lg text-xs font-semibold bg-[var(--surface-subtle)] text-[var(--foreground)] hover:opacity-85"
                >
                  -30p
                </button>
                <button
                  type="button"
                  onClick={() => setShowCustomTime((v) => !v)}
                  className="min-h-[36px] px-2.5 rounded-lg text-xs font-semibold text-[var(--primary)] hover:bg-[var(--primary-soft)]"
                >
                  Chọn giờ
                </button>
              </div>
            </div>

            {showCustomTime && (
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--background)] px-4 py-3.5 flex flex-col items-center gap-3">
                <TimeInput24
                  value={timeStr}
                  onChange={setTimeStr}
                  size="lg"
                  label="Nhập trực tiếp giờ (24h)"
                />
                <input
                  type="date"
                  value={dateStr}
                  max={formatDateInputValue(nowMs)}
                  onChange={(e) => setDateStr(e.target.value)}
                  className="w-full max-w-[200px] min-h-[40px] px-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] font-mono-num text-sm text-center"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium text-[var(--foreground)] mr-1">Người ghi:</span>
              {family.caregivers.map((cg) => (
                <button
                  key={cg}
                  type="button"
                  onClick={() => setCaregiver(cg)}
                  className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold border transition ${
                    caregiver === cg
                      ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                      : 'border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]'
                  }`}
                >
                  {cg}
                </button>
              ))}
            </div>

            <input
              type="text"
              maxLength={MAX_LOG_NOTE_LEN}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ghi chú ngắn (tùy chọn)..."
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-sm text-[var(--foreground)] placeholder:text-[var(--muted)]/60"
            />
          </div>

          {error && (
            <p className="text-sm text-[var(--danger)] bg-[var(--danger-soft)] rounded-2xl px-4 py-3">
              {error}
            </p>
          )}

          {/* Action footer */}
          <div className="pt-1 flex items-center gap-2 pb-safe">
            {isEditing && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleDelete()}
                className={`min-h-[52px] px-4 rounded-2xl border text-sm font-semibold flex items-center gap-1.5 transition whitespace-nowrap shrink-0 ${
                  confirmDelete
                    ? 'border-[var(--danger)] bg-[var(--danger)] text-[#FFF9F2]'
                    : 'border-[var(--border)] text-[var(--danger)] hover:bg-[var(--danger-soft)]'
                }`}
              >
                <Trash2 className="w-4 h-4" />
                <span>{confirmDelete ? 'Chạm lần nữa xóa' : 'Xóa'}</span>
              </button>
            )}
            <button
              type="submit"
              disabled={submitting}
              className={`flex-1 min-h-[52px] rounded-2xl text-[#FFF9F2] text-sm font-semibold hover:opacity-95 active:scale-[0.99] transition disabled:opacity-60 ${
                type === 'pump' ? 'bg-[var(--accent)]' : 'bg-[var(--primary)]'
              }`}
            >
              {submitting ? 'Đang lưu...' : isEditing ? 'Cập nhật' : 'Lưu cữ này'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
