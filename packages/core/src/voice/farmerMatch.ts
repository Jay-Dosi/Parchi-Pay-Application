import type { Farmer, FarmerCandidate } from '../types.js';
import { damerauLevenshtein, normaliseLatinSpelling } from './fuzzy.js';

/**
 * Simple Devanagari-to-Latin transliterator so Devanagari farmer queries
 * (e.g. "रामलाल") match seeded Latin/Devanagari farmer entries reliably.
 */
const CONSONANTS: Record<string, string> = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n',
  'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh',
  'ष': 'sh', 'स': 's', 'ह': 'h',
  'ड़': 'd', 'ढ़': 'dh', 'क़': 'q', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'फ़': 'f',
};

const MATRAS: Record<string, string> = {
  'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u',
  'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au',
  'ं': 'n', 'ँ': 'n', 'ः': 'h', '्': '',
};

const INDEP_VOWELS: Record<string, string> = {
  'अ': 'a', 'आ': 'a', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'u',
  'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au',
};

export function devanagariToLatin(input: string): string {
  // Strip nukta (़) and zero-width joiners before iteration so decomposed letters like ड़ (ड+़) don't inject extra 'a'
  const nfc = input.normalize('NFC').replace(/[\u093C\u200C\u200D]/g, '');
  let out = '';
  for (let i = 0; i < nfc.length; i++) {
    const ch = nfc[i]!;
    if (CONSONANTS[ch]) {
      out += CONSONANTS[ch];
      const next = nfc[i + 1];
      if (!next || (!MATRAS[next] && next !== '्')) {
        // Inherent schwa 'a' unless at word end
        if (next && next !== ' ') {
          out += 'a';
        }
      }
    } else if (MATRAS[ch] !== undefined) {
      out += MATRAS[ch];
    } else if (INDEP_VOWELS[ch]) {
      out += INDEP_VOWELS[ch];
    } else {
      out += ch;
    }
  }
  return out;
}

const TRAILING_HONORIFICS = new Set([
  'ji',
  'jee',
  'bhai',
  'bhaiya',
  'seth',
  'sethji',
  'saheb',
  'kaka',
  'dada',
  'mama',
  'जी',
  'भाई',
  'भैया',
  'सेठ',
  'साहब',
  'काका',
  'दादा',
]);

function stripTrailingHonorifics(tokens: string[]): string[] {
  const out = [...tokens];
  while (out.length > 1 && TRAILING_HONORIFICS.has(out[out.length - 1]!.normalize('NFC').toLowerCase())) {
    out.pop();
  }
  return out;
}

function normaliseName(s: string): string {
  const rawTokens = s.normalize('NFC').trim().split(/\s+/).filter(Boolean);
  const cleaned = stripTrailingHonorifics(rawTokens).join(' ');
  const hasDeva = /[\u0900-\u097F]/.test(cleaned);
  const latin = hasDeva ? devanagariToLatin(cleaned) : cleaned;
  return latin
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map(normaliseLatinSpelling)
    .join(' ');
}

function tokenSimilarity(qTok: string, targetTok: string): { score: number; exact: boolean } {
  if (qTok === targetTok) return { score: 1.0, exact: true };
  if (targetTok.startsWith(qTok) && qTok.length >= 4) return { score: 0.9, exact: true };
  if (qTok.length >= 5 && damerauLevenshtein(qTok, targetTok) === 1) {
    // Only suggest fuzzy DL=1 as a non-automatic candidate when length >= 5;
    // never silently match similar first names (Rajesh/Ramesh, Rakesh/Ramesh, Rohan/Mohan).
    return { score: 0.85, exact: false };
  }
  return { score: 0, exact: false };
}

interface CachedFarmerNorm {
  entries: Array<{
    nfcLower: string;
    normCand: string;
    candTokens: string[];
  }>;
  normVillage?: string;
}

const farmerNormCache = new WeakMap<Farmer, CachedFarmerNorm>();

