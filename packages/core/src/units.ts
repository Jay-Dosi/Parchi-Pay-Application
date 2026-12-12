/**
 * Weight unit conversions and formatting.
 * Weight is ALWAYS integer grams: 1 quintal = 100,000 g, 1 kg = 1,000 g.
 */

export const GRAMS_PER_KG = 1_000;
export const GRAMS_PER_QUINTAL = 100_000;

export function quintalKiloToGrams(quintals: number, kilos = 0): number {
  return Math.round(quintals * GRAMS_PER_QUINTAL) + Math.round(kilos * GRAMS_PER_KG);
}

export function gramsToQuintalKilo(grams: number): { quintals: number; kilos: number; remGrams: number } {
  const abs = Math.max(0, Math.round(grams));
  const quintals = Math.floor(abs / GRAMS_PER_QUINTAL);
  const remAfterQ = abs % GRAMS_PER_QUINTAL;
  const kilos = Math.floor(remAfterQ / GRAMS_PER_KG);
  const remGrams = remAfterQ % GRAMS_PER_KG;
  return { quintals, kilos, remGrams };
}

/** Format grams as decimal quintals, e.g. 4230000 -> "42.30 q" */
export function formatWeightQuintals(grams: number): string {
  const q = Math.floor(grams / GRAMS_PER_QUINTAL);
  const remKg = Math.round((grams % GRAMS_PER_QUINTAL) / GRAMS_PER_KG);
  return `${q}.${String(remKg).padStart(2, '0')} q`;
}

export function formatWeightHi(grams: number): string {
  const { quintals, kilos } = gramsToQuintalKilo(grams);
  if (quintals > 0 && kilos > 0) {
    return `${quintals} क्वि. ${kilos} किग्रा`;
  }
  if (quintals > 0) {
    return `${quintals} क्वि.`;
  }
  return `${kilos} किग्रा`;
}

export function formatWeightEn(grams: number): string {
  const { quintals, kilos } = gramsToQuintalKilo(grams);
  if (quintals > 0 && kilos > 0) {
    return `${quintals} q ${kilos} kg`;
  }
  if (quintals > 0) {
    return `${quintals} q`;
  }
  return `${kilos} kg`;
}
