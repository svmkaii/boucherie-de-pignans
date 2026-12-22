"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { computeCartTotals } from "@/lib/vat";
import { createHostedCheckout } from "@/lib/sumup-api";
import { buildSumUpDeepLink } from "@/lib/sumup";
import type { CartLine, Product } from "@/lib/types";

const checkoutSchema = z.object({
  lines: z.array(z.object({
    productId: z.string().uuid(),
    qty: z.number().positive(),
  })).min(1),
  paymentMethod: z.enum(["sumup", "cash"]),
});

/**
 * Crée la commande en `awaiting_payment` puis renvoie son code +
 * le deep link SumUp à ouvrir côté client.
 */
export async function initiateCheckout(input: z.infer<typeof checkoutSchema>) {
  const parsed = checkoutSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Panier invalide" };
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Non authentifié" };

  // Recharger les produits côté serveur pour figer prix + TVA depuis la source de vérité
  const productIds = parsed.data.lines.map(l => l.productId);
  const { data: products, error: prodErr } = await supabase
    .from("products")
    .select("*")
    .in("id", productIds);
  if (prodErr || !products) return { error: prodErr?.message || "Produits introuvables" };

  const linesWithProducts: CartLine[] = parsed.data.lines.map(l => {
    const p = products.find(p => p.id === l.productId);
    if (!p) throw new Error(`Produit ${l.productId} introuvable`);
    return { product: p, qty: l.qty };
  });

  // Vérification stock avant création de la commande (race conditions
  // résiduelles re-clampées par le trigger decrement_stock_on_paid)
  const insufficient = linesWithProducts.filter(
    l => Number(l.product.stock) < l.qty,
  );
  if (insufficient.length > 0) {
    const detail = insufficient
      .map(l => `${l.product.name} (reste ${l.product.stock} ${l.product.unit})`)
      .join(", ");
    return { error: `Stock insuffisant : ${detail}` };
  }

  const totals = computeCartTotals(linesWithProducts);

  // Étape 1 : créer la commande en awaiting_payment (jamais directement
  // en paid, sinon le trigger chain_order tenterait de signer avant que
  // les order_items soient insérés → canonical incomplet).
  const { data: order, error: orderErr } = await supabase
    .from("orders")
    .insert({
      status: "awaiting_payment",
      total_ht: totals.totalHT,
      total_ttc: totals.totalTTC,
      total_vat: totals.totalVAT,
      vat_breakdown: Object.fromEntries(
        Object.entries(totals.breakdown).map(([k, v]) => [k, v.vat])
      ),
      payment_method: parsed.data.paymentMethod,
      cashier_id: user.id,
    })
    .select("id, code")
    .single();

  if (orderErr || !order) return { error: orderErr?.message || "Erreur création commande" };

  // Lien SumUp via foreign-tx-id = code commande
  await supabase
    .from("orders")
    .update({ sumup_foreign_tx_id: order.code })
    .eq("id", order.id);

  // Étape 2 : insérer les lignes
  const items = linesWithProducts.map(l => ({
    order_id: order.id,
    product_id: l.product.id,
    product_name_snapshot: l.product.name,
    product_barcode_snapshot: l.product.barcode,
    qty: l.qty,
    unit: l.product.unit,
    unit_price_ttc: l.product.price_ttc,
    vat_rate: l.product.vat_rate,
    line_total_ttc: Math.round(l.product.price_ttc * l.qty * 100) / 100,
    line_total_ht: Math.round((l.product.price_ttc * l.qty) / (1 + l.product.vat_rate / 100) * 100) / 100,
    line_vat_amount: Math.round((l.product.price_ttc * l.qty - (l.product.price_ttc * l.qty) / (1 + l.product.vat_rate / 100)) * 100) / 100,
  }));

  const { error: itemsErr } = await supabase.from("order_items").insert(items);
  if (itemsErr) {
    // Rollback manuel — la commande est encore awaiting_payment donc supprimable
    await supabase.from("orders").delete().eq("id", order.id);
    return { error: itemsErr.message };
  }

  // Étape 3 : pour le cash, on déclenche immédiatement la signature
  // (passage en paid → trigger chain_order → row_hash + sequence_no).
  // Pour SumUp, le passage en paid se fait dans le callback.
  if (parsed.data.paymentMethod === "cash") {
    const { error: payErr } = await supabase
      .from("orders")
      .update({ status: "paid", paid_at: new Date().toISOString() })
      .eq("id", order.id);
    if (payErr) {
      // Rollback : supprimer items + order (encore non signé)
      await supabase.from("order_items").delete().eq("order_id", order.id);
      await supabase.from("orders").delete().eq("id", order.id);
      return { error: payErr.message };
    }
  }

  return { orderId: order.id, orderCode: order.code, totalTTC: totals.totalTTC };
}

