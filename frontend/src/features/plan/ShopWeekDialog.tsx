import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShoppingCart } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { MEAL_SLOTS, SLOT_LABELS, shortDay } from '@/lib/mealPlan';
import { formatServings } from '@/lib/quantity';
import type { MealPlanEntry } from '@/lib/types';
import { PlanDialog } from './PlanDialog';
import { useAddPlanToShopping } from './queries';

interface Props {
  /** The week's entries; free text has nothing to buy and is left out. */
  entries: MealPlanEntry[];
  onClose: () => void;
}

/** Choose which planned dishes go on the shopping list. Dishes already added start unticked (decision M3). */
export function ShopWeekDialog({ entries, onClose }: Props) {
  const navigate = useNavigate();
  const dishes = entries
    .filter((entry) => entry.recipeId != null)
    .sort(
      (a, b) =>
        a.planDate.localeCompare(b.planDate) ||
        MEAL_SLOTS.indexOf(a.slot) - MEAL_SLOTS.indexOf(b.slot) ||
        a.sortOrder - b.sortOrder,
    );
  const [chosen, setChosen] = useState<Set<number>>(
    () => new Set(dishes.filter((entry) => !entry.shoppedAt).map((entry) => entry.id)),
  );
  const add = useAddPlanToShopping();
  const days = [...new Set(dishes.map((entry) => entry.planDate))];

  function toggle(ids: number[], on: boolean) {
    setChosen((current) => {
      const next = new Set(current);
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    });
  }

  function confirm() {
    add.mutate([...chosen], {
      onSuccess: ({ added, merged }) => {
        const total = added + merged;
        toast.success(
          `Added ${total} ${total === 1 ? 'item' : 'items'}${merged > 0 ? `, ${merged} merged with the list` : ''}`,
          { action: { label: 'View list', onClick: () => navigate('/shopping') } },
        );
        onClose();
      },
      onError: (cause) => toast.error(cause instanceof Error ? cause.message : 'Could not add to the list.'),
    });
  }

  return (
    <PlanDialog
      title="Add week to shopping list"
      description="Ingredients are added at each meal's servings and merged with what is already on the list."
      busy={add.isPending}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={add.isPending}>
            Cancel
          </Button>
          <Button type="button" variant="primary" onClick={confirm} disabled={add.isPending || chosen.size === 0}>
            {add.isPending ? 'Adding…' : `Add ${chosen.size} ${chosen.size === 1 ? 'dish' : 'dishes'}`}
          </Button>
        </>
      }
    >
      {dishes.length === 0 ? (
        <p className="text-sm text-muted-foreground">No recipes planned this week yet.</p>
      ) : (
        <div className="space-y-4">
          {days.map((day) => {
            const ofDay = dishes.filter((entry) => entry.planDate === day);
            const allOn = ofDay.every((entry) => chosen.has(entry.id));
            return (
              <section key={day}>
                <label className="mb-1 flex cursor-pointer items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={allOn}
                    onChange={() =>
                      toggle(
                        ofDay.map((entry) => entry.id),
                        !allOn,
                      )
                    }
                    className="size-4 accent-[var(--kl-primary)]"
                  />
                  {shortDay(day)}
                </label>
                <ul className="space-y-0.5 pl-6">
                  {ofDay.map((entry) => (
                    <li key={entry.id}>
                      <label className="flex cursor-pointer items-center gap-2 rounded-[var(--radius-control)] px-1 py-1 text-sm hover:bg-muted">
                        <input
                          type="checkbox"
                          checked={chosen.has(entry.id)}
                          onChange={() => toggle([entry.id], !chosen.has(entry.id))}
                          className="size-4 accent-[var(--kl-primary)]"
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {entry.title}
                          <span className="ml-1.5 text-xs text-muted-foreground">
                            {SLOT_LABELS[entry.slot]}
                            {entry.servings ? ` · ×${formatServings(entry.servings)}` : ''}
                          </span>
                        </span>
                        {entry.shoppedAt && (
                          <span className="flex items-center gap-1 text-xs text-muted-foreground" title="Already added">
                            <ShoppingCart className="size-3.5" />
                            added
                          </span>
                        )}
                      </label>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </PlanDialog>
  );
}
