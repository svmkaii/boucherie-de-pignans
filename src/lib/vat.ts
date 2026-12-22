import type { CartLine, VatRate } from "./types";

export const VAT_RATES: VatRate[] = [5.5, 10, 20];

/**
 * Calcule la ventilation TVA d'un panier.
 * Hypothèse: les prix sont stockés en TTC (usage commerce).
 *
 * Formule HT = TTC / (1 + tva/100)
 *         TVA = TTC - HT
 */
export function computeCartTotals(lines: CartLine[]) {
  const breakdown: Record<string, { ht: number; vat: number; ttc: number }> = {};
  let totalHT = 0;
  let totalTTC = 0;
  let totalVAT = 0;

  for (const { product, qty } of lines) {
    const lineTTC = round2(product.price_ttc * qty);
    const lineHT = round2(lineTTC / (1 + product.vat_rate / 100));
    const lineVAT = round2(lineTTC - lineHT);
    const key = product.vat_rate.toString();

    if (!breakdown[key]) breakdown[key] = { ht: 0, vat: 0, ttc: 0 };
    breakdown[key].ht = round2(breakdown[key].ht + lineHT);
    breakdown[key].vat = round2(breakdown[key].vat + lineVAT);
    breakdown[key].ttc = round2(breakdown[key].ttc + lineTTC);

    totalHT = round2(totalHT + lineHT);
    totalTTC = round2(totalTTC + lineTTC);
    totalVAT = round2(totalVAT + lineVAT);
  }

  return { totalHT, totalTTC, totalVAT, breakdown };
}

export function computeLine(unitPriceTTC: number, qty: number, vatRate: number) {
  const lineTTC = round2(unitPriceTTC * qty);
  const lineHT = round2(lineTTC / (1 + vatRate / 100));
  const lineVAT = round2(lineTTC - lineHT);
  return { lineTTC, lineHT, lineVAT };
}

export function round2(n: number) {
  return Math.round(n * 100) / 100;
}

export function formatEUR(n: number) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(n);
}
