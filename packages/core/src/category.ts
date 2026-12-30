import { RULES } from './category-rules';

// JavaScript's \b only knows Latin letters, and most of these names are Korean.
const W = '[\\p{L}\\p{N}_]';
const EDGE = `(?:(?<=${W})(?!${W})|(?<!${W})(?=${W}))`;
const COMPILED = RULES.map(([category, sub, pattern]) => ({ category, sub, pattern: new RegExp(pattern.source.replaceAll('\\b', EDGE), 'iu') }));

/** The drawings the app has for products without a photo. */
export const ARTS = [
  'bag', 'box', 'pill', 'pot', 'can', 'yakult', 'snack', 'pie', 'pepero', 'candy', 'ramen', 'udon', 'mandu', 'icebar', 'curry', 'rice',
  'tofu', 'kimchi', 'laver', 'fish', 'pear', 'sack', 'soy', 'gochujang', 'sesame', 'house',
] as const;
export type Art = (typeof ARTS)[number];

/** Where a finer kind has its own drawing. Every other product uses the drawing of its category. */
const SUB_ART: Record<string, Art> = {
  '스낵': 'snack', '초콜릿': 'pepero', '쿠키와 빵': 'pie', '사탕과 젤리': 'candy',
  '장': 'gochujang', '소스': 'soy', '기름과 조미료': 'sesame',
  '봉지라면': 'ramen', '컵라면': 'udon', '국수와 당면': 'udon',
  '탄산과 주스': 'can', '우유와 두유': 'yakult',
  '밥과 죽': 'rice', '카레': 'curry', '국과 찌개': 'pot',
};

export const artOf = (categoryArt: string | null, sub: string): Art => SUB_ART[sub] ?? (categoryArt as Art | null) ?? 'bag';

/** The categories the app starts with. The owner can add, rename and remove them later. */
export const CATEGORIES: readonly { name: string; art: Art; subs: string[] }[] = [
  { name: '과자', art: 'snack', subs: ['스낵', '초콜릿', '쿠키와 빵', '사탕과 젤리'] },
  { name: '소스와 양념', art: 'gochujang', subs: ['장', '소스', '기름과 조미료'] },
  { name: '라면과 국수', art: 'ramen', subs: ['봉지라면', '컵라면', '국수와 당면'] },
  { name: '음료', art: 'can', subs: ['탄산과 주스', '커피와 차', '우유와 두유'] },
  { name: '냉동식품', art: 'mandu', subs: ['만두', '전과 튀김', '빵과 디저트'] },
  { name: '즉석식품', art: 'curry', subs: ['국과 찌개', '밥과 죽', '카레', '떡볶이'] },
  { name: '두부와 떡', art: 'tofu', subs: ['두부와 어묵', '떡'] },
  { name: '김치와 반찬', art: 'kimchi', subs: ['김치', '절임과 반찬', '젓갈'] },
  { name: '쌀과 가루', art: 'sack', subs: ['쌀과 잡곡', '가루'] },
  { name: '고기와 생선', art: 'fish', subs: ['생선과 해물', '고기와 햄'] },
  { name: '김과 건어물', art: 'laver', subs: ['김', '미역과 멸치'] },
  { name: '채소와 과일', art: 'pear', subs: [] },
  { name: '아이스크림', art: 'icebar', subs: [] },
  { name: '생활용품', art: 'house', subs: [] },
];

export interface CategoryGuess {
  category: string;
  sub: string;
}

export function guessCategory(ko: string, en: string, frozen: boolean): CategoryGuess | null {
  const text = `${ko.replace(/^[^)\]]{1,8}\)/, '')} ¦ ${en}`;
  const hit = COMPILED.find(({ pattern }) => pattern.test(text));
  if (!hit) return frozen ? { category: '냉동식품', sub: '' } : null;
  const { category, sub } = hit;
  if (frozen && category === '과자') return { category: '냉동식품', sub: '빵과 디저트' };
  if (frozen && category === '쌀과 가루' && sub !== '쌀과 잡곡') return { category: '냉동식품', sub: '' };
  return { category, sub };
}
