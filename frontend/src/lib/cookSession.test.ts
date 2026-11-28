import { describe, expect, it } from 'vitest';
import {
  addTime,
  completeCurrent,
  createSession,
  formatClock,
  formatTemperature,
  isExpired,
  isStale,
  pauseTimer,
  reconcile,
  remainingMs,
  resetServings,
  resumeTimer,
  scaleToIngredient,
  setServings,
  settleTimers,
  startTimer,
  STALE_AFTER_MS,
  EXPIRE_AFTER_MS,
} from './cookSession';

const T0 = 1_700_000_000_000;
const recipe = { steps: [{ id: 10 }, { id: 11 }, { id: 12 }], ingredients: [{ id: 1 }, { id: 2 }] };

describe('timers', () => {
  it('stay accurate across a long gap without ticks (e.g. a sleeping phone)', () => {
    const session = startTimer(createSession(1, T0), { stepId: 10, label: 'Marinate', durationMs: 600_000 }, T0);
    const timer = session.timers[0];

    expect(remainingMs(timer, T0 + 300_000)).toBe(300_000);

    const { session: settled, finished } = settleTimers(session, T0 + 601_000);
    expect(finished.map((t) => t.label)).toEqual(['Marinate']);
    expect(settled.timers[0].state).toBe('done');
  });

  it('pause freezes the remainder and resume continues from it', () => {
    let session = startTimer(createSession(1, T0), { stepId: null, label: 'Rest', durationMs: 60_000 }, T0);
    const id = session.timers[0].id;
    session = pauseTimer(session, id, T0 + 20_000);
    expect(remainingMs(session.timers[0], T0 + 500_000)).toBe(40_000);

    session = resumeTimer(session, id, T0 + 500_000);
    expect(remainingMs(session.timers[0], T0 + 510_000)).toBe(30_000);
  });

  it('+1 minute revives a finished timer', () => {
    let session = startTimer(createSession(1, T0), { stepId: 10, label: 'Fry', durationMs: 1000 }, T0);
    session = settleTimers(session, T0 + 2000).session;
    session = addTime(session, session.timers[0].id, 60_000, T0 + 5000);

    expect(session.timers[0].state).toBe('running');
    expect(remainingMs(session.timers[0], T0 + 5000)).toBe(60_000);
  });

  it('does not start a second timer for the same step', () => {
    let session = startTimer(createSession(1, T0), { stepId: 10, label: 'A', durationMs: 1000 }, T0);
    session = startTimer(session, { stepId: 10, label: 'A', durationMs: 1000 }, T0 + 1);
    expect(session.timers).toHaveLength(1);
  });
});

describe('servings scaled from an ingredient', () => {
  it('keeps the anchor until servings are changed another way, and drops it if the ingredient goes', () => {
    const anchor = { ingredientId: 2, amount: 300, unit: 'g' };
    const scaled = scaleToIngredient(createSession(1, T0), 1.6, anchor, T0);
    expect(scaled).toMatchObject({ servings: 1.6, scaledBy: anchor });

    expect(setServings(scaled, 2.6, T0).scaledBy).toBeNull();
    expect(resetServings(scaled, T0)).toMatchObject({ servings: null, scaledBy: null });
    expect(reconcile(scaled, { ...recipe, ingredients: [{ id: 1 }] }).scaledBy).toBeNull();
  });
});

describe('steps', () => {
  it('"done, next" walks through the steps and reports the end', () => {
    let session = createSession(1, T0);
    let result = completeCurrent(session, recipe, T0);
    expect(result.session.currentStepId).toBe(11);
    expect(result.finished).toBe(false);

    session = completeCurrent(result.session, recipe, T0).session;
    result = completeCurrent(session, recipe, T0);
    expect(result.finished).toBe(true);
    expect(result.session.doneStepIds).toEqual([10, 11, 12]);
  });
});

describe('reconcile', () => {
  it('drops ids removed by an edit and falls back to the first unfinished step', () => {
    const session = {
      ...createSession(1, T0),
      currentStepId: 99,
      doneStepIds: [10, 99],
      checkedIngredientIds: [1, 42],
      timers: startTimer(createSession(1, T0), { stepId: 99, label: 'gone', durationMs: 1 }, T0).timers,
    };

    const result = reconcile(session, recipe);

    expect(result.doneStepIds).toEqual([10]);
    expect(result.currentStepId).toBe(11);
    expect(result.checkedIngredientIds).toEqual([1]);
    expect(result.timers).toEqual([]);
  });
});

describe('age', () => {
  it('a running timer keeps an old session fresh', () => {
    const old = createSession(1, T0);
    expect(isStale(old, T0 + STALE_AFTER_MS + 1)).toBe(true);
    expect(isExpired(old, T0 + EXPIRE_AFTER_MS + 1)).toBe(true);

    const timing = startTimer(old, { stepId: null, label: 'Proof', durationMs: 1 }, T0);
    expect(isStale(timing, T0 + STALE_AFTER_MS + 1)).toBe(false);
  });
});

describe('formatting', () => {
  it('formats clocks and dual-unit temperatures', () => {
    expect(formatClock(65_000)).toBe('1:05');
    expect(formatClock(3_723_000)).toBe('1:02:03');
    expect(formatClock(-83_000)).toBe('-1:23');
    expect(formatTemperature(190)).toBe('190°C / 374°F');
  });
});
