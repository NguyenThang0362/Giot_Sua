import type { Timestamp } from 'firebase/firestore';

export type LogType = 'feed_bottle' | 'feed_direct' | 'pump';
export type FeedSide = 'left' | 'right' | 'both';
export type MilkSource = 'fresh' | 'chilled' | 'frozen' | 'formula';
export type StashStorage = 'chilled' | 'frozen';
export type StashStatus = 'available' | 'used';
export type ThemeMode = 'auto' | 'light' | 'dark';
export type AppTab = 'dashboard' | 'stash' | 'history' | 'settings';

export interface MonthlyOverride {
  dailyTargetMl: number;
  feedDayIntervalMin: number;
  feedNightIntervalMin: number;
  pumpDayIntervalMin: number;
  pumpNightIntervalMin: number;
}

export interface FamilyDoc {
  familyId: string;
  babyName: string;
  birthDate: string; // YYYY-MM-DD
  nightStartHour: number;
  nightEndHour: number;
  caregivers: string[];
  monthlyOverrides: Record<string, MonthlyOverride>;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface StashBagSplit {
  bagId: string;
  amountMl: number;
}

export interface CareLog {
  id: string;
  type: LogType;
  happenedAt: number; // Real epoch ms
  amountMl: number;
  leftMl: number;
  rightMl: number;
  durationMin: number;
  side: FeedSide;
  milkSource: MilkSource;
  stashBagId: string;
  stashBagSplits?: StashBagSplit[];
  caregiver: string;
  note: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
  hasPendingWrites?: boolean;
}

export interface StashBag {
  id: string;
  volumeMl: number; // Remaining ml when known total, 0 when unknown total / used
  originalVolumeMl?: number; // Initial pumped ml (0 if unknown / unmeasured)
  usedMl?: number; // Cumulative ml already taken across feeds
  usedCount?: number; // Number of feed draws taken from this bag
  usedAt?: number; // Epoch ms when marked used (0 if available)
  storage: StashStorage;
  pumpedAt: number; // Real epoch ms
  thawedAt: number; // 0 if not thawed
  status: StashStatus;
  sourceLogId: string;
  usedLogId: string;
  note: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
  hasPendingWrites?: boolean;
}

export interface ActiveDirectTimer {
  startedAtMs: number;
  side: FeedSide;
}

export interface ToastMessage {
  id: number;
  text: string;
  tone?: 'neutral' | 'success' | 'warning' | 'danger';
  undoLabel?: string;
  onUndo?: () => void;
}
