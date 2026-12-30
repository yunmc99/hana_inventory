import { newId } from '../api/id';

type Letter = { greeting?: string; closing?: string; requestId: string };
const letters = new Map<string, Letter>();

/** What was written for one company, kept while the app is open so that a look at another page does not lose it. */
export const letterTo = (supplierId: string): Letter => letters.get(supplierId) ?? { requestId: newId() };
export const keepLetter = (supplierId: string, letter: Letter) => void letters.set(supplierId, letter);
export const dropLetter = (supplierId: string) => void letters.delete(supplierId);
/** After an answer the next try is a new one. Without an answer it stays the same one, so that a company never gets two. */
export const answered = (supplierId: string) => keepLetter(supplierId, { ...letterTo(supplierId), requestId: newId() });
