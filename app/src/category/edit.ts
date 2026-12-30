import { type Art, type Category, type CategoryPatch, nameKey } from '@hana/core';

/** One finer kind while its category is edited. `was` is its name so far, and is missing for a new one. */
export interface Sub {
  key: string;
  was?: string;
  name: string;
  /** Taken out, but it can still come back. */
  out?: true;
}
export interface Form {
  name: string;
  art: Art;
  subs: Sub[];
}

export const formOf = (c: Pick<Category, 'name' | 'art' | 'subs'>): Form => ({ name: c.name, art: c.art, subs: c.subs.map((name) => ({ key: name, was: name, name })) });

export const isNew = (s: Sub) => s.was === undefined;
export const renamed = (s: Sub) => !isNew(s) && s.name.trim() !== s.was;

export function addSub(subs: Sub[]): Sub[] {
  const last = Math.max(0, ...subs.filter(isNew).map((s) => Number(s.key.slice(1))));
  // A name never starts like this, because the server takes the spaces off.
  return [...subs, { key: ` ${last + 1}`, name: '' }];
}
/** A new one simply goes away. One with products under it can be taken back until the person saves. */
export const remove = (subs: Sub[], key: string): Sub[] => subs.filter((s) => s.key !== key || !isNew(s)).map((s) => (s.key === key ? { ...s, out: true } : s));
export const restore = (subs: Sub[], key: string): Sub[] => subs.map(({ out, ...s }) => (out && s.key !== key ? { ...s, out } : s));

export function read({ name, art, subs }: Form): { patch: CategoryPatch } | { problem: string } {
  if (!nameKey(name)) return { problem: '이름을 넣어 주세요' };
  const kept = subs.filter((s) => !s.out && !(isNew(s) && !s.name.trim()));
  if (kept.some((s) => !nameKey(s.name))) return { problem: '종류 이름을 넣어 주세요' };
  if (new Set(kept.map((s) => nameKey(s.name))).size < kept.length) return { problem: '같은 종류가 두 개 있어요' };
  return { patch: { name: name.trim(), art, subs: kept.map((s) => ({ ...(!isNew(s) && { was: s.was }), name: s.name.trim() })) } };
}
