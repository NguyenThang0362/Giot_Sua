import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Minus,
  Snowflake,
  Thermometer,
  Trash2,
  ArrowDownToLine,
  Check,
  X,
  Pencil,
  ChevronDown,
  ChevronRight,
  RotateCcw,
} from 'lucide-react';
import { MAX_AMOUNT_ML, MAX_STASH_ML, MAX_STASH_NOTE_LEN } from '../lib/constants';
import { parseClampedInt, sanitizeNumericDraft } from '../lib/numberInput';
import { TimeInput24 } from './TimeInput24';
import { useOverlayBackClose } from '../hooks/useOverlayBackClose';
import {
  formatDateInputValue,
  formatDateTimeShortVi,
  formatTime24,
  formatTimeInputValue,
  getStashExpiryInfo,
} from '../lib/time';
import {
  findNearestMergeCandidate,
  getBagClosedAtMs,
  getBagOriginalMl,
  getBagRemainingMl,
  getBagTotalUsedForDisplay,
  getBagUsedCount,
  getBagUsedMl,
  isBagOpenPartial,
  sortAvailableBagsFifo,
} from '../lib/stash';
import type { CareLog, StashBag, StashStorage } from '../lib/types';

interface Props {
  stash: StashBag[];
  logs: CareLog[];
  nowMs: number;
  caregiver: string;
  filter: 'chilled' | 'frozen';
  onChangeFilter: (value: 'chilled' | 'frozen') => void;
  onAddBag: (input: {
    volumeMl: number;
    storage: StashStorage;
    pumpedAt: number;
    note: string;
  }) => Promise<void>;
  onUpdateBagVolume: (
    bag: StashBag,
    volumeMl: number,
    mode?: 'total' | 'remaining'
  ) => Promise<void>;
  onThawBag: (bag: StashBag) => Promise<void>;
  onDrawFromBag: (
    bag: StashBag,
    input: {
      amountMl: number;
      keepBagRemaining: boolean;
      happenedAt: number;
      mergeIntoLog?: CareLog | null;
    }
  ) => Promise<void>;
  onUseBag: (bag: StashBag, alsoLogFeed: boolean, volumeMl?: number) => Promise<void>;
  onRestoreBag: (bag: StashBag) => Promise<void>;
  onDeleteBag: (bag: StashBag) => Promise<void>;
}

