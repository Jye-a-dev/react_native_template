import { create } from 'zustand';
import type { ExampleFilter } from '@/features/example/types/example.types';

interface ExampleState {
  filter: ExampleFilter;
  count: number;
  setFilter: (filter: ExampleFilter) => void;
  increment: () => void;
  reset: () => void;
}

export const useExampleStore = create<ExampleState>(set => ({
  filter: 'all',
  count: 0,
  setFilter: filter => set({ filter }),
  increment: () => set(state => ({ count: state.count + 1 })),
  reset: () => set({ filter: 'all', count: 0 }),
}));
