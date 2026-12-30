import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Snowflake,
  Thermometer,
  Trash2,
  ArrowDownToLine,
  Check,
  X,
  Pencil,
} from 'lucide-react';
import { MAX_STASH_ML, MAX_STASH_NOTE_LEN } from '../lib/constants';
import { parseClampedInt, sanitizeNumericDraft } from '../lib/numberInput';
import { TimeInput24 } from './TimeInput24';
import { useOverlayBackClose } from '../hooks/useOverlayBackClose';
import {
  formatDateInputValue,
  formatDateTimeShortVi,
  formatTimeInputValue,
  getStashExpiryInfo,
} from '../lib/time';
import type { StashBag, StashStorage } from '../lib/types';

interface Props {
  stash: StashBag[];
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
  onUpdateBagVolume: (bag: StashBag, volumeMl: number) => Promise<void>;
  onThawBag: (bag: StashBag) => Promise<void>;
  onUseBag: (bag: StashBag, alsoLogFeed: boolean, volumeMl?: number) => Promise<void>;
  onDeleteBag: (bag: StashBag) => Promise<void>;
}

export const StashView: React.FC<Props> = ({
  stash,
  nowMs,
  filter,
  onChangeFilter: setFilter,
  onAddBag,
  onUpdateBagVolume,
  onThawBag,
  onUseBag,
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
  const [editVolumeBag, setEditVolumeBag] = useState<StashBag | null>(null);
  const [editVolumeDraft, setEditVolumeDraft] = useState('');
  const [editVolumeError, setEditVolumeError] = useState('');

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
      stash
        .filter((b) => b.status === 'available' && b.storage === 'chilled')
        .sort((a, b) => a.pumpedAt - b.pumpedAt),
    [stash]
  );

  const frozenBags = useMemo(
    () =>
      stash
        .filter((b) => b.status === 'available' && b.storage === 'frozen')
        .sort((a, b) => a.pumpedAt - b.pumpedAt),
    [stash]
  );

  const chilledTotal = chilledBags.reduce((s, b) => s + b.volumeMl, 0);
  const frozenTotal = frozenBags.reduce((s, b) => s + b.volumeMl, 0);
  const chilledUnmeasured = chilledBags.filter((b) => b.volumeMl === 0).length;
  const frozenUnmeasured = frozenBags.filter((b) => b.volumeMl === 0).length;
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
              return (
                <li
                  key={bag.id}
                  className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      {bag.volumeMl === 0 ? (
                        <span className="text-sm font-semibold text-[var(--warning)]">
                          Chưa ghi ml
                        </span>
                      ) : (
                        <span className="font-mono-num text-lg font-semibold text-[var(--foreground)]">
                          {bag.volumeMl} ml
                        </span>
                      )}
                      {idx === 0 && (
                        <span className="text-xs font-semibold text-[var(--primary)]">
                          Dùng trước
                        </span>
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
                      {bag.volumeMl === 0 && (
                        <span className="text-[var(--warning)]"> · Nhắc điền khi dùng</span>
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {bag.volumeMl === 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditVolumeBag(bag);
                          setEditVolumeDraft('');
                          setEditVolumeError('');
                        }}
                        className="min-h-[40px] px-3 rounded-xl border border-[var(--warning)]/40 bg-[var(--warning-soft)] text-[var(--warning)] text-xs font-semibold flex items-center gap-1.5 hover:opacity-90 whitespace-nowrap"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Ghi ml</span>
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
                        setUseVolumeDraft(bag.volumeMl > 0 ? String(bag.volumeMl) : '');
                        setUseVolumeError('');
                      }}
                      className="min-h-[40px] px-3 rounded-xl bg-[var(--primary-soft)] text-[var(--primary)] text-xs font-semibold flex items-center gap-1.5 hover:opacity-90 whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Đã dùng</span>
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

      {/* Quick Edit Volume Modal */}
      {editVolumeBag && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-4 animate-fade-fast"
          onClick={() => setEditVolumeBag(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              const parsed = parseInt(editVolumeDraft.trim(), 10);
              if (
                !editVolumeDraft.trim() ||
                Number.isNaN(parsed) ||
                parsed < 1 ||
                parsed > MAX_STASH_ML
              ) {
                setEditVolumeError(`Nhập số ml từ 1 đến ${MAX_STASH_ML}.`);
                return;
              }
              const target = editVolumeBag;
              setModalSaving(true);
              setEditVolumeError('');
              try {
                await onUpdateBagVolume(target, parsed);
                setEditVolumeBag(null);
              } catch {
                setEditVolumeError('Không thể cập nhật lượng sữa. Vui lòng thử lại.');
              } finally {
                setModalSaving(false);
              }
            }}
            className="w-full max-w-sm rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4 animate-sheet-up"
          >
            <h3 className="font-display text-lg font-bold">Bổ sung lượng sữa</h3>
            <p className="text-xs text-[var(--muted)]">
              Túi vắt lúc{' '}
              <span className="font-mono-num">
                {formatDateTimeShortVi(editVolumeBag.pumpedAt)}
              </span>
            </p>
            <label className="block space-y-1">
              <span className="text-xs text-[var(--muted)]">Số ml thực tế</span>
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
                placeholder="Ví dụ: 120"
                className="w-full min-h-[48px] px-4 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono-num text-base"
              />
            </label>
            {editVolumeError && (
              <p className="text-xs text-[var(--danger)]">{editVolumeError}</p>
            )}
            <div className="space-y-2">
              <button
                type="submit"
                disabled={modalSaving}
                className="w-full min-h-[48px] rounded-2xl bg-[var(--primary)] text-[#FFF9F2] text-sm font-semibold disabled:opacity-60"
              >
                {modalSaving ? 'Đang lưu...' : 'Lưu lượng ml'}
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
      )}

      {/* Mark Bag Used Choice Modal */}
      {useDialogBag && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-4 animate-fade-fast"
          onClick={() => setUseDialogBag(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4 animate-sheet-up"
          >
            <h3 className="font-display text-lg font-bold">
              {useDialogBag.volumeMl === 0
                ? 'Dùng túi chưa ghi ml'
                : `Dùng túi ${useDialogBag.volumeMl} ml`}
            </h3>
            {useDialogBag.volumeMl === 0 ? (
              <div className="space-y-2">
                <p className="text-xs text-[var(--warning)] leading-relaxed">
                  Túi này chưa ghi ml lúc cất — nhập lượng sữa thực tế vừa đổ ra bình để tính đúng
                  tổng ml cho bé:
                </p>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoFocus
                  value={useVolumeDraft}
                  onChange={(e) => {
                    setUseVolumeDraft(sanitizeNumericDraft(e.target.value));
                    if (useVolumeError) setUseVolumeError('');
                  }}
                  placeholder="Nhập số ml (ví dụ: 120)"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono-num text-sm"
                />
                {useVolumeError && (
                  <p className="text-xs text-[var(--danger)]">{useVolumeError}</p>
                )}
              </div>
            ) : (
              <p className="text-sm text-[var(--muted)] leading-relaxed">
                Bạn có muốn ghi luôn thành một cữ bé bú bình lúc này không?
              </p>
            )}
            <div className="space-y-2">
              <button
                type="button"
                disabled={modalSaving}
                onClick={async () => {
                  const target = useDialogBag;
                  const finalMl =
                    target.volumeMl > 0
                      ? target.volumeMl
                      : parseClampedInt(useVolumeDraft, 0, MAX_STASH_ML, 0);
                  if (finalMl <= 0) {
                    setUseVolumeError('Nhập số ml bé bú để ghi cữ (lớn hơn 0 ml).');
                    return;
                  }
                  setModalSaving(true);
                  setUseVolumeError('');
                  try {
                    await onUseBag(target, true, finalMl);
                    setUseDialogBag(null);
                  } catch {
                    setUseVolumeError('Không thể cập nhật túi sữa. Vui lòng thử lại.');
                  } finally {
                    setModalSaving(false);
                  }
                }}
                className="w-full min-h-[48px] rounded-2xl bg-[var(--primary)] text-[#FFF9F2] text-sm font-semibold disabled:opacity-60"
              >
                {modalSaving ? 'Đang lưu...' : 'Trừ kho & ghi cữ bé bú'}
              </button>
              <button
                type="button"
                disabled={modalSaving}
                onClick={async () => {
                  const target = useDialogBag;
                  const finalMl =
                    target.volumeMl > 0
                      ? target.volumeMl
                      : parseClampedInt(useVolumeDraft, 0, MAX_STASH_ML, 0);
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
                className="w-full min-h-[48px] rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--foreground)] text-sm font-semibold disabled:opacity-60"
              >
                Chỉ đánh dấu đã dùng
              </button>
              <button
                type="button"
                onClick={() => setUseDialogBag(null)}
                className="w-full min-h-[40px] text-sm text-[var(--muted)]"
              >
                Hủy
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