/**
 * Récupère les articles d'un ticket précédent à partir de son code.
 * Utilisé quand on scanne le QR code imprimé sur un ticket existant
 * pour réimporter rapidement tous ses articles dans le panier.
 *
 * Renvoie les produits (catalogue actuel) + leur quantité dans le ticket.
 * Les produits supprimés du catalogue depuis sont signalés via `missing[]`.
 */
export async function recoverTicket(rawCode: string): Promise<
  | { error: string }
  | {
      ticketCode: string;
      lines: { product: Product; qty: number }[];
      missing: { name: string; qty: number }[];
    }
> {
  // Le QR encode "TKT:<code>". On accepte aussi le code brut au cas où.
  const code = rawCode.startsWith("TKT:") ? rawCode.slice(4) : rawCode;
  if (!code || code.length < 3) return { error: "Code ticket invalide" };

  const supabase = await createClient();

  const { data: order, error: orderErr } = await supabase
    .from("orders")
    .select("id, code, order_items(product_id, product_name_snapshot, qty)")
    .eq("code", code)
    .single();

  if (orderErr || !order) return { error: "Ticket introuvable" };

  type Item = { product_id: string | null; product_name_snapshot: string; qty: number | string };
  const items = (order.order_items as Item[]) || [];
  if (items.length === 0) return { error: "Ticket vide" };

  const productIds = items.map(i => i.product_id).filter((x): x is string => !!x);
  const { data: products } = productIds.length
    ? await supabase.from("products").select("*").in("id", productIds)
    : { data: [] as Product[] };

  const productMap = new Map<string, Product>();
  for (const p of (products as Product[]) || []) productMap.set(p.id, p);

  const lines: { product: Product; qty: number }[] = [];
  const missing: { name: string; qty: number }[] = [];

  for (const item of items) {
    const product = item.product_id ? productMap.get(item.product_id) : null;
    if (product && product.is_active) {
      lines.push({ product, qty: Number(item.qty) });
    } else {
      missing.push({ name: item.product_name_snapshot, qty: Number(item.qty) });
    }
  }

  return { ticketCode: order.code, lines, missing };
}

/**
 * Variante "carte" : crée la commande en awaiting_payment puis ouvre un
 * Hosted Checkout SumUp. Renvoie l'URL hostée à laquelle rediriger le
 * navigateur du client. Si l'appel SumUp échoue, on bascule la commande
 * en `failed` pour qu'elle ne reste pas indéfiniment en attente.
 */
const cardCheckoutSchema = z.object({
  lines: z.array(z.object({
    productId: z.string().uuid(),
    qty: z.number().positive(),
  })).min(1),
});

type CardCheckoutResult =
  | { error: string }
  | { orderId: string; orderCode: string; hostedCheckoutUrl: string };

export async function initiateCardCheckout(
  input: z.infer<typeof cardCheckoutSchema>,
): Promise<CardCheckoutResult> {
  const parsed = cardCheckoutSchema.safeParse(input);
  if (!parsed.success) return { error: "Panier invalide" };

  const baseResult = await initiateCheckout({
    lines: parsed.data.lines,
    paymentMethod: "sumup",
  });
  if ("error" in baseResult) return { error: baseResult.error ?? "Erreur création commande" };

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  try {
    const checkout = await createHostedCheckout({
      checkoutReference: baseResult.orderCode,
      amountTTC: baseResult.totalTTC,
      description: `Boucherie · ${baseResult.orderCode}`,
      redirectUrl: `${appUrl}/sumup/return?orderId=${baseResult.orderId}`,
    });
    return {
      orderId: baseResult.orderId,
      orderCode: baseResult.orderCode,
      hostedCheckoutUrl: checkout.hostedCheckoutUrl,
    };
  } catch (err) {
    // Marquer la commande failed pour qu'elle ne dangle pas en awaiting_payment
    const supabase = await createClient();
    await supabase.from("orders").update({ status: "failed" }).eq("id", baseResult.orderId);
    return { error: err instanceof Error ? err.message : "Erreur création paiement SumUp" };
  }
}

