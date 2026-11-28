import { describe, expect, it } from 'vitest';
import type { RecipeUpsert } from './types';
import {
  groupIngredients,
  moveRowBetweenGroups,
  newIngredient,
  nutritionFieldPatch,
  toDraft,
  toUpsert,
  type IngredientDraft,
} from './recipeDraft';

function row(name: string, section = ''): IngredientDraft {
  return { ...newIngredient(), name, section };
}

describe('toDraft / toUpsert', () => {
  it('round-trips a fully specified recipe', () => {
    const recipe: RecipeUpsert = {
      title: 'Shoyu Chicken',
      description: 'Sticky and sweet.',
      source: { name: 'Kenji', url: 'https://example.com', type: 'WEB' },
      imageUrl: null,
      imageKey: 'img-1',
      servings: { amount: 2, unit: 'servings' },
      times: { prepMinutes: 10, cookMinutes: 20, totalMinutes: null },
      difficulty: 'EASY',
      favorite: true,
      notes: null,
      tips: 'Rest the chicken before slicing.',
      category: 'chicken',
      nutrition: { kcal: 520, proteinG: 32, fatG: 18, carbsG: 55, fiberG: null, sodiumMg: 900, source: 'ESTIMATED' },
      ingredients: [
        {
          ref: 'flour',
          rawText: '1/2 cup flour',
          section: 'Coating',
          quantity: 0.5,
          quantityMax: null,
          unit: 'cup',
          name: 'flour',
          note: null,
          scalable: true,
          optional: false,
        },
        {
          ref: null,
          rawText: null,
          section: null,
          quantity: null,
          quantityMax: null,
          unit: null,
          name: 'salt',
          note: 'to taste',
          scalable: false,
          optional: true,
        },
      ],
      steps: [
        {
          section: null,
          title: 'Coat',
          instruction: 'Dredge in flour and salt.',
          durationSeconds: 120,
          temperatureC: 180,
          videoSeconds: 3723,
          uses: ['flour', 'salt'],
        },
      ],
      importPayload: null,
    };

    expect(toUpsert(toDraft(recipe))).toEqual(recipe);
  });

  it('drops blank rows and links that point at them', () => {
    const draft = toDraft({ title: '  Soup  ' });
    const blank = newIngredient();
    draft.ingredients = [blank];
    draft.steps = [
      {
        uid: 'a',
        section: '',
        title: '',
        instruction: '  Boil.  ',
        durationMinutes: '1.5',
        temperatureC: '',
        videoTime: '2:15',
        uses: [blank.uid],
      },
      {
        uid: 'b',
        section: '',
        title: '',
        instruction: '   ',
        durationMinutes: '',
        temperatureC: '',
        videoTime: '',
        uses: [],
      },
    ];

    const upsert = toUpsert(draft);

    expect(upsert.title).toBe('Soup');
    expect(upsert.ingredients).toEqual([]);
    expect(upsert.steps).toEqual([
      {
        section: null,
        title: null,
        instruction: 'Boil.',
        durationSeconds: 90,
        temperatureC: null,
        videoSeconds: 135,
        uses: [],
      },
    ]);
  });
});

describe('groupIngredients', () => {
  it('groups by section in order of first appearance', () => {
    const a = row('a', 'Sauce');
    const b = row('b');
    const c = row('c', 'Sauce');

    expect(groupIngredients([a, b, c])).toEqual([
      { key: 'Sauce', rows: [a, c] },
      { key: '', rows: [b] },
    ]);
  });
});

describe('moveRowBetweenGroups', () => {
  it('moves a row onto another row and adopts its section, dropping the emptied group', () => {
    const a = row('a', 'Sauce');
    const b = row('b', 'Main');
    const c = row('c', 'Main');

    const result = moveRowBetweenGroups(groupIngredients([a, b, c]), a.uid, c.uid);

    expect(result.map((group) => group.key)).toEqual(['Main']);
    expect(result[0].rows.map((entry) => [entry.name, entry.section])).toEqual([
      ['b', 'Main'],
      ['a', 'Main'],
      ['c', 'Main'],
    ]);
  });

  it('appends to the end of a group when dropped on its container', () => {
    const a = row('a', 'Sauce');
    const b = row('b', 'Main');
    const c = row('c', 'Sauce');

    const result = moveRowBetweenGroups(groupIngredients([a, b, c]), a.uid, 'group:Main');

    expect(result.map((group) => [group.key, group.rows.map((entry) => entry.name)])).toEqual([
      ['Sauce', ['c']],
      ['Main', ['b', 'a']],
    ]);
  });

  it('returns the original groups when the target is unknown', () => {
    const groups = groupIngredients([row('a')]);
    expect(moveRowBetweenGroups(groups, groups[0].rows[0].uid, 'missing')).toBe(groups);
  });
});

describe('nutrition in the editor', () => {
  const base: RecipeUpsert = {
    title: 'Fish',
    nutrition: { kcal: 520, proteinG: 32.5, fatG: null, source: 'IMPORTED' },
  };

  it('keeps the source of untouched numbers and turns blank inputs into null', () => {
    const draft = toDraft(base);
    expect(draft.nutrition.kcal).toBe('520');
    expect(draft.nutrition.fatG).toBe('');

    expect(toUpsert(draft).nutrition).toEqual({
      kcal: 520,
      proteinG: 32.5,
      fatG: null,
      carbsG: null,
      fiberG: null,
      sodiumMg: null,
      source: 'IMPORTED',
    });
  });

  it("marks edited numbers as the cook's own and drops negative or unreadable ones", () => {
    let draft = toDraft(base);
    draft = { ...draft, ...nutritionFieldPatch(draft, 'kcal', '480') };
    draft = { ...draft, ...nutritionFieldPatch(draft, 'fatG', '-2') };

    const nutrition = toUpsert(draft).nutrition;
    expect(nutrition?.source).toBe('MANUAL');
    expect(nutrition?.kcal).toBe(480);
    expect(nutrition?.fatG).toBeNull();
  });

  it('clears the nutrition when every input is blank', () => {
    let draft = toDraft(base);
    draft = { ...draft, ...nutritionFieldPatch(draft, 'kcal', '') };
    draft = { ...draft, ...nutritionFieldPatch(draft, 'proteinG', ' ') };

    expect(toUpsert(draft).nutrition).toBeNull();
    expect(toDraft({ title: 'None' }).nutrition.source).toBeNull();
  });
});
