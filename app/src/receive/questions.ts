import { type AskView, formatMoney, type InvoiceView, lineAmount, type LineView, type OrderUnit, type ProductInput, type ProductRow, qtyText, type ReadPart, type Unit, yeyo } from '@hana/core';
import { leftText } from '../order/words';
import { dayText } from '../ui/date';

/** What a person says about one line. The server knows the same words. */
export type Say =
  | { ok: true }
  | { got: number }
  | { fix: { qty?: number; unit?: Unit; unitPrice?: number; amount?: number; code?: string; out?: boolean } }
  | { answer: 'math' | 'price_jump' | 'free' | 'negative'; value: boolean }
  | { answer: 'per_box'; value: number }
  | { bind: string }
  | { create: Omit<ProductInput, 'count'> }
  | { supply: true }
  | { later: true }
  | { drop: true }
  | { again: true };

/** What a person says about the whole invoice. */
export type ProblemAnswer =
  /** Of a duplicate the value is the finished invoice that this one is not. */
  | { kind: 'supplier' | 'date' | 'duplicate'; value: string }
  | { kind: 'number'; value: string | null }
  | { kind: 'total'; value: number | true }
  | { kind: 'pages' | 'twice'; value: true }
  | { kind: 'counted'; value: boolean; products: string[] };

/** What we know already about a line that is on the paper and was not found. */
export type NewLine = { name: string; qty: number; unit: Unit };

/** What needs more than a yes: something to type, to choose or to photograph. */
export type Open =
  | { open: 'fix' | 'came' | 'perBox' | 'bind' | 'create'; line: LineView }
  /** `n` is the place of the photo, `no` the number printed on the page. */
  | { open: 'page'; n: number; no?: number }
  | { open: 'add'; start?: NewLine }
  | { open: 'date' | 'number' | 'total' | 'company' | 'newCompany' | 'delete' }
  | { open: 'other'; id: string };

export type Act = { line: string; say: Say } | { problem: ProblemAnswer } | { missing: string; wait: boolean } | /** Goes on without this photo. */ { without: number } | Open;
export type Answer = { text: string; act: Act };

/** Where on the paper to look. */
export type Spot = { line: LineView } | { page: number; at: 'top' | 'bottom' };

export interface Card {
  key: string;
  ask: string;
  why?: string;
  yes: Answer;
  no?: Answer;
  links: Answer[];
  spot: Spot | null;
  /** Shown in place of the paper: things that are not on it, or that somebody has counted. */
  goods?: ProductRow[];
  /** The product it may be. */
  match?: { product: ProductRow; note: string; differs?: string };
}

export const nameOf = (l: Pick<LineView, 'product' | 'name' | 'code'>): string => l.product?.name || l.name || l.code || '이 줄';

export const oneOf = (unit: Unit | null): string => (unit === 'box' ? '1박스' : unit === 'lb' ? '1파운드' : '1개');

const quote = (text: string) => `“${text}”`;
const PART: Record<ReadPart, string> = { code: '상품코드', qty: '수량', unit: '단위', unitPrice: '가격', amount: '금액' };
/** "12월 26일에", but "어제" and "오늘" stand alone. */
const onDay = (day: string, now: Date) => ((text) => (text.endsWith('일') ? `${text}에` : text))(dayText(day, now));

/** Everything a person still has to decide, in the order to ask it. */
export function cardsOf(v: InvoiceView, now = new Date()): Card[] {
  const problems = (['duplicate', 'supplier', 'twice', 'counted', 'pages', 'date', 'number', 'total'] as const).filter((kind) => v.problems.includes(kind)).map((kind) => ({ key: kind, ...PROBLEMS[kind](v, now) }));
  const about = v.asks.flatMap((a) => {
    if (a.order) return missing(a.order, now);
    const line = v.lines.find((l) => l.id === a.lineId);
    return line ? { key: `${a.kind} ${line.id}`, spot: { line }, ...ASKS[a.kind as keyof typeof ASKS](line, a, v.state === 'done') } : [];
  });
  // In a done invoice only lines that were put off can still be open. One of them may have become clear on its own.
  const clear = v.state === 'done' ? v.lines.filter((l) => l.state === 'check').map(came) : [];
  // Whatever is put right in the lines can put the total right too.
  const last = problems.findIndex((p) => p.key === 'total');
  return [...(last < 0 ? problems : problems.slice(0, last)), ...about, ...clear, ...(last < 0 ? [] : problems.slice(last))];
}

