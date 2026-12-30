import type { PhotoAdded } from '@hana/core';

/** One photographed page on its way to the server. */
export interface Shot {
  key: number;
  uri: string;
  /** Set once the server has it. */
  sent?: PhotoAdded;
  /** Why it did not get there. */
  problem?: string;
  /** Somebody wants it although it is blurry. */
  kept?: boolean;
}

type Change = { add: Shot } | { drop: number } | { sent: number; photo: PhotoAdded; uri?: string } | { lost: number; why: string } | { again: number } | { keep: number };

const patch = (shots: Shot[], key: number, more: Partial<Shot>) => shots.map((s) => (s.key === key ? { ...s, ...more } : s));

export function change(shots: Shot[], c: Change): Shot[] {
  if ('add' in c) return [...shots, c.add];
  if ('drop' in c) return shots.filter((s) => s.key !== c.drop);
  if ('sent' in c) return patch(shots, c.sent, { sent: c.photo, ...(c.uri && { uri: c.uri }) });
  if ('lost' in c) return patch(shots, c.lost, { problem: c.why });
  if ('again' in c) return patch(shots, c.again, { problem: undefined });
  return patch(shots, c.keep, { kept: true });
}

export function stateOf(shots: Shot[]) {
  /** Hard to read, and nobody has said yet what to do with it. */
  const bad = shots.find((s) => s.sent?.problem && !s.kept);
  const lost = shots.find((s) => s.problem);
  const sending = shots.some((s) => !s.sent && !s.problem);
  const ready = shots.length && !bad && !lost && !sending ? shots.map((s) => s.sent!.photoId) : null;
  return { bad, lost, sending, ready };
}
