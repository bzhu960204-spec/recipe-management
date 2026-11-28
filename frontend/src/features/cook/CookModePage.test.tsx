// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RecipeDetail } from '@/lib/types';
import { CookModePage } from './CookModePage';

const recipe: RecipeDetail = {
  id: 7,
  title: 'Fish fingers',
  favorite: false,
  wantToCook: false,
  cookCount: 0,
  totalMinutes: 30,
  difficulty: null,
  updatedAt: '',
  createdAt: '',
  baseServings: 2,
  prepMinutes: null,
  cookMinutes: null,
  ingredients: [
    {
      id: 1,
      sortOrder: 0,
      quantityMin: 300,
      quantityMax: null,
      unit: 'g',
      name: 'fish',
      scalable: true,
      optional: false,
    },
  ],
  steps: [
    {
      id: 11,
      sortOrder: 0,
      title: 'Cut',
      instruction: 'Cut the fish.',
      durationSeconds: null,
      temperatureC: null,
      usedIngredientIds: [1],
    },
    {
      id: 12,
      sortOrder: 1,
      title: 'Marinate',
      instruction: 'Season and rest.',
      durationSeconds: 60,
      temperatureC: null,
      usedIngredientIds: [],
    },
    {
      id: 13,
      sortOrder: 2,
      title: 'Fry',
      instruction: 'Fry until golden.',
      durationSeconds: null,
      temperatureC: 190,
      usedIngredientIds: [],
    },
  ],
};

vi.mock('@/features/recipes/queries', () => ({
  useRecipe: () => ({ data: recipe, isLoading: false, error: null }),
  useToggleWantToCook: () => ({ mutate: vi.fn() }),
}));

const saveCookLog = vi.fn();
vi.mock('@/features/cooklog/queries', () => ({
  useSaveCookLog: () => ({ mutate: saveCookLog, isPending: false }),
}));

function renderCookMode() {
  return render(
    <MemoryRouter initialEntries={['/recipes/7/cook']}>
      <Routes>
        <Route path="/recipes/:id/cook" element={<CookModePage />} />
        <Route path="/recipes/:id" element={<p>Recipe page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Cook Mode', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('"Done, next" and the keyboard move through the steps', () => {
    renderCookMode();
    expect(screen.getByText(/Step 1 of 3/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Done, next/ }));
    expect(screen.getByText(/Step 2 of 3/)).toBeTruthy();

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByText(/Step 3 of 3/)).toBeTruthy();
    expect(screen.getByText('190°C / 374°F')).toBeTruthy();
  });

  it('comes back to the same step after a reload', () => {
    renderCookMode();
    fireEvent.click(screen.getByRole('button', { name: /Done, next/ }));
    cleanup();

    renderCookMode();
    expect(screen.getByText(/Step 2 of 3/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Mark step 1 as not done' })).toBeTruthy();
  });

  it('finishing the last step shows the wrap-up and clears the session', () => {
    renderCookMode();
    fireEvent.click(screen.getByRole('button', { name: /Done, next/ }));
    fireEvent.click(screen.getByRole('button', { name: /Done, next/ }));
    fireEvent.click(screen.getByRole('button', { name: /Finish/ }));
    expect(screen.getByText('Done!')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Back to recipe' }));
    expect(screen.getByText('Recipe page')).toBeTruthy();
    expect(localStorage.getItem('kl.cook.7')).toBeNull();
  });

  it('"Log a cook" on the wrap-up opens the log prefilled with servings and time taken', () => {
    renderCookMode();
    fireEvent.click(screen.getByRole('button', { name: /Done, next/ }));
    fireEvent.click(screen.getByRole('button', { name: /Done, next/ }));
    fireEvent.click(screen.getByRole('button', { name: /Finish/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Log a cook' }));

    const dialog = screen.getByRole('dialog', { name: 'Log a cook' });
    expect((dialog.querySelector('input[type="number"]') as HTMLInputElement).value).toBe('2');
    expect((dialog.querySelector('textarea') as HTMLTextAreaElement).value).toMatch(/^Took \d+ min/);

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saveCookLog).toHaveBeenCalledWith(
      expect.objectContaining({ input: expect.objectContaining({ servings: 2 }) }),
      expect.anything(),
    );
  });

  it("a step timer counts down and raises the time's-up banner", () => {
    vi.useFakeTimers();
    renderCookMode();

    fireEvent.click(screen.getByRole('button', { name: 'Start a 1 min timer' }));
    expect(screen.getByRole('button', { name: 'Pause Marinate' })).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(61_000);
    });
    expect(screen.getByRole('alert').textContent).toContain("Marinate · time's up");
  });
});
