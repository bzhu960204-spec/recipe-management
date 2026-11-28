import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { groupShopping } from '@/lib/shopping';
import type { ShoppingItem } from '@/lib/types';
import { usePantryStore } from '@/stores/pantry';

const KEY = ['shopping'] as const;

export function useShoppingList() {
  return useQuery({ queryKey: KEY, queryFn: () => api.get<ShoppingItem[]>('/api/shopping') });
}

/** Lines still to buy (staples that are probably at home excluded), for the nav badge. Shares the list query. */
export function useShoppingCount(): number {
  const { data } = useShoppingList();
  const pantry = usePantryStore((state) => state.items);
  return data ? groupShopping(data, pantry).toBuy.length : 0;
}

export function useAddRecipeToShopping() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      recipeId,
      servings,
      ingredientIds,
    }: {
      recipeId: number;
      servings: number | null;
      ingredientIds: number[];
    }) => api.post<{ added: number; merged: number }>(`/api/shopping/recipes/${recipeId}`, { servings, ingredientIds }),
    onSuccess: () => void client.invalidateQueries({ queryKey: KEY }),
  });
}

export function useAddShoppingText() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (text: string) => api.post<ShoppingItem>('/api/shopping/items', { text }),
    onSuccess: () => void client.invalidateQueries({ queryKey: KEY }),
  });
}

/** Optimistic, so ticking lines off in a shop with a weak signal still feels instant; reverts on failure. */
export function useUpdateShoppingItem() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (item: ShoppingItem) =>
      api.patch<ShoppingItem>(`/api/shopping/items/${item.id}`, {
        name: item.name,
        quantity: item.quantity ?? null,
        unit: item.unit ?? null,
        checked: item.checked,
      }),
    onMutate: async (item) => {
      await client.cancelQueries({ queryKey: KEY });
      const previous = client.getQueryData<ShoppingItem[]>(KEY);
      client.setQueryData<ShoppingItem[]>(KEY, (current) =>
        current?.map((existing) => (existing.id === item.id ? item : existing)),
      );
      return { previous };
    },
    onError: (_error, _item, context) => client.setQueryData(KEY, context?.previous),
    onSettled: () => void client.invalidateQueries({ queryKey: KEY }),
  });
}

export function useDeleteShoppingItem() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.delete<void>(`/api/shopping/items/${id}`),
    onMutate: async (id) => {
      await client.cancelQueries({ queryKey: KEY });
      const previous = client.getQueryData<ShoppingItem[]>(KEY);
      client.setQueryData<ShoppingItem[]>(KEY, (current) => current?.filter((existing) => existing.id !== id));
      return { previous };
    },
    onError: (_error, _id, context) => client.setQueryData(KEY, context?.previous),
    onSettled: () => void client.invalidateQueries({ queryKey: KEY }),
  });
}

export function useClearShopping() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (scope: 'CHECKED' | 'ALL') => api.post<{ removed: number }>('/api/shopping/clear', { scope }),
    onSuccess: () => void client.invalidateQueries({ queryKey: KEY }),
  });
}
