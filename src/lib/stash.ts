import type { StashBag } from './types';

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
