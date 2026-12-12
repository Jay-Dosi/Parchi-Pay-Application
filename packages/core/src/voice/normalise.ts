const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

export interface RawToken {
  raw: string;
  norm: string;
  start: number;
  end: number;
  isNumeric: boolean;
  numericValue?: number;
}

export function mapDevanagariDigits(text: string): string {
  return text.replace(/[०-९]/g, (ch) => DEVANAGARI_DIGITS[ch] ?? ch);
}

/**
 * Normalise full string for normalisedText display/debugging.
 */
export function normaliseText(rawText: string): string {
  let s = rawText.normalize('NFC');
  s = mapDevanagariDigits(s);
  // Strip commas inside numbers (e.g. 4,650 or 1,25,000)
  s = s.replace(/(?<=\d),(?=\d)/g, '');
  s = s.replace(/₹/g, ' rupaye ');
  s = s.toLowerCase();
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

const TOKEN_RE =
  /₹|%|@|\/-+|\/|-+|\d+:(?:15|30|45)\b|(?:\d|[०-९])(?:[\d०-९,]*(?:\d|[०-९]))?(?:\.[\d०-९]+)?|[a-zA-Z]+|[^\s,;|!?।₹%@\/\-]+/g;

// Maps clock-fraction minutes to decimal fractions: :15→0.25, :30→0.5, :45→0.75
const CLOCK_FRAC: Record<string, number> = { '15': 0.25, '30': 0.5, '45': 0.75 };

/**
 * Tokenise rawText while preserving exact character offsets in rawText.
 */
export function tokeniseWithSpans(rawText: string): RawToken[] {
  const nfc = rawText.normalize('NFC');
  const tokens: RawToken[] = [];
  let match: RegExpExecArray | null;
  TOKEN_RE.lastIndex = 0;

  while ((match = TOKEN_RE.exec(nfc)) !== null) {
    let tok = match[0];
    let start = match.index;
    let end = start + tok.length;

    // Ignore separator dashes like "-" or "/-" in "₹4,650/-" and hyphenated compounds like "forty-two"
    if (/^(?:\/-+|-+)$/.test(tok)) continue;

    // Trim trailing sentence punctuation like '.', '।' unless it's a numeric decimal or 'क्वि.'
    while (tok.length > 1 && /[.)\]"']$/.test(tok) && !tok.endsWith('क्वि.')) {
      tok = tok.slice(0, -1);
      end -= 1;
    }
    while (tok.length > 1 && /^[(\["']/.test(tok)) {
      tok = tok.slice(1);
      start += 1;
    }

    if (!tok) continue;

    // Split trailing '.' if it's after letters (except 'क्वि.')
    if (tok.length > 1 && tok.endsWith('.') && !/^\d/.test(tok) && tok !== 'क्वि.') {
      tok = tok.slice(0, -1);
      end -= 1;
    }

    const mapped = mapDevanagariDigits(tok);

    // Handle clock-fraction notation: "4:30" → 4.5, "4:15" → 4.25, "4:45" → 4.75
    const clockMatch = /^(\d+):(15|30|45)$/.exec(mapped);
    if (clockMatch) {
      const decimalValue = parseInt(clockMatch[1]!, 10) + CLOCK_FRAC[clockMatch[2]!]!;
      tokens.push({ raw: tok, norm: String(decimalValue), start, end, isNumeric: true, numericValue: decimalValue });
      continue;
    }

    const cleanedNum = mapped.replace(/,/g, '');
    const isNumeric = /^\d+(\.\d+)?$/.test(cleanedNum);

    tokens.push({
      raw: tok,
      norm: isNumeric ? cleanedNum : mapped.toLowerCase(),
      start,
      end,
      isNumeric,
      ...(isNumeric ? { numericValue: Number(cleanedNum) } : {}),
    });
  }

  return tokens;
}
