export interface RuntimeCheckResult {
  ok: boolean;
  checks: Array<{ name: string; pass: boolean; detail?: string }>;
  errorMessage?: string;
}

/**
 * Verify JS runtime primitives required by @parchi/core under Hermes and Node.
 * Fails loudly if BigInt, Unicode NFC normalization, Array.at, or Object.fromEntries are missing.
 */
export function runRuntimeGuard(): RuntimeCheckResult {
  const checks: Array<{ name: string; pass: boolean; detail?: string }> = [];

  let bigIntOk = false;
  try {
    bigIntOk = typeof BigInt === 'function' && BigInt(4230000) * BigInt(465000) === BigInt('1966950000000');
  } catch {
    bigIntOk = false;
  }
  checks.push({ name: 'BigInt arithmetic', pass: bigIntOk });

  let nfcLatinOk = false;
  try {
    nfcLatinOk = typeof String.prototype.normalize === 'function' && 'a\u0301'.normalize('NFC') === '\u00e1';
  } catch {
    nfcLatinOk = false;
  }
  checks.push({ name: 'Unicode NFC (Latin)', pass: nfcLatinOk });

  let nfcDevanagariOk = false;
  try {
    const sample = '\u0939\u093f\u0902\u0926\u0940';
    nfcDevanagariOk =
      typeof String.prototype.normalize === 'function' &&
      '\u0958'.normalize('NFC') === '\u0915\u093c' &&
      sample.normalize('NFD').normalize('NFC') === sample;
  } catch {
    nfcDevanagariOk = false;
  }
  checks.push({ name: 'Unicode NFC (Devanagari)', pass: nfcDevanagariOk });

  const arrayAtOk = typeof Array.prototype.at === 'function' && [10, 20, 30].at(-1) === 30;
  checks.push({ name: 'Array.prototype.at', pass: arrayAtOk });

  const fromEntriesOk =
    typeof Object.fromEntries === 'function' &&
    Object.fromEntries([['k', 1]]).k === 1;
  checks.push({ name: 'Object.fromEntries', pass: fromEntriesOk });

  const failed = checks.filter((c) => !c.pass);
  if (failed.length > 0) {
    return {
      ok: false,
      checks,
      errorMessage: `Runtime incompatibility detected: ${failed.map((f) => f.name).join(', ')}`,
    };
  }
  return { ok: true, checks };
}
