import { forwardRef, useState, type HTMLAttributes } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Check, CookingPot, ExternalLink, MoreHorizontal, MoveRight, ShoppingCart, Trash2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { imageSrc } from '@/lib/api';
import { formatServings } from '@/lib/quantity';
import type { MealPlanEntry } from '@/lib/types';
import { cn } from '@/lib/utils';

export interface EntryActions {
  onOpen: (entry: MealPlanEntry) => void;
  onLog: (entry: MealPlanEntry) => void;
  onMove: (entry: MealPlanEntry) => void;
  onDelete: (entry: MealPlanEntry) => void;
  onServings: (entry: MealPlanEntry, servings: number) => void;
}

interface Props extends EntryActions, Omit<HTMLAttributes<HTMLDivElement>, 'onDrag'> {
  entry: MealPlanEntry;
  /** Lifted look while it follows the pointer. */
  dragging?: boolean;
}

/** One planned dish: name, servings, small cover; ✓ once cooked, a cart once on the shopping list. */
export const PlanEntryCard = forwardRef<HTMLDivElement, Props>(function PlanEntryCard(
  { entry, dragging = false, onOpen, onLog, onMove, onDelete, onServings, className, ...rest },
  ref,
) {
  const [editing, setEditing] = useState<string | null>(null);
  const image = imageSrc(entry.imageKey, entry.imageUrl);
  const isRecipe = entry.recipeId != null;
  const cooked = entry.cookLogId != null;

  function saveServings() {
    if (editing === null) return;
    const value = Number(editing);
    setEditing(null);
    if (Number.isFinite(value) && value > 0 && value !== entry.servings) onServings(entry, value);
  }

  return (
    <div
      ref={ref}
      className={cn(
        'group flex flex-col gap-0.5 rounded-[min(var(--radius-control),0.5rem)] border border-border bg-card p-1.5 text-sm shadow-sm',
        !isRecipe && 'border-dashed bg-transparent shadow-none',
        dragging && 'rotate-1 shadow-lg ring-2 ring-primary',
        className,
      )}
      {...rest}
    >
      <div className="flex items-start gap-2">
        {image && <img src={image} alt="" className="size-8 shrink-0 rounded object-cover" loading="lazy" />}
        {isRecipe ? (
          <button
            type="button"
            onClick={() => onOpen(entry)}
            className="line-clamp-2 min-w-0 flex-1 break-words text-left leading-snug hover:underline"
            title={entry.title}
          >
            {entry.title}
          </button>
        ) : (
          <span
            className="line-clamp-2 min-w-0 flex-1 break-words leading-snug text-muted-foreground"
            title={entry.title}
          >
            {entry.title}
          </span>
        )}
      </div>
      <div className="flex items-center gap-1 text-xs text-muted-foreground">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          {isRecipe &&
            (editing !== null ? (
              <Input
                autoFocus
                type="number"
                min={0}
                step="any"
                aria-label={`Servings of ${entry.title}`}
                className="h-6 w-14 px-1 text-xs"
                value={editing}
                onChange={(event) => setEditing(event.target.value)}
                onBlur={saveServings}
                onPointerDown={(event) => event.stopPropagation()}
                onKeyDown={(event) => {
                  event.stopPropagation();
                  if (event.key === 'Enter') saveServings();
                  if (event.key === 'Escape') setEditing(null);
                }}
              />
            ) : (
              <button
                type="button"
                onClick={() => setEditing(entry.servings ? String(entry.servings) : '')}
                aria-label={`Change servings of ${entry.title}`}
                className="rounded px-1 tabular-nums hover:bg-muted hover:text-foreground"
              >
                {entry.servings ? `×${formatServings(entry.servings)}` : 'servings'}
              </button>
            ))}
          {cooked && (
            <span className="flex items-center gap-0.5 font-semibold text-foreground" title="Cooked">
              <Check className="size-3.5" />
              <span className="sr-only">Cooked</span>
            </span>
          )}
          {entry.shoppedAt && (
            <span title="On the shopping list">
              <ShoppingCart className="size-3.5" />
              <span className="sr-only">On the shopping list</span>
            </span>
          )}
        </div>

        <DropdownMenu.Root>
          <DropdownMenu.Trigger
            aria-label={`More for ${entry.title}`}
            onPointerDown={(event) => event.stopPropagation()}
            className="grid size-6 shrink-0 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MoreHorizontal className="size-4" />
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="end"
              sideOffset={4}
              className="z-50 min-w-40 rounded-[var(--radius-card)] border border-border bg-card p-1 shadow-lg"
            >
              {isRecipe && (
                <MenuItem onSelect={() => onOpen(entry)} icon={<ExternalLink />}>
                  Open recipe
                </MenuItem>
              )}
              {isRecipe && !cooked && (
                <MenuItem onSelect={() => onLog(entry)} icon={<CookingPot />}>
                  Log a cook
                </MenuItem>
              )}
              <MenuItem onSelect={() => onMove(entry)} icon={<MoveRight />}>
                Move to…
              </MenuItem>
              <MenuItem onSelect={() => onDelete(entry)} icon={<Trash2 />} destructive>
                Remove
              </MenuItem>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
    </div>
  );
});

function MenuItem({
  onSelect,
  icon,
  destructive = false,
  children,
}: {
  onSelect: () => void;
  icon: React.ReactNode;
  destructive?: boolean;
  children: React.ReactNode;
}) {
  return (
    <DropdownMenu.Item
      onSelect={onSelect}
      className={cn(
        'flex cursor-pointer items-center gap-2 rounded-[var(--radius-control)] px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-muted [&_svg]:size-4',
        destructive && 'text-destructive',
      )}
    >
      {icon}
      {children}
    </DropdownMenu.Item>
  );
}
