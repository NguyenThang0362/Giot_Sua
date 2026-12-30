import React, { useEffect, useRef, useState } from 'react';
import { pad2 } from '../lib/time';

interface Props {
  value: string; // "HH:MM"
  onChange: (nextValue: string) => void;
  size?: 'lg' | 'md';
  label?: string;
}

function splitTime(value: string): [string, string] {
  const m = value.match(/^(\d{1,2}):(\d{1,2})$/);
  if (!m) return ['00', '00'];
  const h = Math.max(0, Math.min(23, parseInt(m[1], 10)));
  const min = Math.max(0, Math.min(59, parseInt(m[2], 10)));
  return [pad2(h), pad2(min)];
}

/**
 * Centered 24-hour direct-typing time input (HH : MM).
 * Replaces native <input type="time"> so iOS/Android never open spinning wheel pickers.
 */
export const TimeInput24: React.FC<Props> = ({
  value,
  onChange,
  size = 'lg',
  label,
}) => {
  const [hourDraft, setHourDraft] = useState(() => splitTime(value)[0]);
  const [minDraft, setMinDraft] = useState(() => splitTime(value)[1]);
  const minInputRef = useRef<HTMLInputElement | null>(null);
  const lastEmittedRef = useRef<string>(value);

  // Sync only when value changes externally (e.g., tapping "Bây giờ", "-15p", "-30p")
  useEffect(() => {
    if (value !== lastEmittedRef.current) {
      const [h, m] = splitTime(value);
      setHourDraft(h);
      setMinDraft(m);
      lastEmittedRef.current = value;
    }
  }, [value]);

  const emitTime = (hRaw: string, mRaw: string) => {
    const h = hRaw === '' ? 0 : Math.max(0, Math.min(23, parseInt(hRaw, 10) || 0));
    const m = mRaw === '' ? 0 : Math.max(0, Math.min(59, parseInt(mRaw, 10) || 0));
    const next = `${pad2(h)}:${pad2(m)}`;
    lastEmittedRef.current = next;
    onChange(next);
  };

  const handleHourChange = (raw: string) => {
    const digits = raw.replace(/\D+/g, '').slice(0, 2);
    if (digits.length === 2) {
      const clamped = Math.max(0, Math.min(23, parseInt(digits, 10)));
      const padded = pad2(clamped);
      setHourDraft(padded);
      emitTime(padded, minDraft);
      minInputRef.current?.focus();
      minInputRef.current?.select();
      return;
    }
    setHourDraft(digits);
    if (digits !== '') {
      emitTime(digits, minDraft);
    }
  };

  const handleHourBlur = () => {
    const h = hourDraft === '' ? splitTime(value)[0] : pad2(Math.max(0, Math.min(23, parseInt(hourDraft, 10) || 0)));
    setHourDraft(h);
    emitTime(h, minDraft);
  };

  const handleMinChange = (raw: string) => {
    const digits = raw.replace(/\D+/g, '').slice(0, 2);
    if (digits.length === 2) {
      const clamped = Math.max(0, Math.min(59, parseInt(digits, 10)));
      const padded = pad2(clamped);
      setMinDraft(padded);
      emitTime(hourDraft, padded);
      return;
    }
    setMinDraft(digits);
    if (digits !== '') {
      emitTime(hourDraft, digits);
    }
  };

  const handleMinBlur = () => {
    const m = minDraft === '' ? splitTime(value)[1] : pad2(Math.max(0, Math.min(59, parseInt(minDraft, 10) || 0)));
    setMinDraft(m);
    emitTime(hourDraft, m);
  };

  const isLg = size === 'lg';

  return (
    <div className="flex flex-col items-center gap-1.5">
      {label && <span className="text-[11px] font-medium text-[var(--muted)]">{label}</span>}
      <div className="inline-flex items-center justify-center gap-1.5">
        <div className="flex flex-col items-center gap-0.5">
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={2}
            aria-label="Giờ"
            value={hourDraft}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => handleHourChange(e.target.value)}
            onBlur={handleHourBlur}
            placeholder="00"
            className={`text-center font-mono-num font-semibold rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] ${
              isLg ? 'w-[60px] h-[48px] text-2xl' : 'w-[50px] h-[42px] text-lg'
            }`}
          />
          <span className="text-[10px] text-[var(--muted)]">Giờ</span>
        </div>

        <span
          aria-hidden="true"
          className={`font-mono-num font-bold text-[var(--muted)] -mt-4 ${
            isLg ? 'text-2xl px-0.5' : 'text-lg'
          }`}
        >
          :
        </span>

        <div className="flex flex-col items-center gap-0.5">
          <input
            ref={minInputRef}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={2}
            aria-label="Phút"
            value={minDraft}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => handleMinChange(e.target.value)}
            onBlur={handleMinBlur}
            placeholder="00"
            className={`text-center font-mono-num font-semibold rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] ${
              isLg ? 'w-[60px] h-[48px] text-2xl' : 'w-[50px] h-[42px] text-lg'
            }`}
          />
          <span className="text-[10px] text-[var(--muted)]">Phút</span>
        </div>
      </div>
    </div>
  );
};
