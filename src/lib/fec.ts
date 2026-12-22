// Génération du Fichier des Écritures Comptables (FEC)
// Format imposé par l'arrêté du 29 juillet 2013 (DGFIP).
//
// Spec :
//   - 18 colonnes, séparateur '|', encodage UTF-8 BOM, fin de ligne CRLF.
//   - Première ligne = en-tête avec les noms de colonnes.
//   - Date au format YYYYMMDD.
//   - Montants : décimaux à virgule française (ex: "12,34"), sans
//     séparateur de milliers, vide si le montant est null.
//   - Pour chaque ticket de caisse `paid`, on émet 2 + N lignes
//     (N = nombre de taux de TVA distincts dans le ticket) :
//       1. Débit caisse 530000 (cash) ou banque 512000 (sumup) — TTC
//       2. Crédit ventes 707000 — HT total
//       3..N+2. Crédit TVA collectée par taux — montant TVA du taux
//     Toutes les lignes d'un même ticket partagent le même EcritureNum
//     (donc l'écriture est balancée).
//   - Nom du fichier : {SIREN}FEC{YYYYMMDD}.txt
//     (SIREN = 9 premiers chiffres du SIRET, YYYYMMDD = period_end).

import type { Order, Tenant } from "@/lib/types";

type OrderForFEC = Pick<
  Order,
  | "id" | "code" | "paid_at" | "total_ttc" | "total_ht" | "total_vat"
  | "vat_breakdown" | "payment_method" | "signed_at"
>;

const COLUMNS = [
  "JournalCode", "JournalLib", "EcritureNum", "EcritureDate",
  "CompteNum", "CompteLib", "CompAuxNum", "CompAuxLib",
  "PieceRef", "PieceDate", "EcritureLib",
  "Debit", "Credit",
  "EcritureLet", "DateLet", "ValidDate",
  "Montantdevise", "Idevise",
] as const;

const JOURNAL_CODE = "VTE";
const JOURNAL_LIB = "Ventes caisse";

function compteCaisseOuBanque(method: string | null): { num: string; lib: string } {
  // SumUp encaisse vers la banque (compte 512), cash vers la caisse (530)
  if (method === "sumup") return { num: "512000", lib: "Banque (SumUp)" };
  return { num: "530000", lib: "Caisse" };
}

const COMPTE_VENTES = { num: "707000", lib: "Ventes de marchandises" };

// Mapping taux TVA → compte collectée. Convention claire : 4457 + (taux*10).
function compteTVA(rate: number): { num: string; lib: string } {
  if (rate === 2.1)  return { num: "445721", lib: "TVA collectée 2,1%" };
  if (rate === 5.5)  return { num: "445755", lib: "TVA collectée 5,5%" };
  if (rate === 10)   return { num: "445710", lib: "TVA collectée 10%" };
  if (rate === 20)   return { num: "445720", lib: "TVA collectée 20%" };
  // Taux exotique non-prévu : on garde une trace lisible.
  return { num: "445790", lib: `TVA collectée ${formatRate(rate)}%` };
}

function formatRate(rate: number): string {
  return String(rate).replace(".", ",");
}

