/** The letters a recognizer knows. Its makers wrote them into the model's own file, so the two always belong together. */
export function lettersIn(model: Buffer): string[] {
  // The file is a list of numbered fields (protobuf). Field 14 holds pairs of a name (1) and a text (2).
  for (const pair of fields(model, 14)) {
    const [name, text] = [1, 2].map((n) => fields(pair, n)[0]?.toString('utf8'));
    if (name === 'character' && text) return text.replace(/\n$/, '').split('\n');
  }
  throw new Error('This model has no letters in it.');
}

/** What the fields with this number hold. */
function fields(from: Buffer, wanted: number): Buffer[] {
  const found: Buffer[] = [];
  let at = 0;
  const number = () => {
    let [n, unit] = [0, 1];
    for (;;) {
      const byte = from[at++] ?? 0;
      n += (byte & 127) * unit;
      if (byte < 128) return n;
      unit *= 128;
    }
  };
  while (at < from.length) {
    const tag = number();
    const size = number();
    if (tag % 8 !== 2) continue;
    if (Math.floor(tag / 8) === wanted) found.push(from.subarray(at, at + size));
    at += size;
  }
  return found;
}
