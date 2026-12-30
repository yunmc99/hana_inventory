import type { OrderUnit } from './order';
import { countText } from './units';

export interface OrderMailInput {
  shop: string;
  greeting: string;
  closing: string;
  lang: 'ko' | 'en';
  /** The day in the shop, as YYYY-MM-DD. */
  date: string;
  lines: { code: string | null; name: string; size: string; qty: number; unit: OrderUnit }[];
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const qtyText = (qty: number, unit: OrderUnit): string => `${countText(qty)}${unit === 'box' ? '박스' : '개'}`;
const qtyEnglish = (qty: number, unit: OrderUnit) => `${countText(qty)} ${unit === 'box' ? (qty === 1 ? 'box' : 'boxes') : qty === 1 ? 'pc' : 'pcs'}`;

/** What a company gets: its own code and name for each product, so that it finds them. No prices. */
export function orderMail({ shop, greeting, closing, lang, date, lines }: OrderMailInput): { subject: string; text: string } {
  const [, month, day] = date.split('-').map(Number) as [number, number, number];
  const ko = lang === 'ko';
  const list = lines.map((l, i) => `${i + 1}. ${[l.code || (ko ? '코드 없음' : 'No code'), l.name, l.size, (ko ? qtyText : qtyEnglish)(l.qty, l.unit)].filter(Boolean).join('  ')}`);
  const [hello, bye] = ko ? [greeting, closing] : [`Hello, this is ${shop}.\nPlease process the order below.`, 'Please reply with the delivery date.\nThank you.'];
  return {
    subject: ko ? `${shop} 발주서 ${month}월 ${day}일` : `${shop} purchase order, ${MONTHS[month - 1]} ${day}`,
    text: [hello.trim(), list.join('\n'), bye.trim()].filter(Boolean).join('\n\n'),
  };
}
