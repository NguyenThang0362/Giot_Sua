import { MAX_LOG_NOTE_LEN, MAX_MERGE_WINDOW_MS, MAX_STASH_SPLITS } from './constants';
import type { CareLog, StashBag, StashBagSplit } from './types';

export function getBagUsedMl(bag: StashBag): number {
  return typeof bag.usedMl === 'number' && bag.usedMl > 0 ? Math.round(bag.usedMl) : 0;
}

export function getBagUsedCount(bag: StashBag): number {
  return typeof bag.usedCount === 'number' && bag.usedCount > 0 ? Math.round(bag.usedCount) : 0;
}

export function getBagOriginalMl(bag: StashBag): number {
  if (typeof bag.originalVolumeMl === 'number' && bag.originalVolumeMl >= 0) {
    return Math.round(bag.originalVolumeMl);
  }
  // Backward compatibility for legacy bags created before partial tracking
  return getBagUsedMl(bag) > 0 ? 0 : Math.max(0, Math.round(bag.volumeMl));
}

export function isBagOpenPartial(bag: StashBag): boolean {
  return bag.status === 'available' && getBagUsedMl(bag) > 0;
}

export function isBagUnknownTotal(bag: StashBag): boolean {
  return getBagOriginalMl(bag) === 0;
}

export function getBagRemainingMl(bag: StashBag): number {
  const orig = getBagOriginalMl(bag);
  if (orig <= 0) return 0;
  return Math.max(0, orig - getBagUsedMl(bag));
}

export function getBagClosedAtMs(bag: StashBag): number {
  if (typeof bag.usedAt === 'number' && bag.usedAt > 0) return bag.usedAt;
  const updatedMs = bag.updatedAt?.toMillis?.();
  if (typeof updatedMs === 'number' && updatedMs > 0) return updatedMs;
  return bag.pumpedAt;
}

/**
 * FIFO ordering prioritizing already-opened partial bags first,
 * then oldest pumped timestamp first.
 */
export function sortAvailableBagsFifo(bags: StashBag[]): StashBag[] {
  return [...bags].sort((a, b) => {
    const aOpen = isBagOpenPartial(a) ? 0 : 1;
    const bOpen = isBagOpenPartial(b) ? 0 : 1;
    if (aOpen !== bOpen) return aOpen - bOpen;
    return a.pumpedAt - b.pumpedAt;
  });
}

export function getBagTotalUsedForDisplay(bag: StashBag): number {
  const used = getBagUsedMl(bag);
  if (used > 0) return used;
  const orig = getBagOriginalMl(bag);
  return orig > 0 ? orig : Math.max(0, Math.round(bag.volumeMl));
}

export function buildStashBySourceLogId(stash: StashBag[]): Map<string, StashBag> {
  const map = new Map<string, StashBag>();
  for (const bag of stash) {
    if (bag.sourceLogId) {
      map.set(bag.sourceLogId, bag);
    }
  }
  return map;
}

export function getPumpLogDisplayFromStash(
  log: CareLog,
  stashBySourceLogId: Map<string, StashBag>
): {
  knownMl: number;
  hasUnknownRemainder: boolean;
  isUnmeasured: boolean;
  linkedBag: StashBag | null;
} {
  if (log.type !== 'pump') {
    return {
      knownMl: log.amountMl,
      hasUnknownRemainder: false,
      isUnmeasured: false,
      linkedBag: null,
    };
  }

  const bag = stashBySourceLogId.get(log.id) || null;
  if (bag) {
    const orig = getBagOriginalMl(bag);
    const used = getBagUsedMl(bag);
    if (isBagOpenPartial(bag) && orig === 0) {
      return {
        knownMl: Math.max(log.amountMl, used),
        hasUnknownRemainder: true,
        isUnmeasured: false,
        linkedBag: bag,
      };
    }
    if (orig > 0 && log.amountMl === 0) {
      return {
        knownMl: orig,
        hasUnknownRemainder: false,
        isUnmeasured: false,
        linkedBag: bag,
      };
    }
    if (bag.status === 'used' && log.amountMl === 0) {
      const closedTotal = getBagTotalUsedForDisplay(bag);
      if (closedTotal > 0) {
        return {
          knownMl: closedTotal,
          hasUnknownRemainder: false,
          isUnmeasured: false,
          linkedBag: bag,
        };
      }
    }
  }

  return {
    knownMl: log.amountMl,
    hasUnknownRemainder: false,
    isUnmeasured: log.amountMl === 0,
    linkedBag: bag,
  };
}

