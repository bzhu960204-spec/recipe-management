import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  pointerWithin,
  rectIntersection,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from '@dnd-kit/core';
import { ChevronLeft, ChevronRight, CopyPlus, Plus, ShoppingCart } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/primitives';
import { CookLogDialog } from '@/features/cooklog/CookLogDialog';
import { localToday } from '@/lib/cookLog';
import {
  addDays,
  cellKey,
  cookDateFor,
  dayLabel,
  groupByCell,
  isValidIsoDate,
  MEAL_SLOTS,
  mondayOf,
  shortDay,
  SLOT_LABELS,
  weekDays,
  weekRangeLabel,
} from '@/lib/mealPlan';
import type { MealPlanEntry, MealSlot } from '@/lib/types';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { cn } from '@/lib/utils';
import { AddDishDialog } from './AddDishDialog';
import { MoveToDialog } from './MoveToDialog';
import { PlanEntryCard, type EntryActions } from './PlanEntryCard';
import { useCopyWeek, useDeletePlanEntry, usePlanWeek, useUpdatePlanEntry } from './queries';
import { ShopWeekDialog } from './ShopWeekDialog';

/** Below this the week is too cramped for seven columns; days stack as cards instead. */
const WIDE_MIN_PX = 720;
/** Below this the meal names turn sideways to leave the day columns more room. */
const ROOMY_MIN_PX = 1000;

interface DropTarget {
  date: string;
  slot: MealSlot;
  /** Present when dropped onto another dish: take its position. */
  index?: number;
}

/** Prefer the dish under the pointer (to drop in between), then the meal cell. */
const collide: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  const candidates = hits.length > 0 ? hits : rectIntersection(args);
  const dish = candidates.find((hit) => String(hit.id).startsWith('entry-'));
  if (dish) return [dish];
  return candidates.filter((hit) => String(hit.id).startsWith('cell-')).slice(0, 1);
};

