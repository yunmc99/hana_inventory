/** Supplier item codes are always looked up by this. */
export const codeKey = (code: string): string => code.replace(/\s/g, '').toUpperCase();

/** Two names with the same key are the same name: spaces, punctuation and case do not count. */
export const nameKey = (s: string): string => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** A supplier's name for a product without its size and item number, for example "농심)신라면 4/4/120g". */
export function tidyName(name: string): string {
  const tidy = name
    .replace(/\s*#\d{4,}\s*$/, '')
    .replace(/(?<=[^\d\s])\s*(?<![\d./])\d+\/\d[\da-z.,/()#*\s]*$/i, '')
    .replace(/^([^()\s]{2,8})\)\s*/, '$1 ')
    .trim();
  return tidy || name.trim();
}

const MAKERS =
  '농심|오뚜기|삼양|팔도|풀무원|청정원|대상|동원|해태|롯데|오리온|크라운|샘표|빙그레|매일|남양|종가집?|비비고|CJ|씨제이|하림|사조|해찬들|백설|동서|웅진|광동|한성';
const MAKER = new RegExp(`\\((?:${MAKERS})\\)`, 'gi');
const SIZE = /\d+(?:\.\d+)?\s*(?:kg|g|ml|l|oz|lb)(?![a-z])/gi;

/** Every two letters that stand together in a name, without the maker and the size. */
export function pairs(name: string): Map<string, number> {
  const bare = nameKey(
    name
      .normalize('NFKC')
      .replace(/^[^()[\]]{1,8}\)/, '') // "농심)신라면"
      .replace(MAKER, '')
      .replace(SIZE, ''),
  );
  const out = new Map<string, number>();
  for (let i = 0; i < bare.length - 1; i++) {
    const pair = bare.slice(i, i + 2);
    out.set(pair, (out.get(pair) ?? 0) + 1);
  }
  return out;
}

/** 0 to 1: how much of two product names overlaps, ignoring the maker and the size. */
export const similarity = (a: string, b: string): number => overlap(pairs(a), pairs(b));

/** 0 to 1: how much two names have in common. */
export function overlap(x: Map<string, number>, y: Map<string, number>): number {
  let total = 0;
  let shared = 0;
  for (const n of x.values()) total += n;
  for (const [pair, n] of y) {
    total += n;
    shared += Math.min(n, x.get(pair) ?? 0);
  }
  return total ? (2 * shared) / total : 0;
}

/** How a word ends when it is read aloud, which decides the particle after it. */
function ending(word: string): 'open' | 'ㄹ' | 'closed' {
  const last = word.replace(/[^\p{L}\p{N}]+$/u, '').at(-1) ?? '';
  const code = last.charCodeAt(0) - 0xac00;
  // Syllables come in groups of 28 by their final sound: 0 is none and 8 is ㄹ.
  if (code >= 0 && code < 11_172) return code % 28 === 0 ? 'open' : code % 28 === 8 ? 'ㄹ' : 'closed';
  return /[036]/.test(last) ? 'closed' : /[178]/.test(last) ? 'ㄹ' : 'open';
}

/** The word with the particle that means "to": 라면으로, 주스로. */
export const ro = (word: string): string => `${word}${ending(word) === 'closed' ? '으로' : '로'}`;

/** The word as what is spoken of: 라면은, 주스는. */
export const eun = (word: string): string => `${word}${ending(word) === 'open' ? '는' : '은'}`;

/** "It is …": 라면이에요, 주스예요. */
export const yeyo = (word: string): string => `${word}${ending(word) === 'open' ? '예요' : '이에요'}`;
