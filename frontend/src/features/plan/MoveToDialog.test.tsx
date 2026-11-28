// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { weekDays } from '@/lib/mealPlan';
import { MoveToDialog } from './MoveToDialog';

afterEach(cleanup);

describe('MoveToDialog', () => {
  const days = weekDays('2026-11-30');

  it('moves to the chosen day and meal', () => {
    const onMove = vi.fn();
    render(<MoveToDialog title="Fish" days={days} date="2026-11-30" slot="LUNCH" onMove={onMove} onClose={() => {}} />);
    const move = screen.getByRole('button', { name: 'Move' }) as HTMLButtonElement;
    expect(move.disabled).toBe(true);

    fireEvent.click(screen.getByRole('radio', { name: 'Wed 2 Dec' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Dinner' }));
    fireEvent.click(move);

    expect(onMove).toHaveBeenCalledWith('2026-12-02', 'DINNER');
  });

  it('reaches a day outside the week through the date field', () => {
    const onMove = vi.fn();
    render(<MoveToDialog title="Fish" days={days} date="2026-11-30" slot="LUNCH" onMove={onMove} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText('Or another day'), { target: { value: '2026-12-09' } });
    fireEvent.click(screen.getByRole('button', { name: 'Move' }));

    expect(onMove).toHaveBeenCalledWith('2026-12-09', 'LUNCH');
  });

  it('closes on Escape without moving', () => {
    const onMove = vi.fn();
    const onClose = vi.fn();
    render(<MoveToDialog title="Fish" days={days} date="2026-11-30" slot="LUNCH" onMove={onMove} onClose={onClose} />);
    fireEvent.keyDown(window, { key: 'Escape' });

    expect(onClose).toHaveBeenCalled();
    expect(onMove).not.toHaveBeenCalled();
  });
});
