import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/primitives';
import { ApiError } from '@/lib/api';
import {
  notificationsSupported,
  notifyIfHidden,
  requestNotifications,
  startRinging,
  stopRinging,
  unlockAudio,
} from '@/lib/alarm';
import {
  addTime,
  cancelTimer,
  completeCurrent,
  currentIndex,
  goToStep,
  hasRunningTimer,
  isStale,
  moveBy,
  pauseTimer,
  resetServings,
  resumeTimer,
  scaleToIngredient,
  setServings,
  startTimer,
  toggleIngredient,
  toggleStepDone,
  type CookTimer,
} from '@/lib/cookSession';
import { confirmAction } from '@/lib/confirm';
import { formatAmount, formatMinutes, scaleFactor } from '@/lib/quantity';
import type { Step } from '@/lib/types';
import { youTubeVideoId, youTubeWatchUrl } from '@/lib/youtube';
import { useUnitSystem } from '@/stores/units';
import { CookLogDialog } from '@/features/cooklog/CookLogDialog';
import { IngredientPanel } from '@/features/recipes/IngredientPanel';
import { useRecipe } from '@/features/recipes/queries';
import { useWakeLock } from '@/features/recipes/useWakeLock';
import { CompletionSheet } from './CompletionSheet';
import { CookControls } from './CookControls';
import { CookHeader } from './CookHeader';
import { FONT_SCALES } from './fontScales';
import { IngredientDrawer } from './IngredientDrawer';
import { StepList } from './StepList';
import { TimeUpBanner, TimerTray } from './TimerTray';
import { clearCookSession, useCookSession } from './useCookSession';
import { useTimers } from './useTimers';

const FONT_KEY = 'kl.cook.fontScale';
const NOTIFY_ASKED_KEY = 'kl.cook.notifyAsked';

function stepLabel(step: Step, index: number): string {
  if (step.title) return step.title;
  const text = step.instruction.trim();
  return text.length > 12 ? `${text.slice(0, 12)}…` : text || `Step ${index + 1}`;
}

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
  );
}