type Said = Omit<Card, 'key' | 'spot'> & Partial<Pick<Card, 'spot'>>;
const say = (line: LineView, what: Say): Act => ({ line: line.id, say: what });
const fixing = (line: LineView, text: string): Answer => ({ text, act: { open: 'fix', line } });

const ASKS: Record<Exclude<AskView['kind'], 'missing'>, (line: LineView, ask: AskView, done: boolean) => Said> = {
  unsure(line, { parts, suggest }, done) {
    const name = nameOf(line);
    const { qty, unit, unitPrice, amount } = line;
    const only = parts.length === 1 ? parts[0] : undefined;
    const no = fixing(line, '아니요, 직접 넣을게요');
    const unread = `${PART[only ?? 'qty']}이 잘 안 보여요.`;
    if (suggest !== null && only === 'qty') {
      const many = qtyText(suggest, unit!);
      return { ask: `${name}, ${many} 왔어요?`, why: `${unread} ${formatMoney(amount!)}이면 ${yeyo(many)}.`, yes: { text: `네, ${many} 왔어요`, act: say(line, { fix: { qty: suggest } }) }, no, links: [] };
    }
    if (suggest !== null && only === 'unitPrice') {
      const price = `${oneOf(unit)} ${formatMoney(suggest)}`;
      return { ask: `${name}, ${price} 맞아요?`, why: `${unread} ${qtyText(qty!, unit!)}에 ${formatMoney(amount!)}이면 ${price}이에요.`, yes: { text: '네, 맞아요', act: say(line, { fix: { unitPrice: suggest } }) }, no, links: [] };
    }
    if (suggest !== null && only === 'amount') {
      const sum = formatMoney(suggest);
      return { ask: `${name}, 금액이 ${sum} 맞아요?`, why: `${unread} ${oneOf(unit)} ${formatMoney(unitPrice!)}, ${qtyText(qty!, unit!)}면 ${sum}이에요.`, yes: { text: '네, 맞아요', act: say(line, { fix: { amount: suggest } }) }, no, links: [] };
    }
    if (only === 'unit' && qty !== null) {
      const [boxes, each] = [yeyo(qtyText(qty, 'box')), yeyo(qtyText(qty, 'each'))];
      return {
        ask: `${name}, ${boxes}, ${each}?`,
        why: '박스인지 낱개인지 잘 안 보여요.',
        yes: { text: boxes, act: say(line, { fix: { unit: 'box' } }) },
        no: { text: each, act: say(line, { fix: { unit: 'each' } }) },
        links: [fixing(line, '직접 넣기')],
      };
    }
    return {
      ask: `${name}, 숫자를 못 읽었어요`,
      why: `${parts.map((part) => PART[part]).join(', ')}${parts.at(-1) === 'unit' ? '를' : '을'} 종이에서 보고 넣어 주세요.`,
      yes: fixing(line, '직접 넣기'),
      links: done ? [] : [{ text: '이 장 다시 찍기', act: { open: 'page', n: line.page } }],
    };
  },

  math(line, { suggest }) {
    const name = nameOf(line);
    const many = qtyText(line.qty!, line.unit!);
    const why = `${many}에 ${oneOf(line.unit)} ${formatMoney(line.unitPrice!)}이면 ${formatMoney(lineAmount(line.qty!, line.unitPrice!))}인데, invoice 금액은 ${formatMoney(line.amount!)}이에요.`;
    const printed = { text: '아니요, 종이에 이렇게 적혀 있어요', act: say(line, { answer: 'math', value: true }) };
    if (suggest === null) return { ask: `${name}, 금액이 안 맞아요`, why, yes: fixing(line, '숫자 고치기'), no: { ...printed, text: '종이에 이렇게 적혀 있어요' }, links: [] };
    const right = yeyo(qtyText(suggest, line.unit!));
    return { ask: `${name}, ${right}?`, why, yes: { text: `네, ${right}`, act: say(line, { fix: { qty: suggest } }) }, no: printed, links: [fixing(line, '숫자 고치기')] };
  },

  unknown(line, { like }, done) {
    const why = `invoice에는 ${quote(line.name || line.code || '이름 없음')} ${line.qty === null || !line.unit ? '' : yeyo(qtyText(line.qty, line.unit))}.`.replace(' .', '라고 적혀 있어요.');
    const later: Answer[] = done ? [] : [{ text: '나중에 정하기', act: say(line, { later: true }) }];
    const find: Act = { open: 'bind', line };
    const create: Act = { open: 'create', line };
    const [best] = like;
    if (!best)
      return {
        ask: '처음 보는 상품이에요',
        why,
        yes: { text: '새 상품으로 추가', act: create },
        no: { text: '있는 상품 찾기', act: find },
        links: [{ text: '팔지 않는 소모품', act: say(line, { supply: true }) }, ...later],
      };
    const { product, sizeDiffers } = best;
    return {
      ask: '이 상품이랑 같은 거예요?',
      why,
      match: { product, note: [product.size, leftText(product.stock)].filter(Boolean).join(', '), ...(sizeDiffers && { differs: `규격이 달라 보여요. invoice에는 ${line.size}` }) },
      yes: { text: '네, 같은 상품이에요', act: say(line, { bind: product.id }) },
      no: { text: '아니요, 새 상품이에요', act: create },
      links: [{ text: '다른 상품 찾기', act: find }, ...later],
    };
  },

  per_box(line, { suggest }) {
    const name = nameOf(line);
    const why = line.size ? `invoice에는 규격이 ${quote(line.size)}라고 적혀 있어요.` : '재고를 낱개로 세려면 필요해요. 한 번만 넣으면 돼요.';
    if (suggest === null) return { ask: `${name}, 1박스에 몇 개예요?`, why, yes: { text: '개수 넣기', act: { open: 'perBox', line } }, links: [] };
    const each = yeyo(qtyText(suggest, 'each'));
    return { ask: `${name}, 1박스에 ${each}?`, why, yes: { text: `네, ${each}`, act: say(line, { answer: 'per_box', value: suggest }) }, no: { text: '아니요, 직접 넣을게요', act: { open: 'perBox', line } }, links: [] };
  },

  lb_count: (line) => ({
    ask: `${nameOf(line)}, 몇 개 왔어요?`,
    why: `invoice에는 ${qtyText(line.qty!, 'lb')}로 적혀 있어요. 재고에 넣을 개수를 세어 주세요.`,
    yes: { text: '개수 넣기', act: { open: 'came', line } },
    links: [],
  }),

  free: (line) => ({
    ask: `${nameOf(line)} ${qtyText(line.qty!, line.unit!)}, 받으셨어요?`,
    why: '금액이 $0이에요. 무상으로 온 것 같아요.',
    yes: { text: '네, 받았어요', act: say(line, { answer: 'free', value: true }) },
    no: { text: '아니요, 안 왔어요', act: say(line, { answer: 'free', value: false }) },
    links: [fixing(line, '숫자 고치기')],
  }),

  negative: (line) => ({
    ask: `${nameOf(line)} ${qtyText(Math.abs(line.qty!), line.unit!)}, 돌려보낸 거예요?`,
    why: line.qty! < 0 ? '수량이 마이너스로 적혀 있어요.' : '금액이 마이너스로 적혀 있어요.',
    yes: { text: '네, 재고에서 뺄게요', act: say(line, { answer: 'negative', value: true }) },
    no: { text: '아니요, 재고는 그대로예요', act: say(line, { answer: 'negative', value: false }) },
    links: [fixing(line, '숫자 고치기')],
  }),

  price_jump: (line, { last }) => ({
    ask: `${nameOf(line)}, ${oneOf(line.unit)} ${formatMoney(line.unitPrice!)} 맞아요?`,
    why: `지난번에는 ${formatMoney(last!)}이었어요. 많이 ${line.unitPrice! > last! ? '올랐어요' : '내렸어요'}.`,
    yes: { text: '네, 맞아요', act: say(line, { answer: 'price_jump', value: true }) },
    no: fixing(line, '아니요, 고칠게요'),
    links: [],
  }),
};

