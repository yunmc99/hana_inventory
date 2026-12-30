import type { OrderUnit } from './order';
import { countText } from './units';

export interface OrderMailInput {
  shop: string;
  lang: 'ko' | 'en';
  greeting: string;
  closing: string;
  /** The day in the shop, as YYYY-MM-DD. */
  date: string;
  lines: { code: string | null; name: string; size: string; qty: number; unit: OrderUnit }[];
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const qtyText = (qty: number, unit: OrderUnit | 'lb'): string => `${countText(qty)}${unit === 'box' ? '박스' : unit === 'lb' ? ' lb' : '개'}`;
const qtyEnglish = (qty: number, unit: OrderUnit) => `${countText(qty)} ${unit === 'box' ? (qty === 1 ? 'box' : 'boxes') : qty === 1 ? 'pc' : 'pcs'}`;

/** How the email of a company begins and ends unless someone changes it. The shop's own words are Korean. */
export const orderWords = ({ shop, greeting, closing, lang }: Omit<OrderMailInput, 'date' | 'lines'>): { greeting: string; closing: string } =>
  lang === 'ko' ? { greeting, closing } : { greeting: `Hello, this is ${shop}.\nPlease process the order below.`, closing: 'Please reply with the delivery date.\nThank you.' };

/** What a company gets: its own code and name for each product, so that it finds them. No prices. */
export function orderMail({ shop, greeting, closing, lang, date, lines }: OrderMailInput): { subject: string; text: string } {
  const [, month, day] = date.split('-').map(Number) as [number, number, number];
  const ko = lang === 'ko';
  const list = lines.map((l, i) => `${i + 1}. ${[l.code || (ko ? '코드 없음' : 'No code'), l.name, l.size, (ko ? qtyText : qtyEnglish)(l.qty, l.unit)].filter(Boolean).join('  ')}`);
  return {
    subject: ko ? `${shop} 발주서 ${month}월 ${day}일` : `${shop} purchase order, ${MONTHS[month - 1]} ${day}`,
    text: [greeting.trim(), list.join('\n'), closing.trim()].filter(Boolean).join('\n\n'),
  };
}