/**
 * Variante "Tap to Pay" (iPhone/Android) : crée la commande puis renvoie
 * le deep link `sumupmerchant://...` à ouvrir côté client. Safari (ou
 * Chrome Android) propose alors d'ouvrir l'app SumUp, qui présente les
 * modes disponibles (Tap to Pay, lecteur Air, etc.). L'app renvoie ensuite
 * vers `/sumup/callback` via le paramètre `callback` qu'on lui passe.
 *
 * Pré-requis :
 *  - SUMUP_AFFILIATE_KEY dans .env.local (différent de SUMUP_API_KEY)
 *  - L'app SumUp installée sur le téléphone
 *  - NEXT_PUBLIC_APP_URL doit être joignable depuis le téléphone (= IP LAN
 *    ou domaine public, pas `localhost`)
 */
export async function initiateTapToPay(
  input: z.infer<typeof cardCheckoutSchema>,
): Promise<{ error: string } | { orderId: string; orderCode: string; deepLink: string }> {
  const parsed = cardCheckoutSchema.safeParse(input);
  if (!parsed.success) return { error: "Panier invalide" };

  const affiliateKey = process.env.SUMUP_AFFILIATE_KEY;
  if (!affiliateKey) {
    return {
      error:
        "SUMUP_AFFILIATE_KEY manquant dans .env.local — récupère-le sur me.sumup.com → Settings → For Developers → Affiliate Keys.",
    };
  }

  const baseResult = await initiateCheckout({
    lines: parsed.data.lines,
    paymentMethod: "sumup",
  });
  if ("error" in baseResult) return { error: baseResult.error ?? "Erreur création commande" };

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const deepLink = buildSumUpDeepLink({
    amount: baseResult.totalTTC,
    orderCode: baseResult.orderCode,
    affiliateKey,
    callbackUrl: `${appUrl}/sumup/callback`,
    title: `Boucherie · ${baseResult.orderCode}`,
  });

  return {
    orderId: baseResult.orderId,
    orderCode: baseResult.orderCode,
    deepLink,
  };
}

/**
 * Met un panier de côté en créant une commande `awaiting_payment` sans
 * déclencher de paiement (ni SumUp, ni cash). Le ticket apparaît dans la
 * section "En attente de paiement" de /scan, où il pourra être repris
 * plus tard depuis n'importe quel poste / caissier.
 *
 * - payment_method reste null (le mode sera choisi à la reprise).
 * - Le stock est figé à la reprise/paiement, pas à la mise en attente
 *   (cf. trigger decrement_stock_on_paid). On valide juste qu'il y en a
 *   assez aujourd'hui pour ne pas créer un panier irrécupérable.
 * - Aucune signature NF525 ici : seuls les `paid` chaînent (sequence_no).
 */
const parkOrderSchema = z.object({
  lines: z.array(z.object({
    productId: z.string().uuid(),
    qty: z.number().positive(),
  })).min(1),
  notes: z.string().trim().max(500).optional(),
});

