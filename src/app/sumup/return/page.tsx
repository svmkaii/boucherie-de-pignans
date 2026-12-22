import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCheckoutByReference } from "@/lib/sumup-api";
import { X, Loader2 } from "lucide-react";

/**
 * Page de retour après un Hosted Checkout SumUp.
 *
 * SumUp redirige le client ici via le `redirect_url` qu'on a passé au
 * moment de la création du checkout (cf. `initiateCardCheckout`). On
 * reçoit `?orderId=...` et on consulte SumUp pour connaître le statut
 * réel du paiement (le client peut avoir cliqué "retour" sans payer,
 * ou le paiement peut être encore en cours de validation 3DS).
 *
 * Les transitions vers `paid` côté DB déclenchent le trigger NF525
 * (chain_order) qui signe la commande et calcule le row_hash.
 */
export const dynamic = "force-dynamic";

export default async function SumUpReturnPage({
  searchParams,
}: {
  searchParams: Promise<{ orderId?: string }>;
}) {
  const { orderId } = await searchParams;
  if (!orderId) redirect("/scan?error=missing_order");

  const supabase = await createClient();

  const { data: order } = await supabase
    .from("orders")
    .select("id, code, status")
    .eq("id", orderId)
    .single();

  if (!order) redirect("/scan?error=order_not_found");

  // Si la commande a déjà été clôturée (par un retour précédent ou un
  // webhook), on saute direct à la destination finale.
  if (order.status === "paid") redirect(`/orders/${order.id}?paid=1`);
  if (order.status === "cancelled") redirect("/scan?error=cancelled");
  if (order.status === "failed") redirect("/scan?error=failed");

  // Statut SumUp = source de vérité
  let checkout;
  try {
    checkout = await getCheckoutByReference(order.code);
  } catch (err) {
    console.error("[sumup/return] lookup failed", err);
    return <ReturnShell state="error" message="Impossible de joindre SumUp pour vérifier le paiement. Réessaie dans un instant." />;
  }

  if (!checkout) {
    return <ReturnShell state="error" message="Aucun checkout SumUp trouvé pour cette commande." />;
  }

  if (checkout.status === "PAID") {
    const txCode = checkout.transactions?.[0]?.transaction_code ?? null;
    const { error: updErr } = await supabase
      .from("orders")
      .update({
        status: "paid",
        paid_at: new Date().toISOString(),
        sumup_tx_code: txCode,
      })
      .eq("id", order.id)
      .eq("status", "awaiting_payment"); // garde-fou anti-double-update
    if (updErr) {
      console.error("[sumup/return] order update failed", updErr);
      return <ReturnShell state="error" message={`Paiement OK chez SumUp mais la commande n'a pas pu être marquée payée : ${updErr.message}`} />;
    }
    redirect(`/orders/${order.id}?paid=1`);
  }

  if (checkout.status === "FAILED" || checkout.status === "EXPIRED") {
    await supabase
      .from("orders")
      .update({ status: "failed" })
      .eq("id", order.id)
      .eq("status", "awaiting_payment");
    redirect(`/scan?error=sumup_${checkout.status.toLowerCase()}`);
  }

  // status === "PENDING" : on rafraîchit la page toutes les 2 s.
  // Cas typique : 3DS asynchrone, ou client revenu trop vite.
  return <ReturnShell state="pending" message="Validation du paiement en cours… (rafraîchissement automatique)" autoRefresh />;
}

function ReturnShell({
  state,
  message,
  autoRefresh = false,
}: {
  state: "pending" | "error";
  message: string;
  autoRefresh?: boolean;
}) {
  return (
    <div className="min-h-screen flex items-center justify-center px-6" style={{ background: "#FAF6EE" }}>
      {autoRefresh && <meta httpEquiv="refresh" content="2" />}
      <div className="max-w-sm w-full text-center">
        {state === "pending" ? (
          <>
            <div
              className="w-20 h-20 mx-auto mb-6 rounded-2xl flex items-center justify-center"
              style={{ background: "#1C1612" }}
            >
              <Loader2 className="w-10 h-10 animate-spin" style={{ color: "#F5EFE3" }} />
            </div>
            <h1 className="text-2xl font-medium mb-2" style={{ fontFamily: "Fraunces, serif" }}>
              Paiement en cours
            </h1>
            <p className="text-sm" style={{ color: "#8B7E6E" }}>{message}</p>
          </>
        ) : (
          <>
            <div
              className="w-20 h-20 mx-auto mb-6 rounded-2xl flex items-center justify-center"
              style={{ background: "#962B30" }}
            >
              <X className="w-10 h-10" style={{ color: "#F5EFE3" }} strokeWidth={3} />
            </div>
            <h1 className="text-2xl font-medium mb-2" style={{ fontFamily: "Fraunces, serif" }}>
              Vérification impossible
            </h1>
            <p className="text-sm mb-6" style={{ color: "#8B7E6E" }}>{message}</p>
            <a
              href="/scan"
              className="inline-block px-5 py-2.5 rounded-xl text-sm font-medium"
              style={{ background: "#1C1612", color: "#F5EFE3" }}
            >
              Retour à la caisse
            </a>
          </>
        )}
      </div>
    </div>
  );
}