"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { parseSumUpCallback } from "@/lib/sumup";
import { createClient } from "@/lib/supabase/client";
import { Check, X, Loader2 } from "lucide-react";

export default function SumUpCallbackPage() {
  return (
    <Suspense fallback={<SumUpCallbackShell state="processing" orderCode={null} />}>
      <SumUpCallbackContent />
    </Suspense>
  );
}

function SumUpCallbackContent() {
  const params = useSearchParams();
  const [state, setState] = useState<"processing" | "success" | "failed">("processing");
  const [orderCode, setOrderCode] = useState<string | null>(null);

  useEffect(() => {
    const result = parseSumUpCallback(params);
    setOrderCode(result.foreignTxId);

    const updateOrder = async () => {
      const supabase = createClient();

      if (!result.foreignTxId) {
        setState("failed");
        return;
      }

      const newStatus =
        result.status === "success" ? "paid" :
        result.status === "duplicate" ? "paid" :
        result.status === "cancelled" ? "cancelled" : "failed";

      const updates: Record<string, unknown> = {
        status: newStatus,
        sumup_tx_code: result.txCode,
      };
      if (newStatus === "paid") updates.paid_at = new Date().toISOString();

      const { data: order, error } = await supabase
        .from("orders")
        .update(updates)
        .eq("sumup_foreign_tx_id", result.foreignTxId)
        .select("id")
        .single();

      if (error || !order) {
        console.error("[sumup-callback]", error);
        setState("failed");
        return;
      }

      setState(newStatus === "paid" ? "success" : "failed");

      setTimeout(() => {
        if (newStatus === "paid") {
          window.location.replace(`/orders/${order.id}?paid=1`);
        } else {
          window.location.replace(`/scan?error=${result.status}`);
        }
      }, 2500);
    };

    updateOrder();
  }, [params]);

  return <SumUpCallbackShell state={state} orderCode={orderCode} />;
}

function SumUpCallbackShell({ state, orderCode }: { state: "processing" | "success" | "failed"; orderCode: string | null }) {
  return (
    <div className="min-h-screen flex items-center justify-center px-6" style={{ background: "#FAF6EE" }}>
      <div className="max-w-sm w-full text-center">
        {state === "processing" && (
          <>
            <div className="w-20 h-20 mx-auto mb-6 rounded-2xl flex items-center justify-center" style={{ background: "#1C1612" }}>
              <Loader2 className="w-10 h-10 animate-spin" style={{ color: "#F5EFE3" }} />
            </div>
            <h1 className="text-xl font-medium mb-2" style={{ fontFamily: "Fraunces, serif" }}>Traitement…</h1>
            <p className="text-sm" style={{ color: "#8B7E6E" }}>Validation du paiement SumUp</p>
          </>
        )}
        {state === "success" && (
          <>
            <div className="w-20 h-20 mx-auto mb-6 rounded-2xl flex items-center justify-center" style={{ background: "#556B2F" }}>
              <Check className="w-10 h-10" style={{ color: "#F5EFE3" }} strokeWidth={3} />
            </div>
            <h1 className="text-2xl font-medium mb-2" style={{ fontFamily: "Fraunces, serif" }}>Paiement validé</h1>
            <p className="text-sm" style={{ color: "#8B7E6E" }}>Commande {orderCode} encaissée</p>
          </>
        )}
        {state === "failed" && (
          <>
            <div className="w-20 h-20 mx-auto mb-6 rounded-2xl flex items-center justify-center" style={{ background: "#962B30" }}>
              <X className="w-10 h-10" style={{ color: "#F5EFE3" }} strokeWidth={3} />
            </div>
            <h1 className="text-2xl font-medium mb-2" style={{ fontFamily: "Fraunces, serif" }}>Paiement non abouti</h1>
            <p className="text-sm" style={{ color: "#8B7E6E" }}>Tu peux réessayer ou choisir un autre mode de paiement.</p>
          </>
        )}
      </div>
    </div>
  );
}
