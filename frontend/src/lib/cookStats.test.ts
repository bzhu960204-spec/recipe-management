import { describe, expect, it } from 'vitest';
import { computeCookStats, groupingFor, parseStatsRange, rangeStart } from './cookStats';
import type { CookLogEntry } from './types';

let nextId = 1;
function cook(
  recipeId: number,
  cookedOn: string,
  rating: number | null = null,
  extra: Partial<CookLogEntry> = {},
): CookLogEntry {
  return {
    id: nextId++,
    recipeId,
    recipeTitle: `Dish ${recipeId}`,
    cookedOn,
    rating,
    categoryId: null,
    categoryName: null,
    ...extra,
  };
}

describe('periods', () => {
  it('falls back to 12 months for a missing or unknown range', () => {
    expect(parseStatsRange(null)).toBe('12m');
    expect(parseStatsRange('5y')).toBe('12m');
    expect(parseStatsRange('30d')).toBe('30d');
  });

  it('starts each period on the right day, across year ends and leap days', () => {
    expect(rangeStart('30d', '2026-01-10')).toBe('2025-12-12');
    expect(rangeStart('30d', '2024-03-15')).toBe('2024-02-15');
    expect(rangeStart('3m', '2026-01-31')).toBe('2025-11-01');
    expect(rangeStart('12m', '2026-11-28')).toBe('2025-12-01');
    expect(rangeStart('all', '2026-11-28', '2023-05-17')).toBe('2023-05-01');
    expect(rangeStart('all', '2026-11-28')).toBe('2026-11-01');
  });

  it('groups by week, month, or by year past three years of history', () => {
    expect(groupingFor('30d', '2026-10-30', '2026-11-28')).toBe('week');
    expect(groupingFor('3m', '2026-09-01', '2026-11-28')).toBe('week');
    expect(groupingFor('12m', '2025-12-01', '2026-11-28')).toBe('month');
    expect(groupingFor('all', '2023-12-01', '2026-11-28')).toBe('month');
    expect(groupingFor('all', '2023-11-01', '2026-11-28')).toBe('year');
  });
});

