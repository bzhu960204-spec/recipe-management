import { describe, expect, it } from 'vitest';
import {
  addDays,
  cookDateFor,
  groupByCell,
  isValidIsoDate,
  mondayOf,
  moveEntry,
  weekDays,
  weekRangeLabel,
} from './mealPlan';
import type { MealPlanEntry, MealSlot } from './types';

function entry(id: number, planDate: string, slot: MealSlot, sortOrder: number): MealPlanEntry {
  return { id, planDate, slot, sortOrder, title: `Dish ${id}` };
}

describe('week dates', () => {
  it('starts every week on the Monday, including from a Sunday', () => {
    expect(mondayOf('2026-11-30')).toBe('2026-11-30');
    expect(mondayOf('2026-12-06')).toBe('2026-11-30');
    expect(mondayOf('2026-11-01')).toBe('2026-10-26');
  });

  it('crosses month and year ends', () => {
    expect(mondayOf('2027-01-02')).toBe('2026-12-28');
    expect(weekDays('2026-12-28')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-12-28', -7)).toBe('2026-12-21');
  });

  it('labels a week, with both years when it spans New Year', () => {
    expect(weekRangeLabel('2026-11-30')).toBe('30 Nov – 6 Dec 2026');
    expect(weekRangeLabel('2026-12-28')).toBe('28 Dec 2026 – 3 Jan 2027');
  });

  it('accepts only real yyyy-mm-dd dates from the URL', () => {
    expect(isValidIsoDate('2026-11-30')).toBe(true);
    expect(isValidIsoDate('2026-02-30')).toBe(false);
    expect(isValidIsoDate('next-week')).toBe(false);
    expect(isValidIsoDate(null)).toBe(false);
  });
});

describe('moveEntry', () => {
  const plan = [
    entry(1, '2026-11-30', 'LUNCH', 0),
    entry(2, '2026-11-30', 'LUNCH', 1),
    entry(3, '2026-11-30', 'DINNER', 0),
    entry(4, '2026-11-30', 'DINNER', 1),
  ];

  it('drops a dish into another meal at a position and renumbers both meals', () => {
    const cells = groupByCell(moveEntry(plan, 1, '2026-11-30', 'DINNER', 1));
    expect(cells.get('2026-11-30/LUNCH')!.map((e) => [e.id, e.sortOrder])).toEqual([[2, 0]]);
    expect(cells.get('2026-11-30/DINNER')!.map((e) => [e.id, e.sortOrder])).toEqual([
      [3, 0],
      [1, 1],
      [4, 2],
    ]);
  });

  it('appends by default and reorders within a meal', () => {
    const appended = groupByCell(moveEntry(plan, 2, '2026-12-01', 'BREAKFAST'));
    expect(appended.get('2026-12-01/BREAKFAST')!.map((e) => e.id)).toEqual([2]);

    const reordered = groupByCell(moveEntry(plan, 4, '2026-11-30', 'DINNER', 0));
    expect(reordered.get('2026-11-30/DINNER')!.map((e) => e.id)).toEqual([4, 3]);
  });
});

describe('cookDateFor', () => {
  it('logs a meal planned for later as cooked today', () => {
    expect(cookDateFor('2026-11-27', '2026-11-28')).toBe('2026-11-27');
    expect(cookDateFor('2026-12-02', '2026-11-28')).toBe('2026-11-28');
  });
});
