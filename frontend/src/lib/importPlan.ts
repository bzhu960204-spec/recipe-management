import type { ImportCommitItem, ImportCommitResult, ImportPreviewItem, Ingredient, RecipeUpsert, Step } from './types';

/** What happens to one previewed recipe on save. `replace` carries the recipe it overwrites. */
export type ImportChoice = { kind: 'create' } | { kind: 'skip' } | { kind: 'replace'; targetId: number };

/** A likely duplicate is skipped unless the user says otherwise; everything else is created. */
export function defaultChoice(item: ImportPreviewItem): ImportChoice {
  return item.duplicates.length > 0 ? { kind: 'skip' } : { kind: 'create' };
}

/** What ticking a recipe means: a likely duplicate replaces its best match rather than being copied. */
export function enabledChoice(item: ImportPreviewItem): ImportChoice {
  const target = item.duplicates[0];
  return target ? { kind: 'replace', targetId: target.recipeId } : { kind: 'create' };
}

export function toCommitItems(items: ImportPreviewItem[], choices: Map<number, ImportChoice>): ImportCommitItem[] {
  return items.map((item) => {
    const choice = choices.get(item.index) ?? defaultChoice(item);
    if (choice.kind === 'skip') return { action: 'SKIP' };
    if (choice.kind === 'replace') return { recipe: item.recipe, action: 'REPLACE', targetId: choice.targetId };
    return { recipe: item.recipe, action: 'CREATE' };
  });
}

export function commitSummary(result: ImportCommitResult): string {
  const parts = [`Imported ${result.created.length}`];
  if (result.replaced.length > 0) parts.push(`replaced ${result.replaced.length}`);
  if (result.skipped > 0) parts.push(`skipped ${result.skipped}`);
  return parts.join(', ');
}

/**
 * Shapes an unsaved recipe like a saved one so the detail page's components can render it read-only.
 * Ids are positional; step links resolve by ref, then by name, the same way the server will.
 */
export function toPreviewRecipe(recipe: RecipeUpsert): { ingredients: Ingredient[]; steps: Step[] } {
  const ingredients: Ingredient[] = (recipe.ingredients ?? []).map((input, index) => ({
    id: index + 1,
    sortOrder: index,
    section: input.section ?? null,
    refKey: input.ref ?? null,
    quantityMin: input.quantity ?? null,
    quantityMax: input.quantityMax ?? null,
    unit: input.unit ?? null,
    canonicalUnit: null,
    name: input.name,
    note: input.note ?? null,
    rawText: input.rawText ?? null,
    scalable: input.scalable ?? input.quantity != null,
    optional: Boolean(input.optional),
  }));

  const byRef = new Map(ingredients.filter((row) => row.refKey).map((row) => [row.refKey!.trim(), row.id]));
  const byName = new Map(ingredients.map((row) => [row.name.trim().toLowerCase(), row.id]));

  const steps: Step[] = (recipe.steps ?? []).map((input, index) => ({
    id: index + 1,
    sortOrder: index,
    section: input.section ?? null,
    title: input.title ?? null,
    instruction: input.instruction,
    durationSeconds: input.durationSeconds ?? null,
    temperatureC: input.temperatureC ?? null,
    videoSeconds: input.videoSeconds ?? null,
    imageUrl: input.imageUrl ?? null,
    usedIngredientIds: [
      ...new Set(
        (input.uses ?? [])
          .map((reference) => byRef.get(reference.trim()) ?? byName.get(reference.trim().toLowerCase()))
          .filter((id): id is number => id !== undefined),
      ),
    ],
  }));

  return { ingredients, steps };
}
