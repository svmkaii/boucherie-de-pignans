/**
 * SumUp Air — Intégration via deep link mobile.
 *
 * Flow général :
 * 1. L'utilisateur tape "Encaisser" → on crée la commande en `awaiting_payment`
 * 2. On construit un deep link `sumupmerchant://pay/1.0?...`
 * 3. Le téléphone ouvre l'app SumUp (qui doit être installée)
 * 4. L'app SumUp dialogue avec le lecteur Air en Bluetooth, encaisse le client
 * 5. SumUp redirige vers `callback` avec les paramètres de résultat
 * 6. Notre route /sumup/callback (côté client) ou /api/sumup/callback (webhook) met à jour la commande
 *
 * Doc officielle : https://developer.sumup.com/docs/online-payments/the-payment-api/
 *                  https://developer.sumup.com/docs/sumup-app-deeplinks/
 */

interface BuildPaymentLinkParams {
  amount: number;          // montant en EUR (ex. 39.48)
  orderCode: string;       // ex. "CMD-2026-0143"
  affiliateKey: string;    // depuis dashboard SumUp
  callbackUrl: string;     // URL de retour vers notre app
  title?: string;          // libellé visible dans l'app SumUp
  receiptEmail?: string;
  receiptSms?: string;
}

export function buildSumUpDeepLink({
  amount,
  orderCode,
  affiliateKey,
  callbackUrl,
  title,
  receiptEmail,
  receiptSms,
}: BuildPaymentLinkParams): string {
  const params = new URLSearchParams({
    "affiliate-key": affiliateKey,
    "app-id": "fr.noqta.pos",
    total: amount.toFixed(2),
    currency: "EUR",
    title: title || `Boucherie · ${orderCode}`,
    "foreign-tx-id": orderCode,
    callback: callbackUrl,
    "skip-screen-success": "false", // on garde l'écran succès SumUp pour l'employé
  });
  if (receiptEmail) params.append("receipt-email", receiptEmail);
  if (receiptSms) params.append("receipt-sms", receiptSms);

  return `sumupmerchant://pay/1.0?${params.toString()}`;
}

/**
 * Parse les paramètres renvoyés par SumUp dans l'URL de callback.
 * Le format réel est documenté ici :
 * https://developer.sumup.com/docs/sumup-app-deeplinks/#callback-parameters
 */
export interface SumUpCallbackResult {
  status: "success" | "failed" | "cancelled" | "duplicate";
  txCode: string | null;          // smp-tx-code — identifiant SumUp
  foreignTxId: string | null;     // notre orderCode
  amount: number | null;
  currency: string | null;
  receiptSent: boolean;
  errorMessage?: string;
}

export function parseSumUpCallback(searchParams: URLSearchParams): SumUpCallbackResult {
  const rawStatus = (searchParams.get("smp-status") || "").toLowerCase();
  const status: SumUpCallbackResult["status"] =
    rawStatus === "success" ? "success" :
    rawStatus === "duplicate" ? "duplicate" :
    rawStatus === "cancelled" ? "cancelled" : "failed";

  const amountStr = searchParams.get("smp-amount");

  return {
    status,
    txCode: searchParams.get("smp-tx-code"),
    foreignTxId: searchParams.get("foreign-tx-id"),
    amount: amountStr ? parseFloat(amountStr) : null,
    currency: searchParams.get("smp-currency"),
    receiptSent: searchParams.get("smp-receipt-sent") === "true",
    errorMessage: searchParams.get("smp-failure-cause") || undefined,
  };
}

/**
 * Détecte si on est sur un environnement où le deep link va fonctionner.
 * SumUp Air ne fonctionne pas sur desktop — il faut un téléphone.
 */
export function isSumUpCapable(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent.toLowerCase();
  return /android|iphone|ipad|ipod/.test(ua);
}
