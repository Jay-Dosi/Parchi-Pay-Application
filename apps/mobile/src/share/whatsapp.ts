import { Linking } from 'react-native';
import {
  formatINR,
  formatWeightHi,
  type CommodityDef,
  type Farmer,
  type Settlement,
  type Settings,
} from '@parchi/core';

export function buildSlipWhatsAppText(
  settlement: Settlement,
  farmer: Farmer | undefined,
  commodities: CommodityDef[],
  settings: Settings,
): string {
  const comm = commodities.find((c) => c.key === settlement.commodity);
  const commodityLabel = comm ? `${comm.labelHi} / ${comm.labelEn}` : settlement.commodity;
  const farmerLabel = farmer
    ? `${farmer.nameHi || farmer.nameEn}${farmer.village ? `, ${farmer.village}` : ''}`
    : settlement.farmerId;
  const [y, m, d] = settlement.mandiDate.split('-');
  const displayDate = y && m && d ? `${d}-${m}-${y}` : settlement.mandiDate;

  const dedLines = settlement.lines.deductions.map(
    (line) => `  • ${line.labelHi} (${line.basisText}): -${formatINR(line.amount)}`,
  );

  const paidPaise = settlement.payout.chunks
    .filter((c) => c.status === 'paid')
    .reduce((sum, c) => sum + c.amountPaise, 0);
  const pendingPaise = Math.max(0, settlement.lines.payable - paidPaise);
  const payoutStatus =
    pendingPaise === 0 && settlement.lines.payable > 0
      ? 'स्थिति: पूरा भुगतान हो चुका (PAID)'
      : paidPaise > 0
        ? `स्थिति: ${formatINR(paidPaise)} दिया · ${formatINR(pendingPaise)} बाकी`
        : `स्थिति: ${formatINR(settlement.lines.payable)} भुगतान बाकी`;

  return [
    `*${settings.firmNameHi}*`,
    `${settings.mandiNameHi} · लाइसेंस: ${settings.licenceNo}`,
    ...(settlement.status === 'void' ? ['*[VOID / रद्द पर्ची]*'] : []),
    `पर्ची नं.: ${settlement.slipNo} | दिनांक: ${displayDate}`,
    `किसान: ${farmerLabel}`,
    `माल: ${commodityLabel} · ${formatWeightHi(settlement.inputs.grams)}`,
    `भाव: ${formatINR(settlement.inputs.bhavPaisePerQuintal)}/q`,
    `कुल रकम: ${formatINR(settlement.lines.gross)}`,
    ...(dedLines.length > 0 ? ['कटौती:', ...dedLines] : ['कटौती: कोई नहीं']),
    `कुल कटौती: -${formatINR(settlement.lines.totalDeductions)}`,
    `शुद्ध रकम: ${formatINR(settlement.lines.net)}`,
    ...(settlement.lines.cashPaid > 0 ? [`नकद अग्रिम: -${formatINR(settlement.lines.cashPaid)}`] : []),
    ...(settlement.lines.roundOff !== 0
      ? [`राउंड ऑफ़: ${settlement.lines.roundOff > 0 ? '+' : ''}${formatINR(settlement.lines.roundOff)}`]
      : []),
    `*देय राशि (Payable): ${formatINR(settlement.lines.payable)}*`,
    payoutStatus,
    `Verify Code: ${settlement.slipNo} / ${settlement.verifyCode}`,
  ].join('\n');
}

export async function openWhatsAppForSlip(
  settlement: Settlement,
  farmer: Farmer | undefined,
  commodities: CommodityDef[],
  settings: Settings,
): Promise<boolean> {
  const text = buildSlipWhatsAppText(settlement, farmer, commodities, settings);
  const phoneDigits = (farmer?.phone ?? '').replace(/\D/g, '');
  const waPhone = phoneDigits.length === 10 ? `91${phoneDigits}` : phoneDigits;
  const encoded = encodeURIComponent(text);

  const deepUrl = waPhone
    ? `whatsapp://send?phone=${waPhone}&text=${encoded}`
    : `whatsapp://send?text=${encoded}`;
  const webUrl = waPhone
    ? `https://wa.me/${waPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;

  try {
    await Linking.openURL(deepUrl);
    return true;
  } catch {
    try {
      await Linking.openURL(webUrl);
      return true;
    } catch {
      return false;
    }
  }
}
