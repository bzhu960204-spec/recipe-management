import * as React from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Input } from './input';

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  /** Sizing for the whole control (field, toggle and hint), e.g. "max-w-xs". */
  containerClassName?: string;
};

/**
 * Password field with its own show/hide toggle, so it behaves the same in every browser
 * (Edge's built-in reveal button is hidden in index.css; it only appears while freshly typing),
 * plus a Caps Lock hint while the field has focus.
 */
export const PasswordInput = React.forwardRef<HTMLInputElement, Props>(
  ({ className, containerClassName, onKeyDown, onKeyUp, onFocus, onBlur, ...props }, ref) => {
    const [visible, setVisible] = React.useState(false);
    const [capsLock, setCapsLock] = React.useState(false);
    const [focused, setFocused] = React.useState(false);

    const readCapsLock = (event: React.KeyboardEvent<HTMLInputElement>) =>
      setCapsLock(event.getModifierState?.('CapsLock') ?? false);

    return (
      <div className={cn('w-full', containerClassName)}>
        <div className="relative">
          <Input
            ref={ref}
            type={visible ? 'text' : 'password'}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className={cn('pr-10', className)}
            onKeyDown={(event) => {
              readCapsLock(event);
              onKeyDown?.(event);
            }}
            onKeyUp={(event) => {
              readCapsLock(event);
              onKeyUp?.(event);
            }}
            onFocus={(event) => {
              setFocused(true);
              onFocus?.(event);
            }}
            onBlur={(event) => {
              setFocused(false);
              onBlur?.(event);
            }}
            {...props}
          />
          <button
            type="button"
            aria-label={visible ? 'Hide password' : 'Show password'}
            aria-pressed={visible}
            title={visible ? 'Hide password' : 'Show password'}
            disabled={props.disabled}
            // Keep focus (and the caret) in the field when toggling.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setVisible((value) => !value)}
            className="absolute inset-y-0 right-0 grid w-10 place-items-center rounded-r-[var(--radius-control)] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 [&_svg]:size-4"
          >
            {visible ? <EyeOff /> : <Eye />}
          </button>
        </div>
        {focused && capsLock && (
          <p className="mt-1 px-1 text-xs text-amber-600" role="status">
            Caps Lock is on
          </p>
        )}
      </div>
    );
  },
);
PasswordInput.displayName = 'PasswordInput';
