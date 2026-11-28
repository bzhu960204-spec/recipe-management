import { useEffect, useRef } from 'react';
import type { CookTimer } from '@/lib/cookSession';
import type { Ingredient, Step } from '@/lib/types';
import { StepCard } from './StepCard';
import { useSwipe } from './useSwipe';

interface Props {
  steps: Step[];
  ingredientsById: Map<number, Ingredient>;
  factor: number;
  currentStepId: number | null;
  doneStepIds: number[];
  timers: CookTimer[];
  now: number;
  onSelect: (stepId: number) => void;
  onToggleDone: (stepId: number) => void;
  onTimer: (step: Step) => void;
  onVideo?: (seconds: number) => void;
  onPrevious: () => void;
  onNext: () => void;
}

/** Cook Mode's scrollable method: the whole list stays visible, the current step is highlighted. */
export function StepList({
  steps,
  ingredientsById,
  factor,
  currentStepId,
  doneStepIds,
  timers,
  now,
  onSelect,
  onToggleDone,
  onTimer,
  onVideo,
  onPrevious,
  onNext,
}: Props) {
  const scroller = useRef<HTMLOListElement>(null);
  const items = useRef(new Map<number, HTMLLIElement>());
  const suppressClick = useRef(false);
  const currentId = currentStepId ?? steps[0]?.id;

  const swipe = useSwipe({
    onSwipeLeft: () => {
      suppressClick.current = true;
      onNext();
    },
    onSwipeRight: () => {
      suppressClick.current = true;
      onPrevious();
    },
  });

  // Park the current step about a third of the way down, so the start of the next one shows too.
  useEffect(() => {
    const list = scroller.current;
    const item = currentId === undefined ? undefined : items.current.get(currentId);
    if (!list || !item) return;
    list.scrollTo?.({ top: Math.max(0, item.offsetTop - list.clientHeight / 3), behavior: 'smooth' });
  }, [currentId]);

  return (
    <ol
      ref={scroller}
      className="relative min-h-0 flex-1 touch-pan-y overflow-y-auto scrollbar-thin px-4 py-6 sm:px-8"
      {...swipe}
      onClickCapture={(event) => {
        if (suppressClick.current) {
          suppressClick.current = false;
          event.stopPropagation();
        }
      }}
    >
      {steps.map((step, index) => {
        const showSection = step.section && step.section !== steps[index - 1]?.section;
        return (
          <li
            key={step.id}
            ref={(node) => {
              if (node) items.current.set(step.id, node);
              else items.current.delete(step.id);
            }}
            className="mx-auto mb-3 max-w-3xl"
          >
            {showSection && (
              <p className="mb-2 mt-4 px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {step.section}
              </p>
            )}
            <StepCard
              step={step}
              index={index}
              ingredientsById={ingredientsById}
              factor={factor}
              mode="cook"
              isCurrent={step.id === currentId}
              isDone={doneStepIds.includes(step.id)}
              timer={timers.find((timer) => timer.stepId === step.id) ?? null}
              now={now}
              onSelect={() => onSelect(step.id)}
              onToggleDone={() => onToggleDone(step.id)}
              onTimer={() => onTimer(step)}
              onVideo={onVideo}
            />
          </li>
        );
      })}
    </ol>
  );
}