export function PlanPage() {
  useDocumentTitle('Plan');
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const today = localToday();
  const thisWeek = mondayOf(today);
  const weekParam = params.get('week');
  const monday = isValidIsoDate(weekParam) ? mondayOf(weekParam) : thisWeek;
  const days = weekDays(monday);

  const { data: entries = [], isLoading } = usePlanWeek(monday);
  const cells = useMemo(() => groupByCell(entries), [entries]);
  const update = useUpdatePlanEntry(monday);
  const remove = useDeletePlanEntry(monday);
  const copyWeek = useCopyWeek();
  const [setRoot, width] = useWidth();

  const [adding, setAdding] = useState<{ date: string; slot: MealSlot } | null>(null);
  const [moving, setMoving] = useState<MealPlanEntry | null>(null);
  const [logging, setLogging] = useState<MealPlanEntry | null>(null);
  const [shopping, setShopping] = useState(false);

  function goToWeek(next: string) {
    setParams(next === thisWeek ? {} : { week: next }, { replace: true });
  }

  function move(entry: MealPlanEntry, date: string, slot: MealSlot, sortOrder?: number) {
    update.mutate(
      { id: entry.id, changes: { planDate: date, slot, sortOrder } },
      { onError: () => toast.error('Could not move the dish.') },
    );
  }

  const actions: EntryActions = {
    onOpen: (entry) => navigate(`/recipes/${entry.recipeId}`),
    onLog: setLogging,
    onMove: setMoving,
    onDelete: (entry) =>
      remove.mutate(entry.id, {
        onSuccess: () => toast(`Removed “${entry.title}”`),
        onError: () => toast.error('Could not remove the dish.'),
      }),
    onServings: (entry, servings) =>
      update.mutate({ id: entry.id, changes: { servings } }, { onError: () => toast.error('Could not save.') }),
  };

  function copyLastWeek() {
    copyWeek.mutate(
      { fromMonday: addDays(monday, -7), toMonday: monday },
      {
        onSuccess: ({ copied, skipped }) => {
          if (copied === 0 && skipped === 0) toast('The week before has nothing planned.');
          else {
            toast.success(
              `Copied ${copied} ${copied === 1 ? 'dish' : 'dishes'}` +
                (skipped > 0 ? `; ${skipped} skipped where a meal was already planned` : ''),
            );
          }
        },
        onError: (cause) => toast.error(cause instanceof Error ? cause.message : 'Could not copy the week.'),
      },
    );
  }

  const toShop = entries.filter((entry) => entry.recipeId != null && !entry.shoppedAt).length;

  return (
    <div ref={setRoot} className="h-full overflow-y-auto scrollbar-thin">
      <div className="mx-auto max-w-[1400px] px-4 py-6 md:px-6">
        <header className="flex flex-wrap items-center gap-2">
          <h1 className="mr-auto text-2xl font-bold">Plan</h1>
          <Button variant="outline" size="sm" onClick={copyLastWeek} disabled={copyWeek.isPending}>
            <CopyPlus />
            Copy last week
          </Button>
          <Button variant="primary" size="sm" onClick={() => setShopping(true)}>
            <ShoppingCart />
            Add week to shopping list
            {toShop > 0 && (
              <span className="rounded-full bg-primary-foreground/20 px-1.5 text-xs tabular-nums">{toShop}</span>
            )}
          </Button>
        </header>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label="Previous week"
            onClick={() => goToWeek(addDays(monday, -7))}
          >
            <ChevronLeft />
          </Button>
          <Button variant="outline" size="sm" onClick={() => goToWeek(thisWeek)} disabled={monday === thisWeek}>
            This week
          </Button>
          <Button variant="outline" size="icon" aria-label="Next week" onClick={() => goToWeek(addDays(monday, 7))}>
            <ChevronRight />
          </Button>
          <span className="ml-1 text-sm font-medium" aria-live="polite">
            {weekRangeLabel(monday)}
          </span>
        </div>

        <div className="mt-5">
          {width === 0 ? null : isLoading ? (
            <Skeleton className="h-96 w-full" />
          ) : width >= WIDE_MIN_PX ? (
            <WeekGrid
              days={days}
              today={today}
              cells={cells}
              actions={actions}
              onAdd={(date, slot) => setAdding({ date, slot })}
              onDrop={move}
              compact={width < ROOMY_MIN_PX}
            />
          ) : (
            <DayCards
              days={days}
              today={today}
              cells={cells}
              actions={actions}
              onAdd={(date, slot) => setAdding({ date, slot })}
            />
          )}
        </div>
      </div>

      {adding && <AddDishDialog date={adding.date} slot={adding.slot} onClose={() => setAdding(null)} />}
      {moving && (
        <MoveToDialog
          title={moving.title}
          days={days}
          date={moving.planDate}
          slot={moving.slot}
          onClose={() => setMoving(null)}
          onMove={(date, slot) => {
            move(moving, date, slot);
            if (!days.includes(date)) toast(`Moved to ${shortDay(date)} · ${SLOT_LABELS[slot]}`);
            setMoving(null);
          }}
        />
      )}
      {logging?.recipeId != null && (
        <CookLogDialog
          recipeId={logging.recipeId}
          defaults={{ cookedOn: cookDateFor(logging.planDate, today), servings: logging.servings }}
          onClose={() => setLogging(null)}
          onSaved={(log) =>
            update.mutate(
              { id: logging.id, changes: { cookLogId: log.id } },
              { onError: () => toast.error('The cook was logged, but the plan could not be marked as done.') },
            )
          }
        />
      )}
      {shopping && <ShopWeekDialog entries={entries} onClose={() => setShopping(false)} />}
    </div>
  );
}

/** Measures an element; 0 until the first measurement. */
function useWidth() {
  const [node, setNode] = useState<HTMLElement | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);
  return [setNode, width] as const;
}

interface LayoutProps {
  days: string[];
  today: string;
  cells: Map<string, MealPlanEntry[]>;
  actions: EntryActions;
  onAdd: (date: string, slot: MealSlot) => void;
}

