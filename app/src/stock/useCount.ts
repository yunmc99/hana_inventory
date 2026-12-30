import { countText, MAX_COUNT, parseCount } from '@hana/core';
import { useState } from 'react';

export type CountChange = { set: number } | { add: number };

const clamp = (n: number) => Math.min(MAX_COUNT, Math.max(0, n));

/**
 * What a person is doing to a count. Pressing + and − is kept as an amount to add, so what another
 * phone changed meanwhile is not lost. Typing a number means "this is how many there are".
 */
export function useCount(stock: number | null) {
  const [typed, setTyped] = useState<string | null>(null);
  const [added, setAdded] = useState(0);

  const text = typed ?? (stock === null ? '' : countText(clamp(stock + added)));
  const n = parseCount(text);
  const change: CountChange | null = n === null ? null : typed === null && added ? { add: n - stock! } : { set: n };
  const problem = n !== null || !text.trim() ? null : /^[\d,\s]+$/.test(text) ? `${countText(MAX_COUNT)}개까지만 넣을 수 있어요` : '개수는 숫자로만 넣어 주세요';

  return {
    text,
    n,
    change,
    problem,
    /** The person has typed or pressed something that is not saved. */
    touched: typed !== null || added !== 0,
    type: setTyped,
    add(by: number) {
      if (typed === null && stock !== null) setAdded(clamp(stock + added + by) - stock);
      else setTyped(countText(clamp((n ?? 0) + by)));
    },
    reset() {
      setTyped(null);
      setAdded(0);
    },
  };
}
export type Count = ReturnType<typeof useCount>;
