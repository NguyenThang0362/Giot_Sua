import {
  collection,
  deleteField,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  BIRTH_DATE_REGEX,
  DEFAULT_CAREGIVERS,
  DEFAULT_NIGHT_END_HOUR,
  DEFAULT_NIGHT_START_HOUR,
  FAMILY_ID_REGEX,
  MAX_AMOUNT_ML,
  MAX_BABY_NAME_LEN,
  MAX_CAREGIVER_LEN,
  MAX_CAREGIVERS,
  MAX_DURATION_MIN,
  MAX_LOG_NOTE_LEN,
  MAX_SIDE_ML,
  MAX_STASH_ML,
  MAX_STASH_NOTE_LEN,
} from './constants';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  CareLog,
  FamilyDoc,
  FeedSide,
  LogType,
  MilkSource,
  MonthlyOverride,
  StashBag,
  StashStorage,
} from './types';

function clampInt(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function safeStr(val: string, maxLen: number): string {
  return (val || '').trim().slice(0, maxLen);
}

export function normalizeFamilyCode(raw: string): string {
  return (raw || '')
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

export function isValidFamilyCode(code: string): boolean {
  return FAMILY_ID_REGEX.test(code);
}

export function generateSecureFamilyCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]);
  return `GS-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}`;
}

export function makeDocId(prefix: string): string {
  const rand = new Uint8Array(6);
  crypto.getRandomValues(rand);
  const hex = Array.from(rand, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${Date.now().toString(36)}_${hex}`;
}

export async function getFamilyDoc(familyId: string): Promise<FamilyDoc | null> {
  const id = normalizeFamilyCode(familyId);
  if (!isValidFamilyCode(id)) return null;
  const path = `families/${id}`;
  try {
    const snap = await getDoc(doc(db, 'families', id));
    if (!snap.exists()) return null;
    const data = snap.data() as FamilyDoc;
    return {
      ...data,
      familyId: id,
      caregivers:
        Array.isArray(data.caregivers) && data.caregivers.length > 0
          ? data.caregivers
          : DEFAULT_CAREGIVERS,
      monthlyOverrides:
        data.monthlyOverrides && typeof data.monthlyOverrides === 'object'
          ? data.monthlyOverrides
          : {},
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createFamilyDoc(input: {
  familyId: string;
  babyName: string;
  birthDate: string;
  nightStartHour?: number;
  nightEndHour?: number;
}): Promise<FamilyDoc> {
  const familyId = normalizeFamilyCode(input.familyId);
  if (!isValidFamilyCode(familyId)) {
    throw new Error('Mã Gia Đình cần từ 8 đến 32 ký tự (chữ in hoa, số, gạch ngang).');
  }
  const babyName = safeStr(input.babyName, MAX_BABY_NAME_LEN) || 'Bé yêu';
  const birthDate = BIRTH_DATE_REGEX.test(input.birthDate)
    ? input.birthDate
    : new Date().toISOString().slice(0, 10);
  const nightStartHour = clampInt(
    input.nightStartHour ?? DEFAULT_NIGHT_START_HOUR,
    0,
    23
  );
  const nightEndHour = clampInt(input.nightEndHour ?? DEFAULT_NIGHT_END_HOUR, 0, 23);

  const path = `families/${familyId}`;
  const ref = doc(db, 'families', familyId);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      throw new Error('Mã Gia Đình này đã tồn tại. Hãy chọn "Tham gia bằng mã" hoặc tạo mã khác.');
    }
    const payload = {
      familyId,
      babyName,
      birthDate,
      nightStartHour,
      nightEndHour,
      caregivers: DEFAULT_CAREGIVERS,
      monthlyOverrides: {},
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return {
      familyId,
      babyName,
      birthDate,
      nightStartHour,
      nightEndHour,
      caregivers: DEFAULT_CAREGIVERS,
      monthlyOverrides: {},
    };
  } catch (error) {
    if (error instanceof Error && error.message.includes('đã tồn tại')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export interface SnapshotMeta {
  fromCache: boolean;
  hasPendingWrites: boolean;
}

export function subscribeFamily(
  familyId: string,
  onData: (family: FamilyDoc | null, meta: SnapshotMeta) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `families/${familyId}`;
  return onSnapshot(
    doc(db, 'families', familyId),
    { includeMetadataChanges: true },
    (snap) => {
      const meta: SnapshotMeta = {
        fromCache: snap.metadata.fromCache,
        hasPendingWrites: snap.metadata.hasPendingWrites,
      };
      if (!snap.exists()) {
        onData(null, meta);
        return;
      }
      const data = snap.data() as FamilyDoc;
      onData(
        {
          ...data,
          familyId,
          caregivers:
            Array.isArray(data.caregivers) && data.caregivers.length > 0
              ? data.caregivers
              : DEFAULT_CAREGIVERS,
          monthlyOverrides:
            data.monthlyOverrides && typeof data.monthlyOverrides === 'object'
              ? data.monthlyOverrides
              : {},
        },
        meta
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeLogs(
  familyId: string,
  onData: (logs: CareLog[], hasPendingWrites: boolean) => void,
  onError: (err: Error) => void,
  maxItems = 250
): Unsubscribe {
  const path = `families/${familyId}/logs`;
  const q = query(
    collection(db, 'families', familyId, 'logs'),
    orderBy('happenedAt', 'desc'),
    limit(maxItems)
  );
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snap) => {
      const items: CareLog[] = snap.docs.map((d) => {
        const raw = d.data();
        return {
          id: d.id,
          type: raw.type as LogType,
          happenedAt: Number(raw.happenedAt) || 0,
          amountMl: Number(raw.amountMl) || 0,
          leftMl: Number(raw.leftMl) || 0,
          rightMl: Number(raw.rightMl) || 0,
          durationMin: Number(raw.durationMin) || 0,
          side: (raw.side as FeedSide) || 'both',
          milkSource: (raw.milkSource as MilkSource) || 'fresh',
          stashBagId: typeof raw.stashBagId === 'string' ? raw.stashBagId : '',
          caregiver: typeof raw.caregiver === 'string' ? raw.caregiver : 'Mẹ',
          note: typeof raw.note === 'string' ? raw.note : '',
          createdAt: raw.createdAt ?? null,
          updatedAt: raw.updatedAt ?? null,
          hasPendingWrites: d.metadata.hasPendingWrites,
        };
      });
      onData(items, snap.metadata.hasPendingWrites);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeStash(
  familyId: string,
  onData: (bags: StashBag[], hasPendingWrites: boolean) => void,
  onError: (err: Error) => void,
  maxItems = 200
): Unsubscribe {
  const path = `families/${familyId}/stash`;
  const q = query(
    collection(db, 'families', familyId, 'stash'),
    orderBy('pumpedAt', 'asc'),
    limit(maxItems)
  );
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snap) => {
      const items: StashBag[] = snap.docs.map((d) => {
        const raw = d.data();
        return {
          id: d.id,
          volumeMl: Number(raw.volumeMl) || 0,
          storage: raw.storage === 'frozen' ? 'frozen' : 'chilled',
          pumpedAt: Number(raw.pumpedAt) || 0,
          thawedAt: Number(raw.thawedAt) || 0,
          status: raw.status === 'used' ? 'used' : 'available',
          sourceLogId: typeof raw.sourceLogId === 'string' ? raw.sourceLogId : '',
          usedLogId: typeof raw.usedLogId === 'string' ? raw.usedLogId : '',
          note: typeof raw.note === 'string' ? raw.note : '',
          createdAt: raw.createdAt ?? null,
          updatedAt: raw.updatedAt ?? null,
          hasPendingWrites: d.metadata.hasPendingWrites,
        };
      });
      onData(items, snap.metadata.hasPendingWrites);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function updateFamilyProfile(
  familyId: string,
  patch: {
    babyName?: string;
    birthDate?: string;
    nightStartHour?: number;
    nightEndHour?: number;
    caregivers?: string[];
  }
): Promise<void> {
  const path = `families/${familyId}`;
  const updateData: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.babyName !== undefined) {
    updateData.babyName = safeStr(patch.babyName, MAX_BABY_NAME_LEN) || 'Bé yêu';
  }
  if (patch.birthDate !== undefined && BIRTH_DATE_REGEX.test(patch.birthDate)) {
    updateData.birthDate = patch.birthDate;
  }
  if (patch.nightStartHour !== undefined) {
    updateData.nightStartHour = clampInt(patch.nightStartHour, 0, 23);
  }
  if (patch.nightEndHour !== undefined) {
    updateData.nightEndHour = clampInt(patch.nightEndHour, 0, 23);
  }
  if (patch.caregivers !== undefined) {
    const cleaned = Array.from(
      new Set(
        patch.caregivers
          .map((c) => safeStr(c, MAX_CAREGIVER_LEN))
          .filter((c) => c.length > 0)
      )
    ).slice(0, MAX_CAREGIVERS);
    updateData.caregivers = cleaned.length > 0 ? cleaned : DEFAULT_CAREGIVERS;
  }
  try {
    await updateDoc(doc(db, 'families', familyId), updateData);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveMonthlyOverride(
  familyId: string,
  monthKey: string,
  override: MonthlyOverride
): Promise<void> {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return;
  const path = `families/${familyId}`;
  const cleanOverride: MonthlyOverride = {
    dailyTargetMl: clampInt(override.dailyTargetMl, 100, 3000),
    feedDayIntervalMin: clampInt(override.feedDayIntervalMin, 30, 600),
    feedNightIntervalMin:
      override.feedNightIntervalMin <= 0 ? 0 : clampInt(override.feedNightIntervalMin, 30, 720),
    pumpDayIntervalMin: clampInt(override.pumpDayIntervalMin, 30, 600),
    pumpNightIntervalMin:
      override.pumpNightIntervalMin <= 0 ? 0 : clampInt(override.pumpNightIntervalMin, 30, 720),
  };
  try {
    await updateDoc(doc(db, 'families', familyId), {
      [`monthlyOverrides.${monthKey}`]: cleanOverride,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function clearMonthlyOverride(
  familyId: string,
  monthKey: string
): Promise<void> {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return;
  const path = `families/${familyId}`;
  try {
    await updateDoc(doc(db, 'families', familyId), {
      [`monthlyOverrides.${monthKey}`]: deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface CreateCareLogInput {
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
  updateStashVolumeMl?: number;
  saveToStashStorage?: StashStorage | null;
}

export async function createCareLogAtomic(
  familyId: string,
  input: CreateCareLogInput
): Promise<{ logId: string; createdBagId: string | null; consumedBagId: string | null }> {
  const logId = makeDocId('log');
  const logRef = doc(db, 'families', familyId, 'logs', logId);
  const path = `families/${familyId}/logs/${logId}`;

  const happenedAt = clampInt(input.happenedAt, 1577836800001, 4102444799999);
  const amountMl = clampInt(input.amountMl, 0, MAX_AMOUNT_ML);
  const leftMl = clampInt(input.leftMl, 0, MAX_SIDE_ML);
  const rightMl = clampInt(input.rightMl, 0, MAX_SIDE_ML);
  const durationMin = clampInt(input.durationMin, 0, MAX_DURATION_MIN);
  const caregiver = safeStr(input.caregiver, MAX_CAREGIVER_LEN) || 'Mẹ';
  const note = safeStr(input.note, MAX_LOG_NOTE_LEN);

  let createdBagId: string | null = null;
  let consumedBagId: string | null = null;
  const batch = writeBatch(db);

  if (
    input.type === 'feed_bottle' &&
    input.consumeStashBagId &&
    (input.milkSource === 'chilled' || input.milkSource === 'frozen')
  ) {
    consumedBagId = input.consumeStashBagId;
    const bagRef = doc(db, 'families', familyId, 'stash', consumedBagId);
    const bagUpdate: Record<string, unknown> = {
      status: 'used',
      usedLogId: logId,
      updatedAt: serverTimestamp(),
    };
    if (
      typeof input.updateStashVolumeMl === 'number' &&
      input.updateStashVolumeMl > 0
    ) {
      bagUpdate.volumeMl = clampInt(input.updateStashVolumeMl, 0, MAX_STASH_ML);
    }
    batch.update(bagRef, bagUpdate);
  }

  if (input.type === 'pump' && input.saveToStashStorage) {
    createdBagId = makeDocId('bag');
    const bagRef = doc(db, 'families', familyId, 'stash', createdBagId);
    batch.set(bagRef, {
      volumeMl: clampInt(amountMl, 0, MAX_STASH_ML),
      storage: input.saveToStashStorage,
      pumpedAt: happenedAt,
      thawedAt: 0,
      status: 'available',
      sourceLogId: logId,
      usedLogId: '',
      note: safeStr(note, MAX_STASH_NOTE_LEN),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(logRef, {
    type: input.type,
    happenedAt,
    amountMl,
    leftMl,
    rightMl,
    durationMin,
    side: input.side,
    milkSource: input.milkSource,
    stashBagId: consumedBagId || createdBagId || '',
    caregiver,
    note,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { logId, createdBagId, consumedBagId };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateCareLog(
  familyId: string,
  logId: string,
  patch: {
    happenedAt: number;
    amountMl: number;
    leftMl: number;
    rightMl: number;
    durationMin: number;
    side: FeedSide;
    milkSource: MilkSource;
    caregiver: string;
    note: string;
  },
  existingLog?: CareLog | null,
  allStash?: StashBag[]
): Promise<void> {
  const path = `families/${familyId}/logs/${logId}`;
  const clampedHappenedAt = clampInt(patch.happenedAt, 1577836800001, 4102444799999);
  const clampedAmountMl = clampInt(patch.amountMl, 0, MAX_AMOUNT_ML);

  const batch = writeBatch(db);
  batch.update(doc(db, 'families', familyId, 'logs', logId), {
    happenedAt: clampedHappenedAt,
    amountMl: clampedAmountMl,
    leftMl: clampInt(patch.leftMl, 0, MAX_SIDE_ML),
    rightMl: clampInt(patch.rightMl, 0, MAX_SIDE_ML),
    durationMin: clampInt(patch.durationMin, 0, MAX_DURATION_MIN),
    side: patch.side,
    milkSource: patch.milkSource,
    caregiver: safeStr(patch.caregiver, MAX_CAREGIVER_LEN) || 'Mẹ',
    note: safeStr(patch.note, MAX_LOG_NOTE_LEN),
    updatedAt: serverTimestamp(),
  });

  if (existingLog?.stashBagId && allStash) {
    const linked = allStash.find((b) => b.id === existingLog.stashBagId);
    if (linked) {
      const bagRef = doc(db, 'families', familyId, 'stash', linked.id);
      if (
        existingLog.type === 'pump' &&
        linked.status === 'available' &&
        linked.sourceLogId === logId
      ) {
        batch.update(bagRef, {
          volumeMl: clampInt(clampedAmountMl, 0, MAX_STASH_ML),
          pumpedAt: clampedHappenedAt,
          updatedAt: serverTimestamp(),
        });
      } else if (
        existingLog.type === 'feed_bottle' &&
        linked.status === 'used' &&
        linked.usedLogId === logId &&
        clampedAmountMl > 0
      ) {
        batch.update(bagRef, {
          volumeMl: clampInt(clampedAmountMl, 0, MAX_STASH_ML),
          updatedAt: serverTimestamp(),
        });
      }
    }
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCareLogAtomic(
  familyId: string,
  log: CareLog,
  allStash: StashBag[]
): Promise<{ restoredBag: boolean; removedBag: boolean }> {
  const batch = writeBatch(db);
  const logRef = doc(db, 'families', familyId, 'logs', log.id);
  batch.delete(logRef);

  let restoredBag = false;
  let removedBag = false;

  if (log.type === 'feed_bottle' && log.stashBagId) {
    const linked = allStash.find((b) => b.id === log.stashBagId);
    if (linked && linked.status === 'used' && linked.usedLogId === log.id) {
      const bagRef = doc(db, 'families', familyId, 'stash', linked.id);
      batch.update(bagRef, {
        status: 'available',
        usedLogId: '',
        updatedAt: serverTimestamp(),
      });
      restoredBag = true;
    }
  } else if (log.type === 'pump' && log.stashBagId) {
    const linked = allStash.find((b) => b.id === log.stashBagId);
    if (linked && linked.status === 'available' && linked.sourceLogId === log.id) {
      batch.delete(doc(db, 'families', familyId, 'stash', linked.id));
      removedBag = true;
    }
  }

  try {
    await batch.commit();
    return { restoredBag, removedBag };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `families/${familyId}/logs/${log.id}`);
  }
}

export async function restoreCareLogAtomic(
  familyId: string,
  log: CareLog,
  restoreStashBag?: StashBag | null
): Promise<void> {
  const batch = writeBatch(db);
  const logRef = doc(db, 'families', familyId, 'logs', log.id);
  batch.set(logRef, {
    type: log.type,
    happenedAt: clampInt(log.happenedAt, 1577836800001, 4102444799999),
    amountMl: clampInt(log.amountMl, 0, MAX_AMOUNT_ML),
    leftMl: clampInt(log.leftMl, 0, MAX_SIDE_ML),
    rightMl: clampInt(log.rightMl, 0, MAX_SIDE_ML),
    durationMin: clampInt(log.durationMin, 0, MAX_DURATION_MIN),
    side: log.side,
    milkSource: log.milkSource,
    stashBagId: log.stashBagId || '',
    caregiver: safeStr(log.caregiver, MAX_CAREGIVER_LEN) || 'Mẹ',
    note: safeStr(log.note, MAX_LOG_NOTE_LEN),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (restoreStashBag) {
    const bagRef = doc(db, 'families', familyId, 'stash', restoreStashBag.id);
    if (log.type === 'feed_bottle') {
      batch.update(bagRef, {
        status: 'used',
        usedLogId: log.id,
        updatedAt: serverTimestamp(),
      });
    } else if (log.type === 'pump') {
      batch.set(bagRef, {
        volumeMl: clampInt(restoreStashBag.volumeMl, 0, MAX_STASH_ML),
        storage: restoreStashBag.storage,
        pumpedAt: clampInt(restoreStashBag.pumpedAt, 1577836800001, 4102444799999),
        thawedAt: clampInt(restoreStashBag.thawedAt, 0, 4102444799999),
        status: 'available',
        sourceLogId: log.id,
        usedLogId: '',
        note: safeStr(restoreStashBag.note, MAX_STASH_NOTE_LEN),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `families/${familyId}/logs/${log.id}`);
  }
}

export async function addStashBag(
  familyId: string,
  input: { volumeMl: number; storage: StashStorage; pumpedAt: number; note?: string }
): Promise<string> {
  const bagId = makeDocId('bag');
  const path = `families/${familyId}/stash/${bagId}`;
  try {
    await setDoc(doc(db, 'families', familyId, 'stash', bagId), {
      volumeMl: clampInt(input.volumeMl, 0, MAX_STASH_ML),
      storage: input.storage,
      pumpedAt: clampInt(input.pumpedAt, 1577836800001, 4102444799999),
      thawedAt: 0,
      status: 'available',
      sourceLogId: '',
      usedLogId: '',
      note: safeStr(input.note || '', MAX_STASH_NOTE_LEN),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return bagId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function thawStashBag(
  familyId: string,
  bagId: string,
  nowMs: number
): Promise<void> {
  const path = `families/${familyId}/stash/${bagId}`;
  try {
    await updateDoc(doc(db, 'families', familyId, 'stash', bagId), {
      storage: 'chilled',
      thawedAt: clampInt(nowMs, 1577836800001, 4102444799999),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateStashBagVolume(
  familyId: string,
  bagId: string,
  volumeMl: number
): Promise<void> {
  const path = `families/${familyId}/stash/${bagId}`;
  try {
    await updateDoc(doc(db, 'families', familyId, 'stash', bagId), {
      volumeMl: clampInt(volumeMl, 0, MAX_STASH_ML),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markStashBagUsed(
  familyId: string,
  bag: StashBag,
  options: { alsoLogFeed: boolean; happenedAt: number; caregiver: string; volumeMl?: number }
): Promise<void> {
  const batch = writeBatch(db);
  const bagRef = doc(db, 'families', familyId, 'stash', bag.id);
  const finalVolumeMl =
    typeof options.volumeMl === 'number'
      ? clampInt(options.volumeMl, 0, MAX_STASH_ML)
      : clampInt(bag.volumeMl, 0, MAX_STASH_ML);

  if (options.alsoLogFeed) {
    const logId = makeDocId('log');
    const logRef = doc(db, 'families', familyId, 'logs', logId);
    batch.update(bagRef, {
      volumeMl: finalVolumeMl,
      status: 'used',
      usedLogId: logId,
      updatedAt: serverTimestamp(),
    });
    batch.set(logRef, {
      type: 'feed_bottle',
      happenedAt: clampInt(options.happenedAt, 1577836800001, 4102444799999),
      amountMl: clampInt(finalVolumeMl, 0, MAX_AMOUNT_ML),
      leftMl: 0,
      rightMl: 0,
      durationMin: 0,
      side: 'both',
      milkSource: bag.storage === 'frozen' ? 'frozen' : 'chilled',
      stashBagId: bag.id,
      caregiver: safeStr(options.caregiver, MAX_CAREGIVER_LEN) || 'Mẹ',
      note: bag.note ? `Túi kho: ${safeStr(bag.note, 140)}` : 'Lấy từ kho sữa',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(bagRef, {
      volumeMl: finalVolumeMl,
      status: 'used',
      usedLogId: '',
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `families/${familyId}/stash/${bag.id}`);
  }
}

export async function deleteStashBag(familyId: string, bagId: string): Promise<void> {
  const path = `families/${familyId}/stash/${bagId}`;
  try {
    await deleteDocWithFallback(familyId, bagId);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

async function deleteDocWithFallback(familyId: string, bagId: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'families', familyId, 'stash', bagId));
  await batch.commit();
}
