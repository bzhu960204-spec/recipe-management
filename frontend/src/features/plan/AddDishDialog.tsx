import { useEffect, useState } from 'react';
import { ChefHat, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { imageSrc } from '@/lib/api';
import { SLOT_LABELS, shortDay } from '@/lib/mealPlan';
import { formatMinutes } from '@/lib/quantity';
import type { MealSlot, RecipeSummary } from '@/lib/types';
import { useRecipes } from '../recipes/queries';
import { PlanDialog } from './PlanDialog';
import { useAddPlanEntry } from './queries';

const SEARCH_DEBOUNCE_MS = 250;
const SHORTLIST = 6;
const QUICK_NOTES = ['Leftovers', 'Takeaway', 'Eating out'];

interface Props {
  date: string;
  slot: MealSlot;
  onClose: () => void;
}

/** Pick a recipe for a meal (search, want-to-cook, recently cooked) or type free text. */
export function AddDishDialog({ date, slot, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const add = useAddPlanEntry();

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query.trim()), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [query]);

  const results = useRecipes({ q: search || undefined });
  const wantToCook = useRecipes({ wantToCook: true });
  const recent = useRecipes({ sort: 'lastCookedOn,desc' });
  const first = (data: typeof results.data) => data?.pages[0]?.content ?? [];
  const recentlyCooked = first(recent.data)
    .filter((recipe) => recipe.cookCount > 0)
    .slice(0, SHORTLIST);

  function addDish(entry: { recipeId?: number; title?: string }) {
    add.mutate(
      { planDate: date, slot, ...entry },
      {
        onSuccess: onClose,
        onError: (cause) => toast.error(cause instanceof Error ? cause.message : 'Could not add that.'),
      },
    );
  }

  const note = query.trim();

  return (
    <PlanDialog
      title="Add to the plan"
      description={`${shortDay(date)} · ${SLOT_LABELS[slot]}`}
      busy={add.isPending}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (note) addDish({ title: note });
        }}
      >
        <Input
          autoFocus
          aria-label="Search recipes or type a note"
          placeholder="Search recipes, or type a note"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </form>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {note ? (
          <button
            type="button"
            onClick={() => addDish({ title: note })}
            disabled={add.isPending}
            className="inline-flex items-center gap-1 rounded-full bg-chip px-2.5 py-1 text-xs text-chip-foreground hover:bg-border"
          >
            <Plus className="size-3.5" />
            Add “{note}” as a note
          </button>
        ) : (
          QUICK_NOTES.map((text) => (
            <button
              key={text}
              type="button"
              onClick={() => addDish({ title: text })}
              disabled={add.isPending}
              className="rounded-full bg-chip px-2.5 py-1 text-xs text-chip-foreground hover:bg-border"
            >
              {text}
            </button>
          ))
        )}
      </div>

      {search ? (
        <RecipeSection
          title="Recipes"
          recipes={first(results.data)}
          loading={results.isLoading}
          empty="No recipe matches. Press Enter to add it as a note."
          onPick={(recipe) => addDish({ recipeId: recipe.id })}
        />
      ) : (
        <>
          <RecipeSection
            title="Want to cook"
            recipes={first(wantToCook.data).slice(0, SHORTLIST)}
            onPick={(recipe) => addDish({ recipeId: recipe.id })}
          />
          <RecipeSection
            title="Recently cooked"
            recipes={recentlyCooked}
            onPick={(recipe) => addDish({ recipeId: recipe.id })}
          />
          <RecipeSection
            title="All recipes"
            recipes={first(results.data)}
            loading={results.isLoading}
            empty="No recipes yet."
            onPick={(recipe) => addDish({ recipeId: recipe.id })}
          />
        </>
      )}
    </PlanDialog>
  );
}

function RecipeSection({
  title,
  recipes,
  loading = false,
  empty,
  onPick,
}: {
  title: string;
  recipes: RecipeSummary[];
  loading?: boolean;
  empty?: string;
  onPick: (recipe: RecipeSummary) => void;
}) {
  if (!loading && recipes.length === 0 && !empty) return null;
  return (
    <section className="mt-5">
      <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</h3>
      {loading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : recipes.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="space-y-0.5">
          {recipes.map((recipe) => {
            const image = imageSrc(recipe.imageKey, recipe.imageUrl);
            return (
              <li key={recipe.id}>
                <button
                  type="button"
                  onClick={() => onPick(recipe)}
                  className="flex w-full items-center gap-3 rounded-[var(--radius-control)] px-2 py-1.5 text-left hover:bg-muted"
                >
                  {image ? (
                    <img src={image} alt="" className="size-9 shrink-0 rounded object-cover" loading="lazy" />
                  ) : (
                    <span className="grid size-9 shrink-0 place-items-center rounded bg-muted text-muted-foreground">
                      <ChefHat className="size-4" />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{recipe.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {[
                        recipe.totalMinutes ? formatMinutes(recipe.totalMinutes) : null,
                        recipe.cookCount > 0 ? `cooked ${recipe.cookCount}×` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
