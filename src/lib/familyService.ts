import {
  collection,
  deleteField,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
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
  MAX_STASH_SPLITS,
  MAX_STASH_USED_COUNT,
  MAX_STASH_USED_ML,
} from './constants';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  formatSplitsNote,
  getBagOriginalMl,
  getBagUsedCount,
  getBagUsedMl,
  getLogStashSplits,
} from './stash';
import type {
  CareLog,
  FamilyDoc,
  FeedSide,
  LogType,
  MilkSource,
  MonthlyOverride,
  StashBag,
  StashBagSplit,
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
          stashBagSplits: Array.isArray(raw.stashBagSplits)
            ? (raw.stashBagSplits as StashBagSplit[]).filter(
                (s) =>
                  s &&
                  typeof s.bagId === 'string' &&
                  s.bagId.length > 0 &&
                  typeof s.amountMl === 'number' &&
                  s.amountMl > 0
              )
            : undefined,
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
  maxItems = 500
): Unsubscribe {
  const path = `families/${familyId}/stash`;
  // Order newest-first so old used bags never push newer available bags out of the window.
  // Client-side helpers sort open/oldest available bags first for FIFO usage.
  const q = query(
    collection(db, 'families', familyId, 'stash'),
    orderBy('pumpedAt', 'desc'),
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
          originalVolumeMl:
            typeof raw.originalVolumeMl === 'number' ? raw.originalVolumeMl : undefined,
          usedMl: typeof raw.usedMl === 'number' ? raw.usedMl : undefined,
          usedCount: typeof raw.usedCount === 'number' ? raw.usedCount : undefined,
          usedAt: typeof raw.usedAt === 'number' ? raw.usedAt : undefined,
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
  consumeBagSnapshot?: StashBag | null;
  keepBagRemaining?: boolean;
  updateStashVolumeMl?: number;
  saveToStashStorage?: StashStorage | null;
}

function buildBagConsumePatch(
  existingBag: {
    volumeMl: number;
    originalVolumeMl?: number;
    usedMl?: number;
    usedCount?: number;
    status?: string;
  },
  feedAmountMl: number,
  keepRemaining: boolean,
  logId: string,
  happenedAt: number,
  overrideOrigMl?: number
): { patch: Record<string, unknown>; closed: boolean; remainingMl: number; usedMl: number } {
  const normalizedBag = {
    id: '',
    storage: 'chilled' as StashStorage,
    pumpedAt: happenedAt,
    thawedAt: 0,
    status: existingBag.status === 'used' ? ('used' as const) : ('available' as const),
    sourceLogId: '',
    usedLogId: '',
    note: '',
    volumeMl: Number(existingBag.volumeMl) || 0,
    originalVolumeMl:
      typeof existingBag.originalVolumeMl === 'number'
        ? existingBag.originalVolumeMl
        : undefined,
    usedMl: typeof existingBag.usedMl === 'number' ? existingBag.usedMl : undefined,
    usedCount: typeof existingBag.usedCount === 'number' ? existingBag.usedCount : undefined,
  };

  const prevOrig =
    typeof overrideOrigMl === 'number' && overrideOrigMl > 0
      ? clampInt(overrideOrigMl, 0, MAX_STASH_ML)
      : getBagOriginalMl(normalizedBag);
  const prevUsed = getBagUsedMl(normalizedBag);
  const prevCount = getBagUsedCount(normalizedBag);

  const nextUsed = clampInt(prevUsed + Math.max(0, feedAmountMl), 0, MAX_STASH_USED_ML);
  const nextCount = clampInt(prevCount + 1, 0, MAX_STASH_USED_COUNT);

  if (keepRemaining) {
    if (prevOrig > 0) {
      if (nextUsed >= prevOrig) {
        return {
          closed: true,
          remainingMl: 0,
          usedMl: nextUsed,
          patch: {
            status: 'used',
            volumeMl: 0,
            originalVolumeMl: prevOrig,
            usedMl: nextUsed,
            usedCount: nextCount,
            usedAt: clampInt(happenedAt, 1577836800001, 4102444799999),
            usedLogId: logId,
            updatedAt: serverTimestamp(),
          },
        };
      }
      const remainingMl = Math.max(0, prevOrig - nextUsed);
      return {
        closed: false,
        remainingMl,
        usedMl: nextUsed,
        patch: {
          status: 'available',
          volumeMl: clampInt(remainingMl, 0, MAX_STASH_ML),
          originalVolumeMl: prevOrig,
          usedMl: nextUsed,
          usedCount: nextCount,
          usedAt: 0,
          usedLogId: logId,
          updatedAt: serverTimestamp(),
        },
      };
    }

    // Unknown total bag (e.g. A = 80 + ?)
    return {
      closed: false,
      remainingMl: 0,
      usedMl: nextUsed,
      patch: {
        status: 'available',
        volumeMl: 0,
        originalVolumeMl: 0,
        usedMl: nextUsed,
        usedCount: nextCount,
        usedAt: 0,
        usedLogId: logId,
        updatedAt: serverTimestamp(),
      },
    };
  }

  // User explicitly chose "Đã dùng hết túi"
  return {
    closed: true,
    remainingMl: 0,
    usedMl: nextUsed,
    patch: {
      status: 'used',
      volumeMl: 0,
      originalVolumeMl: prevOrig > 0 ? prevOrig : clampInt(nextUsed, 0, MAX_STASH_ML),
      usedMl: nextUsed,
      usedCount: nextCount,
      usedAt: clampInt(happenedAt, 1577836800001, 4102444799999),
      usedLogId: logId,
      updatedAt: serverTimestamp(),
    },
  };
}

function isNetworkUnavailableError(error: unknown): boolean {
  const code = (error as { code?: string })?.code || '';
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'failed-precondition' ||
    msg.includes('offline') ||
    msg.includes('network')
  );
}

