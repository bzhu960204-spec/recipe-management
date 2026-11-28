import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, ChartColumn, ChefHat } from 'lucide-react';
import { Card, Skeleton } from '@/components/ui/primitives';
import { imageSrc } from '@/lib/api';
import { formatCookedOn, localToday } from '@/lib/cookLog';
import {
  COMEBACK_DAYS,
  computeCookStats,
  formatAverage,
  parseStatsRange,
  STATS_RANGES,
  type CookStats,
  type StatsRange,
} from '@/lib/cookStats';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { cn } from '@/lib/utils';
import { useAllCookLogs } from './queries';

const cooks = (count: number) => `${count} cook${count === 1 ? '' : 's'}`;

export function StatsPage() {
  useDocumentTitle('Stats');
  const { data: entries, isLoading, isError } = useAllCookLogs();
  const [params, setParams] = useSearchParams();
  const range = parseStatsRange(params.get('range'));
  const today = localToday();
  const stats = useMemo(() => (entries ? computeCookStats(entries, range, today) : null), [entries, range, today]);

  return (
    <div className="h-full overflow-y-auto scrollbar-thin">
      <div className="mx-auto max-w-4xl px-5 py-8">
        <header className="flex flex-wrap items-center gap-3">
          <h1 className="flex-1 text-2xl font-bold">Stats</h1>
          {entries && entries.length > 0 && (
            <RangePicker value={range} onChange={(value) => setParams({ range: value }, { replace: true })} />
          )}
        </header>

        {isLoading ? (
          <div className="mt-6 space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {Array.from({ length: 4 }).map((_, index) => (
                <Skeleton key={index} className="h-24" />
              ))}
            </div>
            <Skeleton className="h-56" />
          </div>
        ) : isError || !stats ? (
          <p className="mt-6 text-sm text-destructive">Could not load your cooking logs.</p>
        ) : entries!.length === 0 ? (
          <Card className="mt-6 grid place-items-center gap-2 px-6 py-12 text-center">
            <ChartColumn className="size-8 text-muted-foreground" />
            <p className="font-medium">No cooks logged yet</p>
            <p className="text-sm text-muted-foreground">
              Log a cook from a{' '}
              <Link to="/recipes" className="underline underline-offset-2">
                recipe
              </Link>{' '}
              or Cook Mode and your stats will show up here.
            </p>
          </Card>
        ) : (
          <StatsBody stats={stats} range={range} today={today} />
        )}
      </div>
    </div>
  );
}