function formatDateYYYYMMDD(iso: string): string {
  const d = new Date(iso);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}${m}${day}`;
}

function formatDateOnlyYYYYMMDD(yyyymmdd: string): string {
  // entrée "2026-05-04" → "20260504"
  return yyyymmdd.replace(/-/g, "");
}

function formatAmount(n: number | null | undefined): string {
  if (n === null || n === undefined) return "";
  if (Number(n) === 0) return "";
  return Number(n).toFixed(2).replace(".", ",");
}

function escapeField(s: string): string {
  // Le séparateur est '|'. On strippe tout pipe/CR/LF du champ par sécurité.
  return s.replace(/[|\r\n]/g, " ").trim();
}

function row(values: Record<typeof COLUMNS[number], string>): string {
  return COLUMNS.map((c) => escapeField(values[c] ?? "")).join("|");
}

export interface FECResult {
  content: Uint8Array;     // UTF-8 BOM + lignes + CRLF
  fileName: string;
  fileSizeBytes: number;
  lineCount: number;       // nombre de lignes d'écritures (hors entête)
  totalOrdersCount: number;
  totalTTC: number;
}

export function generateFEC(
  tenant: Pick<Tenant, "siret" | "raison_sociale">,
  orders: OrderForFEC[],
  periodEnd: string, // "YYYY-MM-DD"
): FECResult {
  const lines: string[] = [];

  // En-tête
  lines.push(COLUMNS.join("|"));

  let ecritureNum = 0;
  let totalTTC = 0;

  // Tri par paid_at puis par code (déterminisme : 2 exports d'une même
  // période doivent produire exactement le même fichier byte-pour-byte).
  const sorted = [...orders].sort((a, b) => {
    const ta = a.paid_at ? new Date(a.paid_at).getTime() : 0;
    const tb = b.paid_at ? new Date(b.paid_at).getTime() : 0;
    if (ta !== tb) return ta - tb;
    return a.code.localeCompare(b.code);
  });

  for (const o of sorted) {
    if (!o.paid_at) continue; // sécurité : seuls les paid arrivent ici, mais on s'assure
    ecritureNum += 1;
    const dateEcr = formatDateYYYYMMDD(o.paid_at);
    const dateValid = o.signed_at ? formatDateYYYYMMDD(o.signed_at) : dateEcr;
    const lib = `Vente ${o.code}`;
    const caisse = compteCaisseOuBanque(o.payment_method);

    // 1. Débit caisse/banque (TTC)
    lines.push(row({
      JournalCode: JOURNAL_CODE,
      JournalLib: JOURNAL_LIB,
      EcritureNum: String(ecritureNum),
      EcritureDate: dateEcr,
      CompteNum: caisse.num,
      CompteLib: caisse.lib,
      CompAuxNum: "",
      CompAuxLib: "",
      PieceRef: o.code,
      PieceDate: dateEcr,
      EcritureLib: lib,
      Debit: formatAmount(Number(o.total_ttc)),
      Credit: "",
      EcritureLet: "",
      DateLet: "",
      ValidDate: dateValid,
      Montantdevise: "",
      Idevise: "",
    }));

    // 2. Crédit ventes (HT total)
    lines.push(row({
      JournalCode: JOURNAL_CODE,
      JournalLib: JOURNAL_LIB,
      EcritureNum: String(ecritureNum),
      EcritureDate: dateEcr,
      CompteNum: COMPTE_VENTES.num,
      CompteLib: COMPTE_VENTES.lib,
      CompAuxNum: "",
      CompAuxLib: "",
      PieceRef: o.code,
      PieceDate: dateEcr,
      EcritureLib: lib,
      Debit: "",
      Credit: formatAmount(Number(o.total_ht)),
      EcritureLet: "",
      DateLet: "",
      ValidDate: dateValid,
      Montantdevise: "",
      Idevise: "",
    }));

    // 3..N+2. Crédit TVA par taux (vat_breakdown = { "5.5": 2.06, "20": 1.50 })
    const breakdown = (o.vat_breakdown ?? {}) as Record<string, number>;
    const rates = Object.keys(breakdown).sort((a, b) => Number(a) - Number(b));
    for (const rateStr of rates) {
      const amount = Number(breakdown[rateStr]);
      if (!amount) continue;
      const rate = Number(rateStr);
      const compte = compteTVA(rate);
      lines.push(row({
        JournalCode: JOURNAL_CODE,
        JournalLib: JOURNAL_LIB,
        EcritureNum: String(ecritureNum),
        EcritureDate: dateEcr,
        CompteNum: compte.num,
        CompteLib: compte.lib,
        CompAuxNum: "",
        CompAuxLib: "",
        PieceRef: o.code,
        PieceDate: dateEcr,
        EcritureLib: `${lib} — TVA ${formatRate(rate)}%`,
        Debit: "",
        Credit: formatAmount(amount),
        EcritureLet: "",
        DateLet: "",
        ValidDate: dateValid,
        Montantdevise: "",
        Idevise: "",
      }));
    }

    totalTTC += Number(o.total_ttc);
  }

  // Lignes d'écritures (hors entête)
  const lineCount = lines.length - 1;

  // Texte final : entête + écritures, séparateur de ligne CRLF (Windows-friendly,
  // toléré par tous les outils DGFIP).
  const text = lines.join("\r\n") + "\r\n";

  // UTF-8 BOM
  const bom = new Uint8Array([0xef, 0xbb, 0xbf]);
  const body = new TextEncoder().encode(text);
  const content = new Uint8Array(bom.length + body.length);
  content.set(bom, 0);
  content.set(body, bom.length);

  // Nom du fichier : {SIREN}FEC{YYYYMMDD}.txt
  const siren = (tenant.siret ?? "").replace(/\s+/g, "").slice(0, 9) || "000000000";
  const fileName = `${siren}FEC${formatDateOnlyYYYYMMDD(periodEnd)}.txt`;

  return {
    content,
    fileName,
    fileSizeBytes: content.length,
    lineCount,
    totalOrdersCount: sorted.length,
    totalTTC: Math.round(totalTTC * 100) / 100,
  };
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(bytes).digest("hex");
}
