import type { ActiveDirectTimer, FamilyDoc, ThemeMode } from './types';
import { DEFAULT_NIGHT_END_HOUR, DEFAULT_NIGHT_START_HOUR } from './constants';

const KEYS = {
  familyId: 'giotsua_family_id',
  familyCache: 'giotsua_family_cache',
  themeMode: 'giotsua_theme_mode',
  nightStart: 'giotsua_night_start',
  nightEnd: 'giotsua_night_end',
  caregiver: 'giotsua_last_caregiver',
  activeTimer: 'giotsua_active_direct_timer',
  serverOffset: 'giotsua_server_offset_ms',
  lastReloadBuild: 'giotsua_last_reload_build',
};

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore quota/private mode errors
  }
}

function safeRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function getSavedFamilyId(): string {
  return safeGet(KEYS.familyId) || '';
}

export function saveFamilyId(familyId: string): void {
  safeSet(KEYS.familyId, familyId);
}

export function clearFamilyId(): void {
  safeRemove(KEYS.familyId);
  safeRemove(KEYS.familyCache);
}

export function getCachedFamily(expectedFamilyId: string): FamilyDoc | null {
  if (!expectedFamilyId) return null;
  const raw = safeGet(KEYS.familyCache);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<FamilyDoc>;
    if (
      parsed &&
      parsed.familyId === expectedFamilyId &&
      typeof parsed.babyName === 'string' &&
      typeof parsed.birthDate === 'string' &&
      typeof parsed.nightStartHour === 'number' &&
      typeof parsed.nightEndHour === 'number' &&
      Array.isArray(parsed.caregivers) &&
      parsed.caregivers.length > 0 &&
      parsed.monthlyOverrides &&
      typeof parsed.monthlyOverrides === 'object'
    ) {
      return {
        familyId: parsed.familyId,
        babyName: parsed.babyName,
        birthDate: parsed.birthDate,
        nightStartHour: parsed.nightStartHour,
        nightEndHour: parsed.nightEndHour,
        caregivers: parsed.caregivers,
        monthlyOverrides: parsed.monthlyOverrides,
      };
    }
  } catch {
    // ignore corrupt cache
  }
  return null;
}

export function saveCachedFamily(family: FamilyDoc): void {
  const plain: FamilyDoc = {
    familyId: family.familyId,
    babyName: family.babyName,
    birthDate: family.birthDate,
    nightStartHour: family.nightStartHour,
    nightEndHour: family.nightEndHour,
    caregivers: family.caregivers,
    monthlyOverrides: family.monthlyOverrides || {},
  };
  safeSet(KEYS.familyCache, JSON.stringify(plain));
  saveNightHours(family.nightStartHour, family.nightEndHour);
}

export function clearCachedFamily(): void {
  safeRemove(KEYS.familyCache);
}

export function getSavedThemeMode(): ThemeMode {
  const val = safeGet(KEYS.themeMode);
  if (val === 'light' || val === 'dark' || val === 'auto') return val;
  return 'auto';
}

export function saveThemeMode(mode: ThemeMode): void {
  safeSet(KEYS.themeMode, mode);
}

export function getSavedNightHours(): { start: number; end: number } {
  const s = parseInt(safeGet(KEYS.nightStart) || '', 10);
  const e = parseInt(safeGet(KEYS.nightEnd) || '', 10);
  return {
    start: Number.isInteger(s) && s >= 0 && s <= 23 ? s : DEFAULT_NIGHT_START_HOUR,
    end: Number.isInteger(e) && e >= 0 && e <= 23 ? e : DEFAULT_NIGHT_END_HOUR,
  };
}

export function saveNightHours(start: number, end: number): void {
  safeSet(KEYS.nightStart, String(start));
  safeSet(KEYS.nightEnd, String(end));
}

export function getSavedCaregiver(): string {
  return safeGet(KEYS.caregiver) || 'Mẹ';
}

export function saveCaregiver(name: string): void {
  safeSet(KEYS.caregiver, name);
}

export function getActiveDirectTimer(): ActiveDirectTimer | null {
  const raw = safeGet(KEYS.activeTimer);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ActiveDirectTimer>;
    if (
      typeof parsed.startedAtMs === 'number' &&
      Number.isFinite(parsed.startedAtMs) &&
      parsed.startedAtMs > 0 &&
      (parsed.side === 'left' || parsed.side === 'right' || parsed.side === 'both')
    ) {
      return { startedAtMs: parsed.startedAtMs, side: parsed.side };
    }
  } catch {
    // ignore corrupt entry
  }
  return null;
}

export function saveActiveDirectTimer(timer: ActiveDirectTimer | null): void {
  if (!timer) {
    safeRemove(KEYS.activeTimer);
  } else {
    safeSet(KEYS.activeTimer, JSON.stringify(timer));
  }
}

export function getSavedServerOffsetMs(): number {
  const raw = parseInt(safeGet(KEYS.serverOffset) || '0', 10);
  if (!Number.isFinite(raw)) return 0;
  // Ignore absurdly stale offsets (> 24h)
  if (Math.abs(raw) > 24 * 60 * 60 * 1000) return 0;
  return raw;
}

export function saveServerOffsetMs(offsetMs: number): void {
  safeSet(KEYS.serverOffset, String(Math.round(offsetMs)));
}

export function getLastReloadBuildId(): string | null {
  try {
    return window.sessionStorage.getItem(KEYS.lastReloadBuild);
  } catch {
    return null;
  }
}

export function setLastReloadBuildId(buildId: string): void {
  try {
    window.sessionStorage.setItem(KEYS.lastReloadBuild, buildId);
  } catch {
    // ignore
  }
}
