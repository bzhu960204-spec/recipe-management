import type { BasicsPayload, ImportMode, IngredientPayload } from '@/lib/sectionImport';
import { NUTRIENTS, type NutrientKey } from '@/lib/nutrition';
import type { Difficulty, Nutrition, NutritionSource, RecipeUpsert, SourceType } from '@/lib/types';
import { formatVideoTime, parseVideoTime } from '@/lib/youtube';

/** The editor's nutrition inputs as typed; `source` turns MANUAL as soon as a value is edited. */
export type NutritionDraft = Record<NutrientKey, string> & { source: NutritionSource | null };

export interface IngredientDraft {
  uid: string;
  ref: string | null;
  rawText: string | null;
  section: string;
  quantity: string;
  quantityMax: string;
  unit: string;
  name: string;
  note: string;
  scalable: boolean;
  optional: boolean;
}

export interface StepDraft {
  uid: string;
  section: string;
  title: string;
  instruction: string;
  durationMinutes: string;
  temperatureC: string;
  /** "m:ss" (or "h:mm:ss") where the step starts in the source video. */
  videoTime: string;
  /** Ingredient uids, not refs: a row keeps its link even while its name is being retyped. */
  uses: string[];
}

export interface Draft {
  title: string;
  description: string;
  sourceName: string;
  sourceUrl: string;
  sourceType: SourceType | '';
  imageUrl: string;
  imageKey: string | null;
  servingsAmount: string;
  servingUnit: string;
  prepMinutes: string;
  cookMinutes: string;
  totalMinutes: string;
  difficulty: Difficulty | '';
  favorite: boolean;
  notes: string;
  tips: string;
  category: string;
  nutrition: NutritionDraft;
  ingredients: IngredientDraft[];
  steps: StepDraft[];
  importPayload: string | null;
}

let uidCounter = 0;
export function nextUid(): string {
  uidCounter += 1;
  return `row-${uidCounter}`;
}

export function text(value: string | null | undefined): string {
  return value ?? '';
}

export function numberText(value: number | null | undefined): string {
  return value == null ? '' : String(value);
}

export function videoTimeText(seconds: number | null | undefined): string {
  return seconds == null ? '' : formatVideoTime(seconds);
}

