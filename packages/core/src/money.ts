/**
 * Exact integer paise arithmetic and Indian digit grouping.
 * Money is ALWAYS integer paise; no floating-point money calculations anywhere.
 */

export function mulDivRound(a: number, b: number, d: number): number {
  if (!Number.isInteger(a) || !Number.isInteger(b) || !Number.isInteger(d)) {
    throw new Error(`mulDivRound requires integer inputs: got (${a}, ${b}, ${d})`);
  }
  if (d <= 0) {
    throw new Error(`mulDivRound divisor must be positive: got ${d}`);
  }
  const num = BigInt(a) * BigInt(b);
  const den = BigInt(d);
  const sign = num < 0n ? -1n : 1n;
  const abs = num < 0n ? -num : num;
  const q = abs / den;
  const r = abs % den;
  const rounded = r * 2n >= den ? q + 1n : q;
  return Number(sign * rounded);
}

/**
 * lineAmount(perQuintalPaise, grams) = roundHalfUp(perQuintalPaise * grams / 100000)
 */
export function lineAmount(perQuintalPaise: number, grams: number): number {
  return mulDivRound(perQuintalPaise, grams, 100_000);
}

/**
 * percentAmount(basePaise, bps) = roundHalfUp(basePaise * bps / 10000)
 */
export function percentAmount(basePaise: number, bps: number): number {
  return mulDivRound(basePaise, bps, 10_000);
}

/**
 * Round paise half-up to the nearest whole rupee (multiple of 100 paise).
 */
export function roundNearestRupee(paise: number): number {
  if (!Number.isInteger(paise)) {
    throw new Error(`roundNearestRupee requires integer paise: got ${paise}`);
  }
  const sign = paise < 0 ? -1 : 1;
  const abs = Math.abs(paise);
  const rem = abs % 100;
  const rounded = rem >= 50 ? abs - rem + 100 : abs - rem;
  return sign * rounded;
}

/**
 * Format integer string with Indian grouping (e.g. 194305 -> "1,94,305").
 */
export function formatIndianInt(wholeRupees: number): string {
  const absStr = String(Math.abs(Math.trunc(wholeRupees)));
  if (absStr.length <= 3) return absStr;
  const lastThree = absStr.slice(-3);
  const rest = absStr.slice(0, -3);
  const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${groupedRest},${lastThree}`;
}

/**
 * Format integer paise as Indian currency string.
 * Example: 19430505 -> "₹1,94,305.05" (or without symbol if showSymbol=false).
 */
export function formatINR(
  paise: number,
  options: { showSymbol?: boolean; showDecimals?: boolean } = {},
): string {
  const showSymbol = options.showSymbol ?? true;
  const showDecimals = options.showDecimals ?? true;
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(Math.round(paise));
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const intPart = formatIndianInt(whole);
  const prefix = `${sign}${showSymbol ? '₹' : ''}`;
  if (!showDecimals && frac === 0) {
    return `${prefix}${intPart}`;
  }
  return `${prefix}${intPart}.${String(frac).padStart(2, '0')}`;
}

/**
 * Format paise for UPI deep link `am` param (exact 2 decimal places, no grouping).
 */
export function formatUpiAmount(paise: number): string {
  const abs = Math.max(0, Math.round(paise));
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  return `${whole}.${String(frac).padStart(2, '0')}`;
}
