import type { Nutrition, NutritionSource } from './types';

export type NutrientKey = 'kcal' | 'proteinG' | 'fatG' | 'carbsG' | 'fiberG' | 'sodiumMg';

/** Display order, labels and units; also the editor's input order. */
export const NUTRIENTS: Array<{ key: NutrientKey; label: string; unit: string }> = [
  { key: 'kcal', label: 'Energy', unit: 'kcal' },
  { key: 'proteinG', label: 'Protein', unit: 'g' },
  { key: 'fatG', label: 'Fat', unit: 'g' },
  { key: 'carbsG', label: 'Carbs', unit: 'g' },
  { key: 'fiberG', label: 'Fibre', unit: 'g' },
  { key: 'sodiumMg', label: 'Sodium', unit: 'mg' },
];

export function hasNutrition(nutrition: Nutrition | null | undefined): nutrition is Nutrition {
  return nutrition != null && NUTRIENTS.some(({ key }) => nutrition[key] != null);
}

function round(value: number): string {
  return String(Math.round(value * 10) / 10);
}

/** "520 kcal", "Protein 32 g", … in a fixed order; missing values are left out. */
export function nutritionParts(nutrition: Nutrition | null | undefined): string[] {
  if (!nutrition) return [];
  return NUTRIENTS.filter(({ key }) => nutrition[key] != null).map(({ key, label, unit }) => {
    const value = round(nutrition[key]!);
    return key === 'kcal' ? `${value} ${unit}` : `${label} ${value} ${unit}`;
  });
}

const SOURCE_NOTE: Record<NutritionSource, string> = {
  IMPORTED: 'estimated',
  ESTIMATED: 'estimated by AI',
  MANUAL: 'estimate, edited',
};

/**
 * "Per serving · estimated by AI". Every number is an estimate (decision N4). Without base servings the
 * values describe the whole recipe, which the label says instead.
 */
export function nutritionLabel(source: NutritionSource | null | undefined, perServing: boolean): string {
  return `${perServing ? 'Per serving' : 'Whole recipe'} · ${source ? SOURCE_NOTE[source] : 'estimated'}`;
}
