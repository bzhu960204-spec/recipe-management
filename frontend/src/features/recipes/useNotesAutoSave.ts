import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { RecipeDetail } from '@/lib/types';

export type NotesStatus = 'idle' | 'saving' | 'saved' | 'error';

const DEBOUNCE_MS = 800;
/** Browsers cap in-flight keepalive bodies at 64 KiB; longer notes go as a normal request. */
const KEEPALIVE_LIMIT = 60_000;

interface NotesState {
  id: number;
  value: string;
  saved: string;
  inFlight: boolean;
  queued: boolean;
}

/**
 * "My notes" on the detail page (U4.5): saved 800 ms after typing stops, and flushed with a keepalive
 * request when the recipe changes, the page unmounts or the tab is hidden/closed, so nothing typed is lost.
 * State is one object per recipe, so a save that lands after switching recipes cannot touch the new one.
 */
export function useNotesAutoSave(id: number, recipe: RecipeDetail | undefined) {
  const client = useQueryClient();
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<NotesStatus>('idle');
  const state = useRef<NotesState | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const send = useCallback(
    async (recipeId: number, value: string) => {
      // Optimistic, so coming back to this recipe re-seeds the new text even before the response lands.
      client.setQueryData<RecipeDetail>(['recipe', recipeId], (old) => (old ? { ...old, personalNotes: value } : old));
      const body = { notes: value };
      const keepalive = JSON.stringify(body).length < KEEPALIVE_LIMIT;
      const saved = await api.put<RecipeDetail>(`/api/recipes/${recipeId}/notes`, body, { keepalive });
      client.setQueryData<RecipeDetail>(['recipe', recipeId], (old) =>
        old ? { ...saved, personalNotes: old.personalNotes } : saved,
      );
    },
    [client],
  );

  const save = useCallback(async () => {
    window.clearTimeout(timer.current);
    const current = state.current;
    if (!current || current.value === current.saved) return;
    if (current.inFlight) {
      current.queued = true;
      return;
    }
    const value = current.value;
    current.inFlight = true;
    setStatus('saving');
    try {
      await send(current.id, value);
      current.saved = value;
      if (state.current === current) setStatus(current.value === value ? 'saved' : 'saving');
    } catch {
      if (state.current === current) setStatus('error');
    } finally {
      current.inFlight = false;
      if (current.queued) {
        current.queued = false;
        if (state.current === current) void save();
      }
    }
  }, [send]);

  /** Sends whatever is unsaved right now; the request is dispatched synchronously (safe in pagehide). */
  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const current = state.current;
    if (!current || current.value === current.saved) return;
    if (!current.inFlight) {
      void save();
      return;
    }
    void send(current.id, current.value).catch(() => undefined);
  }, [save, send]);

  // Seed once per recipe; refetches (e.g. after starring) must not overwrite text being typed (B3).
  useEffect(() => {
    if (!recipe || state.current?.id === recipe.id) return;
    const initial = recipe.personalNotes ?? '';
    state.current = { id: recipe.id, value: initial, saved: initial, inFlight: false, queued: false };
    setNotes(initial);
    setStatus('idle');
  }, [recipe]);

  // Switching to another recipe or leaving the page.
  useEffect(() => () => flush(), [id, flush]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [flush]);

  const change = useCallback(
    (value: string) => {
      setNotes(value);
      const current = state.current;
      if (!current) return;
      current.value = value;
      window.clearTimeout(timer.current);
      if (value === current.saved && !current.inFlight) {
        setStatus('saved');
        return;
      }
      setStatus('saving');
      timer.current = window.setTimeout(() => void save(), DEBOUNCE_MS);
    },
    [save],
  );

  return { notes, setNotes: change, status, retry: () => void save() };
}
