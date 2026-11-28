import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ChefHat, GitMerge, GripVertical, ImagePlus, Pencil, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { ImageDropZone } from '@/components/ImageDropZone';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { imageSrc } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import type { Category } from '@/lib/types';
import { cn } from '@/lib/utils';
import {
  useDeleteCategory,
  useMergeCategory,
  useRenameCategory,
  useReorderCategories,
  useUploadCategoryCover,
} from './queries';

interface Props {
  categories: Category[];
  onClose: () => void;
  /** Called with the slug of a category that no longer exists, so an active filter on it can be cleared. */
  onRemoved?: (slug: string) => void;
}

/** Every category action in one place, with real buttons instead of hover-only ones, so it works on touch. */
export function ManageCategoriesDialog({ categories, onClose, onRemoved }: Props) {
  const reorder = useReorderCategories();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Escape inside a rename box cancels the rename, not the dialog.
      if (event.key === 'Escape' && !(event.target instanceof HTMLInputElement)) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = categories.findIndex((category) => category.id === active.id);
    const to = categories.findIndex((category) => category.id === over.id);
    if (from === -1 || to === -1) return;
    reorder.mutate(arrayMove(categories, from, to), {
      onError: () => toast.error('Could not save the new order.'),
    });
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Manage categories"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-[var(--radius-card)] border border-border bg-card shadow-lg">
        <header className="flex items-start gap-3 px-5 pt-5">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold">Manage categories</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Drag the handle to reorder.</p>
          </div>
          <Button type="button" variant="ghost" size="icon" aria-label="Close" onClick={onClose}>
            <X />
          </Button>
        </header>

        <div className="@container min-h-0 flex-1 overflow-y-auto scrollbar-thin p-5">
          {categories.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No categories yet.</p>
          ) : (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext items={categories.map((category) => category.id)} strategy={verticalListSortingStrategy}>
                <ul className="space-y-2">
                  {categories.map((category) => (
                    <CategoryRow key={category.id} category={category} others={categories} onRemoved={onRemoved} />
                  ))}
                </ul>
              </SortableContext>
            </DndContext>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

type Mode = { kind: 'idle' } | { kind: 'rename'; name: string } | { kind: 'merge'; targetId: number | null };

function CategoryRow({
  category,
  others,
  onRemoved,
}: {
  category: Category;
  others: Category[];
  onRemoved?: (slug: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: category.id });
  const rename = useRenameCategory();
  const merge = useMergeCategory();
  const remove = useDeleteCategory();
  const uploadCover = useUploadCategoryCover();
  const [mode, setMode] = useState<Mode>({ kind: 'idle' });

  const targets = others.filter((other) => other.id !== category.id);
  const cover = imageSrc(category.coverImageKey, null);
  // Same check the server makes (names compare without case), so a clash can be offered as a merge instead.
  const clash =
    mode.kind === 'rename'
      ? targets.find((other) => other.name.trim().toLowerCase() === mode.name.trim().toLowerCase())
      : undefined;

  function saveName() {
    if (mode.kind !== 'rename') return;
    const name = mode.name.trim();
    if (!name || name === category.name || clash) {
      if (!clash) setMode({ kind: 'idle' });
      return;
    }
    rename.mutate(
      { id: category.id, name },
      {
        onSuccess: () => setMode({ kind: 'idle' }),
        onError: (cause) => toast.error(cause instanceof Error ? cause.message : 'Could not rename the category.'),
      },
    );
  }

  async function mergeInto(target: Category) {
    const ok = await confirmAction({
      title: `Merge "${category.name}" into "${target.name}"?`,
      description: `${category.recipeCount} recipe(s) move to "${target.name}" and "${category.name}" is removed.`,
      confirmLabel: 'Merge',
    });
    if (!ok) return;
    merge.mutate(
      { id: category.id, targetId: target.id },
      {
        onSuccess: () => {
          toast.success(`Merged into "${target.name}"`);
          onRemoved?.(category.slug);
        },
        onError: (cause) => toast.error(cause instanceof Error ? cause.message : 'Could not merge.'),
      },
    );
  }

  async function confirmDelete() {
    const ok = await confirmAction({
      title: `Delete category "${category.name}"?`,
      description:
        category.recipeCount > 0
          ? `${category.recipeCount} recipe(s) will become uncategorised, but the recipes stay.`
          : undefined,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    remove.mutate(category.id, {
      onSuccess: () => onRemoved?.(category.slug),
      onError: () => toast.error('Could not delete the category.'),
    });
  }

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'rounded-[var(--radius-card)] border border-border bg-surface-raised p-2',
        isDragging && 'relative z-10 shadow-lg',
      )}
    >
      <ImageDropZone
        className="flex flex-wrap items-center gap-2"
        disabled={uploadCover.isPending}
        onFile={(file) =>
          uploadCover.mutate(
            { id: category.id, file },
            { onError: (error) => toast.error(error instanceof Error ? error.message : 'Could not upload the cover.') },
          )
        }
      >
        {({ openPicker }) => (
          <>
            <button
              type="button"
              className="shrink-0 cursor-grab touch-none rounded p-1 text-muted-foreground hover:text-foreground active:cursor-grabbing"
              aria-label={`Drag to reorder ${category.name}`}
              {...attributes}
              {...listeners}
            >
              <GripVertical className="size-4" />
            </button>
            {cover ? (
              <img src={cover} alt="" className="size-10 shrink-0 rounded-[var(--radius-control)] object-cover" />
            ) : (
              <span className="grid size-10 shrink-0 place-items-center rounded-[var(--radius-control)] bg-muted text-muted-foreground">
                <ChefHat className="size-4" />
              </span>
            )}

            {mode.kind === 'rename' ? (
              <Input
                autoFocus
                aria-label={`New name for ${category.name}`}
                className="h-9 min-w-0 flex-1"
                value={mode.name}
                onChange={(event) => setMode({ kind: 'rename', name: event.target.value })}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') saveName();
                  if (event.key === 'Escape') setMode({ kind: 'idle' });
                }}
                onBlur={() => {
                  if (!clash) saveName();
                }}
              />
            ) : (
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{category.name}</span>
                <span className="text-xs text-muted-foreground">
                  {category.recipeCount} {category.recipeCount === 1 ? 'recipe' : 'recipes'}
                </span>
              </span>
            )}

            <span className="ml-auto flex shrink-0 items-center gap-0.5">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Rename ${category.name}`}
                onClick={() => setMode({ kind: 'rename', name: category.name })}
              >
                <Pencil />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Merge ${category.name} into another category`}
                disabled={targets.length === 0}
                onClick={() => setMode(mode.kind === 'merge' ? { kind: 'idle' } : { kind: 'merge', targetId: null })}
              >
                <GitMerge />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Set cover image for ${category.name}`}
                onClick={openPicker}
              >
                <ImagePlus />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Delete category ${category.name}`}
                className="text-destructive hover:bg-destructive/10"
                onClick={() => void confirmDelete()}
              >
                <Trash2 />
              </Button>
            </span>
          </>
        )}
      </ImageDropZone>

      {clash && (
        <div className="mt-2 flex flex-wrap items-center gap-2 px-1 text-xs">
          <span className="min-w-0 flex-1">“{clash.name}” already exists. Merge into it instead?</span>
          <Button type="button" size="sm" variant="primary" onClick={() => void mergeInto(clash)}>
            Merge
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setMode({ kind: 'idle' })}>
            Cancel
          </Button>
        </div>
      )}

      {mode.kind === 'merge' && (
        <div className="mt-2 flex flex-wrap items-center gap-2 px-1">
          <Select
            aria-label={`Merge ${category.name} into`}
            className="h-9 min-w-0 flex-1"
            value={mode.targetId ?? ''}
            onChange={(event) => setMode({ kind: 'merge', targetId: Number(event.target.value) || null })}
          >
            <option value="">Merge into…</option>
            {targets.map((target) => (
              <option key={target.id} value={target.id}>
                {target.name}
              </option>
            ))}
          </Select>
          <Button
            type="button"
            size="sm"
            variant="primary"
            disabled={mode.targetId === null || merge.isPending}
            onClick={() => {
              const target = targets.find((other) => other.id === mode.targetId);
              if (target) void mergeInto(target);
            }}
          >
            Merge
          </Button>
        </div>
      )}
    </li>
  );
}
