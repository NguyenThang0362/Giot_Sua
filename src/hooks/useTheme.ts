import { useCallback, useEffect, useState } from 'react';
import {
  getSavedNightHours,
  getSavedThemeMode,
  saveNightHours,
  saveThemeMode,
} from '../lib/storage';
import { isNightTimeMs } from '../lib/time';
import type { ThemeMode } from '../lib/types';

export function useTheme(nowMs: number, nightStartHour?: number, nightEndHour?: number) {
  const [mode, setModeState] = useState<ThemeMode>(() => getSavedThemeMode());
  const savedHours = getSavedNightHours();
  const start = nightStartHour ?? savedHours.start;
  const end = nightEndHour ?? savedHours.end;

  useEffect(() => {
    saveNightHours(start, end);
  }, [start, end]);

  const isNightNow = isNightTimeMs(nowMs, start, end);
  const isDark = mode === 'dark' || (mode === 'auto' && isNightNow);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', isDark ? '#14100D' : '#FAF7F2');
    }
  }, [isDark]);

  const setMode = useCallback((next: ThemeMode) => {
    saveThemeMode(next);
    setModeState(next);
  }, []);

  const cycleMode = useCallback(() => {
    const next: ThemeMode = mode === 'auto' ? 'dark' : mode === 'dark' ? 'light' : 'auto';
    setMode(next);
    return next;
  }, [mode, setMode]);

  return { mode, setMode, cycleMode, isDark, isNightNow };
}
