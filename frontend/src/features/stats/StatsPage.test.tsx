// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { localToday } from '@/lib/cookLog';
import { addDays } from '@/lib/cookStats';
import type { CookLogEntry } from '@/lib/types';
import { StatsPage } from './StatsPage';

const { api } = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn(), upload: vi.fn() },
}));
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), api }));

function Search() {
  return <span data-testid="search">{useLocation().search}</span>;
}

function renderPage(entries: CookLogEntry[], url = '/stats') {
  api.get.mockResolvedValue(entries);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <StatsPage />
        <Search />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const daysAgo = (days: number) => addDays(localToday(), -days);
const entry = (id: number, recipeId: number, title: string, days: number, rating: number | null = null) => ({
  id,
  recipeId,
  recipeTitle: title,
  cookedOn: daysAgo(days),
  rating,
});

const tile = (label: string) => screen.getByText(label, { selector: 'p' }).parentElement!;

beforeEach(() => Object.values(api).forEach((fn) => fn.mockReset()));
afterEach(cleanup);

describe('StatsPage', () => {
  it('explains where stats come from when nothing is logged', async () => {
    renderPage([]);

    expect(await screen.findByText('No cooks logged yet')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Period' })).toBeNull();
    expect(api.get).toHaveBeenCalledWith('/api/cooks');
  });

  it('shows the period totals and top dishes, and keeps the chosen period in the address', async () => {
    renderPage([
      entry(1, 1, 'Tomato and egg', 3, 4),
      entry(2, 1, 'Tomato and egg', 10, 5),
      entry(3, 2, 'Mapo tofu', 100),
    ]);

    await screen.findByText('Most cooked');
    expect(within(tile('Cooks')).getByText('3')).toBeTruthy();
    expect(within(tile('Avg rating')).getByText('★ 4.5')).toBeTruthy();
    expect(within(tile('Avg rating')).getByText('2 of 3 rated')).toBeTruthy();
    const top = screen.getAllByRole('link').map((link) => link.textContent);
    expect(top[0]).toContain('Tomato and egg');
    expect(top[0]).toContain('2×');
    expect(screen.getByText('Cooks per month')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '30 days' }));

    expect(within(tile('Cooks')).getByText('2')).toBeTruthy();
    expect(screen.queryByText('Mapo tofu')).toBeNull();
    expect(screen.getByText('Cooks per week')).toBeTruthy();
    expect(screen.getByTestId('search').textContent).toBe('?range=30d');
  });

  it('opens on the period from the address', async () => {
    renderPage([entry(1, 1, 'Tomato and egg', 3)], '/stats?range=all');

    expect((await screen.findByRole('button', { name: 'All time' })).getAttribute('aria-pressed')).toBe('true');
  });

  it('says so when nothing was cooked in the period', async () => {
    renderPage([entry(1, 1, 'Tomato and egg', 100)], '/stats?range=30d');

    expect(await screen.findAllByText('Nothing cooked in this period.')).toHaveLength(2);
    expect(within(tile('Avg rating')).getByText('—')).toBeTruthy();
  });
});
