import QRCode from 'qrcode';
import {
  formatINR,
  formatWeightHi,
  formatWeightQuintals,
  type CommodityDef,
  type Farmer,
  type Settlement,
  type Settings,
} from '@parchi/core';
import { getDict } from '../i18n';
import { colors } from '../theme/tokens';
import { getPrintFontsBase64, type PrintFontsBase64 } from './fonts';

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function buildQrSvg(text: string, sizePx = 72): string {
  try {
    const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const data = qr.modules.data;
    const cells: string[] = [];
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (data[r * count + c]) {
          cells.push(`<rect x="${c}" y="${r}" width="1" height="1" fill="${colors.printInk}" />`);
        }
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${sizePx}" height="${sizePx}" viewBox="-2 -2 ${count + 4} ${count + 4}" shape-rendering="crispEdges"><rect x="-2" y="-2" width="${count + 4}" height="${count + 4}" fill="${colors.printBg}"/>${cells.join('')}</svg>`;
  } catch {
    return '';
  }
}

function buildFontFaceCss(f: PrintFontsBase64): string {
  const blocks: string[] = [];
  if (f.monoRegular) {
    blocks.push(
      `@font-face { font-family: 'IBM Plex Mono'; font-weight: 400; src: url('data:font/ttf;base64,${f.monoRegular}') format('truetype'); }`,
    );
  }
  if (f.monoBold) {
    blocks.push(
      `@font-face { font-family: 'IBM Plex Mono'; font-weight: 600; src: url('data:font/ttf;base64,${f.monoBold}') format('truetype'); }`,
    );
  }
  if (f.serifBold) {
    blocks.push(
      `@font-face { font-family: 'Noto Serif Devanagari'; font-weight: 600; src: url('data:font/ttf;base64,${f.serifBold}') format('truetype'); }`,
    );
  }
  return blocks.join('\n');
}

export function computeThermalHeightPt(settlement: Settlement): number {
  const base = 310;
  const dedLines = settlement.lines.deductions.length * 16;
  const buyerLines = settlement.lines.buyerCharges.length * 14;
  const recipLines = (settlement.payout.recipients?.length ?? 0) * 16;
  const chunkLines = settlement.payout.chunks.length * 14;
  return Math.max(360, base + dedLines + buyerLines + recipLines + chunkLines);
}

