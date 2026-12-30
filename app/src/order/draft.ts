import type { Choice } from '@hana/core';

type Picks = Readonly<Record<string, Choice>>;
type Options = { send: (productId: string, choice: Choice) => Promise<unknown>; /** Asks the server again for everything on the screen. */ reread: () => Promise<unknown> };

/**
 * What someone picks shows at once, over what the server said last. The changes go out one after another,
 * and of a product that was changed again meanwhile only the last one.
 */
export function createDraft({ send, reread }: Options) {
  let picks: Picks = {};
  let sending: Promise<Map<string, Error>> | null = null;
  const unsent = new Set<string>();
  const listeners = new Set<() => void>();
  const show = (next: Picks) => {
    picks = next;
    listeners.forEach((tell) => tell());
  };

  async function sendAll() {
    const refused = new Map<string, Error>();
    do {
      for (const id of unsent) {
        unsent.delete(id);
        try {
          await send(id, picks[id]!);
          refused.delete(id);
        } catch (error) {
          if (unsent.has(id)) continue;
          refused.set(id, error as Error);
          show(Object.fromEntries(Object.entries(picks).filter(([other]) => other !== id)));
        }
      }
      await reread();
    } while (unsent.size);
    sending = null;
    show({});
    return refused;
  }

  return {
    now: () => picks,
    listen: (tell: () => void) => (listeners.add(tell), () => void listeners.delete(tell)),
    async pick(productId: string, choice: Choice) {
      show({ ...picks, [productId]: choice });
      unsent.add(productId);
      const error = (await (sending ??= sendAll())).get(productId);
      if (error) throw error;
    },
    settled: async () => void (await sending),
  };
}