export async function createCareLogAtomic(
  familyId: string,
  input: CreateCareLogInput
): Promise<{
  logId: string;
  createdBagId: string | null;
  consumedBagId: string | null;
  bagClosed: boolean;
  remainingMl: number;
  bagUsedMl: number;
  usedOfflineFallback: boolean;
}> {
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

  const shouldConsumeBag = Boolean(
    input.type === 'feed_bottle' &&
      input.consumeStashBagId &&
      (input.milkSource === 'chilled' || input.milkSource === 'frozen')
  );

  // Use online transaction when consuming a shared stash bag to avoid two-device conflicts.
  // Gracefully fall back to writeBatch when offline so a 3 AM feed is never lost.
  if (shouldConsumeBag && input.consumeStashBagId) {
    const bagId = input.consumeStashBagId;
    const bagRef = doc(db, 'families', familyId, 'stash', bagId);
    const keepRemaining = Boolean(input.keepBagRemaining);
    const logPayload = {
      type: input.type,
      happenedAt,
      amountMl,
      leftMl,
      rightMl,
      durationMin,
      side: input.side,
      milkSource: input.milkSource,
      stashBagId: bagId,
      caregiver,
      note,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const canTryTransaction = typeof navigator === 'undefined' || navigator.onLine;
    if (canTryTransaction) {
      try {
        const txRes = await runTransaction(db, async (tx) => {
          const snap = await tx.get(bagRef);
          if (!snap.exists()) {
            throw new Error('BAG_NOT_FOUND');
          }
          const raw = snap.data();
          if (raw.status === 'used') {
            throw new Error('BAG_ALREADY_USED');
          }
          const computed = buildBagConsumePatch(
            {
              volumeMl: Number(raw.volumeMl) || 0,
              originalVolumeMl:
                typeof raw.originalVolumeMl === 'number' ? raw.originalVolumeMl : undefined,
              usedMl: typeof raw.usedMl === 'number' ? raw.usedMl : undefined,
              usedCount: typeof raw.usedCount === 'number' ? raw.usedCount : undefined,
              status: typeof raw.status === 'string' ? raw.status : 'available',
            },
            amountMl,
            keepRemaining,
            logId,
            happenedAt,
            input.updateStashVolumeMl
          );
          const sourceLogId =
            typeof raw.sourceLogId === 'string' ? raw.sourceLogId : '';
          const confirmedTotal =
            typeof computed.patch.originalVolumeMl === 'number'
              ? computed.patch.originalVolumeMl
              : 0;
          let sourceLogPatch: {
            ref: ReturnType<typeof doc>;
            data: { amountMl: number; leftMl?: number; rightMl?: number; updatedAt: ReturnType<typeof serverTimestamp> };
          } | null = null;
          if (computed.closed && sourceLogId && confirmedTotal > 0) {
            const sRef = doc(db, 'families', familyId, 'logs', sourceLogId);
            const sSnap = await tx.get(sRef);
            if (sSnap.exists()) {
              const sRaw = sSnap.data();
              if (sRaw.type === 'pump' && (Number(sRaw.amountMl) || 0) !== confirmedTotal) {
                const splitSum = (Number(sRaw.leftMl) || 0) + (Number(sRaw.rightMl) || 0);
                sourceLogPatch = {
                  ref: sRef,
                  data: {
                    amountMl: clampInt(confirmedTotal, 0, MAX_AMOUNT_ML),
                    ...(splitSum > 0 && splitSum !== confirmedTotal
                      ? { leftMl: 0, rightMl: 0 }
                      : {}),
                    updatedAt: serverTimestamp(),
                  },
                };
              }
            }
          }
          tx.update(bagRef, computed.patch);
          tx.set(logRef, logPayload);
          if (sourceLogPatch) {
            tx.update(sourceLogPatch.ref, sourceLogPatch.data);
          }
          return computed;
        });

        return {
          logId,
          createdBagId: null,
          consumedBagId: bagId,
          bagClosed: txRes.closed,
          remainingMl: txRes.remainingMl,
          bagUsedMl: txRes.usedMl,
          usedOfflineFallback: false,
        };
      } catch (error) {
        if (error instanceof Error && error.message === 'BAG_ALREADY_USED') {
          throw new Error(
            'Túi này vừa được máy khác dùng hết — hãy chọn túi khác hoặc bỏ trừ kho.'
          );
        }
        if (error instanceof Error && error.message === 'BAG_NOT_FOUND') {
          throw new Error('Túi sữa không còn trong kho — vui lòng chọn lại túi khác.');
        }
        if (!isNetworkUnavailableError(error)) {
          handleFirestoreError(error, OperationType.WRITE, path);
        }
      }
    }

    // Offline fallback using local bag snapshot
    const fallbackBag = input.consumeBagSnapshot || {
      volumeMl: 0,
      originalVolumeMl: 0,
      usedMl: 0,
      usedCount: 0,
      status: 'available',
    };
    const computed = buildBagConsumePatch(
      fallbackBag,
      amountMl,
      keepRemaining,
      logId,
      happenedAt,
      input.updateStashVolumeMl
    );
    const batch = writeBatch(db);
    batch.update(bagRef, computed.patch);
    batch.set(logRef, logPayload);
    try {
      await batch.commit();
      return {
        logId,
        createdBagId: null,
        consumedBagId: bagId,
        bagClosed: computed.closed,
        remainingMl: computed.remainingMl,
        bagUsedMl: computed.usedMl,
        usedOfflineFallback: true,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  let createdBagId: string | null = null;
  const batch = writeBatch(db);

  if (input.type === 'pump' && input.saveToStashStorage) {
    createdBagId = makeDocId('bag');
    const bagRef = doc(db, 'families', familyId, 'stash', createdBagId);
    const initialMl = clampInt(amountMl, 0, MAX_STASH_ML);
    batch.set(bagRef, {
      volumeMl: initialMl,
      originalVolumeMl: initialMl,
      usedMl: 0,
      usedCount: 0,
      usedAt: 0,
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
    stashBagId: createdBagId || '',
    caregiver,
    note,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return {
      logId,
      createdBagId,
      consumedBagId: null,
      bagClosed: false,
      remainingMl: 0,
      bagUsedMl: 0,
      usedOfflineFallback: false,
    };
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
  const logUpdate: Record<string, unknown> = {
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
  };

  const existingSplits = existingLog ? getLogStashSplits(existingLog) : [];
  const isMultiBagFeed = Boolean(
    existingLog?.type === 'feed_bottle' && existingSplits.length >= 2
  );
  if (isMultiBagFeed && existingLog) {
    // Keep amountMl, milkSource, stashBagId & stashBagSplits untouched to prevent stash desync
    logUpdate.amountMl = clampInt(existingLog.amountMl, 0, MAX_AMOUNT_ML);
    logUpdate.milkSource = existingLog.milkSource;
  }

  if (!isMultiBagFeed && existingLog?.stashBagId && allStash) {
    const linked = allStash.find((b) => b.id === existingLog.stashBagId);
    if (linked) {
      const bagRef = doc(db, 'families', familyId, 'stash', linked.id);
      const prevUsed = getBagUsedMl(linked);
      const prevCount = getBagUsedCount(linked);
      const prevOrig = getBagOriginalMl(linked);

      if (existingLog.type === 'pump' && linked.sourceLogId === logId) {
        if (clampedAmountMl > 0 && clampedAmountMl < prevUsed) {
          throw new Error(
            `Túi sữa liên kết đã lấy ${prevUsed} ml, không thể hạ lượng hút xuống thấp hơn ${prevUsed} ml.`
          );
        }
        if (clampedAmountMl === 0) {
          batch.update(bagRef, {
            originalVolumeMl: 0,
            volumeMl: 0,
            pumpedAt: clampedHappenedAt,
            updatedAt: serverTimestamp(),
          });
        } else {
          const nextOrig = clampInt(clampedAmountMl, 0, MAX_STASH_ML);
          const nextRemaining = Math.max(0, nextOrig - prevUsed);
          const bagPatch: Record<string, unknown> = {
            originalVolumeMl: nextOrig,
            volumeMl: clampInt(nextRemaining, 0, MAX_STASH_ML),
            pumpedAt: clampedHappenedAt,
            updatedAt: serverTimestamp(),
          };
          if (nextRemaining > 0 && linked.status === 'used') {
            bagPatch.status = 'available';
            bagPatch.usedAt = 0;
          }
          batch.update(bagRef, bagPatch);
        }
      } else if (existingLog.type === 'feed_bottle') {
        const switchedAwayFromStash =
          patch.milkSource !== 'chilled' && patch.milkSource !== 'frozen';
        const oldAmount = Math.max(0, existingLog.amountMl || 0);

        if (switchedAwayFromStash) {
          // Refund old drawn amount back to the bag and unlink the log
          logUpdate.stashBagId = '';
          if (prevUsed > 0) {
            const nextUsed = Math.max(0, prevUsed - oldAmount);
            const nextCount = Math.max(0, prevCount - 1);
            const nextRemaining = prevOrig > 0 ? Math.max(0, prevOrig - nextUsed) : 0;
            batch.update(bagRef, {
              status: 'available',
              usedAt: 0,
              usedLogId: linked.usedLogId === logId ? '' : linked.usedLogId,
              volumeMl: clampInt(nextRemaining, 0, MAX_STASH_ML),
              originalVolumeMl: prevOrig,
              usedMl: nextUsed,
              usedCount: nextCount,
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.update(bagRef, {
              status: 'available',
              usedAt: 0,
              usedLogId: '',
              updatedAt: serverTimestamp(),
            });
          }
        } else {
          // Adjust usedMl by delta so multi-draw partial bags remain accurate
          const delta = clampedAmountMl - oldAmount;
          if (delta !== 0) {
            if (prevUsed > 0 || prevCount > 0) {
              const nextUsed = clampInt(prevUsed + delta, 0, MAX_STASH_USED_ML);
              if (prevOrig > 0) {
                const nextRemaining = Math.max(0, prevOrig - nextUsed);
                const bagPatch: Record<string, unknown> = {
                  usedMl: nextUsed,
                  volumeMl: clampInt(nextRemaining, 0, MAX_STASH_ML),
                  updatedAt: serverTimestamp(),
                };
                if (nextRemaining > 0 && linked.status === 'used') {
                  bagPatch.status = 'available';
                  bagPatch.usedAt = 0;
                } else if (nextRemaining === 0 && linked.status === 'available') {
                  bagPatch.status = 'used';
                  bagPatch.usedAt = clampedHappenedAt;
                }
                batch.update(bagRef, bagPatch);
              } else {
                batch.update(bagRef, {
                  usedMl: nextUsed,
                  volumeMl: 0,
                  updatedAt: serverTimestamp(),
                });
              }
            } else if (linked.status === 'used' && linked.usedLogId === logId && clampedAmountMl > 0) {
              batch.update(bagRef, {
                volumeMl: 0,
                originalVolumeMl: clampInt(clampedAmountMl, 0, MAX_STASH_ML),
                usedMl: clampInt(clampedAmountMl, 0, MAX_STASH_USED_ML),
                usedCount: 1,
                updatedAt: serverTimestamp(),
              });
            }
          }
        }
      }
    }
  }

  batch.update(doc(db, 'families', familyId, 'logs', logId), logUpdate);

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
): Promise<{
  restoredBag: boolean;
  removedBag: boolean;
  previousBagSnapshots: StashBag[];
}> {
  const batch = writeBatch(db);
  const logRef = doc(db, 'families', familyId, 'logs', log.id);
  batch.delete(logRef);

  let restoredBag = false;
  let removedBag = false;
  const previousBagSnapshots: StashBag[] = [];

  if (log.type === 'feed_bottle') {
    const splits = getLogStashSplits(log);
    if (splits.length > 0) {
      // Aggregate by bagId in case the same bag was drawn twice into the same merged feed
      const refundByBag = new Map<string, { amountMl: number; draws: number }>();
      for (const s of splits) {
        const cur = refundByBag.get(s.bagId) || { amountMl: 0, draws: 0 };
        refundByBag.set(s.bagId, {
          amountMl: cur.amountMl + Math.max(0, s.amountMl),
          draws: cur.draws + 1,
        });
      }

      for (const [bagId, refund] of refundByBag.entries()) {
        const linked = allStash.find((b) => b.id === bagId);
        if (!linked) continue;
        const prevUsed = getBagUsedMl(linked);
        const prevCount = getBagUsedCount(linked);
        const prevOrig = getBagOriginalMl(linked);
        const bagRef = doc(db, 'families', familyId, 'stash', linked.id);

        if (prevUsed > 0 || prevCount > 0) {
          previousBagSnapshots.push(linked);
          const nextUsed = Math.max(0, prevUsed - refund.amountMl);
          const nextCount = Math.max(0, prevCount - refund.draws);
          const nextRemaining = prevOrig > 0 ? Math.max(0, prevOrig - nextUsed) : 0;
          batch.update(bagRef, {
            status: 'available',
            usedAt: 0,
            usedLogId: linked.usedLogId === log.id ? '' : linked.usedLogId,
            volumeMl: clampInt(nextRemaining, 0, MAX_STASH_ML),
            originalVolumeMl: prevOrig,
            usedMl: nextUsed,
            usedCount: nextCount,
            updatedAt: serverTimestamp(),
          });
          restoredBag = true;
        } else if (linked.status === 'used' && linked.usedLogId === log.id) {
          previousBagSnapshots.push(linked);
          batch.update(bagRef, {
            status: 'available',
            usedAt: 0,
            usedLogId: '',
            updatedAt: serverTimestamp(),
          });
          restoredBag = true;
        }
      }
    }
  } else if (log.type === 'pump' && log.stashBagId) {
    const linked = allStash.find((b) => b.id === log.stashBagId);
    if (
      linked &&
      linked.status === 'available' &&
      linked.sourceLogId === log.id &&
      getBagUsedMl(linked) === 0
    ) {
      previousBagSnapshots.push(linked);
      batch.delete(doc(db, 'families', familyId, 'stash', linked.id));
      removedBag = true;
    }
  }

  try {
    await batch.commit();
    return { restoredBag, removedBag, previousBagSnapshots };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `families/${familyId}/logs/${log.id}`);
  }
}

export async function restoreCareLogAtomic(
  familyId: string,
  log: CareLog,
  restoreStashBags?: StashBag[] | null
): Promise<void> {
  const batch = writeBatch(db);
  const logRef = doc(db, 'families', familyId, 'logs', log.id);
  const logDoc: Record<string, unknown> = {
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
  };
  if (Array.isArray(log.stashBagSplits) && log.stashBagSplits.length > 0) {
    logDoc.stashBagSplits = log.stashBagSplits.slice(0, MAX_STASH_SPLITS).map((s) => ({
      bagId: s.bagId,
      amountMl: clampInt(s.amountMl, 1, MAX_AMOUNT_ML),
    }));
  }
  batch.set(logRef, logDoc);

  if (restoreStashBags && restoreStashBags.length > 0) {
    for (const snapBag of restoreStashBags) {
      const bagRef = doc(db, 'families', familyId, 'stash', snapBag.id);
      if (log.type === 'feed_bottle') {
        batch.update(bagRef, {
          status: snapBag.status,
          volumeMl: clampInt(snapBag.volumeMl, 0, MAX_STASH_ML),
          originalVolumeMl: clampInt(getBagOriginalMl(snapBag), 0, MAX_STASH_ML),
          usedMl: clampInt(getBagUsedMl(snapBag), 0, MAX_STASH_USED_ML),
          usedCount: clampInt(getBagUsedCount(snapBag), 0, MAX_STASH_USED_COUNT),
          usedAt: clampInt(snapBag.usedAt || 0, 0, 4102444799999),
          usedLogId: snapBag.usedLogId || log.id,
          updatedAt: serverTimestamp(),
        });
      } else if (log.type === 'pump') {
        batch.set(bagRef, {
          volumeMl: clampInt(snapBag.volumeMl, 0, MAX_STASH_ML),
          originalVolumeMl: clampInt(getBagOriginalMl(snapBag), 0, MAX_STASH_ML),
          usedMl: clampInt(getBagUsedMl(snapBag), 0, MAX_STASH_USED_ML),
          usedCount: clampInt(getBagUsedCount(snapBag), 0, MAX_STASH_USED_COUNT),
          usedAt: 0,
          storage: snapBag.storage,
          pumpedAt: clampInt(snapBag.pumpedAt, 1577836800001, 4102444799999),
          thawedAt: clampInt(snapBag.thawedAt, 0, 4102444799999),
          status: 'available',
          sourceLogId: log.id,
          usedLogId: '',
          note: safeStr(snapBag.note, MAX_STASH_NOTE_LEN),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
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
  const initialMl = clampInt(input.volumeMl, 0, MAX_STASH_ML);
  try {
    await setDoc(doc(db, 'families', familyId, 'stash', bagId), {
      volumeMl: initialMl,
      originalVolumeMl: initialMl,
      usedMl: 0,
      usedCount: 0,
      usedAt: 0,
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
  volumeMl: number,
  options?: { mode?: 'total' | 'remaining'; bag?: StashBag }
): Promise<void> {
  const path = `families/${familyId}/stash/${bagId}`;
  const usedMl = options?.bag ? getBagUsedMl(options.bag) : 0;
  const mode = options?.mode || 'total';

  let nextOrig = clampInt(volumeMl, 0, MAX_STASH_ML);
  let nextRemaining = nextOrig;

  if (usedMl > 0) {
    if (mode === 'remaining') {
      nextRemaining = clampInt(volumeMl, 0, MAX_STASH_ML);
      nextOrig = clampInt(usedMl + nextRemaining, 0, MAX_STASH_ML);
    } else {
      nextOrig = clampInt(volumeMl, Math.min(usedMl, MAX_STASH_ML), MAX_STASH_ML);
      nextRemaining = Math.max(0, nextOrig - usedMl);
    }
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'families', familyId, 'stash', bagId), {
      volumeMl: nextRemaining,
      originalVolumeMl: nextOrig,
      updatedAt: serverTimestamp(),
    });
    const sourceLogId = options?.bag?.sourceLogId || '';
    if (sourceLogId && nextOrig > 0) {
      try {
        const sRef = doc(db, 'families', familyId, 'logs', sourceLogId);
        const sSnap = await getDoc(sRef);
        if (sSnap.exists()) {
          const sRaw = sSnap.data();
          if (sRaw.type === 'pump' && (Number(sRaw.amountMl) || 0) !== nextOrig) {
            const splitSum = (Number(sRaw.leftMl) || 0) + (Number(sRaw.rightMl) || 0);
            batch.update(sRef, {
              amountMl: clampInt(nextOrig, 0, MAX_AMOUNT_ML),
              ...(splitSum > 0 && splitSum !== nextOrig ? { leftMl: 0, rightMl: 0 } : {}),
              updatedAt: serverTimestamp(),
            });
          }
        }
      } catch {
        // Offline or unreadable source log — still commit bag update; UI stays synced via stash map.
      }
    }
    await batch.commit();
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
  const happenedAt = clampInt(options.happenedAt, 1577836800001, 4102444799999);
  const prevUsed = getBagUsedMl(bag);
  const prevCount = getBagUsedCount(bag);
  const prevOrig = getBagOriginalMl(bag);
  const drawMl =
    typeof options.volumeMl === 'number'
      ? clampInt(options.volumeMl, 0, MAX_STASH_ML)
      : clampInt(bag.volumeMl, 0, MAX_STASH_ML);

  if (options.alsoLogFeed) {
    const logId = makeDocId('log');
    const logRef = doc(db, 'families', familyId, 'logs', logId);
    const nextUsed = clampInt(prevUsed + drawMl, 0, MAX_STASH_USED_ML);
    const nextCount = clampInt(prevCount + 1, 0, MAX_STASH_USED_COUNT);
    batch.update(bagRef, {
      volumeMl: 0,
      originalVolumeMl: prevOrig > 0 ? prevOrig : clampInt(nextUsed, 0, MAX_STASH_ML),
      usedMl: nextUsed,
      usedCount: nextCount,
      usedAt: happenedAt,
      status: 'used',
      usedLogId: logId,
      updatedAt: serverTimestamp(),
    });
    batch.set(logRef, {
      type: 'feed_bottle',
      happenedAt,
      amountMl: clampInt(drawMl, 0, MAX_AMOUNT_ML),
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
      volumeMl: 0,
      originalVolumeMl:
        prevOrig > 0 ? prevOrig : clampInt(Math.max(prevUsed, drawMl), 0, MAX_STASH_ML),
      usedMl: prevUsed,
      usedCount: prevCount,
      usedAt: happenedAt,
      status: 'used',
      usedLogId: '',
      updatedAt: serverTimestamp(),
    });
  }

  const finalOrig = options.alsoLogFeed
    ? prevOrig > 0
      ? prevOrig
      : clampInt(clampInt(prevUsed + drawMl, 0, MAX_STASH_USED_ML), 0, MAX_STASH_ML)
    : prevOrig > 0
    ? prevOrig
    : clampInt(Math.max(prevUsed, drawMl), 0, MAX_STASH_ML);

  if (bag.sourceLogId && finalOrig > 0) {
    try {
      const sRef = doc(db, 'families', familyId, 'logs', bag.sourceLogId);
      const sSnap = await getDoc(sRef);
      if (sSnap.exists()) {
        const sRaw = sSnap.data();
        if (sRaw.type === 'pump' && (Number(sRaw.amountMl) || 0) !== finalOrig) {
          const splitSum = (Number(sRaw.leftMl) || 0) + (Number(sRaw.rightMl) || 0);
          batch.update(sRef, {
            amountMl: clampInt(finalOrig, 0, MAX_AMOUNT_ML),
            ...(splitSum > 0 && splitSum !== finalOrig ? { leftMl: 0, rightMl: 0 } : {}),
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch {
      // Offline or unreadable source log — still commit bag update; UI stays synced via stash map.
    }
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `families/${familyId}/stash/${bag.id}`);
  }
}

export async function restoreStashBag(familyId: string, bag: StashBag): Promise<'full' | 'open_unknown' | 'open_remaining'> {
  const path = `families/${familyId}/stash/${bag.id}`;
  const prevOrig = getBagOriginalMl(bag);
  const prevUsed = getBagUsedMl(bag);
  const prevCount = getBagUsedCount(bag);

  try {
    // Case 1: Bag was only marked used without any linked feed log → restore full bag
    if (prevCount === 0 && !bag.usedLogId && prevUsed === 0) {
      await updateDoc(doc(db, 'families', familyId, 'stash', bag.id), {
        status: 'available',
        usedAt: 0,
        volumeMl: clampInt(prevOrig, 0, MAX_STASH_ML),
        originalVolumeMl: clampInt(prevOrig, 0, MAX_STASH_ML),
        usedMl: 0,
        usedCount: 0,
        updatedAt: serverTimestamp(),
      });
      return 'full';
    }

    // Case 2: Bag still had unconsumed known volume
    if (prevOrig > prevUsed) {
      const remainingMl = prevOrig - prevUsed;
      await updateDoc(doc(db, 'families', familyId, 'stash', bag.id), {
        status: 'available',
        usedAt: 0,
        volumeMl: clampInt(remainingMl, 0, MAX_STASH_ML),
        originalVolumeMl: clampInt(prevOrig, 0, MAX_STASH_ML),
        updatedAt: serverTimestamp(),
      });
      return 'open_remaining';
    }

    // Case 3: Bag had been closed as 160/160 or legacy used with feed log → reopen as "160 + ?" without deleting feed logs
    const reopenedUsed = prevUsed > 0 ? prevUsed : prevOrig;
    await updateDoc(doc(db, 'families', familyId, 'stash', bag.id), {
      status: 'available',
      usedAt: 0,
      volumeMl: 0,
      originalVolumeMl: 0,
      usedMl: clampInt(reopenedUsed, 0, MAX_STASH_USED_ML),
      usedCount: prevCount > 0 ? prevCount : 1,
      updatedAt: serverTimestamp(),
    });
    return 'open_unknown';
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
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

export async function drawFromBagAndMergeAtomic(
  familyId: string,
  bag: StashBag,
  mergeIntoLog: CareLog,
  input: { amountMl: number; keepBagRemaining: boolean; happenedAt: number }
): Promise<{
  mergedLogId: string;
  totalMl: number;
  splitsCount: number;
  bagClosed: boolean;
  remainingMl: number;
  bagUsedMl: number;
  usedOfflineFallback: boolean;
}> {
  const logId = mergeIntoLog.id;
  const logRef = doc(db, 'families', familyId, 'logs', logId);
  const bagRef = doc(db, 'families', familyId, 'stash', bag.id);
  const path = `families/${familyId}/logs/${logId}`;

  const happenedAt = clampInt(input.happenedAt, 1577836800001, 4102444799999);
  const drawMl = clampInt(input.amountMl, 1, MAX_AMOUNT_ML);
  const keepRemaining = Boolean(input.keepBagRemaining);

  const buildMergedLogPatch = (baseLog: {
    happenedAt: number;
    amountMl: number;
    milkSource: MilkSource;
    stashBagId: string;
    stashBagSplits?: StashBagSplit[];
    note: string;
  }) => {
    const existingSplits = getLogStashSplits({
      ...mergeIntoLog,
      type: 'feed_bottle',
      happenedAt: baseLog.happenedAt,
      amountMl: baseLog.amountMl,
      milkSource: baseLog.milkSource,
      stashBagId: baseLog.stashBagId,
      stashBagSplits: baseLog.stashBagSplits,
      note: baseLog.note,
    });
    if (existingSplits.length >= MAX_STASH_SPLITS) {
      throw new Error('MAX_SPLITS_REACHED');
    }
    const nextSplits: StashBagSplit[] = [
      ...existingSplits,
      { bagId: bag.id, amountMl: drawMl },
    ].map((s) => ({
      bagId: s.bagId,
      amountMl: clampInt(s.amountMl, 1, MAX_AMOUNT_ML),
    }));
    const nextTotalMl = clampInt(
      nextSplits.reduce((sum, s) => sum + s.amountMl, 0),
      0,
      MAX_AMOUNT_ML
    );
    const nextHappenedAt = clampInt(
      Math.min(baseLog.happenedAt || happenedAt, happenedAt),
      1577836800001,
      4102444799999
    );
    const nextNote = formatSplitsNote(nextSplits, baseLog.note);
    return {
      nextSplits,
      nextTotalMl,
      patch: {
        happenedAt: nextHappenedAt,
        amountMl: nextTotalMl,
        stashBagSplits: nextSplits,
        note: nextNote,
        updatedAt: serverTimestamp(),
      },
    };
  };

  const canTryTransaction = typeof navigator === 'undefined' || navigator.onLine;
  if (canTryTransaction) {
    try {
      const txRes = await runTransaction(db, async (tx) => {
        const [bagSnap, logSnap] = await Promise.all([tx.get(bagRef), tx.get(logRef)]);
        if (!bagSnap.exists()) {
          throw new Error('BAG_NOT_FOUND');
        }
        const rawBag = bagSnap.data();
        if (rawBag.status === 'used') {
          throw new Error('BAG_ALREADY_USED');
        }
        if (!logSnap.exists()) {
          throw new Error('LOG_NOT_FOUND');
        }
        const rawLog = logSnap.data();
        if (rawLog.type !== 'feed_bottle') {
          throw new Error('LOG_NOT_FOUND');
        }

        const merged = buildMergedLogPatch({
          happenedAt: Number(rawLog.happenedAt) || mergeIntoLog.happenedAt,
          amountMl: Number(rawLog.amountMl) || 0,
          milkSource: (rawLog.milkSource as MilkSource) || mergeIntoLog.milkSource,
          stashBagId: typeof rawLog.stashBagId === 'string' ? rawLog.stashBagId : '',
          stashBagSplits: Array.isArray(rawLog.stashBagSplits)
            ? (rawLog.stashBagSplits as StashBagSplit[])
            : undefined,
          note: typeof rawLog.note === 'string' ? rawLog.note : '',
        });

        const computed = buildBagConsumePatch(
          {
            volumeMl: Number(rawBag.volumeMl) || 0,
            originalVolumeMl:
              typeof rawBag.originalVolumeMl === 'number' ? rawBag.originalVolumeMl : undefined,
            usedMl: typeof rawBag.usedMl === 'number' ? rawBag.usedMl : undefined,
            usedCount: typeof rawBag.usedCount === 'number' ? rawBag.usedCount : undefined,
            status: typeof rawBag.status === 'string' ? rawBag.status : 'available',
          },
          drawMl,
          keepRemaining,
          logId,
          happenedAt
        );

        const sourceLogId =
          typeof rawBag.sourceLogId === 'string' ? rawBag.sourceLogId : '';
        const confirmedTotal =
          typeof computed.patch.originalVolumeMl === 'number'
            ? computed.patch.originalVolumeMl
            : 0;
        let sourceLogPatch: {
          ref: ReturnType<typeof doc>;
          data: {
            amountMl: number;
            leftMl?: number;
            rightMl?: number;
            updatedAt: ReturnType<typeof serverTimestamp>;
          };
        } | null = null;
        if (computed.closed && sourceLogId && confirmedTotal > 0) {
          const sRef = doc(db, 'families', familyId, 'logs', sourceLogId);
          const sSnap = await tx.get(sRef);
          if (sSnap.exists()) {
            const sRaw = sSnap.data();
            if (sRaw.type === 'pump' && (Number(sRaw.amountMl) || 0) !== confirmedTotal) {
              const splitSum = (Number(sRaw.leftMl) || 0) + (Number(sRaw.rightMl) || 0);
              sourceLogPatch = {
                ref: sRef,
                data: {
                  amountMl: clampInt(confirmedTotal, 0, MAX_AMOUNT_ML),
                  ...(splitSum > 0 && splitSum !== confirmedTotal
                    ? { leftMl: 0, rightMl: 0 }
                    : {}),
                  updatedAt: serverTimestamp(),
                },
              };
            }
          }
        }

        tx.update(bagRef, computed.patch);
        tx.update(logRef, merged.patch);
        if (sourceLogPatch) {
          tx.update(sourceLogPatch.ref, sourceLogPatch.data);
        }

        return {
          totalMl: merged.nextTotalMl,
          splitsCount: merged.nextSplits.length,
          bagClosed: computed.closed,
          remainingMl: computed.remainingMl,
          bagUsedMl: computed.usedMl,
        };
      });

      return {
        mergedLogId: logId,
        ...txRes,
        usedOfflineFallback: false,
      };
    } catch (error) {
      if (error instanceof Error && error.message === 'BAG_ALREADY_USED') {
        throw new Error(
          'Túi này vừa được máy khác dùng hết — hãy chọn túi khác.'
        );
      }
      if (error instanceof Error && error.message === 'BAG_NOT_FOUND') {
        throw new Error('Túi sữa không còn trong kho — vui lòng chọn lại túi khác.');
      }
      if (error instanceof Error && error.message === 'LOG_NOT_FOUND') {
        throw new Error('Cữ trước vừa bị xóa hoặc thay đổi — hãy bỏ chọn gộp để lưu thành cữ mới.');
      }
      if (error instanceof Error && error.message === 'MAX_SPLITS_REACHED') {
        throw new Error(`Một cữ chỉ gộp tối đa ${MAX_STASH_SPLITS} túi — hãy bỏ chọn gộp để lưu cữ mới.`);
      }
      if (!isNetworkUnavailableError(error)) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    }
  }

  // Offline fallback using local snapshots
  const merged = buildMergedLogPatch({
    happenedAt: mergeIntoLog.happenedAt,
    amountMl: mergeIntoLog.amountMl,
    milkSource: mergeIntoLog.milkSource,
    stashBagId: mergeIntoLog.stashBagId,
    stashBagSplits: mergeIntoLog.stashBagSplits,
    note: mergeIntoLog.note,
  });
  const computed = buildBagConsumePatch(
    bag,
    drawMl,
    keepRemaining,
    logId,
    happenedAt
  );
  const batch = writeBatch(db);
  batch.update(bagRef, computed.patch);
  batch.update(logRef, merged.patch);
  try {
    await batch.commit();
    return {
      mergedLogId: logId,
      totalMl: merged.nextTotalMl,
      splitsCount: merged.nextSplits.length,
      bagClosed: computed.closed,
      remainingMl: computed.remainingMl,
      bagUsedMl: computed.usedMl,
      usedOfflineFallback: true,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function mergeCareLogsAtomic(
  familyId: string,
  earlier: CareLog,
  later: CareLog
): Promise<{
  mergedLog: CareLog;
  removedLog: CareLog;
  previousEarlier: CareLog;
}> {
  const earlierSplits = getLogStashSplits(earlier);
  const laterSplits = getLogStashSplits(later);
  const combinedSplits: StashBagSplit[] = [...earlierSplits, ...laterSplits].map((s) => ({
    bagId: s.bagId,
    amountMl: clampInt(s.amountMl, 1, MAX_AMOUNT_ML),
  }));
  if (combinedSplits.length === 0) {
    throw new Error('Hai cữ này chưa gắn túi kho nên không thể gộp tự động.');
  }
  if (combinedSplits.length > MAX_STASH_SPLITS) {
    throw new Error(`Mỗi cữ chỉ gộp tối đa ${MAX_STASH_SPLITS} túi.`);
  }

  const totalMl = clampInt(
    combinedSplits.reduce((sum, s) => sum + s.amountMl, 0),
    0,
    MAX_AMOUNT_ML
  );
  const mergedHappenedAt = clampInt(
    Math.min(earlier.happenedAt, later.happenedAt),
    1577836800001,
    4102444799999
  );
  const mergedNote = formatSplitsNote(combinedSplits, earlier.note);

  const batch = writeBatch(db);
  batch.update(doc(db, 'families', familyId, 'logs', earlier.id), {
    happenedAt: mergedHappenedAt,
    amountMl: totalMl,
    stashBagSplits: combinedSplits,
    note: mergedNote,
    updatedAt: serverTimestamp(),
  });
  batch.delete(doc(db, 'families', familyId, 'logs', later.id));

  try {
    await batch.commit();
    return {
      mergedLog: {
        ...earlier,
        happenedAt: mergedHappenedAt,
        amountMl: totalMl,
        stashBagSplits: combinedSplits,
        note: mergedNote,
      },
      removedLog: later,
      previousEarlier: earlier,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `families/${familyId}/logs/${earlier.id}`);
  }
}

export async function undoMergeCareLogsAtomic(
  familyId: string,
  previousEarlier: CareLog,
  removedLog: CareLog
): Promise<void> {
  const buildLogUpdatePayload = (log: CareLog): Record<string, unknown> => {
    const payload: Record<string, unknown> = {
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
      updatedAt: serverTimestamp(),
    };
    if (Array.isArray(log.stashBagSplits) && log.stashBagSplits.length > 0) {
      payload.stashBagSplits = log.stashBagSplits.slice(0, MAX_STASH_SPLITS).map((s) => ({
        bagId: s.bagId,
        amountMl: clampInt(s.amountMl, 1, MAX_AMOUNT_ML),
      }));
    } else {
      payload.stashBagSplits = deleteField();
    }
    return payload;
  };

  const batch = writeBatch(db);
  batch.update(
    doc(db, 'families', familyId, 'logs', previousEarlier.id),
    buildLogUpdatePayload(previousEarlier)
  );
  const removedPayload = buildLogUpdatePayload(removedLog);
  if (removedPayload.stashBagSplits === deleteField()) {
    delete removedPayload.stashBagSplits;
  }
  removedPayload.createdAt = serverTimestamp();
  batch.set(doc(db, 'families', familyId, 'logs', removedLog.id), removedPayload);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `families/${familyId}/logs/${previousEarlier.id}`
    );
  }
}

