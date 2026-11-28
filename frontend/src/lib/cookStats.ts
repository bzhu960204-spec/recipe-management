import type { CookLogEntry } from './types';

/**
 * Cooking stats, computed in the browser from every log the user has (a few hundred a year).
 * Dates stay yyyy-mm-dd strings and the arithmetic runs in UTC, so time zones and DST never shift a day.
 */

export type StatsRange = '30d' | '3m' | '12m' | 'all';
export type Grouping = 'week' | 'month' | 'year';

export const STATS_RANGES: { value: StatsRange; label: string }[] = [
  { value: '30d', label: '30 days' },
  { value: '3m', label: '3 months' },
  { value: '12m', label: '12 months' },
  { value: 'all', label: 'All time' },
];
export const DEFAULT_RANGE: StatsRange = '12m';

export const TOP_DISHES = 10;
export const COMEBACK_LIMIT = 5;
export const COMEBACK_MIN_COOKS = 2;
export const COMEBACK_DAYS = 60;
/** "All time" switches from months to years beyond this many months. */
const MAX_MONTH_BUCKETS = 36;

const DAY_MS = 24 * 60 * 60 * 1000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export interface StatsBucket {
  key: string;
  /** Axis label; may be empty when there is no room. */
  short: string;
  long: string;
  count: number;
  ratedCount: number;
  avgRating: number | null;
}

export interface DishStat {
  recipeId: number;
  title: string;
  imageKey: string | null;
  imageUrl: string | null;
  count: number;
  lastCookedOn: string;
  avgRating: number | null;
  /** First rated cook in the period against the latest one; null with fewer than two ratings or no change. */
  trend: 'up' | 'down' | null;
}

export interface CategoryStat {
  categoryId: number | null;
  name: string;
  count: number;
}

export interface ComebackDish {
  recipeId: number;
  title: string;
  count: number;
  lastCookedOn: string;
  daysSince: number;
}

export interface CookStats {
  from: string;
  to: string;
  grouping: Grouping;
  total: number;
  dishCount: number;
  newDishCount: number;
  ratedCount: number;
  avgRating: number | null;
  buckets: StatsBucket[];
  topDishes: DishStat[];
  categories: CategoryStat[];
  comeback: ComebackDish[];
}

export function parseStatsRange(value: string | null): StatsRange {
  return STATS_RANGES.find((range) => range.value === value)?.value ?? DEFAULT_RANGE;
}

const pad = (value: number) => String(value).padStart(2, '0');