export function numberOrNull(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export function blankToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

export function newIngredient(): IngredientDraft {
  return {
    uid: nextUid(),
    ref: null,
    rawText: null,
    section: '',
    quantity: '',
    quantityMax: '',
    unit: '',
    name: '',
    note: '',
    scalable: true,
    optional: false,
  };
}

export function newStep(): StepDraft {
  return {
    uid: nextUid(),
    section: '',
    title: '',
    instruction: '',
    durationMinutes: '',
    temperatureC: '',
    videoTime: '',
    uses: [],
  };
}

export function toNutritionDraft(value: Nutrition | null | undefined): NutritionDraft {
  const draft = { source: value?.source ?? null } as NutritionDraft;
  for (const { key } of NUTRIENTS) draft[key] = numberText(value?.[key]);
  return draft;
}

/** Null when every input is blank, which clears the recipe's nutrition. */
export function fromNutritionDraft(draft: NutritionDraft): Nutrition | null {
  const nutrition: Nutrition = { source: draft.source };
  let any = false;
  for (const { key } of NUTRIENTS) {
    const value = numberOrNull(draft[key]);
    nutrition[key] = value != null && value >= 0 ? value : null;
    any ||= nutrition[key] != null;
  }
  return any ? nutrition : null;
}

/** Typing a value makes the whole set the cook's own (MANUAL). */
export function nutritionFieldPatch(draft: Draft, key: NutrientKey, value: string): Partial<Draft> {
  return { nutrition: { ...draft.nutrition, [key]: value, source: 'MANUAL' } };
}

export function toDraft(value: RecipeUpsert): Draft {
  const ingredients: IngredientDraft[] = (value.ingredients ?? []).map((ingredient) => ({
    uid: nextUid(),
    ref: ingredient.ref ?? null,
    rawText: ingredient.rawText ?? null,
    section: text(ingredient.section),
    quantity: numberText(ingredient.quantity),
    quantityMax: numberText(ingredient.quantityMax),
    unit: text(ingredient.unit),
    name: ingredient.name,
    note: text(ingredient.note),
    scalable: ingredient.scalable ?? ingredient.quantity != null,
    optional: ingredient.optional ?? false,
  }));

  // Steps arrive referencing ingredients by ref or by name; resolve both to the draft uid.
  const uidByKey = new Map<string, string>();
  ingredients.forEach((ingredient) => {
    if (ingredient.ref) uidByKey.set(ingredient.ref.toLowerCase(), ingredient.uid);
    if (ingredient.name) uidByKey.set(ingredient.name.toLowerCase(), ingredient.uid);
  });

  return {
    title: value.title ?? '',
    description: text(value.description),
    sourceName: text(value.source?.name),
    sourceUrl: text(value.source?.url),
    sourceType: value.source?.type ?? '',
    imageUrl: text(value.imageUrl),
    imageKey: value.imageKey ?? null,
    servingsAmount: numberText(value.servings?.amount),
    servingUnit: text(value.servings?.unit),
    prepMinutes: numberText(value.times?.prepMinutes),
    cookMinutes: numberText(value.times?.cookMinutes),
    totalMinutes: numberText(value.times?.totalMinutes),
    difficulty: value.difficulty ?? '',
    favorite: value.favorite ?? false,
    notes: text(value.notes),
    tips: text(value.tips),
    category: text(value.category),
    nutrition: toNutritionDraft(value.nutrition),
    ingredients,
    steps: (value.steps ?? []).map((step) => ({
      uid: nextUid(),
      section: text(step.section),
      title: text(step.title),
      instruction: step.instruction,
      durationMinutes: step.durationSeconds == null ? '' : String(Math.round(step.durationSeconds / 60)),
      temperatureC: numberText(step.temperatureC),
      videoTime: videoTimeText(step.videoSeconds),
      uses: (step.uses ?? [])
        .map((reference) => uidByKey.get(reference.toLowerCase()))
        .filter((uid): uid is string => uid !== undefined),
    })),
    importPayload: value.importPayload ?? null,
  };
}

export function toUpsert(draft: Draft): RecipeUpsert {
  const ingredients = draft.ingredients.filter((ingredient) => ingredient.name.trim() !== '');
  const refByUid = new Map<string, string>();
  ingredients.forEach((ingredient) => {
    refByUid.set(ingredient.uid, ingredient.ref?.trim() || ingredient.name.trim());
  });

  return {
    title: draft.title.trim(),
    description: blankToNull(draft.description),
    source: {
      name: blankToNull(draft.sourceName),
      url: blankToNull(draft.sourceUrl),
      type: draft.sourceType === '' ? null : draft.sourceType,
    },
    imageUrl: blankToNull(draft.imageUrl),
    imageKey: draft.imageKey,
    servings: { amount: numberOrNull(draft.servingsAmount), unit: blankToNull(draft.servingUnit) },
    times: {
      prepMinutes: numberOrNull(draft.prepMinutes),
      cookMinutes: numberOrNull(draft.cookMinutes),
      totalMinutes: numberOrNull(draft.totalMinutes),
    },
    difficulty: draft.difficulty === '' ? null : draft.difficulty,
    favorite: draft.favorite,
    notes: blankToNull(draft.notes),
    tips: blankToNull(draft.tips),
    category: blankToNull(draft.category),
    nutrition: fromNutritionDraft(draft.nutrition),
    ingredients: ingredients.map((ingredient) => ({
      ref: ingredient.ref,
      rawText: ingredient.rawText,
      section: blankToNull(ingredient.section),
      quantity: numberOrNull(ingredient.quantity),
      quantityMax: numberOrNull(ingredient.quantityMax),
      unit: blankToNull(ingredient.unit),
      name: ingredient.name.trim(),
      note: blankToNull(ingredient.note),
      scalable: ingredient.scalable,
      optional: ingredient.optional,
    })),
    steps: draft.steps
      .filter((step) => step.instruction.trim() !== '')
      .map((step) => {
        const minutes = numberOrNull(step.durationMinutes);
        return {
          section: blankToNull(step.section),
          title: blankToNull(step.title),
          instruction: step.instruction.trim(),
          durationSeconds: minutes == null ? null : Math.round(minutes * 60),
          temperatureC: numberOrNull(step.temperatureC),
          videoSeconds: parseVideoTime(step.videoTime),
          uses: step.uses.map((uid) => refByUid.get(uid)).filter((ref): ref is string => ref !== undefined),
        };
      }),
    importPayload: draft.importPayload,
  };
}

/** Turns Basics JSON into draft field patches. Import only touches keys present in the JSON;
 *  Update clears any key the JSON omits. */
export function basicsPatch(payload: BasicsPayload, mode: ImportMode): Partial<Draft> {
  const patch: Partial<Draft> = {};
  const has = (key: keyof BasicsPayload) => key in payload;
  if (mode === 'update' || has('title')) patch.title = payload.title ?? '';
  if (mode === 'update' || has('description')) patch.description = text(payload.description);
  if (mode === 'update' || has('imageUrl')) patch.imageUrl = text(payload.imageUrl);
  if (mode === 'update' || has('difficulty')) patch.difficulty = payload.difficulty ?? '';
  if (mode === 'update' || has('favorite')) patch.favorite = payload.favorite ?? false;
  if (mode === 'update' || has('source')) {
    patch.sourceName = text(payload.source?.name);
    patch.sourceUrl = text(payload.source?.url);
    patch.sourceType = payload.source?.type ?? '';
  }
  if (mode === 'update' || has('servings')) {
    patch.servingsAmount = numberText(payload.servings?.amount);
    patch.servingUnit = text(payload.servings?.unit);
  }
  if (mode === 'update' || has('times')) {
    patch.prepMinutes = numberText(payload.times?.prepMinutes);
    patch.cookMinutes = numberText(payload.times?.cookMinutes);
    patch.totalMinutes = numberText(payload.times?.totalMinutes);
  }
  if (mode === 'update' || has('category')) patch.category = payload.category ?? '';
  return patch;
}

export function toIngredientDraft(payload: IngredientPayload): IngredientDraft {
  return {
    uid: nextUid(),
    ref: payload.ref ?? null,
    rawText: payload.rawText ?? null,
    section: text(payload.section),
    quantity: numberText(payload.quantity),
    quantityMax: numberText(payload.quantityMax),
    unit: text(payload.unit),
    name: payload.name,
    note: text(payload.note),
    scalable: payload.scalable ?? payload.quantity != null,
    optional: payload.optional ?? false,
  };
}

/** ref (or name, lower-cased) that links a step's `uses` entry to an ingredient row. */
export function ingredientKey(row: { ref: string | null; name: string }): string {
  return (row.ref?.trim() || row.name.trim()).toLowerCase();
}

export function move<T>(items: T[], from: number, to: number): T[] {
  if (to < 0 || to >= items.length) return items;
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

export function insertAfter<T>(items: T[], index: number, item: T): T[] {
  const next = [...items];
  next.splice(index + 1, 0, item);
  return next;
}

export interface IngredientGroup {
  key: string;
  rows: IngredientDraft[];
}

/** Groups rows by their section value; group order follows first appearance. */
export function groupIngredients(ingredients: IngredientDraft[]): IngredientGroup[] {
  const order: string[] = [];
  const byKey = new Map<string, IngredientDraft[]>();
  for (const row of ingredients) {
    const existing = byKey.get(row.section);
    if (existing) {
      existing.push(row);
    } else {
      byKey.set(row.section, [row]);
      order.push(row.section);
    }
  }
  return order.map((key) => ({ key, rows: byKey.get(key)! }));
}

/**
 * Drag-and-drop resolution: relocate the dragged row (activeId) to wherever it was
 * dropped (overId is either another row's uid or a "group:<key>" container id).
 * The row inherits the destination section; emptied groups are dropped so they vanish.
 */
export function moveRowBetweenGroups(groups: IngredientGroup[], activeId: string, overId: string): IngredientGroup[] {
  const next = groups.map((group) => ({ ...group, rows: [...group.rows] }));

  let fromGroup: IngredientGroup | undefined;
  let fromIndex = -1;
  for (const group of next) {
    const idx = group.rows.findIndex((row) => row.uid === activeId);
    if (idx !== -1) {
      fromGroup = group;
      fromIndex = idx;
      break;
    }
  }
  if (!fromGroup) return groups;

  let toGroup: IngredientGroup | undefined;
  let toIndex = -1;
  if (overId.startsWith('group:')) {
    const key = overId.slice('group:'.length);
    toGroup = next.find((group) => group.key === key);
    if (toGroup) toIndex = toGroup.rows.length;
  } else {
    for (const group of next) {
      const idx = group.rows.findIndex((row) => row.uid === overId);
      if (idx !== -1) {
        toGroup = group;
        toIndex = idx;
        break;
      }
    }
  }
  if (!toGroup || toIndex === -1) return groups;

  const [moved] = fromGroup.rows.splice(fromIndex, 1);
  if (fromGroup === toGroup && fromIndex < toIndex) toIndex -= 1;
  toGroup.rows.splice(toIndex, 0, { ...moved, section: toGroup.key });
  return next.filter((group) => group.rows.length > 0);
}
