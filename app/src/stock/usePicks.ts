import type { ProductRow } from '@hana/core';
import { useCallback, useState } from 'react';

type Picks = Map<string, ProductRow>;

/** Products that are chosen to do one thing with all of them. They stay chosen while another tab or a search hides them. */
export function usePicks() {
  const [picks, setPicks] = useState<Picks | null>(null);
  const change = (how: (now: Picks) => void) =>
    setPicks((now) => {
      const next = new Map(now);
      how(next);
      return next;
    });
  // It never changes, so a press draws only the product that was pressed.
  const toggle = useCallback((p: ProductRow) => change((now) => (now.has(p.id) ? now.delete(p.id) : now.set(p.id, p))), []);
  return {
    on: !!picks,
    products: [...(picks?.values() ?? [])],
    has: (id: string) => !!picks?.has(id),
    start: () => setPicks(new Map()),
    stop: useCallback(() => setPicks(null), []),
    toggle,
    add: (rows: ProductRow[]) => change((now) => rows.forEach((p) => now.set(p.id, p))),
    drop: (rows: ProductRow[]) => change((now) => rows.forEach((p) => now.delete(p.id))),
  };
}
