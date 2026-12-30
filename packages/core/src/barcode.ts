/**
 * One key per physical barcode. Phones report the same UPC as 12 digits, as 13 with a leading
 * zero, or as a short UPC-E, and spreadsheets drop leading zeros. All of them become GTIN-14.
 * Anything that is not a valid GTIN keeps its text under a `raw:` prefix.
 */
export function barcodeKey(raw: string): string {
  const text = raw.trim();
  const digits = text.replace(/[\s-]/g, '');
  const other = `raw:${text}`;
  if (!/^\d+$/.test(digits) || /^0+$/.test(digits)) return other;
  switch (digits.length) {
    case 8: {
      const upc = expandUpcE(digits);
      // GTIN-8 numbers that start with 0 are store-internal, so a leading 0 means UPC-E.
      if (upc && (digits[0] === '0' || !valid(digits))) return pad(upc);
      return valid(digits) ? pad(digits) : other;
    }
    case 10: // 10 and 11 digits: a UPC whose leading zeros a spreadsheet dropped
    case 11:
    case 12:
    case 13:
    case 14:
      return valid(digits) ? pad(digits) : other;
    default:
      return other;
  }
}

/** The barcode of one piece, worked out from the barcode on the case. Only a suggestion. */
export function eachBarcode(key: string): string | null {
  if (!/^[1-8]\d{13}$/.test(key)) return null;
  const body = `0${key.slice(1, 13)}`;
  return body + checkDigit(body);
}

const pad = (digits: string) => digits.padStart(14, '0');

function checkDigit(body: string): string {
  let sum = 0;
  for (let i = 0; i < body.length; i++) sum += Number(body[body.length - 1 - i]) * (i % 2 === 0 ? 3 : 1);
  return String((10 - (sum % 10)) % 10);
}

const valid = (digits: string) => checkDigit(digits.slice(0, -1)) === digits.at(-1);

function expandUpcE(digits: string): string | null {
  const system = digits[0]!;
  if (system !== '0' && system !== '1') return null;
  const [a, b, c, d, e, last] = digits.slice(1, 7) as unknown as [string, string, string, string, string, string];
  let body: string;
  if ('012'.includes(last)) body = `${a}${b}${last}0000${c}${d}${e}`;
  else if (last === '3') body = `${a}${b}${c}00000${d}${e}`;
  else if (last === '4') body = `${a}${b}${c}${d}00000${e}`;
  else body = `${a}${b}${c}${d}${e}0000${last}`;
  const upc = system + body + digits[7];
  return valid(upc) ? upc : null;
}
