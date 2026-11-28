import type { CookLog, CookLogInput } from './types';

/** What the "Log a cook" form edits; text fields stay strings until saved. */
export interface CookLogForm {
  cookedOn: string;
  rating: number | null;
  servings: string;
  notes: string;
}

/** Today as yyyy-mm-dd in the cook's own time zone (toISOString would use UTC and can be a day off). */
export function localToday(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export function toCookLogForm(log: CookLog): CookLogForm {
  return {
    cookedOn: log.cookedOn,
    rating: log.rating ?? null,
    servings: log.servings == null ? '' : String(log.servings),
    notes: log.notes ?? '',
  };
}

export function newCookLogForm(
  today: string,
  defaults: { servings?: number | null; notes?: string; cookedOn?: string } = {},
) {
  return {
    cookedOn: defaults.cookedOn ?? today,
    rating: null,
    servings: defaults.servings == null ? '' : String(defaults.servings),
    notes: defaults.notes ?? '',
  } satisfies CookLogForm;
}

/** The first problem with the form, or null when it can be saved. yyyy-mm-dd strings compare as dates. */
export function validateCookLog(form: CookLogForm, today: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.cookedOn)) return 'Pick the day you cooked it.';
  if (form.cookedOn > today) return 'The date cannot be in the future.';
  if (form.rating !== null && (!Number.isInteger(form.rating) || form.rating < 1 || form.rating > 5)) {
    return 'Rating must be 1 to 5 stars.';
  }
  if (form.servings.trim() !== '') {
    const servings = Number(form.servings);
    if (!Number.isFinite(servings) || servings <= 0) return 'Servings must be a positive number.';
  }
  return null;
}

export function toCookLogInput(form: CookLogForm): CookLogInput {
  return {
    cookedOn: form.cookedOn,
    rating: form.rating,
    servings: form.servings.trim() === '' ? null : Number(form.servings),
    notes: form.notes.trim() === '' ? null : form.notes.trim(),
  };
}

/** "Nov 20", or "Nov 20, 2025" outside the current year. Parsed as a local date, never shifted by UTC. */
export function formatCookedOn(iso: string, today: string = localToday()): string {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  const sameYear = iso.slice(0, 4) === today.slice(0, 4);
  return date.toLocaleDateString('en', { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}

export function cookedTimes(count: number): string {
  return count === 1 ? 'Cooked once' : `Cooked ${count} times`;
}

export function stars(rating: number): string {
  return '★'.repeat(rating) + '☆'.repeat(5 - rating);
}
