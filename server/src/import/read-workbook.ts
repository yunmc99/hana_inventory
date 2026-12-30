import ExcelJS from 'exceljs';

export interface Line {
  /** Row number in the sheet, for messages. */
  row: number;
  supplier: string;
  code: string | null;
  frozen: boolean;
  en: string;
  ko: string;
  size: string;
  unit: string | null;
  price: string | null;
  each: string | null;
  date: string | null;
  gtin: string | null;
}

export interface Book {
  lines: Line[];
  /** Rows the table itself marks as maybe the same product. `sure`: it found the very same barcode. */
  groups: { key: string; sure: boolean; members: { supplier: string; code: string }[] }[];
}

/** Reads the supplier table. Columns are found by their heading, not by their place. */
export async function readWorkbook(path: string): Promise<Book> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path);

  const all = table(wb, '전체 품목', '번호');
  const col = {
    supplier: all.column('거래처'),
    code: all.column('거래처 상품코드'),
    keep: all.column('보관'),
    en: all.column('원본 영문 품명'),
    ko: all.column('원본 한글 품명'),
    size: all.column('규격'),
    unit: all.column('발주단위'),
    price: all.column('발주 단가'),
    each: all.column('EA Price'),
    date: all.column('최근 구매'),
    gtin: all.column('GTIN 정규화'),
  };
  const lines = all.rows.map(({ row, text }) => ({
    row,
    supplier: text(col.supplier) ?? '',
    code: text(col.code),
    frozen: text(col.keep)?.startsWith('냉동') ?? false,
    en: text(col.en) ?? '',
    ko: text(col.ko) ?? '',
    size: text(col.size) ?? '',
    unit: text(col.unit),
    price: text(col.price),
    each: text(col.each),
    date: /^\d{4}-\d{2}-\d{2}/.exec(text(col.date) ?? '')?.[0] ?? null,
    gtin: text(col.gtin),
  }));

  const same = table(wb, '중복 품목 비교', '묶음 ID');
  const at = { id: same.column('묶음 ID'), verdict: same.column('일치 판정'), supplier: same.column('거래처'), code: same.column('거래처 상품코드') };
  const groups = new Map<string, Book['groups'][number]>();
  for (const { text } of same.rows) {
    const key = text(at.id);
    const code = text(at.code);
    if (!key || !code) continue;
    const group = groups.get(key) ?? { key, sure: text(at.verdict) === '동일 GTIN', members: [] };
    group.members.push({ supplier: text(at.supplier) ?? '', code });
    groups.set(key, group);
  }
  return { lines, groups: [...groups.values()] };
}

function table(wb: ExcelJS.Workbook, name: string, firstHeading: string) {
  const sheet = wb.getWorksheet(name);
  if (!sheet) throw new Error(`"${name}" 시트가 없습니다.`);
  const textOf = (row: ExcelJS.Row, column: number) => plain(row.getCell(column).value);
  let head = 0;
  const headings = new Map<string, number>();
  for (let r = 1; r <= Math.min(sheet.rowCount, 30) && !head; r++) {
    headings.clear();
    sheet.getRow(r).eachCell((cell, c) => void headings.set(plain(cell.value) ?? '', c));
    if (headings.has(firstHeading)) head = r;
  }
  if (!head) throw new Error(`"${name}" 시트에 "${firstHeading}" 칸이 없습니다.`);

  const rows: { row: number; text: (column: number) => string | null }[] = [];
  sheet.eachRow((row, r) => {
    if (r > head && row.hasValues) rows.push({ row: r, text: (column) => textOf(row, column) });
  });
  return {
    rows,
    column(heading: string): number {
      const found = headings.get(heading) ?? [...headings].find(([text]) => text.startsWith(heading))?.[1];
      if (!found) throw new Error(`"${name}" 시트에 "${heading}" 칸이 없습니다.`);
      return found;
    },
  };
}

function plain(value: ExcelJS.CellValue): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    if ('richText' in value) return plain(value.richText.map((r) => r.text).join(''));
    if ('result' in value) return plain(value.result as ExcelJS.CellValue);
    if ('text' in value) return plain(value.text as ExcelJS.CellValue);
    return null;
  }
  return String(value).trim() || null;
}
