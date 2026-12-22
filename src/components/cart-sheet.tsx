"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useCart } from "@/lib/stores/cart-store";
import { initiateCheckout, initiateCardCheckout, initiateTapToPay, parkOrder } from "@/app/(app)/scan/actions";
import { isSumUpCapable } from "@/lib/sumup";
import { formatEUR } from "@/lib/vat";
import {
  X,
  Plus,
  Minus,
  CreditCard,
  Loader2,
  Check,
  AlertCircle,
  Banknote,
  Trash2,
  ArrowLeft,
  ShoppingBag,
  Receipt,
  ChevronRight,
  Sparkles,
  Hourglass,
  PauseCircle,
} from "lucide-react";
import type { CartLine, ProductUnit } from "@/lib/types";

function formatQty(qty: number, unit: ProductUnit): string {
  if (unit === "kg" || unit === "l") return parseFloat(qty.toFixed(3)).toString().replace(".", ",");
  return String(Math.round(qty));
}

function CartLineRow({ line, index }: { line: CartLine; index: number }) {
  const setQty = useCart((s) => s.setQty);
  const removeLine = useCart((s) => s.removeLine);
  const { product, qty } = line;
  const isFractional = product.unit === "kg" || product.unit === "l";
  const step = isFractional ? 0.1 : 1;
  const maxStock = Number(product.stock);
  const atMax = qty >= maxStock;
  const overStock = qty > maxStock;

  const [draft, setDraft] = useState(formatQty(qty, product.unit));
  const [armRemove, setArmRemove] = useState(false);

  useEffect(() => {
    setDraft(formatQty(qty, product.unit));
  }, [qty, product.unit]);

  useEffect(() => {
    if (!armRemove) return;
    const t = setTimeout(() => setArmRemove(false), 3000);
    return () => clearTimeout(t);
  }, [armRemove]);

  function commitDraft() {
    const parsed = parseFloat(draft.replace(",", "."));
    if (isNaN(parsed) || parsed < 0) {
      setDraft(formatQty(qty, product.unit));
      return;
    }
    const capped = Math.min(parsed, maxStock);
    setQty(product.id, capped);
    if (capped !== parsed) setDraft(formatQty(capped, product.unit));
  }

  const lineTotal = product.price_ttc * qty;

  return (
    <div
      className="group relative rounded-2xl p-3 flex items-center gap-3 animate-fade-up"
      style={{
        background: "white",
        boxShadow: "var(--shadow-soft)",
        animationDelay: `${Math.min(index * 30, 240)}ms`,
      }}
    >
      <div
        className="w-12 h-12 rounded-xl flex items-center justify-center text-2xl shrink-0"
        style={{
          background: "var(--gradient-paper)",
          boxShadow: "inset 0 0 0 0.5px var(--hairline)",
        }}
      >
        <span>{product.icon || "📦"}</span>
      </div>

      <div className="flex-1 min-w-0">
        <div className="font-display text-[15px] leading-tight truncate" style={{ fontWeight: 500, letterSpacing: "-0.01em" }}>
          {product.name}
        </div>
        <div className="text-[11px] mt-0.5 flex items-center gap-1.5 tabular flex-wrap" style={{ color: "var(--color-stone-warm)" }}>
          <span>
            {formatEUR(product.price_ttc)}/{product.unit}
          </span>
          <span className="opacity-30">·</span>
          <span className="font-semibold tabular" style={{ color: "var(--color-ink)" }}>
            {formatEUR(lineTotal)}
          </span>
          {overStock ? (
            <span
              className="font-bold uppercase px-1.5 py-0.5 rounded-md flex items-center gap-1 tabular"
              style={{
                background: "rgba(150,43,48,0.10)",
                color: "var(--color-oxblood)",
                letterSpacing: "0.06em",
                fontSize: "9.5px",
              }}
            >
              Stock dépassé · max {maxStock}
            </span>
          ) : atMax ? (
            <span
              className="font-bold uppercase px-1.5 py-0.5 rounded-md tabular"
              style={{
                background: "rgba(184,115,51,0.12)",
                color: "var(--color-copper)",
                letterSpacing: "0.06em",
                fontSize: "9.5px",
              }}
            >
              Stock max atteint
            </span>
          ) : null}
        </div>
      </div>

      <div
        className="flex items-center gap-0.5 p-1 rounded-xl shrink-0"
        style={{ background: "var(--color-bone-2)" }}
      >
        <button
          type="button"
          onClick={() => setQty(product.id, Math.max(0, qty - step))}
          className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-white transition-colors active:scale-90"
          aria-label="Diminuer"
        >
          <Minus className="w-3 h-3" strokeWidth={2.5} />
        </button>
        <input
          type="text"
          inputMode="decimal"
          value={draft}
          onChange={(e) => setDraft(e.target.value.replace(/[^0-9.,]/g, ""))}
          onFocus={(e) => e.target.select()}
          onBlur={commitDraft}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            else if (e.key === "Escape") {
              setDraft(formatQty(qty, product.unit));
              (e.target as HTMLInputElement).blur();
            }
          }}
          className="w-10 text-center text-sm font-semibold bg-transparent outline-none focus:bg-white rounded-md tabular"
        />
        <button
          type="button"
          onClick={() => setQty(product.id, Math.min(maxStock, qty + step))}
          disabled={atMax}
          className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-white transition-colors active:scale-90 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
          aria-label="Augmenter"
          title={atMax ? `Stock max atteint (${maxStock} ${product.unit})` : "Augmenter"}
        >
          <Plus className="w-3 h-3" strokeWidth={2.5} />
        </button>
      </div>

      <button
        type="button"
        onClick={() => (armRemove ? removeLine(product.id) : setArmRemove(true))}
        className="w-8 h-8 rounded-lg flex items-center justify-center transition-all shrink-0 active:scale-90"
        style={
          armRemove
            ? {
                background: "var(--color-oxblood)",
                color: "var(--color-bone-2)",
                boxShadow: "0 6px 16px -4px rgba(150,43,48,0.45)",
              }
            : { background: "transparent", color: "var(--color-stone-muted)" }
        }
        title={armRemove ? "Tape encore pour confirmer" : "Retirer du panier"}
        aria-label={armRemove ? "Confirmer la suppression" : "Retirer du panier"}
      >
        {armRemove ? <Check className="w-3.5 h-3.5" strokeWidth={3} /> : <Trash2 className="w-3.5 h-3.5" />}
      </button>
    </div>
  );
}

