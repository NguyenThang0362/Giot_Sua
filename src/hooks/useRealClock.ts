import { useEffect, useState } from 'react';
import { clearSavedServerOffsetMs } from '../lib/storage';

/**
 * Đồng hồ thời gian thực dựa trực tiếp trên đồng hồ thiết bị (Date.now()).
 * Tự xóa key offset cũ (nếu máy từng lưu nhầm từ docData.updatedAt) để luôn khớp 100% giờ thực tế.
 * Đồng bộ lại ngay khi iPhone/Android mở lại từ màn hình khóa hoặc chuyển tab.
 */
export function useRealClock() {
  const [nowMs, setNowMs] = useState<number>(() => {
    clearSavedServerOffsetMs();
    return Date.now();
  });

  useEffect(() => {
    clearSavedServerOffsetMs();
    const syncNow = () => setNowMs(Date.now());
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
  }, []);

  return { nowMs };
}
