import { newId } from './id';

/**
 * Request ids for one button. Pressed again with the same words, because the answer got lost, the request
 * goes out under the same id, and the server does it only once.
 */
export function sameId(make = newId) {
  let asked = { text: '', id: '' };
  return (input: unknown): string => {
    const text = JSON.stringify(input);
    if (asked.text !== text) asked = { text, id: make() };
    return asked.id;
  };
}
