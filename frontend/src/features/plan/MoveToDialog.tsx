import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { dayLabel, isValidIsoDate, MEAL_SLOTS, SLOT_LABELS, shortDay } from '@/lib/mealPlan';
import type { MealSlot } from '@/lib/types';
import { cn } from '@/lib/utils';
import { PlanDialog } from './PlanDialog';

interface Props {
  title: string;
  /** The week on screen, offered as one-tap choices. */
  days: string[];
  date: string;
  slot: MealSlot;
  onMove: (date: string, slot: MealSlot) => void;
  onClose: () => void;
}

/** "Move to…": the touch-friendly alternative to dragging, for phones and keyboards. */
export function MoveToDialog({ title, days, date: from, slot: fromSlot, onMove, onClose }: Props) {
  const [date, setDate] = useState(from);
  const [slot, setSlot] = useState<MealSlot>(fromSlot);
  const unchanged = date === from && slot === fromSlot;

  return (
    <PlanDialog
      title="Move to…"
      description={`${title} · now ${shortDay(from)}, ${SLOT_LABELS[fromSlot].toLowerCase()}`}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={unchanged || !isValidIsoDate(date)}
            onClick={() => onMove(date, slot)}
          >
            Move
          </Button>
        </>
      }
    >
      <p className="mb-2 text-xs font-medium text-muted-foreground">Day</p>
      <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Day">
        {days.map((day) => {
          const label = dayLabel(day);
          return (
            <button
              key={day}
              type="button"
              role="radio"
              aria-checked={date === day}
              aria-label={shortDay(day)}
              onClick={() => setDate(day)}
              className={cn(
                'rounded-[var(--radius-control)] border px-2 py-1.5 text-center text-xs',
                date === day ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-muted',
              )}
            >
              <span className="block font-semibold">{label.weekday}</span>
              {label.date}
            </button>
          );
        })}
      </div>
      <label className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
        Or another day
        <Input type="date" className="h-8 w-auto" value={date} onChange={(event) => setDate(event.target.value)} />
      </label>

      <p className="mb-2 mt-5 text-xs font-medium text-muted-foreground">Meal</p>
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
    </PlanDialog>
  );
}