describe('computeCookStats', () => {
  const today = '2026-11-28';

  it('counts cooks, dishes, new dishes and the average of rated cooks only', () => {
    const stats = computeCookStats(
      [
        cook(1, '2024-02-01', 3), // dish 1 was first cooked before the period: not new
        cook(1, '2026-03-01', 4),
        cook(1, '2026-03-01', null), // twice on one day counts twice
        cook(2, '2026-11-02', 5),
        cook(3, '2026-12-01', 1), // in the future: ignored
      ],
      '12m',
      today,
    );

    expect(stats.total).toBe(3);
    expect(stats.dishCount).toBe(2);
    expect(stats.newDishCount).toBe(1);
    expect(stats.ratedCount).toBe(2);
    expect(stats.avgRating).toBe(4.5);
  });

  it('fills empty months with zero and averages each month on its own', () => {
    const stats = computeCookStats(
      [cook(1, '2026-01-05', 4), cook(2, '2026-01-20', 2), cook(1, '2026-11-01')],
      '12m',
      today,
    );

    expect(stats.buckets).toHaveLength(12);
    expect(stats.buckets[0]).toMatchObject({ key: '2025-12-01', short: 'Dec', long: 'Dec 2025', count: 0 });
    expect(stats.buckets[1]).toMatchObject({ key: '2026-01-01', short: '2026', count: 2, avgRating: 3 });
    expect(stats.buckets[11]).toMatchObject({ key: '2026-11-01', count: 1, ratedCount: 0, avgRating: null });
  });

  it('groups weeks from Monday', () => {
    // 2026-11-28 is a Saturday; the 30 days start on Friday 2026-10-30.
    const stats = computeCookStats([cook(1, '2026-10-30'), cook(1, '2026-11-02'), cook(1, '2026-11-01')], '30d', today);

    expect(stats.buckets.map((bucket) => bucket.key)).toEqual([
      '2026-10-26',
      '2026-11-02',
      '2026-11-09',
      '2026-11-16',
      '2026-11-23',
    ]);
    expect(stats.buckets.map((bucket) => bucket.count)).toEqual([2, 1, 0, 0, 0]);
    expect(stats.buckets[0].long).toBe('Week of Oct 26, 2026');
  });

  it('switches all time to years past 36 months', () => {
    const stats = computeCookStats([cook(1, '2022-06-01'), cook(1, '2026-01-01')], 'all', today);

    expect(stats.grouping).toBe('year');
    expect(stats.buckets.map((bucket) => [bucket.key, bucket.count])).toEqual([
      ['2022-01-01', 1],
      ['2023-01-01', 0],
      ['2024-01-01', 0],
      ['2025-01-01', 0],
      ['2026-01-01', 1],
    ]);
  });

  it('ranks dishes by count, then by most recent, with the rating trend inside the period', () => {
    const stats = computeCookStats(
      [
        cook(1, '2026-02-01', 3),
        cook(1, '2026-05-01', null),
        cook(1, '2026-09-01', 5),
        cook(2, '2026-03-01', 5),
        cook(2, '2026-10-01', 4),
        cook(3, '2026-04-01', 4),
        cook(3, '2026-11-01', 4),
        cook(4, '2026-11-20', 5),
      ],
      '12m',
      today,
    );

    expect(stats.topDishes.map((dish) => [dish.recipeId, dish.count, dish.trend])).toEqual([
      [1, 3, 'up'],
      [3, 2, null],
      [2, 2, 'down'],
      [4, 1, null],
    ]);
    expect(stats.topDishes[0].avgRating).toBe(4);
    expect(stats.topDishes[0].lastCookedOn).toBe('2026-09-01');
  });

  it('keeps at most ten dishes and uses the latest title', () => {
    const entries = Array.from({ length: 12 }, (_, index) => cook(index + 1, '2026-11-01'));
    entries.push(cook(1, '2026-11-02', null, { recipeTitle: 'Renamed' }));

    const stats = computeCookStats(entries, '12m', today);

    expect(stats.topDishes).toHaveLength(10);
    expect(stats.topDishes[0].title).toBe('Renamed');
  });

  it('counts categories, putting dishes without one under Uncategorized', () => {
    const stats = computeCookStats(
      [
        cook(1, '2026-11-01', null, { categoryId: 7, categoryName: 'Noodles' }),
        cook(2, '2026-11-02', null, { categoryId: 7, categoryName: 'Noodles' }),
        cook(3, '2026-11-03'),
      ],
      '12m',
      today,
    );

    expect(stats.categories).toEqual([
      { categoryId: 7, name: 'Noodles', count: 2 },
      { categoryId: null, name: 'Uncategorized', count: 1 },
    ]);
  });

  it('suggests dishes cooked at least twice and not for 60 days, regardless of the period', () => {
    const entries = [
      cook(1, '2025-01-01'),
      cook(1, '2026-09-29'), // 60 days ago: due
      cook(2, '2026-09-30'),
      cook(2, '2026-09-30'), // 59 days ago: too recent
      cook(3, '2026-01-01'), // only once
      ...Array.from({ length: 6 }, (_, index) => [
        cook(10 + index, '2024-01-01'),
        cook(10 + index, '2024-02-01'),
      ]).flat(),
    ];

    const stats = computeCookStats(entries, '30d', today);

    expect(stats.total).toBe(0);
    expect(stats.comeback).toHaveLength(5);
    expect(stats.comeback.map((dish) => dish.recipeId)).not.toContain(2);
    expect(stats.comeback.map((dish) => dish.recipeId)).not.toContain(3);
    const due = computeCookStats(entries.slice(0, 5), '30d', today).comeback;
    expect(due).toEqual([{ recipeId: 1, title: 'Dish 1', count: 2, lastCookedOn: '2026-09-29', daysSince: 60 }]);
  });

  it('copes with no logs at all', () => {
    const stats = computeCookStats([], 'all', today);

    expect(stats.total).toBe(0);
    expect(stats.avgRating).toBeNull();
    expect(stats.buckets).toHaveLength(1);
    expect(stats.topDishes).toEqual([]);
  });
});
