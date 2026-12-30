import { getRandomBytes } from 'expo-crypto';

/** A random UUID. Built from bytes because `crypto.randomUUID` is missing on plain http pages, such as the app opened over the shop's wifi. */
export function newId(): string {
  const b = getRandomBytes(16);
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const hex = Array.from(b, (n) => n.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