/**
 * Cœur du panier : ligne + totaux + écrans de paiement.
 * Réutilisé en bottom-sheet (mobile) ET en panneau latéral (desktop).
 */
export function CartPanel({ onClose, variant = "sheet" }: { onClose?: () => void; variant?: "sheet" | "inline" }) {
  const router = useRouter();
  const cart = useCart();
  const totals = cart.totals();
  const [paymentState, setPaymentState] = useState<
    "idle" | "cash-input" | "processing" | "redirecting" | "success" | "failed" | "parking" | "parked"
  >("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cashGiven, setCashGiven] = useState<string>("");
  const [changeDue, setChangeDue] = useState<number>(0);
  const [parkedCode, setParkedCode] = useState<string | null>(null);

  const cashGivenNum = parseFloat(cashGiven.replace(",", ".")) || 0;
  const liveChange = Math.max(0, cashGivenNum - totals.totalTTC);
  const cashValid = cashGivenNum >= totals.totalTTC && cashGivenNum > 0;

  const cashSuggestions = useMemo(() => {
    const total = totals.totalTTC;
    if (total <= 0) return [] as number[];
    const exact = Math.ceil(total * 100) / 100;
    const nextMultiple = (m: number) => Math.ceil(total / m) * m;
    const raw = [exact, nextMultiple(5), nextMultiple(10), nextMultiple(20), nextMultiple(50)];
    return Array.from(new Set(raw)).sort((a, b) => a - b).slice(0, 5);
  }, [totals.totalTTC]);

  const pay = async (method: "sumup" | "cash") => {
    if (cart.lines.length === 0) return;
    setPaymentState("processing");
    setErrorMsg(null);

    if (method === "cash") {
      const result = await initiateCheckout({
        lines: cart.lines.map((l) => ({ productId: l.product.id, qty: l.qty })),
        paymentMethod: "cash",
      });
      if ("error" in result) {
        setErrorMsg(result.error ?? "Une erreur est survenue pendant l'encaissement.");
        setPaymentState("failed");
        return;
      }
      setChangeDue(liveChange);
      cart.clear();
      setPaymentState("success");
      setTimeout(
        () => {
          window.location.href = `/orders/${result.orderId}?paid=1`;
        },
        liveChange > 0 ? 2500 : 1200,
      );
      return;
    }

    // method === "sumup" : deux flows selon le device.
    //  - Mobile (iPhone/Android) → deep link `sumupmerchant://...` qui
    //    ouvre l'app SumUp installée. Mode Tap to Pay possible (NFC).
    //  - Desktop → Hosted Checkout (page web SumUp).
    const lines = cart.lines.map((l) => ({ productId: l.product.id, qty: l.qty }));

    if (isSumUpCapable()) {
      const result = await initiateTapToPay({ lines });
      if ("error" in result) {
        setErrorMsg(result.error ?? "Impossible de créer le paiement SumUp.");
        setPaymentState("failed");
        return;
      }
      cart.clear();
      setPaymentState("redirecting");
      window.location.href = result.deepLink;
      return;
    }

    const result = await initiateCardCheckout({ lines });
    if ("error" in result) {
      setErrorMsg(result.error ?? "Impossible de créer le paiement SumUp.");
      setPaymentState("failed");
      return;
    }
    cart.clear();
    setPaymentState("redirecting");
    window.location.href = result.hostedCheckoutUrl;
  };

  /**
   * Mise en attente : crée la commande en awaiting_payment puis vide
   * le panier local. Pas de redirection — on reste sur /scan où la
   * carte du ticket vient d'apparaître dans la section déroulante.
   */
  const park = async () => {
    if (cart.lines.length === 0) return;
    setPaymentState("parking");
    setErrorMsg(null);

    const result = await parkOrder({
      lines: cart.lines.map((l) => ({ productId: l.product.id, qty: l.qty })),
    });
    if ("error" in result) {
      setErrorMsg(result.error ?? "Impossible de mettre le ticket en attente.");
      setPaymentState("failed");
      return;
    }
    cart.clear();
    setParkedCode(result.orderCode);
    setPaymentState("parked");
    // Refresh côté serveur pour que la section "En attente" de /scan se
    // mette à jour immédiatement avec le nouveau ticket.
    router.refresh();

    // Fermeture auto après quelques secondes (sheet mobile uniquement —
    // en panneau inline desktop on remet le panneau en idle pour la prochaine vente).
    window.setTimeout(() => {
      if (onClose) onClose();
      else {
        setPaymentState("idle");
        setParkedCode(null);
      }
    }, 1800);
  };

  const isInline = variant === "inline";
  const isEmpty = cart.lines.length === 0;

  return (
    <>
      {paymentState === "idle" && (
        <>
          <div className="px-6 pt-4 pb-3 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center"
                style={{
                  background: "var(--gradient-paper)",
                  boxShadow: "inset 0 0 0 0.5px var(--hairline)",
                }}
              >
                <Receipt className="w-4 h-4" style={{ color: "var(--color-ink)" }} strokeWidth={2} />
              </div>
              <div>
                <h2 className="font-display text-2xl leading-none" style={{ fontWeight: 400, letterSpacing: "-0.02em" }}>
                  Panier
                </h2>
                <p className="text-[11px] mt-1" style={{ color: "var(--color-stone-warm)" }}>
                  {isEmpty
                    ? "Aucun article"
                    : `${cart.lines.length} article${cart.lines.length > 1 ? "s" : ""} · ${formatEUR(totals.totalTTC)}`}
                </p>
              </div>
            </div>
            {!isInline && onClose && (
              <button
                onClick={onClose}
                className="w-9 h-9 rounded-xl flex items-center justify-center transition-colors hover:bg-black/5 active:scale-90"
                style={{ background: "rgba(28,22,18,0.05)" }}
                aria-label="Fermer le panier"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {isEmpty ? (
            <div className="flex-1 min-h-[220px] flex flex-col items-center justify-center text-center px-6 py-10">
              <div
                className="w-20 h-20 rounded-3xl flex items-center justify-center mb-5"
                style={{
                  background: "var(--gradient-paper)",
                  boxShadow: "var(--shadow-soft)",
                }}
              >
                <ShoppingBag className="w-9 h-9" style={{ color: "var(--color-stone-muted)" }} strokeWidth={1.5} />
              </div>
              <h3 className="font-display text-xl mb-1" style={{ fontWeight: 400, letterSpacing: "-0.01em" }}>
                Panier vide
              </h3>
              <p className="text-sm max-w-[240px]" style={{ color: "var(--color-stone-warm)" }}>
                Scannez un code-barres ou parcourez les catégories pour commencer.
              </p>
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-y-auto px-6 py-2 space-y-2 scroll-hide">
              {cart.lines.map((line, i) => (
                <CartLineRow key={line.product.id} line={line} index={i} />
              ))}
            </div>
          )}

          {!isEmpty && (
            <div className="px-6 pt-4 pb-2 shrink-0">
              <div
                className="rounded-2xl px-4 py-3.5 relative overflow-hidden"
                style={{
                  background: "var(--gradient-paper)",
                  boxShadow: "inset 0 0 0 0.5px var(--hairline)",
                }}
              >
                <div className="space-y-1 text-[13px]">
                  {Object.entries(totals.breakdown).map(([rate, b]) => (
                    <div key={rate} className="flex justify-between" style={{ color: "var(--color-stone-warm)" }}>
                      <span>Dont TVA {rate} %</span>
                      <span className="tabular">{formatEUR(b.vat)}</span>
                    </div>
                  ))}
                </div>
                <div
                  className="flex justify-between items-baseline pt-3 mt-2"
                  style={{ borderTop: "1px dashed var(--hairline-strong)" }}
                >
                  <span className="text-[13px] font-semibold uppercase tracking-[0.14em]" style={{ color: "var(--color-ink)" }}>
                    Total TTC
                  </span>
                  <span
                    className="font-display tabular"
                    style={{ fontWeight: 400, fontSize: "32px", letterSpacing: "-0.025em", lineHeight: 1 }}
                  >
                    {formatEUR(totals.totalTTC)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              className="mx-6 mt-2 mb-1 rounded-xl p-3 text-sm flex items-start gap-2 shrink-0 animate-fade-in"
              style={{
                background: "rgba(150,43,48,0.08)",
                color: "var(--color-oxblood-deep)",
                boxShadow: "inset 0 0 0 0.5px rgba(150,43,48,0.18)",
              }}
            >
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="p-6 pt-3 space-y-2 shrink-0">
            <button
              onClick={() => pay("sumup")}
              disabled={isEmpty}
              className="group relative w-full overflow-hidden rounded-2xl transition-all active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100"
              style={{
                background: "var(--gradient-ink)",
                color: "var(--color-bone-2)",
                boxShadow: "var(--shadow-ink-cta)",
              }}
            >
              <div className="relative flex items-center justify-between px-4 py-3.5">
                <div className="flex items-center gap-3">
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center"
                    style={{ background: "rgba(255,255,255,0.1)", boxShadow: "inset 0 0.5px 0 rgba(255,255,255,0.18)" }}
                  >
                    <CreditCard className="w-4 h-4" strokeWidth={2} />
                  </div>
                  <div className="text-left">
                    <div
                      className="text-[10px] uppercase tracking-[0.22em] opacity-55"
                      style={{ fontWeight: 700 }}
                    >
                      Carte · SumUp
                    </div>
                    <div className="text-[15px] font-semibold mt-0.5 -tracking-tight">Encaisser</div>
                  </div>
                </div>
                <div className="font-display tabular text-2xl" style={{ fontWeight: 400, letterSpacing: "-0.02em" }}>
                  {formatEUR(totals.totalTTC)}
                </div>
              </div>
            </button>

            <button
              onClick={() => {
                if (isEmpty) return;
                setCashGiven("");
                setErrorMsg(null);
                setPaymentState("cash-input");
              }}
              disabled={isEmpty}
              className="group relative w-full overflow-hidden rounded-2xl transition-all active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100"
              style={{
                background: "white",
                color: "var(--color-ink)",
                boxShadow: "var(--shadow-soft)",
              }}
            >
              <div className="flex items-center justify-between px-4 py-3">
                <div className="flex items-center gap-3">
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center"
                    style={{ background: "var(--color-bone-2)" }}
                  >
                    <Banknote className="w-4 h-4" strokeWidth={2} />
                  </div>
                  <div className="text-left">
                    <div
                      className="text-[10px] uppercase tracking-[0.22em]"
                      style={{ color: "var(--color-stone-warm)", fontWeight: 700 }}
                    >
                      Espèces
                    </div>
                    <div className="text-[14px] font-semibold mt-0.5 -tracking-tight">Saisir le montant remis</div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4" style={{ color: "var(--color-stone-muted)" }} />
              </div>
            </button>

            {/* CTA secondaire : mettre en attente — fond cuivré subtil pour
                ne pas concurrencer les deux paiements principaux. */}
            <button
              onClick={park}
              disabled={isEmpty}
              aria-label="Mettre le panier en attente sans encaisser"
              className="group relative w-full overflow-hidden rounded-2xl transition-all active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100"
              style={{
                background: "linear-gradient(135deg, color-mix(in oklab, var(--color-copper) 8%, white) 0%, white 60%)",
                color: "var(--color-copper)",
                boxShadow: "inset 0 0 0 1px rgba(184,115,51,0.20)",
              }}
            >
              <div className="flex items-center justify-between px-4 py-3">
                <div className="flex items-center gap-3">
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center relative"
                    style={{ background: "rgba(184,115,51,0.14)" }}
                  >
                    <Hourglass className="w-4 h-4" strokeWidth={2.2} />
                  </div>
                  <div className="text-left">
                    <div
                      className="text-[10px] uppercase tracking-[0.22em]"
                      style={{ fontWeight: 700, opacity: 0.85 }}
                    >
                      Sans encaisser
                    </div>
                    <div className="text-[14px] font-semibold mt-0.5 -tracking-tight" style={{ color: "var(--color-ink)" }}>
                      Mettre en attente
                    </div>
                  </div>
                </div>
                <PauseCircle className="w-4 h-4" strokeWidth={2.2} aria-hidden="true" />
              </div>
            </button>

            <p
              className="text-center text-[11px] mt-2 flex items-center justify-center gap-1.5"
              style={{ color: "var(--color-stone-warm)" }}
            >
              <span className="inline-block w-1 h-1 rounded-full" style={{ background: "var(--color-olive)" }} />
              Paiement sécurisé SumUp · TPE certifié
            </p>
          </div>
        </>
      )}

      {paymentState === "cash-input" && (
        <div className="flex flex-1 flex-col animate-fade-in min-h-0">
          <div className="px-6 pt-4 pb-3 flex items-center gap-3 shrink-0">
            <button
              onClick={() => setPaymentState("idle")}
              className="w-9 h-9 rounded-xl flex items-center justify-center transition-colors active:scale-90"
              style={{ background: "rgba(28,22,18,0.05)" }}
              aria-label="Retour"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h2 className="font-display text-2xl leading-none" style={{ fontWeight: 400, letterSpacing: "-0.02em" }}>
                Paiement espèces
              </h2>
              <p className="text-[11px] mt-1" style={{ color: "var(--color-stone-warm)" }}>
                Saisis le montant remis par le client
              </p>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto px-6 py-2 space-y-3 scroll-hide">
            <div
              className="rounded-2xl px-5 py-4 flex items-baseline justify-between"
              style={{
                background: "var(--gradient-paper)",
                boxShadow: "inset 0 0 0 0.5px var(--hairline)",
              }}
            >
              <div>
                <div
                  className="text-[10px] uppercase tracking-[0.22em] mb-1"
                  style={{ color: "var(--color-stone-warm)", fontWeight: 700 }}
                >
                  À payer
                </div>
                <div className="text-[11px]" style={{ color: "var(--color-stone-warm)" }}>
                  {cart.lines.length} article{cart.lines.length > 1 ? "s" : ""}
                </div>
              </div>
              <span
                className="font-display tabular text-3xl"
                style={{ fontWeight: 400, letterSpacing: "-0.025em" }}
              >
                {formatEUR(totals.totalTTC)}
              </span>
            </div>

            <div>
              <label
                className="text-[10px] uppercase tracking-[0.22em] block mb-2 px-1"
                style={{ color: "var(--color-stone-warm)", fontWeight: 700 }}
              >
                Montant remis
              </label>
              <div
                className="rounded-2xl px-4 py-3 flex items-center gap-2 transition-all"
                style={{
                  background: "white",
                  boxShadow: cashGivenNum > 0
                    ? "0 0 0 2px var(--color-ink), var(--shadow-soft)"
                    : "var(--shadow-soft)",
                }}
              >
                <input
                  type="text"
                  inputMode="decimal"
                  autoFocus
                  value={cashGiven}
                  onChange={(e) => setCashGiven(e.target.value.replace(/[^0-9.,]/g, ""))}
                  onFocus={(e) => e.target.select()}
                  placeholder="0,00"
                  className="flex-1 text-[40px] font-display bg-transparent outline-none tabular"
                  style={{ fontWeight: 400, letterSpacing: "-0.03em" }}
                />
                <span
                  className="text-3xl font-display tabular"
                  style={{
                    color: cashGivenNum > 0 ? "var(--color-ink)" : "var(--color-stone-muted)",
                    fontWeight: 400,
                  }}
                >
                  €
                </span>
              </div>
            </div>

            {cashSuggestions.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {cashSuggestions.map((amount, i) => {
                  const isExact = i === 0;
                  const isActive =
                    Math.abs(parseFloat(cashGiven.replace(",", ".")) - amount) < 0.005 && cashGiven !== "";
                  return (
                    <button
                      key={amount}
                      type="button"
                      onClick={() => setCashGiven(amount.toFixed(2).replace(".", ","))}
                      className="py-3 px-2 rounded-xl text-[13px] font-semibold transition-all active:scale-95 tabular relative overflow-hidden"
                      style={
                        isExact
                          ? {
                              background: "linear-gradient(135deg, #7A9444 0%, #556B2F 100%)",
                              color: "var(--color-bone-2)",
                              boxShadow: "0 8px 18px -8px rgba(85,107,47,0.5), inset 0 0.5px 0 rgba(255,255,255,0.22)",
                            }
                          : isActive
                            ? {
                                background: "var(--color-ink)",
                                color: "var(--color-bone-2)",
                                boxShadow: "var(--shadow-ink-cta)",
                              }
                            : {
                                background: "white",
                                color: "var(--color-ink)",
                                boxShadow: "var(--shadow-soft)",
                              }
                      }
                    >
                      {isExact ? "Compte juste" : formatEUR(amount)}
                    </button>
                  );
                })}
              </div>
            )}

            <div
              className="rounded-2xl px-5 py-4 flex items-baseline justify-between transition-all duration-300 relative overflow-hidden"
              style={{
                background: cashValid && liveChange > 0
                  ? "linear-gradient(135deg, #7A9444 0%, #556B2F 100%)"
                  : cashValid
                    ? "linear-gradient(135deg, #B87333 0%, #962B30 100%)"
                    : "var(--gradient-paper)",
                color: cashValid ? "var(--color-bone-2)" : "var(--color-ink)",
                boxShadow: cashValid
                  ? "0 18px 40px -16px rgba(85,107,47,0.55), inset 0 0.5px 0 rgba(255,255,255,0.18)"
                  : "inset 0 0 0 0.5px var(--hairline)",
              }}
            >
              <div>
                <div
                  className="text-[10px] uppercase tracking-[0.22em] mb-1"
                  style={{ opacity: cashValid ? 0.75 : 1, color: cashValid ? "inherit" : "var(--color-stone-warm)", fontWeight: 700 }}
                >
                  {cashValid && liveChange === 0 ? "Compte juste" : "À rendre"}
                </div>
                {cashValid && (
                  <div className="text-[11px]" style={{ opacity: 0.8 }}>
                    {liveChange === 0 ? "Aucun rendu de monnaie" : "À remettre au client"}
                  </div>
                )}
              </div>
              <span
                className="font-display tabular text-[42px]"
                style={{ fontWeight: 400, letterSpacing: "-0.03em", lineHeight: 1 }}
              >
                {formatEUR(liveChange)}
              </span>
            </div>

            {cashGivenNum > 0 && !cashValid && (
              <div
                className="rounded-xl p-3 text-sm flex items-start gap-2 animate-fade-in"
                style={{
                  background: "rgba(150,43,48,0.08)",
                  color: "var(--color-oxblood-deep)",
                  boxShadow: "inset 0 0 0 0.5px rgba(150,43,48,0.18)",
                }}
              >
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span>Le montant remis est inférieur au total à payer.</span>
              </div>
            )}
          </div>

          <div className="p-6 pt-3 shrink-0">
            <button
              onClick={() => pay("cash")}
              disabled={!cashValid}
              className="group relative w-full overflow-hidden rounded-2xl transition-all active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100"
              style={{
                background: cashValid ? "var(--gradient-ink)" : "rgba(28,22,18,0.08)",
                color: cashValid ? "var(--color-bone-2)" : "var(--color-stone-warm)",
                boxShadow: cashValid ? "var(--shadow-ink-cta)" : "none",
              }}
            >
              <div className="relative flex items-center justify-between px-4 py-3.5">
                <div className="flex items-center gap-3">
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center"
                    style={{
                      background: cashValid ? "rgba(255,255,255,0.12)" : "rgba(28,22,18,0.06)",
                      boxShadow: cashValid ? "inset 0 0.5px 0 rgba(255,255,255,0.18)" : "none",
                    }}
                  >
                    <Check className="w-4 h-4" strokeWidth={3} />
                  </div>
                  <div className="text-left">
                    <div
                      className="text-[10px] uppercase tracking-[0.22em] opacity-60"
                      style={{ fontWeight: 700 }}
                    >
                      Valider
                    </div>
                    <div className="text-[15px] font-semibold mt-0.5 -tracking-tight">Encaissement</div>
                  </div>
                </div>
                {cashValid && liveChange > 0 && (
                  <div className="text-right">
                    <div className="text-[9px] uppercase tracking-[0.2em] opacity-60" style={{ fontWeight: 700 }}>
                      Rendu
                    </div>
                    <div className="font-display tabular text-xl -mt-0.5" style={{ fontWeight: 400 }}>
                      {formatEUR(liveChange)}
                    </div>
                  </div>
                )}
              </div>
            </button>
          </div>
        </div>
      )}

      {paymentState === "processing" && (
        <div className="flex-1 flex flex-col items-center justify-center py-16 px-6 text-center animate-fade-in">
          <div className="relative w-24 h-24 mb-6">
            <div
              className="absolute -inset-3 rounded-full animate-ping opacity-15"
              style={{ background: "var(--color-ink)" }}
            />
            <div
              className="relative w-24 h-24 rounded-full flex items-center justify-center"
              style={{
                background: "var(--gradient-ink)",
                boxShadow: "var(--shadow-ink-cta)",
              }}
            >
              <Loader2 className="w-10 h-10 animate-spin" style={{ color: "var(--color-bone-2)" }} strokeWidth={2} />
            </div>
          </div>
          <h2 className="font-display text-2xl mb-2" style={{ fontWeight: 400, letterSpacing: "-0.02em" }}>
            Création de la commande…
          </h2>
          <p className="text-sm max-w-[280px]" style={{ color: "var(--color-stone-warm)" }}>
            Enregistrement sécurisé et signature NF525 en cours.
          </p>
        </div>
      )}

      {paymentState === "parking" && (
        <div className="flex-1 flex flex-col items-center justify-center py-16 px-6 text-center animate-fade-in">
          <div className="relative w-24 h-24 mb-6">
            <div
              className="absolute -inset-3 rounded-full animate-ping opacity-15"
              style={{ background: "var(--color-copper)" }}
            />
            <div
              className="relative w-24 h-24 rounded-full flex items-center justify-center"
              style={{
                background: "linear-gradient(135deg, #D9913F 0%, #8A5320 100%)",
                boxShadow: "0 24px 56px -16px rgba(184,115,51,0.55), inset 0 0.5px 0 rgba(255,255,255,0.22)",
                color: "var(--color-bone-2)",
              }}
            >
              <Hourglass className="w-10 h-10 animate-spin" strokeWidth={2} style={{ animationDuration: "1.6s" }} />
            </div>
          </div>
          <h2 className="font-display text-2xl mb-2" style={{ fontWeight: 400, letterSpacing: "-0.02em" }}>
            Mise en attente…
          </h2>
          <p className="text-sm max-w-[280px]" style={{ color: "var(--color-stone-warm)" }}>
            Le ticket sera disponible dans la section « En attente » de la caisse.
          </p>
        </div>
      )}

      {paymentState === "parked" && (
        <div className="flex-1 flex flex-col items-center justify-center py-12 px-6 text-center animate-fade-in">
          <div className="relative mb-6">
            <div
              className="absolute inset-0 rounded-full animate-ping opacity-30"
              style={{ background: "var(--color-copper)" }}
            />
            <div
              className="relative w-24 h-24 rounded-full flex items-center justify-center animate-check-pop"
              style={{
                background: "linear-gradient(135deg, #D9913F 0%, #8A5320 100%)",
                boxShadow: "0 24px 56px -16px rgba(184,115,51,0.55), inset 0 0.5px 0 rgba(255,255,255,0.22)",
                color: "var(--color-bone-2)",
              }}
            >
              <Hourglass className="w-12 h-12" strokeWidth={2} />
            </div>
          </div>

          <h2 className="font-display text-3xl mb-1" style={{ fontWeight: 400, letterSpacing: "-0.025em" }}>
            Ticket en attente
          </h2>
          <p className="text-sm" style={{ color: "var(--color-stone-warm)" }}>
            Reprends-le quand tu veux depuis la caisse.
          </p>

          {parkedCode && (
            <div
              className="mt-6 inline-flex items-center gap-2 px-3.5 py-2 rounded-full"
              style={{
                background: "rgba(184,115,51,0.10)",
                color: "var(--color-copper)",
                boxShadow: "inset 0 0 0 1px rgba(184,115,51,0.18)",
              }}
            >
              <span
                className="text-[10px] font-bold uppercase"
                style={{ letterSpacing: "0.18em" }}
              >
                Réf
              </span>
              <span className="font-mono text-sm font-semibold" style={{ color: "var(--color-ink)" }}>
                {parkedCode}
              </span>
            </div>
          )}
        </div>
      )}

      {paymentState === "redirecting" && (
        <div className="flex-1 flex flex-col items-center justify-center py-16 px-6 text-center animate-fade-in">
          <div className="relative w-24 h-24 mb-6">
            <div
              className="absolute -inset-3 rounded-full animate-ping opacity-20"
              style={{ background: "var(--color-oxblood)" }}
            />
            <div
              className="relative w-24 h-24 rounded-full flex items-center justify-center"
              style={{
                background: "var(--gradient-warm)",
                boxShadow: "var(--shadow-ox-cta)",
              }}
            >
              <CreditCard className="w-10 h-10" style={{ color: "var(--color-bone-2)" }} strokeWidth={2} />
            </div>
          </div>
          <h2 className="font-display text-2xl mb-2" style={{ fontWeight: 400, letterSpacing: "-0.02em" }}>
            Redirection vers SumUp…
          </h2>
          <p className="text-sm max-w-[280px]" style={{ color: "var(--color-stone-warm)" }}>
            Tu vas être redirigé vers la page de paiement sécurisée.
          </p>
          <div className="mt-6 flex items-center gap-1.5">
            <span
              className="w-1.5 h-1.5 rounded-full animate-pulse"
              style={{ background: "var(--color-oxblood)", animationDelay: "0ms" }}
            />
            <span
              className="w-1.5 h-1.5 rounded-full animate-pulse"
              style={{ background: "var(--color-oxblood)", animationDelay: "200ms" }}
            />
            <span
              className="w-1.5 h-1.5 rounded-full animate-pulse"
              style={{ background: "var(--color-oxblood)", animationDelay: "400ms" }}
            />
          </div>
        </div>
      )}

      {paymentState === "success" && (
        <div className="flex-1 flex flex-col items-center justify-center py-12 px-6 text-center animate-fade-in">
          <div className="relative mb-6">
            <div
              className="absolute inset-0 rounded-full animate-ping opacity-40"
              style={{ background: "var(--color-olive)" }}
            />
            <div
              className="relative w-24 h-24 rounded-full flex items-center justify-center animate-check-pop"
              style={{
                background: "linear-gradient(135deg, #7A9444 0%, #556B2F 100%)",
                boxShadow: "0 24px 56px -16px rgba(85,107,47,0.6), inset 0 0.5px 0 rgba(255,255,255,0.22)",
              }}
            >
              <Check className="w-12 h-12" style={{ color: "var(--color-bone-2)" }} strokeWidth={3} />
            </div>
            <Sparkles
              className="absolute -top-2 -right-1 w-5 h-5 animate-fade-in"
              style={{ color: "var(--color-amber)", animationDelay: "200ms" }}
            />
            <Sparkles
              className="absolute -bottom-1 -left-2 w-4 h-4 animate-fade-in"
              style={{ color: "var(--color-copper)", animationDelay: "350ms" }}
            />
          </div>

          <h2 className="font-display text-3xl mb-1" style={{ fontWeight: 400, letterSpacing: "-0.025em" }}>
            Encaissement validé
          </h2>
          <p className="text-sm" style={{ color: "var(--color-stone-warm)" }}>
            Redirection vers le ticket…
          </p>

          {changeDue > 0 && (
            <div
              className="mt-7 w-full max-w-xs rounded-3xl px-6 py-5 relative overflow-hidden animate-fade-up"
              style={{
                background: "linear-gradient(135deg, #B87333 0%, #962B30 100%)",
                color: "var(--color-bone-2)",
                boxShadow: "0 28px 60px -20px rgba(150,43,48,0.5), inset 0 0.5px 0 rgba(255,255,255,0.22)",
                animationDelay: "120ms",
              }}
            >
              <div
                className="text-[10px] uppercase tracking-[0.22em] opacity-75 mb-1.5"
                style={{ fontWeight: 700 }}
              >
                À rendre au client
              </div>
              <div
                className="font-display tabular"
                style={{ fontWeight: 400, fontSize: "56px", letterSpacing: "-0.035em", lineHeight: 1 }}
              >
                {formatEUR(changeDue)}
              </div>
            </div>
          )}
        </div>
      )}

      {paymentState === "failed" && (
        <div className="flex-1 flex flex-col items-center justify-center py-16 px-6 text-center animate-fade-in">
          <div
            className="relative w-20 h-20 rounded-full flex items-center justify-center mb-6 animate-check-pop"
            style={{
              background: "linear-gradient(135deg, #C24850 0%, #962B30 100%)",
              boxShadow: "0 24px 56px -16px rgba(150,43,48,0.5), inset 0 0.5px 0 rgba(255,255,255,0.22)",
            }}
          >
            <X className="w-10 h-10" style={{ color: "var(--color-bone-2)" }} strokeWidth={2.5} />
          </div>
          <h2 className="font-display text-2xl mb-2" style={{ fontWeight: 400, letterSpacing: "-0.02em" }}>
            L&apos;encaissement a échoué
          </h2>
          <p className="text-sm mb-6 max-w-[300px]" style={{ color: "var(--color-stone-warm)" }}>
            {errorMsg ?? "Une erreur est survenue. Vérifie ta connexion et réessaie."}
          </p>
          <button
            onClick={() => setPaymentState("idle")}
            className="px-6 py-3 rounded-2xl text-sm font-semibold transition-all active:scale-[0.97]"
            style={{
              background: "var(--gradient-ink)",
              color: "var(--color-bone-2)",
              boxShadow: "var(--shadow-ink-cta)",
            }}
          >
            Réessayer
          </button>
        </div>
      )}
    </>
  );
}

/**
 * Bottom-sheet mobile : enrobe CartPanel dans un overlay plein écran qui slide depuis le bas.
 */
export function CartSheet({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-end animate-fade-in md:hidden"
      style={{ background: "rgba(28,22,18,0.5)", backdropFilter: "blur(4px)" }}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md mx-auto rounded-t-3xl animate-slide-up max-h-[92dvh] flex flex-col overflow-hidden"
        style={{
          background: "var(--color-bone)",
          boxShadow: "0 -24px 60px -16px rgba(28,22,18,0.32)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pt-3 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full" style={{ background: "rgba(28,22,18,0.15)" }} />
        </div>
        <CartPanel onClose={onClose} variant="sheet" />
      </div>
    </div>
  );
}
