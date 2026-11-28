import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { CookLogEntry } from '@/lib/types';

/** Every log the user has; the stats page slices it by period in the browser. */
export function useAllCookLogs() {
  return useQuery({
    queryKey: ['cooks', 'all'],
    queryFn: () => api.get<CookLogEntry[]>('/api/cooks'),
  });
}
