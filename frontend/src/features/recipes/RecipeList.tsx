import { NavLink, useLocation } from 'react-router-dom';
import { Bookmark, Check, ChefHat, Clock, Settings2, Star } from 'lucide-react';
import { Chip, Skeleton } from '@/components/ui/primitives';
import { imageSrc } from '@/lib/api';
import { cookedTimes } from '@/lib/cookLog';
import { formatMinutes } from '@/lib/quantity';
import { cn } from '@/lib/utils';
import type { RecipeSummary } from '@/lib/types';

interface Props {
  recipes: RecipeSummary[];
  isLoading: boolean;
  selectedId?: number;
  /** When set, rows toggle a checkbox instead of navigating. */
  selectable?: boolean;
  checkedIds?: Set<number>;
  /** Just imported; marked with a "New" badge. */
  newIds?: Set<number>;
  onToggle?: (id: number) => void;
}

export function RecipeList({ recipes, isLoading, selectedId, selectable, checkedIds, newIds, onToggle }: Props) {
  const { search } = useLocation();

  if (isLoading) {
    return (
      <ul className="space-y-1 p-2">
        {Array.from({ length: 8 }).map((_, index) => (
          <li key={index} className="flex gap-3 p-2">
            <Skeleton className="size-14 shrink-0" />
            <div className="flex-1 space-y-2 py-1">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          </li>
        ))}
      </ul>
    );
  }

  if (recipes.length === 0) {
    return (
      <div className="grid place-items-center px-6 py-16 text-center">
        <ChefHat className="mb-3 size-8 text-muted-foreground" />
        <p className="font-medium">No recipes here yet</p>
        <p className="mt-1 text-sm text-muted-foreground">Import some JSON or adjust your filters to see results.</p>
      </div>
    );
  }

  return (
    <ul className="p-2">
      {recipes.map((recipe) => {
        const thumbnail = imageSrc(recipe.imageKey, recipe.imageUrl);
        const checked = checkedIds?.has(recipe.id) ?? false;
        const inner = (
          <>
            {selectable && (
              <span
                className={cn(
                  'mt-4 grid size-5 shrink-0 place-items-center rounded-[6px] border transition-colors',
                  checked ? 'border-primary bg-primary text-primary-foreground' : 'border-border',
                )}
              >
                {checked && <Check className="size-3.5" />}
              </span>
            )}
            {thumbnail ? (
              <img
                src={thumbnail}
                alt=""
                loading="lazy"
                className="size-14 shrink-0 rounded-[calc(var(--radius-card)-4px)] object-cover"
              />
            ) : (
              <span className="grid size-14 shrink-0 place-items-center rounded-[calc(var(--radius-card)-4px)] bg-muted text-muted-foreground">
                <ChefHat className="size-5" />
              </span>
            )}

            <span className="min-w-0 flex-1 py-0.5">
              <span className="flex items-start gap-1">
                <span className="line-clamp-2 flex-1 text-sm font-semibold leading-snug">{recipe.title}</span>
                {newIds?.has(recipe.id) && (
                  <span className="shrink-0 rounded-full bg-primary px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-primary-foreground">
                    New
                  </span>
                )}
                {recipe.wantToCook && (
                  <Bookmark className="mt-0.5 size-3.5 shrink-0 fill-current text-primary" aria-label="Want to cook" />
                )}
                {recipe.favorite && <Star className="mt-0.5 size-3.5 shrink-0 fill-current text-primary" />}
              </span>

              <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                {recipe.category && (
                  <span className="max-w-[8rem] truncate rounded-full bg-muted px-1.5 py-px text-[11px]">
                    {recipe.category.name}
                  </span>
                )}
                {recipe.sourceName && <span className="truncate">{recipe.sourceName}</span>}
                {recipe.totalMinutes ? (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="size-3" />
                    {formatMinutes(recipe.totalMinutes)}
                  </span>
                ) : null}
                {recipe.difficulty && <span className="capitalize">{recipe.difficulty.toLowerCase()}</span>}
                {recipe.cookCount > 0 && <span>{cookedTimes(recipe.cookCount)}</span>}
              </span>
              {recipe.matchedCount !== undefined && <MatchLine recipe={recipe} />}
            </span>
          </>
        );

        return (
          <li key={recipe.id}>
            {selectable ? (
              <button
                type="button"
                onClick={() => onToggle?.(recipe.id)}
                aria-pressed={checked}
                className={cn(
                  'flex w-full gap-3 rounded-[var(--radius-card)] p-2 text-left transition-colors',
                  checked ? 'bg-accent text-accent-foreground' : 'hover:bg-muted',
                )}
              >
                {inner}
              </button>
            ) : (
              <NavLink
                to={{ pathname: `/recipes/${recipe.id}`, search }}
                className={cn(
                  'flex gap-3 rounded-[var(--radius-card)] p-2 transition-colors',
                  recipe.id === selectedId ? 'bg-accent text-accent-foreground' : 'hover:bg-muted',
                )}
              >
                {inner}
              </NavLink>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** "✓ 3 · missing 2: soy sauce, starch" when searching by ingredients on hand. */
export function MatchLine({ recipe }: { recipe: RecipeSummary }) {
  const missing = recipe.missingCount ?? 0;
  const names = recipe.missing ?? [];
  const more = missing - names.length;
  return (
    <span className="mt-1 block text-xs">
      <span className="font-semibold text-primary">✓ {recipe.matchedCount}</span>
      <span className="text-muted-foreground">
        {missing === 0
          ? ' · nothing missing'
          : ` · missing ${missing}: ${names.join(', ')}${more > 0 ? ` +${more}` : ''}`}
      </span>
    </span>
  );
}

export function CategoryFilterRow({
  categories,
  activeSlug,
  onSelect,
  onManage,
}: {
  categories: Array<{ id: number; name: string; slug: string; recipeCount: number }>;
  activeSlug?: string;
  onSelect: (slug?: string) => void;
  onManage: () => void;
}) {
  return (
    <div className="flex gap-1.5 overflow-x-auto scrollbar-thin px-3 pb-2 lg:hidden">
      <button type="button" onClick={() => onSelect(undefined)}>
        <Chip active={!activeSlug}>All</Chip>
      </button>
      {categories.map((category) => (
        <button key={category.id} type="button" onClick={() => onSelect(category.slug)} className="shrink-0">
          <Chip active={activeSlug === category.slug}>
            {category.name}
            <span className="opacity-60">{category.recipeCount}</span>
          </Chip>
        </button>
      ))}
      <button type="button" onClick={onManage} className="shrink-0" aria-label="Manage categories">
        <Chip>
          <Settings2 />
          Manage
        </Chip>
      </button>
    </div>
  );
}
