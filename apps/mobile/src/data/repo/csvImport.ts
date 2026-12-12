import { ulid } from 'ulid';
import type { Farmer } from '@parchi/core';
import { getIstDate } from '../config';
import type { DbAdapter } from '../db';
import { appendAuditLog, listFarmers } from '../services/store';

export interface ParsedFarmerCsvRow {
  rowNumber: number;
  nameEn: string;
  nameHi: string;
  village: string;
  phone: string;
  upiVpa: string;
  openingBalancePaise: number;
  existingAdvancePaise: number;
  error?: string;
  isDuplicateExisting?: boolean;
}

export interface CsvImportPreview {
  validRows: ParsedFarmerCsvRow[];
  invalidRows: ParsedFarmerCsvRow[];
  duplicateRows: ParsedFarmerCsvRow[];
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export async function previewFarmerCsvImport(
  db: DbAdapter,
  csvText: string,
): Promise<CsvImportPreview> {
  const existing = await listFarmers(db);
  const existingKeys = new Set(
    existing.map((f) => `${f.nameEn.trim().toLowerCase()}|${f.village.trim().toLowerCase()}`),
  );

  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { validRows: [], invalidRows: [], duplicateRows: [] };
  }

  const header = splitCsvLine(lines[0]!).map((h) => h.toLowerCase());
  const hasHeader = header.some((h) => h.includes('name') || h.includes('village') || h.includes('phone'));
  const startIdx = hasHeader ? 1 : 0;

  const colIndex = (candidates: string[], fallbackIdx: number): number => {
    if (!hasHeader) return fallbackIdx;
    const idx = header.findIndex((h) => candidates.some((c) => h.includes(c)));
    return idx >= 0 ? idx : -1;
  };

  const iNameEn = colIndex(['name_en', 'nameen', 'name'], 0);
  const iNameHi = colIndex(['name_hi', 'namehi', 'hindi'], 1);
  const iVillage = colIndex(['village', 'gaon'], 2);
  const iPhone = colIndex(['phone', 'mobile'], 3);
  const iVpa = colIndex(['upi', 'vpa'], 4);
  const iOpenBal = colIndex(['opening', 'balance'], 5);
  const iAdvance = colIndex(['advance', 'peshgi'], 6);

  const validRows: ParsedFarmerCsvRow[] = [];
  const invalidRows: ParsedFarmerCsvRow[] = [];
  const duplicateRows: ParsedFarmerCsvRow[] = [];

  for (let i = startIdx; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]!);
    const nameEn = iNameEn >= 0 ? (cols[iNameEn] ?? '') : '';
    const nameHi = iNameHi >= 0 ? (cols[iNameHi] ?? '') : '';
    const village = iVillage >= 0 ? (cols[iVillage] ?? '') : '';
    const phone = iPhone >= 0 ? (cols[iPhone] ?? '') : '';
    const upiVpa = iVpa >= 0 ? (cols[iVpa] ?? '') : '';
    const openRsStr = iOpenBal >= 0 ? (cols[iOpenBal] ?? '0') : '0';
    const advRsStr = iAdvance >= 0 ? (cols[iAdvance] ?? '0') : '0';

    const openRs = openRsStr ? Number(openRsStr) : 0;
    const advRs = advRsStr ? Number(advRsStr) : 0;

    let error: string | undefined;
    if (!nameEn && !nameHi) {
      error = 'Missing farmer name';
    } else if (phone && !/^\d{10}$/.test(phone.replace(/\s+/g, ''))) {
      error = 'Phone must be 10 digits if provided';
    } else if (Number.isNaN(openRs) || openRs < 0 || Number.isNaN(advRs) || advRs < 0) {
      error = 'Opening balance and advance must be non-negative numbers';
    }

    const row: ParsedFarmerCsvRow = {
      rowNumber: i + 1,
      nameEn: nameEn || nameHi,
      nameHi: nameHi || nameEn,
      village,
      phone: phone.replace(/\s+/g, ''),
      upiVpa,
      openingBalancePaise: Math.round((Number.isFinite(openRs) ? openRs : 0) * 100),
      existingAdvancePaise: Math.round((Number.isFinite(advRs) ? advRs : 0) * 100),
      ...(error ? { error } : {}),
    };

    if (error) {
      invalidRows.push(row);
      continue;
    }

    const key = `${row.nameEn.trim().toLowerCase()}|${row.village.trim().toLowerCase()}`;
    if (existingKeys.has(key)) {
      duplicateRows.push({ ...row, isDuplicateExisting: true, error: 'Existing farmer matched (skipped to avoid overwrite)' });
      continue;
    }

    existingKeys.add(key);
    validRows.push(row);
  }

  return { validRows, invalidRows, duplicateRows };
}

export async function commitFarmerCsvImport(
  db: DbAdapter,
  rows: ParsedFarmerCsvRow[],
  actor = 'Operator',
): Promise<{ importedCount: number; farmers: Farmer[] }> {
  const now = new Date().toISOString();
  const mandiDate = getIstDate();
  const created: Farmer[] = [];

  await db.transaction(async (tx) => {
    for (const r of rows) {
      if (r.error || r.isDuplicateExisting) continue;
      const id = ulid();
      const firstWord = r.nameEn.toLowerCase().split(' ')[0];
      const aliases = firstWord ? [firstWord] : [];
      await tx.run(
        'INSERT INTO farmers (id, name_hi, name_en, aliases, village, phone, upi_vpa, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [id, r.nameHi, r.nameEn, JSON.stringify(aliases), r.village, r.phone, r.upiVpa, now],
      );

      if (r.openingBalancePaise > 0) {
        await tx.run(
          'INSERT INTO ledger_entries (id, at, mandi_date, settlement_id, book, account, dr, cr, memo) VALUES (?, ?, ?, NULL, ?, ?, 0, ?, ?)',
          [ulid(), now, mandiDate, 'farmer', id, r.openingBalancePaise, 'Opening balance (CSV import)'],
        );
      }
      if (r.existingAdvancePaise > 0) {
        await tx.run(
          'INSERT INTO ledger_entries (id, at, mandi_date, settlement_id, book, account, dr, cr, memo) VALUES (?, ?, ?, NULL, ?, ?, ?, 0, ?)',
          [ulid(), now, mandiDate, 'farmer', id, r.existingAdvancePaise, 'Existing advance (CSV import)'],
        );
      }

      created.push({
        id,
        nameHi: r.nameHi,
        nameEn: r.nameEn,
        aliases,
        village: r.village,
        phone: r.phone,
        upiVpa: r.upiVpa,
        createdAt: now,
      });
    }

    if (created.length > 0) {
      await appendAuditLog(tx, {
        actor,
        category: 'farmer_import',
        action: 'csv_import',
        detail: { importedCount: created.length },
        at: now,
      });
    }
  });

  return { importedCount: created.length, farmers: created };
}