function missing({ lineId, product, left, unit, sentAt }: NonNullable<AskView['order']>, now: Date): Card {
  return {
    key: `missing ${lineId}`,
    ask: `${product.name} ${qtyText(left, unit satisfies OrderUnit)}, 계속 기다릴까요?`,
    why: `${onDay(sentAt, now)} 발주했는데 invoice에 없어요.`,
    yes: { text: '네, 기다릴게요', act: { missing: lineId, wait: true } },
    no: { text: '아니요, 발주 취소할게요', act: { missing: lineId, wait: false } },
    links: [{ text: 'invoice에 있어요', act: { open: 'add', start: { name: product.name, qty: left, unit } } }],
    spot: null,
    goods: [product],
  };
}

function came(line: LineView): Card {
  const many = qtyText(line.qty!, line.unit!);
  return { key: `came ${line.id}`, ask: `${nameOf(line)}, ${many} 왔어요?`, yes: { text: `네, ${many} 왔어요`, act: say(line, { ok: true }) }, no: { text: '아니요, 달라요', act: { open: 'came', line } }, links: [], spot: { line } };
}

const firstPage = (v: InvoiceView): Spot => ({ page: v.pages[0]?.n ?? 1, at: 'top' });
const lastPage = (v: InvoiceView): Spot => ({ page: v.pages.at(-1)?.n ?? 1, at: 'bottom' });

