import type { Choice } from '@hana/core';
import { useSyncExternalStore } from 'react';
import { unsure } from '../api/hooks';
import { api, queries } from '../api/session';
import { useToast } from '../ui/Toast';
import { createDraft } from './draft';

export const draft = createDraft({ send: (id, choice) => api.write('PUT', `/api/cart/${id}`, choice), reread: () => queries.invalidateQueries() });

/** What was picked and is not stored yet, by product. */
export const usePicks = () => useSyncExternalStore(draft.listen, draft.now);

/** Changes the draft, and says so when the server does not want it. */
export function usePick() {
  const toast = useToast();
  return (productId: string, choice: Choice) => void draft.pick(productId, choice).catch((error: Error) => toast.show(unsure(error).message));
}