export const StashView: React.FC<Props> = ({
  stash,
  logs,
  nowMs,
  filter,
  onChangeFilter: setFilter,
  onAddBag,
  onUpdateBagVolume,
  onThawBag,
  onDrawFromBag,
  onUseBag,
  onRestoreBag,
  onDeleteBag,
}) => {
  const [showAdd, setShowAdd] = useState(false);
  const [newVolumeDraft, setNewVolumeDraft] = useState('0');
  const [newVolumeError, setNewVolumeError] = useState('');
  const [newStorage, setNewStorage] = useState<StashStorage>('chilled');
  const [newDate, setNewDate] = useState(() => formatDateInputValue(nowMs));
  const [newTime, setNewTime] = useState(() => formatTimeInputValue(nowMs));
  const [newNote, setNewNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const confirmTimerRef = useRef<number | null>(null);
  const [actionError, setActionError] = useState('');
  const [modalSaving, setModalSaving] = useState(false);
  const [useDialogBag, setUseDialogBag] = useState<StashBag | null>(null);
  const [useVolumeDraft, setUseVolumeDraft] = useState('');
  const [useVolumeError, setUseVolumeError] = useState('');
  const [useKeepRemaining, setUseKeepRemaining] = useState(true);
  const [useManualMode, setUseManualMode] = useState(false);
  const [useShowCustomTime, setUseShowCustomTime] = useState(false);
  const [useDate, setUseDate] = useState(() => formatDateInputValue(nowMs));
  const [useTime, setUseTime] = useState(() => formatTimeInputValue(nowMs));
  const [useMergeWithRecent, setUseMergeWithRecent] = useState(true);
  const [editVolumeBag, setEditVolumeBag] = useState<StashBag | null>(null);
  const [editVolumeMode, setEditVolumeMode] = useState<'remaining' | 'total'>('remaining');
  const [editVolumeDraft, setEditVolumeDraft] = useState('');
  const [editVolumeError, setEditVolumeError] = useState('');
  const [showRecentUsed, setShowRecentUsed] = useState(false);

  useEffect(() => {
    return () => {
      if (confirmTimerRef.current) window.clearTimeout(confirmTimerRef.current);
    };
  }, []);

  useOverlayBackClose(showAdd, () => setShowAdd(false), 'stash-add');
  useOverlayBackClose(Boolean(editVolumeBag), () => setEditVolumeBag(null), 'stash-edit-vol');
  useOverlayBackClose(Boolean(useDialogBag), () => setUseDialogBag(null), 'stash-use');

  const chilledBags = useMemo(
    () =>
      sortAvailableBagsFifo(
        stash.filter((b) => b.status === 'available' && b.storage === 'chilled')
      ),
    [stash]
  );

  const frozenBags = useMemo(
    () =>
      sortAvailableBagsFifo(
        stash.filter((b) => b.status === 'available' && b.storage === 'frozen')
      ),
    [stash]
  );

  const recentUsedBags = useMemo(() => {
    const cutoff = nowMs - 7 * 24 * 60 * 60 * 1000;
    return stash
      .filter((b) => b.status === 'used' && getBagClosedAtMs(b) >= cutoff)
      .sort((a, b) => getBagClosedAtMs(b) - getBagClosedAtMs(a))
      .slice(0, 20);
  }, [stash, nowMs]);

  const chilledTotal = chilledBags.reduce((s, b) => s + getBagRemainingMl(b), 0);
  const frozenTotal = frozenBags.reduce((s, b) => s + getBagRemainingMl(b), 0);
  const chilledOpenUnknown = chilledBags.filter(
    (b) => isBagOpenPartial(b) && getBagOriginalMl(b) === 0
  ).length;
  const frozenOpenUnknown = frozenBags.filter(
    (b) => isBagOpenPartial(b) && getBagOriginalMl(b) === 0
  ).length;
  const chilledUnmeasured = chilledBags.filter(
    (b) => !isBagOpenPartial(b) && getBagOriginalMl(b) === 0
  ).length;
  const frozenUnmeasured = frozenBags.filter(
    (b) => !isBagOpenPartial(b) && getBagOriginalMl(b) === 0
  ).length;
  const displayed = filter === 'chilled' ? chilledBags : frozenBags;

  const handleOpenAdd = () => {
    setNewStorage(filter);
    setNewDate(formatDateInputValue(nowMs));
    setNewTime(formatTimeInputValue(nowMs));
    setNewVolumeDraft('0');
    setNewVolumeError('');
    setNewNote('');
    setShowAdd(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newVolumeDraft.trim();
    const parsed = trimmed === '' ? 0 : parseInt(trimmed, 10);
    if (Number.isNaN(parsed) || parsed < 0 || parsed > MAX_STASH_ML) {
      setNewVolumeError(`Nhập dung tích từ 0 đến ${MAX_STASH_ML} ml.`);
      return;
    }
    setNewVolumeError('');
    const newVolume = parseClampedInt(trimmed, 0, MAX_STASH_ML, 0);
    const dm = newDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const tm = newTime.match(/^(\d{2}):(\d{2})$/);
    const pumpedAt =
      dm && tm
        ? new Date(
            parseInt(dm[1], 10),
            parseInt(dm[2], 10) - 1,
            parseInt(dm[3], 10),
            parseInt(tm[1], 10),
            parseInt(tm[2], 10)
          ).getTime()
        : nowMs;

    if (pumpedAt > nowMs + 10 * 60 * 1000) {
      setNewVolumeError('Mốc giờ vắt không thể ở tương lai.');
      return;
    }

    setSubmitting(true);
    try {
      await onAddBag({
        volumeMl: Math.round(newVolume),
        storage: newStorage,
        pumpedAt,
        note: newNote.trim().slice(0, MAX_STASH_NOTE_LEN),
      });
      setFilter(newStorage);
      setShowAdd(false);
    } catch (err) {
      setNewVolumeError(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Không thể lưu túi sữa. Vui lòng thử lại.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 pb-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight">Kho sữa mẹ</h1>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            FIFO — túi cũ nhất hiện lên đầu để dùng trước.
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenAdd}
          className="min-h-[40px] px-3.5 rounded-xl bg-[var(--primary)] text-[#FFF9F2] text-xs font-semibold flex items-center gap-1 hover:bg-[var(--primary-hover)] transition whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Thêm túi</span>
        </button>
      </div>

      {/* Summary Selector Cards */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => setFilter('chilled')}
          className={`text-left rounded-2xl border p-3.5 sm:p-4 transition ${
            filter === 'chilled'
              ? 'border-[var(--primary)] bg-[var(--primary-soft)]/60'
              : 'border-[var(--border)] bg-[var(--surface)]'
          }`}
        >
          <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--primary)]">
            <Thermometer className="w-3.5 h-3.5" />
            <span>Ngăn mát</span>
          </span>
          <p className="font-mono-num text-xl sm:text-2xl font-semibold mt-1.5 text-[var(--foreground)]">
            {chilledTotal}
            <span className="text-xs font-normal text-[var(--muted)] ml-1">ml</span>
          </p>
          <p className="text-[11px] text-[var(--muted)] mt-0.5">
            {chilledBags.length} túi · tối đa 4 ngày
            {chilledOpenUnknown > 0 && (
              <span className="block text-[var(--warning)] font-medium mt-0.5">
                {chilledOpenUnknown} túi đang dở (+ ?)
              </span>
            )}
            {chilledUnmeasured > 0 && (
              <span className="block text-[var(--warning)] font-medium mt-0.5">
                {chilledUnmeasured} túi chưa ghi ml
              </span>
            )}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFilter('frozen')}
          className={`text-left rounded-2xl border p-3.5 sm:p-4 transition ${
            filter === 'frozen'
              ? 'border-[var(--accent)] bg-[var(--accent-soft)]/60'
              : 'border-[var(--border)] bg-[var(--surface)]'
          }`}
        >
          <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)]">
            <Snowflake className="w-3.5 h-3.5" />
            <span>Ngăn đông</span>
          </span>
          <p className="font-mono-num text-xl sm:text-2xl font-semibold mt-1.5 text-[var(--foreground)]">
            {frozenTotal}
            <span className="text-xs font-normal text-[var(--muted)] ml-1">ml</span>
          </p>
          <p className="text-[11px] text-[var(--muted)] mt-0.5">
            {frozenBags.length} túi · tối đa 6 tháng
            {frozenOpenUnknown > 0 && (
              <span className="block text-[var(--warning)] font-medium mt-0.5">
                {frozenOpenUnknown} túi đang dở (+ ?)
              </span>
            )}
            {frozenUnmeasured > 0 && (
              <span className="block text-[var(--warning)] font-medium mt-0.5">
                {frozenUnmeasured} túi chưa ghi ml
              </span>
            )}
          </p>
        </button>
      </div>

      {/* Add Standalone Bag Form */}
      {showAdd && (
        <form
          onSubmit={handleCreate}
          className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4 animate-sheet-up"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold">Thêm túi sữa lẻ vào kho</h2>
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center text-[var(--muted)] hover:bg-[var(--surface-subtle)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setNewStorage('chilled')}
              className={`min-h-[42px] rounded-xl text-sm font-semibold border ${
                newStorage === 'chilled'
                  ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                  : 'border-[var(--border)] bg-[var(--background)]'
              }`}
            >
              Ngăn mát
            </button>
            <button
              type="button"
              onClick={() => setNewStorage('frozen')}
              className={`min-h-[42px] rounded-xl text-sm font-semibold border ${
                newStorage === 'frozen'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border)] bg-[var(--background)]'
              }`}
            >
              Ngăn đông
            </button>
          </div>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-[var(--muted)]">Dung tích (ml)</span>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={newVolumeDraft}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => {
                    setNewVolumeDraft(sanitizeNumericDraft(e.target.value));
                    if (newVolumeError) setNewVolumeError('');
                  }}
                  onBlur={() => {
                    setNewVolumeDraft(
                      String(parseClampedInt(newVolumeDraft, 0, MAX_STASH_ML, 0))
                    );
                  }}
                  placeholder="0 ml"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono-num text-sm text-center"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-[var(--muted)]">Ngày vắt</span>
                <input
                  type="date"
                  value={newDate}
                  max={formatDateInputValue(nowMs)}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="w-full min-h-[44px] px-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono-num text-sm text-center"
                />
              </label>
            </div>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--background)] py-3 px-4 flex justify-center">
              <TimeInput24
                value={newTime}
                onChange={setNewTime}
                size="md"
                label="Giờ vắt (nhập trực tiếp 24h)"
              />
            </div>
          </div>
          {newVolumeError ? (
            <p className="text-xs text-[var(--danger)]">{newVolumeError}</p>
          ) : (
            <p className="text-xs text-[var(--muted)] leading-snug">
              Để <strong>0</strong> nếu chưa đo ml — khi đổ ra bình uống app sẽ nhắc bạn điền bổ
              sung sau.
            </p>
          )}
          <input
            type="text"
            maxLength={MAX_STASH_NOTE_LEN}
            value={newNote}
            onChange={(e) => setNewNote(e.target.value)}
            placeholder="Ghi chú (tùy chọn, ví dụ: hút buổi sáng)..."
            className="w-full min-h-[44px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-sm"
          />
          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] rounded-2xl bg-[var(--primary)] text-[#FFF9F2] text-sm font-semibold disabled:opacity-60"
          >
            {submitting ? 'Đang thêm...' : 'Lưu túi sữa'}
          </button>
        </form>
      )}

      {actionError && (
        <p className="text-xs text-[var(--danger)] bg-[var(--danger-soft)] rounded-2xl px-4 py-2.5">
          {actionError}
        </p>
      )}

      {/* Bags List */}
      <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
        {displayed.length === 0 ? (
          <div className="px-6 py-10 text-center space-y-1.5">
            <p className="text-sm font-medium text-[var(--foreground)]">
              Chưa có túi sữa nào trong {filter === 'chilled' ? 'ngăn mát' : 'ngăn đông'}
            </p>
            <p className="text-xs text-[var(--muted)]">
              Khi ghi cữ hút sữa, bật &ldquo;Cất ngay vào kho&rdquo; để tự động thêm túi mới.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {displayed.map((bag, idx) => {
              const expiry = getStashExpiryInfo(bag, nowMs);
              const confirmDel = confirmDeleteId === bag.id;
              const orig = getBagOriginalMl(bag);
              const used = getBagUsedMl(bag);
              const rem = getBagRemainingMl(bag);
              const isOpen = isBagOpenPartial(bag);
              return (
                <li
                  key={bag.id}
                  className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      {isOpen ? (
                        orig > 0 ? (
                          <span className="font-mono-num text-lg font-semibold text-[var(--foreground)]">
                            {rem} ml <span className="text-xs font-normal text-[var(--muted)]">còn lại</span>
                          </span>
                        ) : (
                          <span className="font-mono-num text-lg font-semibold text-[var(--warning)]">
                            {used} + ? ml
                          </span>
                        )
                      ) : orig === 0 ? (
                        <span className="text-sm font-semibold text-[var(--warning)]">
                          Chưa ghi ml
                        </span>
                      ) : (
                        <span className="font-mono-num text-lg font-semibold text-[var(--foreground)]">
                          {rem} ml
                        </span>
                      )}
                      {isOpen ? (
                        <span className="text-xs font-semibold text-[var(--primary)]">
                          Đang dở
                        </span>
                      ) : (
                        idx === 0 && (
                          <span className="text-xs font-semibold text-[var(--primary)]">
                            Dùng trước
                          </span>
                        )
                      )}
                      <span
                        className={`text-xs font-medium ${
                          expiry.state === 'expired'
                            ? 'text-[var(--danger)]'
                            : expiry.state === 'soon'
                            ? 'text-[var(--warning)]'
                            : 'text-[var(--muted)]'
                        }`}
                      >
                        {expiry.label}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--muted)] mt-0.5">
                      {isOpen && orig > 0 && (
                        <span>Đã lấy {used} / {orig} ml · </span>
                      )}
                      {isOpen && orig === 0 && (
                        <span className="text-[var(--warning)]">Chưa rõ tổng · </span>
                      )}
                      Vắt lúc{' '}
                      <span className="font-mono-num">{formatDateTimeShortVi(bag.pumpedAt)}</span>
                      {bag.thawedAt > 0 && (
                        <span>
                          {' '}
                          · Rã đông{' '}
                          <span className="font-mono-num">
                            {formatDateTimeShortVi(bag.thawedAt)}
                          </span>
                        </span>
                      )}
                      {bag.note ? <span> · {bag.note}</span> : null}
                      {!isOpen && orig === 0 && (
                        <span className="text-[var(--warning)]"> · Nhắc điền khi dùng</span>
                      )}
                    </p>
                    {isOpen && (
                      <p className="text-[11px] text-[var(--muted)]/90 mt-0.5">
                        Chỉ cất tiếp phần sữa chưa rót cho bé bú trực tiếp từ bình.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {(orig === 0 || isOpen) && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditVolumeBag(bag);
                          setEditVolumeMode(isOpen ? 'remaining' : 'total');
                          setEditVolumeDraft(
                            isOpen ? (orig > 0 ? String(rem) : '') : ''
                          );
                          setEditVolumeError('');
                        }}
                        className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 hover:opacity-90 whitespace-nowrap ${
                          orig === 0
                            ? 'border-[var(--warning)]/40 bg-[var(--warning-soft)] text-[var(--warning)]'
                            : 'border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]'
                        }`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>{isOpen ? (orig === 0 ? 'Điền ml' : 'Sửa ml') : 'Ghi ml'}</span>
                      </button>
                    )}
                    {bag.storage === 'frozen' && (
                      <button
                        type="button"
                        onClick={async () => {
                          setActionError('');
                          try {
                            await onThawBag(bag);
                          } catch {
                            setActionError('Không thể chuyển ngăn mát. Vui lòng thử lại.');
                          }
                        }}
                        className="min-h-[40px] px-3 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-semibold text-[var(--foreground)] flex items-center gap-1.5 hover:bg-[var(--surface-subtle)] whitespace-nowrap"
                      >
                        <ArrowDownToLine className="w-3.5 h-3.5 text-[var(--primary)]" />
                        <span>Rã đông</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setUseDialogBag(bag);
                        setUseVolumeDraft(orig > 0 && rem > 0 ? String(rem) : '');
                        setUseVolumeError('');
                        setUseManualMode(false);
                        setUseKeepRemaining(orig === 0);
                        setUseShowCustomTime(false);
                        setUseDate(formatDateInputValue(nowMs));
                        setUseTime(formatTimeInputValue(nowMs));
                        setUseMergeWithRecent(true);
                      }}
                      className="min-h-[40px] px-3 rounded-xl bg-[var(--primary-soft)] text-[var(--primary)] text-xs font-semibold flex items-center gap-1.5 hover:opacity-90 whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Lấy sữa</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (confirmDel) {
                          setActionError('');
                          setConfirmDeleteId(null);
                          if (confirmTimerRef.current) window.clearTimeout(confirmTimerRef.current);
                          try {
                            await onDeleteBag(bag);
                          } catch {
                            setActionError('Không thể xóa túi sữa. Vui lòng thử lại.');
                          }
                        } else {
                          setConfirmDeleteId(bag.id);
                          if (confirmTimerRef.current) window.clearTimeout(confirmTimerRef.current);
                          confirmTimerRef.current = window.setTimeout(
                            () => setConfirmDeleteId((cur) => (cur === bag.id ? null : cur)),
                            4000
                          );
                        }
                      }}
                      aria-label="Xóa túi sữa"
                      className={`min-h-[40px] px-2.5 rounded-xl border text-xs font-semibold flex items-center gap-1 transition whitespace-nowrap ${
                        confirmDel
                          ? 'border-[var(--danger)] bg-[var(--danger)] text-[#FFF9F2]'
                          : 'border-[var(--border)] text-[var(--muted)] hover:text-[var(--danger)]'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {confirmDel && <span>Xác nhận</span>}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Collapsible Recent Used Bags (7 days, max 20) — always visible so parents can find it */}
      <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowRecentUsed((v) => !v)}
          className="w-full px-5 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-[var(--surface-subtle)]/60 transition"
        >
          <span className="text-xs sm:text-sm font-semibold text-[var(--foreground)]">
            Túi đã dùng gần đây{' '}
            <span className="font-normal text-[var(--muted)]">
              ({recentUsedBags.length} túi · 7 ngày)
            </span>
          </span>
          {showRecentUsed ? (
            <ChevronDown className="w-4 h-4 text-[var(--muted)] shrink-0" />
          ) : (
            <ChevronRight className="w-4 h-4 text-[var(--muted)] shrink-0" />
          )}
        </button>
        {showRecentUsed &&
          (recentUsedBags.length === 0 ? (
            <p className="px-5 py-4 border-t border-[var(--border)] text-xs text-[var(--muted)] leading-relaxed">
              Chưa có túi nào được đánh dấu dùng hết trong 7 ngày qua. Nếu lỡ đóng nhầm túi, bạn
              có thể khôi phục 1 chạm tại đây.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
              {recentUsedBags.map((bag) => {
                const totalMl = getBagTotalUsedForDisplay(bag);
                const draws = getBagUsedCount(bag);
                const closedAt = getBagClosedAtMs(bag);
                return (
                  <li
                    key={bag.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[var(--foreground)]">
                        <span className="font-mono-num font-semibold">
                          {totalMl > 0 ? `${totalMl} ml` : 'Chưa ghi ml'}
                        </span>
                        <span className="text-[var(--muted)]">
                          {' '}
                          · {bag.storage === 'frozen' ? 'Ngăn đông' : 'Ngăn mát'}
                          {draws >= 2 ? ` · ${draws} lần lấy` : ''}
                        </span>
                      </p>
                      <p className="text-[11px] text-[var(--muted)] mt-0.5">
                        Vắt lúc{' '}
                        <span className="font-mono-num">{formatDateTimeShortVi(bag.pumpedAt)}</span>
                      </p>
                      <p className="text-[11px] text-[var(--muted)] mt-0.5">
                        Dùng lúc{' '}
                        <span className="font-mono-num">{formatDateTimeShortVi(closedAt)}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        setActionError('');
                        try {
                          await onRestoreBag(bag);
                        } catch {
                          setActionError('Không thể khôi phục túi sữa. Vui lòng thử lại.');
                        }
                      }}
                      className="min-h-[36px] px-3 rounded-xl border border-[var(--border)] bg-[var(--background)] text-[var(--primary)] font-semibold flex items-center gap-1.5 hover:bg-[var(--primary-soft)] whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Khôi phục</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ))}
      </section>

      {/* Quick Edit Volume Modal (supports dual Remaining / Total for open partial bags) */}
      {editVolumeBag && (() => {
        const used = getBagUsedMl(editVolumeBag);
        const parsedDraft = parseInt(editVolumeDraft.trim(), 10);
        const hasValidNum = !Number.isNaN(parsedDraft) && parsedDraft >= 1;
        return (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-4 animate-fade-fast"
            onClick={() => setEditVolumeBag(null)}
          >
            <form
              onClick={(e) => e.stopPropagation()}
              onSubmit={async (e) => {
                e.preventDefault();
                if (!editVolumeDraft.trim() || Number.isNaN(parsedDraft)) {
                  setEditVolumeError('Vui lòng nhập số ml hợp lệ.');
                  return;
                }
                if (used > 0) {
                  if (editVolumeMode === 'remaining') {
                    if (parsedDraft < 1 || parsedDraft > MAX_STASH_ML) {
                      setEditVolumeError(`Nhập số ml còn lại từ 1 đến ${MAX_STASH_ML}.`);
                      return;
                    }
                    if (used + parsedDraft > MAX_STASH_ML) {
                      setEditVolumeError(`Tổng (${used} + ${parsedDraft}) vượt quá ${MAX_STASH_ML} ml/túi.`);
                      return;
                    }
                  } else {
                    if (parsedDraft < used || parsedDraft > MAX_STASH_ML) {
                      setEditVolumeError(`Tổng ban đầu phải từ ${used} đến ${MAX_STASH_ML} ml.`);
                      return;
                    }
                  }
                } else if (parsedDraft < 1 || parsedDraft > MAX_STASH_ML) {
                  setEditVolumeError(`Nhập số ml từ 1 đến ${MAX_STASH_ML}.`);
                  return;
                }
                const target = editVolumeBag;
                setModalSaving(true);
                setEditVolumeError('');
                try {
                  await onUpdateBagVolume(target, parsedDraft, used > 0 ? editVolumeMode : 'total');
                  setEditVolumeBag(null);
                } catch {
                  setEditVolumeError('Không thể cập nhật lượng sữa. Vui lòng thử lại.');
                } finally {
                  setModalSaving(false);
                }
              }}
              className="w-full max-w-sm rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4 animate-sheet-up"
            >
              <div>
                <h3 className="font-display text-lg font-bold">
                  {used > 0 ? 'Cập nhật dung tích túi' : 'Bổ sung lượng sữa'}
                </h3>
                <p className="text-xs text-[var(--muted)] mt-0.5">
                  Túi vắt lúc{' '}
                  <span className="font-mono-num">
                    {formatDateTimeShortVi(editVolumeBag.pumpedAt)}
                  </span>
                  {used > 0 && (
                    <span> · đã lấy <strong className="font-mono-num">{used} ml</strong></span>
                  )}
                </p>
              </div>

              {used > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditVolumeMode('remaining');
                      setEditVolumeError('');
                    }}
                    className={`min-h-[38px] rounded-xl text-xs font-semibold border transition ${
                      editVolumeMode === 'remaining'
                        ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                        : 'border-[var(--border)] bg-[var(--background)] text-[var(--muted)]'
                    }`}
                  >
                    Còn lại trong túi
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditVolumeMode('total');
                      setEditVolumeError('');
                    }}
                    className={`min-h-[38px] rounded-xl text-xs font-semibold border transition ${
                      editVolumeMode === 'total'
                        ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                        : 'border-[var(--border)] bg-[var(--background)] text-[var(--muted)]'
                    }`}
                  >
                    Tổng ban đầu
                  </button>
                </div>
              )}

              <label className="block space-y-1">
                <span className="text-xs text-[var(--muted)]">
                  {used > 0
                    ? editVolumeMode === 'remaining'
                      ? 'Số ml còn lại trong túi'
                      : 'Tổng ml ban đầu lúc vắt'
                    : 'Số ml thực tế'}
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoFocus
                  value={editVolumeDraft}
                  onChange={(e) => {
                    setEditVolumeDraft(sanitizeNumericDraft(e.target.value));
                    if (editVolumeError) setEditVolumeError('');
                  }}
                  placeholder={used > 0 && editVolumeMode === 'remaining' ? 'Ví dụ: 50' : 'Ví dụ: 130'}
                  className="w-full min-h-[48px] px-4 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono-num text-base"
                />
              </label>

              {used > 0 && hasValidNum && !editVolumeError && (
                <p className="text-xs text-[var(--muted)]">
                  {editVolumeMode === 'remaining' ? (
                    <>
                      Tự hiểu tổng ban đầu:{' '}
                      <strong className="font-mono-num text-[var(--foreground)]">
                        {used} + {parsedDraft} = {used + parsedDraft} ml
                      </strong>
                    </>
                  ) : parsedDraft >= used ? (
                    <>
                      Còn lại trong kho:{' '}
                      <strong className="font-mono-num text-[var(--foreground)]">
                        {parsedDraft - used} ml
                      </strong>
                    </>
                  ) : null}
                </p>
              )}

              {editVolumeError && (
                <p className="text-xs text-[var(--danger)]">{editVolumeError}</p>
              )}
              <div className="space-y-2">
                <button
                  type="submit"
                  disabled={modalSaving}
                  className="w-full min-h-[48px] rounded-2xl bg-[var(--primary)] text-[#FFF9F2] text-sm font-semibold disabled:opacity-60"
                >
                  {modalSaving ? 'Đang lưu...' : 'Lưu cập nhật'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditVolumeBag(null)}
                  className="w-full min-h-[40px] text-sm text-[var(--muted)]"
                >
                  Hủy
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Draw Milk / Mark Used Modal — single home for partial bags */}
      {useDialogBag && (() => {
        const orig = getBagOriginalMl(useDialogBag);
        const rem = getBagRemainingMl(useDialogBag);
        const isOpen = isBagOpenPartial(useDialogBag);
        const used = getBagUsedMl(useDialogBag);
        const drawMl = parseClampedInt(useVolumeDraft, 0, MAX_AMOUNT_ML, 0);
        const nextUsed = used + Math.max(0, drawMl);
        const nextRem = orig > 0 ? Math.max(0, orig - nextUsed) : 0;

        const updateDrawDraft = (next: number) => {
          const clamped = Math.max(0, Math.min(MAX_AMOUNT_ML, Math.round(next)));
          setUseVolumeDraft(String(clamped));
          if (useVolumeError) setUseVolumeError('');
          if (!useManualMode) {
            if (orig > 0) {
              setUseKeepRemaining(clamped < rem);
            } else {
              setUseKeepRemaining(true);
            }
          }
        };

        const resolveHappenedAt = (): number => {
          if (!useShowCustomTime) return Date.now();
          const dm = useDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
          const tm = useTime.match(/^(\d{2}):(\d{2})$/);
          if (!dm || !tm) return nowMs;
          return new Date(
            parseInt(dm[1], 10),
            parseInt(dm[2], 10) - 1,
            parseInt(dm[3], 10),
            parseInt(tm[1], 10),
            parseInt(tm[2], 10),
            0,
            0
          ).getTime();
        };

        const quickPresets = [60, 80, 100, 120];

        return (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-4 animate-fade-fast"
            onClick={() => setUseDialogBag(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm max-h-[90vh] overflow-y-auto rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4 animate-sheet-up"
            >
              <div>
                <h3 className="font-display text-lg font-bold">
                  {isOpen
                    ? orig > 0
                      ? `Lấy sữa · còn ${rem}/${orig} ml`
                      : `Lấy sữa · đang dở (${used} + ? ml)`
                    : orig === 0
                    ? 'Lấy sữa từ túi chưa ghi ml'
                    : `Lấy sữa từ túi ${rem} ml`}
                </h3>
                <p className="text-xs text-[var(--muted)] mt-0.5">
                  Vắt lúc{' '}
                  <span className="font-mono-num">
                    {formatDateTimeShortVi(useDialogBag.pumpedAt)}
                  </span>
                  {useDialogBag.thawedAt > 0
                    ? ` · Rã đông ${formatDateTimeShortVi(useDialogBag.thawedAt)}`
                    : ''}
                </p>
              </div>

              {/* Amount Input with ±5 ml & odd-number box */}
              <div className="space-y-2">
                <span className="block text-xs font-medium text-[var(--foreground)]">
                  Lượng sữa bé bú lần này (ml)
                </span>
                <div className="flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => updateDrawDraft(drawMl - 5)}
                    className="min-h-[44px] min-w-[52px] rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] flex items-center justify-center gap-0.5 font-mono-num text-xs font-semibold hover:opacity-90 active:scale-95 transition"
                    aria-label="Giảm 5 ml"
                  >
                    <Minus className="w-3.5 h-3.5" />
                    <span>5</span>
                  </button>
                  <div className="flex items-baseline gap-1.5">
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      autoFocus
                      value={useVolumeDraft}
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => {
                        const sanitized = sanitizeNumericDraft(e.target.value);
                        setUseVolumeDraft(sanitized);
                        if (useVolumeError) setUseVolumeError('');
                        if (!useManualMode) {
                          const n = parseClampedInt(sanitized, 0, MAX_AMOUNT_ML, 0);
                          if (orig > 0) setUseKeepRemaining(n < rem);
                          else setUseKeepRemaining(true);
                        }
                      }}
                      placeholder={orig === 0 ? '80' : String(rem)}
                      className="w-24 min-h-[48px] px-2 text-center rounded-2xl border border-[var(--border)] bg-[var(--background)] font-mono-num text-2xl font-semibold focus:border-[var(--primary)]"
                    />
                    <span className="text-sm text-[var(--muted)]">ml</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => updateDrawDraft(drawMl + 5)}
                    className="min-h-[44px] min-w-[52px] rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] flex items-center justify-center gap-0.5 font-mono-num text-xs font-semibold hover:opacity-90 active:scale-95 transition"
                    aria-label="Tăng 5 ml"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>5</span>
                  </button>
                </div>
                <p className="text-center text-[11px] text-[var(--muted)]">
                  Chạm vào ô số để gõ số lẻ bất kỳ
                </p>
                <div className="flex flex-wrap justify-center gap-1.5 pt-0.5">
                  {quickPresets.map((ml) => (
                    <button
                      key={ml}
                      type="button"
                      onClick={() => updateDrawDraft(ml)}
                      className={`min-h-[34px] px-3 rounded-xl border font-mono-num text-xs font-semibold transition ${
                        drawMl === ml
                          ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                          : 'border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]'
                      }`}
                    >
                      {ml}
                    </button>
                  ))}
                  {orig > 0 && rem > 0 && !quickPresets.includes(rem) && (
                    <button
                      type="button"
                      onClick={() => {
                        setUseVolumeDraft(String(rem));
                        setUseKeepRemaining(false);
                        setUseManualMode(true);
                        if (useVolumeError) setUseVolumeError('');
                      }}
                      className={`min-h-[34px] px-3 rounded-xl border font-mono-num text-xs font-semibold transition ${
                        drawMl === rem
                          ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                          : 'border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]'
                      }`}
                    >
                      Hết {rem}
                    </button>
                  )}
                </div>
              </div>

              {/* Keep Remaining vs Close Bag Toggle */}
              <div className="pt-3 border-t border-[var(--border)] space-y-2">
                <span className="block text-xs font-medium text-[var(--foreground)]">
                  Sau lần lấy này, túi sữa:
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setUseManualMode(true);
                      setUseKeepRemaining(true);
                    }}
                    className={`min-h-[40px] px-2 rounded-xl text-xs font-semibold border transition ${
                      useKeepRemaining
                        ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                        : 'border-[var(--border)] bg-[var(--background)] text-[var(--muted)]'
                    }`}
                  >
                    Còn dư, cất tiếp
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUseManualMode(true);
                      setUseKeepRemaining(false);
                    }}
                    className={`min-h-[40px] px-2 rounded-xl text-xs font-semibold border transition ${
                      !useKeepRemaining
                        ? 'border-[var(--foreground)] bg-[var(--surface-subtle)] text-[var(--foreground)]'
                        : 'border-[var(--border)] bg-[var(--background)] text-[var(--muted)]'
                    }`}
                  >
                    Đã dùng hết
                  </button>
                </div>
                <p className="text-[11px] text-[var(--muted)] leading-snug">
                  {!useKeepRemaining
                    ? orig > 0
                      ? `Sẽ đóng túi sang Đã dùng (tổng đã lấy: ${nextUsed}/${orig} ml).`
                      : `Sẽ đóng túi sang Đã dùng (tổng đã lấy: ${nextUsed} ml).`
                    : orig > 0
                    ? nextRem === 0
                      ? `Bú đủ ${orig} ml — app sẽ tự đóng túi sang Đã dùng.`
                      : `Sẽ giữ lại ${nextRem} ml trong kho (đã lấy ${nextUsed}/${orig} ml).`
                    : `Sẽ giữ lại dạng ${nextUsed} + ? ml. Chỉ cất tiếp phần sữa chưa rót cho bé bú trực tiếp từ bình.`}
                </p>
              </div>

              {/* Compact optional feeding time */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[var(--muted)]">
                    Giờ bé bú: {useShowCustomTime ? `${useTime}` : 'Bây giờ'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (!useShowCustomTime) {
                        setUseDate(formatDateInputValue(nowMs));
                        setUseTime(formatTimeInputValue(nowMs));
                      }
                      setUseShowCustomTime((v) => !v);
                    }}
                    className="text-xs font-semibold text-[var(--primary)]"
                  >
                    {useShowCustomTime ? 'Dùng bây giờ' : 'Chỉnh giờ'}
                  </button>
                </div>
                {useShowCustomTime && (
                  <div className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-3 flex flex-col items-center gap-2.5">
                    <TimeInput24
                      value={useTime}
                      onChange={setUseTime}
                      size="md"
                      label="Giờ bé bú (24h)"
                    />
                    <input
                      type="date"
                      value={useDate}
                      max={formatDateInputValue(nowMs)}
                      onChange={(e) => setUseDate(e.target.value)}
                      className="w-full max-w-[190px] min-h-[38px] px-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] font-mono-num text-xs text-center"
                    />
                  </div>
                )}
              </div>

              {(() => {
                const candidateTime = resolveHappenedAt();
                const mergeCandidate =
                  drawMl > 0 ? findNearestMergeCandidate(logs, candidateTime) : null;
                const willMerge = Boolean(mergeCandidate && useMergeWithRecent);

                return (
                  <>
                    {mergeCandidate && (
                      <label className="flex items-start gap-2.5 rounded-2xl border border-[var(--primary)]/35 bg-[var(--primary-soft)]/55 px-3.5 py-2.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={useMergeWithRecent}
                          onChange={(e) => setUseMergeWithRecent(e.target.checked)}
                          className="mt-0.5 w-4 h-4 accent-[var(--primary)] shrink-0"
                        />
                        <span className="min-w-0 text-xs leading-snug">
                          <span className="block font-semibold text-[var(--foreground)]">
                            Gộp vào cữ{' '}
                            <span className="font-mono-num">
                              {formatTime24(mergeCandidate.happenedAt)}
                            </span>{' '}
                            · {mergeCandidate.milkSource === 'frozen' ? 'Trữ đông' : 'Trữ mát'} (
                            <span className="font-mono-num">{mergeCandidate.amountMl} ml</span>)
                          </span>
                          <span className="block text-[11px] text-[var(--muted)] mt-0.5">
                            {useMergeWithRecent ? (
                              <>
                                Sau khi gộp: 1 cữ duy nhất{' '}
                                <strong className="font-mono-num text-[var(--primary)]">
                                  {mergeCandidate.amountMl + drawMl} ml
                                </strong>
                              </>
                            ) : (
                              'Sẽ lưu thành một cữ bú riêng mới.'
                            )}
                          </span>
                        </span>
                      </label>
                    )}

                    {useVolumeError && (
                      <p className="text-xs text-[var(--danger)]">{useVolumeError}</p>
                    )}

                    <div className="space-y-2">
                      <button
                        type="button"
                        disabled={modalSaving}
                        onClick={async () => {
                          const target = useDialogBag;
                          if (drawMl <= 0) {
                            setUseVolumeError('Nhập số ml bé bú để ghi cữ (lớn hơn 0 ml).');
                            return;
                          }
                          const happenedAt = resolveHappenedAt();
                          if (happenedAt > nowMs + 10 * 60 * 1000) {
                            setUseVolumeError('Mốc giờ bé bú không thể ở tương lai.');
                            return;
                          }
                          const freshCandidate = useMergeWithRecent
                            ? findNearestMergeCandidate(logs, happenedAt)
                            : null;
                          setModalSaving(true);
                          setUseVolumeError('');
                          try {
                            await onDrawFromBag(target, {
                              amountMl: drawMl,
                              keepBagRemaining: useKeepRemaining,
                              happenedAt,
                              mergeIntoLog: freshCandidate,
                            });
                            setUseDialogBag(null);
                          } catch (err) {
                            setUseVolumeError(
                              err instanceof Error && !err.message.startsWith('{')
                                ? err.message
                                : 'Không thể cập nhật túi sữa. Vui lòng thử lại.'
                            );
                          } finally {
                            setModalSaving(false);
                          }
                        }}
                        className="w-full min-h-[48px] rounded-2xl bg-[var(--primary)] text-[#FFF9F2] text-sm font-semibold disabled:opacity-60"
                      >
                        {modalSaving
                          ? 'Đang lưu...'
                          : willMerge && mergeCandidate
                          ? `Lưu & gộp thành ${mergeCandidate.amountMl + drawMl} ml`
                          : 'Lưu cữ bé bú & trừ kho'}
                      </button>
                <button
                  type="button"
                  disabled={modalSaving}
                  onClick={async () => {
                    const target = useDialogBag;
                    const finalMl = drawMl > 0 ? drawMl : rem;
                    setModalSaving(true);
                    setUseVolumeError('');
                    try {
                      await onUseBag(target, false, finalMl);
                      setUseDialogBag(null);
                    } catch {
                      setUseVolumeError('Không thể cập nhật túi sữa. Vui lòng thử lại.');
                    } finally {
                      setModalSaving(false);
                    }
                  }}
                  className="w-full min-h-[44px] rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--foreground)] text-xs font-semibold disabled:opacity-60"
                >
                  Chỉ đánh dấu đã dùng hết
                </button>
                <button
                  type="button"
                  onClick={() => setUseDialogBag(null)}
                  className="w-full min-h-[38px] text-sm text-[var(--muted)]"
                >
                  Hủy
                </button>
              </div>
                  </>
                );
              })()}
            </div>
          </div>
        );
      })()}
    </div>
  );
};
