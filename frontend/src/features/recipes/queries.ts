import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type {
  Category,
  ImportCommitItem,
  ImportCommitResult,
  ImportPreview,
  Nutrition,
  NutritionEstimate,
  Page,
  RecipeDetail,
  RecipeSummary,
  RecipeUpsert,
} from '@/lib/types';

export interface RecipeFilters {
  q?: string;
  category?: string;
  favorite?: boolean;
  wantToCook?: boolean;
  neverCooked?: boolean;
  /** Ingredients on hand, comma-separated; ranks the list by how well recipes match. */
  have?: string;
  /** Pantry staples (comma-separated) that never count as missing. Only sent together with `have`. */
  ignore?: string;
  difficulty?: string;
  maxMinutes?: number;
  sort?: string;
}

const PAGE_SIZE = 50;

function toQueryString(params: object): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '' && value !== false) {
      search.set(key, String(value));
    }
  });
  const query = search.toString();
  return query ? `?${query}` : '';
}

export function useCategories() {
  return useQuery({ queryKey: ['categories'], queryFn: () => api.get<Category[]>('/api/categories') });
}

/** Pages through the list as the user scrolls; the previous result stays on screen while a new filter loads. */
export function useRecipes(filters: RecipeFilters) {
  return useInfiniteQuery({
    queryKey: ['recipes', filters],
    queryFn: ({ pageParam }) =>
      api.get<Page<RecipeSummary>>(`/api/recipes${toQueryString({ ...filters, page: pageParam, size: PAGE_SIZE })}`),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.number + 1 < last.totalPages ? last.number + 1 : undefined),
    placeholderData: keepPreviousData,
  });
}

/** Pulls every summary matching a filter (up to the server's 200 page cap) for "select all" export. */
export async function fetchAllRecipeSummaries(filters: RecipeFilters): Promise<RecipeSummary[]> {
  const query = toQueryString(filters);
  const separator = query ? '&' : '?';
  const page = await api.get<Page<RecipeSummary>>(`/api/recipes${query}${separator}size=200`);
  return page.content;
}

/** A random recipe id within the list's filters, avoiding `exclude`; rejects with a 404 when nothing matches. */
export async function fetchRandomRecipeId(filters: RecipeFilters, exclude: number[]): Promise<number> {
  const { sort: _sort, ...rest } = filters;
  const result = await api.get<{ id: number }>(
    `/api/recipes/random${toQueryString({ ...rest, exclude: exclude.join(',') })}`,
  );
  return result.id;
}

export function useRecipe(id: number | undefined) {
  return useQuery({
    queryKey: ['recipe', id],
    queryFn: () => api.get<RecipeDetail>(`/api/recipes/${id}`),
    enabled: id !== undefined && !Number.isNaN(id),
  });
}

export function useToggleFavorite() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, favorite }: { id: number; favorite: boolean }) =>
      api.put<RecipeDetail>(`/api/recipes/${id}/favorite`, { favorite }),
    onSuccess: (recipe) => {
      client.setQueryData(['recipe', recipe.id], recipe);
      void client.invalidateQueries({ queryKey: ['recipes'] });
    },
  });
}

export function useToggleWantToCook() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, wantToCook }: { id: number; wantToCook: boolean }) =>
      api.put<RecipeDetail>(`/api/recipes/${id}/want-to-cook`, { wantToCook }),
    onSuccess: (recipe) => {
      client.setQueryData(['recipe', recipe.id], recipe);
      void client.invalidateQueries({ queryKey: ['recipes'] });
    },
  });
}

export function useCreateRecipe() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (recipe: RecipeUpsert) => api.post<RecipeDetail>('/api/recipes', recipe),
    onSuccess: (recipe) => {
      client.setQueryData(['recipe', recipe.id], recipe);
      void client.invalidateQueries({ queryKey: ['recipes'] });
      void client.invalidateQueries({ queryKey: ['categories'] });
    },
  });
}

export function useUpdateRecipe() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, recipe }: { id: number; recipe: RecipeUpsert }) =>
      api.put<RecipeDetail>(`/api/recipes/${id}`, recipe),
    onSuccess: (recipe) => {
      client.setQueryData(['recipe', recipe.id], recipe);
      void client.invalidateQueries({ queryKey: ['recipes'] });
      void client.invalidateQueries({ queryKey: ['categories'] });
    },
  });
}