function RangePicker({ value, onChange }: { value: StatsRange; onChange: (value: StatsRange) => void }) {
  return (
    <div role="group" aria-label="Period" className="flex rounded-[var(--radius-control)] border border-border p-0.5">
      {STATS_RANGES.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            'rounded-[calc(var(--radius-control)-2px)] px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors',
            value === option.value
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function StatsBody({ stats, range, today }: { stats: CookStats; range: StatsRange; today: string }) {
  return (
    <div className="mt-6 space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile label="Cooks" value={String(stats.total)} />
        <Tile label="Dishes" value={String(stats.dishCount)} note="different recipes" />
        <Tile label="New" value={String(stats.newDishCount)} note="tried for the first time" />
        <Tile
          label="Avg rating"
          value={stats.avgRating === null ? '—' : `★ ${formatAverage(stats.avgRating)}`}
          note={`${stats.ratedCount} of ${stats.total} rated`}
        />
      </div>

      {/* Keyed by period so the highlighted bar resets with it. */}
      <CookChart key={range} stats={stats} />

      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <Card className="p-4">
          <h2 className="font-semibold">Most cooked</h2>
          {stats.topDishes.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">Nothing cooked in this period.</p>
          ) : (
            <ol className="mt-3 space-y-1">
              {stats.topDishes.map((dish) => {
                const src = imageSrc(dish.imageKey, dish.imageUrl);
                return (
                  <li key={dish.recipeId}>
                    <Link
                      to={`/recipes/${dish.recipeId}`}
                      className="flex items-center gap-3 rounded-[var(--radius-control)] p-1.5 hover:bg-muted"
                    >
                      {src ? (
                        <img
                          src={src}
                          alt=""
                          className="size-10 shrink-0 rounded-[var(--radius-control)] object-cover"
                        />
                      ) : (
                        <span className="grid size-10 shrink-0 place-items-center rounded-[var(--radius-control)] bg-muted text-muted-foreground">
                          <ChefHat className="size-4" />
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{dish.title}</span>
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          {dish.count}×
                          {dish.avgRating !== null && (
                            <span className="text-primary">· ★{formatAverage(dish.avgRating)}</span>
                          )}
                          {dish.trend === 'up' && (
                            <ArrowUp className="size-3 text-primary" aria-label="Rated higher lately" />
                          )}
                          {dish.trend === 'down' && (
                            <ArrowDown className="size-3 text-destructive" aria-label="Rated lower lately" />
                          )}
                          <span>· {formatCookedOn(dish.lastCookedOn, today)}</span>
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          )}
        </Card>

        <Card className="p-4">
          <h2 className="font-semibold">By category</h2>
          {stats.categories.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">Nothing cooked in this period.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {stats.categories.map((category) => (
                <li key={category.categoryId ?? 'none'} className="flex items-center gap-2 text-sm">
                  <span className="w-28 shrink-0 truncate" title={category.name}>
                    {category.name}
                  </span>
                  <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted">
                    <span
                      className="block h-full rounded-full bg-primary/70"
                      style={{ width: `${(category.count / stats.categories[0].count) * 100}%` }}
                    />
                  </span>
                  <span className="w-8 shrink-0 text-right tabular-nums text-muted-foreground">{category.count}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {stats.comeback.length > 0 && (
        <Card className="p-4">
          <h2 className="font-semibold">Due for a comeback</h2>
          <p className="text-xs text-muted-foreground">
            Dishes you have made more than once but not in the last {COMEBACK_DAYS} days.
          </p>
          <ul className="mt-3 space-y-1">
            {stats.comeback.map((dish) => (
              <li key={dish.recipeId}>
                <Link
                  to={`/recipes/${dish.recipeId}`}
                  className="flex flex-wrap items-baseline gap-x-2 rounded-[var(--radius-control)] p-1.5 hover:bg-muted"
                >
                  <span className="text-sm font-medium">{dish.title}</span>
                  <span className="text-xs text-muted-foreground">
                    cooked {dish.count} times · last {formatCookedOn(dish.lastCookedOn, today)} ({dish.daysSince} days
                    ago)
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </Card>
  );
}

const CHART_TITLES = { week: 'Cooks per week', month: 'Cooks per month', year: 'Cooks per year' } as const;

/** Bars for the number of cooks, with the average rating (1–5) drawn over them as a line. */
function CookChart({ stats }: { stats: CookStats }) {
  const { buckets } = stats;
  const [active, setActive] = useState(buckets.length - 1);
  const shown = buckets[Math.min(active, buckets.length - 1)];
  const max = Math.max(1, ...buckets.map((bucket) => bucket.count));
  const labelEvery = Math.ceil(buckets.length / 6);

  const points = buckets.map((bucket, index) =>
    bucket.avgRating === null
      ? null
      : { x: ((index + 0.5) / buckets.length) * 100, y: ((5 - bucket.avgRating) / 4) * 100 },
  );
  // Months without a rating break the line instead of bridging it.
  const segments: { x: number; y: number }[][] = [];
  points.forEach((point, index) => {
    if (!point) return;
    if (index > 0 && points[index - 1]) segments[segments.length - 1].push(point);
    else segments.push([point]);
  });

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 className="flex-1 font-semibold">{CHART_TITLES[stats.grouping]}</h2>
        <span className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <span className="inline-block size-2.5 rounded-sm bg-primary/40" /> Cooks
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block size-2 rounded-full bg-foreground" /> Avg rating (1–5★)
          </span>
        </span>
      </div>

      <div className="mt-3 grid grid-cols-[auto_1fr_auto] gap-x-2">
        <div className="flex h-40 flex-col justify-between text-right text-[10px] tabular-nums text-muted-foreground">
          <span>{max}</span>
          <span>0</span>
        </div>
        <div className="relative h-40 border-b border-border">
          <div className="flex h-full items-end gap-0.5">
            {buckets.map((bucket, index) => (
              <button
                key={bucket.key}
                type="button"
                aria-label={`${bucket.long}: ${cooks(bucket.count)}`}
                aria-pressed={index === active}
                onMouseEnter={() => setActive(index)}
                onFocus={() => setActive(index)}
                onClick={() => setActive(index)}
                className="flex h-full flex-1 items-end rounded-t-sm hover:bg-muted/60"
              >
                <span
                  className={cn('block w-full rounded-t-sm', index === active ? 'bg-primary/70' : 'bg-primary/35')}
                  style={{ height: bucket.count === 0 ? 0 : `max(3px, ${(bucket.count / max) * 100}%)` }}
                />
              </button>
            ))}
          </div>
          <svg
            className="pointer-events-none absolute inset-0 h-full w-full overflow-visible text-foreground"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {segments
              .filter((segment) => segment.length > 1)
              .map((segment, index) => (
                <polyline
                  key={index}
                  points={segment.map((point) => `${point.x},${point.y}`).join(' ')}
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity={0.7}
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
          </svg>
          {points.map(
            (point, index) =>
              point && (
                <span
                  key={buckets[index].key}
                  className="pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground"
                  style={{ left: `${point.x}%`, top: `${point.y}%` }}
                />
              ),
          )}
        </div>
        <div className="flex h-40 flex-col justify-between text-[10px] text-muted-foreground">
          <span>5★</span>
          <span>1★</span>
        </div>
        <div className="col-start-2 mt-1 flex gap-0.5 text-[10px] text-muted-foreground">
          {buckets.map((bucket, index) => (
            <span key={bucket.key} className="flex-1 overflow-visible text-center whitespace-nowrap">
              {(buckets.length - 1 - index) % labelEvery === 0 ? bucket.short : ''}
            </span>
          ))}
        </div>
      </div>

      <p className="mt-2 text-sm" aria-live="polite">
        <span className="font-medium">{shown.long}</span>
        <span className="text-muted-foreground">
          {' '}
          · {cooks(shown.count)}
          {shown.avgRating !== null && ` · avg ★${formatAverage(shown.avgRating)}`}
        </span>
      </p>
    </Card>
  );
}
