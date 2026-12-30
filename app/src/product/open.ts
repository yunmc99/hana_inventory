import type { ProductRow } from '@hana/core';
import type { Href, useRouter } from 'expo-router';

/** Where the person came from: the camera, the shelves, or counting everything for the first time. */
type From = 'scan' | 'stock' | 'count';

/** The way back, as the address carries it from page to page. `into` and `sub` name the shelf that goods are being added to, if any. */
export type Way = { from: From } | { from: From; into: string; sub: string };
type Params = { from?: string; into?: string; sub?: string };

export const wayOf = ({ from, into, sub = '' }: Params): Way => ({ from: from === 'scan' || from === 'count' ? from : 'stock', ...(into && { into, sub }) });

/** The shelf that goods are being added to. */
export const shelfOf = (way: Way): Href => ('into' in way ? { pathname: '/stock/[category]', params: { category: way.into } } : '/stock');

/** Whether goods that were to be added to a shelf stand on another one. Those no longer sold stand on none. */
export const isElsewhere = (way: Way, p: ProductRow) => 'into' in way && !p.stoppedAt && (p.categoryId !== way.into || (!!way.sub && p.sub !== way.sub));

export function homeOf(way: Way): Href {
  if (way.from === 'count') return '/settings/count';
  if (way.from === 'stock') return shelfOf(way);
  return 'into' in way ? { pathname: '/scan', params: { into: way.into, sub: way.sub } } : '/scan';
}

type Router = ReturnType<typeof useRouter>;

/** Leaves the steps that are done behind, so going back leads to the camera or the shelves and not into a finished form. */
export const leave = (router: Router, way: Way) => router.dismissTo(homeOf(way));

export function openFresh(router: Router, id: string, way: Way) {
  leave(router, way);
  router.push({ pathname: '/product/[id]', params: { id, ...way } });
}
