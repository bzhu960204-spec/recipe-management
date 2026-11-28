import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ImagePlus, Star, X } from 'lucide-react';
import { toast } from 'sonner';
import { ImageDropZone } from '@/components/ImageDropZone';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { imageSrc } from '@/lib/api';
import {
  localToday,
  newCookLogForm,
  toCookLogForm,
  toCookLogInput,
  validateCookLog,
  type CookLogForm,
} from '@/lib/cookLog';
import type { CookLog } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useToggleWantToCook } from '../recipes/queries';
import { useSaveCookLog } from './queries';

interface Props {
  recipeId: number;
  /** Present when editing an existing log. */
  log?: CookLog;
  /** Starting values for a new log (Cook Mode passes the servings it used and how long it took; the plan its date). */
  defaults?: { servings?: number | null; notes?: string; cookedOn?: string };
  onClose: () => void;
  onSaved?: (log: CookLog) => void;
}

/** "Log a cook": one dialog for the detail page and Cook Mode's wrap-up, for new and existing logs. */
export function CookLogDialog({ recipeId, log, defaults, onClose, onSaved }: Props) {
  const today = localToday();
  const [form, setForm] = useState<CookLogForm>(() => (log ? toCookLogForm(log) : newCookLogForm(today, defaults)));
  // undefined: keep the current photo; null: remove it; File: replace it.
  const [photo, setPhoto] = useState<File | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const save = useSaveCookLog(recipeId);
  const toggleWantToCook = useToggleWantToCook();

  const photoPreview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => (photoPreview ? URL.revokeObjectURL(photoPreview) : undefined), [photoPreview]);
  const shownPhoto = photo === null ? null : (photoPreview ?? (log?.imageKey ? imageSrc(log.imageKey) : null));

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !save.isPending) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, save.isPending]);

  function patch(changes: Partial<CookLogForm>) {
    setForm((current) => ({ ...current, ...changes }));
    setError(null);
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const problem = validateCookLog(form, today);
    if (problem) {
      setError(problem);
      return;
    }
    save.mutate(
      { logId: log?.id, input: toCookLogInput(form), photo },
      {
        onSuccess: ({ log: saved, removedFromWantToCook, photoError }) => {
          toast.success(log ? 'Cook log updated' : 'Cook logged');
          if (photoError) toast.error(`The log was saved, but the photo was not: ${photoError}`);
          if (removedFromWantToCook) {
            toast('Removed from Want to cook', {
              action: {
                label: 'Undo',
                onClick: () => toggleWantToCook.mutate({ id: recipeId, wantToCook: true }),
              },
            });
          }
          onSaved?.(saved);
          onClose();
        },
        onError: (cause) => setError(cause instanceof Error ? cause.message : 'Could not save the log.'),
      },
    );
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={log ? 'Edit cook log' : 'Log a cook'}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !save.isPending) onClose();
      }}
    >
      <form
        onSubmit={submit}
        className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-[var(--radius-card)] border border-border bg-card shadow-lg"
      >
        <header className="flex items-start gap-3 px-5 pt-5">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold">{log ? 'Edit cook log' : 'Log a cook'}</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              How this particular time went. Advice for every time belongs in My notes.
            </p>
          </div>
          <Button type="button" variant="ghost" size="icon" aria-label="Close" onClick={onClose}>
            <X />
          </Button>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto scrollbar-thin p-5">
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-muted-foreground">Date</span>
              <Input
                type="date"
                max={today}
                value={form.cookedOn}
                onChange={(event) => patch({ cookedOn: event.target.value })}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-muted-foreground">Servings</span>
              <Input
                type="number"
                min={0}
                step="any"
                value={form.servings}
                onChange={(event) => patch({ servings: event.target.value })}
              />
            </label>
          </div>

          <div>
            <span className="mb-1 block text-xs font-medium text-muted-foreground">Rating (optional)</span>
            <div className="flex gap-1" role="radiogroup" aria-label="Rating">
              {[1, 2, 3, 4, 5].map((value) => {
                const filled = form.rating !== null && value <= form.rating;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={form.rating === value}
                    aria-label={`${value} ${value === 1 ? 'star' : 'stars'}`}
                    // Tapping the current rating again clears it.
                    onClick={() => patch({ rating: form.rating === value ? null : value })}
                    className="rounded p-1 text-primary transition-transform hover:scale-110"
                  >
                    <Star className={cn('size-6', filled ? 'fill-current' : 'text-muted-foreground')} />
                  </button>
                );
              })}
            </div>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">What you changed, how it went</span>
            <Textarea
              rows={4}
              value={form.notes}
              placeholder="Heat was too high, a little burnt. Half the sugar was plenty."
              onChange={(event) => patch({ notes: event.target.value })}
            />
          </label>

          <ImageDropZone onFile={(file) => setPhoto(file)} className="rounded-[var(--radius-card)]">
            {({ openPicker, isDragging }) => (
              <div className="rounded-[var(--radius-card)] border border-dashed border-border p-3">
                {shownPhoto ? (
                  <div className="flex items-center gap-3">
                    <img src={shownPhoto} alt="" className="size-20 rounded-[var(--radius-control)] object-cover" />
                    <div className="flex flex-col gap-1">
                      <Button type="button" variant="outline" size="sm" onClick={openPicker}>
                        Replace photo
                      </Button>
                      <Button type="button" variant="ghost" size="sm" onClick={() => setPhoto(null)}>
                        Remove photo
                      </Button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={openPicker}
                    className="flex w-full items-center justify-center gap-2 py-3 text-sm text-muted-foreground hover:text-foreground"
                  >
                    <ImagePlus className="size-4" />
                    {isDragging ? 'Drop the photo' : 'Add a photo of the result'}
                  </button>
                )}
              </div>
            )}
          </ImageDropZone>

          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        <footer className="flex justify-end gap-2 border-t border-border px-5 py-3">
          <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : 'Save'}
          </Button>
        </footer>
      </form>
    </div>,
    document.body,
  );
}
