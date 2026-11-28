import { describe, expect, it } from 'vitest';
import { pathCandidates, tabForPath } from './fieldPath';
import { commitSummary, toCommitItems, toPreviewRecipe } from './importPlan';
import type { ImportPreviewItem } from './types';

function item(index: number, duplicateId?: number): ImportPreviewItem {
  return {
    index,
    recipe: { title: `Recipe ${index}` },
    warnings: [],
    duplicates: duplicateId ? [{ recipeId: duplicateId, title: 'Old', matchedBy: 'SOURCE' }] : [],
  };
}

describe('field paths', () => {
  it('map to the tab that edits them', () => {
    expect(tabForPath('ingredients[2].quantity')).toBe('ingredients');
    expect(tabForPath('steps')).toBe('steps');
    expect(tabForPath('times.prepMinutes')).toBe('basics');
    expect(tabForPath('tips')).toBe('notes');
  });

  it('fall back from the field to its row to its list', () => {
    expect(pathCandidates('steps[1].videoSeconds')).toEqual(['steps[1].videoSeconds', 'steps[1]', 'steps']);
    expect(pathCandidates('title')).toEqual(['title']);
  });
});

describe('import plan', () => {
  it('skips likely duplicates by default and honours explicit choices', () => {
    const items = [item(0), item(1, 12), item(2, 13)];
    const commit = toCommitItems(items, new Map([[2, { kind: 'replace', targetId: 13 }]]));

    expect(commit.map((entry) => entry.action)).toEqual(['CREATE', 'SKIP', 'REPLACE']);
    expect(commit[1].recipe).toBeUndefined();
    expect(commit[2].targetId).toBe(13);
  });

  it('summarises only what happened', () => {
    expect(commitSummary({ created: [{ id: 1, title: 'a' }], replaced: [], skipped: 0 })).toBe('Imported 1');
    expect(commitSummary({ created: [], replaced: [{ id: 2, title: 'b' }], skipped: 1 })).toBe(
      'Imported 0, replaced 1, skipped 1',
    );
  });

  it('links preview steps to ingredients by ref or name', () => {
    const { ingredients, steps } = toPreviewRecipe({
      title: 'Fish',
      ingredients: [
        { ref: 'fish', name: 'Cod', quantity: 300, unit: 'g' },
        { name: 'Flour', quantity: null },
      ],
      steps: [{ instruction: 'Coat', uses: ['flour', 'fish', 'missing'] }],
    });

    expect(ingredients.map((row) => row.scalable)).toEqual([true, false]);
    expect(steps[0].usedIngredientIds).toEqual([2, 1]);
  });
});