/** Wide screens: seven columns by three meals; dishes drag between meals. */
function WeekGrid({
  days,
  today,
  cells,
  actions,
  onAdd,
  onDrop,
  compact,
}: LayoutProps & {
  onDrop: (entry: MealPlanEntry, date: string, slot: MealSlot, sortOrder?: number) => void;
  compact: boolean;
}) {
  // Touch needs a long press, so a finger can still scroll the page on a tablet.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
  );
  const [active, setActive] = useState<MealPlanEntry | null>(null);

  function handleDragEnd({ active: dragged, over }: DragEndEvent) {
    setActive(null);
    const entry = dragged.data.current?.entry as MealPlanEntry | undefined;
    const target = over?.data.current as DropTarget | undefined;
    if (!entry || !target || over?.id === `entry-${entry.id}`) return;
    const cell = cells.get(cellKey(target.date, target.slot)) ?? [];
    const sameMeal = target.date === entry.planDate && target.slot === entry.slot;
    const position = target.index ?? (sameMeal ? cell.length - 1 : undefined);
    if (sameMeal && position === cell.findIndex((candidate) => candidate.id === entry.id)) return;
    onDrop(entry, target.date, target.slot, position);
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collide}
      onDragStart={({ active: dragged }) => setActive((dragged.data.current?.entry as MealPlanEntry) ?? null)}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActive(null)}
    >
      <div
        className="grid gap-px overflow-hidden rounded-[var(--radius-card)] border border-border bg-border"
        style={{ gridTemplateColumns: `${compact ? '1.75rem' : '5.5rem'} repeat(7, minmax(0, 1fr))` }}
      >
        <div className="bg-card" />
        {days.map((day) => {
          const label = dayLabel(day);
          return (
            <div
              key={day}
              className={cn('bg-card px-2 py-2 text-center', day === today && 'bg-primary text-primary-foreground')}
              aria-current={day === today ? 'date' : undefined}
            >
              <span className="block text-xs font-semibold uppercase tracking-wider">{label.weekday}</span>
              <span className="text-sm">{label.date}</span>
            </div>
          );
        })}
        {MEAL_SLOTS.map((slot) => (
          <Fragment key={slot}>
            <div
              className={cn(
                'bg-card py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground',
                compact ? 'rotate-180 px-1 text-right [writing-mode:vertical-rl]' : 'px-2',
              )}
            >
              {SLOT_LABELS[slot]}
            </div>
            {days.map((day) => (
              <DropCell
                key={day}
                date={day}
                slot={slot}
                today={day === today}
                entries={cells.get(cellKey(day, slot)) ?? []}
                actions={actions}
                onAdd={onAdd}
              />
            ))}
          </Fragment>
        ))}
      </div>
      <DragOverlay dropAnimation={null}>
        {active ? <PlanEntryCard entry={active} dragging {...actions} /> : null}
      </DragOverlay>
    </DndContext>
  );
}

function DropCell({
  date,
  slot,
  today,
  entries,
  actions,
  onAdd,
}: {
  date: string;
  slot: MealSlot;
  today: boolean;
  entries: MealPlanEntry[];
  actions: EntryActions;
  onAdd: (date: string, slot: MealSlot) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `cell-${cellKey(date, slot)}`, data: { date, slot } });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        'flex min-h-24 flex-col gap-1.5 bg-card p-1.5 transition-colors',
        today && 'bg-accent/40',
        isOver && 'bg-accent',
      )}
    >
      {entries.map((entry, index) => (
        <DraggableEntry key={entry.id} entry={entry} index={index} actions={actions} />
      ))}
      <AddButton date={date} slot={slot} onAdd={onAdd} compact={entries.length > 0} />
    </div>
  );
}

