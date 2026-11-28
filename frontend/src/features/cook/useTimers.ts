import { useEffect, useRef, useState } from 'react';
import { hasRunningTimer, settleTimers, type CookSession, type CookTimer } from '@/lib/cookSession';

const TICK_MS = 250;

/**
 * Drives the countdown display and flips finished timers to "done". Ticks only while a timer runs.
 * Returning to the tab re-checks at once, so a timer that ended while the phone slept alerts
 * immediately (design §4.3).
 */
export function useTimers(
  session: CookSession | null,
  update: (change: (session: CookSession, now: number) => CookSession) => void,
  onFinished: (timers: CookTimer[]) => void,
): number {
  const [now, setNow] = useState(() => Date.now());
  const onFinishedRef = useRef(onFinished);
  onFinishedRef.current = onFinished;

  const running = session ? hasRunningTimer(session) : false;

  useEffect(() => {
    if (!running) return;
    const interval = window.setInterval(() => setNow(Date.now()), TICK_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') setNow(Date.now());
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [running]);

  useEffect(() => {
    if (!session) return;
    const { finished } = settleTimers(session, now);
    if (finished.length === 0) return;
    update((current, at) => settleTimers(current, at).session);
    onFinishedRef.current(finished);
  }, [session, now, update]);

  return now;
}