const PROBLEMS: Record<InvoiceView['problems'][number], (v: InvoiceView, now: Date) => Omit<Card, 'key'>> = {
  duplicate: (v, now) => {
    const { id, doneAt, sure } = v.duplicate!;
    const look: Answer = { text: '입고한 것 보기', act: { open: 'other', id } };
    const drop: Answer = { text: '이 invoice 지우기', act: { open: 'delete' } };
    const day = onDay(doneAt, now);
    return sure
      ? { ask: '이미 입고한 invoice예요', why: `${day} 같은 번호(${v.number})로 입고했어요.`, yes: look, no: drop, links: [{ text: '번호가 달라요', act: { open: 'number' } }], spot: firstPage(v) }
      : { ask: '이미 입고한 invoice 같아요', why: `${day} 입고한 것과 거래처, 날짜, 합계가 같아요.`, yes: look, no: { text: '아니요, 다른 invoice예요', act: { problem: { kind: 'duplicate', value: id } } }, links: [drop], spot: firstPage(v) };
  },

  twice: (v) => {
    const { n, like } = v.twice!;
    const [later, first] = [n, like].map((page) => `${v.pages.findIndex((p) => p.n === page) + 1}번째 사진`);
    return {
      ask: '같은 장을 두 번 찍었어요?',
      why: `${later}이 ${first}과 같은 장 같아요.`,
      yes: { text: `네, ${later}을 뺄게요`, act: { without: n } },
      no: { text: '아니요, 다른 장이에요', act: { problem: { kind: 'twice', value: true } } },
      links: [],
      spot: { page: n, at: 'top' },
    };
  },

  supplier: (v) => {
    const add: Answer = { text: '새 거래처로 추가', act: { open: 'newCompany' } };
    const pick: Answer = { text: v.supplierName ? '있는 거래처예요' : '거래처 고르기', act: { open: 'company' } };
    return v.supplierName
      ? { ask: '처음 보는 회사예요', why: `invoice에는 ${quote(v.supplierName)}라고 적혀 있어요.`, yes: add, no: pick, links: [], spot: firstPage(v) }
      : { ask: '어느 거래처예요?', why: '종이에서 회사 이름을 못 찾았어요.', yes: pick, no: add, links: [], spot: firstPage(v) };
  },

  counted: (v, now) => {
    const products = v.counted;
    const goods = [...new Map(v.lines.flatMap((l) => (l.product && products.includes(l.product.id) ? [[l.product.id, l.product] as const] : []))).values()];
    const names = goods.map((p) => p.name);
    const which = names.length > 3 ? `${names.slice(0, 2).join(', ')} 외 ${names.length - 2}가지를` : `${names.join(', ')} 개수를`;
    return {
      ask: '재고를 셀 때 이 물건도 같이 셌나요?',
      why: `${which} invoice 날짜(${dayText(v.date, now)}) 무렵이나 그 뒤에 셌어요.`,
      yes: { text: '네, 같이 셌어요', act: { problem: { kind: 'counted', value: true, products } } },
      no: { text: '아니요, 새로 왔어요', act: { problem: { kind: 'counted', value: false, products } } },
      links: [],
      spot: null,
      goods,
    };
  },

  pages: (v) => ({
    ask: `${v.missingPages[0]}번째 장이 없어요`,
    why: v.missingPages.length > 1 ? `${v.missingPages.join(', ')}번째 장을 못 찾았어요.` : '그 장에 있는 상품은 아직 목록에 없어요.',
    yes: { text: `${v.missingPages[0]}번째 장 찍기`, act: { open: 'page', n: (v.pages.at(-1)?.n ?? 0) + 1, no: v.missingPages[0]! } },
    no: { text: '없는 채로 할게요', act: { problem: { kind: 'pages', value: true } } },
    links: [],
    spot: lastPage(v),
  }),

  date: (v) => ({ ask: 'invoice 날짜가 언제예요?', why: '종이에서 날짜를 못 찾았어요.', yes: { text: '날짜 넣기', act: { open: 'date' } }, links: [], spot: firstPage(v) }),

  number: (v) => ({
    ask: 'invoice 번호를 못 찾았어요',
    why: '번호가 있으면 같은 invoice를 두 번 넣지 않게 알려드려요.',
    yes: { text: '번호 넣기', act: { open: 'number' } },
    no: { text: '번호가 없어요', act: { problem: { kind: 'number', value: null } } },
    links: [],
    spot: firstPage(v),
  }),

  total: (v) => {
    const sum = formatMoney(v.sum);
    const add: Answer = { text: '빠진 상품 넣기', act: { open: 'add' } };
    const change: Answer = { text: '합계 고치기', act: { open: 'total' } };
    if (v.total === null)
      return { ask: `합계가 ${sum} 맞아요?`, why: `invoice 합계를 못 읽었어요. 줄을 모두 더하면 ${sum}이에요.`, yes: { text: '네, 맞아요', act: { problem: { kind: 'total', value: v.sum } } }, no: { text: '아니요, 합계 넣기', act: change.act }, links: [add], spot: lastPage(v) };
    const short = v.total - v.sum;
    const [first, second] = short > 0 ? [add, change] : [change, add];
    return {
      ask: '합계가 안 맞아요',
      why: `줄을 모두 더하면 ${sum}인데 invoice 합계는 ${formatMoney(v.total)}이에요. ${formatMoney(Math.abs(short))} ${short > 0 ? '모자라요' : '많아요'}.`,
      yes: first,
      no: { text: '그냥 이대로 할게요', act: { problem: { kind: 'total', value: true } } },
      links: [second],
      spot: lastPage(v),
    };
  },
};
