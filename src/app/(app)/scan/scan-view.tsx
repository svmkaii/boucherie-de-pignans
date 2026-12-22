"use client";

import { useState, useMemo, useCallback, useEffect, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BarcodeScanner } from "@/components/scanner";
import { CartSheet, CartPanel } from "@/components/cart-sheet";
import { useCart } from "@/lib/stores/cart-store";
import {
  Search, Plus, ShoppingBag, Check, ArrowLeft, LayoutGrid, Package, Ban,
  Clock, ArrowUpRight, User, CreditCard, Banknote, Hourglass, ChevronDown, X,
  AlertTriangle, Loader2,
} from "lucide-react";
import type { Product, Category } from "@/lib/types";
import { formatEUR } from "@/lib/vat";
import { CategoryIcon } from "@/components/category-icon";
import { recoverTicket, cancelPendingOrder } from "./actions";

type View = "categories" | "category" | "search";

export type PendingOrderSummary = {
  id: string;
  code: string;
  total_ttc: number;
  created_at: string;
  payment_method: "sumup" | "cash" | "other" | null;
  order_items: { id: string }[];
  profiles:
    | { full_name: string }
    | { full_name: string }[]
    | null;
};

export function ScanView({
  initialProducts,
  categories,
  pendingOrders = [],
}: {
  initialProducts: Product[];
  categories: Category[];
  pendingOrders?: PendingOrderSummary[];
}) {
  const [products] = useState(initialProducts);
  const [search, setSearch] = useState("");
  const [showCart, setShowCart] = useState(false);
  const [feedback, setFeedback] = useState<{ name: string; icon: string } | null>(null);
  const [activeCat, setActiveCat] = useState<string | null>(null);

  const cart = useCart();
  const totals = cart.totals();

  const qtyInCart = useCallback(
    (productId: string) =>
      cart.lines.find(l => l.product.id === productId)?.qty ?? 0,
    [cart.lines],
  );

  const remainingStock = useCallback(
    (product: Product) => Math.max(0, Number(product.stock) - qtyInCart(product.id)),
    [qtyInCart],
  );

  const handleDetected = useCallback(async (code: string) => {
    // 1. QR de ticket — préfixe "TKT:" → recharge tous les articles du ticket
    if (code.startsWith("TKT:")) {
      setFeedback({ name: "Récupération du ticket…", icon: "🎟️" });
      const res = await recoverTicket(code);
      if ("error" in res) {
        setFeedback({ name: res.error, icon: "❓" });
        setTimeout(() => setFeedback(null), 2000);
        return;
      }
      for (const line of res.lines) {
        cart.addProduct(line.product, line.qty);
      }
      const skipped = res.missing.length;
      const added = res.lines.length;
      setFeedback({
        name: `Ticket ${res.ticketCode} · ${added} article${added > 1 ? "s" : ""} ajouté${added > 1 ? "s" : ""}${skipped ? ` (${skipped} indisponible${skipped > 1 ? "s" : ""})` : ""}`,
        icon: "🎟️",
      });
      if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.([30, 60, 30]);
      setTimeout(() => setFeedback(null), 2200);
      return;
    }

    // 2. Code-barres produit
    const product = products.find(p => p.barcode === code);
    if (product) {
      if (remainingStock(product) <= 0) {
        setFeedback({ name: `${product.name} — rupture de stock`, icon: "🚫" });
        setTimeout(() => setFeedback(null), 1800);
        return;
      }
      cart.addProduct(product);
      setFeedback({ name: product.name, icon: product.icon || "📦" });
      if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(30);
      setTimeout(() => setFeedback(null), 1500);
      return;
    }

    setFeedback({ name: `Code ${code} inconnu`, icon: "❓" });
    setTimeout(() => setFeedback(null), 1800);
  }, [products, cart, remainingStock]);

  const productsByCategory = useMemo(() => {
    const map = new Map<string, Product[]>();
    for (const p of products) {
      const key = p.category_id || "uncat";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(p);
    }
    return map;
  }, [products]);

  const view: View = search.trim() ? "search" : activeCat ? "category" : "categories";

  const visibleProducts = useMemo(() => {
    if (view === "search") {
      const q = search.toLowerCase();
      return products.filter(p =>
        p.name.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.includes(q))
      );
    }
    if (view === "category" && activeCat) {
      return productsByCategory.get(activeCat) || [];
    }
    return [];
  }, [view, search, activeCat, products, productsByCategory]);

  const activeCategory = activeCat
    ? activeCat === "uncat"
      ? null
      : categories.find(c => c.id === activeCat)
    : null;

  const addToCart = (p: Product) => {
    if (remainingStock(p) <= 0) {
      setFeedback({ name: `${p.name} — rupture de stock`, icon: "🚫" });
      setTimeout(() => setFeedback(null), 1500);
      return;
    }
    cart.addProduct(p);
    setFeedback({ name: p.name, icon: p.icon || "📦" });
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(20);
    setTimeout(() => setFeedback(null), 1200);
  };

  // Catégorie "tout en rupture" : aucune unité dispo sur l'ensemble des produits
  const categoryOutOfStock = useCallback(
    (categoryId: string) => {
      const list = productsByCategory.get(categoryId) || [];
      if (list.length === 0) return false;
      return list.every(p => Number(p.stock) <= 0);
    },
    [productsByCategory],
  );

  // Palette colorée par défaut pour catégories sans couleur définie
  const fallbackColors = ["#962B30", "#B87333", "#785186", "#2F7D5C", "#3B6AA0", "#C56F7B", "#556B2F", "#E0A95F"];

  return (
    <>
      <div className="animate-fade-up pb-44 md:pb-0 md:grid md:grid-cols-[minmax(0,1fr)_400px] md:gap-10 md:items-start">
        {/* Colonne principale */}
        <div className="min-w-0">
          <header className="mb-6 md:mb-8">
            <div className="eyebrow mb-2">Caisse</div>
            <h1 className="text-4xl md:text-6xl font-display leading-none" style={{ letterSpacing: "-0.025em" }}>
              Scanner
            </h1>
            <p className="mt-2 text-sm md:text-base" style={{ color: "var(--color-stone)" }}>
              Visez le code-barres ou parcourez les catégories.
            </p>
          </header>

          {/* Caméra */}
          <div className="relative mb-5">
            <BarcodeScanner onDetected={handleDetected} />

            {feedback && (
              <div
                className="absolute inset-0 flex items-center justify-center rounded-3xl animate-scale-in"
                style={{ background: "rgba(28,22,18,0.88)", backdropFilter: "blur(8px)" }}
              >
                <div className="text-center px-6">
                  <div className="text-7xl mb-3 animate-check-pop">{feedback.icon}</div>
                  <div className="text-xl font-display" style={{ color: "var(--color-bone-2)", letterSpacing: "-0.018em" }}>
                    {feedback.name}
                  </div>
                  <div className="flex items-center justify-center gap-1.5 mt-3 text-xs font-semibold" style={{ color: "#9CD9A8" }}>
                    <Check className="w-3 h-3" strokeWidth={3} /> Ajouté au panier
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Tickets en attente de paiement (uniquement s'il y en a) */}
          <PendingTicketsSection orders={pendingOrders} />

          {/* Recherche */}
          <div className="relative mb-6">
            <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2" style={{ color: "var(--color-stone-warm)" }} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un produit ou un code-barres"
              className="input pl-11"
            />
          </div>

          {/* === Vue catégories (par défaut) === */}
          {view === "categories" && (
            <div className="animate-fade-up">
              <div className="flex items-baseline justify-between mb-4 px-1">
                <div>
                  <div className="eyebrow mb-1">Sans scanner ?</div>
                  <h2 className="text-2xl md:text-3xl font-display" style={{ letterSpacing: "-0.022em" }}>
                    Choisissez une catégorie
                  </h2>
                </div>
                <span className="text-[11px] font-semibold tabular hidden md:block" style={{ color: "var(--color-stone-warm)" }}>
                  {categories.length} catégorie{categories.length > 1 ? "s" : ""}
                </span>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-3 gap-3 md:gap-4">
                {categories.map((cat, i) => {
                  const count = productsByCategory.get(cat.id)?.length || 0;
                  const color = cat.color || fallbackColors[i % fallbackColors.length];
                  const allOut = categoryOutOfStock(cat.id);
                  return (
                    <CategoryCard
                      key={cat.id}
                      name={cat.name}
                      icon={cat.icon}
                      count={count}
                      color={color}
                      outOfStock={allOut}
                      onClick={() => setActiveCat(cat.id)}
                    />
                  );
                })}
                {(productsByCategory.get("uncat")?.length || 0) > 0 && (
                  <CategoryCard
                    name="Autres"
                    icon={null}
                    count={productsByCategory.get("uncat")!.length}
                    color="#6B5F52"
                    outOfStock={categoryOutOfStock("uncat")}
                    onClick={() => setActiveCat("uncat")}
                  />
                )}
              </div>

              {categories.length === 0 && (
                <div className="surface px-6 py-10 text-center text-sm" style={{ color: "var(--color-stone)" }}>
                  Aucune catégorie configurée pour l&apos;instant.
                </div>
              )}
            </div>
          )}

          {/* === Vue produits dans une catégorie === */}
          {view === "category" && (
            <div className="animate-fade-up">
              <div className="flex items-center justify-between gap-3 mb-5 px-1">
                <button
                  onClick={() => setActiveCat(null)}
                  className="flex items-center gap-2 text-[13px] font-semibold transition-colors group"
                  style={{ color: "var(--color-stone)" }}
                >
                  <span
                    className="w-8 h-8 rounded-xl flex items-center justify-center transition-colors group-hover:bg-stone-200/50"
                    style={{ background: "rgba(28,22,18,0.06)" }}
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </span>
                  <span>Toutes les catégories</span>
                </button>
                <div className="flex items-center gap-2">
                  {activeCategory && (
                    <span className="w-2 h-2 rounded-full" style={{ background: activeCategory.color }} />
                  )}
                  <span className="text-[11px] font-semibold tabular" style={{ color: "var(--color-stone-warm)" }}>
                    {visibleProducts.length} produit{visibleProducts.length > 1 ? "s" : ""}
                  </span>
                </div>
              </div>

              {activeCategory && (
                <div className="mb-5 flex items-center gap-3">
                  <div
                    className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
                    style={{
                      background: `color-mix(in oklab, ${activeCategory.color} 14%, white)`,
                      color: activeCategory.color,
                    }}
                  >
                    <CategoryIcon icon={activeCategory.icon} className="w-6 h-6" emojiClassName="text-2xl" strokeWidth={2} />
                  </div>
                  <h2 className="text-3xl md:text-4xl font-display" style={{ letterSpacing: "-0.022em" }}>
                    {activeCategory.name}
                  </h2>
                </div>
              )}

              <div className="grid grid-cols-2 md:grid-cols-3 gap-3 md:gap-4">
                {visibleProducts.map((p) => (
                  <ProductTile
                    key={p.id}
                    product={p}
                    onAdd={() => addToCart(p)}
                    accent={activeCategory?.color}
                    outOfStock={remainingStock(p) <= 0}
                  />
                ))}
              </div>

              {visibleProducts.length === 0 && (
                <div className="surface px-6 py-10 text-center text-sm" style={{ color: "var(--color-stone)" }}>
                  Aucun produit dans cette catégorie.
                </div>
              )}
            </div>
          )}

          {/* === Vue résultats de recherche === */}
          {view === "search" && (
            <div className="animate-fade-up">
              <div className="flex items-baseline justify-between mb-5 px-1">
                <div>
                  <div className="eyebrow mb-1">Résultats</div>
                  <h2 className="text-xl md:text-2xl font-display" style={{ letterSpacing: "-0.018em" }}>
                    « {search} »
                  </h2>
                </div>
                <span className="text-[11px] font-semibold tabular" style={{ color: "var(--color-stone-warm)" }}>
                  {visibleProducts.length} produit{visibleProducts.length > 1 ? "s" : ""}
                </span>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-3 gap-3 md:gap-4">
                {visibleProducts.map((p) => (
                  <ProductTile
                    key={p.id}
                    product={p}
                    onAdd={() => addToCart(p)}
                    outOfStock={remainingStock(p) <= 0}
                  />
                ))}
              </div>

              {visibleProducts.length === 0 && (
                <div className="surface px-6 py-10 text-center text-sm" style={{ color: "var(--color-stone)" }}>
                  Aucun produit trouvé pour « {search} ».
                </div>
              )}
            </div>
          )}
        </div>

        {/* Panier desktop */}
        <aside
          className="hidden md:flex md:flex-col surface-raised rounded-3xl sticky top-8 max-h-[calc(100dvh-5rem)] overflow-hidden"
        >
          <CartPanel variant="inline" />
        </aside>
      </div>

      {/* CTA panier mobile */}
      {cart.lines.length > 0 && (
        <button
          onClick={() => setShowCart(true)}
          className="md:hidden fixed bottom-28 left-1/2 -translate-x-1/2 z-30 h-14 px-5 rounded-2xl flex items-center gap-3 animate-fade-up"
          style={{
            background: "var(--color-ink)",
            color: "var(--color-bone-2)",
            boxShadow: "0 18px 40px -8px rgba(28,22,18,0.5), inset 0 0.5px 0 rgba(255,255,255,0.18)",
          }}
        >
          <ShoppingBag className="w-5 h-5" />
          <span className="font-semibold">Encaisser</span>
          <span
            className="px-2 py-0.5 rounded-full text-xs font-bold tabular"
            style={{ background: "var(--color-oxblood)" }}
          >
            {cart.lines.length}
          </span>
          <span className="font-semibold tabular">{formatEUR(totals.totalTTC)}</span>
        </button>
      )}

      {showCart && <CartSheet onClose={() => setShowCart(false)} />}
    </>
  );
}

/* ============================================================================
   Card de catégorie — gradient coloré + grand emoji + nom display
   ============================================================================ */
function CategoryCard({
  name, icon, count, color, outOfStock = false, onClick,
}: {
  name: string; icon: string | null; count: number; color: string; outOfStock?: boolean; onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      disabled={outOfStock}
      aria-disabled={outOfStock}
      className="group relative overflow-hidden text-left rounded-3xl p-5 md:p-6 transition-transform active:scale-[0.97] disabled:active:scale-100 disabled:cursor-not-allowed"
      style={{
        minHeight: 170,
        background: outOfStock
          ? "linear-gradient(135deg, #B7AFA4 0%, #6B5F52 100%)"
          : `linear-gradient(135deg, color-mix(in oklab, ${color} 92%, white) 0%, color-mix(in oklab, ${color} 70%, black) 100%)`,
        color: "white",
        boxShadow: outOfStock
          ? "0 6px 16px -8px rgba(28,22,18,0.25), inset 0 0.5px 0 rgba(255,255,255,0.18)"
          : `0 14px 34px -10px color-mix(in oklab, ${color} 60%, transparent), inset 0 0.5px 0 rgba(255,255,255,0.22)`,
        filter: outOfStock ? "saturate(0.4)" : undefined,
        opacity: outOfStock ? 0.65 : 1,
      }}
    >
      {/* Halos décoratifs */}
      <div
        className="absolute -top-12 -right-12 w-40 h-40 rounded-full pointer-events-none transition-transform group-hover:scale-110"
        style={{ background: "radial-gradient(circle, rgba(255,255,255,0.22) 0%, transparent 70%)" }}
      />
      <div
        className="absolute -bottom-16 -left-10 w-36 h-36 rounded-full pointer-events-none opacity-50"
        style={{ background: "radial-gradient(circle, rgba(0,0,0,0.18) 0%, transparent 70%)" }}
      />

      <div className="relative h-full flex flex-col justify-between">
        <div className="flex items-start justify-between">
          <div
            className="select-none transition-transform group-hover:scale-110 group-hover:-rotate-6"
            style={{ filter: "drop-shadow(0 4px 10px rgba(0,0,0,0.22))" }}
          >
            <CategoryIcon
              icon={icon}
              className="w-11 h-11 md:w-12 md:h-12"
              emojiClassName="text-5xl md:text-6xl leading-none"
              strokeWidth={1.6}
              fallback={Package}
            />
          </div>
          <div
            className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full tabular flex items-center gap-1"
            style={{
              background: "rgba(255,255,255,0.18)",
              backdropFilter: "blur(8px)",
              letterSpacing: "0.08em",
            }}
          >
            {outOfStock && <Ban className="w-2.5 h-2.5" strokeWidth={2.5} />}
            {outOfStock ? "Rupture" : count}
          </div>
        </div>
        <div className="mt-3">
          <div
            className="font-display text-[22px] md:text-[26px] leading-[1.05]"
            style={{ letterSpacing: "-0.022em" }}
          >
            {name}
          </div>
          <div className="text-[11px] mt-1.5 opacity-85 flex items-center gap-1.5">
            <LayoutGrid className="w-3 h-3" />
            <span>
              {outOfStock
                ? "Tout en rupture"
                : `${count} produit${count > 1 ? "s" : ""}`}
            </span>
          </div>
        </div>
      </div>
    </button>
  );
}

/* ============================================================================
   Section "tickets en attente de paiement"
   - Visible uniquement s'il y a au moins un ticket awaiting_payment
   - Repliée par défaut ; header cliquable pour déplier (mémoire localStorage)
   - Cartes empilées verticalement sur mobile, grille 2 colonnes sur desktop
   - Re-render passif toutes les 30s pour rafraîchir le "il y a X min"
   - Bouton ✕ par carte → confirmation inline → annulation tracée
   ============================================================================ */
const PENDING_EXPANDED_KEY = "noqta.scan.pendingExpanded";

function PendingTicketsSection({ orders }: { orders: PendingOrderSummary[] }) {
  // Re-render périodique pour que "il y a X min" reste à jour sans intervention.
  const [, setTick] = useState(0);
  useEffect(() => {
    if (orders.length === 0) return;
    const id = setInterval(() => setTick(t => t + 1), 30_000);
    return () => clearInterval(id);
  }, [orders.length]);

  // État replié/déplié — défaut: fermé ; mémoire dans localStorage.
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    try {
      const v = localStorage.getItem(PENDING_EXPANDED_KEY);
      if (v === "1") setExpanded(true);
    } catch { /* localStorage indisponible (SSR/safari privé) */ }
  }, []);
  const toggle = useCallback(() => {
    setExpanded(prev => {
      const next = !prev;
      try { localStorage.setItem(PENDING_EXPANDED_KEY, next ? "1" : "0"); } catch { /* ignore */ }
      return next;
    });
  }, []);

  // IDs déjà annulés localement (optimistic UI) — masqués avant que router.refresh()
  // ne renvoie la nouvelle liste depuis le serveur.
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(new Set());
  const visible = useMemo(
    () => orders.filter(o => !hiddenIds.has(o.id)),
    [orders, hiddenIds],
  );

  if (visible.length === 0) return null;

  const total = visible.reduce((s, o) => s + Number(o.total_ttc), 0);
  const sectionId = "pending-tickets-list";

  return (
    <section
      className="mb-6 animate-fade-up"
      aria-label={`${visible.length} ticket${visible.length > 1 ? "s" : ""} en attente de paiement`}
    >
      {/* Header cliquable (toggle) */}
      <button
        type="button"
        onClick={toggle}
        aria-expanded={expanded}
        aria-controls={sectionId}
        className="
          w-full flex items-center justify-between gap-3 px-1 mb-3
          rounded-xl py-1
          focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2
        "
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: "rgba(184,115,51,0.14)", color: "var(--color-copper)" }}
            aria-hidden="true"
          >
            <Hourglass className="w-3.5 h-3.5" strokeWidth={2.2} />
          </span>
          <h2
            className="text-base md:text-lg font-display truncate"
            style={{ letterSpacing: "-0.018em" }}
          >
            En attente de paiement
          </h2>
          <span
            className="text-[10.5px] font-bold tabular px-1.5 py-0.5 rounded-full shrink-0"
            style={{ background: "rgba(184,115,51,0.14)", color: "var(--color-copper)" }}
          >
            {visible.length}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span
            className="text-[11px] font-semibold tabular hidden sm:inline-block"
            style={{ color: "var(--color-stone-warm)" }}
          >
            {formatEUR(total)}
          </span>
          <ChevronDown
            className="w-4 h-4 transition-transform"
            style={{
              color: "var(--color-stone-warm)",
              transform: expanded ? "rotate(0deg)" : "rotate(-90deg)",
            }}
            aria-hidden="true"
          />
        </div>
      </button>

      {/* Liste — animée via grid-template-rows pour un collapse fluide sans
          mesure de hauteur. Quand replié, max-h=0 + overflow:hidden. */}
      <div
        id={sectionId}
        className="grid transition-[grid-template-rows] duration-300 ease-out"
        style={{ gridTemplateRows: expanded ? "1fr" : "0fr" }}
        aria-hidden={!expanded}
      >
        <div className="overflow-hidden min-h-0">
          <ul
            className="
              flex flex-col gap-2.5
              md:grid md:grid-cols-2 md:gap-3
            "
            role="list"
            // Désactive la tabulation des cards quand la section est repliée
            // pour ne pas piéger le focus dans une zone invisible.
            tabIndex={expanded ? undefined : -1}
          >
            {visible.map((o) => (
              <li key={o.id}>
                <PendingTicketCard
                  order={o}
                  onCancelled={(id) =>
                    setHiddenIds(prev => {
                      const next = new Set(prev);
                      next.add(id);
                      return next;
                    })
                  }
                  disabled={!expanded}
                />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function PendingTicketCard({
  order,
  onCancelled,
  disabled = false,
}: {
  order: PendingOrderSummary;
  onCancelled: (id: string) => void;
  disabled?: boolean;
}) {
  const router = useRouter();
  const profile = Array.isArray(order.profiles) ? order.profiles[0] : order.profiles;
  const itemsCount = order.order_items?.length || 0;
  const time = formatRelativeTime(new Date(order.created_at));
  const isCash = order.payment_method === "cash";
  const isCard = order.payment_method === "sumup";
  const PaymentIcon = isCash ? Banknote : CreditCard;
  const methodLabel = isCash ? "Espèces" : isCard ? "SumUp" : null;

  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const handleConfirm = () => {
    setError(null);
    startTransition(async () => {
      const res = await cancelPendingOrder({ orderId: order.id });
      if ("error" in res) {
        setError(res.error);
        return;
      }
      onCancelled(order.id);
      router.refresh();
    });
  };

  const cardBaseStyle: React.CSSProperties = {
    background: "linear-gradient(135deg, color-mix(in oklab, var(--color-copper) 9%, white) 0%, white 60%)",
    boxShadow:
      "0 1px 3px rgba(28,22,18,0.04), 0 10px 30px -16px rgba(184,115,51,0.35), inset 0 0 0 1px rgba(184,115,51,0.18)",
  };

  /* ─── État: confirmation d'annulation ────────────────────────────────── */
  if (confirming) {
    return (
      <div
        role="alertdialog"
        aria-label={`Annuler le ticket ${order.code} ?`}
        className="relative overflow-hidden rounded-2xl p-3.5 md:p-4 animate-fade-up h-full flex flex-col"
        style={{
          background: "linear-gradient(135deg, color-mix(in oklab, var(--color-oxblood) 8%, white) 0%, white 60%)",
          boxShadow:
            "0 1px 3px rgba(28,22,18,0.04), 0 10px 30px -16px rgba(150,43,48,0.35), inset 0 0 0 1px rgba(150,43,48,0.22)",
        }}
      >
        <div className="flex items-start gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: "rgba(150,43,48,0.14)", color: "var(--color-oxblood)" }}
            aria-hidden="true"
          >
            <AlertTriangle className="w-4 h-4" strokeWidth={2.2} />
          </div>
          <div className="flex-1 min-w-0">
            <div
              className="font-display text-[14.5px] md:text-[15px]"
              style={{ letterSpacing: "-0.012em" }}
            >
              Annuler ce ticket ?
            </div>
            <div className="text-[11.5px] mt-0.5" style={{ color: "var(--color-stone)" }}>
              <span className="font-mono">{order.code}</span>
              {" · "}
              <span className="tabular">{formatEUR(Number(order.total_ttc))}</span>
            </div>
            <div className="text-[10.5px] mt-1" style={{ color: "var(--color-stone-warm)" }}>
              Cette action est définitive et tracée dans le journal.
            </div>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-3 text-[11px] px-2.5 py-1.5 rounded-lg"
            style={{ background: "rgba(150,43,48,0.08)", color: "var(--color-oxblood)" }}
          >
            {error}
          </div>
        )}

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => { setConfirming(false); setError(null); }}
            disabled={pending}
            className="
              h-10 rounded-xl text-[13px] font-semibold transition-all
              active:scale-[0.97] disabled:opacity-50
              focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1
            "
            style={{
              background: "white",
              color: "var(--color-ink)",
              boxShadow: "inset 0 0 0 1px rgba(28,22,18,0.1)",
            }}
          >
            Non
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={pending}
            className="
              h-10 rounded-xl text-[13px] font-semibold transition-all
              active:scale-[0.97] disabled:opacity-70 disabled:cursor-wait
              flex items-center justify-center gap-1.5
              focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1
            "
            style={{
              background: "var(--color-oxblood)",
              color: "white",
              boxShadow: "0 6px 16px -8px rgba(150,43,48,0.45)",
            }}
            autoFocus
          >
            {pending ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                <span>Annulation…</span>
              </>
            ) : (
              "Oui, annuler"
            )}
          </button>
        </div>
      </div>
    );
  }

  /* ─── État: carte normale ────────────────────────────────────────────── */
  return (
    <div className="relative h-full">
      <Link
        href={`/orders/${order.id}`}
        aria-label={`Reprendre le ticket ${order.code} de ${formatEUR(Number(order.total_ttc))} en attente depuis ${time}`}
        tabIndex={disabled ? -1 : undefined}
        className="
          group block relative overflow-hidden rounded-2xl p-3.5 md:p-4
          transition-all hover:translate-y-[-1px] active:scale-[0.985]
          focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2
          h-full
        "
        style={cardBaseStyle}
      >
        {/* Halo décoratif */}
        <div
          className="absolute -top-10 -right-10 w-28 h-28 rounded-full pointer-events-none opacity-80"
          style={{ background: "radial-gradient(circle, rgba(184,115,51,0.18) 0%, transparent 70%)" }}
          aria-hidden="true"
        />

        <div className="relative flex items-start gap-3 pr-7">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 relative"
            style={{ background: "rgba(184,115,51,0.16)", color: "var(--color-copper)" }}
            aria-hidden="true"
          >
            <Clock className="w-4 h-4" strokeWidth={2.2} />
            <span
              className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full animate-pulse"
              style={{ background: "var(--color-copper)" }}
            />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-baseline justify-between gap-2">
              <div
                className="font-display text-[14.5px] md:text-[15px] truncate"
                style={{ letterSpacing: "-0.012em" }}
              >
                {order.code}
              </div>
              <div
                className="text-[15px] md:text-[16px] font-display tabular shrink-0"
                style={{ letterSpacing: "-0.012em" }}
              >
                {formatEUR(Number(order.total_ttc))}
              </div>
            </div>

            <div
              className="text-[11px] flex items-center gap-1.5 flex-wrap mt-1"
              style={{ color: "var(--color-stone)" }}
            >
              <span>{time}</span>
              <span style={{ color: "var(--color-stone-muted)" }} aria-hidden="true">·</span>
              <span>{itemsCount} article{itemsCount > 1 ? "s" : ""}</span>
              {methodLabel && (
                <>
                  <span style={{ color: "var(--color-stone-muted)" }} aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <PaymentIcon className="w-3 h-3" aria-hidden="true" />
                    {methodLabel}
                  </span>
                </>
              )}
            </div>

            {profile?.full_name && (
              <div
                className="text-[10.5px] mt-1 inline-flex items-center gap-1 truncate max-w-full"
                style={{ color: "var(--color-stone-warm)" }}
              >
                <User className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{profile.full_name}</span>
              </div>
            )}
          </div>
        </div>

        <div
          className="
            relative mt-3 pt-2.5 flex items-center justify-between gap-2
            text-[10.5px] font-bold uppercase
            border-t
          "
          style={{ borderColor: "rgba(184,115,51,0.18)", color: "var(--color-copper)", letterSpacing: "0.1em" }}
        >
          <span>Reprendre</span>
          <ArrowUpRight
            className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
            aria-hidden="true"
          />
        </div>
      </Link>

      {/* Bouton "Annuler" — superposé en haut à droite, hors du <Link>
          pour éviter la navigation parasite. Cible 32px (accessible). */}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); setConfirming(true); }}
        disabled={disabled}
        tabIndex={disabled ? -1 : undefined}
        aria-label={`Annuler le ticket ${order.code}`}
        className="
          absolute top-2 right-2 w-8 h-8 rounded-full
          flex items-center justify-center
          transition-all hover:scale-110 active:scale-95
          focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1
        "
        style={{
          background: "rgba(255,255,255,0.85)",
          color: "var(--color-stone)",
          boxShadow: "0 1px 3px rgba(28,22,18,0.08), inset 0 0 0 1px rgba(28,22,18,0.06)",
          backdropFilter: "blur(6px)",
        }}
      >
        <X className="w-3.5 h-3.5" strokeWidth={2.4} aria-hidden="true" />
      </button>
    </div>
  );
}

