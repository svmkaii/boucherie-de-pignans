"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import Link from "next/link";
import { Search, Plus, Package, Lock, ScanBarcode, ChevronDown } from "lucide-react";
import type { Product, Category } from "@/lib/types";
import { formatEUR } from "@/lib/vat";
import { StockBanner } from "./stock-banner";
import { LOW_STOCK_THRESHOLD, isLowStock } from "@/lib/stock";

export function CatalogView({
  products,
  categories,
  canManageProducts,
}: {
  products: Product[];
  categories: Category[];
  canManageProducts: boolean;
}) {
  const [activeCat, setActiveCat] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [showMissingBarcodes, setShowMissingBarcodes] = useState(false);
  const missingBarcodesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.location.hash === "#missing-barcodes") {
      setShowMissingBarcodes(true);
      requestAnimationFrame(() => {
        missingBarcodesRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }, []);

  const missingBarcodes = useMemo(
    () => products.filter(p => !p.barcode || p.barcode.trim() === ""),
    [products]
  );

  const outOfStock = useMemo(
    () => products.filter(p => p.stock <= 0),
    [products]
  );

  const lowStock = useMemo(
    () => products
      .filter(p => isLowStock(p.stock))
      .sort((a, b) => a.stock - b.stock),
    [products]
  );

  const filtered = useMemo(() => {
    let list = products;
    if (activeCat !== "all") list = list.filter(p => p.category_id === activeCat);
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(p => p.name.toLowerCase().includes(q) || (p.barcode || "").includes(q));
    }
    return list;
  }, [products, activeCat, search]);

  return (
    <div>
      <header className="mb-7 md:mb-10 flex items-end justify-between gap-4">
        <div>
          <div className="eyebrow mb-2">Stock</div>
          <h1 className="text-4xl md:text-6xl font-display leading-none" style={{ letterSpacing: "-0.025em" }}>
            Catalogue
          </h1>
          <p className="mt-3 text-sm md:text-base" style={{ color: "var(--color-stone)" }}>
            {products.length} référence{products.length > 1 ? "s" : ""} active{products.length > 1 ? "s" : ""}
          </p>
        </div>
        {canManageProducts ? (
          <Link href="/catalog/new" className="btn-primary shrink-0">
            <Plus className="w-4 h-4" strokeWidth={2.4} /> Ajouter
          </Link>
        ) : (
          <div
            className="px-3 py-2 rounded-xl text-[11px] font-medium flex items-center gap-1.5 shrink-0"
            style={{ background: "rgba(28,22,18,0.06)", color: "var(--color-stone-warm)" }}
            title="Le gérant doit autoriser ton compte pour gérer les produits"
          >
            <Lock className="w-3 h-3" /> Lecture seule
          </div>
        )}
      </header>

      {canManageProducts && <StockBanner variant="out" products={outOfStock} />}
      {canManageProducts && <StockBanner variant="low" products={lowStock} />}

      {canManageProducts && missingBarcodes.length > 0 && (
        <div
          ref={missingBarcodesRef}
          id="missing-barcodes"
          className="mb-5 md:mb-6 rounded-2xl border overflow-hidden scroll-mt-24"
          style={{
            background: "rgba(202,138,4,0.06)",
            borderColor: "rgba(202,138,4,0.25)",
          }}
        >
          <button
            type="button"
            onClick={() => setShowMissingBarcodes(s => !s)}
            className="w-full flex items-center gap-3 px-4 py-3 md:px-5 md:py-3.5 text-left"
          >
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ background: "rgba(202,138,4,0.15)", color: "#854d0e" }}
            >
              <ScanBarcode className="w-4 h-4" strokeWidth={2.2} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[13.5px] md:text-sm font-semibold" style={{ color: "#713f12" }}>
                {missingBarcodes.length} produit{missingBarcodes.length > 1 ? "s" : ""} sans code-barres
              </div>
              <div className="text-[11.5px] mt-0.5" style={{ color: "#854d0e" }}>
                Touche un produit pour ajouter son code-barres
              </div>
            </div>
            <ChevronDown
              className="w-4 h-4 shrink-0 transition-transform"
              style={{
                color: "#854d0e",
                transform: showMissingBarcodes ? "rotate(180deg)" : "rotate(0deg)",
              }}
            />
          </button>
          {showMissingBarcodes && (
            <div
              className="px-3 pb-3 md:px-4 md:pb-4 flex flex-wrap gap-2 border-t"
              style={{ borderColor: "rgba(202,138,4,0.18)", paddingTop: "0.75rem" }}
            >
              {missingBarcodes.map(p => (
                <Link
                  key={p.id}
                  href={`/catalog/${p.id}/edit`}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white text-[12.5px] font-medium transition-colors hover:bg-stone-50"
                  style={{ color: "var(--color-ink)", boxShadow: "var(--shadow-soft)" }}
                >
                  <span className="text-base leading-none">{p.icon || "📦"}</span>
                  {p.name}
                </Link>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="relative mb-4 md:mb-5 md:max-w-md">
        <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2" style={{ color: "var(--color-stone-warm)" }} />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher un produit"
          className="input pl-11"
        />
      </div>

      <div className="flex gap-2 overflow-x-auto pb-2 mb-6 -mx-6 px-6 md:-mx-0 md:px-0 md:flex-wrap scroll-hide">
        <Chip active={activeCat === "all"} onClick={() => setActiveCat("all")} label="Tout" />
        {categories.map(c => (
          <Chip
            key={c.id}
            active={activeCat === c.id}
            onClick={() => setActiveCat(c.id)}
            label={c.name}
            color={c.color}
          />
        ))}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-4">
        {filtered.map((p) => {
          const cat = categories.find(c => c.id === p.category_id);
          const lowStock = p.stock <= LOW_STOCK_THRESHOLD;
          return (
            <Link
              key={p.id}
              href={`/catalog/${p.id}/edit`}
              className="surface p-4 md:p-5 transition-colors hover:bg-stone-50/40 group"
            >
              <div className="flex items-start justify-between mb-3">
                <div
                  className="w-14 h-14 md:w-16 md:h-16 rounded-2xl flex items-center justify-center text-3xl"
                  style={{ background: "var(--color-bone-2)" }}
                >
                  {p.icon || "📦"}
                </div>
                {cat && (
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase" style={{ color: "var(--color-stone)", letterSpacing: "0.1em" }}>
                    <span className="w-1.5 h-1.5 rounded-full" style={{ background: cat.color }} />
                    {cat.name}
                  </div>
                )}
              </div>
              <div className="text-[14px] md:text-[15px] font-semibold leading-tight mb-1 font-display line-clamp-2" style={{ letterSpacing: "-0.012em" }}>
                {p.name}
              </div>
              {p.barcode && (
                <div className="text-[10.5px] mb-2.5 font-mono" style={{ color: "var(--color-stone-muted)" }}>{p.barcode}</div>
              )}
              <div className="flex items-end justify-between mt-auto pt-2">
                <div>
                  <div className="font-semibold text-[16px] md:text-[17px] tabular font-display" style={{ letterSpacing: "-0.012em" }}>
                    {formatEUR(p.price_ttc)}
                  </div>
                  <div className="text-[10.5px]" style={{ color: "var(--color-stone-warm)" }}>
                    TVA {p.vat_rate}% · /{p.unit}
                  </div>
                </div>
                <div
                  className="text-[10.5px] font-semibold px-2 py-1 rounded-md tabular"
                  style={{
                    background: lowStock ? "rgba(150,43,48,0.08)" : "rgba(85,107,47,0.10)",
                    color: lowStock ? "var(--color-oxblood)" : "var(--color-olive)",
                  }}
                >
                  {p.stock} {p.unit === "kg" ? "kg" : "u"}
                </div>
              </div>
            </Link>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <div className="surface py-14 px-6 text-center" style={{ color: "var(--color-stone)" }}>
          <Package className="w-8 h-8 mx-auto mb-3 opacity-30" />
          <div className="text-sm">Aucun produit trouvé</div>
        </div>
      )}
    </div>
  );
}

function Chip({ active, onClick, label, color }: {
  active: boolean; onClick: () => void; label: string; color?: string;
}) {
  return (
    <button
      onClick={onClick}
      className="px-3.5 py-2 rounded-full text-[12.5px] font-semibold whitespace-nowrap flex items-center gap-1.5 transition-colors"
      style={{
        background: active ? "var(--color-ink)" : "white",
        color: active ? "var(--color-bone-2)" : "var(--color-ink)",
        boxShadow: active ? "0 4px 12px -4px rgba(28,22,18,0.3)" : "var(--shadow-soft)",
        letterSpacing: "-0.005em",
      }}
    >
      {color && <span className="w-2 h-2 rounded-full" style={{ background: color }} />}
      {label}
    </button>
  );
}
