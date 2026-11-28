/**
 * Original ↔ metric display (design: docs/improvement/designs/recipe-detail-v2.md §3). Only weight and
 * volume with a fixed ratio convert, keyed by the backend's canonicalUnit; counts, the ambiguous "勺"
 * and volume→weight (needs a density) are left alone.
 */

export type UnitSystem = 'original' | 'metric';

interface MetricBase {
  unit: 'g' | 'ml';
  /** Grams or millilitres in one of the original unit. */
  per: number;
  /** True for a real conversion (shown with "≈"); false for units that already are metric. */
  approximate: boolean;
}

const CONVERTIBLE: Record<string, Omit<MetricBase, 'approximate'>> = {
  cup: { unit: 'ml', per: 240 },
  tbsp: { unit: 'ml', per: 15 },
  tsp: { unit: 'ml', per: 5 },
  'fl oz': { unit: 'ml', per: 29.6 },
  pint: { unit: 'ml', per: 473 },
  quart: { unit: 'ml', per: 946 },
  gallon: { unit: 'ml', per: 3785 },
  oz: { unit: 'g', per: 28.35 },
  lb: { unit: 'g', per: 453.6 },
  斤: { unit: 'g', per: 500 },
  两: { unit: 'g', per: 50 },
};

const METRIC: Record<string, Omit<MetricBase, 'approximate'>> = {
  g: { unit: 'g', per: 1 },
  kg: { unit: 'g', per: 1000 },
  ml: { unit: 'ml', per: 1 },
  l: { unit: 'ml', per: 1000 },
};

export function metricBase(canonicalUnit: string | null | undefined): MetricBase | null {
  if (!canonicalUnit) return null;
  const converted = CONVERTIBLE[canonicalUnit];
  if (converted) return { ...converted, approximate: true };
  const metric = METRIC[canonicalUnit];
  return metric ? { ...metric, approximate: false } : null;
}

/** True when switching to metric would change how this unit is shown. */
export function isConvertible(canonicalUnit: string | null | undefined): boolean {
  return metricBase(canonicalUnit)?.approximate ?? false;
}

/** ≥100 to the nearest 5, 10–100 to a whole number, below 10 to one decimal. */
export function roundMetric(value: number): number {
  if (value >= 100) return Math.round(value / 5) * 5;
  if (value >= 10) return Math.round(value);
  return Math.round(value * 10) / 10;
}

export interface Converted {
  value: number;
  unit: string;
  approximate: boolean;
}

/** The metric equivalent of `amount`, or null when nothing changes (original system or no conversion). */
export function convert(
  amount: number,
  canonicalUnit: string | null | undefined,
  system: UnitSystem,
): Converted | null {
  return convertRange(amount, null, canonicalUnit, system)?.[0] ?? null;
}

/** Converts both ends of a range with one shared unit, so "800–1200 ml" never becomes "800 ml–1.2 l". */
export function convertRange(
  min: number,
  max: number | null,
  canonicalUnit: string | null | undefined,
  system: UnitSystem,
): [Converted, Converted | null] | null {
  if (system !== 'metric') return null;
  const base = metricBase(canonicalUnit);
  if (!base) return null;

  const toBase = (value: number) => (base.approximate ? roundMetric(value * base.per) : value * base.per);
  const low = toBase(min);
  const high = max === null ? null : toBase(max);
  const large = low >= 1000;
  const unit = large ? (base.unit === 'g' ? 'kg' : 'l') : base.unit;
  const scale = (value: number) => (large ? value / 1000 : value);
  const wrap = (value: number): Converted => ({ value: scale(value), unit, approximate: base.approximate });
  return [wrap(low), high === null ? null : wrap(high)];
}

/** Plain decimal with at most two places: converted amounts read better as "7.5" than "7½". */
export function formatDecimal(value: number): string {
  return String(Math.round(value * 100) / 100);
}