export function getLogStashSplits(log: CareLog): StashBagSplit[] {
  if (log.type !== 'feed_bottle') return [];
  if (Array.isArray(log.stashBagSplits) && log.stashBagSplits.length > 0) {
    return log.stashBagSplits
      .filter(
        (s) =>
          s &&
          typeof s.bagId === 'string' &&
          s.bagId.length > 0 &&
          typeof s.amountMl === 'number' &&
          s.amountMl > 0
      )
      .map((s) => ({ bagId: s.bagId, amountMl: Math.round(s.amountMl) }));
  }
  if (log.stashBagId && log.amountMl > 0) {
    return [{ bagId: log.stashBagId, amountMl: Math.round(log.amountMl) }];
  }
  return [];
}

export function isStashFeedLog(log: CareLog): boolean {
  return (
    log.type === 'feed_bottle' &&
    log.milkSource !== 'formula' &&
    (log.milkSource === 'chilled' || log.milkSource === 'frozen') &&
    getLogStashSplits(log).length > 0
  );
}

export function formatSplitsNote(splits: StashBagSplit[], fallbackNote?: string): string {
  if (splits.length >= 2) {
    const parts = splits.map((s) => s.amountMl).join(' + ');
    return `Pha từ ${splits.length} túi: ${parts} ml`.slice(0, MAX_LOG_NOTE_LEN);
  }
  return (fallbackNote || '').trim().slice(0, MAX_LOG_NOTE_LEN);
}

/**
 * Finds the single closest stash-backed breast-milk feed within MAX_MERGE_WINDOW_MS (15 min)
 * of the target feeding time so mom can confirm merging with 0 extra taps.
 */
export function findNearestMergeCandidate(
  logs: CareLog[],
  targetHappenedAt: number
): CareLog | null {
  let best: CareLog | null = null;
  let bestDiff = Infinity;
  for (const log of logs) {
    if (!isStashFeedLog(log)) continue;
    const splits = getLogStashSplits(log);
    if (splits.length >= MAX_STASH_SPLITS) continue;
    const diff = Math.abs(log.happenedAt - targetHappenedAt);
    if (diff <= MAX_MERGE_WINDOW_MS && diff < bestDiff) {
      best = log;
      bestDiff = diff;
    }
  }
  return best;
}

export interface MergePairSuggestion {
  earlier: CareLog;
  later: CareLog;
  totalMl: number;
}

/**
 * Detects adjacent stash-backed breast-milk feeds within 15 minutes inside an ordered
 * (newest-first) list so mom can merge legacy split logs (e.g. 09:35: 10 + 70 -> 80 ml) in 1 tap.
 * Keyed by the later (upper) log ID so the quiet suggestion row renders neatly between the pair.
 */
export function findAdjacentMergePairs(
  orderedLogs: CareLog[]
): Map<string, MergePairSuggestion> {
  const map = new Map<string, MergePairSuggestion>();
  const usedIds = new Set<string>();
  for (let i = 0; i < orderedLogs.length - 1; i++) {
    const upper = orderedLogs[i];
    const lower = orderedLogs[i + 1];
    if (usedIds.has(upper.id) || usedIds.has(lower.id)) continue;
    if (!isStashFeedLog(upper) || !isStashFeedLog(lower)) continue;
    const diff = Math.abs(upper.happenedAt - lower.happenedAt);
    if (diff > MAX_MERGE_WINDOW_MS) continue;
    const combinedSplits = getLogStashSplits(lower).length + getLogStashSplits(upper).length;
    if (combinedSplits > MAX_STASH_SPLITS) continue;
    const earlier = lower.happenedAt <= upper.happenedAt ? lower : upper;
    const later = earlier.id === upper.id ? lower : upper;
    map.set(upper.id, {
      earlier,
      later,
      totalMl: Math.round((earlier.amountMl || 0) + (later.amountMl || 0)),
    });
    usedIds.add(upper.id);
    usedIds.add(lower.id);
  }
  return map;
}