function getFarmerNorm(farmer: Farmer): CachedFarmerNorm {
  const cached = farmerNormCache.get(farmer);
  if (cached) return cached;

  const rawNames = [farmer.nameEn, farmer.nameHi, ...farmer.aliases].filter(Boolean);
  const entries = rawNames.map((candidateName) => {
    const nfcLower = candidateName.normalize('NFC').toLowerCase();
    const normCand = normaliseName(candidateName);
    const candTokens = normCand.split(' ').filter(Boolean);
    return { nfcLower, normCand, candTokens };
  });
  const normVillage = farmer.village ? normaliseName(farmer.village) : undefined;
  const built: CachedFarmerNorm = { entries, normVillage };
  farmerNormCache.set(farmer, built);
  return built;
}

export function matchFarmer(
  queryText: string,
  farmers: Farmer[],
  villageHint?: string,
): {
  matchedFarmerId?: string;
  candidates: FarmerCandidate[];
} {
  const rawTrimmed = queryText.trim();
  if (!rawTrimmed) {
    return { candidates: [] };
  }

  const rawTrimmedLower = rawTrimmed.normalize('NFC').toLowerCase();
  const normQuery = normaliseName(rawTrimmed);
  const queryTokens = normQuery.split(' ').filter(Boolean);
  if (queryTokens.length === 0) return { candidates: [] };

  const normVillageHint = villageHint ? normaliseName(villageHint) : undefined;

  const scored: FarmerCandidate[] = [];

  for (const farmer of farmers) {
    const { entries, normVillage } = getFarmerNorm(farmer);
    let bestScore = 0;
    let exactHit = false;

    for (const { nfcLower, normCand, candTokens } of entries) {
      if (nfcLower === rawTrimmedLower) {
        bestScore = 1.0;
        exactHit = true;
        break;
      }

      if (normCand === normQuery) {
        bestScore = Math.max(bestScore, 0.98);
        exactHit = true;
        continue;
      }

      const effectiveQueryTokens: string[] = [];
      for (let qi = 0; qi < queryTokens.length; qi++) {
        if (qi + 1 < queryTokens.length) {
          const joinedPair = `${queryTokens[qi]!}${queryTokens[qi + 1]!}`;
          if (joinedPair.length >= 4 && candTokens.includes(joinedPair)) {
            effectiveQueryTokens.push(joinedPair);
            qi += 1;
            continue;
          }
        }
        effectiveQueryTokens.push(queryTokens[qi]!);
      }

      let matchedSum = 0;
      let allQueryTokensExact = true;
      for (const qt of effectiveQueryTokens) {
        let maxT = 0;
        let tokExact = false;
        for (const ct of candTokens) {
          const sim = tokenSimilarity(qt, ct);
          if (sim.score > maxT) {
            maxT = sim.score;
            tokExact = sim.exact;
          }
        }
        if (!tokExact) allQueryTokensExact = false;
        matchedSum += maxT;
      }
      const avgScore = matchedSum / effectiveQueryTokens.length;
      if (avgScore > bestScore) {
        bestScore = avgScore;
        if (allQueryTokensExact && avgScore >= 0.9) {
          exactHit = true;
        }
      }
    }

    // Also allow village hint inside query or separate villageHint to break ties
    if (normVillageHint && normVillage) {
      const maxDist = Math.max(normVillage.length, normVillageHint.length) >= 6 ? 2 : 1;
      if (
        normVillage === normVillageHint ||
        normVillage.includes(normVillageHint) ||
        damerauLevenshtein(normVillage, normVillageHint) <= maxDist
      ) {
        if (bestScore >= 0.7 && exactHit) {
          bestScore += 0.15;
        }
      }
    }

    if (bestScore >= 0.85) {
      scored.push({
        farmer,
        score: bestScore,
        matchType: exactHit ? 'exact' : 'fuzzy',
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    return { candidates: [] };
  }

  const topScore = scored[0]!.score;
  const topTied = scored.filter((c) => Math.abs(c.score - topScore) < 0.05);

  if (topTied.length === 1 && topTied[0]!.matchType === 'exact') {
    return {
      matchedFarmerId: topTied[0]!.farmer.id,
      candidates: scored.slice(0, 5),
    };
  }

  // Ambiguous tie (e.g. two Ramlals) or uncertain fuzzy-only match (never auto-select)
  return {
    matchedFarmerId: undefined,
    candidates: topTied,
  };
}