export async function parkOrder(
  input: z.infer<typeof parkOrderSchema>,
): Promise<{ error: string } | { success: true; orderId: string; orderCode: string }> {
  const parsed = parkOrderSchema.safeParse(input);
  if (!parsed.success) return { error: "Panier invalide" };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Non authentifié" };

  // Recharger les produits côté serveur pour figer prix + TVA
  const productIds = parsed.data.lines.map(l => l.productId);
  const { data: products, error: prodErr } = await supabase
    .from("products")
    .select("*")
    .in("id", productIds);
  if (prodErr || !products) return { error: prodErr?.message || "Produits introuvables" };

  const linesWithProducts: CartLine[] = parsed.data.lines.map(l => {
    const p = products.find(p => p.id === l.productId);
    if (!p) throw new Error(`Produit ${l.productId} introuvable`);
    return { product: p, qty: l.qty };
  });

  // Vérification stock — on ne décrément pas mais on alerte si déjà rouge
  const insufficient = linesWithProducts.filter(
    l => Number(l.product.stock) < l.qty,
  );
  if (insufficient.length > 0) {
    const detail = insufficient
      .map(l => `${l.product.name} (reste ${l.product.stock} ${l.product.unit})`)
      .join(", ");
    return { error: `Stock insuffisant : ${detail}` };
  }

  const totals = computeCartTotals(linesWithProducts);

  const { data: order, error: orderErr } = await supabase
    .from("orders")
    .insert({
      status: "awaiting_payment",
      total_ht: totals.totalHT,
      total_ttc: totals.totalTTC,
      total_vat: totals.totalVAT,
      vat_breakdown: Object.fromEntries(
        Object.entries(totals.breakdown).map(([k, v]) => [k, v.vat])
      ),
      payment_method: null,
      cashier_id: user.id,
      notes: parsed.data.notes ?? null,
    })
    .select("id, code")
    .single();

  if (orderErr || !order) return { error: orderErr?.message || "Erreur création commande" };

  const items = linesWithProducts.map(l => ({
    order_id: order.id,
    product_id: l.product.id,
    product_name_snapshot: l.product.name,
    product_barcode_snapshot: l.product.barcode,
    qty: l.qty,
    unit: l.product.unit,
    unit_price_ttc: l.product.price_ttc,
    vat_rate: l.product.vat_rate,
    line_total_ttc: Math.round(l.product.price_ttc * l.qty * 100) / 100,
    line_total_ht: Math.round((l.product.price_ttc * l.qty) / (1 + l.product.vat_rate / 100) * 100) / 100,
    line_vat_amount: Math.round((l.product.price_ttc * l.qty - (l.product.price_ttc * l.qty) / (1 + l.product.vat_rate / 100)) * 100) / 100,
  }));

  const { error: itemsErr } = await supabase.from("order_items").insert(items);
  if (itemsErr) {
    // Rollback : la commande n'est pas encore signée, suppression OK
    await supabase.from("orders").delete().eq("id", order.id);
    return { error: itemsErr.message };
  }

  revalidatePath("/scan");
  revalidatePath("/orders");

  return { success: true as const, orderId: order.id, orderCode: order.code };
}

export async function cancelOrder(orderId: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Non authentifié" };

  const { error } = await supabase
    .from("orders")
    .update({
      status: "cancelled",
      cancelled_at: new Date().toISOString(),
      cancelled_by: user.id,
    })
    .eq("id", orderId)
    .in("status", ["draft", "awaiting_payment"]);
  if (error) return { error: error.message };
  return { success: true };
}

/**
 * Annule un ticket en attente de paiement depuis l'écran /scan.
 * - Ne fonctionne que pour les status `draft` ou `awaiting_payment`
 *   (les `paid` sont protégés par le trigger NF525 forbid_canonical_update).
 * - Renseigne cancelled_at / cancelled_by / cancellation_reason
 *   pour traçabilité (qui, quand, pourquoi) directement sur la ligne.
 * - Le trigger SQL `orders_audit` log automatiquement la transition
 *   de status dans tech_events (chaîne JET signée).
 * - Revalide /scan pour faire disparaître le ticket de la liste.
 */
const cancelPendingSchema = z.object({
  orderId: z.string().uuid(),
  reason: z.string().trim().max(500).optional(),
});

export async function cancelPendingOrder(
  input: z.infer<typeof cancelPendingSchema>,
): Promise<{ error: string } | { success: true; orderCode: string }> {
  const parsed = cancelPendingSchema.safeParse(input);
  if (!parsed.success) return { error: "Paramètres invalides" };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Non authentifié" };

  // On lit d'abord pour récupérer le code et valider l'état (RLS gère le tenant).
  const { data: order, error: readErr } = await supabase
    .from("orders")
    .select("id, code, status")
    .eq("id", parsed.data.orderId)
    .single();
  if (readErr || !order) return { error: "Ticket introuvable" };

  if (order.status !== "awaiting_payment" && order.status !== "draft") {
    return { error: `Ticket déjà ${order.status}, annulation impossible` };
  }

  const { error: updErr } = await supabase
    .from("orders")
    .update({
      status: "cancelled",
      cancelled_at: new Date().toISOString(),
      cancelled_by: user.id,
      cancellation_reason: parsed.data.reason ?? null,
    })
    .eq("id", order.id)
    .in("status", ["draft", "awaiting_payment"]);

  if (updErr) return { error: updErr.message };

  revalidatePath("/scan");
  revalidatePath(`/orders/${order.id}`);
  revalidatePath("/orders");

  return { success: true, orderCode: order.code };
}
