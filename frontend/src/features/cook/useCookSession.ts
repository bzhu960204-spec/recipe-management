import { useCallback, useMemo } from 'react';
import { create } from 'zustand';
import {
  createSession,
  isExpired,
  parseSession,
  reconcile,
  type CookSession,
  type RecipeShape,
} from '@/lib/cookSession';

const keyOf = (recipeId: number) => `kl.cook.${recipeId}`;

/**
 * localStorage is the single source of truth; this store only holds a per-recipe revision so React
 * re-reads after a write here or in another tab (last write wins, design §4.2).
 */
const useRevisions = create<{ revisions: Record<number, number>; bump: (recipeId: number) => void }>((set) => ({
  revisions: {},
  bump: (recipeId) =>
    set((state) => ({ revisions: { ...state.revisions, [recipeId]: (state.revisions[recipeId] ?? 0) + 1 } })),
}));

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    const match = event.key?.match(/^kl\.cook\.(\d+)$/);
    if (match) useRevisions.getState().bump(Number(match[1]));
  });
}

export function loadSession(recipeId: number, recipe: RecipeShape, now = Date.now()): CookSession | null {
  const session = parseSession(localStorage.getItem(keyOf(recipeId)), recipeId);
  if (!session || isExpired(session, now)) return null;
  return reconcile(session, recipe);
}

function writeSession(recipeId: number, session: CookSession | null) {
  if (session) localStorage.setItem(keyOf(recipeId), JSON.stringify(session));
  else localStorage.removeItem(keyOf(recipeId));
  useRevisions.getState().bump(recipeId);
}

/** Removes a recipe's session, e.g. when the recipe itself is deleted. */
export function clearCookSession(recipeId: number) {
  writeSession(recipeId, null);
}

type Recipe = RecipeShape & { id: number };

/** Shared by the detail page and Cook Mode so ticks, servings and progress follow the cook around. */
export function useCookSession(recipe: Recipe | undefined) {
  const recipeId = recipe?.id;
  const revision = useRevisions((state) => (recipeId === undefined ? 0 : (state.revisions[recipeId] ?? 0)));

  const session = useMemo(
    () => (recipe ? loadSession(recipe.id, recipe) : null),
    // `revision` is the re-read trigger for writes made here or in another tab.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [recipe, revision],
  );

  const update = useCallback(
    (change: (session: CookSession, now: number) => CookSession) => {
      if (!recipe) return;
      const now = Date.now();
      const current = loadSession(recipe.id, recipe, now) ?? createSession(recipe.id, now);
      writeSession(recipe.id, change(current, now));
    },
    [recipe],
  );

  const clear = useCallback(() => {
    if (recipe) writeSession(recipe.id, null);
  }, [recipe]);

  return { session, update, clear };
}
