import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { ImportExtractResult, LlmStatus } from '@/lib/types';

export const LLM_STATUS_KEY = ['llm-status'] as const;

/** Every signed-in user can extract once an admin has set up an LLM (decision L4). */
export function useLlmStatus() {
  return useQuery({ queryKey: LLM_STATUS_KEY, queryFn: () => api.get<LlmStatus>('/api/import/llm') });
}

export interface ExtractInput {
  templateId: number;
  text: string;
  sourceUrl: string | null;
  /** Lets a cancel reach the server-side model call, not just this page. */
  requestId: string;
}

export function extractRecipes(input: ExtractInput, signal: AbortSignal): Promise<ImportExtractResult> {
  return api.post<ImportExtractResult>('/api/import/extract', input, { signal });
}

/** Best effort: the page has already stopped waiting, this only frees the model. */
export function cancelExtraction(requestId: string): Promise<void> {
  return api.post<void>(`/api/import/extract/${requestId}/cancel`).catch(() => undefined);
}

/** Not crypto.randomUUID: that is missing on plain-http LAN addresses, which phones use. */
export function newRequestId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