export function useUploadRecipeImage() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, file }: { id: number; file: File }) =>
      api.upload<RecipeDetail>(`/api/recipes/${id}/image`, file),
    onSuccess: (recipe) => {
      client.setQueryData(['recipe', recipe.id], recipe);
      void client.invalidateQueries({ queryKey: ['recipes'] });
    },
  });
}

export function useRemoveRecipeImage() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.delete<RecipeDetail>(`/api/recipes/${id}/image`),
    onSuccess: (_result, id) => {
      void client.invalidateQueries({ queryKey: ['recipe', id] });
      void client.invalidateQueries({ queryKey: ['recipes'] });
    },
  });
}

export function useRecipeImageFromSource() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.post<RecipeDetail>(`/api/recipes/${id}/image/from-source`),
    onSuccess: (recipe) => {
      client.setQueryData(['recipe', recipe.id], recipe);
      void client.invalidateQueries({ queryKey: ['recipes'] });
    },
  });
}

/** Asks the built-in LLM; the result is only a preview until it is saved with useSaveNutrition. */
export function useEstimateNutrition() {
  return useMutation({
    mutationFn: (id: number) => api.post<NutritionEstimate>(`/api/recipes/${id}/nutrition/estimate`),
  });
}

export function useSaveNutrition() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, nutrition }: { id: number; nutrition: Nutrition }) =>
      api.put<RecipeDetail>(`/api/recipes/${id}/nutrition`, nutrition),
    onSuccess: (recipe) => client.setQueryData(['recipe', recipe.id], recipe),
  });
}

export function useUploadCategoryCover() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, file }: { id: number; file: File }) => api.upload<Category>(`/api/categories/${id}/cover`, file),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['categories'] }),
  });
}

export function useDeleteCategory() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.delete<void>(`/api/categories/${id}`),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['categories'] });
      void client.invalidateQueries({ queryKey: ['recipes'] });
    },
  });
}

/** Category names and membership show up in lists and detail pages, so refresh all three. */
function useInvalidateCategories() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: ['categories'] });
    void client.invalidateQueries({ queryKey: ['recipes'] });
    void client.invalidateQueries({ queryKey: ['recipe'] });
  };
}

export function useRenameCategory() {
  const invalidate = useInvalidateCategories();
  return useMutation({
    mutationFn: ({ id, name }: { id: number; name: string }) => api.patch<Category>(`/api/categories/${id}`, { name }),
    onSuccess: invalidate,
  });
}

export function useMergeCategory() {
  const invalidate = useInvalidateCategories();
  return useMutation({
    mutationFn: ({ id, targetId }: { id: number; targetId: number }) =>
      api.post<Category>(`/api/categories/${id}/merge`, { targetId }),
    onSuccess: invalidate,
  });
}

/** Optimistic: the dialog has already moved the row, so the cache follows at once and reverts on failure. */
export function useReorderCategories() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (ordered: Category[]) =>
      api.put<Category[]>(
        '/api/categories/order',
        ordered.map((category) => category.id),
      ),
    onMutate: async (ordered) => {
      await client.cancelQueries({ queryKey: ['categories'] });
      const previous = client.getQueryData<Category[]>(['categories']);
      client.setQueryData(['categories'], ordered);
      return { previous };
    },
    onError: (_error, _ordered, context) => client.setQueryData(['categories'], context?.previous),
    onSettled: () => void client.invalidateQueries({ queryKey: ['categories'] }),
  });
}

export function useDeleteRecipe() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.delete<void>(`/api/recipes/${id}`),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['recipes'] });
      void client.invalidateQueries({ queryKey: ['categories'] });
    },
  });
}

export function useImportPreview() {
  return useMutation({
    mutationFn: (payload: unknown) => api.post<ImportPreview>('/api/import/preview', payload),
  });
}

export function useImportPreviewFile() {
  return useMutation({
    mutationFn: (file: File) => api.upload<ImportPreview>('/api/import/preview/file', file),
  });
}

export function useImportCommit() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (items: ImportCommitItem[]) => api.post<ImportCommitResult>('/api/import/commit', { items }),
    onSuccess: (result) => {
      void client.invalidateQueries({ queryKey: ['recipes'] });
      void client.invalidateQueries({ queryKey: ['categories'] });
      for (const recipe of result.replaced) void client.invalidateQueries({ queryKey: ['recipe', recipe.id] });
    },
  });
}
