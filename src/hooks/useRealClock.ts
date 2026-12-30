import { useCallback, useEffect, useState } from 'react';
import { getSavedServerOffsetMs, saveServerOffsetMs } from '../lib/storage';

/**
 * Đồng hồ thời gian thực dựa trên Date.now() cộng độ lệch giờ với máy chủ Firestore.
 * Đồng bộ lại NGAY LẬP TỨC khi iPhone/Android mở lại từ màn hình khóa hoặc chuyển tab.
 */
export function useRealClock() {
  const [offsetMs, setOffsetMs] = useState<number>(() => getSavedServerOffsetMs());
  const [nowMs, setNowMs] = useState<number>(() => Date.now() + getSavedServerOffsetMs());

  const updateServerOffset = useCallback((serverTimestampMs: number) => {
    if (!Number.isFinite(serverTimestampMs) || serverTimestampMs <= 0) return;
    const rawOffset = serverTimestampMs - Date.now();
    // Only apply meaningful offsets within realistic skew bounds (< 12h)
    if (Math.abs(rawOffset) < 12 * 60 * 60 * 1000) {
      saveServerOffsetMs(rawOffset);
      setOffsetMs(rawOffset);
      setNowMs(Date.now() + rawOffset);
    }
  }, []);

  useEffect(() => {
    const syncNow = () => setNowMs(Date.now() + offsetMs);
    syncNow();

    const timer = window.setInterval(syncNow, 1000);
    const onWake = () => {
      if (document.visibilityState === 'visible') syncNow();
    };
    const onFocus = () => syncNow();
    const onPageShow = () => syncNow();
    const onOnline = () => syncNow();

    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onFocus);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('online', onOnline);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('online', onOnline);
    };
  }, [offsetMs]);

  return { nowMs, offsetMs, updateServerOffset };
}
