/**
 * Cook session: per-recipe cooking progress kept on this device (see
 * docs/improvement/designs/cook-mode-v2.md §4.2–4.3). Everything here is pure so it can be unit tested;
 * `now` is always passed in rather than read from the clock.
 */

export type TimerState = 'running' | 'paused' | 'done';

export interface CookTimer {
  id: string;
  stepId: number | null;
  label: string;
  durationMs: number;
  /** Absolute end time while running. Remaining time is always derived from it, never counted down. */
  endsAt: number | null;
  /** Remaining time while paused (and the last known remainder otherwise). */
  remainingMs: number;
  state: TimerState;
}

export interface CookSession {
  version: 1;
  recipeId: number;
  currentStepId: number | null;
  doneStepIds: number[];
  checkedIngredientIds: number[];
  /** May be fractional once scaled from an ingredient on hand (U4.3). */
  servings: number | null;
  /** Set when the servings came from "I have 300 g of …"; any other servings change clears it. */
  scaledBy?: ScaledBy | null;
  timers: CookTimer[];
  startedAt: number;
  updatedAt: number;
}

export interface ScaledBy {
  ingredientId: number;
  amount: number;
  /** The unit as the cook typed it (follows the original/metric display at that moment). */
  unit: string | null;
}

export interface RecipeShape {
  steps: Array<{ id: number }>;
  ingredients: Array<{ id: number }>;
}

/** Sessions untouched for this long ask "continue or start over?" (unless a timer is running). */
export const STALE_AFTER_MS = 24 * 60 * 60 * 1000;
/** Sessions untouched for this long are discarded on load. */
export const EXPIRE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

export function createSession(recipeId: number, now: number): CookSession {
  return {
    version: 1,
    recipeId,
    currentStepId: null,
    doneStepIds: [],
    checkedIngredientIds: [],
    servings: null,
    timers: [],
    startedAt: now,
    updatedAt: now,
  };
}

/** Accepts only data that looks like a session written by this version; anything else is dropped. */
export function parseSession(raw: string | null, recipeId: number): CookSession | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<CookSession>;
    if (value.version !== 1 || value.recipeId !== recipeId) return null;
    if (!Array.isArray(value.doneStepIds) || !Array.isArray(value.timers)) return null;
    return value as CookSession;
  } catch {
    return null;
  }
}

/** Drops ids that no longer exist after the recipe was edited, and keeps the current step valid. */
export function reconcile(session: CookSession, recipe: RecipeShape): CookSession {
  const stepIds = new Set(recipe.steps.map((step) => step.id));
  const ingredientIds = new Set(recipe.ingredients.map((ingredient) => ingredient.id));
  const doneStepIds = session.doneStepIds.filter((id) => stepIds.has(id));
  const timers = session.timers.filter((timer) => timer.stepId === null || stepIds.has(timer.stepId));

  let currentStepId = session.currentStepId;
  if (currentStepId !== null && !stepIds.has(currentStepId)) {
    currentStepId = recipe.steps.find((step) => !doneStepIds.includes(step.id))?.id ?? null;
  }

  return {
    ...session,
    currentStepId,
    doneStepIds,
    checkedIngredientIds: session.checkedIngredientIds.filter((id) => ingredientIds.has(id)),
    scaledBy: session.scaledBy && ingredientIds.has(session.scaledBy.ingredientId) ? session.scaledBy : null,
    timers,
  };
}

export function hasRunningTimer(session: CookSession): boolean {
  return session.timers.some((timer) => timer.state === 'running');
}

export function isExpired(session: CookSession, now: number): boolean {
  return now - session.updatedAt > EXPIRE_AFTER_MS && !hasRunningTimer(session);
}

export function isStale(session: CookSession, now: number): boolean {
  return now - session.updatedAt > STALE_AFTER_MS && !hasRunningTimer(session);
}

/** True when there is cooking progress worth offering to continue (not just ticked ingredients). */
export function hasStepProgress(session: CookSession | null): boolean {
  return Boolean(
    session && (session.currentStepId !== null || session.doneStepIds.length > 0 || session.timers.length),
  );
}

function touch(session: CookSession, now: number, changes: Partial<CookSession>): CookSession {
  return { ...session, ...changes, updatedAt: now };
}

// ---- Steps -----------------------------------------------------------------------------------------

export function currentIndex(session: CookSession, recipe: RecipeShape): number {
  const index = recipe.steps.findIndex((step) => step.id === session.currentStepId);
  return index >= 0 ? index : 0;
}

export function goToStep(session: CookSession, stepId: number, now: number): CookSession {
  return touch(session, now, { currentStepId: stepId });
}

export function moveBy(session: CookSession, recipe: RecipeShape, delta: number, now: number): CookSession {
  if (recipe.steps.length === 0) return session;
  const next = Math.min(Math.max(currentIndex(session, recipe) + delta, 0), recipe.steps.length - 1);
  return touch(session, now, { currentStepId: recipe.steps[next].id });
}

export function toggleStepDone(session: CookSession, stepId: number, now: number): CookSession {
  const done = session.doneStepIds.includes(stepId)
    ? session.doneStepIds.filter((id) => id !== stepId)
    : [...session.doneStepIds, stepId];
  return touch(session, now, { doneStepIds: done });
}

