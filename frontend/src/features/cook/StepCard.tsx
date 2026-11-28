import { AlarmClock, Check, Play, Thermometer, Timer } from 'lucide-react';
import { Chip } from '@/components/ui/primitives';
import { formatClock, formatTemperature, remainingMs, type CookTimer } from '@/lib/cookSession';
import { formatAmount, formatDuration } from '@/lib/quantity';
import { cn } from '@/lib/utils';
import { formatVideoTime } from '@/lib/youtube';
import type { Ingredient, Step } from '@/lib/types';
import { useUnitSystem } from '@/stores/units';

interface Props {
  step: Step;
  index: number;
  ingredientsById: Map<number, Ingredient>;
  factor: number;
  /** "read" is the detail page's Method list; "cook" adds current/done state and timers. */
  mode: 'read' | 'cook';
  isCurrent?: boolean;
  isDone?: boolean;
  timer?: CookTimer | null;
  now?: number;
  onSelect?: () => void;
  onToggleDone?: () => void;
  onTimer?: () => void;
  /** Present when the recipe has a playable video: jumps there (detail) or opens YouTube (Cook Mode). */
  onVideo?: (seconds: number) => void;
}

/** One method step with the amounts it uses at the current scale, its timing and its temperature. */
export function StepCard({
  step,
  index,
  ingredientsById,
  factor,
  mode,
  isCurrent = false,
  isDone = false,
  timer,
  now = 0,
  onSelect,
  onToggleDone,
  onTimer,
  onVideo,
}: Props) {
  const cooking = mode === 'cook';
  const system = useUnitSystem();
  const used = step.usedIngredientIds
    .map((id) => ingredientsById.get(id))
    .filter((value): value is Ingredient => Boolean(value))
    // The API returns the links as a set; show them in recipe order so chips do not reshuffle on reload.
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const videoSeconds = onVideo && step.videoSeconds != null ? step.videoSeconds : null;
  const hasMeta =
    used.length > 0 || Boolean(step.durationSeconds) || Boolean(step.temperatureC) || videoSeconds !== null;

  return (
    <div
      onClick={onSelect}
      className={cn(
        'flex items-start gap-3',
        cooking && 'cursor-pointer rounded-[var(--radius-card)] border p-4 transition-colors sm:p-5',
        cooking && (isCurrent ? 'border-primary bg-accent' : 'border-transparent bg-card'),
        cooking && isDone && !isCurrent && 'opacity-45',
      )}
    >
      {cooking ? (
        <button
          type="button"
          aria-label={isDone ? `Mark step ${index + 1} as not done` : `Mark step ${index + 1} as done`}
          onClick={(event) => {
            event.stopPropagation();
            onToggleDone?.();
          }}
          className={cn(
            'mt-0.5 grid size-9 shrink-0 place-items-center rounded-full border text-sm font-semibold',
            isDone ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-surface-raised',
          )}
        >
          {isDone ? <Check className="size-4" /> : index + 1}
        </button>
      ) : (
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-sm font-semibold">
          {index + 1}
        </span>
      )}

      <div className="min-w-0 flex-1">
        {step.title && <p className={cn('font-semibold', cooking && 'mb-1')}>{step.title}</p>}
        <p className={cn(cooking ? 'cook-mode-text' : 'leading-relaxed', cooking && isDone && 'line-through')}>
          {step.instruction}
        </p>

        {hasMeta && (
          <div className={cn('flex flex-wrap gap-1.5', cooking ? 'mt-3' : 'mt-2')}>
            {videoSeconds !== null && (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onVideo?.(videoSeconds);
                }}
                aria-label={`Play the video from ${formatVideoTime(videoSeconds)}`}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-0.5 text-xs font-semibold tabular-nums transition-colors hover:bg-muted [&_svg]:size-3"
              >
                <Play className="fill-current" />
                <span translate="no">{formatVideoTime(videoSeconds)}</span>
              </button>
            )}
            {used.map((ingredient) => {
              const amount = formatAmount(ingredient, factor, system);
              return (
                <Chip key={ingredient.id} className="bg-surface-raised">
                  {amount && (
                    <span className="font-semibold tabular-nums" translate="no">
                      {amount}
                    </span>
                  )}
                  {ingredient.name}
                </Chip>
              );
            })}
            {step.durationSeconds ? (
              cooking ? (
                <TimerButton durationSeconds={step.durationSeconds} timer={timer} now={now} onClick={onTimer} />
              ) : (
                <Chip>
                  <Timer />
                  {formatDuration(step.durationSeconds)}
                </Chip>
              )
            ) : null}
            {step.temperatureC ? (
              <Chip>
                <Thermometer />
                <span translate="no">{formatTemperature(step.temperatureC)}</span>
              </Chip>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}

function TimerButton({
  durationSeconds,
  timer,
  now,
  onClick,
}: {
  durationSeconds: number;
  timer?: CookTimer | null;
  now: number;
  onClick?: () => void;
}) {
  const label = !timer
    ? formatDuration(durationSeconds)
    : timer.state === 'done'
      ? "Time's up"
      : formatClock(Math.max(0, remainingMs(timer, now)));
  const Icon = !timer ? Play : timer.state === 'done' ? AlarmClock : Timer;

  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onClick?.();
      }}
      aria-label={timer ? `Timer: ${label}` : `Start a ${formatDuration(durationSeconds)} timer`}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold tabular-nums transition-colors [&_svg]:size-3.5',
        !timer && 'border-border bg-card hover:bg-muted',
        timer?.state === 'running' && 'border-primary bg-primary text-primary-foreground',
        timer?.state === 'paused' && 'border-primary bg-card',
        timer?.state === 'done' && 'animate-pulse border-destructive bg-destructive text-destructive-foreground',
      )}
    >
      <Icon />
      <span translate="no">{label}</span>
    </button>
  );
}
