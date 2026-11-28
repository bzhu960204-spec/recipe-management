import type { ReactNode } from 'react';
import { AlertTriangle, Check, GripVertical, ListPlus, Loader2, Plus, Trash2 } from 'lucide-react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { IngredientDraft } from '@/lib/recipeDraft';
import { cn } from '@/lib/utils';
import type { AutoStatus } from './useAutoSave';

export function Field({
  label,
  hint,
  compact = false,
  path,
  children,
}: {
  label: string;
  hint?: string;
  compact?: boolean;
  /** Recipe field path (e.g. `times.prepMinutes`) so an import warning can jump here. */
  path?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block" data-path={path}>
      <span
        className={cn(
          'mb-1 block font-medium text-muted-foreground',
          compact ? 'text-[11px]' : 'text-xs uppercase tracking-wider',
        )}
      >
        {label}
      </span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-muted-foreground">{hint}</span>}
    </label>
  );
}

export function AutoSaveIndicator({ status, invalid }: { status: AutoStatus; invalid: boolean }) {
  const base =
    'inline-flex items-center gap-1.5 rounded-full border border-border bg-card/90 px-2.5 py-1 text-xs font-medium shadow-sm backdrop-blur';
  if (invalid) {
    return (
      <span className={cn(base, 'text-amber-600')}>
        <AlertTriangle className="h-3.5 w-3.5" /> Title required — not saved
      </span>
    );
  }
  switch (status) {
    case 'saving':
      return (
        <span className={cn(base, 'text-muted-foreground')}>
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving…
        </span>
      );
    case 'saved':
      return (
        <span className={cn(base, 'text-emerald-600')}>
          <Check className="h-3.5 w-3.5" /> Saved
        </span>
      );
    case 'error':
      return (
        <span className={cn(base, 'text-destructive')}>
          <AlertTriangle className="h-3.5 w-3.5" /> Save failed — will retry on blur
        </span>
      );
    default:
      return <span className={cn(base, 'text-muted-foreground')}>Autosave on</span>;
  }
}

export function SectionHeader({
  title,
  hint,
  onAdd,
  extra,
}: {
  title: string;
  hint: string;
  onAdd: () => void;
  extra?: React.ReactNode;
}) {
  return (
    <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <div className="flex items-center gap-2">
        {extra}
        <Button type="button" variant="outline" size="sm" onClick={onAdd}>
          <Plus />
          Add
        </Button>
      </div>
    </header>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="size-4 accent-[var(--kl-primary)]"
      />
      {label}
    </label>
  );
}

export function RowActions({
  label,
  onInsert,
  onRemove,
}: {
  label: string;
  onInsert?: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="ml-auto flex items-center gap-1">
      {onInsert && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Insert ${label} below`}
          title={`Insert ${label} below`}
          onClick={onInsert}
        >
          <ListPlus />
        </Button>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Remove ${label}`}
        className="text-destructive hover:bg-destructive/10"
        onClick={onRemove}
      >
        <Trash2 />
      </Button>
    </div>
  );
}

/** Sortable wrapper: renders a draggable <li> and hands the drag handle to its children. */
export function SortableRow({
  id,
  path,
  children,
}: {
  id: string;
  path?: string;
  children: (handle: ReactNode) => ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style = { transform: CSS.Transform.toString(transform), transition };
  const handle = (
    <button
      type="button"
      className="shrink-0 cursor-grab touch-none rounded p-1 text-muted-foreground hover:text-foreground active:cursor-grabbing"
      aria-label="Drag to reorder"
      {...attributes}
      {...listeners}
    >
      <GripVertical />
    </button>
  );
  return (
    <li
      ref={setNodeRef}
      style={style}
      data-path={path}
      className={cn(
        'rounded-[var(--radius-card)] border border-border bg-surface-raised p-3',
        isDragging && 'relative z-10 shadow-lg',
      )}
    >
      {children(handle)}
    </li>
  );
}

export function SortableIngredientRow({
  ingredient,
  path,
  onPatch,
  onInsert,
  onRemove,
}: {
  ingredient: IngredientDraft;
  /** `ingredients[n]`, n being the row's position in the recipe rather than within its section. */
  path: string;
  onPatch: (changes: Partial<IngredientDraft>) => void;
  onInsert: () => void;
  onRemove: () => void;
}) {
  return (
    <SortableRow id={ingredient.uid} path={path}>
      {(handle) => (
        <div className="flex gap-2">
          <div className="pt-6">{handle}</div>
          <div className="min-w-0 flex-1">
            <div className="grid gap-2 sm:grid-cols-[5rem_5rem_6rem_1fr]">
              <Field label="Amount" compact path={`${path}.quantity`}>
                <Input
                  type="number"
                  step="any"
                  value={ingredient.quantity}
                  onChange={(event) => onPatch({ quantity: event.target.value })}
                />
              </Field>
              <Field label="to" compact path={`${path}.quantityMax`}>
                <Input
                  type="number"
                  step="any"
                  value={ingredient.quantityMax}
                  onChange={(event) => onPatch({ quantityMax: event.target.value })}
                />
              </Field>
              <Field label="Unit" compact path={`${path}.unit`}>
                <Input
                  value={ingredient.unit}
                  onChange={(event) => onPatch({ unit: event.target.value })}
                  placeholder="g"
                />
              </Field>
              <Field label="Name" compact path={`${path}.name`}>
                <Input
                  value={ingredient.name}
                  onChange={(event) => onPatch({ name: event.target.value })}
                  placeholder="soy sauce"
                />
              </Field>
            </div>

            <div className="mt-2">
              <Field label="Note" compact path={`${path}.note`}>
                <Input
                  value={ingredient.note}
                  onChange={(event) => onPatch({ note: event.target.value })}
                  placeholder="finely chopped"
                />
              </Field>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-3">
              <Toggle
                label="Scales with servings"
                checked={ingredient.scalable}
                onChange={(checked) => onPatch({ scalable: checked })}
              />
              <Toggle
                label="Optional"
                checked={ingredient.optional}
                onChange={(checked) => onPatch({ optional: checked })}
              />
              <RowActions label="ingredient" onInsert={onInsert} onRemove={onRemove} />
            </div>
          </div>
        </div>
      )}
    </SortableRow>
  );
}