/** /recipes/:id/cook — full-screen, outside the app shell (design: docs/improvement/designs/cook-mode-v2.md). */
export function CookModePage() {
  const { id } = useParams();
  const recipeId = Number(id);
  const navigate = useNavigate();
  const { data: recipe, isLoading, error } = useRecipe(recipeId);
  const { session, update, clear } = useCookSession(recipe);
  const wake = useWakeLock(true);

  const [showIngredients, setShowIngredients] = useState(false);
  const [fontScale, setFontScale] = useState(() => {
    const stored = Number(localStorage.getItem(FONT_KEY));
    return FONT_SCALES.some((scale) => scale.value === stored) ? stored : 1;
  });
  const [finished, setFinished] = useState(false);
  // The "Log a cook" dialog opened from the wrap-up, with how long the cook took.
  const [logging, setLogging] = useState<{ minutes: number } | null>(null);
  const [resumePrompt, setResumePrompt] = useState<boolean | null>(null);
  const [notifyPermission, setNotifyPermission] = useState(() =>
    notificationsSupported() ? Notification.permission : 'denied',
  );

  const steps = useMemo(() => recipe?.steps ?? [], [recipe]);
  const ingredientsById = useMemo(
    () => new Map((recipe?.ingredients ?? []).map((ingredient) => [ingredient.id, ingredient])),
    [recipe],
  );
  const baseServings = recipe?.baseServings ?? null;
  const servings = session?.servings ?? (baseServings ? Math.round(baseServings) : 1);
  const factor = scaleFactor(baseServings, servings);
  const index = session && recipe ? currentIndex(session, recipe) : 0;
  const current = steps[index];
  const units = useUnitSystem();
  const videoId = youTubeVideoId(recipe?.sourceUrl);

  // Decide once per visit whether to ask "continue or start over?", then make sure a session exists.
  useEffect(() => {
    if (!recipe || resumePrompt !== null) return;
    if (session && isStale(session, Date.now())) {
      setResumePrompt(true);
      return;
    }
    setResumePrompt(false);
    if (steps.length > 0 && !session?.currentStepId) update((s, now) => goToStep(s, steps[0].id, now));
  }, [recipe, session, resumePrompt, steps, update]);

  useEffect(() => {
    if (error instanceof ApiError && error.status === 404) clearCookSession(recipeId);
  }, [error, recipeId]);

  const now = useTimers(session, update, (done) => {
    startRinging();
    done.forEach((timer) => notifyIfHidden(`${timer.label} · time's up`, recipe?.title ?? 'Kitchen Ledger'));
  });

  const doneTimers = useMemo(() => session?.timers.filter((timer) => timer.state === 'done') ?? [], [session]);

  useEffect(() => {
    if (doneTimers.length === 0) stopRinging();
  }, [doneTimers.length]);
  useEffect(() => stopRinging, []);

  // Tab title: progress normally, flashing while something has finished.
  useEffect(() => {
    if (!recipe) return;
    const base = `${index + 1}/${steps.length} ${recipe.title} · Kitchen Ledger`;
    if (doneTimers.length === 0) {
      document.title = base;
      return;
    }
    const alert = `⏰ ${doneTimers[0].label} · time's up`;
    let flip = false;
    document.title = alert;
    const interval = window.setInterval(() => {
      flip = !flip;
      document.title = flip ? base : alert;
    }, 1000);
    return () => window.clearInterval(interval);
  }, [recipe, index, steps.length, doneTimers]);
  useEffect(() => () => void (document.title = 'Kitchen Ledger'), []);

  const exit = useCallback(async () => {
    const running = session?.timers.filter((timer) => timer.state === 'running').length ?? 0;
    if (running > 0) {
      const ok = await confirmAction({
        title: `${running} ${running === 1 ? 'timer is' : 'timers are'} still running`,
        description: 'They keep counting while you are away. Come back to Cook Mode to hear them go off.',
        confirmLabel: 'Leave',
      });
      if (!ok) return;
    }
    navigate(`/recipes/${recipeId}`);
  }, [session, navigate, recipeId]);

  function offerNotifications() {
    if (notifyPermission !== 'default' || localStorage.getItem(NOTIFY_ASKED_KEY)) return;
    localStorage.setItem(NOTIFY_ASKED_KEY, '1');
    toast('Get an alert when a timer ends while this tab is in the background?', {
      action: { label: 'Turn on', onClick: () => void enableNotifications() },
      duration: 10_000,
    });
  }

  async function enableNotifications() {
    const granted = await requestNotifications();
    setNotifyPermission(notificationsSupported() ? Notification.permission : 'denied');
    toast[granted ? 'success' : 'error'](
      granted ? 'Background alerts are on' : 'Notifications are blocked in this browser',
    );
  }

  function stepTimer(step: Step) {
    unlockAudio();
    const existing = session?.timers.find((timer) => timer.stepId === step.id);
    if (existing) {
      toggleTimer(existing);
      return;
    }
    update((s, at) =>
      startTimer(
        s,
        {
          stepId: step.id,
          label: stepLabel(step, steps.indexOf(step)),
          durationMs: (step.durationSeconds ?? 0) * 1000,
        },
        at,
      ),
    );
    offerNotifications();
  }

  function toggleTimer(timer: CookTimer) {
    unlockAudio();
    if (timer.state === 'done') update((s, at) => cancelTimer(s, timer.id, at));
    else if (timer.state === 'running') update((s, at) => pauseTimer(s, timer.id, at));
    else update((s, at) => resumeTimer(s, timer.id, at));
  }

  function customTimer(minutes: number) {
    unlockAudio();
    const count = (session?.timers.filter((timer) => timer.stepId === null).length ?? 0) + 1;
    update((s, at) => startTimer(s, { stepId: null, label: `Timer ${count}`, durationMs: minutes * 60_000 }, at));
    offerNotifications();
  }

  const doneNext = useCallback(() => {
    if (!recipe) return;
    let reachedEnd = false;
    update((s, at) => {
      const result = completeCurrent(s, recipe, at);
      reachedEnd = result.finished;
      return result.session;
    });
    if (reachedEnd) setFinished(true);
  }, [recipe, update]);

  const move = useCallback(
    (delta: number) => recipe && update((s, at) => moveBy(s, recipe, delta, at)),
    [recipe, update],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTyping(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'Escape') void exit();
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') move(-1);
      else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') move(1);
      else if (event.key === ' ') doneNext();
      else if ((event.key === 't' || event.key === 'T') && current?.durationSeconds) stepTimer(current);
      else if (event.key === 'i' || event.key === 'I') setShowIngredients((open) => !open);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  function finish() {
    if (session && hasRunningTimer(session)) {
      toast('Timers were still running; they have been stopped.');
    }
    clear();
    navigate(`/recipes/${recipeId}`);
  }

  if (isLoading) {
    return (
      <div className="fixed inset-0 space-y-4 bg-background p-6">
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  if (!recipe || steps.length === 0) {
    return (
      <div className="fixed inset-0 grid place-items-center bg-background p-6 text-center">
        <div>
          <p className="font-medium">
            {recipe ? 'This recipe has no steps to cook.' : 'This recipe could not be found.'}
          </p>
          <Link to={recipe ? `/recipes/${recipeId}` : '/recipes'} className="mt-3 inline-block text-sm underline">
            {recipe ? 'Back to the recipe' : 'Back to recipes'}
          </Link>
        </div>
      </div>
    );
  }

  const currentUses = (current?.usedIngredientIds ?? [])
    .map((ingredientId) => ingredientsById.get(ingredientId))
    .filter((ingredient) => ingredient !== undefined);

  return (
    <div
      className="@container fixed inset-0 z-50 flex flex-col bg-background"
      style={{ '--cook-font-scale': fontScale } as CSSProperties}
    >
      <CookHeader
        title={recipe.title}
        stepNumber={index + 1}
        stepCount={steps.length}
        servings={baseServings ? servings : null}
        wake={wake}
        fontScale={fontScale}
        showIngredients={showIngredients}
        canEnableNotifications={notifyPermission === 'default'}
        onExit={() => void exit()}
        onToggleIngredients={() => setShowIngredients((open) => !open)}
        onFontScale={(scale) => {
          setFontScale(scale);
          localStorage.setItem(FONT_KEY, String(scale));
        }}
        onEnableNotifications={() => void enableNotifications()}
        onRestart={async () => {
          const ok = await confirmAction({
            title: 'Start over?',
            description: 'Progress, ticked ingredients and timers for this recipe are cleared.',
            confirmLabel: 'Start over',
            destructive: true,
          });
          if (!ok) return;
          clear();
          update((s, at) => goToStep(s, steps[0].id, at));
        }}
      />

      {resumePrompt && (
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-accent px-4 py-2 text-sm text-accent-foreground">
          <span className="flex-1">
            You were on step {index + 1} of {steps.length}
            {session ? ` (${new Date(session.updatedAt).toLocaleDateString()})` : ''}.
          </span>
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              setResumePrompt(false);
              update((s, at) => ({ ...s, updatedAt: at }));
            }}
          >
            Continue
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setResumePrompt(false);
              clear();
              update((s, at) => goToStep(s, steps[0].id, at));
            }}
          >
            Start over
          </Button>
        </div>
      )}

      <TimeUpBanner
        timers={doneTimers}
        onAddMinute={(timer) => update((s, at) => addTime(s, timer.id, 60_000, at))}
        onDismiss={(timer) => update((s, at) => cancelTimer(s, timer.id, at))}
      />

      {session && (
        <TimerTray
          session={session}
          now={now}
          onToggle={toggleTimer}
          onAddMinute={(timer) => update((s, at) => addTime(s, timer.id, 60_000, at))}
          onCancel={(timer) => update((s, at) => cancelTimer(s, timer.id, at))}
          onCustom={customTimer}
          onLocate={(timer) => timer.stepId !== null && update((s, at) => goToStep(s, timer.stepId!, at))}
        />
      )}

      <div className="flex min-h-0 flex-1">
        <StepList
          steps={steps}
          ingredientsById={ingredientsById}
          factor={factor}
          currentStepId={session?.currentStepId ?? null}
          doneStepIds={session?.doneStepIds ?? []}
          timers={session?.timers ?? []}
          now={now}
          onSelect={(stepId) => update((s, at) => goToStep(s, stepId, at))}
          onToggleDone={(stepId) => update((s, at) => toggleStepDone(s, stepId, at))}
          onTimer={stepTimer}
          onVideo={
            videoId
              ? (seconds) => window.open(youTubeWatchUrl(videoId, seconds), '_blank', 'noopener,noreferrer')
              : undefined
          }
          onPrevious={() => move(-1)}
          onNext={() => move(1)}
        />

        <IngredientDrawer open={showIngredients} onClose={() => setShowIngredients(false)}>
          {currentUses.length > 0 && (
            <section className="mb-4 rounded-[var(--radius-card)] bg-accent p-3 text-accent-foreground">
              <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wider">This step</h2>
              <ul className="space-y-1 text-sm">
                {currentUses.map((ingredient) => (
                  <li key={ingredient.id}>
                    <span className="font-semibold tabular-nums" translate="no">
                      {formatAmount(ingredient, factor, units)}
                    </span>{' '}
                    {ingredient.name}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <IngredientPanel
            compact
            ingredients={recipe.ingredients}
            servings={servings}
            baseServings={baseServings}
            servingUnit={recipe.servingUnit}
            factor={factor}
            onServingsChange={(value) => update((s, at) => setServings(s, value, at))}
            scaledBy={session?.scaledBy}
            onScaleTo={(value, scaledBy) => update((s, at) => scaleToIngredient(s, value, scaledBy, at))}
            onResetServings={() => update((s, at) => resetServings(s, at))}
            checked={new Set(session?.checkedIngredientIds ?? [])}
            onToggle={(ingredientId) => update((s, at) => toggleIngredient(s, ingredientId, at))}
          />
        </IngredientDrawer>
      </div>

      <CookControls
        canGoBack={index > 0}
        isLast={index === steps.length - 1}
        onPrevious={() => move(-1)}
        onDoneNext={doneNext}
      />

      {finished && session && (
        <CompletionSheet
          title={recipe.title}
          startedAt={session.startedAt}
          onLogCook={(minutes) => setLogging({ minutes })}
          onBack={finish}
        />
      )}
      {logging && (
        <CookLogDialog
          recipeId={recipe.id}
          defaults={{ servings: baseServings ? servings : null, notes: `Took ${formatMinutes(logging.minutes)}.` }}
          onClose={() => setLogging(null)}
          onSaved={finish}
        />
      )}
    </div>
  );
}
