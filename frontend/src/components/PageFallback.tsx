import { Loader2 } from 'lucide-react';

/** Shown for the moment a lazily loaded page is being fetched. */
export function PageFallback() {
  return (
    <div className="grid h-full min-h-40 place-items-center text-muted-foreground" role="status">
      <Loader2 className="size-5 animate-spin" aria-label="Loading" />
    </div>
  );
}
