import { ChefHat, Settings2 } from 'lucide-react';
import { Skeleton } from '@/components/ui/primitives';
import { imageSrc } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { Category } from '@/lib/types';

interface Props {
  categories: Category[];
  isLoading: boolean;
  activeSlug?: string;
  totalCount: number;
  onSelect: (slug?: string) => void;
  /** Opens "Manage categories": rename, merge, reorder, covers and delete all live there. */
  onManage: () => void;
}

/** Folders, not tags: a dish belongs to exactly one category (or none). */
export function CategoryWall({ categories, isLoading, activeSlug, totalCount, onSelect, onManage }: Props) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-2 gap-2 p-3">
        {Array.from({ length: 8 }).map((_, index) => (
          <Skeleton key={index} className="aspect-[4/3] rounded-[var(--radius-card)]" />
        ))}
      </div>
    );
  }

  return (
    <div className="p-3">
      <div className="mb-2 flex gap-2">
        <button type="button" onClick={() => onSelect(undefined)} className="min-w-0 flex-1">
          <span
            className={cn(
              'flex items-center justify-between rounded-[var(--radius-card)] border px-3 py-2 text-sm font-medium transition-colors',
              activeSlug ? 'border-border bg-card hover:bg-muted' : 'border-primary bg-accent text-accent-foreground',
            )}
          >
            All recipes
            <span className="text-xs text-muted-foreground">{totalCount}</span>
          </span>
        </button>
        <button
          type="button"
          onClick={onManage}
          aria-label="Manage categories"
          title="Manage categories"
          className="grid shrink-0 place-items-center rounded-[var(--radius-card)] border border-border bg-card px-2.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <Settings2 className="size-4" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {categories.map((category) => {
          const cover = imageSrc(category.coverImageKey, null);
          const isActive = category.slug === activeSlug;
          return (
            <button
              key={category.id}
              type="button"
              onClick={() => onSelect(category.slug)}
              className={cn(
                'relative block aspect-[4/3] overflow-hidden rounded-[var(--radius-card)] border-2 transition-colors',
                isActive ? 'border-primary' : 'border-transparent hover:border-border',
              )}
            >
              {cover ? (
                <img src={cover} alt="" loading="lazy" className="size-full object-cover" />
              ) : (
                <span className="grid size-full place-items-center bg-muted text-muted-foreground">
                  <ChefHat className="size-6" />
                </span>
              )}
              <span className="pointer-events-none absolute inset-x-1.5 bottom-1.5 flex items-center justify-between gap-1 rounded-full bg-card/95 px-2.5 py-1 text-xs font-medium backdrop-blur">
                <span className="truncate">{category.name}</span>
                <span className="text-muted-foreground">{category.recipeCount}</span>
              </span>
            </button>
          );
        })}
      </div>

      {categories.length === 0 && (
        <p className="px-1 py-6 text-center text-sm text-muted-foreground">
          Categories appear here as soon as you import recipes.
        </p>
      )}
    </div>
  );
}