export async function buildSlipHtml(opts: {
  settlement: Settlement;
  farmer?: Farmer;
  commodities: CommodityDef[];
  settings: Settings;
  size: 'a5' | 'thermal58';
  isReprint?: boolean;
  previousCarryForwardPaise?: number;
}): Promise<{ html: string; width: number; height: number }> {
  const {
    settlement,
    farmer,
    commodities,
    settings,
    size,
    isReprint = false,
    previousCarryForwardPaise = 0,
  } = opts;
  const dict = getDict(settings.uiLang);
  const printFonts = await getPrintFontsBase64();
  const isThermal = size === 'thermal58';
  const width = isThermal ? 164 : 420;
  const height = isThermal ? computeThermalHeightPt(settlement) : 595;

  const comm = commodities.find((c) => c.key === settlement.commodity);
  const commodityLabel = comm ? `${comm.labelHi} / ${comm.labelEn}` : settlement.commodity;
  const farmerLabel = farmer
    ? `${farmer.nameHi || farmer.nameEn}${farmer.village ? `, ${farmer.village}` : ''}`
    : settlement.farmerId;

  const [y, m, d] = settlement.mandiDate.split('-');
  const displayDate = y && m && d ? `${d}-${m}-${y}` : settlement.mandiDate;

  const farmerShort = farmer ? (farmer.nameHi || farmer.nameEn).slice(0, 30) : '';
  const traderShort = (settings.firmNameHi || settings.firmNameEn).slice(0, 30);
  const basicQrParams = new URLSearchParams({ slip: settlement.slipNo, code: settlement.verifyCode });
  if (farmerShort) basicQrParams.set('fn', farmerShort);
  basicQrParams.set('c', settlement.commodity);
  basicQrParams.set('p', String(settlement.lines.payable));
  if (traderShort) basicQrParams.set('t', traderShort);
  const verifyUri = `parchipay://verify?${basicQrParams.toString()}`;
  const qrSvg = isThermal ? '' : buildQrSvg(verifyUri, 64);

  const dedRows = settlement.lines.deductions
    .map(
      (ded) => `
        <tr>
          <td>${escapeHtml(ded.labelHi)} / ${escapeHtml(ded.labelEn)}</td>
          <td class="mono">${escapeHtml(ded.basisText)}</td>
          <td class="num">-${escapeHtml(formatINR(ded.amount, { showSymbol: false }))}</td>
        </tr>`,
    )
    .join('');

  const buyerInfo =
    settlement.lines.buyerCharges.length > 0
      ? `<div class="muted">${escapeHtml(dict.slip.mpBuyerInfo)}: ${escapeHtml(
          settlement.lines.buyerCharges
            .map((b) => `${b.labelHi} ${formatINR(b.amount)}`)
            .join(', '),
        )}</div>`
      : '';

  const recipientsHtml =
    settlement.payout.recipients && settlement.payout.recipients.length > 0
      ? `<div class="section">
          <div class="muted">${escapeHtml(dict.aaj.recipientTitle)}</div>
          <table>
            <thead>
              <tr>
                <th>${escapeHtml(dict.aaj.recipientName)}</th>
                <th>${escapeHtml(dict.aaj.recipientDestination)}</th>
                <th class="num">${escapeHtml(dict.aaj.recipientAmount)}</th>
              </tr>
            </thead>
            <tbody>
              ${settlement.payout.recipients
                .map(
                  (r) => `
                  <tr>
                    <td>${escapeHtml(r.name)}</td>
                    <td class="muted">${escapeHtml(r.channel.toUpperCase())}${r.destination ? ` · ${escapeHtml(r.destination)}` : ''}</td>
                    <td class="num">${escapeHtml(formatINR(r.amountPaise))}</td>
                  </tr>`,
                )
                .join('')}
            </tbody>
          </table>
        </div>`
      : '';

  const chunksLine =
    settlement.payout.chunks.length > 0
      ? `<div class="mono chunks">${escapeHtml(
          settlement.payout.chunks
            .map(
              (c) =>
                `${c.channel.toUpperCase()} (${c.seq}) ${formatINR(c.amountPaise, { showDecimals: false })} [${c.status}${c.utr ? ` UTR:${c.utr}` : ''}]`,
            )
            .join(' · '),
        )}</div>`
      : '';

  const html = `<!DOCTYPE html>
<html lang="${settings.uiLang}">
<head>
<meta charset="utf-8" />
<style>
  ${buildFontFaceCss(printFonts)}
  @page {
    size: ${isThermal ? '58mm auto' : 'A5 portrait'};
    margin: ${isThermal ? '2mm' : '8mm'};
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 0;
    background: ${colors.printBg};
    color: ${colors.printInk};
    font-family: 'Noto Sans Devanagari', sans-serif;
    font-size: ${isThermal ? '11px' : '12px'};
    line-height: 1.5;
  }
  .slip {
    position: relative;
    background: ${colors.printBg};
    color: ${colors.printInk};
    ${isThermal ? 'padding: 2mm;' : `border: 1px solid ${colors.printInk}; border-top: 1px dashed ${colors.printInk}; padding: 4mm;`}
  }
  .firm {
    font-family: 'Noto Serif Devanagari', serif;
    font-weight: 600;
    font-size: ${isThermal ? '14px' : '18px'};
    line-height: 1.4;
  }
  .muted { font-size: ${isThermal ? '9px' : '10px'}; }
  .mono { font-family: 'IBM Plex Mono', monospace; font-variant-numeric: tabular-nums; }
  .header-grid {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 6px;
    border-bottom: 1px solid ${colors.printInk};
    padding-bottom: 4px;
    margin-bottom: 6px;
  }
  .dup {
    border: 1px solid ${colors.printInk};
    padding: 2px 6px;
    font-weight: 600;
    font-size: 11px;
    display: inline-block;
    margin-bottom: 4px;
  }
  .void-stamp {
    position: absolute;
    top: 42%;
    left: 50%;
    transform: translate(-50%, -50%) rotate(-18deg);
    border: 3px solid ${colors.printInk};
    color: ${colors.printInk};
    background: ${colors.printBg};
    padding: 6px 18px;
    font-size: ${isThermal ? '18px' : '24px'};
    font-weight: 600;
    letter-spacing: 0.08em;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    margin-top: 6px;
  }
  th, td {
    border-bottom: 1px solid ${colors.printInk};
    padding: 3px 4px;
    text-align: left;
    vertical-align: top;
  }
  th { font-size: ${isThermal ? '9px' : '10px'}; font-weight: 600; }
  th.num, td.num {
    text-align: right;
    font-family: 'IBM Plex Mono', monospace;
    font-variant-numeric: tabular-nums;
  }
  tr.subtotal td { border-top: 1px solid ${colors.printInk}; font-weight: 600; }
  tr.total td { border-top: 2px solid ${colors.printInk}; border-bottom: 2px solid ${colors.printInk}; font-weight: 600; }
  .section { margin-top: 8px; }
  .chunks { margin-top: 6px; font-size: 10px; }
  .sig-row {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    margin-top: 18px;
    padding-top: 8px;
    border-top: 1px solid ${colors.printInk};
    gap: 8px;
  }
  .qr-wrap { text-align: right; }
</style>
</head>
<body>
  <div class="slip">
    ${settlement.status === 'void' ? `<div class="void-stamp">${escapeHtml(dict.slip.voidStamp)}</div>` : ''}
    ${isReprint ? `<div class="dup">${escapeHtml(dict.slip.duplicate)}</div>` : ''}
    ${settlement.supersedes ? `<div class="muted">Supersedes: ${escapeHtml(settlement.supersedes)}</div>` : ''}

    <div class="header-grid">
      <div>
        <div class="firm">${escapeHtml(settings.firmNameHi)}</div>
        <div class="muted">${escapeHtml(settings.firmNameEn)}</div>
      </div>
      <div class="num">
        <div>प्रो. ${escapeHtml(settings.proprietor)}</div>
        <div class="muted">लाइसेंस नं. ${escapeHtml(settings.licenceNo)}</div>
      </div>
    </div>

    <div class="muted" style="margin-bottom:4px;">
      ${escapeHtml(settings.mandiNameHi)} / ${escapeHtml(settings.mandiNameEn)}
    </div>

    <div class="header-grid">
      <div><span class="muted">पर्ची नं. / Slip No. </span><strong class="mono">${escapeHtml(settlement.slipNo)}</strong></div>
      <div><span class="muted">दिनांक / Date </span><strong class="mono">${escapeHtml(displayDate)}</strong></div>
    </div>

    <div style="margin-bottom:4px;">
      <div><span class="muted">किसान / Farmer: </span><strong>${escapeHtml(farmerLabel)}</strong></div>
      <div>
        <span class="muted">माल / Produce: </span><strong>${escapeHtml(commodityLabel)}</strong> ·
        <span class="muted">तौल / Weight: </span><strong class="mono">${escapeHtml(formatWeightHi(settlement.inputs.grams))}</strong>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>विवरण / Particulars</th>
          <th>दर / Rate</th>
          <th class="num">राशि / Amount (₹)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>भाव / Gross</td>
          <td class="mono">${escapeHtml(formatINR(settlement.inputs.bhavPaisePerQuintal, { showSymbol: false }))} × ${escapeHtml(formatWeightQuintals(settlement.inputs.grams))}</td>
          <td class="num">${escapeHtml(formatINR(settlement.lines.gross, { showSymbol: false }))}</td>
        </tr>
        ${dedRows}
        <tr class="subtotal">
          <td colspan="2">कुल कटौती / Total deductions</td>
          <td class="num">-${escapeHtml(formatINR(settlement.lines.totalDeductions, { showSymbol: false }))}</td>
        </tr>
        <tr>
          <td colspan="2">शुद्ध देय / Net</td>
          <td class="num">${escapeHtml(formatINR(settlement.lines.net, { showSymbol: false }))}</td>
        </tr>
        <tr>
          <td colspan="2">नकद दिया / Cash paid</td>
          <td class="num">-${escapeHtml(formatINR(settlement.lines.cashPaid, { showSymbol: false }))}</td>
        </tr>
        <tr>
          <td colspan="2">बाकी / Balance</td>
          <td class="num">${escapeHtml(formatINR(settlement.lines.balance, { showSymbol: false }))}</td>
        </tr>
        ${
          settlement.lines.roundOff !== 0
            ? `<tr>
                <td colspan="2">राउंड ऑफ़ / Round-off</td>
                <td class="num">${settlement.lines.roundOff > 0 ? '+' : ''}${escapeHtml(formatINR(settlement.lines.roundOff, { showSymbol: false }))}</td>
              </tr>`
            : ''
        }
        <tr class="total">
          <td colspan="2">देय / Payable</td>
          <td class="num">${escapeHtml(formatINR(settlement.lines.payable))}</td>
        </tr>
        ${
          previousCarryForwardPaise > 0
            ? `<tr>
                <td colspan="2">${escapeHtml(dict.slip.prevBalance)}</td>
                <td class="num">${escapeHtml(formatINR(previousCarryForwardPaise))}</td>
              </tr>`
            : ''
        }
      </tbody>
    </table>

    ${buyerInfo}
    ${recipientsHtml}
    ${chunksLine}

    <div class="sig-row">
      <div class="muted">किसान के हस्ताक्षर</div>
      <div class="muted">आढ़तिया के हस्ताक्षर</div>
      ${
        qrSvg
          ? `<div class="qr-wrap">${qrSvg}<div class="mono" style="font-size:10px;">${escapeHtml(settlement.verifyCode)}</div></div>`
          : `<div class="mono" style="font-size:10px;">${escapeHtml(settlement.verifyCode)}</div>`
      }
    </div>

    <div class="muted" style="margin-top:6px;">
      Computer generated. Verify code <strong class="mono">${escapeHtml(settlement.verifyCode)}</strong> in Parchi-Pay.${settlement.profile === 'demo' ? ` · ${escapeHtml(dict.slip.illustrativeNote)}` : ''}
    </div>
  </div>
</body>
</html>`;

  return { html, width, height };
}
