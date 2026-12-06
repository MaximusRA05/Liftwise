import { create } from 'zustand';

// Hands picked exercise ids from the picker screen back to the screen that opened it.
// The picker calls setPick(target, ids) and then router.back(). The caller reads the
// result on focus with takePick(target), which clears it so it is consumed only once.
//
// The detail screen opened from the picker uses the same store the other way round: its "Add"
// button calls requestAdd(id) and goes back, and the picker takes the request on focus.
interface PickState {
  pick: { target: string; ids: string[] } | null;
  setPick: (target: string, ids: string[]) => void;
  takePick: (target: string) => string[] | null;
  requested: string | null;
  requestAdd: (id: string) => void;
  takeRequested: () => string | null;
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
  requested: null,
  requestAdd: (id) => set({ requested: id }),
  takeRequested: () => {
    const id = get().requested;
    if (id !== null) set({ requested: null });
    return id;
  },
}));
