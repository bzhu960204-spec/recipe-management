import { describe, expect, it } from 'vitest';
import { formatAmount, formatServings, servingsForAmount } from './quantity';
import { convert, roundMetric } from './units';
import { formatVideoTime, parseVideoTime } from './youtube';

const amount = (
  quantityMin: number,
  canonicalUnit: string,
  unit = canonicalUnit,
  quantityMax: number | null = null,
) => ({
  quantityMin,
  quantityMax,
  unit,
  canonicalUnit,
  scalable: true,
});

describe('convert', () => {
  it('converts US and Chinese weights and volumes to grams and millilitres', () => {
    expect(convert(1, 'cup', 'metric')).toEqual({ value: 240, unit: 'ml', approximate: true });
    expect(convert(2, 'tbsp', 'metric')).toEqual({ value: 30, unit: 'ml', approximate: true });
    expect(convert(1, 'tsp', 'metric')).toEqual({ value: 5, unit: 'ml', approximate: true });
    expect(convert(8, 'oz', 'metric')).toEqual({ value: 225, unit: 'g', approximate: true });
    expect(convert(1, '两', 'metric')).toEqual({ value: 50, unit: 'g', approximate: true });
  });

  it('switches to kg and l from 1000 up', () => {
    expect(convert(3, 'lb', 'metric')).toEqual({ value: 1.36, unit: 'kg', approximate: true });
    expect(convert(1500, 'g', 'metric')).toEqual({ value: 1.5, unit: 'kg', approximate: false });
    expect(convert(0.5, 'l', 'metric')).toEqual({ value: 500, unit: 'ml', approximate: false });
  });

  it('leaves counts, the ambiguous 勺 and the original system alone', () => {
    expect(convert(2, 'clove', 'metric')).toBeNull();
    expect(convert(1, '勺', 'metric')).toBeNull();
    expect(convert(1, '个', 'metric')).toBeNull();
    expect(convert(1, 'cup', 'original')).toBeNull();
  });
});

describe('roundMetric', () => {
  it('rounds to 5 from 100, to whole numbers from 10, else to one decimal', () => {
    expect(roundMetric(453.6)).toBe(455);
    expect(roundMetric(28.35)).toBe(28);
    expect(roundMetric(7.39)).toBe(7.4);
  });
});

describe('formatAmount in metric', () => {
  it('marks conversions with ≈ and keeps a range in one unit', () => {
    expect(formatAmount(amount(1.5, 'cup', 'cups'), 1, 'metric')).toBe('≈360 ml');
    expect(formatAmount(amount(0.5, 'tsp'), 1, 'metric')).toBe('≈2.5 ml');
    expect(formatAmount(amount(3, 'cup', 'cups', 5), 1, 'metric')).toBe('≈720–1200 ml');
  });

  it('shows metric sources exactly and counts unchanged', () => {
    expect(formatAmount(amount(750, 'g'), 2, 'metric')).toBe('1½ kg');
    expect(formatAmount(amount(2, 'clove', 'cloves'), 1, 'metric')).toBe('2 cloves');
  });
});

describe('scaling from the amount on hand', () => {
  it('derives servings from what the cook has, with one decimal shown', () => {
    const servings = servingsForAmount(4, 750, 300);
    expect(servings).toBeCloseTo(1.6);
    expect(formatAmount(amount(750, 'g'), servings / 4)).toBe('300 g');
    expect(formatServings(servingsForAmount(4, 750, 310))).toBe('1.7');
    expect(formatServings(4)).toBe('4');
  });
});

describe('video times', () => {
  it('parses m:ss, h:mm:ss and plain seconds', () => {
    expect(parseVideoTime('2:15')).toBe(135);
    expect(parseVideoTime('1:02:03')).toBe(3723);
    expect(parseVideoTime(' 90 ')).toBe(90);
  });

  it('rejects blanks and malformed times', () => {
    expect(parseVideoTime('')).toBeNull();
    expect(parseVideoTime('2:75')).toBeNull();
    expect(parseVideoTime('soon')).toBeNull();
  });

  it('formats seconds back', () => {
    expect(formatVideoTime(135)).toBe('2:15');
    expect(formatVideoTime(3723)).toBe('1:02:03');
  });
});