function toUtc(iso: string): number {
  const [year, month, day] = iso.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

function fromUtc(ms: number): string {
  const date = new Date(ms);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export function addDays(iso: string, days: number): string {
  return fromUtc(toUtc(iso) + days * DAY_MS);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
}

/** Weeks start on Monday. */
function startOfWeek(iso: string): string {
  const weekday = new Date(toUtc(iso)).getUTCDay();
  return addDays(iso, -((weekday + 6) % 7));
}

function startOfMonth(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

function addMonths(monthStart: string, months: number): string {
  const [year, month] = monthStart.split('-').map(Number);
  const total = year * 12 + month - 1 + months;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}-01`;
}

function monthCount(fromMonth: string, toMonth: string): number {
  const [fromYear, fromM] = fromMonth.split('-').map(Number);
  const [toYear, toM] = toMonth.split('-').map(Number);
  return (toYear - fromYear) * 12 + (toM - fromM) + 1;
}

/** First day of the period, inclusive; the period always ends today. */
export function rangeStart(range: StatsRange, today: string, firstCookedOn?: string): string {
  switch (range) {
    case '30d':
      return addDays(today, -29);
    case '3m':
      return addMonths(startOfMonth(today), -2);
    case '12m':
      return addMonths(startOfMonth(today), -11);
    case 'all':
      return startOfMonth(firstCookedOn && firstCookedOn < today ? firstCookedOn : today);
  }
}

export function groupingFor(range: StatsRange, from: string, today: string): Grouping {
  if (range === '30d' || range === '3m') return 'week';
  if (range === '12m') return 'month';
  return monthCount(startOfMonth(from), startOfMonth(today)) > MAX_MONTH_BUCKETS ? 'year' : 'month';
}

function bucketKey(iso: string, grouping: Grouping): string {
  if (grouping === 'week') return startOfWeek(iso);
  if (grouping === 'month') return startOfMonth(iso);
  return `${iso.slice(0, 4)}-01-01`;
}

function nextBucket(key: string, grouping: Grouping): string {
  if (grouping === 'week') return addDays(key, 7);
  if (grouping === 'month') return addMonths(key, 1);
  return `${Number(key.slice(0, 4)) + 1}-01-01`;
}

function bucketLabels(key: string, grouping: Grouping): { short: string; long: string } {
  const [year, month, day] = key.split('-').map(Number);
  const name = MONTHS[month - 1];
  if (grouping === 'week') return { short: `${name} ${day}`, long: `Week of ${name} ${day}, ${year}` };
  // January carries the year so a multi-year axis stays readable.
  if (grouping === 'month') return { short: month === 1 ? String(year) : name, long: `${name} ${year}` };
  return { short: String(year), long: String(year) };
}

const average = (values: number[]) =>
  values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length;

const isRated = (entry: CookLogEntry): entry is CookLogEntry & { rating: number } => typeof entry.rating === 'number';

function byDate(a: CookLogEntry, b: CookLogEntry): number {
  return a.cookedOn < b.cookedOn ? -1 : a.cookedOn > b.cookedOn ? 1 : a.id - b.id;
}

/** Logs per recipe, oldest first; insertion order follows the (sorted) input. */
function byRecipe(entries: CookLogEntry[]): Map<number, CookLogEntry[]> {
  const groups = new Map<number, CookLogEntry[]>();
  for (const entry of entries) {
    const list = groups.get(entry.recipeId);
    if (list) list.push(entry);
    else groups.set(entry.recipeId, [entry]);
  }
  return groups;
}

export function computeCookStats(entries: CookLogEntry[], range: StatsRange, today: string): CookStats {
  const all = entries.filter((entry) => entry.cookedOn <= today).sort(byDate);
  const from = rangeStart(range, today, all[0]?.cookedOn);
  const grouping = groupingFor(range, from, today);
  const inRange = all.filter((entry) => entry.cookedOn >= from);
  const allByRecipe = byRecipe(all);
  const rangeByRecipe = byRecipe(inRange);

  const rated = inRange.filter(isRated);
  let newDishCount = 0;
  for (const recipeId of rangeByRecipe.keys()) {
    if (allByRecipe.get(recipeId)![0].cookedOn >= from) newDishCount++;
  }

  const bucketMap = new Map<string, { count: number; ratings: number[] }>();
  const lastKey = bucketKey(today, grouping);
  for (let key = bucketKey(from, grouping); key <= lastKey; key = nextBucket(key, grouping)) {
    bucketMap.set(key, { count: 0, ratings: [] });
  }
  for (const entry of inRange) {
    const bucket = bucketMap.get(bucketKey(entry.cookedOn, grouping))!;
    bucket.count++;
    if (isRated(entry)) bucket.ratings.push(entry.rating);
  }
  const buckets = [...bucketMap].map(([key, bucket]) => ({
    key,
    ...bucketLabels(key, grouping),
    count: bucket.count,
    ratedCount: bucket.ratings.length,
    avgRating: average(bucket.ratings),
  }));

  const topDishes = [...rangeByRecipe.values()]
    .map((logs): DishStat => {
      const latest = logs[logs.length - 1];
      const ratings = logs.filter(isRated).map((log) => log.rating);
      const change = ratings.length >= 2 ? ratings[ratings.length - 1] - ratings[0] : 0;
      return {
        recipeId: latest.recipeId,
        title: latest.recipeTitle,
        imageKey: latest.recipeImageKey ?? null,
        imageUrl: latest.recipeImageUrl ?? null,
        count: logs.length,
        lastCookedOn: latest.cookedOn,
        avgRating: average(ratings),
        trend: change > 0 ? 'up' : change < 0 ? 'down' : null,
      };
    })
    .sort(
      (a, b) =>
        b.count - a.count ||
        (a.lastCookedOn < b.lastCookedOn ? 1 : a.lastCookedOn > b.lastCookedOn ? -1 : 0) ||
        a.title.localeCompare(b.title),
    )
    .slice(0, TOP_DISHES);

  const categoryMap = new Map<number | null, CategoryStat>();
  for (const entry of inRange) {
    const id = entry.categoryId ?? null;
    const stat = categoryMap.get(id);
    if (stat) stat.count++;
    else
      categoryMap.set(id, { categoryId: id, name: (id !== null && entry.categoryName) || 'Uncategorized', count: 1 });
  }
  const categories = [...categoryMap.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  // Independent of the selected period: a dish you used to make often, not made for a while.
  const comeback = [...allByRecipe.values()]
    .filter((logs) => logs.length >= COMEBACK_MIN_COOKS)
    .map((logs): ComebackDish => {
      const latest = logs[logs.length - 1];
      return {
        recipeId: latest.recipeId,
        title: latest.recipeTitle,
        count: logs.length,
        lastCookedOn: latest.cookedOn,
        daysSince: daysBetween(latest.cookedOn, today),
      };
    })
    .filter((dish) => dish.daysSince >= COMEBACK_DAYS)
    .sort((a, b) => b.count - a.count || b.daysSince - a.daysSince || a.title.localeCompare(b.title))
    .slice(0, COMEBACK_LIMIT);

  return {
    from,
    to: today,
    grouping,
    total: inRange.length,
    dishCount: rangeByRecipe.size,
    newDishCount,
    ratedCount: rated.length,
    avgRating: average(rated.map((entry) => entry.rating)),
    buckets,
    topDishes,
    categories,
    comeback,
  };
}

/** "4.3", for averages shown next to a star. */
export function formatAverage(rating: number): string {
  return rating.toFixed(1);
}
