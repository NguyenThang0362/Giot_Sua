/**
 * Helpers for controlled integer inputs without leading-zero glitches.
 * Allows empty strings while typing so clearing a field lets users type "120"
 * instead of ending up with "0120".
 */
export function sanitizeNumericDraft(raw: string): string {
  const digits = raw.replace(/\D+/g, '');
  if (!digits) return '';
  return digits.replace(/^0+(?=\d)/, '');
}

export function parseClampedInt(
  draft: string,
  min: number,
  max: number,
  fallback: number
): number {
  const trimmed = draft.trim();
  if (!trimmed) return fallback;
  const parsed = parseInt(trimmed, 10);
  if (Number.isNaN(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

/**
 * Allows 0 (explicitly disabled / off) or clamps positive values into [min, max].
 */
export function parseOptionalInterval(
  draft: string,
  min: number,
  max: number,
  fallback: number
): number {
  const trimmed = draft.trim();
  if (!trimmed) return fallback;
  const parsed = parseInt(trimmed, 10);
  if (Number.isNaN(parsed)) return fallback;
  if (parsed <= 0) return 0;
  return Math.max(min, Math.min(max, parsed));
}