function DraggableEntry({ entry, index, actions }: { entry: MealPlanEntry; index: number; actions: EntryActions }) {
  const drag = useDraggable({ id: `drag-${entry.id}`, data: { entry } });
  const drop = useDroppable({
    id: `entry-${entry.id}`,
    data: { date: entry.planDate, slot: entry.slot, index } satisfies DropTarget,
  });
  return (
    <PlanEntryCard
      ref={(node) => {
        drag.setNodeRef(node);
        drop.setNodeRef(node);
      }}
      entry={entry}
      {...actions}
      {...drag.listeners}
      className={cn(
        'cursor-grab touch-manipulation',
        drag.isDragging && 'opacity-40',
        drop.isOver && !drag.isDragging && 'ring-2 ring-primary/60',
      )}
    />
  );
}

function AddButton({
  date,
  slot,
  onAdd,
  compact = false,
}: {
  date: string;
  slot: MealSlot;
  onAdd: (date: string, slot: MealSlot) => void;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={() => onAdd(date, slot)}
      aria-label={`Add to ${shortDay(date)} ${SLOT_LABELS[slot].toLowerCase()}`}
      className={cn(
        'flex items-center justify-center gap-1 rounded-[min(var(--radius-control),0.5rem)] text-xs text-muted-foreground hover:bg-muted hover:text-foreground',
        compact ? 'h-6' : 'min-h-9 flex-1 border border-dashed border-border',
      )}
    >
      <Plus className="size-3.5" />
    </button>
  );
}

/** Narrow screens: one card per day, a date strip on top to jump between them; moving is "Move to…". */
function DayCards({ days, today, cells, actions, onAdd }: LayoutProps) {
  const cards = useRef(new Map<string, HTMLElement>());
  const strip = useRef<HTMLElement>(null);

  // Scrolls only the page's own scroller: scrollIntoView would also shift the app shell's clipped <main>.
  function jumpTo(day: string) {
    const card = cards.current.get(day);
    const scroller = card?.closest<HTMLElement>('.overflow-y-auto');
    if (!card || !scroller) return;
    const offset = card.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    const top = scroller.scrollTop + offset - (strip.current?.offsetHeight ?? 0) - 8;
    scroller.scrollTo({ top, behavior: 'smooth' });
  }

  return (
    <>
      <nav
        ref={strip}
        className="sticky top-0 z-10 -mx-4 grid grid-cols-7 gap-1 bg-background px-4 pb-2 pt-1"
        aria-label="Days of the week"
      >
        {days.map((day) => {
          const label = dayLabel(day);
          return (
            <button
              key={day}
              type="button"
              onClick={() => jumpTo(day)}
              className={cn(
                'rounded-[var(--radius-control)] py-1.5 text-center text-xs',
                day === today ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground',
              )}
            >
              <span className="block font-semibold">{label.weekday}</span>
              {label.date.split(' ')[0]}
            </button>
          );
        })}
      </nav>

      <div className="space-y-3">
        {days.map((day) => (
          <section
            key={day}
            ref={(node) => {
              if (node) cards.current.set(day, node);
              else cards.current.delete(day);
            }}
            className={cn(
              'overflow-hidden rounded-[var(--radius-card)] border border-border bg-card',
              day === today && 'border-primary',
            )}
            aria-current={day === today ? 'date' : undefined}
          >
            <h2
              className={cn(
                'px-3 py-2 text-sm font-semibold',
                day === today ? 'bg-primary text-primary-foreground' : 'bg-muted',
              )}
            >
              {shortDay(day)}
              {day === today && <span className="ml-2 text-xs font-normal">Today</span>}
            </h2>
            {MEAL_SLOTS.map((slot) => {
              const meal = cells.get(cellKey(day, slot)) ?? [];
              return (
                <div key={slot} className="flex gap-3 border-t border-border px-3 py-2 first-of-type:border-t-0">
                  <span className="w-[4.5rem] shrink-0 pt-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {SLOT_LABELS[slot]}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    {meal.map((entry) => (
                      <PlanEntryCard key={entry.id} entry={entry} {...actions} />
                    ))}
                    <AddButton date={day} slot={slot} onAdd={onAdd} compact={meal.length > 0} />
                  </div>
                </div>
              );
            })}
          </section>
        ))}
      </div>
    </>
  );
}
