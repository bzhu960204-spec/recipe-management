import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { localToday } from '@/lib/cookLog';
import { isValidIsoDate, MEAL_SLOTS, mondayOf, shortDay, SLOT_LABELS } from '@/lib/mealPlan';
import type { MealSlot, RecipeDetail } from '@/lib/types';
import { cn } from '@/lib/utils';
import { PlanDialog } from './PlanDialog';
import { useAddPlanEntry } from './queries';

interface Props {
  recipe: RecipeDetail;
  /** The servings the detail page is showing; the meal is planned at this size. */
  servings: number;
  onClose: () => void;
}

/** "Plan" on the detail page: put this recipe on a day and meal without leaving the page. */
export function AddToPlanDialog({ recipe, servings, onClose }: Props) {
  const navigate = useNavigate();
  const [date, setDate] = useState(localToday);
  const [slot, setSlot] = useState<MealSlot>('DINNER');
  const add = useAddPlanEntry();

  function confirm() {
    add.mutate(
      { planDate: date, slot, recipeId: recipe.id, servings: recipe.baseServings ? servings : null },
      {
        onSuccess: () => {
          toast.success(`Planned for ${shortDay(date)} · ${SLOT_LABELS[slot]}`, {
            action: { label: 'View plan', onClick: () => navigate(`/plan?week=${mondayOf(date)}`) },
          });
          onClose();
        },
        onError: (cause) => toast.error(cause instanceof Error ? cause.message : 'Could not plan it.'),
      },
    );
  }

  return (
    <PlanDialog
      title="Add to plan"
      description={recipe.title}
      busy={add.isPending}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={add.isPending}>
            Cancel
          </Button>
          <Button type="button" variant="primary" onClick={confirm} disabled={add.isPending || !isValidIsoDate(date)}>
            {add.isPending ? 'Adding…' : 'Add to plan'}
          </Button>
        </>
      }
    >
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-muted-foreground">Day</span>
        <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
      </label>
      <p className="mb-1 mt-4 text-xs font-medium text-muted-foreground">Meal</p>
      <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Meal">
        {MEAL_SLOTS.map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={slot === value}
            onClick={() => setSlot(value)}
            className={cn(
              'rounded-[var(--radius-control)] border px-2 py-2 text-sm',
              slot === value ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-muted',
            )}
          >
            {SLOT_LABELS[value]}
          </button>
        ))}
      </div>
      {recipe.baseServings ? (
        <p className="mt-4 text-xs text-muted-foreground">
          For {servings} {recipe.servingUnit ?? 'servings'}, as shown on the page. Tap the servings on the plan to
          change it.
        </p>
      ) : null}
    </PlanDialog>
  );
}
