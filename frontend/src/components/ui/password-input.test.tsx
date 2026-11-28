// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PasswordInput } from './password-input';

afterEach(cleanup);

describe('PasswordInput', () => {
  it('always offers its own show/hide toggle and keeps the typed value', () => {
    render(<PasswordInput aria-label="Password" defaultValue="secret12" />);
    const field = screen.getByLabelText('Password') as HTMLInputElement;
    expect(field.type).toBe('password');

    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(field.type).toBe('text');
    expect(field.value).toBe('secret12');

    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(field.type).toBe('password');
  });

  it('warns about Caps Lock only while the field has focus', () => {
    render(<PasswordInput aria-label="Password" />);
    const field = screen.getByLabelText('Password');

    fireEvent.focus(field);
    fireEvent.keyDown(field, { key: 'A', modifierCapsLock: true });
    expect(screen.getByText('Caps Lock is on')).toBeTruthy();

    fireEvent.blur(field);
    expect(screen.queryByText('Caps Lock is on')).toBeNull();
  });
});
