import { create } from 'zustand';

// Hands picked exercise ids from the picker screen back to the screen that opened it.
// The picker calls setPick(target, ids) and then router.back(). The caller reads the
// result on focus with takePick(target), which clears it so it is consumed only once.
interface PickState {
  pick: { target: string; ids: string[] } | null;
  setPick: (target: string, ids: string[]) => void;
  takePick: (target: string) => string[] | null;
}

export const usePickStore = create<PickState>((set, get) => ({
  pick: null,
  setPick: (target, ids) => set({ pick: { target, ids } }),
  takePick: (target) => {
    const pick = get().pick;
    if (!pick || pick.target !== target) return null;
    set({ pick: null });
    return pick.ids;
  },
}));
