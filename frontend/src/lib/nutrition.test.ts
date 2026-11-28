import { describe, expect, it } from 'vitest';
import { hasNutrition, nutritionLabel, nutritionParts } from './nutrition';

describe('nutrition display', () => {
  it('lists the values in a fixed order and leaves missing ones out', () => {
    expect(nutritionParts({ sodiumMg: 900, kcal: 520.04, proteinG: 32, carbsG: null, fatG: 18.25 })).toEqual([
      '520 kcal',
      'Protein 32 g',
      'Fat 18.3 g',
      'Sodium 900 mg',
    ]);
    expect(nutritionParts(null)).toEqual([]);
  });

  it('treats an object without any value as no nutrition', () => {
    expect(hasNutrition({ kcal: null, source: 'MANUAL' })).toBe(false);
    expect(hasNutrition({ fiberG: 0 })).toBe(true);
  });

  it('always says estimate, and says whole recipe when there are no servings', () => {
    expect(nutritionLabel('IMPORTED', true)).toBe('Per serving · estimated');
    expect(nutritionLabel('ESTIMATED', true)).toBe('Per serving · estimated by AI');
    expect(nutritionLabel('MANUAL', false)).toBe('Whole recipe · estimate, edited');
  });
});
