import { useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { AlarmClock, Pause, Play, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatClock, remainingMs, sortedTimers, type CookSession, type CookTimer } from '@/lib/cookSession';
import { cn } from '@/lib/utils';

const PRESET_MINUTES = [1, 3, 5, 10, 15];

interface Props {
  session: CookSession;
  now: number;
  onToggle: (timer: CookTimer) => void;
  onAddMinute: (timer: CookTimer) => void;
  onCancel: (timer: CookTimer) => void;
  onCustom: (minutes: number) => void;
  onLocate: (timer: CookTimer) => void;
}

/** Running timers, soonest first, plus a "+" for timers that are not tied to a step. */
export function TimerTray({ session, now, onToggle, onAddMinute, onCancel, onCustom, onLocate }: Props) {
  const timers = sortedTimers(session, now);

  return (
    <div className="flex items-center gap-2 overflow-x-auto scrollbar-thin border-b border-border bg-card px-4 py-2">
      {timers.map((timer) => {
        const left = remainingMs(timer, now);
        const urgent = timer.state === 'running' && left < 60_000;
        return (
          <div
            key={timer.id}
            className={cn(
              'flex shrink-0 items-center gap-1 rounded-full border py-1 pl-3 pr-1 text-sm',
              timer.state === 'done' && 'animate-pulse border-destructive bg-destructive text-destructive-foreground',
              timer.state === 'running' &&
                (urgent ? 'border-primary bg-primary text-primary-foreground' : 'border-primary'),
              timer.state === 'paused' && 'border-border text-muted-foreground',
            )}
          >
            <button
              type="button"
              className="max-w-[9rem] truncate font-medium"
              onClick={() => onLocate(timer)}
              title="Show this step"
            >
              {timer.label}
            </button>
            <button
              type="button"
              aria-label={timer.state === 'running' ? `Pause ${timer.label}` : `Resume ${timer.label}`}
              onClick={() => onToggle(timer)}
              disabled={timer.state === 'done'}
              className="flex items-center gap-1 rounded-full px-1.5 font-semibold tabular-nums"
            >
              {timer.state === 'done' ? (
                <AlarmClock className="size-4" />
              ) : timer.state === 'running' ? (
                <Pause className="size-3.5" />
              ) : (
                <Play className="size-3.5" />
              )}
              <span translate="no">{timer.state === 'done' ? "Time's up" : formatClock(Math.max(0, left))}</span>
            </button>
            <button
              type="button"
              aria-label={`Add a minute to ${timer.label}`}
              onClick={() => onAddMinute(timer)}
              className="rounded-full px-1.5 text-xs font-semibold"
            >
              +1
            </button>
            <button
              type="button"
              aria-label={`Cancel ${timer.label}`}
              onClick={() => onCancel(timer)}
              className="grid size-6 place-items-center rounded-full"
            >
              <X className="size-3.5" />
            </button>
          </div>
        );
      })}
      <CustomTimerMenu onStart={onCustom} />
    </div>
  );
}

function CustomTimerMenu({ onStart }: { onStart: (minutes: number) => void }) {
  const [custom, setCustom] = useState('');

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button variant="outline" size="sm" className="shrink-0 rounded-full" aria-label="Add a timer">
          <Plus />
          Timer
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={6}
          className="z-[70] w-56 rounded-[var(--radius-card)] border border-border bg-card p-2 shadow-lg"
        >
          <div className="grid grid-cols-5 gap-1">
            {PRESET_MINUTES.map((minutes) => (
              <DropdownMenu.Item
                key={minutes}
                onSelect={() => onStart(minutes)}
                className="cursor-pointer rounded-[var(--radius-control)] bg-muted py-2 text-center text-sm font-medium outline-none hover:bg-border focus:bg-border"
              >
                {minutes}′
              </DropdownMenu.Item>
            ))}
          </div>
          <form
            className="mt-2 flex gap-1"
            onSubmit={(event) => {
              event.preventDefault();
              const minutes = Number(custom);
              if (minutes > 0 && minutes <= 24 * 60) {
                onStart(minutes);
                setCustom('');
              }
            }}
          >
            <input
              type="number"
              min={1}
              max={1440}
              inputMode="numeric"
              placeholder="Minutes"
              value={custom}
              onChange={(event) => setCustom(event.target.value)}
              onKeyDown={(event) => event.stopPropagation()}
              className="h-8 min-w-0 flex-1 rounded-[var(--radius-control)] border border-border bg-input px-2 text-sm"
            />
            <Button type="submit" variant="primary" size="sm">
              Start
            </Button>
          </form>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/** The loud part: one banner for everything that has finished, until each is dismissed. */
export function TimeUpBanner({
  timers,
  onAddMinute,
  onDismiss,
}: {
  timers: CookTimer[];
  onAddMinute: (timer: CookTimer) => void;
  onDismiss: (timer: CookTimer) => void;
}) {
  if (timers.length === 0) return null;
  return (
    <div role="alert" className="space-y-1 bg-destructive px-4 py-2 text-destructive-foreground">
      {timers.map((timer) => (
        <div key={timer.id} className="flex items-center gap-2">
          <AlarmClock className="size-5 shrink-0 animate-pulse" />
          <p className="min-w-0 flex-1 truncate font-semibold">{timer.label} · time&apos;s up</p>
          <Button
            size="sm"
            variant="outline"
            className="border-destructive-foreground/40 bg-transparent text-destructive-foreground hover:bg-white/10"
            onClick={() => onAddMinute(timer)}
          >
            +1 min
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="border-destructive-foreground/40 bg-transparent text-destructive-foreground hover:bg-white/10"
            onClick={() => onDismiss(timer)}
          >
            Dismiss
          </Button>
        </div>
      ))}
    </div>
  );
}
