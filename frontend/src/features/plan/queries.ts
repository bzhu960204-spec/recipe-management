import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { addDays, moveEntry } from '@/lib/mealPlan';
import type { MealPlanEntry, MealSlot } from '@/lib/types';

const ALL = ['plan'] as const;
const weekKey = (monday: string) => ['plan', monday] as const;

export function usePlanWeek(monday: string) {
  return useQuery({
    queryKey: weekKey(monday),
    queryFn: () => api.get<MealPlanEntry[]>(`/api/plan?from=${monday}&to=${addDays(monday, 6)}`),
  });
}

export interface NewPlanEntry {
  planDate: string;
  slot: MealSlot;
  recipeId?: number;
  title?: string;
  servings?: number | null;
}

export function useAddPlanEntry() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (entry: NewPlanEntry) => api.post<MealPlanEntry>('/api/plan', entry),
    onSuccess: () => void client.invalidateQueries({ queryKey: ALL }),
  });
}

export interface PlanEntryChanges {
  planDate?: string;
  slot?: MealSlot;
  sortOrder?: number;
  servings?: number;
  title?: string;
  cookLogId?: number;
}

/**
 * Optimistic within the week on screen, so a drag lands at once; reverts on failure. `monday` is the
 * week being shown, the only cache entry that can hold the dish.
 */
export function useUpdatePlanEntry(monday: string) {
  const client = useQueryClient();
  const key = weekKey(monday);
  return useMutation({
    mutationFn: ({ id, changes }: { id: number; changes: PlanEntryChanges }) =>
      api.patch<MealPlanEntry>(`/api/plan/${id}`, changes),
    onMutate: async ({ id, changes }) => {
      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<MealPlanEntry[]>(key);
      client.setQueryData<MealPlanEntry[]>(key, (current) => {
        const entry = current?.find((candidate) => candidate.id === id);
        if (!current || !entry) return current;
        const moves = changes.planDate !== undefined || changes.slot !== undefined || changes.sortOrder !== undefined;
        const next = moves
          ? moveEntry(current, id, changes.planDate ?? entry.planDate, changes.slot ?? entry.slot, changes.sortOrder)
          : current;
        return changes.servings === undefined
          ? next
          : next.map((candidate) => (candidate.id === id ? { ...candidate, servings: changes.servings } : candidate));
      });
      return { previous };
    },
    onError: (_error, _variables, context) => client.setQueryData(key, context?.previous),
    onSettled: () => void client.invalidateQueries({ queryKey: ALL }),
  });
}

export function useDeletePlanEntry(monday: string) {
  const client = useQueryClient();
  const key = weekKey(monday);
  return useMutation({
    mutationFn: (id: number) => api.delete<void>(`/api/plan/${id}`),
    onMutate: async (id) => {
      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<MealPlanEntry[]>(key);
      client.setQueryData<MealPlanEntry[]>(key, (current) => current?.filter((entry) => entry.id !== id));
      return { previous };
    },
    onError: (_error, _id, context) => client.setQueryData(key, context?.previous),
    onSettled: () => void client.invalidateQueries({ queryKey: ALL }),
  });
}

export function useCopyWeek() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ fromMonday, toMonday }: { fromMonday: string; toMonday: string }) =>
      api.post<{ copied: number; skipped: number }>('/api/plan/copy-week', { fromMonday, toMonday }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ALL }),
  });
}

/** Adds the chosen dishes' ingredients to the shopping list at each dish's servings. */
export function useAddPlanToShopping() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (entryIds: number[]) =>
      api.post<{ entries: number; added: number; merged: number }>('/api/plan/shopping', { entryIds }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ALL });
      void client.invalidateQueries({ queryKey: ['shopping'] });
    },
  });
}
