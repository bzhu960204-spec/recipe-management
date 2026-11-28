import { createPortal } from 'react-dom';
import { NotebookPen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatMinutes } from '@/lib/quantity';

/** Shown after the last step (design §4.6). Leaving it ends the cook session. */
export function CompletionSheet({
  title,
  startedAt,
  onLogCook,
  onBack,
}: {
  title: string;
  startedAt: number;
  onLogCook: (minutes: number) => void;
  onBack: () => void;
}) {
  const minutes = Math.max(1, Math.round((Date.now() - startedAt) / 60_000));

  return createPortal(
    <div
      className="fixed inset-0 z-[60] grid place-items-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cook-done-title"
    >
      <div className="w-full max-w-sm rounded-[var(--radius-card)] border border-border bg-card p-6 text-center shadow-lg">
        <p className="text-4xl" aria-hidden="true">
          🎉
        </p>
        <h2 id="cook-done-title" className="mt-2 text-2xl font-bold">
          Done!
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {title} · cooked in {formatMinutes(minutes)}
        </p>
        <div className="mt-6 grid gap-2">
          <Button variant="primary" size="lg" onClick={() => onLogCook(minutes)}>
            <NotebookPen />
            Log a cook
          </Button>
          <Button variant="outline" size="lg" onClick={onBack}>
            Back to recipe
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
