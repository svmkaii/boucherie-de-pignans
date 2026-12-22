import "server-only";

/**
 * Client minimal de l'API SumUp côté serveur — utilisé pour les Hosted Checkouts.
 *
 * Flow général :
 *   1. POST /v0.1/checkouts avec hosted_checkout.enabled=true
 *      → SumUp renvoie hosted_checkout_url (page sur checkout.sumup.com)
 *   2. On redirige le navigateur du client vers cette URL
 *   3. Le client paie chez SumUp ; SumUp redirige ensuite vers redirect_url
 *   4. Notre page /sumup/return appelle GET /v0.1/checkouts?checkout_reference=...
 *      pour vérifier le statut final et marquer la commande paid/failed.
 *
 * Doc : https://developer.sumup.com/online-payments/checkouts/hosted-checkout/
 */

const API_BASE = "https://api.sumup.com";

function authHeader(): Record<string, string> {
  const apiKey = process.env.SUMUP_API_KEY;
  if (!apiKey) {
    throw new Error(
      "SUMUP_API_KEY manquant dans .env.local — récupère-le sur https://me.sumup.com → Settings → For Developers → Toolkit → API Keys",
    );
  }
  return { Authorization: `Bearer ${apiKey}` };
}

function merchantCode(): string {
  const code = process.env.SUMUP_MERCHANT_CODE;
  if (!code) {
    throw new Error(
      "SUMUP_MERCHANT_CODE manquant dans .env.local — visible via GET https://api.sumup.com/v0.1/me",
    );
  }
  return code;
}

export type SumUpCheckoutStatus = "PENDING" | "PAID" | "FAILED" | "EXPIRED" | (string & {});

export interface SumUpTransaction {
  id: string;
  transaction_code: string;
  status: string;
  amount?: number;
  currency?: string;
  payment_type?: string;
  installments_count?: number;
}

export interface SumUpCheckout {
  id: string;
  checkout_reference: string;
  amount: number;
  currency: string;
  status: SumUpCheckoutStatus;
  hosted_checkout_url?: string;
  redirect_url?: string;
  transactions: SumUpTransaction[];
  date?: string;
}

export interface CreateHostedCheckoutInput {
  /** Notre identifiant unique (= code commande). 1-90 caractères. */
  checkoutReference: string;
  /** Montant TTC en euros, jusqu'à 2 décimales. */
  amountTTC: number;
  /** Libellé visible côté client sur la page SumUp. */
  description: string;
  /** URL absolue où SumUp renvoie le client après paiement (succès ou échec). */
  redirectUrl: string;
}

export interface HostedCheckoutResult {
  id: string;
  hostedCheckoutUrl: string;
}

export async function createHostedCheckout(
  input: CreateHostedCheckoutInput,
): Promise<HostedCheckoutResult> {
  const res = await fetch(`${API_BASE}/v0.1/checkouts`, {
    method: "POST",
    headers: { ...authHeader(), "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify({
      checkout_reference: input.checkoutReference,
      amount: Number(input.amountTTC.toFixed(2)),
      currency: "EUR",
      merchant_code: merchantCode(),
      description: input.description,
      redirect_url: input.redirectUrl,
      hosted_checkout: { enabled: true },
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`SumUp createHostedCheckout failed (${res.status}): ${body}`);
  }

  const json = (await res.json()) as SumUpCheckout;
  if (!json.hosted_checkout_url) {
    throw new Error(
      "SumUp a accepté le checkout mais n'a pas renvoyé hosted_checkout_url — vérifie que hosted_checkout.enabled est bien activé sur ton compte.",
    );
  }
  return { id: json.id, hostedCheckoutUrl: json.hosted_checkout_url };
}

/**
 * Récupère un checkout par notre référence (= code commande).
 * Renvoie le plus récent si plusieurs checkouts partagent la même référence
 * (peut arriver si un client a abandonné puis recommencé).
 */
export async function getCheckoutByReference(
  checkoutReference: string,
): Promise<SumUpCheckout | null> {
  const url = `${API_BASE}/v0.1/checkouts?checkout_reference=${encodeURIComponent(checkoutReference)}`;
  const res = await fetch(url, { headers: authHeader(), cache: "no-store" });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`SumUp getCheckoutByReference failed (${res.status}): ${body}`);
  }

  const list = (await res.json()) as SumUpCheckout[];
  if (!Array.isArray(list) || list.length === 0) return null;
  // Plus récent en premier
  return list
    .slice()
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))[0];
}
