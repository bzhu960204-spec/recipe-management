import { describe, expect, it } from 'vitest';
import { formatCookedOn, localToday, toCookLogInput, validateCookLog, type CookLogForm } from './cookLog';

const TODAY = '2026-11-28';

function form(changes: Partial<CookLogForm> = {}): CookLogForm {
  return { cookedOn: TODAY, rating: null, servings: '', notes: '', ...changes };
}

describe('cook log form', () => {
  it('accepts today and past dates, with or without a rating', () => {
    expect(validateCookLog(form(), TODAY)).toBeNull();
    expect(validateCookLog(form({ cookedOn: '2025-01-31', rating: 5 }), TODAY)).toBeNull();
  });

  it('rejects a future or missing date', () => {
    expect(validateCookLog(form({ cookedOn: '2026-11-29' }), TODAY)).toMatch(/future/);
    expect(validateCookLog(form({ cookedOn: '' }), TODAY)).toMatch(/day/);
  });

  it('keeps the rating between 1 and 5 and servings positive', () => {
    expect(validateCookLog(form({ rating: 0 }), TODAY)).toMatch(/1 to 5/);
    expect(validateCookLog(form({ rating: 6 }), TODAY)).toMatch(/1 to 5/);
    expect(validateCookLog(form({ servings: '0' }), TODAY)).toMatch(/positive/);
    expect(validateCookLog(form({ servings: 'two' }), TODAY)).toMatch(/positive/);
  });

  it('sends blanks as null', () => {
    expect(toCookLogInput(form({ servings: ' 2.5 ', notes: '  ' }))).toEqual({
      cookedOn: TODAY,
      rating: null,
      servings: 2.5,
      notes: null,
    });
  });
});

describe('dates', () => {
  it('uses the local calendar day, not UTC', () => {
    expect(localToday(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });

  it('shows the year only outside the current one', () => {
    expect(formatCookedOn('2026-11-20', TODAY)).toBe('Nov 20');
    expect(formatCookedOn('2025-11-20', TODAY)).toBe('Nov 20, 2025');
  });
});
