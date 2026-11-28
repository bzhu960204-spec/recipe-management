import { useEffect } from 'react';

const APP_NAME = 'Kitchen Ledger';

/** "炸鱼柳 · Kitchen Ledger" while mounted. Pass null to leave the title to someone else (e.g. a child page). */
export function useDocumentTitle(title: string | null | undefined) {
  useEffect(() => {
    if (!title) return;
    document.title = `${title} · ${APP_NAME}`;
    return () => {
      document.title = APP_NAME;
    };
  }, [title]);
}
