import { formatINR, type Farmer, type Settings } from '@parchi/core';
import type { FarmerLedgerResponse } from '../data/api';
import { getDict } from '../i18n';
import { colors } from '../theme/tokens';
import { getPrintFontsBase64 } from './fonts';

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export async function buildKhataStatementHtml(opts: {
  farmer: Farmer;
  entries: FarmerLedgerResponse['entries'];
  combinedBalancePaise: number;
  pendingPayoutPaise: number;
  settings: Settings;
  fromDate?: string;
  toDate?: string;
}): Promise<string> {
  const { farmer, entries, combinedBalancePaise, pendingPayoutPaise, settings, fromDate, toDate } = opts;
  const dict = getDict(settings.uiLang);
  const printFonts = await getPrintFontsBase64();

  const rows = entries
    .map(
      (e) => `
      <tr>
        <td class="mono">${escapeHtml(e.mandiDate)}</td>
        <td class="mono">${escapeHtml(e.slipNo ?? '—')}</td>
        <td>${escapeHtml(e.memo)}</td>
        <td class="num">${e.dr > 0 ? escapeHtml(formatINR(e.dr, { showSymbol: false })) : '—'}</td>
        <td class="num">${e.cr > 0 ? escapeHtml(formatINR(e.cr, { showSymbol: false })) : '—'}</td>
        <td class="num">${escapeHtml(formatINR(e.balance))}</td>
      </tr>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="${settings.uiLang}">
<head>
<meta charset="utf-8" />
<style>
  ${printFonts.monoRegular ? `@font-face { font-family: 'IBM Plex Mono'; font-weight: 400; src: url('data:font/ttf;base64,${printFonts.monoRegular}') format('truetype'); }` : ''}
  ${printFonts.serifBold ? `@font-face { font-family: 'Noto Serif Devanagari'; font-weight: 600; src: url('data:font/ttf;base64,${printFonts.serifBold}') format('truetype'); }` : ''}
  @page { size: A4 portrait; margin: 12mm; }
  body { background: ${colors.printBg}; color: ${colors.printInk}; font-family: 'Noto Sans Devanagari', sans-serif; font-size: 12px; }
  .firm { font-family: 'Noto Serif Devanagari', serif; font-size: 18px; font-weight: 600; }
  .mono { font-family: 'IBM Plex Mono', monospace; font-variant-numeric: tabular-nums; }
  .header { border-bottom: 1px solid ${colors.printInk}; padding-bottom: 6px; margin-bottom: 10px; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th, td { border-bottom: 1px solid ${colors.printInk}; padding: 4px; text-align: left; }
  th.num, td.num { text-align: right; font-family: 'IBM Plex Mono', monospace; font-variant-numeric: tabular-nums; }
</style>
</head>
<body>
  <div class="header">
    <div class="firm">${escapeHtml(settings.firmNameHi)} · ${escapeHtml(settings.firmNameEn)}</div>
    <div>${escapeHtml(settings.mandiNameHi)}</div>
    <div style="margin-top:6px;">
      <strong>${escapeHtml(farmer.nameHi)} (${escapeHtml(farmer.nameEn)})</strong> ·
      ${escapeHtml(farmer.village || '—')} · ${escapeHtml(farmer.phone || dict.khata.noPhone)}
    </div>
    ${fromDate || toDate ? `<div class="mono">Range: ${escapeHtml(fromDate || '…')} — ${escapeHtml(toDate || '…')}</div>` : ''}
    <div>${escapeHtml(dict.khata.combinedValue)}: <strong class="mono">${escapeHtml(formatINR(combinedBalancePaise))}</strong> · ${escapeHtml(dict.khata.pendingPayout)}: <strong class="mono">${escapeHtml(formatINR(pendingPayoutPaise))}</strong></div>
  </div>
  <table>
    <thead>
      <tr>
        <th>${escapeHtml(dict.khata.colDate)}</th>
        <th>${escapeHtml(dict.khata.colSlip)}</th>
        <th>${escapeHtml(dict.khata.colMemo)}</th>
        <th class="num">${escapeHtml(dict.khata.colDr)}</th>
        <th class="num">${escapeHtml(dict.khata.colCr)}</th>
        <th class="num">${escapeHtml(dict.khata.colBalance)}</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
</body>
</html>`;
}
