import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Thumb-sized previous / "done, next" bar pinned to the bottom (≥56px tall, safe-area aware). */
export function CookControls({
  canGoBack,
  isLast,
  onPrevious,
  onDoneNext,
}: {
  canGoBack: boolean;
  isLast: boolean;
  onPrevious: () => void;
  onDoneNext: () => void;
}) {
  return (
    <div className="grid grid-cols-[2fr_3fr] gap-2 border-t border-border bg-card px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2">
      <button
        type="button"
        onClick={onPrevious}
        disabled={!canGoBack}
        className="flex min-h-14 items-center justify-center gap-1 rounded-[var(--radius-card)] border border-border bg-surface-raised text-base font-medium disabled:opacity-40"
      >
        <ChevronLeft className="size-5" />
        Previous
      </button>
      <button
        type="button"
        onClick={onDoneNext}
        className={cn(
          'flex min-h-14 items-center justify-center gap-1.5 rounded-[var(--radius-card)] bg-primary text-base font-semibold text-primary-foreground',
        )}
      >
        <Check className="size-5" />
        {isLast ? 'Finish' : 'Done, next'}
        {!isLast && <ChevronRight className="size-5" />}
      </button>
    </div>
  );
}
