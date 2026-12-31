// Shared validation bounds synced verbatim with firebase-blueprint.json & firestore.rules
export const FAMILY_ID_REGEX = /^[A-Z0-9_-]{8,32}$/;
export const BIRTH_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_BABY_NAME_LEN = 40;
export const MAX_CAREGIVER_LEN = 24;
export const MAX_CAREGIVERS = 8;
export const MAX_LOG_NOTE_LEN = 200;
export const MAX_STASH_NOTE_LEN = 160;
export const MAX_AMOUNT_ML = 2000;
export const MAX_SIDE_ML = 1000;
export const MAX_STASH_ML = 1000;
export const MAX_STASH_USED_ML = 2000;
export const MAX_STASH_USED_COUNT = 50;
export const MAX_DURATION_MIN = 240;
export const MAX_MERGE_WINDOW_MS = 15 * 60 * 1000;
export const MAX_STASH_SPLITS = 5;

export const DEFAULT_NIGHT_START_HOUR = 21;
export const DEFAULT_NIGHT_END_HOUR = 6;
export const DEFAULT_CAREGIVERS = ['Mẹ', 'Bố', 'Bà'];

export const CHILLED_SHELF_LIFE_HOURS = 96; // 4 ngày (khuyến nghị CDC/WHO 3–4 ngày ở 0–4°C)
export const CHILLED_WARN_HOURS = 72; // Cảnh báo từ ngày thứ 3
export const THAWED_SHELF_LIFE_HOURS = 24; // Dùng trong 24h sau khi rã đông hoàn toàn
export const FROZEN_SHELF_LIFE_DAYS = 180; // 6 tháng ngăn đông tủ lạnh gia đình
export const FROZEN_WARN_DAYS = 150; // Nhắc ưu tiên dùng từ tháng thứ 5

export const BOTTLE_PRESETS_ML = [60, 80, 100, 120, 140, 160, 180, 200];
export const PUMP_PRESETS_ML = [60, 80, 100, 120, 140, 160, 180, 200];
export const DIRECT_PRESETS_MIN = [10, 15, 20, 25, 30];

export interface AgeScheduleRecommendation {
  minMonths: number;
  maxMonths: number;
  label: string;
  dailyTargetMl: number;
  feedDayIntervalMin: number;
  feedNightIntervalMin: number;
  pumpDayIntervalMin: number;
  pumpNightIntervalMin: number;
}

/**
 * Mức tham khảo nhi khoa phổ thông theo tháng tuổi (chỉ dùng làm gợi ý khởi đầu).
 * Bố mẹ có thể chỉnh tay bất kỳ thông số nào cho tháng hiện tại.
 */
export const PEDIATRIC_REFERENCE_SCHEDULE: AgeScheduleRecommendation[] = [
  {
    minMonths: 0,
    maxMonths: 0,
    label: 'Sơ sinh (dưới 1 tháng)',
    dailyTargetMl: 550,
    feedDayIntervalMin: 120, // 2h
    feedNightIntervalMin: 180, // 3h
    pumpDayIntervalMin: 150, // 2h30
    pumpNightIntervalMin: 180, // 3h
  },
  {
    minMonths: 1,
    maxMonths: 1,
    label: '1 tháng tuổi',
    dailyTargetMl: 650,
    feedDayIntervalMin: 150, // 2h30
    feedNightIntervalMin: 180, // 3h
    pumpDayIntervalMin: 180, // 3h
    pumpNightIntervalMin: 210, // 3h30
  },
  {
    minMonths: 2,
    maxMonths: 2,
    label: '2 tháng tuổi',
    dailyTargetMl: 750,
    feedDayIntervalMin: 150, // 2h30
    feedNightIntervalMin: 210, // 3h30
    pumpDayIntervalMin: 180, // 3h
    pumpNightIntervalMin: 240, // 4h
  },
  {
    minMonths: 3,
    maxMonths: 3,
    label: '3 tháng tuổi',
    dailyTargetMl: 820,
    feedDayIntervalMin: 180, // 3h
    feedNightIntervalMin: 240, // 4h
    pumpDayIntervalMin: 180, // 3h
    pumpNightIntervalMin: 270, // 4h30
  },
  {
    minMonths: 4,
    maxMonths: 5,
    label: '4–5 tháng tuổi',
    dailyTargetMl: 900,
    feedDayIntervalMin: 180, // 3h
    feedNightIntervalMin: 270, // 4h30
    pumpDayIntervalMin: 210, // 3h30
    pumpNightIntervalMin: 300, // 5h
  },
  {
    minMonths: 6,
    maxMonths: 8,
    label: '6–8 tháng tuổi (bắt đầu ăn dặm)',
    dailyTargetMl: 800,
    feedDayIntervalMin: 210, // 3h30
    feedNightIntervalMin: 330, // 5h30
    pumpDayIntervalMin: 240, // 4h
    pumpNightIntervalMin: 360, // 6h
  },
  {
    minMonths: 9,
    maxMonths: 11,
    label: '9–11 tháng tuổi',
    dailyTargetMl: 650,
    feedDayIntervalMin: 240, // 4h
    feedNightIntervalMin: 360, // 6h
    pumpDayIntervalMin: 270, // 4h30
    pumpNightIntervalMin: 420, // 7h
  },
  {
    minMonths: 12,
    maxMonths: 99,
    label: 'Từ 12 tháng trở lên',
    dailyTargetMl: 500,
    feedDayIntervalMin: 270, // 4h30
    feedNightIntervalMin: 420, // 7h
    pumpDayIntervalMin: 300, // 5h
    pumpNightIntervalMin: 480, // 8h
  },
];

export function getReferenceScheduleForMonths(months: number): AgeScheduleRecommendation {
  const safeMonths = Math.max(0, Math.floor(months));
  return (
    PEDIATRIC_REFERENCE_SCHEDULE.find(
      (item) => safeMonths >= item.minMonths && safeMonths <= item.maxMonths
    ) || PEDIATRIC_REFERENCE_SCHEDULE[PEDIATRIC_REFERENCE_SCHEDULE.length - 1]
  );
}
