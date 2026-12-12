import { DEFAULT_COMMODITIES, type CommodityDef, type Farmer, type RateCard, type Settlement, type Settings } from '@parchi/core';
import { getIstDate, isLlmConfigured } from '../config';
import type { DbAdapter } from '../db';
import { getActiveRateCard, getSettings, listCustomCommodities, listFarmers } from '../services/store';

export interface TodaySettlementSummary {
  id: string;
  slipNo: string;
  farmerId: string;
  commodity: string;
  status: 'confirmed' | 'void';
  grams: number;
  bhavPaisePerQuintal: number;
  gross: number;
  payable: number;
  createdAt: string;
  pendingChunks: number;
  totalChunks: number;
  pendingUpiPaise: number;
  paidUpiPaise: number;
}

export interface BootstrapPayload {
  today: string;
  settings: Settings;
  rateCard: RateCard;
  farmers: Farmer[];
  commodities: CommodityDef[];
  todaySettlements: TodaySettlementSummary[];
  bhavAverages: Record<string, { avgPaise: number; count: number }>;
  llm: { configured: boolean };
  demoRoutesEnabled: boolean;
}

export async function getBootstrap(
  db: DbAdapter,
  opts: { llmAssistEnabled: boolean; apiKey?: string; backendUrl?: string; demoRoutesEnabled?: boolean },
): Promise<BootstrapPayload> {
  const today = getIstDate();
  const settings = await getSettings(db);
  const rateCard = await getActiveRateCard(db, today);
  const [farmers, customCommodities] = await Promise.all([listFarmers(db), listCustomCommodities(db)]);

  const todayRows = await db.all<{ json: string; status: 'confirmed' | 'void' }>(
    'SELECT json, status FROM settlements WHERE mandi_date = ? ORDER BY created_at DESC LIMIT 50',
    [today],
  );

  const todaySettlements: TodaySettlementSummary[] = [];
  for (const r of todayRows) {
    const s = JSON.parse(r.json) as Settlement;
    const chunks = await db.all<{
      id: string;
      seq: number;
      amount: number;
      channel: 'upi' | 'bank' | 'cash';
      status: 'pending' | 'paid';
      paid_at: string | null;
      utr: string | null;
      upi_link: string | null;
    }>(
      'SELECT id, seq, amount, channel, status, paid_at, utr, upi_link FROM payout_chunks WHERE settlement_id = ? ORDER BY seq ASC',
      [s.id],
    );
    todaySettlements.push({
      id: s.id,
      slipNo: s.slipNo,
      farmerId: s.farmerId,
      commodity: s.commodity,
      status: r.status,
      grams: s.inputs.grams,
      bhavPaisePerQuintal: s.inputs.bhavPaisePerQuintal,
      gross: s.lines.gross,
      payable: s.lines.payable,
      createdAt: s.createdAt,
      pendingChunks: chunks.filter((c) => c.status === 'pending').length,
      totalChunks: chunks.length,
      pendingUpiPaise: chunks
        .filter((c) => c.status === 'pending' && c.channel === 'upi')
        .reduce((a, c) => a + c.amount, 0),
      paidUpiPaise: chunks
        .filter((c) => c.status === 'paid' && c.channel === 'upi')
        .reduce((a, c) => a + c.amount, 0),
    });
  }

  const sevenDaysAgo = getIstDate(new Date(Date.now() - 7 * 86400_000));
  const avgRows = await db.all<{ commodity: string; avgBhav: number; cnt: number }>(
    `SELECT commodity, CAST(ROUND(AVG(bhav)) AS INTEGER) as avgBhav, COUNT(*) as cnt
     FROM settlements
     WHERE status = 'confirmed' AND mandi_date >= ?
     GROUP BY commodity`,
    [sevenDaysAgo],
  );

  const bhavAverages: Record<string, { avgPaise: number; count: number }> = {};
  for (const row of avgRows) {
    bhavAverages[row.commodity] = { avgPaise: row.avgBhav, count: row.cnt };
  }

  return {
    today,
    settings,
    rateCard,
    farmers,
    commodities: [
      ...DEFAULT_COMMODITIES,
      ...customCommodities.filter((c) => !DEFAULT_COMMODITIES.some((d) => d.key === c.key)),
    ],
    todaySettlements,
    bhavAverages,
    llm: {
      configured: isLlmConfigured({
        llmAssistEnabled: opts.llmAssistEnabled,
        apiKey: opts.apiKey,
        backendUrl: opts.backendUrl,
      }),
    },
    demoRoutesEnabled: opts.demoRoutesEnabled ?? true,
  };
}
