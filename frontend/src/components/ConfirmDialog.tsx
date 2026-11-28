import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { settleConfirm as settle, useConfirmStore } from '@/lib/confirm';

/** Mounted once at the root; renders whichever confirmation is pending (see lib/confirm.ts). */
export function ConfirmHost() {
  const request = useConfirmStore((state) => state.request);
  const confirmButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!request) return;
    confirmButton.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') settle(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [request]);

  if (!request) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) settle(false);
      }}
    >
      <div className="w-full max-w-sm rounded-[var(--radius-card)] border border-border bg-card p-5 shadow-lg">
        <h2 id="confirm-title" className="text-lg font-semibold">
          {request.title}
        </h2>
        {request.description && <p className="mt-1.5 text-sm text-muted-foreground">{request.description}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => settle(false)}>
            Cancel
          </Button>
          <Button
            ref={confirmButton}
            type="button"
            variant={request.destructive ? 'destructive' : 'primary'}
            onClick={() => settle(true)}
          >
            {request.confirmLabel ?? 'Confirm'}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
