import type { useRouter } from 'expo-router';

/** Where the person came from: the camera, or the shelves. */
export type From = 'scan' | 'stock';
const HOME = { scan: '/scan', stock: '/stock' } as const;
export const fromOf = (from: string | undefined): From => (from === 'scan' ? 'scan' : 'stock');

type Router = ReturnType<typeof useRouter>;

/** Leaves the steps that are done behind, so going back leads to the camera or the shelves and not into a finished form. */
export const leave = (router: Router, from: From) => router.dismissTo(HOME[from]);

export function openFresh(router: Router, id: string, from: From) {
  leave(router, from);
  router.push({ pathname: '/product/[id]', params: { id, from } });
}
