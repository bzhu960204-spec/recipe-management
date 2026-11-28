import { create } from 'zustand';

const PANTRY_KEY = 'kl.pantry';

/** Staples nearly every kitchen has; they never count as "missing" when searching by ingredients on hand. */
export const DEFAULT_PANTRY = [
  '盐',
  '糖',
  '油',
  '水',
  '生抽',
  '老抽',
  '醋',
  '料酒',
  '胡椒',
  'salt',
  'sugar',
  'oil',
  'water',
  'pepper',
];

function load(): string[] {
  try {
    const stored = JSON.parse(localStorage.getItem(PANTRY_KEY) ?? 'null');
    if (Array.isArray(stored) && stored.every((item) => typeof item === 'string')) return stored;
  } catch {
    // A corrupted value falls back to the defaults.
  }
  return DEFAULT_PANTRY;
}

/** Kept on this device only (design decision F1), like the unit and Cook Mode settings. */
export const usePantryStore = create<{ items: string[]; setItems: (items: string[]) => void; reset: () => void }>(
  (set) => ({
    items: load(),
    setItems: (items) => {
      localStorage.setItem(PANTRY_KEY, JSON.stringify(items));
      set({ items });
    },
    reset: () => {
      localStorage.removeItem(PANTRY_KEY);
      set({ items: DEFAULT_PANTRY });
    },
  }),
);
