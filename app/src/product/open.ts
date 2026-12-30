import type { useRouter } from 'expo-router';

/** Where the person came from: the camera, the shelves, or counting everything for the first time. */
export type From = 'scan' | 'stock' | 'count';
export const HOME = { scan: '/scan', stock: '/stock', count: '/settings/count' } as const;
export const fromOf = (from: string | undefined): From => (from === 'scan' || from === 'count' ? from : 'stock');

type Router = ReturnType<typeof useRouter>;

/** Leaves the steps that are done behind, so going back leads to the camera or the shelves and not into a finished form. */
export const leave = (router: Router, from: From) => router.dismissTo(HOME[from]);

export function openFresh(router: Router, id: string, from: From) {
  leave(router, from);
  router.push({ pathname: '/product/[id]', params: { id, from } });
}
