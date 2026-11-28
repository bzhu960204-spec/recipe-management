import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { formatAmount, formatServings } from '@/lib/quantity';
import type { RecipeDetail } from '@/lib/types';
import { useUnitSystem } from '@/stores/units';
import { useAddRecipeToShopping } from './queries';

interface Props {
  recipe: RecipeDetail;
  /** The servings the detail page is showing; amounts are added at this scale. */
  servings: number;
  factor: number;
  onClose: () => void;
}

/** Pick which ingredients go on the shopping list; optional ones start unticked. */
export function AddToListDialog({ recipe, servings, factor, onClose }: Props) {
  const [chosen, setChosen] = useState<Set<number>>(
    () => new Set(recipe.ingredients.filter((ingredient) => !ingredient.optional).map((ingredient) => ingredient.id)),
  );
  const add = useAddRecipeToShopping();
  const system = useUnitSystem();
  const navigate = useNavigate();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !add.isPending) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, add.isPending]);

  function toggle(id: number) {
    setChosen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function confirm() {
    add.mutate(
      { recipeId: recipe.id, servings: recipe.baseServings ? servings : null, ingredientIds: [...chosen] },
      {
        onSuccess: ({ added, merged }) => {
          const total = added + merged;
          toast.success(
            `Added ${total} ${total === 1 ? 'item' : 'items'}${merged > 0 ? `, ${merged} merged with the list` : ''}`,
            { action: { label: 'View list', onClick: () => navigate('/shopping') } },
          );
          onClose();
        },
        onError: (cause) => toast.error(cause instanceof Error ? cause.message : 'Could not add to the list.'),
      },
    );
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Add to shopping list"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !add.isPending) onClose();
      }}
    >
      <div className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-[var(--radius-card)] border border-border bg-card shadow-lg">
        <header className="flex items-start gap-3 px-5 pt-5">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold">Add to shopping list</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {recipe.baseServings
                ? `Amounts for ${formatServings(servings)} ${recipe.servingUnit ?? 'servings'}.`
                : 'Amounts as written in the recipe.'}{' '}
              <Link to="/shopping" className="underline underline-offset-2">
                Open the list
              </Link>
            </p>
          </div>
          <Button type="button" variant="ghost" size="icon" aria-label="Close" onClick={onClose}>
            <X />
          </Button>
        </header>

        <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto scrollbar-thin p-5">
          {recipe.ingredients.map((ingredient) => {
            const amount = formatAmount(ingredient, factor, system);
            return (
              <li key={ingredient.id}>
                <label className="flex cursor-pointer items-center gap-3 rounded-[var(--radius-control)] px-2 py-1.5 hover:bg-muted">
                  <input
                    type="checkbox"
                    checked={chosen.has(ingredient.id)}
                    onChange={() => toggle(ingredient.id)}
                    className="size-4 accent-[var(--kl-primary)]"
                  />
                  <span className="min-w-0 flex-1 text-sm">
                    {amount && <span className="mr-1.5 font-semibold tabular-nums">{amount}</span>}
                    {ingredient.name}
                    {ingredient.optional && <span className="ml-1.5 text-xs text-muted-foreground">optional</span>}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>

        <footer className="flex justify-end gap-2 border-t border-border px-5 py-3">
          <Button type="button" variant="outline" onClick={onClose} disabled={add.isPending}>
            Cancel
          </Button>
          <Button type="button" variant="primary" onClick={confirm} disabled={add.isPending || chosen.size === 0}>
            {add.isPending ? 'Adding…' : `Add ${chosen.size}`}
          </Button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
