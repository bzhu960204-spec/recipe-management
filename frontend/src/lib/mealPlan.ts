import type { MealPlanEntry, MealSlot } from './types';

export const MEAL_SLOTS: readonly MealSlot[] = ['BREAKFAST', 'LUNCH', 'DINNER'];

export const SLOT_LABELS: Record<MealSlot, string> = {
  BREAKFAST: 'Breakfast',
  LUNCH: 'Lunch',
  DINNER: 'Dinner',
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** yyyy-mm-dd as a UTC midnight, so adding days never trips over a daylight-saving change. */
function toUtc(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function fromUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  return fromUtc(new Date(toUtc(iso).getTime() + days * DAY_MS));
}

/** The Monday on or before the date: weeks start on Monday (decision M2). */
export function mondayOf(iso: string): string {
  const weekday = toUtc(iso).getUTCDay(); // 0 = Sunday
  return addDays(iso, -((weekday + 6) % 7));
}

export function weekDays(monday: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
}

export function isValidIsoDate(value: string | null | undefined): value is string {
  return !!value && /^\d{4}-\d{2}-\d{2}$/.test(value) && fromUtc(toUtc(value)) === value;
}

function format(iso: string, options: Intl.DateTimeFormatOptions): string {
  return toUtc(iso).toLocaleDateString('en-GB', { timeZone: 'UTC', ...options });
}

/** "Mon" and "30 Nov" for column and card headers. */
export function dayLabel(iso: string): { weekday: string; date: string } {
  return { weekday: format(iso, { weekday: 'short' }), date: format(iso, { day: 'numeric', month: 'short' }) };
}

/** "Tue 1 Dec", for toasts and menus. */
export function shortDay(iso: string): string {
  const { weekday, date } = dayLabel(iso);
  return `${weekday} ${date}`;
}

/** "30 Nov – 6 Dec 2026"; both years when the week spans New Year. */
export function weekRangeLabel(monday: string): string {
  const sunday = addDays(monday, 6);
  const sameYear = monday.slice(0, 4) === sunday.slice(0, 4);
  const start = format(monday, sameYear ? { day: 'numeric', month: 'short' } : { dateStyle: 'medium' });
  return `${start} – ${format(sunday, { dateStyle: 'medium' })}`;
}

export function cellKey(date: string, slot: MealSlot): string {
  return `${date}/${slot}`;
}

/** Entries per meal ("2026-11-30/LUNCH"), each list in position order. */
export function groupByCell(entries: MealPlanEntry[]): Map<string, MealPlanEntry[]> {
  const cells = new Map<string, MealPlanEntry[]>();
  for (const entry of [...entries].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)) {
    const key = cellKey(entry.planDate, entry.slot);
    cells.set(key, [...(cells.get(key) ?? []), entry]);
  }
  return cells;
}

/**
 * Mirrors the server's move, for an optimistic update: takes the entry out of its meal, drops it at
 * `position` (default: last) in the target meal and renumbers both meals from 0.
 */
export function moveEntry(
  entries: MealPlanEntry[],
  id: number,
  date: string,
  slot: MealSlot,
  position?: number,
): MealPlanEntry[] {
  const moving = entries.find((entry) => entry.id === id);
  if (!moving) return entries;
  const cells = groupByCell(entries.filter((entry) => entry.id !== id));
  const source = cellKey(moving.planDate, moving.slot);
  const target = cellKey(date, slot);
  const into = [...(cells.get(target) ?? [])];
  const index = position === undefined ? into.length : Math.max(0, Math.min(position, into.length));
  into.splice(index, 0, { ...moving, planDate: date, slot });
  cells.set(target, into);

  const renumbered = new Map<number, MealPlanEntry>();
  for (const key of new Set([source, target])) {
    (cells.get(key) ?? []).forEach((entry, order) => renumbered.set(entry.id, { ...entry, sortOrder: order }));
  }
  return entries.map((entry) => renumbered.get(entry.id) ?? entry);
}

/** A cook can't be logged in the future, so a meal planned for later is logged as cooked today. */
export function cookDateFor(planDate: string, today: string): string {
  return planDate > today ? today : planDate;
}
