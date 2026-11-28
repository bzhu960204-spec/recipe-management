import { NavLink, useLocation } from 'react-router-dom';
import { Bookmark, Check, ChefHat, Clock, Star } from 'lucide-react';
import { Skeleton } from '@/components/ui/primitives';
import { imageSrc } from '@/lib/api';
import { formatMinutes } from '@/lib/quantity';
import { cn } from '@/lib/utils';
import type { RecipeSummary } from '@/lib/types';
import { MatchLine, RecipeList } from './RecipeList';

interface Props {
  recipes: RecipeSummary[];
  isLoading: boolean;
  selectedId?: number;
  selectable?: boolean;
  checkedIds?: Set<number>;
  newIds?: Set<number>;
  onToggle?: (id: number) => void;
}

/** Cover-first cards. Columns come from the container's own width, so the same grid suits any column. */
export function RecipeGrid({ recipes, isLoading, selectedId, selectable, checkedIds, newIds, onToggle }: Props) {
  const { search } = useLocation();

  if (isLoading) {
    return (
      <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-3 p-3">
        {Array.from({ length: 8 }).map((_, index) => (
          <Skeleton key={index} className="aspect-[4/3] rounded-[var(--radius-card)]" />
        ))}
      </div>
    );
  }
  // The list already has the empty state (and its wording); no need for a second one.
  if (recipes.length === 0) return <RecipeList recipes={recipes} isLoading={false} />;

  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-3 p-3">
      {recipes.map((recipe) => {
        const cover = imageSrc(recipe.imageKey, recipe.imageUrl);
        const checked = checkedIds?.has(recipe.id) ?? false;
        const card = (
          <>
            <span className="relative block aspect-[4/3] overflow-hidden rounded-[calc(var(--radius-card)-4px)] bg-muted">
              {cover ? (
                <img src={cover} alt="" loading="lazy" className="size-full object-cover" />
              ) : (
                <span className="grid size-full place-items-center text-muted-foreground">
                  <ChefHat className="size-6" />
                </span>
              )}
              {selectable && (
                <span
                  className={cn(
                    'absolute right-1.5 top-1.5 grid size-5 place-items-center rounded-[6px] border shadow-sm',
                    checked ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card/90',
                  )}
                >
                  {checked && <Check className="size-3.5" />}
                </span>
              )}
              {newIds?.has(recipe.id) && (
                <span className="absolute left-1.5 top-1.5 rounded-full bg-primary px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-primary-foreground">
                  New
                </span>
              )}
            </span>
            <span className="mt-2 line-clamp-2 text-sm font-semibold leading-snug">{recipe.title}</span>
            <span className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
              {recipe.totalMinutes ? (
                <span className="inline-flex items-center gap-1">
                  <Clock className="size-3" />
                  {formatMinutes(recipe.totalMinutes)}
                </span>
              ) : null}
              <span className="ml-auto flex items-center gap-1">
                {recipe.wantToCook && (
                  <Bookmark className="size-3.5 fill-current text-primary" aria-label="Want to cook" />
                )}
                {recipe.favorite && <Star className="size-3.5 fill-current text-primary" aria-label="Favourite" />}
              </span>
            </span>
            {recipe.matchedCount !== undefined && <MatchLine recipe={recipe} />}
          </>
        );

        const className = cn(
          'block h-full rounded-[var(--radius-card)] p-1.5 text-left transition-colors',
          selectable
            ? checked
              ? 'bg-accent text-accent-foreground'
              : 'hover:bg-muted'
            : recipe.id === selectedId
              ? 'bg-accent text-accent-foreground'
              : 'hover:bg-muted',
        );

        return (
          <li key={recipe.id} className="min-w-0">
            {selectable ? (
              <button
                type="button"
                onClick={() => onToggle?.(recipe.id)}
                aria-pressed={checked}
                className={cn(className, 'w-full')}
              >
                {card}
              </button>
            ) : (
              <NavLink to={{ pathname: `/recipes/${recipe.id}`, search }} className={className}>
                {card}
              </NavLink>
            )}
          </li>
        );
      })}
    </ul>
  );
}
