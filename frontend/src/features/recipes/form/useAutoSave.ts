import { useCallback, useEffect, useRef, useState } from 'react';
import { toDraft, toUpsert, type Draft } from '@/lib/recipeDraft';
import type { RecipeUpsert } from '@/lib/types';

export type AutoStatus = 'idle' | 'saving' | 'saved' | 'error';

/**
 * Debounced, de-duplicated auto-save of the draft. Saves are serialised (an edit made while a save
 * is in flight queues one more), and unsaved edits are flushed when the form unmounts.
 */
export function useAutoSave(
  draft: Draft,
  initial: RecipeUpsert,
  onAutoSave: ((recipe: RecipeUpsert) => Promise<void>) | undefined,
) {
  const [autoStatus, setAutoStatus] = useState<AutoStatus>('idle');

  const draftRef = useRef(draft);
  draftRef.current = draft;
  const onAutoSaveRef = useRef(onAutoSave);
  onAutoSaveRef.current = onAutoSave;
  const lastSavedRef = useRef<string>(JSON.stringify(toUpsert(toDraft(initial))));
  const savingRef = useRef(false);
  const queuedRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mountedRef = useRef(true);

  const runAutoSave = useCallback(async () => {
    const save = onAutoSaveRef.current;
    if (!save) return;
    const current = draftRef.current;
    if (!current.title.trim()) return;
    const payload = toUpsert(current);
    const serialized = JSON.stringify(payload);
    if (serialized === lastSavedRef.current) {
      if (mountedRef.current) setAutoStatus('saved');
      return;
    }
    if (savingRef.current) {
      queuedRef.current = true;
      return;
    }
    savingRef.current = true;
    if (mountedRef.current) setAutoStatus('saving');
    try {
      await save(payload);
      lastSavedRef.current = serialized;
      if (mountedRef.current) setAutoStatus('saved');
    } catch {
      if (mountedRef.current) setAutoStatus('error');
    } finally {
      savingRef.current = false;
      if (queuedRef.current) {
        queuedRef.current = false;
        void runAutoSave();
      }
    }
  }, []);

  const scheduleAutoSave = useCallback(() => {
    if (!onAutoSaveRef.current) return;
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => void runAutoSave(), 500);
  }, [runAutoSave]);

  /** Cancels any pending debounce and saves immediately. */
  const saveNow = useCallback(() => {
    clearTimeout(timerRef.current);
    void runAutoSave();
  }, [runAutoSave]);

  // U8.3: closing or reloading the tab while an edit is unsaved (or still saving) asks first.
  // In-app navigation needs no prompt: unmounting flushes the edit (below).
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!onAutoSaveRef.current) return;
      const current = draftRef.current;
      const dirty = JSON.stringify(toUpsert(current)) !== lastSavedRef.current;
      if (!dirty && !savingRef.current) return;
      if (dirty && current.title.trim()) {
        // Start saving now, so it is done if the cook chooses to stay.
        clearTimeout(timerRef.current);
        void runAutoSave();
      }
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [runAutoSave]);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      clearTimeout(timerRef.current);
      const save = onAutoSaveRef.current;
      const current = draftRef.current;
      if (!save || !current.title.trim()) return;
      const payload = toUpsert(current);
      if (JSON.stringify(payload) !== lastSavedRef.current) {
        void save(payload); // flush unsaved edits on unmount (e.g. Back button)
      }
    };
  }, []);

  return { autoStatus, scheduleAutoSave, saveNow };
}
