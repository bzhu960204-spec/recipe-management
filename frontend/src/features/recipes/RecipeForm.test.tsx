// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RecipeUpsert } from '@/lib/types';
import { RecipeForm } from './RecipeForm';

vi.mock('./queries', () => ({ useCategories: () => ({ data: [] }) }));

const recipe: RecipeUpsert = {
  title: 'Fish',
  ingredients: [
    { name: 'cod', section: 'Main', quantity: 300, unit: 'g' },
    { name: 'flour', section: 'Coating', quantity: null },
    { name: 'salt', section: 'Main', quantity: null },
  ],
  steps: [{ instruction: 'Coat' }, { instruction: 'Fry' }],
};

function renderForm(focus: string) {
  return render(
    <RecipeForm initial={recipe} focus={focus} submitLabel="Apply" onSubmit={vi.fn()} onCancel={vi.fn()} />,
  );
}

describe('RecipeForm focus', () => {
  afterEach(cleanup);

  it('opens the tab and flashes the field a warning points at', () => {
    const { container } = renderForm('steps[1].videoSeconds');

    expect(screen.getByRole('button', { name: /Method/ }).getAttribute('aria-current')).toBe('true');
    const field = container.querySelector('[data-path="steps[1].videoSeconds"]');
    expect(field?.classList.contains('kl-flash')).toBe(true);
    expect(document.activeElement).toBe(field?.querySelector('input'));
  });

  it('finds an ingredient by its position in the recipe, even when sections reorder the rows', () => {
    const { container } = renderForm('ingredients[2].quantity');

    expect(screen.getByRole('button', { name: /Ingredients/ }).getAttribute('aria-current')).toBe('true');
    const field = container.querySelector('.kl-flash');
    expect(field?.getAttribute('data-path')).toBe('ingredients[2].quantity');
    expect(
      (field?.closest('li')?.querySelector('[data-path="ingredients[2].name"] input') as HTMLInputElement).value,
    ).toBe('salt');
  });
});
