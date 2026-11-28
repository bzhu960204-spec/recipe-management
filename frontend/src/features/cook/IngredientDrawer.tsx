import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/**
 * Ingredients while cooking: a bottom sheet in a narrow Cook Mode container, a right-hand column
 * once the container is ≥768px (`@3xl`). Must render inside the Cook Mode `@container`.
 */
export function IngredientDrawer({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/40 @3xl:hidden" onClick={onClose} aria-hidden="true" />
      <aside
        aria-label="Ingredients"
        className={cn(
          'fixed inset-x-0 bottom-0 z-50 flex max-h-[70vh] flex-col rounded-t-[var(--radius-card)] border-t border-border bg-card shadow-lg',
          '@3xl:static @3xl:z-auto @3xl:max-h-none @3xl:w-[320px] @3xl:shrink-0 @3xl:rounded-none @3xl:border-l @3xl:border-t-0 @3xl:shadow-none',
        )}
      >
        <div className="flex items-center justify-between px-4 pt-2 @3xl:pt-3">
          <span className="mx-auto h-1.5 w-10 rounded-full bg-border @3xl:hidden" aria-hidden="true" />
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close ingredients"
            onClick={onClose}
            className="absolute right-2 top-1 @3xl:static @3xl:ml-auto"
          >
            <X />
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {children}
        </div>
      </aside>
    </>
  );
}
