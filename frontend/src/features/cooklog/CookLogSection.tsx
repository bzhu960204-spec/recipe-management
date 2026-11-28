import { useEffect, useRef, useState } from 'react';
import { MoreHorizontal, NotebookPen, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { imageSrc } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { formatCookedOn, stars } from '@/lib/cookLog';
import type { CookLog } from '@/lib/types';
import { CookLogDialog } from './CookLogDialog';
import { useCookLogs, useDeleteCookLog } from './queries';

const RECENT_COUNT = 3;

/** The detail page's "Cooking log": one entry per time the recipe was cooked, newest first. */
export function CookLogSection({ recipeId, servings }: { recipeId: number; servings: number | null }) {
  const { data: logs = [], isLoading } = useCookLogs(recipeId);
  const [showAll, setShowAll] = useState(false);
  const [editing, setEditing] = useState<CookLog | 'new' | null>(null);

  const visible = showAll ? logs : logs.slice(0, RECENT_COUNT);

  return (
    <section className="mt-10">
      <div className="mb-2 flex items-center gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Cooking log</h2>
        <Button variant="outline" size="sm" className="ml-auto" onClick={() => setEditing('new')}>
          <NotebookPen />
          Log a cook
        </Button>
      </div>
      <p className="mb-3 text-xs text-muted-foreground">
        One entry per time you cook it. Lasting advice goes in My notes below.
      </p>

      {!isLoading && logs.length === 0 && (
        <p className="rounded-[var(--radius-card)] bg-surface-raised p-4 text-sm text-muted-foreground">
          Not cooked yet.
        </p>
      )}

      <ul className="space-y-2">
        {visible.map((log) => (
          <CookLogRow key={log.id} recipeId={recipeId} log={log} onEdit={() => setEditing(log)} />
        ))}
      </ul>

      {logs.length > RECENT_COUNT && (
        <Button variant="ghost" size="sm" className="mt-2" onClick={() => setShowAll((value) => !value)}>
          {showAll ? 'Show recent only' : `Show all ${logs.length}`}
        </Button>
      )}

      {editing !== null && (
        <CookLogDialog
          recipeId={recipeId}
          log={editing === 'new' ? undefined : editing}
          defaults={{ servings }}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

function CookLogRow({ recipeId, log, onEdit }: { recipeId: number; log: CookLog; onEdit: () => void }) {
  const remove = useDeleteCookLog(recipeId);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menuOpen]);

  async function confirmDelete() {
    setMenuOpen(false);
    const ok = await confirmAction({
      title: `Delete the log from ${formatCookedOn(log.cookedOn)}?`,
      description: log.imageKey ? 'Its photo is deleted too. This cannot be undone.' : 'This cannot be undone.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    remove.mutate(log.id, { onError: () => toast.error('Could not delete the log.') });
  }

  return (
    <li className="flex items-start gap-3 rounded-[var(--radius-card)] border border-border p-3">
      <button type="button" onClick={onEdit} className="flex min-w-0 flex-1 items-start gap-3 text-left">
        {log.imageKey && (
          <img
            src={imageSrc(log.imageKey) ?? undefined}
            alt=""
            loading="lazy"
            className="size-14 shrink-0 rounded-[var(--radius-control)] object-cover"
          />
        )}
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline gap-x-2 text-sm">
            <span className="font-semibold">{formatCookedOn(log.cookedOn)}</span>
            {log.rating ? (
              <span className="text-primary" aria-label={`${log.rating} of 5 stars`}>
                {stars(log.rating)}
              </span>
            ) : null}
            {log.servings ? <span className="text-xs text-muted-foreground">serves {log.servings}</span> : null}
          </span>
          {log.notes && (
            <span className="mt-0.5 line-clamp-2 whitespace-pre-line text-sm text-muted-foreground">{log.notes}</span>
          )}
        </span>
      </button>

      <div ref={menuRef} className="relative">
        <Button
          variant="ghost"
          size="icon"
          aria-label="More actions"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <MoreHorizontal />
        </Button>
        {menuOpen && (
          <div className="absolute right-0 top-full z-10 mt-1 min-w-32 rounded-[var(--radius-control)] border border-border bg-card p-1 shadow-md">
            <button
              type="button"
              onClick={() => void confirmDelete()}
              className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-sm text-destructive hover:bg-destructive/10"
            >
              <Trash2 className="size-4" />
              Delete
            </button>
          </div>
        )}
      </div>
    </li>
  );
}