/** "Done, next": marks the current step done and moves on. Returns `finished` after the last step. */
export function completeCurrent(
  session: CookSession,
  recipe: RecipeShape,
  now: number,
): { session: CookSession; finished: boolean } {
  if (recipe.steps.length === 0) return { session, finished: true };
  const index = currentIndex(session, recipe);
  const stepId = recipe.steps[index].id;
  const done = session.doneStepIds.includes(stepId) ? session.doneStepIds : [...session.doneStepIds, stepId];
  const isLast = index === recipe.steps.length - 1;
  const nextId = isLast ? stepId : recipe.steps[index + 1].id;
  const updated = touch(session, now, { doneStepIds: done, currentStepId: nextId });
  return { session: updated, finished: isLast || done.length >= recipe.steps.length };
}

// ---- Ingredients & servings ------------------------------------------------------------------------

export function toggleIngredient(session: CookSession, ingredientId: number, now: number): CookSession {
  const checked = session.checkedIngredientIds.includes(ingredientId)
    ? session.checkedIngredientIds.filter((id) => id !== ingredientId)
    : [...session.checkedIngredientIds, ingredientId];
  return touch(session, now, { checkedIngredientIds: checked });
}

export function setServings(session: CookSession, servings: number, now: number): CookSession {
  return touch(session, now, { servings, scaledBy: null });
}

/** "I have 300 g of fish": servings follow from the amount on hand, and the anchor is remembered. */
export function scaleToIngredient(
  session: CookSession,
  servings: number,
  scaledBy: ScaledBy,
  now: number,
): CookSession {
  return touch(session, now, { servings, scaledBy });
}

/** Back to the recipe's own servings. */
export function resetServings(session: CookSession, now: number): CookSession {
  return touch(session, now, { servings: null, scaledBy: null });
}

// ---- Timers ----------------------------------------------------------------------------------------

export function remainingMs(timer: CookTimer, now: number): number {
  if (timer.state === 'running' && timer.endsAt !== null) return timer.endsAt - now;
  return timer.remainingMs;
}

let timerSeq = 0;
function newTimerId(now: number): string {
  timerSeq += 1;
  return `t${now.toString(36)}${timerSeq}`;
}

/** Starts a timer. A step that already has one keeps it (the UI focuses it instead of duplicating). */
export function startTimer(
  session: CookSession,
  input: { stepId: number | null; label: string; durationMs: number },
  now: number,
): CookSession {
  if (input.stepId !== null && session.timers.some((timer) => timer.stepId === input.stepId)) return session;
  const timer: CookTimer = {
    id: newTimerId(now),
    stepId: input.stepId,
    label: input.label,
    durationMs: input.durationMs,
    endsAt: now + input.durationMs,
    remainingMs: input.durationMs,
    state: 'running',
  };
  return touch(session, now, { timers: [...session.timers, timer] });
}

function updateTimer(
  session: CookSession,
  id: string,
  now: number,
  change: (timer: CookTimer) => CookTimer | null,
): CookSession {
  const timers: CookTimer[] = [];
  session.timers.forEach((timer) => {
    if (timer.id !== id) {
      timers.push(timer);
      return;
    }
    const next = change(timer);
    if (next) timers.push(next);
  });
  return touch(session, now, { timers });
}

export function pauseTimer(session: CookSession, id: string, now: number): CookSession {
  return updateTimer(session, id, now, (timer) =>
    timer.state === 'running'
      ? { ...timer, state: 'paused', endsAt: null, remainingMs: Math.max(0, remainingMs(timer, now)) }
      : timer,
  );
}

export function resumeTimer(session: CookSession, id: string, now: number): CookSession {
  return updateTimer(session, id, now, (timer) =>
    timer.state === 'paused' ? { ...timer, state: 'running', endsAt: now + timer.remainingMs } : timer,
  );
}

/** "+1 min": extends a running or paused timer, or brings a finished one back to life. */
export function addTime(session: CookSession, id: string, ms: number, now: number): CookSession {
  return updateTimer(session, id, now, (timer) => {
    if (timer.state === 'paused') return { ...timer, remainingMs: timer.remainingMs + ms };
    const base = timer.state === 'running' ? Math.max(now, timer.endsAt ?? now) : now;
    return { ...timer, state: 'running', endsAt: base + ms, remainingMs: base + ms - now };
  });
}

export function cancelTimer(session: CookSession, id: string, now: number): CookSession {
  return updateTimer(session, id, now, () => null);
}

/** Flips running timers whose end has passed to `done`; `finished` lists the ones that just did. */
export function settleTimers(session: CookSession, now: number): { session: CookSession; finished: CookTimer[] } {
  const finished: CookTimer[] = [];
  const timers = session.timers.map((timer) => {
    if (timer.state !== 'running' || remainingMs(timer, now) > 0) return timer;
    const done: CookTimer = { ...timer, state: 'done', remainingMs: 0 };
    finished.push(done);
    return done;
  });
  return finished.length ? { session: touch(session, now, { timers }), finished } : { session, finished };
}

/** Soonest-ending first; finished timers stay on top so they are not missed. */
export function sortedTimers(session: CookSession, now: number): CookTimer[] {
  const rank = (timer: CookTimer) => (timer.state === 'done' ? -1 : remainingMs(timer, now));
  return [...session.timers].sort((a, b) => rank(a) - rank(b));
}

/** "4:05", "1:02:03"; negative values (overdue) render with a leading minus. */
export function formatClock(ms: number): string {
  const sign = ms < 0 ? '-' : '';
  const total = Math.ceil(Math.abs(ms) / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  return hours > 0 ? `${sign}${hours}:${pad(minutes)}:${pad(seconds)}` : `${sign}${minutes}:${pad(seconds)}`;
}

export function celsiusToFahrenheit(celsius: number): number {
  return Math.round((celsius * 9) / 5 + 32);
}

export function formatTemperature(celsius: number): string {
  return `${Math.round(celsius)}°C / ${celsiusToFahrenheit(celsius)}°F`;
}
