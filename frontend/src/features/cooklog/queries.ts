import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { CookLog, CookLogCreated, CookLogInput } from '@/lib/types';

const logsKey = (recipeId: number) => ['cookLogs', recipeId] as const;

export function useCookLogs(recipeId: number) {
  return useQuery({
    queryKey: logsKey(recipeId),
    queryFn: () => api.get<CookLog[]>(`/api/recipes/${recipeId}/cooks`),
  });
}

/** A new or changed log moves the recipe's cook count, last-cooked date and want-to-cook flag. */
function useInvalidateCookData() {
  const client = useQueryClient();
  return (recipeId: number) => {
    void client.invalidateQueries({ queryKey: logsKey(recipeId) });
    void client.invalidateQueries({ queryKey: ['recipe', recipeId] });
    void client.invalidateQueries({ queryKey: ['recipes'] });
    void client.invalidateQueries({ queryKey: ['cooks'] });
  };
}

/**
 * Saves the log and then its photo, if one was picked. `photo: null` removes the existing photo.
 * Returns whether the recipe was taken off the want-to-cook list, so the caller can offer an undo.
 */
export function useSaveCookLog(recipeId: number) {
  const invalidate = useInvalidateCookData();
  return useMutation({
    mutationFn: async ({
      logId,
      input,
      photo,
    }: {
      logId?: number;
      input: CookLogInput;
      photo?: File | null;
    }): Promise<{ log: CookLog; removedFromWantToCook: boolean; photoError: string | null }> => {
      let log: CookLog;
      let removedFromWantToCook = false;
      if (logId === undefined) {
        const created = await api.post<CookLogCreated>(`/api/recipes/${recipeId}/cooks`, input);
        log = created.log;
        removedFromWantToCook = created.removedFromWantToCook;
      } else {
        log = await api.put<CookLog>(`/api/recipes/${recipeId}/cooks/${logId}`, input);
      }
      // The log is saved by now; a failed photo must not fail the whole save, or a retry would log twice.
      let photoError: string | null = null;
      try {
        if (photo) log = await api.upload<CookLog>(`/api/recipes/${recipeId}/cooks/${log.id}/image`, photo);
        else if (photo === null && log.imageKey) {
          log = await api.delete<CookLog>(`/api/recipes/${recipeId}/cooks/${log.id}/image`);
        }
      } catch (cause) {
        photoError = cause instanceof Error ? cause.message : 'Could not save the photo.';
      }
      return { log, removedFromWantToCook, photoError };
    },
    onSettled: () => invalidate(recipeId),
  });
}

export function useDeleteCookLog(recipeId: number) {
  const invalidate = useInvalidateCookData();
  return useMutation({
    mutationFn: (logId: number) => api.delete<void>(`/api/recipes/${recipeId}/cooks/${logId}`),
    onSuccess: () => invalidate(recipeId),
  });
}