function formatRelativeTime(date: Date): string {
  const diffSec = Math.max(0, (Date.now() - date.getTime()) / 1000);
  if (diffSec < 45) return "à l'instant";
  if (diffSec < 90) return "il y a 1 min";
  if (diffSec < 3600) return `il y a ${Math.floor(diffSec / 60)} min`;
  if (diffSec < 7200) return "il y a 1 h";
  if (diffSec < 86400) return `il y a ${Math.floor(diffSec / 3600)} h`;
  if (diffSec < 172800) return "hier";
  const days = Math.floor(diffSec / 86400);
  if (days < 7) return `il y a ${days} j`;
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

/* ============================================================================
   Tile produit
   ============================================================================ */
function ProductTile({
  product,
  onAdd,
  accent,
  outOfStock = false,
}: {
  product: Product;
  onAdd: () => void;
  accent?: string;
  outOfStock?: boolean;
}) {
  return (
    <button
      onClick={onAdd}
      disabled={outOfStock}
      aria-disabled={outOfStock}
      className="surface text-left flex flex-col items-start min-h-[160px] p-4 md:p-5 transition-all hover:translate-y-[-2px] hover:shadow-lg active:scale-[0.98] group disabled:hover:translate-y-0 disabled:hover:shadow-none disabled:active:scale-100 disabled:cursor-not-allowed relative"
      style={{
        opacity: outOfStock ? 0.55 : 1,
        filter: outOfStock ? "grayscale(0.6)" : undefined,
      }}
    >
      <div
        className="w-14 h-14 md:w-16 md:h-16 rounded-2xl flex items-center justify-center text-3xl md:text-4xl mb-3 transition-transform group-hover:scale-105 group-disabled:group-hover:scale-100"
        style={{
          background: accent
            ? `color-mix(in oklab, ${accent} 14%, white)`
            : "var(--color-bone-2)",
        }}
      >
        {product.icon || "📦"}
      </div>
      <div
        className="font-display text-[14px] md:text-[15px] leading-tight flex-1 line-clamp-2"
        style={{ letterSpacing: "-0.012em" }}
      >
        {product.name}
      </div>
      <div className="mt-3 flex items-end justify-between w-full">
        <div>
          <div className="text-[15px] md:text-[16px] font-display tabular" style={{ letterSpacing: "-0.012em" }}>
            {formatEUR(product.price_ttc)}
          </div>
          <div className="text-[10.5px]" style={{ color: "var(--color-stone-warm)" }}>/ {product.unit}</div>
        </div>
        <div
          className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
          style={{
            background: outOfStock ? "rgba(28,22,18,0.18)" : "var(--color-ink)",
            color: "var(--color-bone-2)",
          }}
        >
          {outOfStock ? <Ban className="w-4 h-4" strokeWidth={2.4} /> : <Plus className="w-4 h-4" strokeWidth={2.4} />}
        </div>
      </div>
      {outOfStock && (
        <div
          className="absolute top-2.5 right-2.5 text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-md tabular flex items-center gap-1"
          style={{
            background: "rgba(150,43,48,0.10)",
            color: "var(--color-oxblood)",
            letterSpacing: "0.08em",
          }}
        >
          <Ban className="w-2.5 h-2.5" strokeWidth={2.5} /> Rupture
        </div>
      )}
    </button>
  );
}
