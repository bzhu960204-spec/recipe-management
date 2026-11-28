import { useRef } from 'react';
import type { PointerEvent } from 'react';

const MIN_DISTANCE = 60;
const DOMINANCE = 1.5;

/**
 * Horizontal swipe detection on Pointer Events. A swipe must travel 60px and be clearly more
 * horizontal than vertical, so ordinary scrolling never changes step. Pair with `touch-action: pan-y`.
 */
export function useSwipe(handlers: { onSwipeLeft: () => void; onSwipeRight: () => void }) {
  const start = useRef<{ x: number; y: number; id: number } | null>(null);

  return {
    onPointerDown: (event: PointerEvent) => {
      start.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
    },
    onPointerUp: (event: PointerEvent) => {
      const origin = start.current;
      start.current = null;
      if (!origin || origin.id !== event.pointerId) return;
      const dx = event.clientX - origin.x;
      const dy = event.clientY - origin.y;
      if (Math.abs(dx) < MIN_DISTANCE || Math.abs(dx) < Math.abs(dy) * DOMINANCE) return;
      if (dx < 0) handlers.onSwipeLeft();
      else handlers.onSwipeRight();
    },
    onPointerCancel: () => {
      start.current = null;
    },
  };
}
