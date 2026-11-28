import { create } from 'zustand';
import type { UnitSystem } from '@/lib/units';

const UNITS_KEY = 'kl.units';

/** Original vs metric amounts; one setting for every recipe, the detail page, Cook Mode and Copy. */
export const useUnitStore = create<{ system: UnitSystem; setSystem: (system: UnitSystem) => void }>((set) => ({
  system: localStorage.getItem(UNITS_KEY) === 'metric' ? 'metric' : 'original',
  setSystem: (system) => {
    localStorage.setItem(UNITS_KEY, system);
    set({ system });
  },
}));

export function useUnitSystem(): UnitSystem {
  return useUnitStore((state) => state.system);
}
