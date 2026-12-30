import React, { useMemo, useState } from 'react';
import {
  Plus,
  Snowflake,
  Thermometer,
  Trash2,
  ArrowDownToLine,
  Check,
  X,
} from 'lucide-react';
import { MAX_STASH_ML, MAX_STASH_NOTE_LEN } from '../lib/constants';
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
  onAddBag: (input: {
    volumeMl: number;
    storage: StashStorage;
    pumpedAt: number;
    note: string;
  }) => Promise<void>;
  onThawBag: (bag: StashBag) => Promise<void>;
  onUseBag: (bag: StashBag, alsoLogFeed: boolean) => Promise<void>;
  onDeleteBag: (bag: StashBag) => Promise<void>;
}

export const StashView: React.FC<Props> = ({
  stash,
  nowMs,
  onAddBag,
  onThawBag,
  onUseBag,
  onDeleteBag,
}) => {
  const [filter, setFilter] = useState<'chilled' | 'frozen'>('chilled');
  const [showAdd, setShowAdd] = useState(false);
  const [newVolume, setNewVolume] = useState(120);
  const [newStorage, setNewStorage] = useState<StashStorage>('chilled');
  const [newDate, setNewDate] = useState(() => formatDateInputValue(nowMs));
  const [newTime, setNewTime] = useState(() => formatTimeInputValue(nowMs));
  const [newNote, setNewNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [useDialogBag, setUseDialogBag] = useState<StashBag | null>(null);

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
  const displayed = filter === 'chilled' ? chilledBags : frozenBags;

  const handleOpenAdd = () => {
    setNewStorage(filter);
    setNewDate(formatDateInputValue(nowMs));
    setNewTime(formatTimeInputValue(nowMs));
    setNewVolume(120);
    setNewNote('');
    setShowAdd(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newVolume < 1 || newVolume > MAX_STASH_ML) return;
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
          <p className="text-[11px] text-[var(--muted)] mt-0.5">{chilledBags.length} túi · tối đa 4 ngày</p>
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
          <p className="text-[11px] text-[var(--muted)] mt-0.5">{frozenBags.length} túi · tối đa 6 tháng</p>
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
          <div className="grid grid-cols-3 gap-2">
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_STASH_ML}
              value={newVolume}
              onChange={(e) => setNewVolume(parseInt(e.target.value || '0', 10))}
              placeholder="ml"
              className="min-h-[44px] px-3 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono-num text-sm"
            />
            <input
              type="date"
              value={newDate}
              max={formatDateInputValue(nowMs)}
              onChange={(e) => setNewDate(e.target.value)}
              className="min-h-[44px] px-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono-num text-xs"
            />
            <input
              type="time"
              value={newTime}
              onChange={(e) => setNewTime(e.target.value)}
              className="min-h-[44px] px-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono-num text-xs"
            />
          </div>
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
                      <span className="font-mono-num text-lg font-semibold text-[var(--foreground)]">
                        {bag.volumeMl} ml
                      </span>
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
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {bag.storage === 'frozen' && (
                      <button
                        type="button"
                        onClick={() => void onThawBag(bag)}
                        className="min-h-[40px] px-3 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-semibold text-[var(--foreground)] flex items-center gap-1.5 hover:bg-[var(--surface-subtle)] whitespace-nowrap"
                      >
                        <ArrowDownToLine className="w-3.5 h-3.5 text-[var(--primary)]" />
                        <span>Rã đông</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setUseDialogBag(bag)}
                      className="min-h-[40px] px-3 rounded-xl bg-[var(--primary-soft)] text-[var(--primary)] text-xs font-semibold flex items-center gap-1.5 hover:opacity-90 whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Đã dùng</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (confirmDel) {
                          void onDeleteBag(bag);
                          setConfirmDeleteId(null);
                        } else {
                          setConfirmDeleteId(bag.id);
                          window.setTimeout(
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
              Dùng túi {useDialogBag.volumeMl} ml
            </h3>
            <p className="text-sm text-[var(--muted)] leading-relaxed">
              Bạn có muốn ghi luôn thành một cữ bé bú bình lúc này không?
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={async () => {
                  const target = useDialogBag;
                  setUseDialogBag(null);
                  await onUseBag(target, true);
                }}
                className="w-full min-h-[48px] rounded-2xl bg-[var(--primary)] text-[#FFF9F2] text-sm font-semibold"
              >
                Trừ kho &amp; ghi cữ bé bú
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = useDialogBag;
                  setUseDialogBag(null);
                  await onUseBag(target, false);
                }}
                className="w-full min-h-[48px] rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--foreground)] text-sm font-semibold"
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
